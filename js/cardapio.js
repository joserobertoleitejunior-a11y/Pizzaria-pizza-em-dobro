// ══════════════════════════════════════════════════════════════════════
//  LOJA — cardápio simples de uma página, no jeito do cardápio do Marco:
//  combos "Pizza em Dobro" → Meio a Meio → Tradicionais →
//  Especiais → Doces → Calzones → Bebidas → Borda recheada → barra do pedido → finalizar.
//  Por baixo é o MESMO carrinho (cart), o MESMO envio (finalizar → /api/criar-pedido → Caixa),
//  as mesmas taxas por bairro, a mesma regra de entrega grátis e o mesmo Pedido Rápido.
//  O site antigo está guardado em backup/site-original/.
// ══════════════════════════════════════════════════════════════════════

const COMBO_CORES={combo65:'#D62828',combo75:'#E8541E',combo80:'#C2185B',combo85:'#7B1FA2',broto50:'#F5A300'};
const LJ_CATS=[
  {cat:'p', nome:'Tradicionais',   resumo:'As clássicas de sempre'},
  {cat:'s', nome:'Especiais',      resumo:'Recheios mais fartos'},
  {cat:'dw',nome:'Doces',          resumo:'Pizza doce e sobremesa pra fechar a noite'},
  {cat:'cz',nome:'Calzones Doces', resumo:'Calzone doce, quentinho'},
  {cat:'d', nome:'Bebidas',        resumo:'Bem gelada pra acompanhar'}
];
const _ljEsc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const _ljVal=v=>Number(v).toFixed(2).replace('.',',');
const _ljPrecoHTML=v=>`<i>R$</i>${_ljVal(v)}`;
const _ljEhPizza=m=>m&&(m.cat==='p'||m.cat==='s');
function _ljPizzas(){ return (typeof menu!=='undefined'?menu:[]).filter(_ljEhPizza).slice().sort((a,b)=>a.p-b.p||a.n.localeCompare(b.n,'pt-BR')); }
function _ljPorNome(n){ return menu.find(m=>m.n===n); }

// ── combos (também usado pelo Pedido Rápido) ──
function _comboCfg(id){
  if(id==='broto50') return {id, preco:COMBO_BROTO.preco, titulo:COMBO_BROTO.titulo, repete:true,
    sabores:(typeof menu!=='undefined'?menu:[]).filter(_ljEhPizza).map(m=>m.n).sort((a,b)=>a.localeCompare(b,'pt-BR'))};
  const c=COMBOS_DEFAULT.find(x=>x.id===id); return c?{id, preco:c.preco, titulo:c.titulo, repete:false, sabores:c.sabores}:null;
}

// ── borda recheada escolhida pra todas as pizzas (índice em BORDAS; 0 = sem borda) ──
let _ljBorda=0;
function bordaPadrao(){ return BORDAS[_ljBorda]||BORDAS[0]; }
function _ljBordaCombo(it,k){
  const b=BORDAS[k]||BORDAS[0];
  it.bordas=[k,k];
  it.selectedBorda=k?{name:b.name+' (nas 2)',price:b.price*2}:BORDAS[0];
}

// ══════════════════════════════════
//  MONTAGEM DO CARDÁPIO
// ══════════════════════════════════
function _ljCab(titulo,resumo){ return `<div class="lj-cab"><h2 class="lj-tit">${titulo}</h2><p>${resumo}</p><span class="lj-risco"></span></div>`; }
function _ljPromo(titulo,chamada){ return `<div class="lj-promo"><h2 class="lj-tit">${titulo}</h2><p>${chamada}</p></div>`; }
function _ljSelo(txt){ return `<div class="lj-selo">${EG_ICONES.moto}<span>${txt}</span></div>`; }
function _ljFaixa(id,preco,sub,lista){
  return `<div class="lj-faixa" id="faixa-${id}">
    <div class="lj-faixa-topo">
      <div>${preco!=null?`<div class="lj-faixa-preco">${_ljPrecoHTML(preco)}</div>`:''}<small>${sub}</small></div>
      <button type="button" class="lj-montar" data-sheet="${id}">Escolher sabores</button>
    </div>
    ${lista?`<p class="lj-sabores-lista">${lista}</p>`:''}
    <div class="lj-escolhidos" id="esc-${id}"></div>
  </div>`;
}
// Fotos das pizzas: as mesmas do cardápio do Marco (assets/fotos/<nome-sem-acento>.jpg). Sabor sem foto
// fica com a arte desenhada em código; foto enviada pelo painel (http) sempre tem prioridade.
const LJ_FOTOS=new Set(["4-queijos", "5-queijos", "alho-frito", "atum", "bacon", "bauru", "brigadeiro", "brocolis-com-bacon", "calabresa", "calabresa-cheddar", "calabresa-piry", "confeti", "dois-amores", "frambacon", "frango-catupiry", "franqueijo", "franqueijo-piry", "lombo", "marguerita", "milho", "mussarela", "napolitana", "palmito", "peito-de-peru", "pepperone", "portuguesa", "prestigio", "romeu-e-julieta", "toscana", "toscana-cheddar", "toscana-piry"]);
const LJ_FOTO_APELIDO={'quatro-queijos':'4-queijos','peperone':'pepperone','pizza-doce-brigadeiro':'brigadeiro','pizza-doce-confeti':'confeti',
  'pizza-doce-dois-amores':'dois-amores','pizza-doce-prestigio':'prestigio','pizza-doce-romeu-e-julieta':'romeu-e-julieta'};
const _ljSlug=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function _ljFoto(m){
  if(m.img&&!/^data:/.test(m.img)) return m.img;
  const s=_ljSlug(m.n), f=LJ_FOTO_APELIDO[s]||s;
  return LJ_FOTOS.has(f)?'assets/fotos/'+f+'.jpg':m.img;
}
function _ljPrato(m){
  m={...m,img:_ljFoto(m)};
  const img=m.img?`<img src="${_ljEsc(m.img)}" alt="${_ljEsc(m.n)}"${/^data:/.test(m.img)?'':' loading="lazy"'} decoding="async" onerror="this.remove()">`:'';
  return `<article class="lj-prato item-card" id="card-${_ljEsc(m.id)}" data-nome="${_ljEsc(m.n)}" data-desc="${_ljEsc(m.d||'')}">
    <div class="lj-foto">${img}</div>
    <div class="lj-prato-txt">
      <h3 class="lj-prato-nome">${_ljEsc(m.n)}</h3>
      ${m.d?`<p class="lj-ingr">${_ljEsc(m.d)}</p>`:''}
      <div class="lj-prato-pe">
        <span class="lj-preco">${_ljPrecoHTML(m.p)}</span>
        <div class="lj-qtd" data-vazio="true" data-qtd="${_ljEsc(m.id)}">
          <button type="button" class="lj-menos" data-acao="menos" data-id="${_ljEsc(m.id)}" aria-label="Tirar uma ${_ljEsc(m.n)}">−</button>
          <span class="qty-val" id="qty-${_ljEsc(m.id)}">0</span>
          <button type="button" class="lj-mais" data-acao="mais" data-id="${_ljEsc(m.id)}" aria-label="Adicionar ${_ljEsc(m.n)}">+</button>
        </div>
      </div>
    </div>
  </article>`;
}

function renderMenu(){
  const $=id=>document.getElementById(id);
  // Pizza em Dobro (combos 2 por X)
  if($('cat-co')) $('cat-co').innerHTML=_ljPromo('Pizza em Dobro','Duas pizzas grandes por um preço só. Escolha os dois sabores da faixa.')+
    _ljSelo('<b>Entrega grátis</b> a partir de 3 pizzas. Cada combo vale 2 pizzas.')+
    COMBOS_DEFAULT.map(c=>_ljFaixa(c.id,c.preco,'2 pizzas grandes',c.sabores.map(_ljEsc).join(' · '))).join('');
  // Meio a Meio
  if($('cat-meio')) $('cat-meio').innerHTML=_ljPromo('Meio a Meio','Duas metades, dois sabores à sua escolha. Vale o valor do sabor mais caro (não entra na promoção 2 por X).')+
    _ljFaixa('meio',null,'Pizza grande dividida em 2 sabores, do jeito que você quiser','');
  // categorias
  LJ_CATS.forEach(c=>{
    const el=$('cat-'+c.cat); if(!el) return;
    const itens=menu.filter(m=>m.cat===c.cat).slice().sort((a,b)=>a.p-b.p||a.n.localeCompare(b.n,'pt-BR'));
    el.innerHTML=itens.length?_ljCab(c.nome,c.resumo)+itens.map(_ljPrato).join(''):'';
    el.hidden=!itens.length;
  });
  ljRenderBorda();
  ljMontarAbas();
  ljPintar();
}

// ── o Pedido Rápido ainda tem estes nomes no código (a opção de esfihas saiu do site) ──
const _esf={}; function _esfTotal(){ return 0; } function esfAtualizar(){} function addEsfihasToCart(){}

// ── BORDA RECHEADA (vale pra todas as pizzas; dá pra trocar uma a uma no pedido) ──
function ljRenderBorda(){
  const el=document.getElementById('lj-borda'); if(!el||!BORDAS||!BORDAS.length) return;
  el.innerHTML=`<h3>Borda recheada</h3><p>Vale pra todas as pizzas do pedido (no combo, nas 2). Na hora de finalizar dá pra trocar pizza por pizza.</p>
    <div class="lj-op" id="lj-borda-op">${BORDAS.map((b,i)=>`<button type="button" data-borda="${i}" aria-pressed="${i===_ljBorda}">${i===0?'Sem borda':_ljEsc(b.name)}${i&&b.price?`<small>+R$ ${_ljVal(b.price)} por pizza</small>`:''}</button>`).join('')}</div>`;
}
function ljEscolherBorda(k){
  _ljBorda=Number(k)||0;
  cart.forEach(it=>{
    if(!(typeof ehPizzaSite==='function'&&ehPizzaSite(it))) return;
    if(it.cat==='co') _ljBordaCombo(it,_ljBorda); else it.selectedBorda=bordaPadrao();
  });
  document.querySelectorAll('#lj-borda-op button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.borda)===_ljBorda)));
  updateUI();
  if(_ljBorda&&cart.some(it=>typeof ehPizzaSite==='function'&&ehPizzaSite(it))) mostrarAviso('✓ Borda '+bordaPadrao().name+' nas pizzas do pedido');
}

// ══════════════════════════════════
//  ABAS FIXAS
// ══════════════════════════════════
let _ljObs=null;
function ljMontarAbas(){
  const box=document.getElementById('lj-abas'); if(!box) return;
  const secoes=[['cat-co','Pizza em Dobro',1],['cat-meio','Meio a Meio',1]]
    .concat(LJ_CATS.map(c=>['cat-'+c.cat,c.nome,0]))
    .filter(s=>{ const el=document.getElementById(s[0]); return el&&!el.hidden&&el.innerHTML.trim(); });
  box.innerHTML=secoes.map((s,i)=>`<button type="button" class="lj-aba${s[2]?' destaque':''}" data-alvo="${s[0]}" aria-current="${i===0}">${s[1]}</button>`).join('');
  if(_ljObs) _ljObs.disconnect();
  if('IntersectionObserver' in window){
    _ljObs=new IntersectionObserver(es=>{ es.forEach(e=>{ if(!e.isIntersecting) return;
      box.querySelectorAll('.lj-aba').forEach(b=>{ const on=b.dataset.alvo===e.target.id; b.setAttribute('aria-current',String(on));
        if(on) box.scrollTo({left:b.offsetLeft-box.clientWidth/2+b.clientWidth/2,behavior:'smooth'}); });
    }); },{rootMargin:'-18% 0px -70% 0px'});
    secoes.forEach(s=>_ljObs.observe(document.getElementById(s[0])));
  }
}

// ══════════════════════════════════
//  GAVETA: ESCOLHER SABORES (combo / meio a meio)
// ══════════════════════════════════
const _ljS={modo:null,id:null,nomes:[],escolha:[],feitos:0};
function ljAbrirSheet(id,primeiro){
  const meio=id==='meio', cfg=meio?null:_comboCfg(id); if(!meio&&!cfg) return;
  _ljS.modo=meio?'meio':(id==='broto50'?'broto':'combo'); _ljS.id=id; _ljS.escolha=primeiro?[primeiro]:[]; _ljS.feitos=0;
  _ljS.nomes=meio?_ljPizzas().map(m=>m.n):cfg.sabores.slice();
  document.getElementById('lj-sheet-tit').textContent=meio?'Meio a Meio':(id==='broto50'?'Combo Pizza Broto — R$ '+_ljVal(cfg.preco):'Pizza em Dobro — R$ '+_ljVal(cfg.preco));
  document.getElementById('lj-sheet-sub').textContent=_ljS.modo==='broto'?'Escolha 2 sabores. Quer a mesma pizza duas vezes? Toque duas vezes no sabor.'
    :_ljS.modo==='meio'?'Escolha 2 sabores diferentes. Vale o valor do sabor mais caro (fora da promoção).':'Escolha 2 sabores diferentes da faixa.';
  document.getElementById('lj-sheet-cancel').textContent='Cancelar';
  const box=document.getElementById('lj-sabores');
  box.innerHTML=_ljS.nomes.map(n=>{ const m=_ljS.modo==='meio'?_ljPorNome(n):null;
    return `<button type="button" data-sab="${_ljEsc(n)}" aria-pressed="false"><span>${_ljEsc(n)}${m?` <small>R$ ${_ljVal(m.p)}</small>`:''}</span><span class="lj-conta"></span></button>`; }).join('');
  box.scrollTop=0;
  ljSheetRedesenha();
  document.getElementById('lj-sheet').hidden=false;
  document.body.classList.add('travado');
}
function ljFecharSheet(){ document.getElementById('lj-sheet').hidden=true; _ljS.modo=null; _ljTrava(); }
function ljSheetToque(n){
  const e=_ljS.escolha, vezes=e.filter(x=>x===n).length;
  if(_ljS.modo==='broto'){
    if(e.length<2) e.push(n); else if(vezes) _ljS.escolha=e.filter(x=>x!==n); else { e.shift(); e.push(n); }
  }else{
    if(vezes) _ljS.escolha=e.filter(x=>x!==n);
    else { if(e.length>=2) e.shift(); e.push(n); }
  }
  ljSheetRedesenha();
}
function ljSheetRedesenha(){
  document.querySelectorAll('#lj-sabores button').forEach(b=>{
    const v=_ljS.escolha.filter(x=>x===b.dataset.sab).length;
    b.setAttribute('aria-pressed',String(v>0));
    b.querySelector('.lj-conta').textContent=v===2?'2x':(v===1?'1x':'');
  });
  const ok=document.getElementById('lj-sheet-ok'), n=_ljS.escolha.length;
  ok.disabled=n!==2;
  ok.textContent=n===2?'Adicionar ao pedido':(n===1?'Escolha mais 1 sabor':'Escolha 2 sabores');
}
function ljSheetOk(){
  if(_ljS.escolha.length!==2) return;
  const [s1,s2]=_ljS.escolha;
  if(_ljS.modo==='meio'){
    const a=_ljPorNome(s1), b=_ljPorNome(s2); if(!a||!b) return;
    const caro=b.p>a.p?b:a;
    cart.push({id:a.id,cartId:Date.now()+Math.random(),baseId:a.id,type:'half',n:`½ ${a.n} + ½ ${b.n}`,halves:[a,b],
      p:Math.max(a.p,b.p),cat:caro.cat,selectedBorda:bordaPadrao(),removedIngredients:[],addedIngredients:[]});
  }else{
    const cfg=_comboCfg(_ljS.id); if(!cfg) return;
    const it={id:'combo-'+Date.now()+Math.floor(Math.random()*1000),faixa:cfg.id,n:`${cfg.titulo} — ${s1} + ${s2}`,
      d:`${cfg.id==='broto50'?'Combo broto':'Combo'}: ${s1} e ${s2}`,p:cfg.preco,cat:'co',img:null,
      cartId:Date.now()+Math.random(),selectedBorda:BORDAS[0],removedIngredients:[],addedIngredients:[]};
    if(_ljBorda) _ljBordaCombo(it,_ljBorda);
    cart.push(it);
  }
  updateUI();
  _ljS.feitos++;
  if(_ljS.modo==='combo'){ ljFecharSheet(); mostrarAviso('✓ Combo adicionado ao pedido'); return; }
  // meio a meio: continua na mesma tela pra montar outra direto (igual ao cardápio do Marco)
  _ljS.escolha=[]; ljSheetRedesenha();
  const q=_ljS.feitos, nomeQ=_ljS.modo==='meio'?(q===1?' pizza meio a meio adicionada. ':' pizzas meio a meio adicionadas. '):(q===1?' combo broto adicionado. ':' combos broto adicionados. ');
  document.getElementById('lj-sheet-sub').textContent=q+nomeQ+'Escolha mais 2 sabores pra outra, ou toque em Concluir.';
  document.getElementById('lj-sheet-cancel').textContent='Concluir';
}

// ══════════════════════════════════
//  ATUALIZA A TELA DEPOIS DE CADA MUDANÇA NO PEDIDO (chamado no fim do updateUI)
// ══════════════════════════════════
function _ljNomeCombo(it){ const i=String(it.n).indexOf('— '); return i>=0?it.n.slice(i+2):it.n; }
function ljPintar(){
  if(typeof cart==='undefined') return;
  // − / + de cada item (só itens inteiros; meio a meio aparece na seção dele)
  document.querySelectorAll('.lj-qtd[data-qtd]').forEach(box=>{
    const id=box.dataset.qtd, q=cart.filter(c=>String(c.id)===id&&c.type!=='half'&&c.cat!=='co').length;
    box.dataset.vazio=q?'false':'true';
    const n=box.querySelector('.qty-val'); if(n) n.textContent=q;
    const card=box.closest('.lj-prato'); if(card) card.classList.toggle('marcado',q>0);
  });
  // escolhidos de cada faixa (combos, broto) e do meio a meio — tirados direto do pedido
  const linha=(txt,cid)=>`<div class="lj-escolhido"><span>${_ljEsc(txt)}</span><button type="button" class="lj-tirar" data-tirar="${cid}">tirar</button></div>`;
  COMBOS_DEFAULT.forEach(c=>{
    const box=document.getElementById('esc-'+c.id); if(!box) return;
    box.innerHTML=cart.filter(it=>it.cat==='co'&&(it.faixa===c.id||String(it.n).indexOf(c.titulo+' —')===0))
      .map(it=>linha(_ljNomeCombo(it).replace(/^(.+) \+ \1$/,'2x $1'),it.cartId)).join('');
  });
  const bm=document.getElementById('esc-meio');
  if(bm) bm.innerHTML=cart.filter(it=>it.type==='half').map(it=>linha(`${it.halves[0].n} / ${it.halves[1].n} — R$ ${_ljVal(it.p)}`,it.cartId)).join('');
  // resumo da barra de baixo
  const r=document.getElementById('lj-resumo');
  if(r){
    const nCombo=cart.filter(i=>i.cat==='co').length, nPizza=typeof pizzasNoCarrinho==='function'?pizzasNoCarrinho(cart):0;
    const nBeb=cart.filter(i=>i.cat==='d').length, nDoce=cart.filter(i=>i.cat==='dw'||i.cat==='cz').length;
    const p=[]; const pl=(n,s,ss)=>n+' '+(n===1?s:ss);
    if(nPizza) p.push(pl(nPizza,'pizza','pizzas')); if(nCombo) p.push(pl(nCombo,'combo','combos'));
    if(nDoce) p.push(pl(nDoce,'doce','doces')); if(nBeb) p.push(pl(nBeb,'bebida','bebidas'));
    if(_ljBorda&&nPizza) p.push('borda '+bordaPadrao().name.toLowerCase());
    r.textContent=p.length?p.join(' · '):'Nenhum item';
  }
}

// ══════════════════════════════════
//  PEDIDO: abrir / fechar finalizar, limpar
// ══════════════════════════════════
function _ljTrava(){
  const ck=document.getElementById('cart-body'), sh=document.getElementById('lj-sheet');
  const aberto=(ck&&ck.style.display==='block')||(sh&&!sh.hidden);
  document.body.classList.toggle('travado',!!aberto);
}
function ljAbrirCheckout(){
  if(!cart.length) return;
  if(typeof carregarGoogleMaps==='function') carregarGoogleMaps();
  const av=document.getElementById('lj-ck-fechado'); if(av) av.hidden=ljAbertoAgora();
  document.getElementById('cart-body').style.display='block';
  updateUI();
  const c=document.querySelector('#cart-body .lj-ck-corpo'); if(c) c.scrollTop=0;
}
function ljFecharCheckout(){ document.getElementById('cart-body').style.display='none'; }
function ljLimpar(){
  if(!cart.length) return;
  cart=[]; firstHalf=null;
  updateUI(); ljFecharCheckout();
}
function ljTirar(cid){ const i=cart.findIndex(c=>String(c.cartId)===String(cid)); if(i>=0){ cart.splice(i,1); updateUI(); } }
function ljMenos(id){
  for(let i=cart.length-1;i>=0;i--){ if(String(cart[i].id)===String(id)&&cart[i].type!=='half'){ cart.splice(i,1); break; } }
  updateUI();
}
function ljMais(id){
  const m=menu.find(x=>String(x.id)===String(id)); if(!m) return;
  addItem(m.id);
}

// ── horário: terça a domingo, das 18h às 23h50 (segunda fechado) — o mesmo do selo ABERTO/FECHADO ──
function ljAbertoAgora(){ const d=new Date(), m=d.getHours()*60+d.getMinutes(); return d.getDay()!==1&&m>=18*60&&m<=23*60+50; }
function ljAtualizarAberto(){
  const a=document.getElementById('lj-aviso-fechado'); if(a) a.dataset.ativo=ljAbertoAgora()?'false':'true';
  const st=document.getElementById('status-loja'); if(st){ const ok=ljAbertoAgora(); st.innerText=ok?'ABERTO':'FECHADO'; st.className='status-badge '+(ok?'open':'closed'); }
}

// ══════════════════════════════════
//  AVISO RÁPIDO + FORMATO DE PREÇO (usados no site todo)
// ══════════════════════════════════
let _avisoTimer=null;
function mostrarAviso(msg){
  let t=document.getElementById('aviso-toast');
  if(!t){ t=document.createElement('div'); t.id='aviso-toast'; t.setAttribute('role','status'); document.body.appendChild(t); }
  t.textContent=msg; t.classList.add('on');
  clearTimeout(_avisoTimer); _avisoTimer=setTimeout(()=>t.classList.remove('on'),2200);
}
function fmtPrice(n){ return Number(n).toFixed(2).replace('.',','); }
function parseBRL(s){ return parseFloat(String(s).replace(/[^\d,]/g,'').replace(',','.'))||0; }

// compatibilidade com o código antigo (foto/meia por toque não existem mais nesta tela)
function showImg(){} function hideImg(){}
function startHalf(id){ const m=menu.find(x=>x.id===id); ljAbrirSheet('meio',m&&m.n); }
function cancelHalf(){} function pickSecond(){}

// ══════════════════════════════════
//  CLIQUES (um ouvinte só pra tela toda)
// ══════════════════════════════════
document.addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  if(b.dataset.acao==='mais') return ljMais(b.dataset.id);
  if(b.dataset.acao==='menos') return ljMenos(b.dataset.id);
  if(b.dataset.sheet) return ljAbrirSheet(b.dataset.sheet);
  if(b.dataset.sab&&b.closest('#lj-sabores')) return ljSheetToque(b.dataset.sab);
  if(b.dataset.tirar) return ljTirar(b.dataset.tirar);
  if(b.dataset.borda!=null&&b.closest('#lj-borda-op')) return ljEscolherBorda(b.dataset.borda);
  if(b.dataset.alvo&&b.closest('#lj-abas')){ const el=document.getElementById(b.dataset.alvo); if(el) el.scrollIntoView({block:'start'}); }
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape') return;
  if(!document.getElementById('lj-sheet').hidden) ljFecharSheet();
  else if(document.getElementById('cart-body').style.display==='block') ljFecharCheckout();
});
document.addEventListener('DOMContentLoaded',()=>{
  // a gaveta de finalizar abre/fecha também pelo código antigo (finalizar, Pedido Rápido): trava a rolagem junto
  const ck=document.getElementById('cart-body');
  if(ck&&'MutationObserver' in window) new MutationObserver(_ljTrava).observe(ck,{attributes:true,attributeFilter:['style']});
  // taxa mínima e máxima da tabela de bairros
  if(typeof ZONAS_ENTREGA!=='undefined'){
    const t=ZONAS_ENTREGA.map(z=>z.taxa), el=document.getElementById('lj-entrega');
    if(el) el.innerHTML=`Entrega por bairro: R$ ${_ljVal(Math.min(...t))} a R$ ${_ljVal(Math.max(...t))} · <b>grátis a partir de 3 pizzas</b>`;
  }
  ljAtualizarAberto(); setInterval(ljAtualizarAberto,60000);
});
