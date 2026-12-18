const $=s=>document.querySelector(s)
const dlg=$('#dialog')
const ico=s=>'<i data-i="'+s+'" aria-hidden="true"></i>'
const paint=()=>document.querySelectorAll('i[data-i]').forEach(el=>el.style.setProperty('--icon','url('+icons[el.dataset.i]+')'))
const money=n=>'$ '+Number(n).toLocaleString('es-CO')
const people=[
 ['Laura Moreno','Sofá Tokio','sala','OP-214',2850000,900000],
 ['Daniel Ortiz','Comedor Siena','comedor','COT-695',3640000,0],
 ['Sofía Restrepo','Cama Torino','alcoba','OP-212',1860000,1450000],
 ['Juan Jiménez','Mesa Oslo','mesa','OP-210',845000,430000],
 ['Pilar García','Escritorio Riga','oficina','COT-691',1350000,0]
]
const events=[
 [18,'9:30','Visita en sala',1,'a. m.'],[18,'11:00','Confirmar entrega',0,'a. m.'],[18,'3:00','Revisar medidas',2,'p. m.'],
 [19,'9:00','Revisar propuesta',4,'a. m.'],[19,'2:30','Entrega de pedido',0,'p. m.'],[17,'10:00','Confirmar medidas',1,'a. m.'],[15,'4:30','Enviar cotización',4,'p. m.'],[16,'10:30','Agendar entrega',3,'a. m.'],[14,'9:30','Reunión en sala',0,'a. m.']
]
const actions=[['cotizar','file-text','Cotizar','Nueva cotización'],['pedido','clipboard-text','Pedido','Nuevo pedido'],['abono','wallet','Abono','Registrar abono'],['remision','truck','Remisión','Crear remisión']]
const tabs=[['inicio','house','Inicio'],['agenda','calendar-dots','Agenda'],['clientes','users-three','Clientes'],['ventas','folder-open','Ventas'],['menu','dots-three','Menú']]
const extras=[['cotizaciones','file-text','Cotizaciones'],['pedidos','clipboard-text','Pedidos'],['abonos','wallet','Abonos'],['remisiones','truck','Remisiones'],['nomina','user-circle','Nómina'],['produccion','stack','Producción'],['caja','chart-bar','Caja'],['perfil','gear-six','Mi cuenta']]
const weekdays=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']
const completed=new Set(),created=[]
let branch='Sede principal',day=18,screen='inicio',operation='',which=0
function pic(n){return '<img class="pic" alt="" src="../../../public/assets/categories/furniture/'+people[n][2]+'-v1.webp">'}
const label=(a,b)=>'<span class="text"><strong>'+a+'</strong><small>'+b+'</small></span>'
const button=(a,l,c='link')=>'<button data-nav="'+a+'" class="'+c+'">'+l+'</button>'
const heading=(t,l='')=>'<div class="head"><h2>'+t+'</h2>'+l+'</div>'
const row=(a,st,title,sub,last='')=>button(a,st+label(title,sub)+last+ico('caret-right'),'row')
const input=()=>'<label class="search">'+ico('magnifying-glass')+'<input type="search" aria-label="Buscar cliente o documento" placeholder="Buscar cliente o documento" autocomplete="off"></label>'
function navigation(){
 $('#nav').innerHTML=tabs.map(([id,icon,title])=>'<button data-nav="'+id+'" '+(id===screen?'aria-current="page"':'')+'>'+ico(icon)+'<span>'+title+'</span>'+(id==='agenda'?'<b class="count">'+events.filter((e,i)=>e[0]===18&&!completed.has(i)).length+'</b>':id==='menu'?ico('caret-right'):'')+'</button>').join('')
}
function banner(){
 return '<section class="hero"><div class="art"><div class="ring"></div><img src="../../../public/assets/brand/maddy-portada.webp" class="maddy" alt=""><img class="signature" src="../../../public/assets/brand/maddy-signature.svg" alt="Maddy"></div><div class="greeting"><time>Viernes, 18 de diciembre</time><h1>Buenos días, <span>Ana</span></h1></div><button class="search" data-nav="buscar">'+ico('magnifying-glass')+'Buscar cliente o documento<span class="key">Ctrl K</span></button></section>'
}
function quick(){
 return '<div class="actions">'+actions.map(([id,icon,short,long])=>'<button data-action="'+id+'" aria-label="'+long+'"><span class="tile">'+ico(icon)+'</span><span class="wide">'+long+'</span><span class="narrow">'+short+'</span></button>').join('')+'</div>'
}
function schedule(full=false){
 const on=events.filter(e=>e[0]===day)
 return '<section class="panel schedule">'+heading(full?'Diciembre de 2026':'Mi agenda',full?button('hoy','Hoy'):button('agenda','Ver agenda'+ico('caret-right')))+'<div class="week">'+weekdays.map((s,n)=>'<button data-day="'+(14+n)+'" aria-pressed="'+(day===14+n)+'"><span>'+s+'</span><b>'+(14+n)+'</b></button>').join('')+'</div><div class="list">'+(on.map(e=>{
 const i=events.indexOf(e),ok=completed.has(i)
 return '<div class="appointment '+(ok?'done':'')+'"><button class="row" data-nav="task-'+i+'"><span class="time">'+e[1]+'<small>'+e[4]+'</small></span>'+label(e[2],people[e[3]][0])+'</button><button class="check" data-done="'+i+'" aria-label="Marcar '+e[2]+'" aria-pressed="'+ok+'"><span>'+ico('check')+'</span></button></div>'
 }).join('')||'<p class="empty">Día libre de compromisos.</p>')+'</div></section>'
}
function client(n,kind='det'){
 const [name,product,type,code,amount]=people[n]
 return row(kind+'-'+n,pic(n),name,product+' · '+code,kind==='det'?'<b class="price">'+money(amount)+'</b>':'')
}
function sales(){return '<section class="panel recent">'+heading('Ventas recientes',button('ventas','Ver todas'+ico('caret-right')))+'<div class="list">'+created.slice(0,1).map(formatRecord).join('')+people.slice(0,created.length?3:4).map((d,i)=>client(i)).join('')+'</div></section>'}
function formatRecord(r){return row('saved-'+created.indexOf(r),pic(r.n),people[r.n][0],r.label+' · Prueba','<b class="price">'+money(r.amount)+'</b>')}
function view(key){
 dlg.close();screen=key;navigation()
 let body
 if(key==='inicio')body=banner()+heading('Accesos rápidos')+quick()+'<div class="columns">'+schedule()+sales()+'</div>'
 else if(key==='agenda')body=schedule(true)
 else body=input()+'<div class="panel hits"></div>'
 $('#main').innerHTML='<div class="top"><h1>'+tabs.find(t=>t[0]===key)[2]+'</h1>'+button('pendientes',ico('bell-simple')+'<span class="dot"></span><span class="sr">Pendientes</span>','bell')+'</div><div class="content '+key+'">'+body+'</div>'
 $('#main').scrollTop=0
 if(['clientes','ventas'].includes(key))bindSearch($('#main'))
 paint()
}
function popup(t,html,kind=''){
 dlg.className=kind
 $('#inside').innerHTML='<div class="modal-head">'+heading(t,button('cerrar',ico('x')+'<span class="sr">Cerrar</span>','close'))+'</div>'+html
 $('#inside h2').id='heading';if(!dlg.open)dlg.showModal();dlg.scrollTop=0;paint()
}
function menu(){
 const group=(title,arr)=>'<section class="group"><h3>'+title+'</h3>'+arr.map(([id,icon,text])=>button(id,ico(icon)+text+ico('caret-right'),'shortcut')).join('')+'</section>'
 popup('Menú',group('Ventas',extras.slice(0,4))+group('Empresa',extras.slice(4)),'menu')
}
const clean=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function bindSearch(container,mode='det',filter=''){
 const field=container.querySelector('input'),hits=container.querySelector('.hits')
 function update(){
 const q=clean(field.value)
 let items=people.filter(d=>clean(d.join(' ')).includes(q)&&d[3].startsWith(filter))
 const records=mode==='det'&&screen!=='clientes'?created.filter(r=>clean(people[r.n].join(' ')+r.label).includes(q)&&(!filter||r.id===({OP:'pedido',COT:'cotizar'})[filter])).map(formatRecord).join(''):''
 hits.innerHTML=(records+items.map(d=>client(people.indexOf(d),mode)).join(''))||'<p class="empty">Sin coincidencias</p>';paint()
 }
 field.oninput=update;update()
}
function start(id){
 operation=id
 const op=actions.find(x=>x[0]===id)
 const needsOrder=['abono','remision'].includes(id)
 popup(op[3],'<p class="subtitle">'+branch+' · '+(needsOrder?'Elige un pedido':'Elige un cliente')+'</p>'+input()+'<div class="hits"></div>')
 bindSearch(dlg,'select',needsOrder?'OP':'')
}
function select(n){
 which=n
 const [name,product,type,code,amount,paid]=people[n]
 const title=actions.find(x=>x[0]===operation)[3]
 const desc=operation==='abono'?'Saldo de '+code+' · '+money(amount-paid):operation==='remision'?'Pedido '+code:'Valor unitario · '+money(amount)
 const field=operation==='abono'?'<label class="field">Valor del abono ($)<input id="amount" type="number" min="1" max="'+(amount-paid)+'" value="100000" required></label>':operation==='remision'?'<label class="field">Fecha de entrega<input type="date" required value="2026-12-19"></label>':'<label class="field">Cantidad<input id="qty" type="number" min="1" max="99" value="1" required></label>'
 popup(title,'<p class="subtitle">'+name+' · '+branch+'</p><div class="detail">'+pic(n)+label(product,desc)+'</div><form id="sample">'+field+'<p class="note">Simulación local. No se envían datos.</p><button type="submit" class="primary">Guardar ejemplo '+ico('arrow-right')+'</button></form>')
 $('#sample').onsubmit=e=>{
 e.preventDefault()
 created.unshift({id:operation,n,label:({abono:'Abono',remision:'Remisión',cotizar:'Cotización',pedido:'Pedido'})[operation],amount:$('#amount')?Number($('#amount').value):amount*Number($('#qty')?.value||1)})
 view('inicio');saved(0)
 }
}
function saved(n){
 const r=created[n]
 popup(r.label+' de prueba','<p class="subtitle">'+people[r.n][0]+'</p><div class="detail">'+pic(r.n)+label(people[r.n][1],money(r.amount))+'</div><p class="note">El ejemplo se borrará al recargar la página.</p>'+button('cerrar','Listo','primary'))
}
function go(id){
 if(id==='cerrar')return dlg.close()
 if(id==='menu')return menu()
 if(tabs.some(t=>t[0]===id))return view(id)
 if(id==='hoy'){day=18;return view('agenda')}
 if(id==='pendientes'){day=18;return view('agenda')}
 if(id==='buscar'||id==='cotizaciones'||id==='pedidos'){
 popup(id==='buscar'?'Buscar':id==='cotizaciones'?'Cotizaciones':'Pedidos',input()+'<div class="hits"></div>')
 bindSearch(dlg,'det',id==='pedidos'?'OP':id==='cotizaciones'?'COT':'');dlg.querySelector('input').focus();return
 }
 if(id==='sede')return popup('Elegir sede',['Sede principal','Terraplaza'].map((s,i)=>button('branch-'+i,'<span class="site s'+i+'"></span>'+label(s,i?'Local 113 · Primer piso':'Edificio Dorado')+ico(s===branch?'check':'caret-right'),'row')).join(''))
 const [kind,index]=id.split('-'),n=Number(index)
 if(kind==='branch'){branch=n?'Terraplaza':'Sede principal';$('.branch span').textContent=branch;return dlg.close()}
 if(kind==='det'){
 const [name,product,type,code,amount]=people[n]
 return popup(name,'<div class="detail">'+pic(n)+label(product,code+' · '+money(amount))+'</div>'+(code.startsWith('COT')?button('pedido-'+n,'Convertir en pedido','primary'):button('abono-'+n,'Registrar abono','primary')+button('remision-'+n,'Crear remisión','secondary')))
 }
 if(kind==='select')return select(n)
 if(['pedido','abono','remision'].includes(kind)){operation=kind;return select(n)}
 if(kind==='saved')return saved(n)
 if(kind==='task'){const e=events[n];return popup(e[2],'<p class="subtitle">'+e[0]+' de diciembre · '+e[1]+' '+e[4]+'</p>'+client(e[3])+button('cerrar','Volver','secondary'))}
 if(id==='perfil')return popup('Ana Martínez','<p class="subtitle">Asesora comercial · '+branch+'</p><p class="note">Prototipo de Maddy con datos ficticios. Los cambios se conservan hasta recargar la página.</p>'+button('cerrar','Listo','primary'))
 if(['abonos','remisiones'].includes(id))return start(id==='abonos'?'abono':'remision')
 popup(extras.find(t=>t[0]===id)[2],'<p class="note">Este módulo queda fuera de la demostración de Inicio.</p>'+button('menu','Volver al menú','primary'))
}
document.addEventListener('click',e=>{
 if(e.target===dlg){dlg.close();return}
 const b=e.target.closest('button');if(!b)return
 const d=b.dataset
 if(d.nav)go(d.nav)
 if(d.action)start(d.action)
 if(d.day){day=Number(d.day);refresh()}
 if(d.done){const n=Number(d.done);completed.has(n)?completed.delete(n):completed.add(n);refresh()}
})
function refresh(){navigation();$('.schedule').outerHTML=schedule(screen==='agenda');paint()}
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();go('buscar')}})
view('inicio')
