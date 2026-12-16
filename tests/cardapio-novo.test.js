const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { CARDAPIO_SALGADO_PADRAO, aplicarCardapioPadrao } = require('../shared/cardapio-padrao.js');
const { COMBOS_DEFAULT, COMBO_BROTO, PIZZAS_ENTREGA_GRATIS } = require('../shared/utils.js');

test('cardápio salgado novo: 30 sabores 35/38/41/46, sem combo, broto normal', () => {
  assert.equal(CARDAPIO_SALGADO_PADRAO.length, 30);
  assert.deepEqual([...new Set(CARDAPIO_SALGADO_PADRAO.map(i => i.price))].sort((a,b)=>a-b), [35,38,41,46]);
  assert.equal(COMBOS_DEFAULT.length, 0);
  assert.equal(COMBO_BROTO.preco, 50);
  assert.equal(PIZZAS_ENTREGA_GRATIS, Infinity); // sem entrega grátis
});

test('banco antigo (R$34, Napolitana) vira cardápio novo; doce/calzone ficam', () => {
  const banco = [
    { id:'7', slug_id:7, name:'Mussarela', price:34, category:'p', active:true },
    { id:'8', slug_id:8, name:'Napolitana', price:34, category:'p', active:true },
    { id:'28', slug_id:28, name:'Pizza Doce Brigadeiro', price:41, category:'dw', active:true },
    { id:'34', slug_id:34, name:'Calzone Doce Brigadeiro', price:36, category:'cz', active:true },
  ];
  const r = aplicarCardapioPadrao(banco);
  assert.equal(r.find(i => i.slug_id === 7).price, 35);
  assert.equal(r.find(i => i.slug_id === 8).name, '2 Napolitana');
  assert.equal(r.find(i => i.slug_id === 28).price, 41);
  assert.equal(r.find(i => i.slug_id === 34).price, 36);
  assert.equal(r.filter(i => i.category === 'p' || i.category === 's').length, 30);
});

test('Caixa: desconto 10% em 2+ pizzas, fora borda/entrega/broto', () => {
  const src = fs.readFileSync(__dirname + '/../caixa/js/produtos-carrinho.js', 'utf8');
  const menu = CARDAPIO_SALGADO_PADRAO.map(i => ({ id:i.slug_id, n:i.name, p:i.price, cat:i.category }));
  const trecho = src.slice(src.indexOf('function caixaEntregaGratis'), src.indexOf('// assinatura do carrinho'));
  const mk = (cart) => new Function('cart','DEFAULT_MENU','bordaReal','_precoBordaCx', trecho + '; return descontoCaixa;')(
    cart, menu, b => b || null, nome => nome === 'Catupiry' ? 10 : 0);
  const muss = menu.find(i => i.n === 'Mussarela'), cal = menu.find(i => i.n === 'Calabresa');
  assert.equal(mk([{ id:muss.id, name:muss.n, unitPrice:35, qty:1 }])(), 0);
  assert.equal(mk([{ id:muss.id, name:muss.n, unitPrice:45, qty:1, borda:'Catupiry' }, { id:cal.id, name:cal.n, unitPrice:35, qty:1 }])(), 7);
  assert.equal(mk([{ id:null, name:'2 Broto por R$ 50,00 — Mussarela + Calabresa', unitPrice:50, qty:1, combos:1 }])(), 0);
});
