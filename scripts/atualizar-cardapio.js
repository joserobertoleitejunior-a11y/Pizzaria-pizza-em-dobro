#!/usr/bin/env node
// Atualiza o cardápio AO VIVO (Firestore, coleção "menu_items") a partir do cardápio padrão do código
// (js/core-data.js → DEFAULT_MENU), que é a fonte de verdade dos preços e sabores.
//
//   export FIREBASE_SERVICE_ACCOUNT="$(cat ~/Downloads/chave-firebase.json)"   # chave da conta de serviço (fica só no seu computador)
//   node scripts/atualizar-cardapio.js            # SÓ MOSTRA o que mudaria (não grava nada)
//   node scripts/atualizar-cardapio.js --aplicar  # grava
//
// O que faz ao aplicar:
//   • itens que já existem (casados pelo nome): atualiza PREÇO, DESCRIÇÃO e CATEGORIA — mantém foto (img_url) e "ativo";
//   • itens que faltam (ex.: 2 Queijos, Frango Cheddar, Franqueijo Cheddar): cria;
//   • itens que estão no banco mas não no padrão: só lista, NUNCA apaga.
// Chave: Firebase → Configurações do projeto → Contas de serviço → "Gerar nova chave privada". Nunca cole a chave em chat nem a suba pro GitHub.

'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function lerMenuPadrao() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'core-data.js'), 'utf8');
  const m = src.match(/const DEFAULT_MENU=\[([\s\S]*?)\n\];/);
  if (!m) throw new Error('Não achei DEFAULT_MENU em js/core-data.js.');
  return JSON.parse(JSON.stringify(vm.runInNewContext('[' + m[1] + ']'))); // copia pro contexto normal
}

const numero = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };

// Compara o que está no banco (`remoto`: [{id, ...campos}]) com o padrão do código (`padrao`: [{id,n,d,p,cat}]).
// `normalizarCat` converte o rótulo de categoria do banco para o código curto (p, s, dw, cz, d).
function compararMenu(remoto, padrao, normalizarCat = (c) => c) {
  const porNome = new Map();
  const apelidos = { '2 napolitana': 'napolitana', '2 napolitano': 'napolitana', napolitano: 'napolitana' }; // Marco 2026-12-28: nome certo é Napolitana, sem o 2
  remoto.forEach((r) => { const k = norm(r.name); if (k && !porNome.has(k)) porNome.set(k, r); if (apelidos[k] && !porNome.has(apelidos[k])) porNome.set(apelidos[k], r); });
  const usados = new Set();
  const atualizar = [], criar = [];
  let iguais = 0;
  const slugsEmUso = new Set(remoto.map((r) => Number(r.slug_id)).filter(Number.isFinite));
  let proximoSlug = Math.max(0, ...slugsEmUso, ...padrao.map((p) => Number(p.id) || 0));

  padrao.forEach((p) => {
    const r = porNome.get(norm(p.n));
    if (!r) {
      let slug = Number(p.id);
      if (slugsEmUso.has(slug)) slug = ++proximoSlug; // não repete número de item que já existe
      slugsEmUso.add(slug);
      criar.push({ slug, name: p.n, description: p.d || '', price: p.p, category: p.cat });
      return;
    }
    usados.add(r.id);
    const mud = {};
    if (apelidos[norm(r.name)] && String(r.name || '').trim() !== p.n) mud.name = { de: r.name, para: p.n };
    const precoRemoto = numero(r.price);
    if (precoRemoto === null || Math.abs(precoRemoto - p.p) > 0.004) mud.price = { de: r.price, para: p.p };
    if (String(r.description || '').trim() !== String(p.d || '').trim()) mud.description = { de: r.description || '', para: p.d || '' };
    const catRemota = normalizarCat(r.category);
    if (catRemota !== p.cat) mud.category = { de: r.category, para: p.cat };
    if (Object.keys(mud).length) atualizar.push({ id: r.id, name: r.name, ativo: r.active !== false, mud });
    else iguais++;
  });
  const extras = remoto.filter((r) => !usados.has(r.id)).map((r) => ({ id: r.id, name: r.name, price: r.price, ativo: r.active !== false }));
  return { atualizar, criar, extras, iguais };
}

const reais = (v) => (v === undefined || v === null || v === '' ? '—' : 'R$ ' + Number(v).toFixed(2).replace('.', ','));

async function principal() {
  const aplicar = process.argv.includes('--aplicar');
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    console.error('Falta a chave. Rode antes:\n  export FIREBASE_SERVICE_ACCOUNT="$(cat /caminho/da/chave-firebase.json)"');
    process.exit(1);
  }
  const { db } = require('../server/lib/firestore');
  const { _normalizarCategoriaCardapio } = require('../shared/utils.js');
  const padrao = lerMenuPadrao();
  const snap = await db.collection('menu_items').get();
  const remoto = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const r = compararMenu(remoto, padrao, _normalizarCategoriaCardapio);

  console.log(`\nBanco: ${remoto.length} itens · Padrão do código: ${padrao.length} itens · iguais: ${r.iguais}\n`);
  if (r.atualizar.length) {
    console.log(`ATUALIZAR (${r.atualizar.length}):`);
    r.atualizar.forEach((a) => {
      const partes = [];
      if (a.mud.name) partes.push(`nome ${a.mud.name.de} → ${a.mud.name.para}`);
      if (a.mud.price) partes.push(`preço ${reais(a.mud.price.de)} → ${reais(a.mud.price.para)}`);
      if (a.mud.description) partes.push('descrição');
      if (a.mud.category) partes.push(`categoria ${a.mud.category.de} → ${a.mud.category.para}`);
      console.log(`  • ${a.name}${a.ativo ? '' : ' (INATIVO no banco)'}: ${partes.join(' · ')}`);
    });
  }
  if (r.criar.length) {
    console.log(`\nCRIAR (${r.criar.length}):`);
    r.criar.forEach((c) => console.log(`  • ${c.name} — ${reais(c.price)} (categoria ${c.category}, nº ${c.slug})`));
  }
  if (r.extras.length) {
    console.log(`\nSÓ NO BANCO, não mexo (${r.extras.length}):`);
    r.extras.forEach((e) => console.log(`  • ${e.name} — ${reais(e.price)}${e.ativo ? '' : ' (inativo)'}`));
  }
  if (!r.atualizar.length && !r.criar.length) { console.log('Nada a fazer: o banco já está igual ao padrão.'); return; }
  if (!aplicar) { console.log('\n(Simulação — nada foi gravado.) Para gravar:  node scripts/atualizar-cardapio.js --aplicar'); return; }

  const agora = new Date().toISOString();
  for (const a of r.atualizar) {
    const campos = { updated_at: agora };
    if (a.mud.name) campos.name = a.mud.name.para;
    if (a.mud.price) campos.price = a.mud.price.para;
    if (a.mud.description) campos.description = a.mud.description.para;
    if (a.mud.category) campos.category = a.mud.category.para;
    await db.collection('menu_items').doc(a.id).set(campos, { merge: true });
  }
  for (const c of r.criar) {
    await db.collection('menu_items').doc(String(c.slug)).set({
      id: String(c.slug), slug_id: c.slug, name: c.name, description: c.description, price: c.price, category: c.category,
      img_url: null, active: true, updated_at: agora
    }, { merge: true });
  }
  console.log(`\nPronto: ${r.atualizar.length} atualizados e ${r.criar.length} criados. O site e o Caixa já pegam na próxima abertura.`);
}

if (require.main === module) principal().catch((e) => { console.error('Erro:', e.message); process.exit(1); });
module.exports = { compararMenu, lerMenuPadrao, norm };
