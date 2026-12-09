// ══════════════════════════════════════════════════════════
//  COLAR PEDIDO (WhatsApp → Caixa)
//  A IA só identifica QUAL item do cardápio real e QUAL borda real
//  o cliente pediu — nunca inventa nome nem preço. Preço sempre vem
//  do DEFAULT_MENU/BORDAS_DEFAULT, igual a qualquer outra venda.
//  Itens que a IA não reconhecer com certeza viram um aviso manual
//  no carrinho, nunca são adicionados "no escuro".
// ══════════════════════════════════════════════════════════
// chave da IA agora fica só no servidor (server/parse-order.js) — nunca mais exposta aqui

function abrirColarPedido(){
  if(cart.length>0){
    const manter=confirm('Já tem item no carrinho (de um pedido anterior ou em andamento).\n\nOK = manter esses itens e ADICIONAR o pedido colado a eles.\nCancelar = ESVAZIAR o carrinho antes de colar o novo pedido (recomendado se o carrinho é de outro pedido).');
    if(!manter){ cart=[]; atualizarBarraCarrinho(); }
  }
  document.getElementById('colar-texto').value='';
  document.getElementById('colar-tel').value='';
  { const cn=document.getElementById('colar-nome'); if(cn) cn.value=''; }
  document.getElementById('colar-status').textContent='';
  openModal('modal-colar');
}

async function interpretarPedidoColado(){
  const texto=document.getElementById('colar-texto').value.trim();
  if(!texto){ alert('Cole a mensagem do cliente primeiro.'); return; }
  // sem nome do cliente não converte: a comanda não pode sair sem saber de quem é o pedido
  const campoNome=document.getElementById('colar-nome');
  if(!nomeDoClienteNoConversor(texto)){
    alert('Falta o NOME do cliente.\n\nDigite no campo "Nome do cliente" o nome que aparece no topo da conversa do WhatsApp e toque em Interpretar de novo.');
    if(campoNome){ campoNome.style.borderColor='#e71d36'; campoNome.focus(); }
    return;
  }
  if(campoNome) campoNome.style.borderColor='';
  const btn=document.getElementById('colar-btn');
  const status=document.getElementById('colar-status');
  btn.disabled=true; btn.style.opacity='.5';
  status.style.color='var(--sub)';
  status.textContent='🤖 Interpretando o pedido...';

  const nomesCardapio=DEFAULT_MENU.map(i=>i.n);
  const nomesBordas=BORDAS_DEFAULT.map(b=>b.name);
  const nomesAcrescimos=ACRESCIMOS_DEFAULT.map(a=>a.name);
  const faixasCombo=(typeof COMBOS_DEFAULT!=='undefined'?COMBOS_DEFAULT:[]).map(c=>
    `- 2 Por R$ ${c.preco.toFixed(2).replace('.',',')}: escolha 2 sabores DIFERENTES entre ${c.sabores.join(', ')}`
  ).join('\n');
  const systemPrompt=`Você interpreta pedidos de pizzaria colados de conversas de WhatsApp (o texto pode vir bagunçado, com quebras de linha, gírias, informação fora de ordem) e devolve APENAS um JSON válido, sem texto antes ou depois, sem markdown, no formato exato:

{"cliente":{"nome":string|null,"telefone":string|null,"endereco":{"rua":string|null,"numero":string|null,"complemento":string|null,"bairro":string|null}},
"pagamento":{"forma_principal":string|null,"misto":[{"metodo":string,"valor":number|null}]|null},
"entrega":"entrega"|"retirada"|null,"troco_para":number|null,"observacao_geral":string|null,
"itens":[{"tipo":"normal"|"meia_a_meia"|"combo","nome_cardapio":string|null,"nome_cardapio_2":string|null,"combo_faixa":number|null,"esfihas":[{"sabor":string,"qtd":number}]|null,"esfihas_total":number|null,"qtd":number,"borda":string|null,"acrescimos":[string],"remover":[string],"observacao":string|null}]}

CARDÁPIO REAL — "nome_cardapio" e "nome_cardapio_2" DEVEM ser EXATAMENTE um destes nomes (copie a grafia exata), ou null se não tiver certeza absoluta: ${JSON.stringify(nomesCardapio)}
BORDAS REAIS — "borda" DEVE ser EXATAMENTE um destes nomes, ou null: ${JSON.stringify(nomesBordas)}
ACRÉSCIMOS REAIS (R$ 7,00 cada) — "acrescimos" só pode ter nomes DESTA lista (ex: "mais bacon", "com catupiry extra", "adicional de cheddar" → o nome correspondente); [] se não pediu: ${JSON.stringify(nomesAcrescimos)}
ENTREGA/RETIRADA — "entrega": "retirada" se o cliente disser que vai buscar/retirar/pegar no local/"vou aí"; "entrega" se pedir entrega ou passar endereço; null se não ficou claro. "troco_para": valor (número) se o cliente disser que paga em dinheiro e precisa de troco pra tal valor (ex: "troco pra 100" → 100); senão null. "observacao_geral": recado do cliente sobre o PEDIDO todo (ex: "ponto de referência: portão azul", "sem pressa", "tocar o interfone") em uma frase curta, ou null.
SEJA FLEXÍVEL com a forma de escrever: aceite gírias, abreviações ("calabreza", "mussa", "frango c/ cat"), erros de digitação, mensagens longas, listas com marcadores ou emojis, o formato do pedido do próprio site ("NOVO PEDIDO - SITE OFICIAL"), pedidos de várias pizzas/bebidas/esfihas/doces/calzones numa mensagem só, e informações fora de ordem. Reconheça bebidas e doces do cardápio também (tipo "normal"). Se um sabor não existir no cardápio, use null no nome e explique em "observacao" (nunca troque por outro).

FAIXAS DE COMBO "2 POR X" (promoção fixa — use EXATAMENTE estas faixas e sabores, nunca invente combinação ou preço):
${faixasCombo}

REGRAS CRÍTICAS (siga à risca, erros aqui atrapalham o funcionamento real da pizzaria):

1. UMA PIZZA FÍSICA = UM ÚNICO ITEM no array "itens". Se o cliente pedir "meia sabor A, meia sabor B", isso é UMA pizza só: gere um único objeto com "tipo":"meia_a_meia", "nome_cardapio":"A" (primeiro sabor mencionado), "nome_cardapio_2":"B" (segundo sabor). NUNCA crie um item separado para A e outro para B. NUNCA repita a mesma pizza duas vezes. Meia a meia NUNCA vira combo "2 por X" nem entra em promoção: é sempre "tipo":"meia_a_meia", cobrada pelo valor do sabor mais caro.

2. NUNCA troque ou "adivinhe" um sabor parecido — use exatamente o nome que o cliente disse, procurando a correspondência exata na lista do cardápio. Se o cliente disse "Toscana", o item é "Toscana", nunca "Napolitana" ou qualquer outro nome.

3. "remover" é APENAS para ingredientes que o cliente pediu para TIRAR (ex: "sem cebola" → remover:["cebola"]). NUNCA coloque frases, explicações ou descrições do pedido dentro de "remover" — só nomes curtos de ingredientes. Pedidos para ADICIONAR ou AUMENTAR algo (ex: "bastante azeitona", "mais queijo", "capricha no queijo") NÃO vão em "remover" — vão em "observacao" como um aviso curto pro atendente.

4. "observacao" é uma nota CURTA (uma frase) só quando há algo que o atendente precisa saber e não cabe nos outros campos. Nunca copie o texto inteiro da mensagem ali.

5. Pagamento: se o cliente mencionar MAIS DE UMA forma de pagamento pro mesmo pedido (ex: "30 no dinheiro e o resto no crédito"), preencha "pagamento.misto" com uma entrada por forma e o valor de cada uma (use null se o valor de uma parte não foi dito, tipo "o resto"). "forma_principal" deve ser a primeira forma mencionada. Se for só uma forma de pagamento, preencha apenas "forma_principal" e deixe "misto":null.

6. Extraia nome, telefone e endereço (rua, bairro/condomínio) exatamente como o cliente escreveu, cada pedaço no campo certo — ver regra 6.1 sobre o número, que é o campo que mais causa erro de entrega quando sai errado.

6.1. NÚMERO DA CASA/APARTAMENTO — CRÍTICO, é o dado que mais causa erro de entrega quando se perde. O número quase nunca vem sozinho nem formatado — procure ATIVAMENTE por ele no texto INTEIRO, não só na frase que parece o "endereço":
   - Pode vir logo depois do nome da rua ("Rua das Flores 123", "Rua das Flores, 123") — nesse caso "numero":"123".
   - Pode vir sozinho, sem nome de rua junto, às vezes numa linha separada ou depois de "nº", "n°", "numero", "número", "casa", "apto", "ap", "bloco" (ex: "nº 45", "casa 45", "apto 302 bloco B") — extraia o número mesmo sem o nome da rua por perto; NUNCA descarte um número só porque ele está "solto" no texto.
   - NUNCA confunda com: número de telefone (vai em "telefone", não em "numero"), valor em dinheiro/troco (ex: "pago com 50"), quantidade de pizza, ou número que faz parte do NOME de um bairro/condomínio (ex: "Condomínio Vila 3", "Jardim das Indústrias II" — isso é "bairro", não "numero").
   - Se o cliente mencionou rua/bairro mas em NENHUM lugar do texto há um número de casa/apartamento reconhecível, "numero" fica null — não invente, mas também não desista de procurar antes de decidir que não tem.

EXEMPLOS SÓ DE NÚMERO (pra fixar o padrão, endereço completo fora deles pode variar):
"Rua Sete de Setembro 452, Vila Nova" → {"rua":"Rua Sete de Setembro","numero":"452","complemento":null,"bairro":"Vila Nova"}
"pode entregar na Rua dos Ipês\nnº 78\napto 12" → {"rua":"Rua dos Ipês","numero":"78","complemento":"apto 12","bairro":null}
"endereço 205" (sem nome de rua) → {"rua":null,"numero":"205","complemento":null,"bairro":null}
"Jardim Paulista, perto do mercado" (sem nenhum número em lugar nenhum do texto) → {"rua":null,"numero":null,"complemento":null,"bairro":"Jardim Paulista"}

7. "cliente.nome" é EXCLUSIVAMENTE o nome de uma PESSOA. NUNCA coloque ali nome de rua, avenida, bairro, condomínio ou qualquer trecho de endereço — isso vai em "cliente.endereco". Se o texto tiver algo como "Rua das Palmeiras, 205" ou "Av. Brasil 90", isso é endereço, nunca nome. Se não houver um nome de pessoa claro e separado do endereço, "cliente.nome" deve ser null — nunca "adivinhe" um nome usando parte do endereço.

8. "borda" É INDIVIDUAL DE CADA ITEM e só pode ser preenchida se o cliente pediu uma borda recheada EXPLICITAMENTE para aquela pizza específica (ex: "borda de catupiry", "borda recheada de chocolate"). Muitos sabores do cardápio já contêm palavras como "Catupiry" no PRÓPRIO NOME/descrição (ex: "Frango Catupiry", "Calabresa Piry", "Franqueijo Piry") — isso é o RECHEIO da pizza, não é pedido de borda, e NUNCA deve fazer você preencher "borda" nesse item nem em nenhum outro. Preencher "borda" em um item nunca deve influenciar os outros itens do pedido — cada item é avaliado sozinho, olhando só o que foi dito sobre ELE. Na dúvida, "borda":null.

9. COMBO "2 por X": se o cliente pedir um combo (duas pizzas de sabores diferentes por um preço fixo, ex: "quero o 2 por 65", "o combo de mussarela com calabresa"), use "tipo":"combo". Preencha "nome_cardapio" com o 1º sabor e "nome_cardapio_2" com o 2º sabor, EXATAMENTE como aparecem na lista de FAIXAS DE COMBO acima (nunca do cardápio normal). Preencha "combo_faixa" com o valor da faixa (65, 75, 80 ou 85) SE o cliente disse o preço/faixa explicitamente — senão deixe "combo_faixa":null, o sistema descobre sozinho pelos 2 sabores. Se o cliente pedir as 2 pizzas do combo com o MESMO sabor, repita o sabor nos dois campos. Se não tiver certeza se é combo ou 2 pizzas avulsas, ou não tiver certeza da faixa/sabores, prefira "tipo":"normal" com um item pra cada sabor (nunca invente uma faixa de combo que o cliente não pediu claramente).

10. BROTO E ESFIHA: a pizzaria NÃO vende mais pizza broto nem esfiha. Se o cliente pedir broto ou esfiha, NÃO monte combo nem item de broto/esfiha: gere um item {"tipo":"normal","nome_cardapio":null,"qtd":1,"observacao":"NÃO VENDEMOS: <o que ele pediu>"} pra equipe avisar o cliente.

11. (sem esfihas no cardápio — veja a regra 10)

12. REFRIGERANTE: o cardápio tem UMA garrafa por marca (Coca-Cola 1.5L, Fanta 1.5L, Kuat 2L, Tubaína 2L). Se o cliente pedir refri de 2 litros, lata, 600ml ou sem tamanho, use o item da MESMA marca do cardápio: "coca 2 litros" → "Coca-Cola 1.5L", "fanta 2l" → "Fanta 1.5L", "guaraná 2 litros" → "Kuat 2L", "tubaína" → "Tubaína 2L". Se ele não disser a marca ("um refri de 2l"), use nome_cardapio null e observacao "refri sem marca — perguntar qual".
13. APELIDOS DE SABOR: "piri", "piry", "pirí", "catupiri", "requeijão" e "cremoso" querem dizer CATUPIRY. "calabresa piri" = "Calabresa Piry"; "frango piri", "frango com catupiri" ou "frango com requeijão" = "Frango Catupiry"; "franqueijo piri" = "Franqueijo Piry"; "toscana piri" = "Toscana Piry". Sempre devolva em nome_cardapio o nome EXATO do cardápio mais parecido — nunca deixe nome_cardapio vazio por não ter certeza: escolha o sabor mais provável e explique a dúvida em "observacao".

CONVERSA INTEIRA: o texto colado pode ser a conversa toda entre ATENDENTE e CLIENTE (as perguntas/ofertas do atendente aparecem junto). Conte só o que o CLIENTE pediu ou CONFIRMOU ("Sim" em resposta a uma pergunta do atendente confirma o que foi perguntado). Mensagens soltas do cliente em momentos diferentes ("E duas cocas", "E a coca", "Então vou querer uma broto") somam ao MESMO pedido — não duplique o que ele só repetiu ou confirmou. Erros de digitação do cliente são normais ("esfilha", "cocas", "brisola").

EXEMPLO (cardápio ilustrativo, não é o real — é só pra você entender o padrão esperado):
Texto recebido: "oi, meu nome é Ana. quero uma meia Frango meia Calabresa, borda catupiry, sem cebola, bem carregado na azeitona por favor. Pagamento: 20 no pix e o resto na entrega em dinheiro. Rua das Flores 123"
JSON esperado:
{"cliente":{"nome":"Ana","telefone":null,"endereco":{"rua":"Rua das Flores","numero":"123","complemento":null,"bairro":null}},
"pagamento":{"forma_principal":"Pix","misto":[{"metodo":"Pix","valor":20},{"metodo":"Dinheiro","valor":null}]},
"itens":[{"tipo":"meia_a_meia","nome_cardapio":"Frango","nome_cardapio_2":"Calabresa","qtd":1,"borda":"Catupiry","remover":["cebola"],"observacao":"cliente pediu bem carregado na azeitona"}]}

CONTRAEXEMPLO (mostra a regra 8 — sabor com "catupiry" no nome NÃO é borda — e a regra 6.1, número solto sem rua):
Texto recebido: "quero uma Frango Catupiry e uma Atum, endereço 205, cartão débito"
JSON esperado:
{"cliente":{"nome":null,"telefone":null,"endereco":{"rua":null,"numero":"205","complemento":null,"bairro":null}},
"pagamento":{"forma_principal":"Cartão de Débito","misto":null},
"itens":[{"tipo":"normal","nome_cardapio":"Frango Catupiry","nome_cardapio_2":null,"qtd":1,"borda":null,"remover":[],"observacao":null},{"tipo":"normal","nome_cardapio":"Atum","nome_cardapio_2":null,"qtd":1,"borda":null,"remover":[],"observacao":null}]}
(repare: "Catupiry" aqui é parte do NOME do sabor, nenhum dos dois itens pediu borda, então "borda" fica null nos dois — mesmo a palavra "catupiry" aparecendo no texto. E "205" virou "numero" mesmo sem nome de rua junto — nunca jogue um número solto fora.)`;

  try{
    // 1ª tentativa; se a IA devolver algo que não é JSON (acontece com mensagem muito bagunçada), tenta de novo uma vez
    const sitEsf=extrairEsfihasDoSite(texto), textoIA=sitEsf.itens.length?sitEsf.texto:texto;
    const casa=lerComandaDaCasa(texto); // cupom nosso colado de volta: lido direto, sem IA
    let parsed=casa, ultimoErro=null;
    for(let tentativa=0;tentativa<2&&!parsed;tentativa++){
      try{
        const r=await fetch('/api/parse-order',{
          method:'POST',
          headers:await cabecalhosEquipe(),
          body:JSON.stringify({systemPrompt, raw:textoIA})
        });
        let d; try{ d=await r.json(); }catch(_){ throw new Error('A IA não respondeu (código '+r.status+'). Tente de novo.'); }
        if(d.error) throw new Error(d.error);
        let raw=(d?.texto||'').trim().replace(/^```json\s*|^```\s*|```$/g,'');
        const ini=raw.indexOf('{'), fim=raw.lastIndexOf('}');
        if(ini>=0&&fim>ini) raw=raw.slice(ini,fim+1); // pega só o JSON, mesmo que venha texto antes/depois
        try{ parsed=JSON.parse(raw); }catch(_){ throw new Error('A IA respondeu fora do formato: "'+String(d?.texto||'(vazio)').slice(0,140)+'"'); }
      }catch(e){ ultimoErro=e; if(tentativa===0) status.textContent='🤖 Conferindo de novo...'; }
    }
    if(!parsed) throw ultimoErro||new Error('sem resposta');
    if(!Array.isArray(parsed.itens)) parsed.itens=[];
    { const cs=extrairClienteDoSite(texto), cw=extrairClienteDoWhatsapp(texto), nomeManual=(document.getElementById('colar-nome')?.value||'').trim();
      parsed.cliente=parsed.cliente||{};
      const nome=nomeManual||cs.nome||cw.nome; if(nome) parsed.cliente.nome=nome;
      const tel=cs.telefone||cw.telefone; if(tel&&!parsed.cliente.telefone) parsed.cliente.telefone=tel; }
    sitEsf.itens.forEach(i=>parsed.itens.push(i));
    completarEsfihas(parsed,texto);
    window._origemConversor=true; window._valorCombinadoPendente=extrairValorCombinado(texto); parsed._texto=parsed._textoLimpo||texto;
    montarCaixaComPedidoInterpretado(parsed);
    closeModal('modal-colar');
  }catch(e){
    console.error('Erro ao interpretar pedido:',e);
    status.style.color='var(--se)';
    // erro da IA (chave, limite, modelo) aparece com o motivo — antes ficava só "não consegui interpretar"
    status.textContent=/^A IA |chave|limite/i.test(e&&e.message||'')?'⚠️ '+e.message:'⚠️ Não consegui interpretar. Confira o texto ou monte manualmente.';
  }finally{
    btn.disabled=false; btn.style.opacity='1';
  }
}

// ── Casamento tolerante com o cardápio: a IA pode errar a grafia ("calabreza", "Frango c/ Catupiry").
// Primeiro igualdade sem acento/maiúscula, depois "contém", depois palavras em comum.
function _normNome(t){ return String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\bquatro\b/g,'4').replace(/\bcinco\b/g,'5').replace(/\btres\b/g,'3') // "quatro queijos" = "4 queijos"
    .replace(/\b(?:mucarela|muzarela|mozarela|mozzarella|muzzarella|mussa)\b/g,'mussarela').replace(/\bpep+eron[ie]\b/g,'peperone').replace(/\bcat+h?u+p+[iy]+r+[iy]\b|\bp[iy]r+[iy]\b|\brequeijao(?: cremoso)?\b/g,'catupiry').replace(/[^a-z0-9 ]/g,' ').replace(/\b(pizza|de|da|do|a|o|com|c|e|extra)\b/g,' ').replace(/\s+/g,' ').trim(); }
function _acharPorNome(nome,lista,getNome){
  const alvo=_normNome(nome); if(!alvo) return null;
  const nomes=lista.map(x=>_normNome(getNome(x)));
  let i=nomes.indexOf(alvo); if(i>=0) return lista[i];
  const cont=[]; nomes.forEach((n,k)=>{ if(n&&(n.includes(alvo)||alvo.includes(n))) cont.push(k); });
  if(cont.length===1) return lista[cont[0]];
  // erro de digitação ("calabreza", "margarita"): distância de edição pequena e sem empate
  const dist=(a,b)=>{ const d=Array.from({length:a.length+1},(_,i)=>[i]); for(let j=1;j<=b.length;j++) d[0][j]=j; for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++) d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1)); return d[a.length][b.length]; };
  const limite=Math.max(1,Math.floor(alvo.length*0.25)); let mk=-1, md=99, mt=false;
  nomes.forEach((n,k)=>{ if(!n) return; const x=dist(alvo,n); if(x<md){md=x;mk=k;mt=false;} else if(x===md) mt=true; });
  if(mk>=0&&md<=limite&&!mt) return lista[mk];
  const pa=new Set(alvo.split(' ')); let melhor=-1, ms=0, empate=false;
  nomes.forEach((n,k)=>{ if(!n) return; const pn=n.split(' '); const comum=pn.filter(w=>pa.has(w)).length; const sc=comum/Math.max(pn.length,pa.size); if(sc>ms){ms=sc;melhor=k;empate=false;} else if(sc===ms&&sc>0) empate=true; });
  return (melhor>=0&&ms>=0.6&&!empate)?lista[melhor]:null;
}
// Refri: cada marca tem UMA garrafa no cardápio, então qualquer tamanho pedido vira a garrafa da casa
// (pedido do José): "coca 2l", "coca 2 litros", "coca lata", "coca" → Coca-Cola 1.5L · "fanta 2l" → Fanta 1.5L ·
// "guaraná 2 litros"/"kuat" → Kuat 2L · "tubaina 2 litros" → Tubaína 2L. Refri sem marca ("um refri de 2l")
// não é adivinhado: entra como CONFERIR pra equipe perguntar ao cliente.
const REFRI_UNICO=[[/\bcoca\b|coca[- ]?cola/i,/^coca/i],[/\bfanta\b/i,/^fanta/i],[/\bkuat\b|guaran[aá]/i,/^kuat/i],[/tuba[ií]na/i,/^tuba[ií]na/i]];
function _refriPadrao(nome,lista,getNome){
  for(const [re,pref] of REFRI_UNICO){ if(re.test(String(nome||''))){ const op=lista.filter(x=>pref.test(getNome(x))); if(op.length===1) return op[0]; } }
  return null;
}
const _acharItem=n=>_refriPadrao(n,DEFAULT_MENU,m=>m.n)||_acharPorNome(n,DEFAULT_MENU,m=>m.n); // refri de qualquer tamanho vira a garrafa da marca no cardápio
const _acharBorda=n=>_acharPorNome(n,BORDAS_DEFAULT,b=>b.name);
const _acharAcrescimos=ls=>(Array.isArray(ls)?ls:[]).map(n=>_acharPorNome(n,ACRESCIMOS_DEFAULT,a=>a.name)).filter((a,i,arr)=>a&&arr.indexOf(a)===i);

// ── PEDIDO PRONTO COM PREÇO (pedido do Marco): quando o cliente já manda o pedido com o valor de cada item,
// o item que não bate com o cardápio NÃO vira "CONFERIR" — entra com o nome e o preço exatamente como vieram.
// Formatos lidos: "1x Calabresa ..... R$ 45,00" · "Calabresa - 45,00" · e o do site: "• Calabresa" + "💰 R$ 45,00".
const RE_PRECO=/R\$\s*(\d{1,4}(?:\.\d{3})*(?:,\d{1,2})?|\d{1,4}(?:\.\d{1,2})?)|(?:^|\s)(\d{1,4},\d{2})(?=\s*$)/i;
const RE_NAO_ITEM=/\b(total|subtotal|sub-total|taxa|entrega|frete|troco|desconto|pagamento|pix|cart[aã]o|dinheiro|valor combinado)\b/i;
function _numBR(v){ const t=String(v||''); return parseFloat(t.includes(',')?t.replace(/\./g,'').replace(',','.'):t); }
function _limpaLinha(l){ return String(l||'').replace(/[*_~•▪◦·]|💰|🍕|🥤|🥖|➕|🚫/g,' ').replace(/\s+/g,' ').trim(); }
function precosDoTexto(texto){
  const linhas=String(texto||'').split(/\r?\n/), out=[]; let anterior='';
  linhas.forEach(bruta=>{
    const l=_limpaLinha(bruta); if(!l){ return; }
    const m=l.match(RE_PRECO);
    if(!m){ anterior=l; return; }
    const preco=_numBR(m[1]||m[2]); if(!(preco>0)) return;
    let nome=_limpaLinha(l.replace(m[0],' ').replace(/[-–—:.=]+\s*$/,'').replace(/\.{2,}/g,' '));
    if(!/[a-zà-ú]{3,}/i.test(nome)){ nome=anterior; } // linha só com o preço ("💰 R$ 45,00"): o nome está na linha de cima
    if(!nome||RE_NAO_ITEM.test(nome)) return;
    const q=nome.match(/^(\d{1,2})\s*(?:x|un|und|unid)?\s+(.+)$/i);
    out.push({nome:q?q[2]:nome, qtd:q?Number(q[1]):1, preco});
    anterior='';
  });
  return out;
}
// acha a linha de preço do item pedido (pelo nome que a IA leu); devolve {nome, unit} ou null
function precoDoItemNoTexto(texto,nomeItem){
  const alvo=_normNome(nomeItem); if(!alvo) return null;
  const pa=new Set(alvo.split(' ').filter(Boolean)); let melhor=null, ms=0;
  precosDoTexto(texto).forEach(e=>{
    const n=_normNome(e.nome); if(!n) return;
    const pn=n.split(' ').filter(Boolean);
    const sc=(n.includes(alvo)||alvo.includes(n))?1:pn.filter(w=>pa.has(w)).length/Math.max(pn.length,pa.size);
    if(sc>ms){ ms=sc; melhor=e; }
  });
  if(!melhor||ms<0.5) return null;
  return { nome:melhor.nome, unit:Math.round(melhor.preco/(melhor.qtd||1)*100)/100 };
}

// ── COMANDA DA CASA colada de volta (foto/cópia do cupom impresso): "PEDIDO 1 ENTREGA", data, nome, TOTAL, pagamento,
// endereço, itens "1x Nome" (o nome pode quebrar em 2 linhas e o preço vem na linha de baixo), "Entrega R$ 8,00", "Pagto:".
// É o NOSSO formato, então é lido aqui, sem IA e sem alterar nada (a IA se perdia: nome solto no topo, preço em outra linha).
function lerComandaDaCasa(texto){
  const L=String(texto||'').split(/\r?\n/).map(l=>l.replace(/[*_~]/g,'').trim()).filter(Boolean);
  const h=L.findIndex(l=>/^PEDIDO\s*#?\s*\d+\b/i.test(l)); if(h<0) return null;
  const sn=t=>_normNome(t);
  const tipo=/retirada|balc/i.test(L[h])?'retirada':(/entrega/i.test(L[h])?'entrega':null);
  const PARA=/^(total|subtotal|entrega|taxa|frete|troco|desconto|pagto|pagamento)\b/i;
  let i=h+1; if(/^\d{2}\/\d{2}\b/.test(L[i]||'')) i++;
  const nome=(L[i]&&!PARA.test(L[i])&&!/^\d+\s*x\s/i.test(L[i]))?L[i]:null;
  const pg=txt=>{ const n=String(txt||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
    return /d[e]?b[i]?to?|dbito|debit/.test(n)?'Cartão de Débito':/cr[e]?d[i]?to?|crdito|credit/.test(n)?'Cartão de Crédito':/pix/.test(n)?'Pix':/dinh/.test(n)?'Dinheiro':null; };
  const lp=L.find(l=>/^pagto\s*:/i.test(l)); const forma=pg(lp?lp.replace(/^pagto\s*:/i,''):(L.find(l=>pg(l)&&!/\d/.test(l))||''));
  const iItem=L.findIndex((l,k)=>k>h&&/^\d{1,2}\s*x\s+\S/i.test(l));
  let end=null; for(let k=i+1;k<(iItem<0?L.length:iItem);k++){ const l=L[k]; if(PARA.test(l)||pg(l)&&!/\d/.test(l)) continue; if(/[,\d]/.test(l)){ end=l; break; } }
  let rua=null,numero=null,compl=null;
  if(end){ const ps=end.split(',').map(x=>x.trim()).filter(Boolean); rua=ps[0]||null;
    const rest=ps.slice(1).filter(x=>{ const m=x.match(/^n?[º°o.]*\s*(\d+\s*[A-Za-z]?)$/i); if(m&&!numero){ numero=m[1].replace(/\s+/g,''); return false; } return true; });
    compl=rest.join(', ')||null; }
  const itens=[], linhas=[]; let atual=null;
  const fecha=()=>{ if(atual&&atual.preco>0){ itens.push(atual); linhas.push(atual.qtd+'x '+atual.nome+' R$ '+String(atual.preco.toFixed(2)).replace('.',',')); } atual=null; };
  for(let k=Math.max(iItem,0);iItem>=0&&k<L.length;k++){
    const l=L[k]; if(PARA.test(l)){ fecha(); continue; }
    const m=l.match(/^(\d{1,2})\s*x\s+(.+)$/i);
    if(m){ fecha(); atual={qtd:Number(m[1]),nome:m[2].trim(),preco:0}; }
    else if(atual) atual.nome+=' '+l; else continue;
    const pm=atual&&atual.nome.match(RE_PRECO);
    if(pm){ atual.preco=_numBR(pm[1]||pm[2]); atual.nome=atual.nome.replace(pm[0],' ').replace(/[\s.:=-]+$/,'').replace(/\s+/g,' ').trim(); fecha(); }
  }
  fecha();
  if(!itens.length) return null;
  const taxaL=L.find(l=>/^entrega\s*R?\$/i.test(l)), totL=[...L].reverse().find(l=>/^total\b/i.test(l));
  return { cliente:{nome,telefone:null,endereco:{rua,numero,complemento:compl,bairro:null}}, pagamento:{forma_principal:forma,misto:null},
    entrega:tipo, troco_para:null, observacao_geral:null,
    itens:itens.map(it=>{ const m=_acharItem(it.nome); return {tipo:'normal',nome_cardapio:m?m.n:it.nome,nome_cardapio_2:null,qtd:it.qtd,borda:null,remover:[],acrescimos:[],observacao:null}; }),
    _textoLimpo:linhas.join('\n')+(taxaL?'\n'+taxaL:'')+(totL?'\n'+totL:'') };
}

// ── Rede de segurança do combo de esfihas: mesmo que a IA erre ou esqueça, o texto manda.
// "combo com 20 esfilha", "quero esfirra", "combo de esfiha" (sem número = 10) → combo com os sabores padrão.
const RE_ESFIHA=/\besf[iíy]r?l?h?[ao]s?\b|\besfirra|\besfira|\besfiha/i;
// Pedido vindo do site traz o combo assim: "• Esfihas (10) — 4 Carne + 6 Mista" + linha de preço.
// A IA confundia esses sabores (Carne, Mista, Calabresa...) com pizzas; então essas linhas são lidas aqui,
// sem IA, e saem do texto que vai pra IA.
function extrairEsfihasDoSite(texto){
  const linhas=String(texto||'').split('\n'), itens=[], resto=[];
  for(let i=0;i<linhas.length;i++){
    const m=linhas[i].replace(/[*_]/g,'').match(/esfihas?\s*\((\d+)\)\s*[—–-]\s*(.+)$/i);
    if(!m){ resto.push(linhas[i]); continue; }
    const esfihas=[];
    m[2].split('+').forEach(p=>{ const q=p.trim().match(/^(\d+)\s*x?\s*(.+)$/i); if(q) esfihas.push({sabor:q[2].trim(),qtd:parseInt(q[1])}); });
    itens.push({tipo:'esfihas',esfihas:esfihas.length?esfihas:null,esfihas_total:parseInt(m[1]),qtd:1,nome_cardapio:null,nome_cardapio_2:null,borda:null,acrescimos:[],remover:[],observacao:null});
    if(i+1<linhas.length&&/💰|^\s*R\$\s*[\d.,]+\s*$/.test(linhas[i+1])) i++; // linha de preço do combo
  }
  return {texto:resto.join('\n'),itens};
}
// Mensagem do site ("NOVO PEDIDO - SITE OFICIAL") traz "👤 *Cliente:* Nome" e (agora) "📞 *Telefone:* ...".
// Lido direto do texto: sem isso, se a IA deixasse o nome em branco a comanda saía como "Cliente Balcão".
function extrairClienteDoSite(texto){
  const r={nome:null,telefone:null};
  String(texto||'').split('\n').forEach(l=>{
    const t=l.replace(/[*_]/g,'').trim();
    let m=t.match(/^(?:[^\wÀ-ú]*\s*)?Cliente\s*:\s*(.+)$/i);
    if(m&&!r.nome&&m[1].trim().length>1) r.nome=m[1].trim();
    m=t.match(/^(?:[^\wÀ-ú]*\s*)?(?:Telefone|WhatsApp|Fone)\s*:\s*([\d()+\s.-]{8,})$/i);
    if(m&&!r.telefone) r.telefone=m[1].trim();
  });
  return r;
}
// Valor que o ATENDENTE passou na conversa ("Fica 60 tudo", "deu 85 com a entrega"): vale como total do pedido.
// Só vale com palavra de preço antes (fica/deu/total/valor...) e sem unidade de tempo depois ("fica 20 minutos" não é preço).
function extrairValorCombinado(texto){
  let v=null; const re=/(?:\bfic(?:a|ou|aria)\b|\bdeu\b|\bsai(?:ria)?\b|\btotal\b|\bvalor\b)\s*(?:de|em|é|:)?\s*(?:R\$\s*)?(\d{2,4}(?:[.,]\d{1,2})?)(?![\d,.]*\s*(?:min|hora|h\b|x\b|metros|km))/gi;
  let m; while((m=re.exec(String(texto||'')))) v=m[1];
  if(v===null) return null;
  const n=parseFloat(String(v).replace(',','.'));
  return n>=5&&n<=3000?Math.round(n*100)/100:null;
}
// Conversa copiada do WhatsApp (várias mensagens selecionadas, ou "exportar conversa") traz o remetente em cada linha:
//   "[18:52, 20/10/2026] Alex Sandro: Boa noite"   ou   "20/10/2026 18:52 - Alex Sandro: Boa noite"
// O cliente é quem NÃO é o atendente ("Você", "Eu", Pizza em Dobro, Marco...). Se o remetente for um número, vira telefone.
function extrairClienteDoWhatsapp(texto){
  const re=[/^\[?\s*\d{1,2}[:h]\d{2}(?::\d{2})?(?:\s*[ap]m)?\s*,?\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*\]?\s*[-–]?\s*([^:\n]{2,45}):/i,
            /^\[?\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*,?\s*(?:às\s*)?\d{1,2}[:h]\d{2}(?::\d{2})?(?:\s*[ap]m)?\s*\]?\s*[-–]?\s*([^:\n]{2,45}):/i];
  const ATENDENTE=/^(voc[eê]|eu|me|pizza\s*em\s*dobro|pizzaria|marco|atendente|loja|dobro|\+?\s*55\s*15\s*9?9705[-\s]?8390)/i;
  const cont={};
  String(texto||'').split('\n').forEach(l=>{
    for(const r of re){ const m=l.trim().match(r); if(m){ const n=m[1].replace(/^[~\s]+/,'').replace(/[\u200e\u202a-\u202e]/g,'').trim(); if(n&&!ATENDENTE.test(n)) cont[n]=(cont[n]||0)+1; break; } }
  });
  const nomes=Object.keys(cont).sort((a,b)=>cont[b]-cont[a]);
  if(!nomes.length) return {nome:null,telefone:null};
  const n=nomes[0], dig=n.replace(/\D/g,'');
  if(dig.length>=10&&dig.length<=13&&/^[\d+\s()-]+$/.test(n)) return {nome:null,telefone:n};
  return {nome:n.replace(/[^\p{L}\p{N}\s.'-]/gu,'').trim()||null,telefone:null};
}
// nome que o Conversor vai usar: o digitado no campo, o "Cliente:" da mensagem do site ou o remetente da conversa copiada
function nomeDoClienteNoConversor(texto){
  const manual=(document.getElementById('colar-nome')?.value||'').trim();
  return manual||extrairClienteDoSite(texto).nome||extrairClienteDoWhatsapp(texto).nome||((lerComandaDaCasa(texto)||{cliente:{}}).cliente.nome)||null;
}
function completarEsfihas(parsed,texto){
  const t=String(texto||'');
  if(!RE_ESFIHA.test(t)) return parsed;
  // "combo de esfihas" não é combo de pizza: tira o que a IA montou como combo sem sabor
  if(/combo\s*(?:de|com|c\/|do)?\s*(?:\d{1,3}\s*)?esf/i.test(t)&&Array.isArray(parsed.itens))
    parsed.itens=parsed.itens.filter(i=>!(i&&(i.tipo==='combo'||i.tipo==='broto')&&!i.nome_cardapio));
  // número do combo: "combo de/com 20", "20 esfiha(s)", "combo de esfiha 30"
  let n=null, m;
  if((m=t.match(/(\d{1,3})\s*(?:x\s*)?esf[iíy]/i))) n=parseInt(m[1]);
  else if((m=t.match(/combo\s*(?:de|com|c\/|do)?\s*(\d{1,3})\b/i))) n=parseInt(m[1]);
  else if((m=t.match(/esf[iíy]\w*\s*(?:de|com)?\s*(\d{1,3})\b/i))) n=parseInt(m[1]);
  // "uma esfirra doce", "duas esfihas": número por extenso (antes virava combo de 10 por engano)
  if(!n&&(m=t.match(/\b(um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s+esf[iíy]/i))){
    n={um:1,uma:1,dois:2,duas:2,tres:3,'três':3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10}[m[1].toLowerCase()]||null;
  }
  const doce=/esf[iíy]\w*\s+doce|doce\s+esf[iíy]/i.test(t); // "esfirra doce": Confete ou Brigadeiro — não adivinha
  if(!n||n<1||n>120) n=10; // sem número: combo padrão de 10
  const itens=Array.isArray(parsed.itens)?parsed.itens:(parsed.itens=[]);
  const existente=itens.find(i=>i&&i.tipo==='esfihas');
  if(existente){
    const soma=(existente.esfihas||[]).reduce((a,e)=>a+(parseInt(e&&e.qtd)||0),0);
    if(!(Number(existente.esfihas_total)>0)) existente.esfihas_total=Math.max(soma,n);
    if(!Array.isArray(existente.esfihas)||!existente.esfihas.length) existente.esfihas=null;
    return parsed;
  }
  // a IA não montou as esfihas (ou deixou um item "normal" sem nome falando de esfiha): remove o resto e cria o combo padrão
  parsed.itens=itens.filter(i=>!(i&&i.tipo==='normal'&&!i.nome_cardapio&&RE_ESFIHA.test(String(i.observacao||''))));
  parsed.itens.push({tipo:'esfihas',esfihas:doce?[{sabor:'doce',qtd:n}]:null,esfihas_total:n,qtd:1,nome_cardapio:null,nome_cardapio_2:null,borda:null,remover:[],observacao:doce?'Esfiha doce: confirmar o sabor (Confete ou Brigadeiro)':null});
  return parsed;
}

// Junta as pizzas broto de TODO o pedido em combos de 2 (a IA devolve 1 item por broto/sabor).
// Duas brotos de sabores diferentes = 1 combo com os dois sabores (nunca 2 combos).
function consolidarBrotos(itens, saborValido){
  const valido=typeof saborValido==='function'?saborValido:(()=>true);
  const lista=Array.isArray(itens)?itens:[];
  const unidades=[]; const pares=[]; const outros=[]; let primeiro=-1;
  lista.forEach((it,idx)=>{
    if(!it||it.tipo!=='broto') return;
    if(primeiro<0) primeiro=idx;
    const q=Math.max(1,parseInt(it.qtd)||1);
    if(it.nome_cardapio_2){
      for(let k=0;k<q;k++) pares.push([it.nome_cardapio,it.nome_cardapio_2]); // a IA já trouxe o par completo
    }else{
      // broto doce / sabor que não é de pizza salgada / sabor não escolhido: NÃO entra no combo de R$ 50
      for(let k=0;k<q;k++){
        if(it.nome_cardapio&&valido(it.nome_cardapio)) unidades.push(it.nome_cardapio);
        else outros.push({tipo:'normal',nome_cardapio:null,qtd:1,borda:null,remover:[],observacao:'1 pizza BROTO'+(it.nome_cardapio?' ('+it.nome_cardapio+')':' — sabor a confirmar')+(it.observacao?' · '+it.observacao:'')});
      }
    }
  });
  if(primeiro<0) return lista;
  for(let k=0;k<unidades.length;k+=2) pares.push([unidades[k],unidades[k+1]!==undefined?unidades[k+1]:unidades[k]]);
  const combos=pares.map(p=>({tipo:'broto',nome_cardapio:p[0],nome_cardapio_2:p[1],qtd:1,borda:null,remover:[],observacao:null}));
  const sobra=unidades.length%2===1;
  const out=[]; lista.forEach((it,idx)=>{ if(idx===primeiro){ combos.forEach(c=>out.push(c)); outros.forEach(c=>out.push(c)); } if(!it||it.tipo!=='broto') out.push(it); });
  if(sobra) out.brotoSobra=true;
  return out;
}

// ── COMBOS "2 por X": o Conversor entende o combo mesmo quando a IA erra o nome do sabor, mistura faixas
// ou devolve as 2 pizzas como avulsas.
// Sabor: casa com os sabores dos combos por aproximação ("4 queijos" = "Quatro Queijos", "brocolis", "calabreza").
// Faixa: a que o cliente falou; senão a que tem os 2 sabores (se tiver mais de uma, a mais barata);
// sabores de faixas diferentes → vale a faixa da pizza mais cara (e avisa o atendente).
function resolverComboConversor(s1,s2,faixa){
  const todos=[...new Set(COMBOS_DEFAULT.flatMap(c=>c.sabores))];
  const a=_acharPorNome(s1,todos,x=>x), b=_acharPorNome(s2,todos,x=>x);
  if(!a||!b) return null;
  const tem=(c,x)=>c.sabores.includes(x);
  if(faixa){ const c=COMBOS_DEFAULT.find(c=>c.preco===Number(faixa)); if(c&&tem(c,a)&&tem(c,b)) return {combo:c,s1:a,s2:b,aviso:null}; }
  const ambos=COMBOS_DEFAULT.filter(c=>tem(c,a)&&tem(c,b)).sort((x,y)=>x.preco-y.preco);
  if(ambos.length) return {combo:ambos[0],s1:a,s2:b,aviso:null};
  const menor=x=>COMBOS_DEFAULT.filter(c=>tem(c,x)).sort((p,q)=>p.preco-q.preco)[0];
  const ca=menor(a), cb=menor(b); const c=ca.preco>=cb.preco?ca:cb;
  return {combo:c,s1:a,s2:b,aviso:a+' e '+b+' são de faixas diferentes: usei '+c.titulo+' (a da pizza mais cara) — confira com o cliente.'};
}
// O cliente falou em combo / "2 por 65", mas a IA devolveu pizzas avulsas → junta de 2 em 2 em combos.
const RE_COMBO_PIZZA=/\bcombo\b|\b(?:2|duas)\s*(?:pizzas?\s*)?(?:grandes?\s*)?por\s*(?:r\$\s*)?(?:65|75|80|85)\b/i;
function combosDeAvulsas(itens,texto){
  const t=String(texto||'').replace(/combo\s*(?:de\s*|do\s*)?(?:\d+\s*)?(?:esf\w*|broto\w*)/gi,' ');
  const lista=Array.isArray(itens)?itens:[];
  if(!RE_COMBO_PIZZA.test(t)||lista.some(i=>i&&i.tipo==='combo')) return lista;
  const mf=t.match(/(?:por|combo\s*(?:de|do)?)\s*(?:r\$\s*)?(65|75|80|85)\b/i), faixa=mf?Number(mf[1]):null;
  const todos=[...new Set(COMBOS_DEFAULT.flatMap(c=>c.sabores))];
  const unid=[]; const resto=[];
  lista.forEach(i=>{
    const ok=i&&i.tipo==='normal'&&i.nome_cardapio&&_acharPorNome(i.nome_cardapio,todos,x=>x);
    if(ok){ for(let k=0;k<Math.max(1,parseInt(i.qtd)||1);k++) unid.push(i); } else resto.push(i);
  });
  if(unid.length<2) return lista;
  const out=[];
  for(let k=0;k+1<unid.length;k+=2) out.push({tipo:'combo',nome_cardapio:unid[k].nome_cardapio,nome_cardapio_2:unid[k+1].nome_cardapio,combo_faixa:faixa,qtd:1,
    borda:unid[k].borda||unid[k+1].borda||null,remover:[...(unid[k].remover||[]),...(unid[k+1].remover||[])],observacao:[unid[k].observacao,unid[k+1].observacao].filter(Boolean).join(' · ')||null,_juntado:true});
  if(unid.length%2) resto.push(Object.assign({},unid[unid.length-1],{qtd:1}));
  const r=out.concat(resto); r.combosJuntados=out.length; return r;
}

// Duas pizzas grandes de sabores DIFERENTES da mesma faixa do "2 por X" (ex.: Franqueijo Piry + Toscana Piry = faixa R$ 85) saem
// mais baratas como combo: o Conversor junta sozinho, mesmo sem o cliente falar "combo" (pedido do Marco). Não mexe se o item
// veio com preço diferente do cardápio (preço combinado) nem em quem já pediu combo.
function combosPorFaixa(itens,texto){
  const lista=Array.isArray(itens)?itens:[]; if(lista.some(i=>i&&(i.tipo==='combo'||i.tipo==='broto'))||lista.combosJuntados) return lista;
  const todos=[...new Set(COMBOS_DEFAULT.flatMap(c=>c.sabores))], unid=[], resto=[];
  lista.forEach(i=>{
    const sab=i&&i.tipo==='normal'&&i.nome_cardapio?_acharPorNome(i.nome_cardapio,todos,x=>x):null;
    const m=sab&&DEFAULT_MENU.find(x=>_normNome(x.n)===_normNome(sab));
    const pt=m?precoDoItemNoTexto(texto,i.nome_cardapio):null;
    if(sab&&m&&!(pt&&Math.abs(pt.unit-m.p)>0.01)){ for(let k=0;k<Math.max(1,parseInt(i.qtd)||1);k++) unid.push({sab,i}); } else resto.push(i);
  });
  const usado=new Set(), combos=[];
  unid.forEach((a,x)=>{
    if(usado.has(x)) return;
    for(let y=x+1;y<unid.length;y++){
      if(usado.has(y)||unid[y].sab===a.sab) continue;
      const t=COMBOS_DEFAULT.find(c=>c.sabores.includes(a.sab)&&c.sabores.includes(unid[y].sab)); if(!t) continue;
      usado.add(x); usado.add(y); const b=unid[y];
      combos.push({tipo:'combo',nome_cardapio:a.sab,nome_cardapio_2:b.sab,combo_faixa:t.preco,qtd:1,borda:a.i.borda||b.i.borda||null,
        remover:[...(a.i.remover||[]),...(b.i.remover||[])],observacao:[a.i.observacao,b.i.observacao].filter(Boolean).join(' · ')||null,_juntado:true}); break;
    }
  });
  if(!combos.length) return lista;
  unid.forEach((u,x)=>{ if(!usado.has(x)) resto.push(Object.assign({},u.i,{qtd:1})); });
  const r=combos.concat(resto); r.combosJuntados=combos.length; r.combosAuto=true; return r;
}

// ── SUGESTÕES: quando o interpretador não acha o sabor, mostra as opções mais parecidas (e todas as pizzas) pra equipe tocar ──
const _SIN_SABOR={requeijao:'catupiry',cremoso:'catupiry',galinha:'frango',frangao:'frango',calabreza:'calabresa',margarita:'marguerita',margherita:'marguerita',portuga:'portuguesa',baicon:'bacon',bacom:'bacon',brocoli:'brocolis',pepperoni:'peperone',peperoni:'peperone',pepperone:'peperone',toscano:'toscana',napolitano:'napolitana'};
const _SEM_PESO=new Set(['molho','mussarela','oregano','azeitona','azeitonas','tomate','cebola']);
const _SO_RUIDO=new Set(['grande','grandes','media','meia','meio','uma','um','duas','dois','quero','queria','sabor','sabores','pizzas','combo','broto','por','pra','para','favor','tem','mais']);
function _tokensSabor(txt){ return _normNome(txt).split(' ').map(t=>_SIN_SABOR[t]||t).filter(t=>t&&!_SO_RUIDO.has(t)); }
function _simil(a,b){
  if(a===b) return 1; const m=Math.max(a.length,b.length); if(m<4) return 0;
  const d=Array.from({length:a.length+1},(_,i)=>[i]); for(let j=1;j<=b.length;j++) d[0][j]=j;
  for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++) d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  return 1-d[a.length][b.length]/m;
}
function _casa(t,lista){ // quão bem a palavra do cliente casa com alguma palavra da lista (0 a 1)
  let b=0; for(const x of lista){ let v=0; if(x===t) v=1; else if(t.length>=4&&x.length>=4&&(x.startsWith(t)||t.startsWith(x))) v=.85; else { const k=_simil(t,x); if(k>=.78) v=k*.9; } if(v>b) b=v; }
  return b;
}
// Devolve até `max` itens do cardápio (pizzas e doces) mais parecidos com o que o cliente falou, do mais provável ao menos.
function sugerirSabores(texto,max){
  max=max||6;
  const q=_tokensSabor(texto); if(!q.length) return [];
  const itens=(typeof DEFAULT_MENU!=='undefined'?DEFAULT_MENU:[]).filter(m=>m.cat==='p'||m.cat==='s'||m.cat==='dw');
  const r=itens.map((m,ordem)=>{
    const nome=_tokensSabor(m.n), desc=_tokensSabor(m.d||'').filter(t=>!_SEM_PESO.has(t)&&!nome.includes(t));
    let pts=0, acertos=0;
    q.forEach(t=>{ const a=_casa(t,nome)*3, b=a?0:_casa(t,desc)*1.2; if(a||b) acertos++; pts+=Math.max(a,b); });
    const extras=nome.filter(t=>!q.some(x=>_casa(x,[t])>0)).length; // palavras do nome que o cliente não disse
    return { m, ordem, score: pts/(q.length*3)+(acertos===q.length?0.1:0)-0.03*extras };
  }).filter(x=>x.score>=0.2).sort((a,b)=>b.score-a.score||a.ordem-b.ordem);
  return r.slice(0,max).map(x=>x.m);
}
function todosOsSabores(){ return (typeof DEFAULT_MENU!=='undefined'?DEFAULT_MENU:[]).filter(m=>m.cat==='p'||m.cat==='s').map(m=>m.n); }
// Item "CONFERIR" com as opções pra escolher: `slots` = o que ficou sem sabor (1 pra pizza, 1 ou 2 pra meia a meia, 1 ou 2 pra combo).
function criarItemPendente(it,qtd,nome,isMeia,slotsDef,soCombo){
  const combosSab=soCombo?[...new Set(COMBOS_DEFAULT.flatMap(c=>c.sabores))]:null;
  const slots=slotsDef.map(sd=>({
    campo:sd.campo, rotulo:sd.rotulo, texto:sd.texto||'', escolhido:null,
    cands:sugerirSabores(sd.texto||it.observacao||'',6).map(m=>m.n).filter(n=>!combosSab||combosSab.includes(n)),
    todos:combosSab?combosSab.slice():todosOsSabores()
  }));
  const e={ _chave:'manual-'+Date.now()+'-'+Math.random(), id:null, name:nome, unitPrice:0, qty:qtd, borda:null, removedIng:[], addedIng:[], isMeia:!!isMeia, precisaRevisao:true };
  if(slots.length) e.pend={ it:JSON.parse(JSON.stringify(it)), slots };
  return e;
}
// Toque num sabor sugerido: marca/desmarca; quando todos os campos têm sabor, monta o item de verdade no lugar do "CONFERIR".
function escolherPendencia(idx,k,nome){
  const e=cart[idx]; if(!e||!e.pend||!e.pend.slots[k]) return;
  const s=e.pend.slots[k]; s.escolhido=(s.escolhido===nome)?null:nome;
  if(!e.pend.slots.every(x=>x.escolhido)){ renderCartItems(); return; }
  const it2=Object.assign({},e.pend.it); e.pend.slots.forEach(x=>{ it2[x.campo]=x.escolhido; });
  cart.splice(idx,1);
  const antes=cart.length;
  if(typeof window._colarProcessar==='function') window._colarProcessar(it2);
  const novos=cart.splice(antes); cart.splice(idx,0,...novos); // o item resolvido volta pro mesmo lugar da lista
  atualizarBarraCarrinho(); renderCartItems();
}
function htmlPendencia(i,idx){
  const p=i&&i.pend; if(!p) return '';
  const esc=t=>String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
  return p.slots.map((s,k)=>{
    const chip=n=>{ const m=DEFAULT_MENU.find(x=>x.n===n); return '<button type="button" class="pend-chip'+(s.escolhido===n?' on':'')+'" aria-pressed="'+(s.escolhido===n)+'" data-pend="'+idx+'|'+k+'" data-nome="'+esc(n)+'">'+esc(n)+(m?' <small>'+fmt(m.p)+'</small>':'')+'</button>'; };
    const outros=s.todos.filter(n=>!s.cands.includes(n));
    return '<div class="pend-box"><div class="pend-t">🤔 O cliente pediu “'+esc(s.texto||'?')+'”'+(p.slots.length>1?' ('+esc(s.rotulo)+')':'')+'. Qual é? <span>Toque no certo.</span></div>'+
      '<div class="pend-chips">'+(s.cands.map(chip).join('')||'<span class="pend-nada">Nenhum sabor parecido — veja a lista completa:</span>')+'</div>'+
      (outros.length?'<details class="pend-todos"'+(s.cands.length?'':' open')+'><summary>Ver todos os sabores</summary><div class="pend-chips">'+outros.map(chip).join('')+'</div></details>':'')+'</div>';
  }).join('');
}
if(typeof document!=='undefined') document.addEventListener('click',function(e){ // toque numa opção sugerida
  const b=e.target&&e.target.closest&&e.target.closest('.pend-chip'); if(!b) return;
  const p=(b.dataset.pend||'').split('|'); escolherPendencia(Number(p[0]),Number(p[1]),b.dataset.nome);
});
// ── FIM SUGESTÕES ──

function montarCaixaComPedidoInterpretado(parsed){
  const itensOrig=parsed.itens;
  parsed.itens=combosDeAvulsas(parsed.itens,parsed._texto);
  parsed.itens=combosPorFaixa(parsed.itens,parsed._texto);
  const combosAuto=!!(parsed.itens&&parsed.itens.combosAuto);
  const combosJuntados=(parsed.itens&&parsed.itens.combosJuntados)||0; const avisosCombo=[];
  parsed.itens=consolidarBrotos(parsed.itens,n=>{ const m=DEFAULT_MENU.find(x=>x.n===n)||_acharItem(n); return !!m&&(m.cat==='p'||m.cat==='s'); });
  let naoIdentificados=0, itensComPrecoDaMensagem=0, naoVendidos=0;
  let meiaAMeiaDetectada=false;
  let comboDetectado=false;
  const processar=(it)=>{
    const qtd=Math.max(1,parseInt(it.qtd)||1);

    // ---- COMBO "2 POR X" ----
    if(it.tipo==='combo'){
      const rc=(it.nome_cardapio&&it.nome_cardapio_2)?resolverComboConversor(it.nome_cardapio,it.nome_cardapio_2,it.combo_faixa):null;
      const combo=rc&&rc.combo, s1=rc?rc.s1:it.nome_cardapio, s2=rc?rc.s2:it.nome_cardapio_2;
      if(rc&&rc.aviso) avisosCombo.push('🍕 '+rc.aviso);
      if(!combo){
        naoIdentificados++;
        const todosCombo=[...new Set(COMBOS_DEFAULT.flatMap(c=>c.sabores))];
        const faltam=[['nome_cardapio','1º sabor'],['nome_cardapio_2','2º sabor']].filter(([c])=>!(it[c]&&_acharPorNome(it[c],todosCombo,x=>x))).map(([campo,rotulo])=>({campo,rotulo,texto:it[campo]}));
        cart.push(criarItemPendente(it,qtd,'⚠️ CONFERIR (combo): '+(it.observacao||[s1,s2].filter(Boolean).join(' + ')||'faixa/sabores não identificados'),false,faltam,true));
        return;
      }
      // usa a MESMA função do botão manual de combo — zero divergência entre os dois caminhos
      adicionarComboAoCarrinho(combo, s1, s2, qtd);
      comboDetectado=true;
      return;
    }

    // ---- BROTO / ESFIHA: a pizzaria não vende mais (pedido do Marco) — entra marcado pra equipe avisar o cliente ----
    if(it.tipo==='broto'||it.tipo==='esfihas'){
      naoVendidos++;
      const oque=it.tipo==='broto'?'pizza broto'+([it.nome_cardapio,it.nome_cardapio_2].filter(Boolean).length?' ('+[it.nome_cardapio,it.nome_cardapio_2].filter(Boolean).join(' + ')+')':'')
        :'esfiha'+(Number(it.esfihas_total)>0?' ('+Math.floor(Number(it.esfihas_total))+')':'');
      cart.push({
        _chave:'manual-'+Date.now()+'-'+Math.random(),
        id:null, name:'🚫 NÃO VENDEMOS: '+oque+' — avise o cliente e tire do pedido',
        unitPrice:0, qty:1, borda:null, removedIng:[], addedIng:[], isMeia:false, precisaRevisao:true
      });
      return;
    }

    // ---- MEIA A MEIA ----
    if(it.tipo==='meia_a_meia'){
      const metadeA=DEFAULT_MENU.find(m=>m.n===it.nome_cardapio)||_acharItem(it.nome_cardapio);
      const metadeB=DEFAULT_MENU.find(m=>m.n===it.nome_cardapio_2)||_acharItem(it.nome_cardapio_2);
      if(!metadeA||!metadeB){
        const pronto=precoDoItemNoTexto(parsed._texto,[it.nome_cardapio,it.nome_cardapio_2].filter(Boolean).join(' ')||it.observacao);
        if(pronto){ cart.push({ _chave:'pronto|'+pronto.nome+'|'+pronto.unit, id:null, name:/meia|meio/i.test(pronto.nome)?pronto.nome:'Meio a Meio: '+pronto.nome, unitPrice:pronto.unit, qty:qtd, borda:null, removedIng:[], addedIng:[], obs:null, isMeia:true }); itensComPrecoDaMensagem++; return; }
        naoIdentificados++;
        const faltam=[];
        if(!metadeA) faltam.push({campo:'nome_cardapio',rotulo:'1ª metade',texto:it.nome_cardapio});
        if(!metadeB) faltam.push({campo:'nome_cardapio_2',rotulo:'2ª metade',texto:it.nome_cardapio_2});
        cart.push(criarItemPendente(it,qtd,'⚠️ CONFERIR (meia a meia): '+(it.observacao||[it.nome_cardapio,it.nome_cardapio_2].filter(Boolean).join(' / ')||'não identificado'),true,faltam,false));
        return;
      }
      // usa a MESMA função do modo manual — zero divergência de preço/formato entre os dois caminhos
      adicionarMeiaAMeiaAoCarrinho(metadeA, metadeB, (_acharBorda(it.borda)||{}).name||null, Array.isArray(it.remover)?it.remover:[], qtd, _acharAcrescimos(it.acrescimos));
      meiaAMeiaDetectada=true;
      return;
    }

    // ---- ITEM NORMAL ----
    const menuItem=DEFAULT_MENU.find(m=>m.n===it.nome_cardapio)||_acharItem(it.nome_cardapio);
    if(!menuItem){
      const pronto=precoDoItemNoTexto(parsed._texto,it.nome_cardapio||it.observacao);
      if(pronto){ cart.push({ _chave:'pronto|'+pronto.nome+'|'+pronto.unit, id:null, name:pronto.nome, unitPrice:pronto.unit, qty:qtd, borda:null, removedIng:[], addedIng:[], obs:null, isMeia:false }); itensComPrecoDaMensagem++; return; }
      naoIdentificados++;
      cart.push(criarItemPendente(it,qtd,'⚠️ CONFERIR: '+(it.observacao||it.nome_cardapio||'item não identificado'),false,[{campo:'nome_cardapio',rotulo:'sabor',texto:it.nome_cardapio||it.observacao}],false));
      return;
    }
    const borda=BORDAS_DEFAULT.find(b=>b.name===it.borda)||_acharBorda(it.borda);
    const precoBorda=(itemAceitaOpcoes(menuItem.cat)&&borda)?borda.price:0;
    const acrs=itemAceitaOpcoes(menuItem.cat)?_acharAcrescimos(it.acrescimos):[];
    const precoAcr=acrs.reduce((t,a)=>t+a.price,0);
    const acrNomes=acrs.map(a=>a.name);
    const bordaNome=(itemAceitaOpcoes(menuItem.cat)&&borda&&borda.name!=='Sem Borda Recheada')?borda.name:null;
    const removidos=Array.isArray(it.remover)?it.remover:[];
    const obsTexto=it.observacao||null;
    // chave determinística (nunca Date.now()/Math.random()) — pizza igual pedida 2x vira "2x" numa linha só, não 2 linhas de "1x"
    // pedido pronto: se a mensagem traz o preço deste item, vale o preço da mensagem (não altera o que o cliente viu)
    const precoMsg=precoDoItemNoTexto(parsed._texto,it.nome_cardapio);
    const novoItem={
      id:menuItem.id, name:menuItem.n, unitPrice:precoMsg?precoMsg.unit:menuItem.p+precoBorda+precoAcr, qty:qtd,
      borda:bordaNome, removedIng:removidos, addedIng:acrNomes, obs:obsTexto, isMeia:false
    };
    novoItem._chave='colado|'+menuItem.id+'|'+(bordaNome||'')+'|'+removidos.slice().sort().join(',')+'|'+acrNomes.slice().sort().join(',')+'|'+(obsTexto||'');
    const existenteItem=cart.find(c=>c._chave===novoItem._chave);
    if(existenteItem){ existenteItem.qty+=novoItem.qty; }
    else{ cart.push(novoItem); }
  };
  window._colarProcessar=processar; // usada quando a equipe escolhe um dos sabores sugeridos (ver criarItemPendente)
  (parsed.itens||[]).forEach(processar);

  const cli=parsed.cliente||{};
  const pag=parsed.pagamento||{};
  const end=cli.endereco||{};
  const telManual=document.getElementById('colar-tel').value.trim();
  if(cli.nome) document.getElementById('f-nome').value=cli.nome;
  if(telManual) document.getElementById('f-tel').value=telManual;
  else if(cli.telefone) document.getElementById('f-tel').value=cli.telefone;
  // endereço vem em pedaços (rua/numero/complemento/bairro) — nunca um texto solto — pra o
  // número da casa/apto nunca ficar "perdido" no meio de uma frase livre. Monta sempre no
  // mesmo formato, com o número destacado logo depois da rua.
  let enderecoFaltandoNumero=false;
  if(end.rua||end.numero||end.complemento||end.bairro){
    document.getElementById('f-tipo').value='entrega';
    alternarCampoEntregador();
    const partes=[];
    if(end.rua) partes.push(end.rua);
    if(end.numero) partes.push('nº '+end.numero);
    if(end.complemento) partes.push(end.complemento);
    if(end.bairro) partes.push(end.bairro);
    document.getElementById('f-endereco-colado').value=partes.join(', ');
    if(typeof detectarBairroCaixa==='function') detectarBairroCaixa(); // bairro do endereço → zona e taxa
    // tem rua ou bairro mas NENHUM número — é o erro mais caro que existe aqui (entrega
    // errada/perdida), avisa antes de deixar ir pro motoboy sem ninguém notar
    if((end.rua||end.bairro)&&!end.numero) enderecoFaltandoNumero=true;
  }

  // retirada declarada pelo cliente vale mais que "ter endereço"; entrega sem endereço fica como entrega
  if(parsed.entrega==='retirada'){ document.getElementById('f-tipo').value='retirada'; alternarCampoEntregador(); }
  else if(parsed.entrega==='entrega'&&document.getElementById('f-tipo').value!=='entrega'){ document.getElementById('f-tipo').value='entrega'; alternarCampoEntregador(); }
  // recado geral do cliente sobre o pedido: vai como observação no 1º item do carrinho (aparece no cupom)
  if(parsed.observacao_geral&&cart.length){ const p0=cart[0]; p0.obs=[p0.obs,parsed.observacao_geral].filter(Boolean).join(' | '); }

  atualizarBarraCarrinho();
  openCartModal(); // atenção: isso reseta o pagamento, por isso o misto é aplicado DEPOIS, abaixo

  let avisoPagamento=null;
  if(Array.isArray(pag.misto)&&pag.misto.length>1){
    // ativa de verdade o pagamento fracionado, já preenchido com o que a IA identificou
    pagamentoMisto=true;
    document.getElementById('misto-box').style.display='block';
    document.getElementById('pay-methods').style.opacity='.4';
    document.getElementById('pay-methods').style.pointerEvents='none';
    const total=totalCarrinho();
    const somaComValor=pag.misto.reduce((s,l)=>s+(l.valor||0),0);
    const semValor=pag.misto.filter(l=>!l.valor).length;
    const restante=Math.max(0,total-somaComValor);
    linhasMisto=pag.misto.map(l=>({
      metodo:['Dinheiro','Pix','Cartão de Crédito','Cartão de Débito'].find(m=>l.metodo&&l.metodo.toLowerCase().includes(m.toLowerCase().split(' ')[0].toLowerCase()))||'Dinheiro',
      valor: l.valor || (semValor===1 ? Math.round(restante*100)/100 : 0)
    }));
    renderLinhasMisto();
    atualizarVisibilidadeTroco();
    avisoPagamento='💰 Pagamento combinado já preenchido — confira os valores antes de finalizar.';
  } else if(pag.forma_principal){
    const metodo=['Dinheiro','Pix','Cartão de Crédito','Cartão de Débito'].find(m=>pag.forma_principal.toLowerCase().includes(m.toLowerCase().split(' ')[0].toLowerCase()));
    if(metodo) selecionarPagamento(metodo);
    // "troco pra 100": preenche o valor recebido (o Caixa calcula o troco sozinho)
    const campoRec=document.getElementById('f-valor-recebido');
    if(metodo==='Dinheiro'&&campoRec&&Number(parsed.troco_para)>0){
      campoRec.value=Number(parsed.troco_para);
      campoRec.dispatchEvent(new Event('input',{bubbles:true}));
    }
  }

  if(meiaAMeiaDetectada){
    const btn=document.getElementById('btn-meia');
    btn.classList.add('active');
    setTimeout(()=>btn.classList.remove('active'),1600);
  }
  if(window._valorCombinadoPendente>0&&cart.length){
    window._totalCombinado=window._valorCombinadoPendente; window._combinadoSig=_sigCarrinho();
    atualizarBarraCarrinho();
  }
  const avisos=[];
  if(window._valorCombinadoPendente>0&&cart.length) avisos.push('💰 Valor combinado na conversa: '+fmt(window._valorCombinadoPendente)+' — o total do Caixa já ficou nesse valor (se mexer nos itens, volta a somar o cardápio).');
  window._valorCombinadoPendente=null;
  if(itensComPrecoDaMensagem>0) avisos.push('ℹ️ '+itensComPrecoDaMensagem+' item(ns) entraram com o nome e o preço exatamente como vieram na mensagem (não estão no cardápio).');
  if(naoIdentificados>0) avisos.push('⚠️ '+naoIdentificados+' item(ns) não foram reconhecidos com certeza e aparecem marcados no carrinho como "CONFERIR" com as opções parecidas para você tocar no sabor certo (ou remova e adicione o item correto pela busca) antes de finalizar.');
  if(naoVendidos) avisos.push('🚫 O cliente pediu broto ou esfiha — a pizzaria não vende mais. Avise o cliente e tire o item marcado "NÃO VENDEMOS" do carrinho.');
  if(combosJuntados) avisos.push(combosAuto?'🍕🍕 Essas pizzas fecham o combo 2 por X (mais barato pro cliente): juntei em '+combosJuntados+' combo(s) — confira os sabores.':'🍕🍕 O cliente pediu combo: juntei as pizzas em '+combosJuntados+' combo(s) — confira os sabores e a faixa.');
  avisosCombo.forEach(a=>avisos.push(a));
  if(comboDetectado) avisos.push('🍕🍕 Combo identificado e adicionado ao carrinho — confira os sabores, quantidades e o preço antes de finalizar.');
  if(enderecoFaltandoNumero) avisos.push('📍 Não encontrei o NÚMERO da casa/apartamento no texto colado — confira com o cliente antes de despachar a entrega.');
  if(avisoPagamento) avisos.push(avisoPagamento);
  if(avisos.length) setTimeout(()=>alert(avisos.join('\n\n')),400);
}


// carrega o cardápio de verdade do banco (mesma fonte que o site usa) — sem isso,
// item adicionado/editado pelo site, painel ou assistente de IA nunca aparecia aqui,
// porque essa lista ficava travada no que estava escrito direto no código.
async function carregarCardapioDoBanco(){
  if(!FS) return;
  try{
    const snap=await FS.collection('menu_items').where('active','==',true).orderBy('slug_id','asc').get();
    if(snap.empty) return; // mantém a lista padrão se o banco ainda não tiver nada
    const novoMenu=snap.docs.map(d=>{
      const r=d.data();
      return {
        id:r.slug_id||Number(d.id)||d.id,
        n:r.name,
        d:r.description||'',
        p:parseFloat(r.price)||0,
        cat:typeof _normalizarCategoriaCardapio==='function'?_normalizarCategoriaCardapio(r.category):(Object.keys(CATLABELS).includes(r.category)?r.category:'p')
      };
    });
    DEFAULT_MENU=novoMenu;
    renderCats();
    renderProdutos();
  }catch(e){
    console.warn('Não foi possível carregar o cardápio do banco, usando a lista padrão do código:',e);
  }
}
if(new URLSearchParams(window.location.search).get('colar')==='1'){ abrirColarPedido(); }
if(new URLSearchParams(window.location.search).get('view')==='hoje'){ setView('hoje'); }

// ── MINI PERFIL DO CLIENTE (a partir da lista de vendas de hoje) ──
function abrirPerfilClienteCaixa(telefone,nome){
  const chave=(telefone||nome||'').toLowerCase();
  const doCliente=(pedidosHojeCache||[]).filter(p=>(p.client_phone||p.client_name||'').toLowerCase()===chave);
  document.getElementById('perfil-nome-caixa').textContent=nome||'Cliente';
  document.getElementById('perfil-tel-caixa').textContent=telefone||'—';
  document.getElementById('perfil-qtd-caixa').textContent=doCliente.length;
  const total=doCliente.reduce((s,p)=>s+Number(p.total||0),0);
  document.getElementById('perfil-total-caixa').textContent=fmt(total);

  const waBtn=document.getElementById('perfil-whatsapp-caixa');
  if(telefone){
    const digitos=telefone.replace(/\D/g,'');
    const comDDI=digitos.length<=11?'55'+digitos:digitos;
    waBtn.href='https://wa.me/'+comDDI;
    waBtn.style.display='inline-flex';
  }else{
    waBtn.style.display='none';
  }
  openModal('modal-perfil');
}

