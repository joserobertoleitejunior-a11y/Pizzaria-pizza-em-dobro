// Cardápio salgado padrão (preços 35/38/41/46) — fonte única p/ Admin/Dashboard/Caixa.
// Doces, calzones e bebidas continuam vindo do banco como antes.
const CARDAPIO_SALGADO_PADRAO=[
  {id:7, slug_id:7, name:'Mussarela', description:'Molho, mussarela, tomate, orégano e azeitona', price:35.00, category:'p'},
  {id:8, slug_id:8, name:'2 Napolitana', description:'Molho, mussarela, parmesão, tomate, orégano e azeitona', price:35.00, category:'p'},
  {id:2, slug_id:2, name:'Calabresa', description:'Molho, calabresa, cebola, orégano e azeitonas', price:35.00, category:'p'},
  {id:6, slug_id:6, name:'Milho', description:'Molho, mussarela, tomate, milho, orégano e azeitona', price:35.00, category:'p'},
  {id:1, slug_id:1, name:'Alho Frito', description:'Molho, mussarela, alho frito, tomate, orégano e azeitonas', price:35.00, category:'p'},
  {id:9, slug_id:9, name:'Palmito', description:'Molho, mussarela, palmito, orégano e azeitona', price:35.00, category:'p'},
  {id:47, slug_id:47, name:'2 Queijos', description:'Molho, requeijão cremoso, mussarela, orégano e azeitonas', price:38.00, category:'p'},
  {id:5, slug_id:5, name:'Marguerita', description:'Molho, mussarela, parmesão, manjericão, orégano e azeitona', price:38.00, category:'p'},
  {id:4, slug_id:4, name:'Frango Catupiry', description:'Molho, frango, requeijão cremoso, orégano e azeitona', price:38.00, category:'p'},
  {id:48, slug_id:48, name:'Frango Cheddar', description:'Molho, frango, cheddar, orégano e azeitona', price:38.00, category:'p'},
  {id:3, slug_id:3, name:'Calabresa Piry', description:'Molho, calabresa, requeijão cremoso, orégano e azeitona', price:38.00, category:'p'},
  {id:15, slug_id:15, name:'Calabresa Cheddar', description:'Molho, calabresa, cheddar, orégano e azeitona', price:38.00, category:'p'},
  {id:13, slug_id:13, name:'Bauru', description:'Molho, presunto, mussarela, tomate, orégano e azeitona', price:41.00, category:'s'},
  {id:22, slug_id:22, name:'Portuguesa', description:'Molho, presunto, palmito, ervilha, ovo, cebola, mussarela, orégano e azeitona', price:41.00, category:'s'},
  {id:12, slug_id:12, name:'Bacon', description:'Molho, mussarela, bacon, alho frito, orégano e azeitona', price:41.00, category:'s'},
  {id:17, slug_id:17, name:'Franqueijo', description:'Molho, frango, mussarela, orégano e azeitona', price:41.00, category:'s'},
  {id:24, slug_id:24, name:'Toscana', description:'Molho, calabresa, cebola, mussarela, orégano e azeitona', price:41.00, category:'s'},
  {id:23, slug_id:23, name:'4 Queijos', description:'Molho, requeijão cremoso, mussarela, parmesão, gorgonzola, orégano e azeitona', price:41.00, category:'s'},
  {id:11, slug_id:11, name:'Atum', description:'Molho, atum, cebola, mussarela, orégano e azeitona', price:46.00, category:'s'},
  {id:21, slug_id:21, name:'Peperone', description:'Molho, mussarela, pepperone, cebola, parmesão, orégano e azeitona', price:46.00, category:'s'},
  {id:20, slug_id:20, name:'Peito de Peru', description:'Molho, peito de peru, mussarela, tomate, orégano e azeitona', price:46.00, category:'s'},
  {id:10, slug_id:10, name:'5 Queijos', description:'Molho, requeijão cremoso, mussarela, cheddar, parmesão, gorgonzola, orégano e azeitona', price:46.00, category:'s'},
  {id:18, slug_id:18, name:'Franqueijo Piry', description:'Molho, frango, requeijão cremoso, mussarela, orégano e azeitona', price:46.00, category:'s'},
  {id:49, slug_id:49, name:'Franqueijo Cheddar', description:'Molho, frango, cheddar, mussarela, orégano e azeitona', price:46.00, category:'s'},
  {id:16, slug_id:16, name:'Fran Bacon', description:'Molho, frango, mussarela, bacon, alho frito, orégano e azeitona', price:46.00, category:'s'},
  {id:26, slug_id:26, name:'Toscana Piry', description:'Molho, calabresa, cebola, requeijão cremoso, mussarela, orégano e azeitona', price:46.00, category:'s'},
  {id:25, slug_id:25, name:'Toscana Cheddar', description:'Molho, calabresa, cebola, cheddar, mussarela, orégano e azeitona', price:46.00, category:'s'},
  {id:19, slug_id:19, name:'Lombo', description:'Molho, lombo canadense, cebola, mussarela, orégano e azeitona', price:46.00, category:'s'},
  {id:45, slug_id:45, name:'Baiana', description:'Molho, mussarela, calabresa, ovo, cebola, pimenta calabresa, orégano e azeitona', price:46.00, category:'s'},
  {id:14, slug_id:14, name:'Brócolis com Bacon', description:'Molho, brócolis, bacon, alho frito, orégano e azeitona', price:46.00, category:'s'},
];
// Aplica o padrão sobre itens do banco (menu_items): salgada conhecida ganha
// nome/descrição/preço/categoria novos; faltante entra; resto fica como está.
function aplicarCardapioPadrao(itensBanco){
  const norm=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const aliases={'napolitana':'2 napolitana','quatro queijos':'4 queijos','frambacon':'fran bacon','brocolis com bacon':'brocolis com bacon'};
  const porSlug=new Map(), porNome=new Map();
  (itensBanco||[]).forEach(i=>{ if(i.slug_id!=null) porSlug.set(Number(i.slug_id),i); const k=norm(i.name); if(k&&!porNome.has(k)) porNome.set(k,i); if(aliases[k]&&!porNome.has(aliases[k])) porNome.set(aliases[k],i); });
  const usados=new Set(), out=[];
  CARDAPIO_SALGADO_PADRAO.forEach(p=>{
    const b=porSlug.get(p.slug_id)||porNome.get(norm(p.name));
    if(b){ usados.add(b); out.push(Object.assign({},b,p,{id:b.id!=null?b.id:String(p.slug_id),active:b.active!==false,img_url:b.img_url!=null?b.img_url:null})); }
    else out.push(Object.assign({},p,{id:String(p.slug_id),active:true,img_url:null}));
  });
  (itensBanco||[]).forEach(i=>{ if(!usados.has(i)) out.push(i); });
  return out.sort((a,b)=>(Number(a.slug_id)||999)-(Number(b.slug_id)||999));
}
if(typeof module!=='undefined'&&module.exports) module.exports={CARDAPIO_SALGADO_PADRAO,aplicarCardapioPadrao};
