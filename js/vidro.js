// Menu da loja (hambúrguer). Sem efeitos pesados: só abre/fecha e leva às seções.
(function(){
  'use strict';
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
  document.addEventListener('keydown',function(e){ if(e.key==='Escape') ljMenu(false); });
})();
