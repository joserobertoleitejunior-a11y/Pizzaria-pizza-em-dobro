const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { COMBOS_DEFAULT } = require('../shared/utils.js');

// funções puras do Conversor (caixa/js/colar-pedido.js)
const src = fs.readFileSync(__dirname + '/../caixa/js/colar-pedido.js', 'utf8');
const trecho = src.slice(src.indexOf('function _normNome'), src.indexOf('function montarCaixaComPedidoInterpretado'));
const { resolverComboConversor, combosDeAvulsas } = new Function('COMBOS_DEFAULT', 'DEFAULT_MENU', 'BORDAS_DEFAULT', 'ACRESCIMOS_DEFAULT', 'ESFIHA_SABORES',
  trecho + '; return { resolverComboConversor, combosDeAvulsas };')(COMBOS_DEFAULT, [], [], [], []);

test('sem combo de pizza: resolver nunca monta combo', () => {
  assert.equal(resolverComboConversor('4 Queijos', 'Portuguesa'), null);
  assert.equal(resolverComboConversor('Calabresa', 'Calabresa'), null);
  assert.equal(resolverComboConversor('Pizza Doce Brigadeiro', 'Calabresa'), null);
});
test('cliente falou combo antigo: pizzas continuam avulsas (10% automático no Caixa)', () => {
  const itens = [{ tipo: 'normal', nome_cardapio: 'Calabresa', qtd: 1 }, { tipo: 'normal', nome_cardapio: 'Mussarela', qtd: 1 }, { tipo: 'normal', nome_cardapio: 'Coca-Cola 2L', qtd: 1 }];
  const r = combosDeAvulsas(itens, 'quero o combo de 65, uma calabresa e uma mussarela e uma coca');
  assert.equal(r.filter(i => i.tipo === 'combo').length, 0);
  assert.equal(r.length, 3);
});
test('sem falar em combo, pizzas avulsas continuam avulsas (e combo de esfiha/broto não conta)', () => {
  const itens = [{ tipo: 'normal', nome_cardapio: 'Calabresa', qtd: 1 }, { tipo: 'normal', nome_cardapio: 'Mussarela', qtd: 1 }];
  assert.equal(combosDeAvulsas(itens, 'uma calabresa e uma mussarela').filter(i => i.tipo === 'combo').length, 0);
  assert.equal(combosDeAvulsas(itens, 'combo de 10 esfihas, uma calabresa e uma mussarela').filter(i => i.tipo === 'combo').length, 0);
});
