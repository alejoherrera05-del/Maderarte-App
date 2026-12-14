import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {enhancePayrollFriendlyUx} from '../public/js/core/payroll-friendly.js';

const dom=new JSDOM('<!doctype html><body><div id="root"></div></body>',{url:'https://app.example.test/nomina.html'});
Object.assign(globalThis,{
  window:dom.window,
  document:dom.window.document,
  Node:dom.window.Node,
  Event:dom.window.Event,
  MutationObserver:dom.window.MutationObserver,
  requestAnimationFrame:(fn)=>fn(),
});
const root=document.getElementById('root');

root.innerHTML=`
  <header class="ag-header np-app-header"><a class="ag-round" href="/index.html">←</a><div class="ag-brand"><img class="ag-seal" src="/assets/brand/maderarte-logo-2026.webp" alt=""><img class="ag-wordmark" src="/assets/brand/maderarte-wordmark-algerian.png" alt="Maderarte"><span>Nómina</span></div><button class="ag-round" id="np-refresh"><img src="/assets/icons/arrow-clockwise.svg" alt=""></button></header>
  <main class="np-wrap">
    <div class="np-top"><div><span class="np-eyebrow">Personas y pagos</span><h1>Nómina</h1><p>Revisa tu quincena y registra cada pago.</p></div><div class="np-actions"><a class="np-button" href="/configuracion.html#nomina">Configurar nómina</a><button id="np-new" class="np-button dark">Nuevo comprobante</button></div></div>
    <nav class="np-tabs"><button data-tab="quincena" aria-pressed="true">Quincena</button><button data-tab="comprobantes" aria-pressed="false">Comprobantes</button><button data-tab="comisiones" aria-pressed="false">Comisiones</button></nav>
    <div id="np-content"><div id="np-run-result">
    <section class="np-run-picker"><div><h2>¿Qué quincena vas a preparar?</h2><p>Elige el período y revisa a cada persona antes de registrar su pago.</p></div></section>
    <div class="np-summary"><div><small>Total previsto</small><strong>$ 2</strong></div><div><small>Por registrar como pagado</small><strong>$ 1</strong></div><div><small>Pagos registrados</small><strong>$ 1</strong></div></div>
    <ol class="np-run-steps"><li><b>1</b> Revisa días y novedades</li><li><b>2</b> Confirma el desglose</li><li><b>3</b> Registra el pago realizado</li></ol>
    <div class="np-run-people">
      <article class="np-run-person" id="paid"><div class="np-run-name"><h3>Pagada</h3><span class="np-run-state is-paid">✓ Pago registrado</span></div><button class="np-button" data-run-person="0">Ver comprobante <span>→</span></button></article>
      <article class="np-run-person" id="pending"><div class="np-run-name"><h3>Pendiente</h3><span class="np-run-state">Por revisar</span></div><button class="np-button primary" data-run-person="1">Revisar pago <span>→</span></button></article>
    </div>
    <p class="np-run-help">Registrar un pago deja constancia del dinero que ya entregaste.</p>
    </div></div>
    <footer class="np-footer">Maddy · by Maderarte</footer>
  </main>`;

enhancePayrollFriendlyUx(root);
assert.equal(root.querySelector('.np-top h1').textContent,'Pagos del equipo');
assert.equal(root.querySelector('.np-eyebrow').hidden,true);
assert.match(root.querySelector('.np-top p').textContent,/registra cada pago/);
assert.equal(root.querySelector('[data-tab="comprobantes"]').textContent,'Comprobantes');
assert.equal(root.querySelector('#np-refresh').classList.contains('ag-round'),true);
assert.equal(root.querySelector('.ag-brand .ag-wordmark').getAttribute('alt'),'Maderarte');
assert.equal(root.querySelector('.ag-brand span').textContent,'Nómina');
assert.equal(root.querySelector('#np-refresh img').getAttribute('src'),'/assets/icons/arrow-clockwise.svg');
assert.equal(root.querySelector('.np-top #np-new').textContent,'Nuevo comprobante');
assert.equal(root.querySelector('.np-friendly-tools #np-new'),null);
assert.equal(root.querySelector('.np-friendly-tools a[href*="configuracion"]').textContent,'Configuración de nómina');
assert.equal(root.querySelector('.np-run-picker h2').textContent,'¿Qué quincena quieres pagar?');
assert.equal(root.querySelector('.np-summary div:nth-child(2) small').textContent,'Pendiente');
assert.equal(root.querySelector('.np-run-people').firstElementChild.id,'pending');
assert.equal(root.querySelector('#pending .np-run-state').textContent,'Falta revisar');
assert.match(root.querySelector('#pending [data-run-person]').textContent,/Preparar pago/);
assert.equal(root.querySelector('#paid .np-run-state').textContent,'✓ Pagado');
assert.match(root.querySelector('.np-friendly-guide strong').textContent,/1 pago por completar/);

root.innerHTML=`
  <div id="np-title">Revisar a Carlos</div>
  <dialog id="np-dialog" open><div class="np-dialog-body">
    <form id="np-form" class="np-form">
      <div id="np-concepts">
        <div class="np-grid"><label>Días remunerados<input name="workedDays" value="15" max="15"></label><label>Días no remunerados<input name="absent" value="0" max="15"></label></div>
        <p id="np-days-summary">15 días del período · 15 remunerados · 0 no remunerados</p>
        <label id="np-absence-label" hidden>Motivo<input name="absenceReason"></label>
        <p class="np-hint">Los descansos remunerados no son ausencias.</p>
        <details class="np-novelties"><summary>Permisos, vacaciones o incapacidad</summary><label>¿Qué ocurrió?<select name="noveltyType"><option value="NINGUNA">Sin novedad adicional</option><option value="PERMISO">Permiso</option></select></label></details>
      </div>
      <details class="np-novelties np-extra-details"><summary>Anticipos y otros ajustes</summary><div class="np-form"></div></details>
      <button class="np-button primary" type="submit">Revisar desglose</button>
      <button class="np-button" type="button" id="np-save-draft">Guardar y continuar después</button>
    </form>
  </div></dialog>`;

enhancePayrollFriendlyUx(root);
const form=root.querySelector('#np-form');
assert.ok(form.querySelector('.np-friendly-attendance-question'));
assert.equal(form.querySelector('button[type="submit"]').disabled,true);
assert.equal(form.querySelector('.np-extra-details summary').textContent,'¿Hay anticipos u otros ajustes?');
assert.equal(form.querySelector('#np-save-draft').textContent,'Guardar para después');
assert.equal(form.querySelector('#np-concepts > .np-hint').classList.contains('np-friendly-hidden'),true);
form.querySelector('[data-friendly-attendance="changes"]').click();
assert.equal(form.querySelector('#np-concepts > .np-hint').classList.contains('np-friendly-hidden'),false);
form.querySelector('[data-friendly-attendance="complete"]').click();
assert.equal(form.dataset.friendlyAttendance,'complete');
assert.equal(form.elements.absent.value,'0');
assert.equal(form.querySelector('button[type="submit"]').disabled,false);
assert.match(form.querySelector('button[type="submit"]').textContent,/Ver total a pagar/);

root.innerHTML=`
  <div id="np-title">Revisar comprobante</div>
  <dialog id="np-dialog" open><div class="np-dialog-body">
    <p class="np-period"><strong>Carlos Pérez</strong></p>
    <div class="np-total"><span>Neto a pagar</span><strong>$ 1.000</strong></div>
    <p class="np-hint">Al emitir se reservarán las comisiones seleccionadas. El pago se registra por separado.</p>
    <div class="np-actions"><button id="np-back">Editar</button><button id="np-save-review">Guardar revisión</button><button id="np-issue">Dejar listo para pago</button></div>
  </div></dialog>`;

enhancePayrollFriendlyUx(root);
assert.equal(root.querySelector('#np-title').textContent,'Este es el pago de Carlos Pérez');
assert.equal(root.querySelector('.np-total span').textContent,'Total a pagar');
assert.equal(root.querySelector('#np-back').textContent,'Corregir algo');
assert.match(root.querySelector('#np-issue').textContent,/Emitir comprobante/);
assert.ok(root.querySelector('.np-friendly-review-help'));

// Exercise the actual page, session permissions and list API with synthetic receipts.
const {mountPayroll}=await import('../public/js/core/payroll-ui.js');
const {installPayrollFriendlyUx}=await import('../public/js/core/payroll-friendly.js');
const {window}=dom;
window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
window.matchMedia=()=>({matches:true});
globalThis.FormData=window.FormData;
const employee={id:'TEST',name:'Ágata Prueba',status:'ACTIVO',role:'Prueba',branch:'MP',start:'2026-01-01'};
const receipts=[
  {id:'A',number:'NOM-00001',employee:employee.name,type:'SALARIO',from:'2026-01-16',to:'2026-02-01',status:'EMITIDO',net:345678},
  {id:'B',number:'NOM-00002',employee:employee.name,type:'PRIMA',from:'2026-01-01',to:'2026-06-30',status:'PAGADO',net:100000},
  {id:'C',number:'NOM-00003',employee:'Otra persona',type:'SALARIO',from:'2026-01-16',to:'2026-01-31',status:'ANULADO',net:200000}
];
const actions=[];
const handlers={
  NOMINA_LISTAR:()=>({employees:[employee],rates:{},commissions:[],receipts}),
  NOMINA_QUINCENA:({month,half})=>({items:[],month,half,from:month+'-01',to:month+'-15',label:'Quincena de prueba'}),
  NOMINA_OBTENER:({id})=>({...receipts.find(r=>r.id===id),revision:1,employee,lines:[]})
};
const fetchBlob=globalThis.fetch;
globalThis.fetch=async(_url,options)=>{
  const {action,payload}=JSON.parse(options.body);
  actions.push(action);
  return Response.json({status:'success',data:await handlers[action](payload)});
};
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
root.innerHTML='';
const disconnect=installPayrollFriendlyUx(root);
await mountPayroll(root,{permissions:['nomina.read']});
await tick();
assert.equal(root.querySelector('#np-new'),null);
root.querySelector('[data-tab="comprobantes"]').click();
const receiptRows=()=>root.querySelectorAll('[data-receipt]');
const filter=(key,value)=>{
  const field=root.querySelector('#np-history').elements[key];
  field.value=value;
  field.dispatchEvent(new Event('input',{bubbles:true}));
};
assert.equal(receiptRows().length,3);
assert.match(root.querySelector('#np-history-count').textContent,/345.678/);
filter('query','agata');
assert.equal(receiptRows().length,2);
filter('month','2026-02');
assert.equal(receiptRows().length,2,'includes periods spanning the month');
filter('status','PAGADO');
assert.equal(receiptRows()[0].dataset.receipt,'B');
filter('type','SALARIO');
assert.equal(receiptRows().length,0);
root.querySelector('#np-history-reset').click();
assert.equal(receiptRows().length,3);
filter('query','nom 00001');
assert.equal(receiptRows().length,1);
assert.equal(actions.length,2,'filters must reuse the list without network requests');
receiptRows()[0].click();
await tick();
assert.equal(root.querySelector('#np-title').textContent,'NOM-00001');
assert.equal(root.querySelector('#np-pay'),null);
assert.equal(root.querySelector('#np-void'),null);
handlers.NOMINA_PDF=()=>({saved:false});
root.querySelector('#np-pdf').click();
await tick();
assert.equal(root.querySelector('#np-pdf').textContent,'Reintentar PDF');
assert.equal(root.querySelector('#np-pdf-slot a'),null);
handlers.NOMINA_PDF=()=>({saved:true,name:'NOM-00001-v1.pdf',base64:btoa('%PDF-test')});
root.querySelector('#np-pdf').click();
await tick();
const open=root.querySelector('#np-pdf-slot a[target="_blank"]');
assert.equal(open.href,root.querySelector('#np-pdf-slot a[download="NOM-00001-v1.pdf"]').href);
assert.equal((await fetchBlob(open.href)).headers.get('content-type'),'application/pdf');
root.querySelector('#np-close').click();
await assert.rejects(()=>fetchBlob(open.href),'closing releases the private PDF');
root.querySelector('[data-tab="comisiones"]').click();
root.querySelector('[data-tab="comprobantes"]').click();
assert.equal(receiptRows().length,1,'keep filters when returning to history');
root.querySelector('#np-history-reset').click();
const immediate=handlers.NOMINA_OBTENER;
let release;
handlers.NOMINA_OBTENER=p=>p.id==='A'?new Promise(resolve=>{release=()=>resolve(immediate(p));}):immediate(p);
receiptRows()[0].click();
root.querySelector('#np-close').click();
receiptRows()[1].click();
await tick();
release();
await tick();
assert.equal(root.querySelector('#np-title').textContent,'NOM-00002','stale requests cannot replace another receipt');
assert.equal(root.querySelector('.np-total span').textContent,'Neto pagado');
root.querySelector('#np-close').click();

const {PAYROLL_RATES}=await import('../public/js/core/payroll-rules.js');
const archived={...employee,id:'OLD',name:'Archivado',status:'ARCHIVADO'};
handlers.NOMINA_LISTAR=()=>({employees:[employee,archived],rates:PAYROLL_RATES,commissions:[],receipts});
handlers.NOMINA_QUINCENA=()=>({items:[{employee:archived,input:{employeeId:'OLD'},receipts:[],net:null,status:'REVISAR_DATOS'}],month:'2026-01',half:'1',from:'2026-01-01',to:'2026-01-15',label:'Prueba'});
handlers.NOMINA_PREVISUALIZAR=p=>({document:{...p,employee,net:20000,lines:[]},fingerprint:'DEMO'});
await mountPayroll(root,{permissions:['nomina.read','nomina.prepare','nomina.issue']});
await tick();
root.querySelector('[data-run-person]').click();
assert.equal(root.querySelector('#np-title').textContent,'Ficha no disponible');
assert.equal(root.querySelector('#np-form'),null,'never substitute the first active employee');
root.querySelector('#np-close').click();
const month=root.querySelector('#np-run-month');
month.value='2026-04';
month.dispatchEvent(new Event('change'));
root.querySelector('#np-new').click();
const createForm=root.querySelector('#np-form');
assert.equal(createForm.elements.month.value,'2026-04');
const select=(name,value)=>{
  createForm.elements[name].value=value;
  createForm.elements[name].dispatchEvent(new Event('change'));
};
select('type','PRIMA');
select('from','2026-02-01');
select('to','2026-03-31');
createForm.requestSubmit();
await tick();
assert.match(root.querySelector('#np-issue').textContent,/Emitir comprobante/);
root.querySelector('#np-back').click();
assert.equal(root.querySelector('#np-form').elements.from.value,'2026-02-01');
assert.equal(root.querySelector('#np-form').elements.to.value,'2026-03-31');
assert.ok(!actions.includes('NOMINA_ESTADO')&&!actions.includes('NOMINA_EMITIR'));
disconnect();
window.close();
console.log('Payroll UX: guided attendance, history filters by period and status, receipt access and permissions passed.');
