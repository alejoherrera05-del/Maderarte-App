import {apiRequest,createRequestId} from '../core/api.js';
import {APP_CONFIG,withPreview} from '../core/config.js';
import {hasPermission} from '../core/permissions.js';
import {escapeHtml as e,initials} from '../core/format.js';
import {payrollTypes,payrollMoney as money} from '../core/payroll-document.js';
import {PAYROLL_RATES,payrollCalculate,payrollDays,payrollPeriod,payrollPeriodLabel} from '../core/payroll-rules.js';
import {hidePayrollFeedback,payrollLoadingPanel,showPayrollProgress,showPayrollSuccess} from './payroll-feedback.js';
import {bindPayrollBenefitEditor,payrollBenefitEditorHtml,readPayrollBenefitEditor} from './payroll-benefits-ui.js';
let root;
const $=id=>document.getElementById(id),state={data:null,session:null,tab:'quincena',history:{query:'',status:'',type:'',month:''},run:null,runMonth:'',runHalf:'',runLoading:0,busy:false,needsRender:false,requests:new Map()};
const statusLabels={EMITIDO:'Pendiente de pago',PAGADO:'Pagado',ANULADO:'Anulado',PENDIENTE:'Pendiente',PAGADA:'Pagada',EN_COMPROBANTE:'En comprobante',REVISAR:'Revisar venta',NO_APLICA:'Venta anulada'};
const can=p=>hasPermission(state.session,p),date=v=>v?new Intl.DateTimeFormat('es-CO',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(String(v).slice(0,10)+'T12:00:00Z')):'Sin fecha';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function mockData(){const emp={id:'EMP-DEMO',revision:1,name:'Trabajador de muestra',document:'DEMO-001',role:'Asesor comercial',branch:'MP',start:'2026-01-01',end:'2026-12-31',contract:'Término fijo',status:'ACTIVO',salary:0,transport:true,sellerUid:'DEMO'};return {employees:[emp],receipts:[],sellers:[{id:'DEMO',name:'Asesor de muestra'}],rates:PAYROLL_RATES,settings:[],commissions:[{order:'MP-OP-DEMO-001',date:'2026-01-12',client:'Cliente de muestra',seller:'Asesor de muestra',owner:'DEMO',employeeId:emp.id,total:5000000,paid:500000,amount:50000,status:'PENDIENTE',delivery:'Pendiente'},{order:'TP-OP-DEMO-002',date:'2026-06-04',client:'Cliente de muestra',seller:'Asesor de muestra',owner:'DEMO',employeeId:emp.id,total:3200000,paid:3200000,amount:32000,status:'PENDIENTE',delivery:'Entregado'}]};}
async function request(action,p={}){if(APP_CONFIG.preview.enabled){if(action==='NOMINA_LISTAR')return mockData();if(action==='NOMINA_QUINCENA')return previewRun(p);if(action==='NOMINA_OBTENER'&&p.employeeId)return {employee:state.data.employees[0],files:[]};if(action==='NOMINA_PREVISUALIZAR')return {document:{...payrollCalculate(p,state.data.employees[0],state.data.commissions.filter(c=>(p.orders||[]).includes(c.order)),state.data.rates),employee:state.data.employees[0]},fingerprint:'DEMO'};throw Error('Esta muestra no registra trabajadores ni pagos.');}return (await apiRequest(action,p,{timeoutMs:120000})).data;}
async function mutate(action,p){if(state.busy)return;state.busy=true;const key=action+JSON.stringify(p);if(!state.requests.has(key))state.requests.set(key,createRequestId('NOM'));const buttons=[...$('np-dialog').querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{if(APP_CONFIG.preview.enabled)throw Error('La muestra no guarda información.');return (await apiRequest(action,p,{requestId:state.requests.get(key),timeoutMs:120000})).data;}finally{state.busy=false;buttons.forEach(b=>b.disabled=false);}}
let receiptUrl='';
function releaseReceipt(){
  if(receiptUrl) URL.revokeObjectURL(receiptUrl);
  receiptUrl='';
}
function dialog(title,html){
  releaseReceipt();
  $('np-title').textContent=title;
  $('np-body').innerHTML=html;
  const panel=$('np-dialog');
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
}
function error(err){const node=$('np-error');if(node)node.textContent=err.message||String(err);}
function shell(){root.hidden=false;root.innerHTML=`<header class="ag-header np-app-header"><a class="ag-round" href="${withPreview('/index.html')}" aria-label="Volver al inicio"><img src="/assets/icons/arrow-left.svg" alt=""></a><div class="ag-brand"><img class="ag-seal" src="/assets/brand/maderarte-logo-2026.webp" alt=""><img class="ag-wordmark" src="/assets/brand/maderarte-wordmark-algerian.png" alt="Maderarte"><span>Nómina</span></div><button class="ag-round" id="np-refresh" aria-label="Actualizar nómina"><img src="/assets/icons/arrow-clockwise.svg" alt=""></button></header><main class="np-wrap"><div class="np-top"><div><span class="np-eyebrow">Personas y pagos</span><h1>Nómina</h1><p>Revisa tu quincena y registra cada pago.</p></div><div class="np-actions">${can('config.read')?`<a class="np-button" href="${withPreview('/configuracion.html')}#nomina">Configurar nómina</a>`:''}${can('nomina.prepare')?'<button class="np-button primary" id="np-new" disabled>Nuevo comprobante</button>':''}</div></div><nav class="np-tabs" aria-label="Secciones de nómina"><button data-tab="quincena" aria-pressed="true">Quincena</button><button data-tab="comprobantes" aria-pressed="false">Comprobantes</button><button data-tab="comisiones" aria-pressed="false">Comisiones</button></nav><div id="np-content">${payrollLoadingPanel('Preparando tu nómina','Organizando trabajadores y pagos.')}</div><footer class="np-footer">Maddy · by Maderarte · ${e(APP_CONFIG.version)}</footer></main><dialog class="np-dialog" id="np-dialog" aria-labelledby="np-title"><header class="np-dialog-head"><h2 id="np-title"></h2><button class="np-close" id="np-close" aria-label="Cerrar">×</button></header><div class="np-dialog-body" id="np-body"></div></dialog>`;if(state.settings){root.querySelector('header.np-app-header').remove();root.querySelector('.np-top').innerHTML='<div><h1>Nómina</h1><p>Trabajadores y condiciones salariales.</p></div><a class="np-button" href="'+withPreview('/nomina.html')+'">Ir a comprobantes →</a>';root.querySelector('.np-tabs').innerHTML='<button data-tab="trabajadores" aria-pressed="true">Trabajadores</button><button data-tab="parametros" aria-pressed="false">Salarios por año</button>';root.querySelector('.np-wrap').classList.add('np-settings-wrap');root.querySelector('.np-footer').remove();};$('np-close').onclick=()=>{if(!state.busy)$('np-dialog').close();};$('np-dialog').onkeydown=ev=>{if(ev.key==='Escape'&&state.busy)ev.preventDefault();};$('np-dialog').oncancel=ev=>{if(state.busy)ev.preventDefault();};$('np-dialog').addEventListener('close',()=>{if($('np-dialog').open)return;releaseReceipt();if(state.needsRender){state.needsRender=false;render();}});$('np-dialog').onclick=ev=>{if(ev.target===$('np-dialog')&&!state.busy){const r=ev.target.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)ev.target.close();}};root.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.tab;root.querySelectorAll('[data-tab]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));render();});if($('np-refresh'))$('np-refresh').onclick=load;if($('np-new'))$('np-new').onclick=()=>composer(state.tab==='quincena'&&state.runMonth?payrollPeriod(state.runMonth,state.runHalf):{});}
async function load(options={}){const background=options.background===true,refresh=$('np-refresh');if(refresh&&!background){refresh.disabled=true;refresh.classList.add('is-loading');}if(!background&&!state.data)$('np-content').innerHTML=payrollLoadingPanel('Preparando tu nómina','Organizando trabajadores y pagos.');try{state.data=await request('NOMINA_LISTAR');if($('np-new'))$('np-new').disabled=false;if(background&&$('np-dialog')?.open)state.needsRender=true;else render();}catch(err){if(!background){$('np-content').innerHTML=`<div class="np-empty" role="alert"><strong>No se pudo cargar Nómina</strong><p>${e(err.message)}</p><button class="np-button" id="np-retry">Reintentar</button></div>`;$('np-retry').onclick=load;}}finally{if(refresh&&!background){refresh.disabled=false;refresh.classList.remove('is-loading');}}}
function summary(){const d=state.data;return `<div class="np-summary"><div><small>Trabajadores activos</small><strong>${d.employees.filter(x=>x.status==='ACTIVO').length}</strong></div><div><small>Comisiones pendientes</small><strong>${money(d.commissions.filter(x=>x.status==='PENDIENTE').reduce((s,c)=>s+c.amount,0))}</strong></div><div><small>Por pagar</small><strong>${money(d.receipts.filter(x=>x.status==='EMITIDO').reduce((s,r)=>s+r.net,0))}</strong></div></div>`;}
function render(){if(!state.data)return;if(state.tab==='quincena'){renderRun();return;}if(state.tab==='comprobantes'){renderHistory();return;}if(state.tab==='parametros'){renderParameters();return;}const isCom=state.tab==='comisiones',isEmp=state.tab==='trabajadores';$('np-content').innerHTML=(state.settings?'':summary())+`<div class="np-toolbar"><input id="np-query" type="search" aria-label="Buscar" placeholder="${isCom?'Buscar OP o vendedor':'Buscar trabajador'}">${isCom?'<select id="np-filter" aria-label="Estado de comisión"><option value="PENDIENTE">Pendientes · todos los meses</option value="">Todos los estados</option value="REVISAR">Revisar venta</option><option value="EN_COMPROBANTE">En comprobante</option><option value="PAGADA">Pagadas</option></select>':''}${isEmp&&can('nomina.workers')?'<button class="np-button" id="np-add-employee">Añadir trabajador</button>':''}</div>${isCom?'<p class="np-hint">Ordenadas desde la venta más antigua. El mes de venta no limita cuándo puedes pagar la comisión.</p>':''}<div id="np-list" class="np-list"></div>`;if($('np-add-employee'))$('np-add-employee').onclick=()=>employeeForm();$('np-query').oninput=rows;if($('np-filter'))$('np-filter').onchange=rows;rows();}
function rows(){const q=$('np-query').value.toLowerCase(),d=state.data;let items=[];if(state.tab==='trabajadores'){items=d.employees.filter(x=>(x.name+' '+x.document).toLowerCase().includes(q));$('np-list').innerHTML=items.map(x=>`<button class="np-row" data-employee="${e(x.id)}"><span class="np-avatar">${e(initials(x.name))}</span><span class="np-row-copy"><strong>${e(x.name)}</strong><small>${e(x.role)} · ${x.branch==='MP'?'Principal':'Terraplaza'}</small><small>Ingreso ${e(x.start)}${x.birthday?' · Cumpleaños '+e(x.birthday.slice(5)):''}</small></span><span class="np-badge">${x.status==='ACTIVO'?'Activo':'Archivado'}</span><span aria-hidden="true">›</span></button>`).join('');document.querySelectorAll('[data-employee]').forEach(b=>b.onclick=()=>employeeDetail(b.dataset.employee));}
else if(state.tab==='comisiones'){items=d.commissions.filter(x=>(x.order+' '+x.seller).toLowerCase().includes(q)&&(!$('np-filter').value||x.status===$('np-filter').value));$('np-list').innerHTML=items.map(x=>`<div class="np-row"><span class="np-row-copy"><strong>${e(x.order)}</strong><small>${e(x.seller)} · Venta ${date(x.date)}</small><small>Venta ${money(x.total)} · Abonado ${money(x.paid)}</small><small>${e(x.delivery)}${x.receipt?' · '+e(x.receipt):''}</small>${!x.employeeId?'<small>Vincula al asesor desde su ficha laboral.</small>':''}</span><span class="np-amount"><strong>${money(x.amount)}</strong><span class="np-badge">${statusLabels[x.status]}</span>${x.status==='PENDIENTE'&&x.employeeId&&can('nomina.prepare')?`<button class="np-button" data-commission="${e(x.order)}">Preparar</button>`:''}</span></div>`).join('');document.querySelectorAll('[data-commission]').forEach(b=>b.onclick=()=>{const c=d.commissions.find(c=>c.order===b.dataset.commission);composer({type:'COMISION',employeeId:c.employeeId,orders:[c.order]});});}
if(!items.length)$('np-list').innerHTML=`<div class="np-empty"><strong>${q?'Sin coincidencias':state.tab==='trabajadores'?'Tu equipo comienza aquí':'Sin comisiones en esta vista'}</strong><p>${state.tab==='trabajadores'?'Crea la ficha laboral con sus fechas y documentos. No concede acceso a la aplicación.':'Las ventas conservarán aquí sus comisiones hasta que se incluyan en un comprobante.'}</p></div>`;}
function renderHistory(){
  const filters=state.history;
  $('np-content').innerHTML=`
    <section aria-label="Historial de comprobantes">
      <form id="np-history" class="np-toolbar np-history">
        <label>Trabajador o comprobante
          <input type="search" name="query" placeholder="Nombre o número" autocomplete="off">
        </label>
        <button type="button" class="np-button" id="np-history-toggle" aria-expanded="false" aria-controls="np-history-options">Más filtros</button>
        <div id="np-history-options">
        <label>Mes del período<input type="month" name="month"></label>
        <label>Tipo<select name="type"><option value="">Todos los tipos</option>
          ${Object.entries(payrollTypes).map(([key,label])=>`<option value="${key}">${e(label)}</option>`).join('')}
        </select></label>
        <label>Estado<select name="status">
          <option value="">Todos los estados</option>
          <option value="EMITIDO">Por pagar</option><option value="PAGADO">Pagados</option><option value="ANULADO">Anulados</option>
        </select></label>
        </div>
      </form>
      <div class="np-history-info">
        <span id="np-history-count" role="status"></span>
        <button class="np-button" id="np-history-reset" type="button">Limpiar filtros</button>
      </div>
      <div id="np-list" class="np-list np-receipts"></div>
    </section>`;
  const form=$('np-history');
  const toggle=$('np-history-toggle');
  toggle.onclick=()=>{
    const open=toggle.getAttribute('aria-expanded')!=='true';
    toggle.setAttribute('aria-expanded',String(open));
    toggle.textContent=open?'Ocultar filtros':'Más filtros';
  };
  if(filters.month||filters.type||filters.status)toggle.click();
  for(const key of Object.keys(filters)) form.elements[key].value=filters[key];
  form.onsubmit=event=>event.preventDefault();
  form.oninput=()=>{
    for(const key of Object.keys(filters)) filters[key]=form.elements[key].value;
    drawHistory();
  };
  $('np-history-reset').onclick=()=>{
    form.reset();
    form.oninput();
    form.elements.query.focus();
  };
  drawHistory();
}

const searchText=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'');
function drawHistory(){
  const {query,month,type,status}=state.history;
  const needle=searchText(query);
  const items=state.data.receipts.filter(r=>
    (!status||r.status===status)&&(!type||r.type===type)&&
    (!month||(r.from.slice(0,7)<=month&&r.to.slice(0,7)>=month))&&
    (!needle||searchText(r.employee).includes(needle)||searchText(r.number).includes(needle)));
  const pending=items.filter(r=>r.status==='EMITIDO');
  const count=items.length===1?'1 comprobante':`${items.length} comprobantes`;
  $('np-history-count').textContent=count+(pending.length?` · Por pagar ${money(pending.reduce((sum,r)=>sum+r.net,0))}`:'');
  $('np-history-reset').hidden=!(query||month||type||status);
  const empty=state.data.receipts.length
    ? '<strong>Sin coincidencias</strong><p>Prueba con otro nombre o limpia los filtros.</p>'
    : '<strong>Aún no hay comprobantes</strong><p>Los comprobantes aparecerán aquí cuando se emitan. Los borradores se guardan en Quincena.</p>';
  const list=$('np-list');
  list.innerHTML=items.map(r=>`
    <button class="np-row" type="button" data-receipt="${e(r.id)}">
      <span class="np-avatar"><img width="23" src="/assets/icons/file-text.svg" alt=""></span>
      <span class="np-row-copy">
        <strong>${e(r.employee)}</strong>
        <small>${e(payrollTypes[r.type])} · ${e(r.number)}</small>
        <span class="np-list-period">${e(payrollPeriodLabel(r.type,r.from,r.to)||'Período liquidado')}</span>
        <span class="np-date-range">${date(r.from)} – ${date(r.to)}</span>
      </span>
      <span class="np-amount">
        <strong>${money(r.net)}</strong>
        <span class="np-badge" data-status="${e(r.status)}">${r.status==='EMITIDO'?'Por pagar':e(statusLabels[r.status])}</span>
      </span>
      <span class="np-open-receipt">Ver comprobante <span aria-hidden="true">›</span></span>
    </button>`).join('')||`<div class="np-empty">${empty}</div>`;
  list.querySelectorAll('[data-receipt]').forEach(button=>button.onclick=()=>receipt(button.dataset.receipt));
}
const field=(name,label,value='',type='text',extra='')=>`<label>${label}<input name="${name}" type="${type}" value="${e(String(value))}" ${extra}></label>`;
const setFieldLabel=(input,label)=>{const node=[...input.closest('label').childNodes].find(n=>n.nodeType===3&&n.nodeValue.trim());if(node)node.nodeValue=label;};
function employeeForm(x={}){dialog(x.id?'Editar ficha':'Nuevo trabajador',`<form id="np-form" class="np-form"><div class="np-grid">${field('name','Nombre completo',x.name||'','text','required maxlength="160"')}${field('document','Identificación',x.document||'','text','required maxlength="40"')}${field('role','Cargo',x.role||'','text','required maxlength="80"')}<label>Sede<select name="branch"><option value="MP">Principal</option><option value="TP" ${x.branch==='TP'?'selected':''}>Terraplaza</option></select></label>${field('start','Fecha de ingreso',x.start||'','date','required')}${field('end','Vencimiento del contrato',x.end||'','date')}${field('birthday','Fecha de nacimiento',x.birthday||'','date')}<label>Contrato<select name="contract"><option>Término fijo</option><option ${x.contract==='Indefinido'?'selected':''}>Indefinido</option><option ${x.contract==='Obra o labor'?'selected':''}>Obra o labor</option></select></label>${field('contact','Teléfono / contacto',x.contact||'')}${field('address','Dirección',x.address||'')}</div><h3 class="np-section-title">Condiciones de pago</h3><p class="np-hint">Salario mínimo vigente por defecto. Un valor fijo solo cambia el salario de esta ficha.</p>${field('salary','Salario mensual fijo · 0 = mínimo vigente',x.salary||0,'number','min="0" step="1"')}<label class="np-check"><input name="transport" type="checkbox" ${x.transport!==false?'checked':''}>Corresponde auxilio de transporte</label><label>Asesor de ventas vinculado<select name="sellerUid"><option value="">No aplica / vincular después</option>${state.data.sellers.map(s=>`<option value="${e(s.id)}" ${s.id===x.sellerUid?'selected':''}>${e(s.name)}</option>`).join('')}</select></label><label>Estado de la ficha<select name="status"><option value="ACTIVO">Activo</option><option value="ARCHIVADO" ${x.status==='ARCHIVADO'?'selected':''}>Archivado</option></select></label><p class="np-hint">Vincular un asesor permite reconocer sus OP para comisiones. No crea una cuenta ni cambia permisos.</p><p class="np-error" id="np-error" role="alert"></p><button class="np-button primary" type="submit">Guardar ficha</button></form>`);$('np-form').onsubmit=async ev=>{ev.preventDefault();const f=ev.target,p={...Object.fromEntries(new FormData(f)),transport:f.elements.transport.checked,...(x.id?{id:x.id,revision:x.revision}:{})};try{const r=await mutate('NOMINA_TRABAJADOR_GUARDAR',p);if(r){await load();await employeeDetail(r.id);}}catch(err){error(err);}};}
async function employeeDetail(id){dialog('Ficha laboral','<p role="status">Cargando ficha…</p><p id="np-error" class="np-error"></p>');try{const {employee:x,files}=await request('NOMINA_OBTENER',{employeeId:id});dialog(x.name,`<p class="np-hint">${e(x.role)} · ${x.branch==='MP'?'Principal':'Terraplaza'} · ${e(x.document)}</p><div class="np-contract"><div><small>Ingreso</small><strong>${e(x.start)}</strong></div><div><small>Vencimiento</small><strong>${e(x.end||'Sin fecha fija')}</strong></div><div><small>Cumpleaños</small><strong>${e(x.birthday||'Sin registrar')}</strong></div><div><small>Contrato</small><strong>${e(x.contract)}</strong></div></div><div class="np-contract"><div><small>Salario mensual</small><strong>${money(x.salary||state.data.rates[Number(today().slice(0,4))]?.salary||0)}</strong></div><div><small>Salario por día · base 30</small><strong>${dailyMoney((x.salary||state.data.rates[Number(today().slice(0,4))]?.salary||0)/30)}</strong></div></div><div class="np-actions">${can('nomina.workers')?'<button class="np-button" id="np-edit">Editar ficha</button>':''}</div><h3 class="np-section-title">Documentos laborales</h3><p class="np-hint">Hoja de vida y soportes privados en PDF · hasta 650 KB por archivo.</p><div class="np-list">${files.map(f=>`<button class="np-row" data-file="${e(f.id)}">${e(f.name)} <span>↗</span></button>`).join('')||'<p class="np-empty">Sin documentos adjuntos.</p>'}</div>${can('nomina.workers')?'<label class="np-button">Adjuntar PDF<input type="file" id="np-upload" accept="application/pdf" hidden></label>':''}<p id="np-error" class="np-error" role="alert"></p>`);if($('np-edit'))$('np-edit').onclick=()=>employeeForm(x);if($('np-worker-pay'))$('np-worker-pay').onclick=()=>composer({employeeId:id});document.querySelectorAll('[data-file]').forEach(b=>b.onclick=async()=>{try{showPdf(await request('NOMINA_ARCHIVO_LEER',{id:b.dataset.file}));}catch(err){error(err);}});if($('np-upload'))$('np-upload').onchange=async ev=>{const f=ev.target.files[0];if(!f)return;try{if(f.size>650000)throw Error('El PDF debe pesar como máximo 650 KB.');const bytes=new Uint8Array(await f.arrayBuffer());let base64='';for(let i=0;i<bytes.length;i+=24576)base64+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));await mutate('NOMINA_ARCHIVO_GUARDAR',{employeeId:id,name:f.name,base64});await employeeDetail(id);}catch(err){error(err);}};}catch(err){error(err);}}
function composer(seed={}){if(!can('nomina.prepare'))return;
 if(seed.employeeId&&!state.data.employees.some(x=>x.status==='ACTIVO'&&x.id===seed.employeeId)){
   dialog('Ficha no disponible','<p>La ficha laboral no está activa. Revisa el trabajador en Configuración antes de preparar el comprobante.</p>');
   return;
 }
 if(!state.data.employees.some(e=>e.status==='ACTIVO')){dialog('Sin trabajadores activos',`<p>Agrega la ficha laboral desde Configuración → Nómina.</p><a class="np-button primary" href="${withPreview('/configuracion.html')}#nomina">Ir a configuración de nómina</a>`);return;}const t=today(),month=t.slice(0,7),second=Number(t.slice(8))>15,last=new Date(Number(t.slice(0,4)),Number(t.slice(5,7)),0).getDate();const initial={type:'SALARIO',employeeId:state.data.employees.find(e=>e.status==='ACTIVO').id,from:month+(second?'-16':'-01'),to:month+'-'+(second?last:'15'),...seed};
 dialog(initial._run?'Revisar a '+state.data.employees.find(x=>x.id===initial.employeeId).name:'Preparar comprobante',`<form id="np-form" class="np-form"><div class="np-grid"><label>Tipo de comprobante<select name="type">${Object.entries(payrollTypes).map(([k,v])=>`<option value="${k}" ${k===initial.type?'selected':''}>${k==='SALARIO'?'Quincena / nómina':v}</option>`).join('')}</select></label><label>Trabajador<select name="employeeId">${state.data.employees.filter(x=>x.status==='ACTIVO').map(x=>`<option value="${e(x.id)}" ${x.id===initial.employeeId?'selected':''}>${e(x.name)}</option>`).join('')}</select></label></div><div id="np-period-picker" class="np-grid"><label>Mes<input type="month" name="month" value="${initial.from.slice(0,7)}"></label><label>Quincena<select name="half"><option value="1">Primera quincena</option><option value="2" ${initial.from.slice(8)==='16'?'selected':''}>Segunda quincena</option><option value="custom">Período personalizado</option></select></label></div><p id="np-period-caption" class="np-period-caption"></p><div class="np-grid">${field('from','Período desde',initial.from,'date','required')}${field('to','Período hasta',initial.to,'date','required')}</div><div id="np-concepts"></div><div class="np-grid">${field('advance','Anticipos ya entregados',initial.advance||0,'number','min="0"')}${field('deduction','Otros descuentos autorizados',initial.deduction||0,'number','min="0"')}</div><label>Notas y detalle de conceptos<textarea name="notes" rows="3" maxlength="500">${e(initial.notes||'')}</textarea></label><p class="np-error" id="np-error" role="alert"></p><button class="np-button primary" type="submit">Revisar desglose</button></form>`);
 const f=$('np-form');if(initial._run){f.elements.type.closest('.np-grid').hidden=true;f.elements.from.closest('.np-grid').hidden=true;f.elements.type.disabled=true;f.elements.employeeId.disabled=true;$('np-period-picker').hidden=true;f.elements.from.readOnly=f.elements.to.readOnly=true;f.insertAdjacentHTML('beforeend','<button class="np-button" type="button" id="np-save-draft">Guardar y continuar después</button>');}const fields=()=>{const x=state.data.employees.find(x=>x.id===f.elements.employeeId.value),type=f.elements.type.value,year=f.elements.to.value.slice(0,4),rates=state.data.rates[year]||{salary:0,transport:0},base=(x.salary||rates.salary)+(x.transport?rates.transport:0),benefits=['PRIMA','LIQUIDACION'].includes(type);$('np-concepts').innerHTML=type==='SALARIO'?`<div class="np-grid">${field('workedDays','Días remunerados',initial.workedDays??Math.max(0,payrollDays(f.elements.from.value,f.elements.to.value)-Number(initial.absent||0)),'number','min="0" max="30" step="1" required')}${field('absent','Días no remunerados',initial.absent||0,'number','min="0" max="30" step="1" required')}${field('extra','Otros devengados salariales',initial.extra||0,'number','min="0"')}</div><p id="np-days-summary" class="np-note"></p><label id="np-absence-label">Motivo de los días no remunerados<input name="absenceReason" maxlength="300" value="${e(initial.absenceReason||'')}"></label><p class="np-hint">Los descansos remunerados no son ausencias. Registra únicamente días que corresponde no remunerar.</p>`:'';
 if(type==='SALARIO')$('np-concepts').innerHTML+=`<details class="np-novelties" ${initial.noveltyType&&initial.noveltyType!=='NINGUNA'?'open':''}><summary>Permisos, vacaciones o incapacidad</summary><p class="np-hint">Estas novedades no se registran como ausencias sin pago.</p><label>¿Qué ocurrió?<select name="noveltyType">${[['NINGUNA','Sin novedad adicional'],['PERMISO','Permiso remunerado'],['VACACIONES','Vacaciones'],['INCAPACIDAD','Incapacidad'],['MIXTA','Varias novedades remuneradas']].map(([v,label])=>`<option value="${v}" ${initial.noveltyType===v?'selected':''}>${label}</option>`).join('')}</select></label><div id="np-novelty-fields" class="np-form" hidden>${field('noveltyDays','Días de la novedad',initial.noveltyDays||0,'number','min="1" max="30" step="1"')}<label>Fechas y detalle<input name="noveltyDetail" maxlength="300" value="${e(initial.noveltyDetail||'')}" placeholder="Ejemplo: permiso remunerado del 3 al 4 de septiembre"></label>${field('transportDays','Días con derecho a auxilio de transporte',initial.transportDays??payrollDays(f.elements.from.value,f.elements.to.value),'number','min="0" max="30" step="1"')}<div id="np-novelty-reviewed" class="np-form"><p class="np-note">Usa los valores revisados con el contador. El sistema reemplaza el salario de estos días por el valor indicado, sin pagarlo dos veces.</p>${field('noveltyAmount','Valor total de la novedad a reconocer',initial.noveltyAmount||0,'number','min="0"')}${field('noveltyBase','Base de salud y pensión de esta novedad',initial.noveltyBase||0,'number','min="0"')}<label class="np-check"><input type="checkbox" name="noveltyReviewed" ${initial.noveltyReviewed?'checked':''}>Verifiqué el valor, la base de aportes y los días de auxilio.</label></div></div></details>`;
 if(!benefits){const rows=state.data.commissions.filter(c=>c.employeeId===x.id&&c.status==='PENDIENTE');$('np-concepts').innerHTML+=`<h3 class="np-section-title">Comisiones pendientes</h3><p class="np-hint">Marca las ventas que autorizas pagar. Incluye pendientes de otros meses.</p><div class="np-list">${rows.map(c=>`<label class="np-row"><input type="checkbox" name="orders" value="${e(c.order)}" ${(initial.orders||[]).includes(c.order)?'checked':''}><span class="np-row-copy"><strong>${e(c.order)} · ${money(c.amount)}</strong><small>Venta ${date(c.date)} · Abonado ${money(c.paid)} de ${money(c.total)}</small></span></label>`).join('')||'<p class="np-empty">Sin comisiones pendientes para este trabajador.</p>'}</div>`;}
 else{
   $('np-concepts').innerHTML=payrollBenefitEditorHtml({type,employee:x,from:f.elements.from.value,to:f.elements.to.value,initial,rates:state.data.rates,receipts:state.data.receipts});
   bindPayrollBenefitEditor(f,{type,employee:x,from:f.elements.from.value,to:f.elements.to.value,initial,rates:state.data.rates,receipts:state.data.receipts});
 }
 };
 const attendance=()=>{if(f.elements.type.value!=='SALARIO')return;const days=payrollDays(f.elements.from.value,f.elements.to.value),worked=f.elements.workedDays,absent=f.elements.absent;worked.max=absent.max=days;
 const update=(source)=>{if(source==='worked')absent.value=days-Number(worked.value);if(source==='absent')worked.value=days-Number(absent.value);$('np-days-summary').textContent=days+' días del período · '+worked.value+' remunerados · '+absent.value+' no remunerados';$('np-absence-label').hidden=Number(absent.value)===0;f.elements.absenceReason.required=Number(absent.value)>0;};worked.oninput=()=>update('worked');absent.oninput=()=>update('absent');update();};
 let benefitPeriodType=seed.from&&seed.to?seed.type:'';
 const periodUI=(change=false)=>{f.querySelector('[type="submit"]').disabled=false;$('np-error').textContent='';const type=f.elements.type.value,salary=type==='SALARIO',benefit=['PRIMA','LIQUIDACION'].includes(type),x=state.data.employees.find(x=>x.id===f.elements.employeeId.value),dateGrid=f.elements.from.closest('.np-grid');$('np-period-picker').hidden=!salary||!!initial._run;const custom=f.elements.half.value==='custom';
 if(benefit&&benefitPeriodType!==type){f.elements.from.value=x.start;f.elements.to.value=type==='LIQUIDACION'?(x.end&&x.end<today()?x.end:today()):today();benefitPeriodType=type;}else if(!benefit)benefitPeriodType='';
 dateGrid.classList.toggle('np-benefit-date-grid',benefit);setFieldLabel(f.elements.from,benefit?'Liquidar desde':'Período desde');setFieldLabel(f.elements.to,benefit?'Liquidar hasta':'Período hasta');$('np-period-caption').hidden=false;f.elements.from.readOnly=!!initial._run||salary&&!custom;f.elements.to.readOnly=!!initial._run||salary&&!custom;
 if(change&&salary&&!custom){const dates=payrollPeriod(f.elements.month.value,f.elements.half.value);f.elements.from.value=dates.from;f.elements.to.value=dates.to;initial.absent=0;delete initial.workedDays;}$('np-period-caption').textContent=benefit?'Maddy propone el período laboral. Cámbialo si vas a liquidar un tramo distinto; cada prima y cada vigencia se separan automáticamente.':payrollPeriodLabel(type,f.elements.from.value,f.elements.to.value);fields();attendance();bindNovelty();simplifyRunForm();};
 const simplifyRunForm=()=>{if(!initial._run)return;
 const extra=f.elements.extra,advance=f.elements.advance,notes=f.elements.notes;
 if(!f.querySelector('.np-extra-details')){const details=document.createElement('details');details.className='np-novelties np-extra-details';details.innerHTML='<summary>Anticipos y otros ajustes</summary><div class="np-form"></div>';advance.closest('.np-grid').before(details);details.lastElementChild.append(advance.closest('.np-grid'),notes.closest('label'));details.open=!!(Number(initial.advance)||Number(initial.deduction)||Number(initial.extra)||initial.notes);}
 if(extra)f.querySelector('.np-extra-details .np-form').prepend(extra.closest('label'));
 const title=$('np-concepts').querySelector('.np-section-title');if(title){const hint=title.nextElementSibling,list=hint.nextElementSibling,count=list.querySelectorAll('[name=orders]').length;const details=document.createElement('details');details.className='np-novelties';details.innerHTML='<summary>Comisiones pendientes'+(count?' · '+count:'')+'</summary>';title.before(details);details.append(hint,list);title.remove();details.open=!!initial.orders?.length;}
 };
 const bindNovelty=()=>{if(!f.elements.noveltyType)return;const update=()=>{const kind=f.elements.noveltyType.value,on=kind!=='NINGUNA',special=on&&kind!=='PERMISO';$('np-novelty-fields').hidden=!on;$('np-novelty-reviewed').hidden=!special;for(const name of ['noveltyDays','noveltyDetail','transportDays']){f.elements[name].required=on;f.elements[name].disabled=!on;}for(const name of ['noveltyAmount','noveltyBase','noveltyReviewed'])f.elements[name].disabled=!special;f.elements.noveltyReviewed.required=special;};f.elements.noveltyType.onchange=update;update();};
 const firstPeriod=payrollPeriod(initial.from.slice(0,7),initial.from.slice(8)==='16'?'2':'1');if(firstPeriod.from!==initial.from||firstPeriod.to!==initial.to)f.elements.half.value='custom';
 const updatePeriod=(change=false)=>{
   try{periodUI(change);}
   catch(err){
     $('np-concepts').replaceChildren();
     f.querySelector('[type="submit"]').disabled=true;
     error(err);
   }
 };
 updatePeriod();
 f.elements.type.onchange=()=>updatePeriod(f.elements.type.value==='SALARIO');
 f.elements.employeeId.onchange=()=>{
   benefitPeriodType='';
   updatePeriod();
 };
 f.elements.month.onchange=f.elements.half.onchange=()=>updatePeriod(true);
 f.elements.from.onchange=f.elements.to.onchange=()=>{
   initial.absent=0;
   delete initial.workedDays;
   updatePeriod();
 };

 const payload=()=>{const p={...Object.fromEntries(new FormData(f)),type:f.elements.type.value,employeeId:f.elements.employeeId.value,orders:[...f.querySelectorAll('[name=orders]:checked')].map(n=>n.value),reviewed:!!f.elements.reviewed?.checked,noveltyReviewed:!!f.elements.noveltyReviewed?.checked,_run:initial._run};return readPayrollBenefitEditor(f,p);};if($('np-save-draft'))$('np-save-draft').onclick=async()=>{if(!f.reportValidity())return;showPayrollProgress(root,{title:'Guardando tu avance',detail:'Maddy está protegiendo esta revisión.'});try{await saveRunDraft(payload(),false);await showPayrollSuccess(root,{title:'Avance guardado',detail:'Puedes continuar después desde esta misma quincena.',holdMs:380});$('np-dialog').close();void load({background:true});}catch(err){hidePayrollFeedback(root);error(err);}};f.onsubmit=async ev=>{ev.preventDefault();const p=payload();const button=f.querySelector('[type=submit]');button.disabled=true;showPayrollProgress(root,{title:'Calculando tu pago',detail:'Revisando salario, días, novedades y comisiones.'});try{const preview=await request('NOMINA_PREVISUALIZAR',p);hidePayrollFeedback(root);review(p,preview);}catch(err){hidePayrollFeedback(root);error(err);}finally{button.disabled=false;}};
}
function breakdown(d){
  const period=payrollPeriodLabel(d.type,d.from,d.to);
  const netLabel={PAGADO:'Neto pagado',ANULADO:'Neto anulado'}[d.status]||'Neto a pagar';
  return `<div class="np-period">
    <strong>${e(d.employee.name)}</strong>
    <span class="np-kind">${e(payrollTypes[d.type])}</span>
    <span class="np-list-period">${e(period||'Período liquidado')}</span>
    <span class="np-date-range">${date(d.from)} – ${date(d.to)}</span>
    ${d.attendance?`<span>${d.attendance.workedDays} días remunerados · ${d.attendance.absentDays} sin pago</span>`:''}
  </div>
  <table class="np-lines" aria-label="Desglose del comprobante"><tbody>
    ${d.lines.map(l=>`<tr><td>${e(l.label)}</td><td>${l.deduction?'− ':''}${money(l.amount)}</td></tr>`).join('')}
  </tbody></table>
  <div class="np-total"><span>${netLabel}</span><strong>${money(d.net)}</strong></div>
  ${d.notes?`<p class="np-hint">${e(d.notes)}</p>`:''}`;
}
function review(p,preview){dialog('Revisar comprobante',breakdown(preview.document)+`<p class="np-hint">Al emitir se reservarán las comisiones seleccionadas. El pago se registra por separado.</p><p id="np-error" class="np-error" role="alert"></p><div class="np-actions"><button class="np-button" id="np-back">Editar</button>${p._run?'<button class="np-button" id="np-save-review">Guardar revisión</button>':''}${can('nomina.issue')?'<button class="np-button primary" id="np-issue">Dejar listo para pago</button>':'<p>Necesitas permiso para emitir.</p>'}</div>`);$('np-back').onclick=()=>composer(p);if($('np-save-review'))$('np-save-review').onclick=async()=>{showPayrollProgress(root,{title:'Guardando revisión',detail:'Conservando el cálculo que acabas de revisar.'});try{await saveRunDraft(p,true,preview.fingerprint);await showPayrollSuccess(root,{title:'Revisión guardada',detail:'Quedó lista para continuar cuando quieras.',holdMs:380});$('np-dialog').close();void load({background:true});}catch(err){hidePayrollFeedback(root);error(err);}};if($('np-issue'))$('np-issue').onclick=async()=>{showPayrollProgress(root,{title:'Creando comprobante',detail:'Validando el cálculo y guardando el registro.'});try{const d=await mutate('NOMINA_EMITIR',{input:p,fingerprint:preview.fingerprint,confirmed:true,draftId:p._run?.id,draftRevision:p._run?.revision});if(d){await showPayrollSuccess(root,{title:'Comprobante listo',detail:'El pago quedó listo para registrarlo cuando entregues el dinero.'});showReceipt(d);void load({background:true});}}catch(err){hidePayrollFeedback(root);error(err);}};}
async function receipt(id){
  dialog('Comprobante',payrollLoadingPanel('Abriendo comprobante','Recuperando el registro guardado.',true));
  const loader=$('np-body').firstElementChild;
  const current=()=>loader.isConnected&&$('np-dialog').open;
  try{
    const document=await request('NOMINA_OBTENER',{id});
    if(!current())return;
    if(document?.id!==id)throw Error('No se pudo confirmar el número de comprobante.');
    showReceipt(document);
  }catch(err){
    if(!current())return;
    dialog('Comprobante',`<p role="alert" class="np-error">${e(err.message)}</p><button class="np-button" id="np-retry-receipt">Volver a intentar</button>`);
    $('np-retry-receipt').onclick=()=>receipt(id);
  }
}
function showReceipt(d){
  const pending=d.status==='EMITIDO';
  dialog(d.number,`
    <div class="np-receipt-state">
      <span class="np-badge" data-status="${e(d.status)}">${pending?'Por pagar':e(statusLabels[d.status])}</span>
      ${d.payment?`<span>${date(d.payment.date)} · ${e(d.payment.method)}${d.payment.reference?' · '+e(d.payment.reference):''}</span>`:''}
    </div>
    ${breakdown(d)}
    ${d.reason?`<p class="np-note">${e(d.reason)}</p>`:''}
    <p id="np-error" class="np-error" role="alert"></p>
    <div class="np-actions">
      <div id="np-pdf-slot"><button class="np-button" id="np-pdf">Ver o descargar PDF</button></div>
      ${pending&&can('nomina.pay')?'<button class="np-button primary" id="np-pay">Registrar pago</button>':''}
    </div>
    ${pending&&can('nomina.issue')?'<button class="np-button np-void-action" id="np-void">Anular comprobante</button>':''}`);
  $('np-pdf').onclick=()=>prepareReceiptPdf(d);
  if($('np-pay'))$('np-pay').onclick=()=>changeForm(d,'PAGAR');
  if($('np-void'))$('np-void').onclick=()=>changeForm(d,'ANULAR');
}

// Keep one private file only while the current receipt is open. Let the user
// open the PDF directly to avoid popup blockers after an asynchronous request.
async function prepareReceiptPdf(d){
  const button=$('np-pdf');
  if(button.disabled)return;
  button.disabled=true;
  $('np-error').textContent='';
  showPayrollProgress(root,{title:'Preparando comprobante',detail:'Guardando el PDF en el expediente laboral.'});
  try{
    const pdf=await request('NOMINA_PDF',{id:d.id});
    if(!button.isConnected||!$('np-dialog').open)return;
    const name=d.number+'-v'+d.revision+'.pdf';
    if(!pdf?.saved||pdf.name!==name||!pdf.base64)throw Error('No se pudo confirmar esta versión. Vuelve a abrir el comprobante.');
    const bytes=Uint8Array.from(atob(pdf.base64),c=>c.charCodeAt(0));
    if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw Error('No se pudo leer el PDF.');
    receiptUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    $('np-pdf-slot').innerHTML=`
      <span role="status">PDF guardado en Drive</span>
      <a class="np-button" href="${receiptUrl}" target="_blank" rel="noopener noreferrer">Ver PDF</a>
      <a class="np-button" href="${receiptUrl}" download="${e(name)}">Descargar PDF</a>`;
  }catch(err){
    if(!button.isConnected)return;
    $('np-error').textContent=err.message+' El comprobante se conserva.';
    button.textContent='Reintentar PDF';
    button.disabled=false;
  }finally{
    hidePayrollFeedback(root);
    if(!button.isConnected)$('np-pdf-slot')?.querySelector('a')?.focus();
  }
}
function changeForm(d,operation){dialog(operation==='PAGAR'?'Registrar pago realizado':'Anular comprobante',`<form id="np-form" class="np-form"><div class="np-period np-payment-summary"><strong class="np-pay-person">${e(d.employee.name)}</strong><span class="np-kind">${e(payrollTypes[d.type])} · ${e(d.number)}</span><span class="np-list-period">${e(payrollPeriodLabel(d.type,d.from,d.to)||'Período liquidado')}</span><span class="np-date-range">${date(d.from)} – ${date(d.to)}</span><div class="np-total"><span>Neto</span><strong>${money(d.net)}</strong></div></div>${operation==='PAGAR'?`${field('date','Fecha del pago',today(),'date','required')}<label>Medio<select name="method"><option value="TRANSFERENCIA">Transferencia</option><option value="EFECTIVO">Efectivo</option></select></label>${field('reference','Referencia / soporte')}<label class="np-check"><input type="checkbox" name="confirmed" required>Confirmo que este dinero ya fue entregado al trabajador.</label>`:'<label>Motivo<textarea name="reason" maxlength="500" required></textarea></label><p class="np-hint">Las comisiones volverán a pendientes. El comprobante y su motivo se conservan.</p>'}<p id="np-error" class="np-error" role="alert"></p><div class="np-actions"><button type="button" class="np-button" id="np-back-receipt">Volver al comprobante</button><button class="np-button primary" type="submit">${operation==='PAGAR'?'Confirmar registro':'Confirmar anulación'}</button></div></form>`);$('np-back-receipt').onclick=()=>showReceipt(d);$('np-form').onsubmit=async ev=>{ev.preventDefault();const paying=operation==='PAGAR';showPayrollProgress(root,{title:paying?'Registrando el pago':'Anulando comprobante',detail:paying?'Guardando fecha, medio y soporte del pago.':'Guardando el motivo y liberando cualquier comisión asociada.'});try{const r=await mutate('NOMINA_ESTADO',{...Object.fromEntries(new FormData(ev.target)),id:d.id,revision:d.revision,operation,confirmed:!!ev.target.elements.confirmed?.checked});if(r){await showPayrollSuccess(root,{title:paying?'Pago registrado':'Comprobante anulado',detail:paying?'Maddy guardó la constancia del dinero entregado.':'El comprobante conserva su historial y quedó anulado.'});showReceipt(r);void load({background:true});}}catch(err){hidePayrollFeedback(root);error(err);}};}
function showPdf(d){const bytes=Uint8Array.from(atob(d.base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.download=d.name||'comprobante.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
export async function mountPayroll(target,session,{settings=false}={}){
  releaseReceipt();
  root=target;
  state.session=session;
  state.settings=settings;
  state.tab=settings?'trabajadores':'quincena';
  state.history={query:'',status:'',type:'',month:''};
  state.data=null;
  state.needsRender=false;
  shell();
  await load();
}

function renderParameters(){const year=Number(today().slice(0,4));$('np-content').innerHTML=`<p class="np-hint">Valores mensuales por año. Los comprobantes emitidos conservan sus bases originales.</p><div class="np-toolbar"><label>Año<input id="np-rate-year" type="number" min="2025" max="2100" value="${year}"></label></div><div id="np-rate-detail"></div>`;const show=()=>{const y=Number($('np-rate-year').value),r=state.data.rates[y];$('np-rate-detail').innerHTML=r?`<div class="np-contract"><div><small>Salario mínimo mensual</small><strong>${money(r.salary)}</strong></div><div><small>Auxilio mensual</small><strong>${money(r.transport)}</strong></div><div><small>Salario por día · base 30</small><strong>${dailyMoney(r.salary/30)}</strong></div><div><small>Auxilio por día · base 30</small><strong>${dailyMoney(r.transport/30)}</strong></div></div>`:'<p class="np-empty">No hay parámetros para este año.</p>';if(can('nomina.workers')){$('np-rate-detail').insertAdjacentHTML('beforeend','<button class="np-button primary" id="np-rate-edit">Configurar valores</button>');$('np-rate-edit').onclick=()=>parameterForm(y);}};$('np-rate-year').onchange=show;show();}
const dailyMoney=v=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',minimumFractionDigits:2,maximumFractionDigits:2}).format(v);
const runLabels={PARCIAL:'Revisar cobertura del período',POR_REVISAR:'Por revisar',BORRADOR:'Borrador guardado',REVISADO:'Revisado',REVISAR_DATOS:'Necesita revisión',EMITIDO:'Listo para registrar pago',PAGADO:'Pago registrado'};
function previewRun(p){const period=payrollPeriod(p.month,p.half);return {...p,...period,label:payrollPeriodLabel('SALARIO',period.from,period.to),items:state.data.employees.map(employee=>{const input={type:'SALARIO',employeeId:employee.id,...period,orders:[],absent:0};const d=payrollCalculate(input,employee,[],state.data.rates);return {employee,input,status:'POR_REVISAR',net:d.net,days:d.attendance,receipts:[]};})};}
async function saveRunDraft(p,reviewed,fingerprint){const context=p._run,input={...p};delete input._run;const d=await mutate('NOMINA_BORRADOR_GUARDAR',{month:context.month,half:context.half,revision:context.revision||0,input,reviewed,fingerprint});if(!d)throw Error('Espera a que termine el guardado.');return d;}
async function renderRun(){
 if(!state.runMonth){state.runMonth=today().slice(0,7);state.runHalf=Number(today().slice(8))>15?'2':'1';}
 const ticket=++state.runLoading;
 $('np-content').innerHTML=`<section class="np-run-picker" aria-label="Elegir quincena"><div><h2>¿Qué quincena vas a preparar?</h2><p>Elige el período y revisa a cada persona antes de registrar su pago.</p></div><div class="np-run-controls"><label>Mes<input id="np-run-month" type="month" value="${e(state.runMonth)}"></label><label>Quincena<select id="np-run-half"><option value="1" ${state.runHalf==='1'?'selected':''}>Primera · días 1 al 15</option><option value="2" ${state.runHalf==='2'?'selected':''}>Segunda · día 16 al final</option></select></label></div></section><div id="np-run-result" aria-live="polite">${payrollLoadingPanel('Consultando esta quincena','Calculando lo pendiente para cada persona.',true)}</div>`;
 const change=()=>{state.runMonth=$('np-run-month').value;state.runHalf=$('np-run-half').value;renderRun();};$('np-run-month').onchange=$('np-run-half').onchange=change;
 try{const run=await request('NOMINA_QUINCENA',{month:state.runMonth,half:state.runHalf});if(ticket!==state.runLoading||state.tab!=='quincena')return;state.run=run;drawRun();}catch(err){if(ticket!==state.runLoading||state.tab!=='quincena')return;$('np-run-result').innerHTML=`<p class="np-error" role="alert">${e(err.message)}</p><button class="np-button" id="np-run-retry">Volver a cargar</button>`;$('np-run-retry').onclick=renderRun;}
}
function drawRun(){const r=state.run,items=r.items,paid=items.filter(x=>x.status==='PAGADO'),known=items.filter(x=>x.net!==null),pending=known.filter(x=>x.status!=='PAGADO'),overdue=pending.length>0&&r.to<today();
 $('np-run-result').innerHTML=`<div class="np-run-heading"><div><h2>${e(r.label)}</h2><p>${date(r.from)} — ${date(r.to)}</p></div><span class="np-run-progress">${paid.length} de ${items.length} pagos registrados</span></div><div class="np-summary"><div><small>Total de la quincena${known.length!==items.length?' · incompleto':''}</small><strong>${money(known.reduce((s,x)=>s+x.net,0))}</strong></div><div class="np-summary-date"><small>${overdue?'Vencido desde':'Fecha de pago'}</small><strong>${date(r.to)}</strong></div><div><small>Ya pagado</small><strong>${money(items.reduce((s,x)=>s+x.receipts.filter(d=>d.status==='PAGADO').reduce((a,d)=>a+d.net,0),0))}</strong></div></div><ol class="np-run-steps" aria-label="Cómo preparar la quincena"><li><b>1</b> Revisa días y novedades</li><li><b>2</b> Confirma el desglose</li><li><b>3</b> Registra el pago realizado</li></ol><div class="np-run-people">${items.map((x,i)=>`<article class="np-run-person"><div class="np-run-name"><span class="np-avatar" aria-hidden="true">${e(initials(x.employee.name))}</span><div><h3>${e(x.employee.name)}</h3><p>${e(x.employee.role)} · ${x.employee.branch==='MP'?'Principal':'Terraplaza'}</p><span class="np-run-state ${x.status==='PAGADO'?'is-paid':''}">${x.status==='PAGADO'?'✓ ':''}${e(runLabels[x.status])}</span></div></div><div class="np-run-value"><span>${x.status==='PAGADO'?'Pagado':x.receipts.length?'Neto del comprobante':'Neto estimado'}</span><strong>${x.net===null?'Por calcular':money(x.net)}</strong>${x.days?`<small>${x.days.workedDays} días remunerados${x.days.absentDays?' · '+x.days.absentDays+' sin pago':''}</small>`:''}</div>${!x.receipts.length&&!can('nomina.prepare')?'<span class="np-hint">Sin emitir</span>':`<button class="np-button ${x.status==='PAGADO'?'':'primary'}" data-run-person="${i}">${x.receipts.length?'Ver comprobante'+(x.receipts.length>1?'s':''):x.status==='REVISADO'?'Confirmar comprobante':x.status==='BORRADOR'?'Continuar revisión':'Revisar pago'} <span aria-hidden="true">→</span></button>`}${x.message||x.partial?`<p class="np-run-warning">${e(x.message||'Hay comprobantes que cubren parte de esta quincena. Revisa sus fechas antes de continuar.')}</p>`:''}</article>`).join('')||`<div class="np-empty"><strong>No hay trabajadores para este período</strong><p>Revisa las fechas de vinculación en Configuración → Nómina.</p><a class="np-button" href="${withPreview('/configuracion.html')}#nomina">Ver trabajadores</a></div>`}</div><p class="np-hint np-run-help">Registrar un pago deja constancia del dinero que ya entregaste. Maddy no hace transferencias bancarias.</p>`;
 document.querySelectorAll('[data-run-person]').forEach(b=>b.onclick=()=>openRunPerson(items[Number(b.dataset.runPerson)]));
}
async function openRunPerson(row){if(row.receipts.length===1){await receipt(row.receipts[0].id);return;}if(row.receipts.length>1){dialog(row.employee.name,`<p>Comprobantes de esta quincena</p>${row.receipts.map(d=>`<button class="np-row" data-run-receipt="${e(d.id)}"><span>${e(d.number)}<small>${date(d.from)} — ${date(d.to)}</small></span><strong>${money(d.net)}</strong></button>`).join('')}`);document.querySelectorAll('[data-run-receipt]').forEach(b=>b.onclick=()=>receipt(b.dataset.runReceipt));return;}
 const p={...row.input,_run:{month:state.run.month,half:state.run.half,id:row.draft?.id,revision:row.draft?.revision||0}};
 if(row.status==='REVISADO'){
   dialog('Revisando cálculo',payrollLoadingPanel('Actualizando el total','Verificando que nada haya cambiado.',true)+'<p id="np-error" role="alert"></p>');
   const progress=$('np-error');
   try{
     const preview=await request('NOMINA_PREVISUALIZAR',p);
     if(progress.isConnected&&$('np-dialog').open)review(p,preview);
   }catch(err){if(progress.isConnected)error(err);}
 }else composer(p);
}
function parameterForm(year){const r=state.data.rates[year]||{salary:0,transport:0},version=(state.data.settings||[]).find(x=>x.year===year);dialog('Salarios · '+year,`<form id="np-form" class="np-form"><div class="np-grid">${field('salary','Salario mínimo mensual',r.salary,'number','min="1" required')}${field('transport','Auxilio de transporte mensual',r.transport,'number','min="0" required')}</div><p class="np-note">El valor diario se calcula sobre 30 días. Esta configuración se usa para el año seleccionado; un salario fijo se define en la ficha del trabajador.</p><label class="np-check"><input type="checkbox" required name="confirmed">Revisé los valores que se usarán en los nuevos comprobantes de ${year}.</label><p id="np-error" class="np-error"></p><button type="submit" class="np-button primary">Guardar parámetros</button></form>`);$('np-form').onsubmit=async ev=>{ev.preventDefault();try{await mutate('NOMINA_PARAMETROS_GUARDAR',{...Object.fromEntries(new FormData(ev.target)),year,revision:version?.revision||0,confirmed:true});$('np-dialog').close();await load();}catch(err){error(err);}};}
