const base = '../../public/assets/';
const cover = document.body.classList.contains('portada');
const byClient = !cover && new URLSearchParams(location.search).has('cliente');
if (!cover) document.body.className = byClient ? 'clients' : 'direct';
const $ = s => document.querySelector(s);
const modal = $('dialog');
const people = [
  ['Valentina Ruiz','Sala Verona','sala','1.280.000','VR','10:30','418'],
  ['Camilo López','Comedor Siena','comedor','960.000','CL','11:45','421'],
  ['Lucía Rivera','Alcoba Milán','alcoba','750.000','LR','14:00','425'],
  ['Andrés Paz','Silla Roma','silla','180.000','AP','15:20','426'],
  ['Paula Gómez','Mesa Oslo','mesa','320.000','PG','16:00','429']
];
const actions = [
  ['cotizar','file-text','Nueva cotización'],
  ['pedido','clipboard-text','Nuevo pedido'],
  ['abono','wallet','Registrar abono'],
  ['remision','truck','Hacer remisión']
];
const tools = [
  ['Ventas', [['Clientes','users-three'],['Cotizaciones','file-text'],['Pedidos','clipboard-text'],['Garantías','folder-open']]],
  ['Operación', [['Abonos','wallet'],['Remisiones','truck'],['Producción','stack'],['Agenda','calendar-dots']]],
  ['Administración', [['Nómina','users-three'],['Recaudos','chart-bar'],['Facturación','file-text'],['Configuración','gear-six']]]
];
const icon = name => `<i aria-hidden="true" style="--i:url('${icons[name]}')"></i>`;
const btn = (cmd, label, cls='') => `<button data-cmd="${cmd}" class="${cls}">${label}</button>`;
const face = n => `<span class="face tone${n}">${people[n][4]}</span>`;
const photo = n => `<img class="product" alt="" src="${base}categories/furniture/${people[n][2]}-v1.webp">`;
const line = (main,sub) => `<span class="line"><strong>${main}</strong><small>${sub}</small></span>`;
const arrow = icon('caret-right');
const quick = () => '<div class="quick">' + actions.map(([id,img,text]) =>
  btn(id,`<span class="symbol">${icon(img)}</span>${text}`)).join('') + '</div>';
let chosen = 0, site = 'Principal';
const search = `<label class="search">${icon('magnifying-glass')}<input id="search" type="search" autocomplete="off"
  aria-label="Buscar cliente, pedido o cotización" placeholder="Buscar cliente, pedido o cotización"><kbd>/</kbd></label>`;
const signature = `<img alt="Maddy" class="signature" src="${base}brand/maddy-signature.svg">`;
const mark = `<span class="mark"><img alt="" src="${base}brand/maderarte-logo-2026.webp"><img alt="Maderarte" src="${base}brand/maderarte-wordmark-algerian.png"></span>`;
function frame() {
  if (cover) return renderCover();
  $('header').innerHTML = `<div class="wrap bar">
    ${btn('Inicio',signature,'brand')}
    <nav>${['Inicio','Clientes','Cotizaciones','Pedidos'].map(x=>btn(x,x)).join('')}</nav>
    ${btn('sede',icon('map-pin')+site+icon('caret-down'),'site')}
    <button class="profile" data-cmd="Cuenta" aria-label="Cuenta de Ana Pérez">AP</button>
    ${btn('menu',icon('dots-three')+'Menú','more')}
  </div>`;
  $('footer').innerHTML = ['Inicio','Clientes','Pedidos','menu'].map((x,n)=>
    btn(x,icon(['house','users-three','clipboard-text','dots-three'][n])+(n===3?'Menú':x))).join('');
  $('main').innerHTML = `<div class="wrap">
    <section class="hero">
      <div class="art"><span></span><img alt="" src="${base}brand/maddy-portada.webp"></div>
      <div class="hello">${mark}<p>Viernes, 18 de diciembre</p><h1><span>Buenos días,</span> Ana</h1></div>
      ${search}
    </section>
    <div id="work"></div>
  </div>`;
  $('#search').onfocus = () => { $('#search').blur(); find(''); };
  if(innerWidth<365) $('#search').placeholder='Buscar cliente o documento';
  workspace();
}
const quote = n => 'COT-'+(1052-n);
const op = n => 'OP-'+people[n][6];
function recent(n,isQuote) {
  const [name,product] = people[n];
  return btn((isQuote?'quote:':'op:')+n,photo(n)+line(name, (isQuote?quote(n):op(n))+' · '+product)+
    `<span class="tag ${isQuote?'violet':''}">${isQuote?'Cotización':'Pedido'}</span>`+arrow,'row');
}
function schedule() {
  return people.slice(0,3).map(([name,,,,,time],n)=>
    btn(['op:0','quote:1','op:2'][n],`<time>${time}</time>`+
    line(['Entregar sala','Confirmar cotización','Cobrar saldo'][n],name)+arrow,'row task')).join('');
}
const heading = (name,cmd,link) => `<div class="heading"><h2>${name}</h2>${btn(cmd,link)}</div>`;
function workspace() {
  if(!byClient) {
    $('#work').innerHTML = `${quick()}<div class="columns">
      <section>${heading('Actividad reciente','Historial','Ver todo')}<div class="card">
        ${[0,1,2,3].map(n=>recent(n,n%2)).join('')}</div></section>
      <section>${heading('Para hoy','Agenda','Ver agenda')}<div class="card">${schedule()}</div></section></div>`;
    return;
  }
  const [name,product,,balance] = people[chosen];
  $('#work').innerHTML = `<div class="columns">
    <section>${heading('Clientes recientes','Clientes','Ver todos')}
      <div class="card rail">${people.map(([person,, , , , ,id],n)=>
      btn('person:'+n,face(n)+line(person,op(n))+arrow,'row'+(chosen===n?' selected':''))).join('')}</div>
    </section>
    <section class="detail card">
      <div class="summary">${face(chosen)}${line(name,'Cliente · '+site)}${btn('detail:'+chosen,'Ver ficha'+arrow)}</div>

      ${btn('op:'+chosen,photo(chosen)+line(product,op(chosen))+line('$'+balance,'Saldo pendiente')+arrow,'row order')}
      ${quick()}
      ${btn('quote:'+chosen,icon('file-text')+line('Cotización '+quote(chosen),'Lista para convertir en pedido')+arrow,'row')}
    </section></div>`;
}
function show(title,markup,cls='') {
  modal.className = cls;
  modal.innerHTML = `<div class="dialogbar"><h2 id="title">${title}</h2>
    <button aria-label="Cerrar" data-cmd="close">${icon('x')}</button></div>${markup}`;
  if(!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function find(term, action='') {
  const title = actions.find(x=>x[0]===action)?.[2] || 'Buscar';
  const order = ['abono','remision'].includes(action);
  const prompt = order ? 'Elige el pedido' : action ? 'Elige el cliente' : 'Clientes recientes';
  show(title,search.replace('id="search"','id="term"').replace('<kbd>/</kbd>','')+
    `<h3>${prompt}</h3><div id="results" aria-live="polite"></div>`);
  const input = $('#term');
  input.value = term;
  function filter() {
    const normalize = s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s-]/g,'');
    const q = normalize(input.value);
    $('#results').innerHTML = people.map(([name,product],n)=>{
      const isQuote = q && normalize(quote(n)).includes(q) && !action;
      const isOrder = order || (q && normalize(op(n)+' '+product).includes(q));
      if(q && !isQuote && !normalize(name).includes(q) && !normalize(op(n)+' '+product).includes(q)) return '';
      const cmd = action ? action+':'+n : (isQuote?'quote:':isOrder?'op:':byClient?'person:':'detail:')+n;
      return btn(cmd,face(n)+line(name,(isQuote?quote(n):op(n))+' · '+product)+arrow,'row');
    }).join('') || '<p>Sin resultados. Prueba con otro nombre o número.</p>';
  }
  input.oninput = filter;
  input.onkeydown = e=>{if(e.key==='Enter') $('#results button')?.click()};
  filter();
  input.focus();
}
function go(cmd) {
  const [key,id] = cmd.split(':');
  const n = Number(id ?? chosen);
  const [name,product,,balance] = people[n];
  const action = actions.find(a=>a[0]===key);
  const row = (key,label,symbol) => btn(key,icon(symbol)+label+arrow,'row');
  if(action) {
    if(id===undefined && !byClient && !modal.open) return find('',key);
    const needsOrder = ['abono','remision'].includes(key);
    return show(action[2], `<h3>${site}</h3>${btn('detail:'+n,face(n)+line(name,'Ver ficha')+arrow,'row')}
      ${needsOrder || key==='pedido' && cmd.endsWith(':convertir') ? recent(n,!needsOrder):''}
      ${key==='abono'?'<p>Saldo pendiente <strong>$'+balance+'</strong></p>':''}
      ${btn('change:'+n+':'+key,needsOrder?'Cambiar pedido':'Cambiar cliente','primary')}
      <p>Vista de muestra. No se guardan datos.</p>`);
  }
  switch(key) {
    case 'close': modal.close(); break;
    case 'Inicio': modal.close(); window.scrollTo(0,0); break;
    case 'change': find('',cmd.split(':')[2]); break;
    case 'menu':
      if (cover) return coverMenu();
      show('Menú',tools.map(([group,items])=>`<h3>${group}</h3><div class="tools">${items.map(([label,img])=>row(label,label,img)).join('')}</div>`).join(''),'menu');
      break;
    case 'sede':
      if (cover) return coverSite();
      show('Sede',['Principal','Terraplaza'].map(x=>row('set'+x,x,site===x?'check':'map-pin')).join('')); break;
    case 'setPrincipal': case 'setTerraplaza': site=key.slice(3);modal.close();frame();break;
    case 'Clientes':find('');break;
    case 'person': chosen=n; modal.close();workspace();$('.selected').focus({preventScroll:true});break;
    case 'detail':
      chosen=n;
      if(byClient) workspace();
      show(name,quick()+recent(n,false)+recent(n,true)); break;
    case 'quote': case 'op':
      show(key==='quote'?quote(n):op(n),btn('detail:'+n,photo(n)+line(name,product)+arrow,'row')+
        (key==='quote'?btn('pedido:'+n+':convertir','Convertir en pedido','primary'):
        `<p>Saldo pendiente <strong>$${balance}</strong></p>`+
        row('abono:'+n,'Registrar abono','wallet')+row('remision:'+n,'Hacer remisión','truck')));break;
    case 'Agenda':show(key,schedule());break;
    case 'Pedidos':case 'Cotizaciones':case 'Historial':case 'Abonos':case 'Remisiones':
      show(key,people.map((_,i)=>recent(i,key==='Cotizaciones'||key==='Historial'&&i%2)).join(''));break;
    case 'Cuenta':show('Ana Pérez',row('sede',site,'map-pin')+row('Configuración','Configuración','gear-six'));break;
    default:show(key,'<p>Este módulo queda fuera de la demostración del inicio.</p>'+btn('menu','Volver al menú','primary'));
  }
}
document.addEventListener('click', e=>{
  const button = e.target.closest('[data-cmd]');
  if(button) go(button.dataset.cmd);
  if(e.target===modal && !button) {
    const r = modal.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) modal.close();
  }
});
document.addEventListener('keydown',e=>{
  if(!modal.open && e.key==='/'){e.preventDefault(); find('')}
});
frame();
