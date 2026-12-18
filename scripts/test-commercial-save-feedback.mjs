import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { itemIcon } from '../public/js/core/furniture-category.js';
import { paymentAmount } from '../public/js/core/commercial-rules.js';
import { createReceiptSave } from '../public/js/core/receipt-save.js';
import { createRemissionSave } from '../public/js/core/remission-save.js';
import { createEntrance } from '../public/js/core/maddy-entrance.js';
import { createOrderFlow, orderReturnPath, newOperationPath } from '../public/js/core/order-flow-context.js';
import { renderSaveFeedback } from '../public/js/core/commercial-save-feedback.js';
import { money, date, dateTime, humanizeCode, escapeHtml as esc } from '../public/js/core/format.js';

const ready={enabled:true,contractVersion:1,photosReady:true,documentsReady:true};
const gate=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const tick=()=>new Promise(r=>setImmediate(r));
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};};

for(const [make,prefix,kind] of [[createReceiptSave,'RECIBO','receipt'],[createRemissionSave,'REMISION','remission']]) {
  const wait=gate(), states=[],calls=[],durable=storage(),temporary=storage();
  let pdfFail=true, saved;
  const request=async(action,payload,options)=>{
    calls.push(action);
    if(action===prefix+'_CAPACIDADES'){await wait.promise;return {data:ready};}
    if(action===prefix+'_CREAR'){saved={requestId:options.requestId,number:'MP-'+prefix+'-001',branch:'MP'};return {data:{saved:true,[kind]:saved}};}
    if(action===prefix+'_DOCUMENTOS_FINALIZAR'){if(pdfFail)throw Error('PDF timeout');return {data:{number:saved.number,complete:true}};}
    if(action===prefix+'_OBTENER')return {data:{number:saved.number,complete:true}};
    throw Error(action);
  };
  const manager=make({uid:'synthetic',request,durable,temporary,locks:{request:async(k,o,fn)=>fn({})},crypto:webcrypto,onState:s=>states.push(s)});
  const pending=manager.save({amount:100});
  assert.equal(manager.getState().phase,'preparing','feedback before capability reply');
  assert.equal(manager.getState().canSave,false);
  await manager.save({amount:999});assert.deepEqual(calls,[prefix+'_CAPACIDADES'],'second click cannot create');
  wait.resolve();assert.equal((await pending).phase,'documents');
  assert.equal(states.at(-1).working,false);assert.match(states.at(-1).message,/registrad/);
  assert(!states.some(s=>s.phase==='confirmed'),'PDF failure must not claim success');
  pdfFail=false;assert.equal((await manager.refresh()).phase,'confirmed');
  assert.equal(calls.filter(a=>a===prefix+'_CREAR').length,1,'PDF recovery does not duplicate record');
  assert(states.some(s=>s.working&&/Verificando/.test(s.message)),'verification is an actual stage');
}

// Execute the real page controller against its real HTML with an isolated API.
const dom=new JSDOM(readFileSync(new URL('../public/abono.html',import.meta.url),'utf8'),{url:'https://app.example.invalid/abono.html?op=MP-OP-001&item=sofa'});
const {window}=dom, {document}=window;window.scrollTo=()=>{};
Object.assign(globalThis,{window,document,requestAnimationFrame:fn=>fn()});
let rendering;const caps=gate();const account={order:{number:'MP-OP-001',client:'Cliente de muestra'},position:{total:100,paid:0,balance:100,fingerprint:'sample'},payments:[],canReceive:true};
const ctx={window,document,URLSearchParams,setTimeout,clearTimeout,createEntrance,createOrderFlow,orderReturnPath,renderSaveFeedback,createReceiptSave,money,date,humanizeCode,esc,
  APP_CONFIG:{version:'test'},hasPermission:()=>false,currentSandboxId:()=>'',sandboxLink:p=>p,bindSandboxBanner:()=>{},paymentAmount,
  guardStandalonePage:({render})=>{rendering=render({session:{}});},apiRequest:async action=>{if(action==='RECIBO_CAPACIDADES'){await caps.promise;return {data:ready};}if(action==='RECIBO_CUENTA')return {data:account};throw Error(action);}};
vm.runInNewContext(readFileSync(new URL('../public/js/pages/abono.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,''),ctx);
assert(document.getElementById('receipt-cover').hidden,'OP entry skips curtain before network returns');
assert(!document.getElementById('receipt-workflow').hidden);
assert.match(document.querySelector('.order-flow-status').textContent,/saldo y abonos/);
caps.resolve();await rendering;
assert(!document.getElementById('receipt-account').hidden);
assert(document.getElementById('receipt-form').hidden, 'Read-only accounts see history without a payment form');
assert.equal(document.getElementById('receipt-back').getAttribute('href'),'/orden.html?op=MP-OP-001&item=sofa');
vm.runInNewContext("renderSave({phase:'preparing',locked:true,canSave:false,working:true,message:'Comprobando…'});",ctx);
assert(!document.getElementById('receipt-account').hidden,'save retains order context');
assert(document.getElementById('receipt-fields').disabled);
assert.equal(document.querySelectorAll('.commercial-save-steps li').length,3);
assert.equal(document.getElementById('receipt-submit').textContent,'Preparando…');
assert.equal(document.querySelectorAll('.commercial-save-steps [data-complete]').length,0);
vm.runInNewContext("renderSave({phase:'documents',locked:true,canSave:false,working:true,number:'MP-RC-001',message:'Generando PDF…'});",ctx);
assert.equal(document.querySelectorAll('.commercial-save-steps [data-complete]').length,2);
assert.equal(document.getElementById('receipt-mode').textContent,'','no repeated status sentence');
dom.window.close();

for(const [page,prefix,kind,section] of [['abono','RECIBO','receipt','abonos'],['remision','REMISION','remission','remisiones']]){
  const op='MP-OP-0009',uid='synthetic',session={profile:{uid}},calls=[],navigations=[];
  const html=readFileSync('public/'+page+'.html','utf8');
  const script=readFileSync('public/js/pages/'+page+'.js','utf8').replace(/^import .*;\r?\n/gm,'');
  const local=new JSDOM(html,{url:'https://example.invalid/'+page+'.html?op='+op+'&from='+section});
  const w=local.window,d=w.document;
  w.scrollTo=()=>{};
  Object.assign(globalThis,{window:w,document:d});
  const localStorage=storage(),sessionStorage=storage(),navigator={locks:{request:async(k,o,run)=>run({})}};
  const location={search:w.location.search,assign:url=>navigations.push(url)};
  const payload={...account,order:{...account.order,number:op},people:{transporters:[],assistants:[]},canDeliver:true,
    position:{...account.position,history:[],items:[
      {id:'one',description:'Mesa de muestra',quantity:3,delivered:0,pending:3,available:1},
      {id:'two',description:'Silla de muestra',quantity:1,delivered:0,pending:1,available:0},
      {id:'three',description:'Cojines',quantity:6,delivered:1,pending:5,available:3}
    ]}};
  const env={...ctx,window:{location,localStorage,sessionStorage,navigator,crypto:webcrypto,addEventListener(){}},
    document:d,location,localStorage,sessionStorage,navigator,createRemissionSave,dateTime,newOperationPath,itemIcon,
    hasPermission:()=>true,readSessionSnapshot:()=>session,guardStandalonePage:({render})=>{rendering=render({session});},
    apiRequest:async(action,payloadIn,options)=>{
      calls.push(action);
      if(action===prefix+'_CAPACIDADES')return {data:ready};
      if(action===prefix+'_CUENTA'){
        if(calls.filter(a=>a===action).length===2)throw Error('Sin conexión de prueba');
        return {data:payload};
      }
      if(action===prefix+'_CREAR')throw Object.assign(Error('Cambio de prueba'),{
        requestId:options.requestId,code:kind==='receipt'?'RECEIPT_BALANCE_CHANGED':'DELIVERY_CHANGED'
      });
      throw Error(action);
    }};
  vm.runInNewContext(script,env);
  await rendering;
  const field=id=>d.getElementById(kind+'-'+id);
  assert.deepEqual(calls,[prefix+'_CAPACIDADES',prefix+'_CUENTA'],'Only one capability request at startup');
  assert.equal(field('back').getAttribute('href'),'/orden.html?op='+op+'&seccion='+section);
  assert(!field('fields').disabled);
  assert(field('submit').disabled,'An empty payment or dispatch cannot be confirmed');
  if(kind==='remission'){
    assert(!d.getElementById('rm-select-0').checked,'The OP does not select a physical dispatch');
    assert(d.getElementById('rm-select-1').disabled,'Pending is not the same as available');
    const rows = d.querySelectorAll('.rm-item');
    assert.equal(rows[0].querySelector('.rm-furniture').getAttribute('src'), itemIcon({description:'Mesa de muestra'}));
    rows[1].click();
    assert(!d.getElementById('rm-select-1').checked,'A blocked row cannot be selected');
    rows[0].querySelector('.rm-furniture').click();
    assert(rows[0].classList.contains('is-selected') && d.getElementById('rm-select-0').checked);
    rows[0].click();
    assert(!d.getElementById('rm-select-0').checked && !field('physical').checked);
    field('all').click();
    assert.equal(d.getElementById('rm-qty-0').value,'1');
    assert.equal(d.getElementById('rm-qty-2').value,'3');
    assert(!d.getElementById('rm-select-1').checked,'Select available skips blocked items');
    assert.match(field('selection').textContent,/4 unidades seleccionadas en 2 muebles/);
    assert(!field('physical').checked && field('submit').disabled);
    field('transporter').value='Prueba';
    field('physical').click();
    assert(!field('submit').disabled);
    d.querySelector('[aria-label="Restar una unidad de Cojines"]').click();
    assert.equal(d.getElementById('rm-qty-2').value,'2');
    assert(!field('physical').checked && field('submit').disabled,'A different quantity requires a fresh physical check');
    field('all').click();
    assert(field('physical').disabled,'Nothing to verify after clearing');
    d.getElementById('rm-select-0').click();
    const qty=d.getElementById('rm-qty-0');
    assert.equal(qty.max,'1');
    qty.value='2';qty.dispatchEvent(new w.Event('input'));
    field('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
    assert.match(field('selection').textContent,/disponible/);
    assert.equal(calls.length,2,'Excess quantities are stopped before any save request');
    qty.value='1';qty.dispatchEvent(new w.Event('input'));field('physical').click();
    assert(!field('submit').disabled);
  }else{
    const change=(id,value)=>{
      field(id).value=value;
      field(id).dispatchEvent(new w.Event('input',{bubbles:true}));
    };
    field('full').click();
    assert.equal(paymentAmount(field('amount').value),100);
    assert.equal(field('next-balance').textContent,money(0));
    assert.match(field('balance-label').textContent,/paz y salvo/);
    assert(field('submit').disabled,'Filling the balance still requires an explicit method');
    change('method','EFECTIVO');
    for(const invalid of ['0','-1','20,2','101']){
      change('amount',invalid);
      assert(field('submit').disabled);
      assert(field('hint').textContent);
    }
    assert.equal(calls.length,2,'Neither filling nor correcting a payment creates a receipt');
    change('amount','20');
    assert.equal(field('next-balance').textContent,money(80));
    assert(!field('submit').disabled);
  }
  field('form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  for(let i=0;i<50&&!field('recovery').querySelector('button');i++)await new Promise(resolve=>setTimeout(resolve,5));
  const refresh=field('recovery').querySelector('button');
  assert.match(refresh?.textContent || '',/Actualizar/);
  refresh.click();await tick();
  assert.match(field('feedback').textContent,/Sin conexión/);
  assert(!refresh.disabled,'A failed reread keeps its retry button and OP');
  refresh.click();await tick();
  assert.equal(field('fields').disabled,false,'A rejected attempt can be corrected after rereading the OP');
  assert(field('submit').disabled,'After rereading, require a fresh payment or physical check');
  assert.equal(calls.filter(a=>a===prefix+'_CREAR').length,1,'Refreshing never repeats a payment or dispatch');
  const key=vm.runInNewContext('manager.key',env);
  localStorage.setItem(key,JSON.stringify({version:1,uid,requestId:'fake-request-id-0009',digest:'0'.repeat(64),stage:'confirmed',number:'MP-QA-0001'}));
  await vm.runInNewContext('account=null; manager.refresh()',env);
  const next=[...field('recovery').querySelectorAll('button')].find(b=>b.textContent.includes(op));
  assert.match(field('recovery').textContent,/Último/);
  assert.ok(next,'A previous confirmation keeps the requested OP visible');
  assert(localStorage.getItem(key),'Never automatically clear a confirmed journal');
  const previous=location.search;
  location.search='?'+(kind==='receipt'?'recibo':'remision')+'=MP-QA-0001';
  await vm.runInNewContext('manager.refresh()',env);
  assert(field('recovery').hidden,'Do not show the same confirmation a second time on the result page');
  assert(!field('new-search').disabled,'A confirmed document allows starting another search explicitly');
  assert(localStorage.getItem(key),'Displaying a result must not erase the confirmation');
  location.search=previous;
  await vm.runInNewContext('manager.refresh()',env);
  field('recovery').querySelector('button:last-of-type').click();await tick();
  assert.deepEqual(navigations,['/'+page+'.html?op='+op+'&from='+section]);
  assert.equal(localStorage.getItem(key),null);
  local.window.close();
}
delete globalThis.window;delete globalThis.document;delete globalThis.requestAnimationFrame;
console.log('OK · direct OP entry, preserved form, immediate feedback, double-click lock, PDF failure and recovery without duplicate receipts/remissions. Synthetic API only.');
