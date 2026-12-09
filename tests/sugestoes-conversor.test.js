const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Carrega só as funções puras do Conversor (normalização + sugestões) com o cardápio padrão do Caixa
const menu = fs.readFileSync(__dirname + '/../caixa/js/dados-sessao.js', 'utf8').match(/let DEFAULT_MENU=\[[\s\S]*?\n\];/)[0];
const cp = fs.readFileSync(__dirname + '/../caixa/js/colar-pedido.js', 'utf8');
const norm = cp.slice(cp.indexOf('function _normNome'), cp.indexOf('function _acharPorNome'));
const sug = cp.slice(cp.indexOf('// ── SUGESTÕES'), cp.indexOf('function criarItemPendente'));
const ctx = vm.createContext({});
vm.runInContext(menu + '\n' + norm + '\n' + sug + '\nthis.nn=_normNome; this.sug=sugerirSabores; this.todos=todosOsSabores;', ctx);
const nomes = (t, n) => JSON.parse(JSON.stringify(ctx.sug(t, n || 4).map((m) => m.n)));

test('piri / piry / catupiri / requeijão são sempre catupiry', () => {
  for (const t of ['frango piri', 'Frango Piry', 'frango com catupiri', 'frango catupiry', 'frango requeijão']) {
    assert.equal(ctx.nn(t), 'frango catupiry', t);
  }
  assert.equal(ctx.nn('Calabresa Piry'), 'calabresa catupiry');
  assert.equal(ctx.nn('calabresa piri'), ctx.nn('Calabresa Piry'));
});

test('sugestões: o sabor certo vem primeiro mesmo com apelido ou erro de grafia', () => {
  assert.equal(nomes('frango piri')[0], 'Frango Catupiry');
  assert.equal(nomes('frango com requeijão')[0], 'Frango Catupiry');
  assert.equal(nomes('toscana piri')[0], 'Toscana Piry');
  assert.equal(nomes('franqueijo piri')[0], 'Franqueijo Piry');
  assert.equal(nomes('bacom')[0], 'Bacon');
  assert.equal(nomes('portuga')[0], 'Portuguesa');
  assert.equal(nomes('margarita')[0], 'Marguerita');
});

test('sugestões: pedido vago lista os sabores da família (frango, calabresa)', () => {
  const f = nomes('frango', 6);
  assert.ok(f.includes('Frango Catupiry') && f.includes('Frango Cheddar'));
  const c = nomes('calabresa', 6);
  assert.ok(c.includes('Calabresa') && c.includes('Calabresa Piry') && c.includes('Calabresa Cheddar'));
});

test('sem nada parecido devolve vazio — a tela então mostra a lista completa de sabores', () => {
  assert.deepEqual(nomes('xyz abc'), []);
  assert.deepEqual(nomes(''), []);
  const todos = ctx.todos();
  assert.ok(todos.length >= 30 && todos.includes('Atum') && todos.includes('Frango Catupiry'));
});
