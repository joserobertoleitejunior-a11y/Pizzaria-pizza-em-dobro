const test = require('node:test');
const assert = require('node:assert/strict');
const { compararMenu, lerMenuPadrao } = require('../scripts/atualizar-cardapio.js');
const { _normalizarCategoriaCardapio } = require('../shared/utils.js');

const padrao = lerMenuPadrao();
const doPadrao = (n) => padrao.find((p) => p.n === n);

// banco "antigo": preços com ,99 (como estava antes do arredondamento) e sabores da tabela anterior
const velho = (p) => (Number.isInteger(p) && p >= 30 ? Math.round((p - 0.01) * 100) / 100 : p);
function bancoAntigo() {
  return padrao
    .filter((p) => !['2 Queijos', 'Frango Cheddar', 'Franqueijo Cheddar'].includes(p.n))
    .map((p) => ({ id: String(p.id), slug_id: p.id, name: p.n, description: p.d, price: velho(p.p), category: p.cat, active: true, img_url: 'https://foto/' + p.id }))
    .map((r) => {
      if (['Alho Frito', 'Milho', 'Palmito'].includes(r.name)) r.price = 37.99;
      if (r.name === 'Napolitana') { r.name = '2 Napolitana'; r.price = 37.0; r.description = 'Molho, mussarela, parmesão, tomate e orégano'; }
      if (r.name === 'Calabresa Cheddar') { r.price = 45.99; r.category = 's'; }
      return r;
    });
}

test('cardápio padrão do código traz a tabela do Marco, arredondada pra cima (sem ,99)', () => {
  for (const n of ['Mussarela', 'Napolitana', 'Calabresa', 'Milho', 'Alho Frito', 'Palmito']) assert.equal(doPadrao(n).p, 35, n);
  for (const n of ['2 Queijos', 'Marguerita', 'Frango Catupiry', 'Frango Cheddar', 'Calabresa Piry', 'Calabresa Cheddar']) assert.equal(doPadrao(n).p, 38, n);
  for (const n of ['Bauru', 'Portuguesa', 'Bacon', 'Franqueijo', 'Toscana', '4 Queijos']) assert.equal(doPadrao(n).p, 41, n);
  for (const n of ['Atum', 'Peperone', 'Peito de Peru', '5 Queijos', 'Franqueijo Piry', 'Franqueijo Cheddar', 'Fran Bacon', 'Toscana Piry', 'Toscana Cheddar', 'Lombo', 'Brócolis com Bacon', 'Baiana']) assert.equal(doPadrao(n).p, 46, n);
});

test('compara o banco antigo: atualiza os preços (arredonda) e cria 3 sabores, sem apagar nada', () => {
  const r = compararMenu(bancoAntigo(), padrao, _normalizarCategoriaCardapio);
  const nomes = r.atualizar.map((a) => a.name);
  for (const n of ['Alho Frito', 'Calabresa Cheddar', 'Milho', '2 Napolitana', 'Palmito', 'Mussarela', 'Portuguesa', 'Atum']) assert.ok(nomes.includes(n), n);
  assert.ok(!nomes.includes('Del Valle')); // já era R$ 8,00 certinho
  assert.deepEqual(r.criar.map((c) => c.name).sort(), ['2 Queijos', 'Frango Cheddar', 'Franqueijo Cheddar']);
  assert.equal(r.extras.length, 0);
  const cc = r.atualizar.find((a) => a.name === 'Calabresa Cheddar');
  assert.equal(cc.mud.price.para, 38);
  assert.equal(cc.mud.category.para, 'p');
  assert.equal(r.atualizar.find((a) => a.name === 'Mussarela').mud.price.para, 35);
  assert.deepEqual(r.atualizar.find((a) => a.name === '2 Napolitana').mud.name, { de: '2 Napolitana', para: 'Napolitana' }); // Marco 2026-12-28: apaga o 2, sem criar duplicada
});

test('banco já atualizado: nada a fazer; nome com acento e caixa diferentes casa mesmo assim', () => {
  const ok = padrao.map((p) => ({ id: String(p.id), slug_id: p.id, name: p.n === 'Brócolis com Bacon' ? 'BRÓCOLIS COM BACON' : p.n, description: p.d, price: p.p, category: p.cat, active: true }));
  const r = compararMenu(ok, padrao, _normalizarCategoriaCardapio);
  assert.equal(r.atualizar.length, 0);
  assert.equal(r.criar.length, 0);
  assert.equal(r.iguais, padrao.length);
});

test('preço guardado como texto e item só do banco: compara certo e só lista o extra', () => {
  const banco = bancoAntigo().map((r) => (r.name === 'Mussarela' ? { ...r, price: '34' } : r));
  banco.push({ id: 'x1', slug_id: 99, name: 'Pizza da Casa', price: 50, category: 's', active: true });
  const r = compararMenu(banco, padrao, _normalizarCategoriaCardapio);
  assert.equal(r.atualizar.find((a) => a.name === 'Mussarela').mud.price.para, 35);
  assert.deepEqual(r.atualizar.find((a) => a.name === '2 Napolitana').mud.name, { de: '2 Napolitana', para: 'Napolitana' }); // Marco 2026-12-28: apaga o 2, sem criar duplicada // 34 antigo sobe pra 35
  assert.deepEqual(r.extras.map((e) => e.name), ['Pizza da Casa']);
});

test('item novo não repete o número de um item que já existe no banco', () => {
  const banco = bancoAntigo();
  banco.push({ id: 'z', slug_id: 47, name: 'Outro Sabor', price: 30, category: 'p', active: true });
  const r = compararMenu(banco, padrao, _normalizarCategoriaCardapio);
  const novos = r.criar.map((c) => c.slug);
  assert.ok(!novos.includes(47) || r.criar.find((c) => c.slug === 47) === undefined);
  assert.equal(new Set(novos).size, novos.length);
});
