// ══════════════════════════════════════════════════════════
//  CHAT DO ASSISTENTE DO DASHBOARD — Pizza em Dobro
//  Conversa de verdade (várias mensagens) com um "gerente" de IA
//  que conhece os dados reais de vendas e pode pesquisar na internet.
//  Cada chamada busca os dados frescos do banco, então a IA nunca
//  fala com números desatualizados.
// ══════════════════════════════════════════════════════════

const { admin, db } = require('./lib/firebase');
const { getSecrets } = require('./lib/secrets');
const { chamarIA } = require('./lib/ia');
const { reportError } = require('./lib/sentry');
const { exigirEquipe } = require('./lib/equipe');
const { decomporSaboresItem, ehClienteBalcao, acharPedidoRepetido, infoEntrega } = require('../shared/utils.js');


function categoriaPagamento(raw) {
  const p = (raw || '').toLowerCase();
  if (p.includes('crédito') || p.includes('credito')) return 'Cartão de Crédito';
  if (p.includes('débito') || p.includes('debito')) return 'Cartão de Débito';
  if (p.includes('pix')) return 'Pix';
  if (p.includes('dinheiro')) return 'Dinheiro';
  return raw || 'Não informado';
}

// Mesmas definições do site/Caixa (shared/utils.js) — mantidas aqui também porque
// esta função roda no servidor (Node), sem acesso direto ao arquivo do navegador.
const COMBOS_DEFAULT = [
  { titulo: '2 Por R$ 65,00', preco: 65.00, sabores: ['Mussarela', 'Napolitana', 'Calabresa', 'Milho', 'Alho Frito', 'Palmito'] },
  { titulo: '2 Por R$ 70,00', preco: 70.00, sabores: ['Marguerita', '2 Queijos', 'Frango Catupiry', 'Frango Cheddar', 'Calabresa Piry', 'Calabresa Cheddar'] },
  { titulo: '2 Por R$ 80,00', preco: 80.00, sabores: ['Portuguesa', 'Toscana', 'Quatro Queijos', 'Franqueijo', 'Bauru', 'Bacon'] },
  { titulo: '2 Por R$ 85,00', preco: 85.00, sabores: ['Brocolis com Bacon', 'Peperone', 'Franqueijo Piry', 'Toscana Piry', 'Atum', 'Lombo', 'Peito de Peru', '5 Queijos', 'Franqueijo Cheddar', 'Frambacon', 'Toscana Cheddar', 'Baiana'] }
];
const BORDAS_DEFAULT = [
  { name: 'Sem Borda Recheada', price: 0 }, { name: 'Catupiry', price: 10 }, { name: 'Cheddar', price: 10 },
  { name: 'Mussarela', price: 15 }, { name: 'Presunto', price: 15 }, { name: 'Tampinha', price: 15 },
  { name: 'Chocolate', price: 15 }
];

async function montarContextoVendas() {
  const desde = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const ordersSnap = await db.collection('orders').where('created_at', '>=', desde).orderBy('created_at', 'desc').limit(600).get();
  const todosPedidos = ordersSnap.docs.map(d => d.data());
  const pedidosValidos = todosPedidos.filter(p => p.status !== 'cancelado');

  const menuSnap = await db.collection('menu_items').get();
  const menuCompleto = menuSnap.docs.map(d => d.data());
  const cardapioAtivo = menuCompleto.filter(m => m.active);
  const cardapioCompleto = cardapioAtivo.map(m => m.name);

  const cfgSnap = await db.collection('config').doc('bot').get();
  const cfg = cfgSnap.exists ? cfgSnap.data() : {};

  if (todosPedidos.length === 0) {
    return 'Ainda não há pedidos suficientes nos últimos 30 dias pra analisar.';
  }

  const totalFaturamento = pedidosValidos.reduce((s, p) => s + Number(p.total || 0), 0);
  const ticketMedio = pedidosValidos.length ? totalFaturamento / pedidosValidos.length : 0;

  // decompõe combo/meio a meio nos sabores reais (ver comentário em shared/utils.js) —
  // senão eles nunca contam pro sabor de verdade nem no ranking nem em "nunca vendido"
  const vendasPorItem = {};
  pedidosValidos.forEach(p => {
    (p.items_json || []).forEach(it => {
      const qtd = Number(it.qty) || 1;
      decomporSaboresItem(it.name).forEach(nome => {
        vendasPorItem[nome] = (vendasPorItem[nome] || 0) + qtd;
      });
    });
  });
  // categoria de cada item vendido (pra IA nunca misturar pizza com bebida/doce quando a
  // pergunta pede só "pizza" — sem isso, uma pergunta como "qual pizza mais vendeu" podia
  // trazer refrigerante junto na lista, porque o ranking bruto não diferencia categoria)
  const CATEGORIA_LABEL = { p: 'Pizza Tradicional', s: 'Pizza Especial', co: 'Combo', dw: 'Doce', cz: 'Calzone Doce', d: 'Bebida' };
  const categoriaPorNome = {};
  menuCompleto.forEach(m => { if (m.name) categoriaPorNome[m.name] = m.category; });
  const rankingItens = Object.entries(vendasPorItem).sort((a, b) => b[1] - a[1]);
  const nomesVendidos = new Set(Object.keys(vendasPorItem));
  const nuncaVendidos = cardapioCompleto.filter(n => !nomesVendidos.has(n));

  // formata created_at no horário de Brasília, não no horário do servidor (UTC) —
  // sem isso, pedidos da noite viravam "amanhã" incorretamente
  const fmtBR = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  });
  const weekdayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'long' });
  const diaSemanaMap = { 'Sunday':'Domingo','Monday':'Segunda','Tuesday':'Terça','Wednesday':'Quarta','Thursday':'Quinta','Friday':'Sexta','Saturday':'Sábado' };

  function dataHoraBR(iso) {
    const d = new Date(iso);
    const partes = {};
    fmtBR.formatToParts(d).forEach(part => { partes[part.type] = part.value; });
    return { data: `${partes.year}-${partes.month}-${partes.day}`, hora: partes.hour, minuto: partes.minute, hora24: Number(partes.hour), diaSemana: diaSemanaMap[weekdayFmt.format(d)] };
  }

  const porDiaSemana = {};
  const porHora = {};
  const porDataExata = {};
  pedidosValidos.forEach(p => {
    try {
      const { data, hora24, diaSemana } = dataHoraBR(p.created_at);
      porDiaSemana[diaSemana] = (porDiaSemana[diaSemana] || 0) + Number(p.total || 0);
      porHora[hora24] = (porHora[hora24] || 0) + 1;
      if (!porDataExata[data]) porDataExata[data] = { faturamento: 0, pedidos: 0 };
      porDataExata[data].faturamento += Number(p.total || 0);
      porDataExata[data].pedidos += 1;
    } catch (e) { /* ignora */ }
  });

  const porPagamento = {};
  pedidosValidos.forEach(p => { const c = categoriaPagamento(p.payment); porPagamento[c] = (porPagamento[c] || 0) + 1; });

  const porTipo = {};
  pedidosValidos.forEach(p => { const t = p.delivery_type || 'não informado'; porTipo[t] = (porTipo[t] || 0) + 1; });

  // ── RANKING DE CLIENTES (por telefone, já que nome pode se repetir/variar) ──
  const porCliente = {};
  pedidosValidos.forEach(p => {
    if (ehClienteBalcao(p)) return; // venda de balcão anônima não entra no ranking
    const chave = (p.client_phone || p.client_name || 'desconhecido').trim();
    if (!porCliente[chave]) porCliente[chave] = { nome: p.client_name || 'não informado', telefone: p.client_phone || '—', totalGasto: 0, qtdPedidos: 0, qtdItensTotal: 0 };
    porCliente[chave].totalGasto += Number(p.total || 0);
    porCliente[chave].qtdPedidos += 1;
    porCliente[chave].qtdItensTotal += (p.items_json || []).reduce((s, it) => s + (Number(it.qty) || 1), 0);
  });
  const rankingClientes = Object.values(porCliente).sort((a, b) => b.totalGasto - a.totalGasto);
  const clientesRecorrentes = rankingClientes.filter(c => c.qtdPedidos > 1).length;

  // ── VENDAS VÁLIDAS DE CADA DIA, em blocos legíveis (a IA copia este formato nas respostas) ──
  const moeda = v => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
  const dd = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const dias = {};
  pedidosValidos.forEach(p => {
    const h = dataHoraBR(p.created_at || new Date().toISOString());
    (dias[h.data] = dias[h.data] || []).push({ p, h });
  });
  // Economia de tokens: cada pergunta mandava TODOS os pedidos de 30 dias DUAS vezes (blocos por dia + lista).
  // Agora: blocos por dia só dos últimos 7 dias; lista individual dos últimos 14 dias. Os totais/rankings
  // continuam cobrindo os 30 dias.
  const limiteDia = (n) => dataHoraBR(new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString()).data;
  const corte7 = limiteDia(6), corte14 = limiteDia(13);
  // Entrega: taxa REGISTRADA no pedido (R$ 8/9/10/15 pela zona do bairro; 0 = entrega grátis), bairro, zona e endereço.
  // Total do pedido = produtos + taxa. Nunca supor taxa fixa: se não estiver registrada, o texto diz isso.
  const textoEntrega = (p, comEndereco) => {
    const e = infoEntrega(p); if (!e) return '';
    const taxa = e.taxa === null ? 'taxa NÃO registrada' : (e.taxa === 0 ? 'entrega GRÁTIS (taxa R$ 0,00)' : 'taxa de entrega ' + moeda(e.taxa));
    const prod = e.taxa === null ? '' : ` — produtos ${moeda(Number(p.total || 0) - e.taxa)}`;
    return ` — ${taxa}${prod}` + (e.bairro ? ` — bairro ${e.bairro}${e.zona ? ' (Zona ' + e.zona + ')' : ''}` : ' — bairro não identificado') + (comEndereco && e.endereco ? ` — endereço: ${e.endereco}` : '');
  };
  const blocosPorDia = Object.keys(dias).filter(dia => dia >= corte7).sort().reverse().map(dia => {
    const lista = dias[dia].sort((a, b) => (Number(a.p.numero_sequencial) || 0) - (Number(b.p.numero_sequencial) || 0));
    const totalDia = lista.reduce((t, x) => t + Number(x.p.total || 0), 0);
    const pedidosTxt = lista.map(({ p, h }) => {
      const itens = (p.items_json || []).map(it => `${Number(it.qty) > 1 ? Number(it.qty) + 'x ' : ''}${it.name || 'item'}`).join(', ') || 'sem itens registrados';
      return `#${p.numero_sequencial || '—'}  ${p.client_name || 'sem nome'}  (${h.hora}:${h.minuto})\n${itens}\n${moeda(p.total)} — ${categoriaPagamento(p.payment)} — ${p.delivery_type || '—'}${textoEntrega(p)}`;
    }).join('\n\n');
    return `### ${dd(dia)} (${dia}): ${lista.length} venda(s) válida(s), total ${moeda(totalDia)}, ticket médio ${moeda(totalDia / lista.length)}\n\n${pedidosTxt}`;
  }).join('\n\n');

  // ── LISTA DE PEDIDOS INDIVIDUAIS — permite a IA responder QUALQUER pergunta granular:
  // por cliente, por horário exato, quantidade de pizzas por pedido, etc. ──
  const listaPedidos = todosPedidos.filter(p => dataHoraBR(p.created_at || new Date().toISOString()).data >= corte14).map(p => {
    const { data, hora, minuto } = dataHoraBR(p.created_at || new Date().toISOString());
    const itens = (p.items_json || []).map(it => `${Number(it.qty) || 1}x ${it.name || 'item'}`).join(', ') || 'sem itens registrados';
    const qtdTotalItens = (p.items_json || []).reduce((s, it) => s + (Number(it.qty) || 1), 0);
    const statusTag = p.status === 'cancelado' ? ' [CANCELADO]' : '';
    return `${data} ${hora}:${minuto} | #${p.numero_sequencial || '—'} | Cliente: ${p.client_name || 'não informado'} | Tel: ${p.client_phone || '—'} | Itens(${qtdTotalItens}): ${itens} | Total: R$ ${Number(p.total || 0).toFixed(2)} | Pagamento: ${p.payment || '—'} | Tipo: ${p.delivery_type || '—'}${textoEntrega(p, true)} | Origem: ${p.origem || '—'}${statusTag}`;
  }).join('\n');

  // pedidos que parecem repetição (mesmo cliente em até 20 min) — a IA avisa, não some sozinha com eles
  const repetidos = [];
  pedidosValidos.forEach(p => { const a = acharPedidoRepetido(p, pedidosValidos, 20); if (a) repetidos.push({ p, a }); });
  const repetidosTxt = repetidos.length
    ? repetidos.map(({ p, a }) => `- #${p.numero_sequencial || '—'} ${p.client_name || ''} (${dataHoraBR(p.created_at).data} ${dataHoraBR(p.created_at).hora}:${dataHoraBR(p.created_at).minuto}, ${moeda(p.total)}) parece repetição do #${a.numero_sequencial || '—'} (${dataHoraBR(a.created_at).hora}:${dataHoraBR(a.created_at).minuto}, ${moeda(a.total)})`).join('\n')
    : 'nenhum';

  // Números de hoje/ontem/7/30 dias somados AQUI (não pela IA): modelos básicos erram conta em lista grande.
  const periodosProntos = [['Hoje', 0, 0], ['Ontem', 1, 1], ['Últimos 7 dias (incluindo hoje)', 6, 0], ['Últimos 30 dias (incluindo hoje)', 29, 0]].map(([nome, ini, fim]) => {
    const dIni = limiteDia(ini), dFim = limiteDia(fim);
    const dentro = (p) => { const d = dataHoraBR(p.created_at || new Date().toISOString()).data; return d >= dIni && d <= dFim; };
    const v = pedidosValidos.filter(dentro);
    const cancel = todosPedidos.filter(p => p.status === 'cancelado' && dentro(p)).length;
    const tot = v.reduce((t, p) => t + Number(p.total || 0), 0);
    // taxas de entrega registradas x produtos
    let taxas = 0, entregas = 0, semTaxa = 0; const porZona = {};
    v.forEach(p => { const e = infoEntrega(p); if (!e) return; entregas++; if (e.taxa === null) { semTaxa++; return; } taxas += e.taxa; const k = e.zona ? 'Zona ' + e.zona : 'bairro não identificado'; (porZona[k] = porZona[k] || { n: 0, t: 0 }); porZona[k].n++; porZona[k].t += e.taxa; });
    const zonasTxt = Object.entries(porZona).sort().map(([k, x]) => `${k}: ${x.n} entrega(s), ${moeda(x.t)}`).join('; ');
    return `- ${nome} (${dIni === dFim ? dIni : dIni + ' a ' + dFim}): faturamento ${moeda(tot)} (produtos ${moeda(tot - taxas)} + taxas de entrega ${moeda(taxas)}) · ${v.length} pedido(s) válido(s) · ticket médio ${moeda(v.length ? tot / v.length : 0)} · ${cancel} cancelado(s) · ${entregas} entrega(s)${semTaxa ? ` (${semTaxa} sem taxa registrada)` : ''}${zonasTxt ? ' · taxas por zona → ' + zonasTxt : ''}`;
  }).join('\n');

  return `DADOS DE VENDAS DOS ÚLTIMOS 30 DIAS (ou até 600 pedidos mais recentes) — PIZZARIA "PIZZA EM DOBRO" (Itapetininga-SP, Brasil):

═══ SOBRE A LOJA (config real do sistema) ═══
Endereço: ${cfg.enderecoLoja || 'não cadastrado no painel'}
Taxa de entrega: POR BAIRRO/ZONA — Zona 1 R$ 8,00 · Zona 2 R$ 9,00 · Zona 3 R$ 10,00 · Zona 4 R$ 15,00 (o bairro do endereço define a zona). Entrega GRÁTIS a partir de 3 pizzas (combo vale 2) ou combo de esfihas: nesse caso a taxa registrada é R$ 0,00. NÃO existe taxa fixa de R$ 8,00 para todos.
Tempo médio de entrega: ${cfg.tempoEntrega || 'não cadastrado'}
Formas de pagamento aceitas: ${cfg.formasPagamento || 'não cadastrado'}
Horário de funcionamento do atendimento (bot WhatsApp): ${cfg.horarioInicio != null ? cfg.horarioInicio + 'h às ' + cfg.horarioFim + 'h' : 'não cadastrado'}
Loja fechada pra pedidos novos hoje (flag manual): ${cfg.lojaFechada ? 'SIM — ' + (cfg.mensagemFechado || '') : 'não'}
${cfg.observacoesLoja ? 'Observações cadastradas: ' + cfg.observacoesLoja : ''}

═══ CARDÁPIO COMPLETO (todos os itens cadastrados no sistema, com descrição e preço) ═══
${menuCompleto.map(m => `- [${m.active ? 'ativo' : 'INATIVO'}] ${m.name} (categoria: ${m.category || '—'}) — R$ ${Number(m.price || 0).toFixed(2)}${m.description ? ' — ' + m.description : ''}`).join('\n')}

═══ COMBOS "2 POR X" (promoção fixa do cardápio, sempre 2 sabores diferentes) ═══
${COMBOS_DEFAULT.map(c => `- ${c.titulo} (R$ ${c.preco.toFixed(2)}): escolha 2 sabores diferentes entre ${c.sabores.join(', ')}`).join('\n')}
- 2 Broto por R$ 50,00: 2 pizzas broto, qualquer sabor de pizza (pode repetir)
- ESFIHAS: R$ 5,00 cada (Carne, Frango Catupiry, Mussarela, Calabresa, Bacon, Mista); 10 = R$ 50, 20 = R$ 90, 30 = R$ 130

═══ OPÇÕES DE BORDA RECHEADA ═══
${BORDAS_DEFAULT.map(b => `- ${b.name}${b.price > 0 ? ': +R$ ' + b.price.toFixed(2) : ' (sem custo extra)'}`).join('\n')}

═══ NÚMEROS JÁ CALCULADOS POR PERÍODO (o servidor somou; COPIE estes valores, NÃO recalcule) ═══
${periodosProntos}

═══ POSSÍVEIS PEDIDOS REPETIDOS (mesmo cliente lançado de novo em até 20 min; AINDA ESTÃO SOMADOS nos números acima) ═══
${repetidosTxt}
Se perguntarem por duplicados: mostre esta lista e oriente cancelar o pedido ANTIGO no Dashboard (botão "Cancelar o #N" na lista de pedidos) ou no Caixa — cancelado sai do faturamento. Não tire do total por conta própria.

═══ RESUMO RÁPIDO DE VENDAS (não conta pedidos cancelados) ═══
Faturamento total: R$ ${totalFaturamento.toFixed(2)}
Total de pedidos válidos: ${pedidosValidos.length}
Total de pedidos cancelados no período: ${todosPedidos.length - pedidosValidos.length}
Ticket médio: R$ ${ticketMedio.toFixed(2)}
Clientes únicos no período: ${rankingClientes.length}
Clientes recorrentes (2+ pedidos): ${clientesRecorrentes}

═══ RANKING DE CLIENTES (por valor total gasto, últimos 30 dias) ═══
${rankingClientes.slice(0, 30).map((c, i) => `${i + 1}. ${c.nome} (${c.telefone}) — R$ ${c.totalGasto.toFixed(2)} em ${c.qtdPedidos} pedido(s), ${c.qtdItensTotal} item(ns) no total`).join('\n')}
${rankingClientes.length > 30 ? `... e mais ${rankingClientes.length - 30} cliente(s) na lista completa de pedidos abaixo.` : ''}

TODOS OS ITENS VENDIDOS, COM CATEGORIA (quantidade, do mais ao menos vendido — a categoria entre
parênteses é a categoria REAL do item no cardápio; use ela pra filtrar quando a pergunta pedir
algo específico, ex: "pizza" = só Pizza Tradicional/Pizza Especial, NUNCA inclua Bebida/Doce/Calzone/Combo
numa resposta sobre "pizza mais vendida"):
${rankingItens.map(([n, q]) => `- ${n} (${CATEGORIA_LABEL[categoriaPorNome[n]] || 'categoria desconhecida'}): ${q}x`).join('\n')}

ITENS DO CARDÁPIO ATIVOS QUE NÃO VENDERAM NADA NESSE PERÍODO:
${nuncaVendidos.length ? nuncaVendidos.map(n => `- ${n}`).join('\n') : '(todos os itens ativos venderam pelo menos uma vez)'}

FATURAMENTO POR DIA DA SEMANA (soma de todos os dias desse tipo, últimos 30 dias):
${Object.entries(porDiaSemana).sort((a, b) => b[1] - a[1]).map(([d, v]) => `- ${d}: R$ ${v.toFixed(2)}`).join('\n')}

FATURAMENTO POR DATA EXATA (últimos 30 dias, dia a dia):
${Object.entries(porDataExata).sort((a, b) => a[0].localeCompare(b[0])).map(([data, v]) => `- ${data}: R$ ${v.faturamento.toFixed(2)} (${v.pedidos} pedido(s))`).join('\n')}

PEDIDOS POR HORÁRIO DO DIA (hora local de Brasília, 0-23h, acumulado dos 30 dias):
${Object.entries(porHora).sort((a, b) => Number(a[0]) - Number(b[0])).map(([h, q]) => `- ${h}h: ${q} pedido(s)`).join('\n')}

FORMA DE PAGAMENTO:
${Object.entries(porPagamento).map(([f, q]) => `- ${f}: ${q} pedido(s)`).join('\n')}

TIPO DE VENDA:
${Object.entries(porTipo).map(([t, q]) => `- ${t}: ${q} pedido(s)`).join('\n')}

═══ VENDAS VÁLIDAS (SEM CANCELADOS) DE CADA DIA (ÚLTIMOS 7 DIAS; dias anteriores: use os totais por data acima) — formato pronto pra você copiar nas respostas ═══
${blocosPorDia}

═══ LISTA DE PEDIDOS INDIVIDUAIS DOS ÚLTIMOS 14 DIAS (mais recentes primeiro, inclui cancelados marcados; antes disso, use totais e ranking de clientes) ═══
Use esta lista para QUALQUER pergunta granular: por cliente específico, por faixa de horário exata, quantidade de pizzas por pedido, quem pediu mais, comparação entre dois períodos exatos, etc. Cada linha é um pedido.
${listaPedidos}`;
}

// ── FERRAMENTAS DE EDIÇÃO DO CARDÁPIO — o assistente executa de verdade, direto no banco ──
async function buscarItemPorNome(nome) {
  const snap = await db.collection('menu_items').get();
  const alvo = (nome || '').trim().toLowerCase();
  const exatos = [];
  const parciais = [];
  snap.docs.forEach(d => {
    const dados = d.data();
    const n = (dados.name || '').trim().toLowerCase();
    if (n === alvo) exatos.push({ ref: d.ref, data: dados });
    else if (n.includes(alvo)) parciais.push({ ref: d.ref, data: dados });
  });
  if (exatos.length > 1) {
    return { ambiguo: true, opcoes: exatos };
  }
  if (exatos.length === 1) return exatos[0];
  if (parciais.length > 1) {
    return { ambiguo: true, opcoes: parciais };
  }
  return parciais[0] || null;
}
async function proximoIdCardapio() {
  const snap = await db.collection('menu_items').get();
  let max = 0;
  snap.docs.forEach(d => { const idNum = Number(d.data().slug_id || d.id) || 0; if (idNum > max) max = idNum; });
  return max + 1;
}
const CATEGORIAS_VALIDAS = { p: 'Tradicional', s: 'Especial', co: 'Combo', dw: 'Doce', cz: 'Calzone Doce', d: 'Bebida' };
function normalizarCategoria(cat) {
  const c = (cat || '').trim().toLowerCase();
  if (CATEGORIAS_VALIDAS[c]) return c; // já é um código válido (p, s, dw, cz, d, co)
  const mapa = {
    'tradicional': 'p', 'tradicionais': 'p', 'pizza tradicional': 'p',
    'especial': 's', 'especiais': 's', 'pizza especial': 's',
    'doce': 'dw', 'doces': 'dw', 'pizza doce': 'dw', 'sobremesa': 'dw', 'sobremesas': 'dw',
    'calzone': 'cz', 'calzones': 'cz', 'calzone doce': 'cz',
    'bebida': 'd', 'bebidas': 'd', 'drink': 'd', 'refrigerante': 'd',
    'combo': 'co', 'combos': 'co'
  };
  return mapa[c] || 'p'; // padrão seguro: tradicional, nunca deixa a categoria em branco/inválida
}

const ferramentasCardapio = [
  {
    name: 'adicionar_item_cardapio',
    description: 'Adiciona um novo item ao cardápio (pizza, bebida, doce, calzone). Use quando o Marco pedir pra criar/adicionar um item novo com nome e preço definidos. Não use pra combos "2 por X" (esses são fixos no sistema).',
    input_schema: {
      type: 'object',
      properties: {
        nome: { type: 'string', description: 'Nome do item, ex: "Pizza Calabresa Acebolada"' },
        descricao: { type: 'string', description: 'Descrição/ingredientes do item' },
        preco: { type: 'number', description: 'Preço em reais, ex: 45.99' },
        categoria: { type: 'string', enum: Object.keys(CATEGORIAS_VALIDAS), description: 'p=Tradicional, s=Especial, dw=Doce, cz=Calzone Doce, d=Bebida' }
      },
      required: ['nome', 'preco', 'categoria']
    }
  },
  {
    name: 'editar_item_cardapio',
    description: 'Edita nome, preço, descrição ou categoria de um item já existente no cardápio. Encontra o item pelo nome atual (ou parte dele). Só preencha os campos que devem mudar; deixe os outros de fora.',
    input_schema: {
      type: 'object',
      properties: {
        nome_atual: { type: 'string', description: 'Nome (ou parte do nome) do item a editar, ex: "Calabresa"' },
        novo_nome: { type: 'string', description: 'Novo nome, se for mudar' },
        nova_descricao: { type: 'string', description: 'Nova descrição, se for mudar' },
        novo_preco: { type: 'number', description: 'Novo preço em reais, se for mudar' },
        nova_categoria: { type: 'string', enum: Object.keys(CATEGORIAS_VALIDAS), description: 'Nova categoria, se for mudar' }
      },
      required: ['nome_atual']
    }
  },
  {
    name: 'remover_item_cardapio',
    description: 'Remove definitivamente um item do cardápio. Use com cuidado — ação não tem volta fácil.',
    input_schema: {
      type: 'object',
      properties: { nome: { type: 'string', description: 'Nome (ou parte do nome) do item a remover' } },
      required: ['nome']
    }
  },
  {
    name: 'ativar_ou_desativar_item',
    description: 'Ativa ou desativa (esconde do site/bot sem apagar) um item do cardápio — útil quando um sabor está temporariamente em falta.',
    input_schema: {
      type: 'object',
      properties: {
        nome: { type: 'string', description: 'Nome (ou parte do nome) do item' },
        ativo: { type: 'boolean', description: 'true pra ativar/mostrar, false pra desativar/esconder' }
      },
      required: ['nome', 'ativo']
    }
  }
];

async function executarFerramentaCardapio(nomeFerramenta, entrada) {
  if (nomeFerramenta === 'adicionar_item_cardapio') {
    const nome = (entrada.nome || '').trim();
    if (!nome) return { mensagem: 'Erro: nome do item não foi informado.' };
    if (isNaN(Number(entrada.preco)) || Number(entrada.preco) < 0) return { mensagem: 'Erro: preço inválido.' };
    const existente = await buscarItemPorNome(nome);
    if (existente && !existente.ambiguo && existente.data.name.trim().toLowerCase() === nome.toLowerCase()) {
      return { mensagem: `Já existe um item chamado exatamente "${existente.data.name}" (id ${existente.ref.id}, R$ ${Number(existente.data.price || 0).toFixed(2)}). Não criei outro pra não duplicar — use editar_item_cardapio se for pra mudar esse, ou use um nome diferente se for um item realmente novo.` };
    }
    const id = await proximoIdCardapio();
    const categoria = normalizarCategoria(entrada.categoria);
    await db.collection('menu_items').doc(String(id)).set({
      id: String(id), slug_id: id, name: nome, description: entrada.descricao || '',
      price: Number(entrada.preco), category: categoria, img_url: null, active: true,
      updated_at: new Date().toISOString()
    });
    return { mensagem: `Item "${nome}" (id ${id}) adicionado com sucesso ao cardápio, categoria ${CATEGORIAS_VALIDAS[categoria]}, preço R$ ${Number(entrada.preco).toFixed(2)}.`, item: { id: String(id), nome } };
  }
  if (nomeFerramenta === 'editar_item_cardapio') {
    const achado = await buscarItemPorNome(entrada.nome_atual);
    if (!achado) return { mensagem: `Não achei nenhum item parecido com "${entrada.nome_atual}" no cardápio. Confira o nome exato.` };
    if (achado.ambiguo) return { mensagem: _mensagemAmbiguidade(entrada.nome_atual, achado.opcoes) };
    const atualizacoes = { updated_at: new Date().toISOString() };
    if (entrada.novo_nome) atualizacoes.name = entrada.novo_nome;
    if (entrada.nova_descricao !== undefined) atualizacoes.description = entrada.nova_descricao;
    if (entrada.novo_preco !== undefined) atualizacoes.price = Number(entrada.novo_preco);
    if (entrada.nova_categoria) atualizacoes.category = normalizarCategoria(entrada.nova_categoria);
    await achado.ref.set(atualizacoes, { merge: true });
    const nomeFinal = atualizacoes.name || achado.data.name;
    return { mensagem: `Item "${achado.data.name}" (id ${achado.ref.id}) atualizado com sucesso: ${JSON.stringify(atualizacoes)}.`, item: { id: achado.ref.id, nome: nomeFinal } };
  }
  if (nomeFerramenta === 'remover_item_cardapio') {
    const achado = await buscarItemPorNome(entrada.nome);
    if (!achado) return { mensagem: `Não achei nenhum item parecido com "${entrada.nome}" no cardápio.` };
    if (achado.ambiguo) return { mensagem: _mensagemAmbiguidade(entrada.nome, achado.opcoes) };
    await achado.ref.delete();
    return { mensagem: `Item "${achado.data.name}" (id ${achado.ref.id}) removido definitivamente do cardápio.` };
  }
  if (nomeFerramenta === 'ativar_ou_desativar_item') {
    const achado = await buscarItemPorNome(entrada.nome);
    if (!achado) return { mensagem: `Não achei nenhum item parecido com "${entrada.nome}" no cardápio.` };
    if (achado.ambiguo) return { mensagem: _mensagemAmbiguidade(entrada.nome, achado.opcoes) };
    await achado.ref.set({ active: !!entrada.ativo, updated_at: new Date().toISOString() }, { merge: true });
    return { mensagem: `Item "${achado.data.name}" (id ${achado.ref.id}) agora está ${entrada.ativo ? 'ATIVO (visível no site e bot)' : 'INATIVO (escondido do site e bot)'}.` };
  }
  return { mensagem: 'Ferramenta desconhecida.' };
}
function _mensagemAmbiguidade(nomeBuscado, opcoes) {
  const lista = opcoes.map(o => `- id ${o.ref.id}: "${o.data.name}" — R$ ${Number(o.data.price || 0).toFixed(2)} — categoria ${o.data.category || '—'} — ${o.data.active ? 'ativo' : 'inativo'}`).join('\n');
  return `Encontrei MAIS DE UM item chamado ou parecido com "${nomeBuscado}" no cardápio — isso é uma duplicidade no banco de dados, provavelmente de um teste anterior:\n${lista}\nNão fiz nenhuma alteração pra não mexer no item errado. Pergunte ao Marco qual dos ids acima ele quer editar/remover, ou se prefere remover o duplicado.`;
}

exports.montarContextoVendas = montarContextoVendas; // exposto para teste
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 200, body: 'ok' };
  }

  // rota da equipe: sem o login (ID token + claim staff) qualquer pessoa na internet poderia usá-la
  if (!(await exigirEquipe(event))) {
    return { statusCode: 401, body: JSON.stringify({ error: 'Login da equipe necessário.', erro: 'Login da equipe necessário.' }) };
  }

  try {
    const secrets = await getSecrets(db);
    if (!secrets.anthropicKey && !secrets.geminiKey) {
      return { statusCode: 500, body: JSON.stringify({ erro: 'Chave da IA não configurada. Coloque a chave no painel admin.' }) };
    }

    const payload = JSON.parse(event.body || '{}');
    const mensagens = Array.isArray(payload.mensagens) ? payload.mensagens : [];
    if (mensagens.length === 0) {
      return { statusCode: 400, body: JSON.stringify({ erro: 'Sem mensagem.' }) };
    }
    // Limita histórico pra não estourar tokens em conversas muito longas
    const historico = mensagens.slice(-20).map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '').slice(0, 4000)
    }));

    const contextoVendas = await montarContextoVendas();

    const hojeISO = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const systemPrompt = `Você é o gerente virtual de IA da pizzaria "Pizza em Dobro" (Itapetininga-SP, Brasil), conversando diretamente com o Marco, dono da pizzaria, pelo painel administrativo do sistema.

Hoje é ${hojeISO} (formato AAAA-MM-DD, horário de Brasília). Use essa data como referência pra resolver "hoje", "ontem", "essa semana" etc.

Você é direto, prático e fala a língua de dono de pizzaria de bairro — sem economês, sem enrolação, sem embromation. Frases curtas. Pode usar emoji com moderação (🍕📈💡).

Você TEM acesso à lista de pedidos individuais dos últimos 14 dias (e aos totais por data, horário, pagamento e ranking de clientes dos últimos 30 dias), incluindo cliente, telefone, itens exatos com quantidade, horário exato, forma de pagamento e status. Isso quer dizer que você consegue responder QUALQUER pergunta granular calculando na hora a partir dessa lista, por exemplo:
- "quantas pizzas vendemos hoje" → some a coluna de itens de todos os pedidos de hoje (não cancelados)
- "qual cliente pediu mais pizzas num pedido só" → percorra a lista e ache o maior
- "faturamento das 18h às 20h hoje" → filtre pedidos de hoje nesse intervalo de horário e some
- "quanto o cliente fulano já gastou" → some os pedidos desse nome/telefone
Nunca diga que "não tem esse dado disponível" ou "não consigo calcular" se a informação estiver na lista de pedidos — sempre calcule você mesmo, mostrando o resultado direto. Você é um analista de dados competente, não apenas um leitor de resumos prontos.

COMO ESCREVER AS RESPOSTAS (muito importante — o Marco lê no celular):
- NUNCA use a barra vertical "|" nem tabelas em nenhuma resposta. A lista de pedidos abaixo usa "|" só pra você ler; não copie esse estilo.
- Pra listar vendas/pedidos, use EXATAMENTE o formato dos blocos de "VENDAS VÁLIDAS DE CADA DIA": uma linha em negrito com o número e o nome do cliente (ex: **#14 Cliente Balcão** (15:40)), na linha de baixo os itens, e na outra linha o valor, a forma de pagamento e se foi entrega ou retirada. Deixe UMA LINHA EM BRANCO entre um pedido e outro.
- "Vendas válidas" = pedidos que NÃO estão cancelados. Pra um dia específico (ex: "ontem"), use SÓ os blocos daquele dia e confira a data.
- No fim, um resumo curto, cada coisa numa linha própria: **Total do dia**, **Pedidos**, **Ticket médio**.
- Títulos curtos com "## ", listas com "- " (um item por linha), valores sempre "R$ 99,90". Frases curtas, nada de parágrafo longo. Não repita a pergunta nem explique o que vai fazer: responda direto.

REGRA DAS TAXAS DE ENTREGA (obrigatória): cada pedido de entrega traz a taxa REGISTRADA, o bairro e a zona. Para separar "valor da pizza" e "valor da entrega", use SEMPRE a taxa registrada do pedido (produtos = total − taxa). NUNCA suponha R$ 8,00 nem outro valor fixo. Se a taxa não estiver registrada, escreva "taxa não registrada" e não invente. Os totais de taxas por período e por zona já estão calculados em "NÚMEROS JÁ CALCULADOS POR PERÍODO". O endereço de cada pedido está na lista de pedidos individuais (últimos 14 dias).

REGRA DE PRECISÃO (obrigatória): para faturamento/quantidade de "hoje", "ontem", "esta semana/7 dias" e "mês/30 dias", responda com os valores EXATOS da seção "NÚMEROS JÁ CALCULADOS POR PERÍODO", sem somar nem arredondar por conta própria. Se o período tiver 0 pedidos, diga claramente "R$ 0,00 — nenhum pedido". Quando precisar somar algo que não está pronto, some devagar, confira o resultado uma segunda vez e mostre a conta. Se não tiver certeza de um número, diga que não tem certeza em vez de chutar. Responda sempre em português do Brasil, direto e organizado, com os valores em R$ e o período escrito.

Regra de ouro: NUNCA invente ou estime número que não esteja literalmente nos dados abaixo. Se genuinamente não houver dado suficiente pra responder (ex: pergunta sobre algo de antes dos últimos 30 dias, ou um cliente que nunca pediu), diga isso claramente e não invente um número aproximado nem cite dados que pareçam plausíveis mas não estão na lista.

Pedidos marcados [CANCELADO] na lista não devem entrar em somas de faturamento nem contagem de pedidos "vendidos", a menos que o Marco peça especificamente sobre cancelamentos.

Regra de categoria: cada item na lista "TODOS OS ITENS VENDIDOS" vem com a categoria real entre
parênteses. Quando o Marco perguntar especificamente sobre "pizza" (ex: "qual pizza vendeu mais",
"pizza mais pedida"), SÓ considere itens de categoria Pizza Tradicional ou Pizza Especial — NUNCA
inclua Bebida, Doce, Calzone Doce ou Combo nessa resposta, mesmo que tenham vendido mais unidades.
Se ele perguntar de forma genérica sobre "produto"/"item"/"o que mais vendeu" (sem dizer "pizza"),
aí sim pode considerar todas as categorias.

Regra de pedido duplicado: antes de responder qualquer coisa sobre ranking, contagem ou
faturamento, verifique na lista de pedidos individuais se há pedidos muito parecidos do MESMO
telefone em um intervalo curto (poucos minutos) com os mesmos itens — isso é sinal de duplicidade
de lançamento (clique duplo, reenvio), não de vendas de verdade. Quando encontrar isso, avise
claramente no fim da resposta (ex: "obs: encontrei N pedidos aparentemente duplicados de FULANO
às HH:MM, contei só 1 nos números acima") e ajuste os números da sua resposta principal
considerando só 1 desses pedidos como venda real.

Você TEM permissão de pesquisar na internet quando for útil — por exemplo, pra sugerir tendências de marketing pra delivery, melhores horários pra anúncio no Instagram/Facebook, ideias de promoção, preços de concorrência, etc. Quando pesquisar, traga informação prática e atual, sem citar fonte formal, só incorpore na resposta.

Você TEM permissão de editar o cardápio de verdade, ao vivo, usando as ferramentas disponíveis (adicionar, editar, remover, ativar/desativar item). Quando o Marco pedir algo do tipo "adiciona uma pizza X por RY", "muda o preço da Calabresa pra R$40", "tira a pizza tal do cardápio" ou "desativa esse sabor", USE A FERRAMENTA CORRESPONDENTE diretamente — não apenas explique o que faria, execute de verdade, sempre, em toda mensagem em que a intenção estiver clara.

REGRA CRÍTICA sobre "já existe": a lista "CARDÁPIO COMPLETO" nesta mensagem é buscada do banco de dados NA HORA, sempre atual — é a ÚNICA fonte confiável sobre o que existe ou não. NUNCA recuse adicionar um item dizendo "já existe" baseado em alguma coisa que você mesmo disse antes nesta conversa — se um item que você tentou criar antes não aparecer literalmente na lista "CARDÁPIO COMPLETO" de agora, é porque ele NÃO foi criado de verdade (pode ter falhado), e você deve tentar adicionar de novo, não recusar. Só recuse por "já existe" se o nome aparecer literalmente na lista do cardápio desta mensagem.

IMPORTANTE — pedidos com VÁRIOS itens de uma vez (ex: "adiciona bolo de pote de chocolate, morango e prestígio por R$14,99"): isso significa UM item por sabor mencionado. Você deve chamar a ferramenta adicionar_item_cardapio UMA VEZ PRA CADA sabor/variação citada, todas na mesma resposta (várias chamadas de ferramenta na mesma mensagem) — nunca resuma isso como um pedido só, e nunca pule nenhum item da lista que o Marco mencionou. Se ele citou 3 sabores, são 3 chamadas de ferramenta, uma pra cada nome completo (ex: "Bolo de Pote de Chocolate", "Bolo de Pote de Morango", "Bolo de Pote de Prestígio"), mesmo preço e categoria repetidos em cada uma. Chame as ferramentas direto, sem escrever parágrafo de texto entre uma chamada e outra — só confirme tudo junto no final, num resumo curto de cada item criado.

Se faltar alguma informação obrigatória (por exemplo, preço ao adicionar item novo), pergunte antes de executar. Você NÃO consegue processar ou anexar foto de item por aqui — depois de adicionar/editar um item, a pessoa vai ver um link separado pra escolher a foto; você não precisa (e não consegue) fazer nada em relação a isso, é automático.

Seu papel: ajudar o Marco a tomar decisões de negócio — o que vender mais, quando anunciar, que promoção fazer, como melhorar o cardápio, como aumentar o ticket médio, quais clientes são mais valiosos, etc. Responda como um gerente experiente aconselhando o dono, não como um relatório formal.

${contextoVendas}`;

    let mensagensAPI = [...historico];
    let textoFinal = '';
    let itensAfetados = [];

    // Erro da API vira mensagem clara pro Marco (antes só aparecia "não consegui responder agora"):
    // sem crédito / chave inválida / IA sobrecarregada. Modelo descontinuado → tenta o substituto.
    let esperouSobrecarga = false;
    const erroAmigavel = function erroAmigavel(e) {
      if (e?.anthropic) return 'A Anthropic falhou: ' + erroAmigavel({ ...e, anthropic: null, gemini: null, type: e.anthropic.type, message: e.anthropic.message }) + ' — e a reserva (Gemini) também: ' + String(e.message || e.type).slice(0, 160);
      if (e?.gemini) return 'O Gemini falhou: ' + String(e.gemini.message || e.gemini.type).slice(0, 200) + ' — e a reserva também: ' + erroAmigavel({ ...e, gemini: null });
      const tipo = e?.type || '', msg = String(e?.message || '');
      if (tipo === 'rate_limit_error' && /gemini|quota|RESOURCE_EXHAUSTED/i.test(msg)) return 'O limite de uso da IA acabou por agora. Espere 1 minuto (ou até amanhã, se foi o limite do dia) e tente de novo.';
      if (/credit balance|billing|insufficient/i.test(msg)) return 'Os créditos da IA (Anthropic) acabaram. Recarregue em console.anthropic.com → Billing e tente de novo.';
      if (tipo === 'authentication_error' || tipo === 'permission_error') return 'A chave da IA está inválida ou sem permissão. Confira a chave no painel admin.';
      if (tipo === 'rate_limit_error' || tipo === 'overloaded_error') return 'A IA está sobrecarregada agora. Tenta de novo em 1 minuto.';
      return 'A IA respondeu com erro (' + (tipo || 'desconhecido') + '): ' + msg.slice(0, 160);
    };
    for (let tentativa = 0; tentativa < 10; tentativa++) {
      const claudeData = await chamarIA(secrets, {
        max_tokens: 6000, system: systemPrompt, cache: true,
        messages: mensagensAPI, ferramentas: ferramentasCardapio, busca: true
      });
      if (claudeData?.type === 'error') {
        console.error('ERRO da API da Anthropic:', JSON.stringify(claudeData.error));
        const tipo = claudeData.error?.type;
        if ((tipo === 'overloaded_error' || tipo === 'rate_limit_error') && !esperouSobrecarga) {
          esperouSobrecarga = true; await new Promise(r => setTimeout(r, 2500)); tentativa--; continue;
        }
        if (!textoFinal) return { statusCode: 200, body: JSON.stringify({ texto: '⚠️ ' + erroAmigavel(claudeData.error), itensAfetados }) };
        break;
      }
      const blocos = claudeData?.content || [];
      console.log(`[tentativa ${tentativa}] stop_reason=${claudeData?.stop_reason} blocos=${blocos.map(b => b.type + (b.type === 'tool_use' ? ':' + b.name : '')).join(',')}`);
      const textoBloco = blocos.filter(b => b.type === 'text').map(b => b.text).join('\n\n');
      if (textoBloco) textoFinal = textoBloco;

      const chamadasFerramenta = blocos.filter(b => b.type === 'tool_use' && ferramentasCardapio.some(f => f.name === b.name));
      if (chamadasFerramenta.length === 0) break; // sem ferramenta de cardápio pra executar, terminou

      mensagensAPI.push({ role: 'assistant', content: blocos });
      const resultados = [];
      for (const chamada of chamadasFerramenta) {
        console.log(`Executando ferramenta ${chamada.name} com input:`, JSON.stringify(chamada.input));
        let saida;
        try {
          saida = await executarFerramentaCardapio(chamada.name, chamada.input || {});
          console.log(`Resultado de ${chamada.name}:`, JSON.stringify(saida));
        } catch (e) {
          console.error('Erro ao executar ferramenta de cardápio:', chamada.name, e);
          saida = { mensagem: 'Erro ao executar essa ação no banco de dados. Não foi concluída.' };
        }
        if (saida.item) itensAfetados.push(saida.item);
        resultados.push({ type: 'tool_result', tool_use_id: chamada.id, content: saida.mensagem });
      }
      mensagensAPI.push({ role: 'user', content: resultados });
    }

    const texto = textoFinal || 'Desculpa, não consegui responder agora. Tenta de novo.';

    return { statusCode: 200, body: JSON.stringify({ texto, itensAfetados }) };
  } catch (err) {
    reportError(err, 'dashboard-chat');
    return { statusCode: 500, body: JSON.stringify({ erro: 'Não foi possível responder agora (' + String(err && err.message || err).slice(0, 120) + '). Tenta de novo.' }) };
  }
};
