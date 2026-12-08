// ══════════════════════════════════════════════════════════════════════
//  VIDRO estilo iPhone (só na loja): lente líquida atrás dos botões, onda de luz
//  no toque e o menu hambúrguer de vidro. Leve: aparelho fraco (data-leve) e quem
//  pede menos movimento ficam só com o vidro desfocado, sem animação.
// ══════════════════════════════════════════════════════════════════════
(function(){
  'use strict';
  var html=document.documentElement;
  var leve=function(){ return html.getAttribute('data-leve')==='1'||matchMedia('(prefers-reduced-motion: reduce)').matches; };

  // lente líquida: o fundo atrás do botão ondula devagar (filtro SVG no backdrop — só o Chrome/Android desenha;
  // no iPhone o botão continua de vidro desfocado normal)
  var chromium=!!(navigator.userAgentData&&navigator.userAgentData.brands&&navigator.userAgentData.brands.some(function(b){return /Chromium|Google Chrome/.test(b.brand);}));
  if(chromium&&!leve()){
    var ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
    svg.setAttribute('width','0'); svg.setAttribute('height','0'); svg.setAttribute('aria-hidden','true');
    svg.style.cssText='position:absolute;width:0;height:0;overflow:hidden';
    svg.innerHTML='<filter id="lj-liquido" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">'+
      '<feTurbulence type="fractalNoise" baseFrequency="0.011 0.028" numOctaves="2" seed="7" result="ruido">'+
        '<animate attributeName="baseFrequency" dur="10s" values="0.011 0.028;0.017 0.02;0.011 0.028" repeatCount="indefinite"/></feTurbulence>'+
      '<feGaussianBlur in="ruido" stdDeviation="1.6" result="suave"/>'+
      '<feDisplacementMap in="SourceGraphic" in2="suave" scale="26" xChannelSelector="R" yChannelSelector="G"/></filter>';
    (document.body||html).appendChild(svg);
    html.classList.add('liquido');
  }

  // onda de luz no toque, a partir do ponto onde o dedo encostou
  var ALVOS='.lj-rapido,.lj-wa,.lj-aba,.lj-montar,.lj-qtd button,.lj-op button,.lj-enviar,.lj-sheet-pe button,.lj-grupo button,.pay-chips button,.btn-local,.lj-hamb,.lj-menu-item,.lj-pill,.lj-admin,.lj-sabores button';
  document.addEventListener('pointerdown',function(e){
    if(leve()) return;
    var b=e.target.closest&&e.target.closest(ALVOS); if(!b||b.disabled) return;
    var r=b.getBoundingClientRect(), d=Math.max(r.width,r.height)*2.2, o=document.createElement('span');
    o.className='lj-onda';
    o.style.width=o.style.height=d+'px';
    o.style.left=(e.clientX-r.left-d/2)+'px'; o.style.top=(e.clientY-r.top-d/2)+'px';
    b.appendChild(o);
    setTimeout(function(){ o.remove(); },750);
  },{passive:true});

  // menu hambúrguer
  window.ljMenu=function(abrir){
    var on=abrir==null?!document.body.classList.contains('lj-menu-aberto'):!!abrir;
    document.body.classList.toggle('lj-menu-aberto',on);
    var b=document.getElementById('lj-hamb'); if(b) b.setAttribute('aria-expanded',String(on));
    var m=document.getElementById('lj-menu'); if(m) m.setAttribute('aria-hidden',String(!on));
  };
  window.ljIrPara=function(id){
    ljMenu(false);
    var el=document.getElementById(id); if(!el) return;
    if(el.tagName==='DETAILS') el.open=true;
    setTimeout(function(){ el.scrollIntoView({behavior:'smooth',block:'start'}); },120);
  };
  document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&document.body.classList.contains('lj-menu-aberto')) ljMenu(false); });
})();
