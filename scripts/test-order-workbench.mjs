import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { hasPermission } from '../public/js/core/permissions.js';
import { sandboxLink } from '../public/js/core/order-sandbox-context.js';
import * as format from '../public/js/core/format.js';
import { renderWorkbench, bindWorkbench } from '../public/js/core/order-workbench.js';
const dom=new JSDOM('<main></main>',{url:'https://app.maderartepopayan.com/orden.html'});
globalThis.window=dom.window;
const root=dom.window.document.querySelector('main');
const data={order:{number:'QA-OP',status:'CONFIRMADA'},items:[{id:'one',description:'Sofá',quantity:1,pending:1,fulfillment:'PARA_SOLICITAR'},{id:'two',description:'Mesa <script>',quantity:1,pending:1,fulfillment:'DISPONIBLE'}]};
const session={permissions:['*']};root.innerHTML=renderWorkbench(data.items,data.order,session);bindWorkbench(root,data,session);
assert.match(root.querySelector('.ow-primary').textContent,/Preparar solicitud/);
root.querySelector('[data-select-item="1"]').click();assert.equal(root.querySelector('[data-detail-index="0"]').hidden,true);assert.equal(root.querySelector('[data-detail-index="1"]').hidden,false);
assert.match(root.querySelector('.ow-primary').textContent,/Preparar remisión/);assert.equal(root.querySelector('script'),null);
assert.equal(new URL(window.location.href).searchParams.get('item'),'two');
assert.match(root.querySelector('.ow-primary').href,/from=op&item=two/);
const tab=root.querySelector('[data-detail-index="1"] [data-tab="1"]');tab.click();assert.equal(tab.getAttribute('aria-selected'),'true');assert.equal(root.querySelector('#ow-panel-1-1').hidden,false);
tab.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.equal(root.querySelector('#ow-panel-1-2').hidden,false);
root.innerHTML=renderWorkbench(data.items,data.order,{permissions:['ordenes.read']});bindWorkbench(root,data,{permissions:['ordenes.read']});assert.equal(root.querySelector('.ow-primary'),null);assert.equal(root.querySelector('.ow-abonar'),null);
// Legacy items can have an empty or generic category. Artwork is only a hint:
// it must never rewrite the captured category or become a reference photo.
const examples = [
  { category: 'OTRO', description: 'Sofá modular', icon: 'sala-v1.webp' },
  { category: '', description: 'Comedor en roble', icon: 'comedor-v1.webp' },
  { category: 'SILLA', description: 'Comedor en roble', icon: 'silla-v1.webp' },
  { category: '', description: 'Diseño especial', icon: 'stack.svg' }
];
const furniture = examples.map(({category, description}) => Object.freeze({...data.items[1], category, description}));
root.innerHTML = renderWorkbench(furniture, data.order, session);
assert.deepEqual([...root.querySelectorAll('[data-thumbnail] img')].map(img => img.src.split('/').at(-1)), examples.map(row => row.icon));
assert.equal(root.querySelector('.ow-photo [src*="/categories/"]'), null);
console.log('Order workbench: item switching, tabs, escaping and permissions verified.');
data.items[0].tracking={stage:'FABRICACION',available:0,received:0,totals:{SOLICITADO:1,FABRICACION:1}};
data.productionTrackingEnabled=true;
window.history.replaceState(null,'','?op=QA-OP&item=one');
root.innerHTML=renderWorkbench(data.items,data.order,session);bindWorkbench(root,data,session);
assert.match(root.querySelector('.ow-primary').textContent,/Actualizar producción/);
assert.equal(new URL(root.querySelector('.ow-primary').href).searchParams.get('track'),'1');
data.items[0].tracking={stage:'BODEGA',available:1,received:1};
root.innerHTML=renderWorkbench(data.items,data.order,session);bindWorkbench(root,data,session);
assert.match(root.querySelector('.ow-primary').textContent,/Preparar remisión/);
data.items[0].fulfillment='POR_DEFINIR';delete data.items[0].tracking;
root.innerHTML=renderWorkbench(data.items,data.order,session);bindWorkbench(root,data,session);
assert.equal(root.querySelector('.ow-primary'),null);

// Exercise the complete OP navigation against local data, including an initial
// payment without a Drive URL and an order with no further payments due.
const page = readFileSync('public/js/pages/orden.js', 'utf8').replace(/^import .*;\r?\n/gm, '');
const sandbox = 'QA-' + 'd'.repeat(32);
const noop = () => {};
async function openOrder(permissions, balance = 80, status = 'CONFIRMADA', items = data.items) {
  window.history.replaceState(null, '', '?op=QA-OP&item=two&seccion=abonos&prueba=' + sandbox);
  const document = window.document;
  root.id = 'order-app';
  let done;
  const payload = {
    order: { ...data.order, client: 'Cliente <script>', balance, status, total: 100, paid: 100 - balance, credit: Math.max(0, -balance) },
    items, payments: [{number: 'QA-RC-001', value: 20, newBalance: 80, comment: '<script>'}],
    remissions: [{number: 'QA-REM-001'}]
  };
  runInNewContext(page, {
    window, document, URL, URLSearchParams, ...format, hasPermission, sandboxLink,
    withPreview: path => path, renderWorkbench, bindWorkbench, bindOrderAdjustments: noop,
    bindSandboxBanner: noop, bindProductJourney: noop, bindProductionTracking: noop,
    guardStandalonePage: ({render}) => { done = render({session:{permissions}}); },
    previewApiData: () => ({data: payload})
  });
  await done;
  assert.ok(root.querySelector('[data-order-section]'), root.textContent);
}
await openOrder(['*']);
const active = () => root.querySelector('[data-order-section][aria-pressed=true]').textContent;
assert.equal(active(), 'Abonos');
assert.equal(root.querySelector('script'), null);
assert.equal(root.querySelector('.ow-identity h1').textContent, 'Cliente <script>');
assert.equal(root.querySelector('.ow-summary progress').value, 20);
assert.match(root.querySelector('[data-history="abonos"] .od-timeline').textContent, /Saldo tras el abono/);
assert.equal(root.querySelector('[data-shortcut="abonos"]').hidden, true);
assert.equal(root.querySelector('[data-shortcut="remisiones"]').hidden, false);
assert.equal(root.querySelector('[data-history="abonos"] .od-card-head a').search, '?op=QA-OP&from=abonos&prueba=' + sandbox);
assert.equal(root.querySelector('[data-history="abonos"] .od-timeline a').search, '?recibo=QA-RC-001&from=abonos&prueba=' + sandbox);
root.querySelector('[data-order-section="3"]').click();
assert.equal(active(), 'Remisiones');
assert.equal(root.querySelector('[data-history="remisiones"] .od-card-head a').search, '?op=QA-OP&from=remisiones&prueba=' + sandbox);
assert.equal(root.querySelector('[data-history="remisiones"] .od-timeline a').search, '?remision=QA-REM-001&from=remisiones&prueba=' + sandbox);
assert.match(window.location.search, /item=two&seccion=remisiones/);
root.querySelector('[data-order-section="3"]').dispatchEvent(new dom.window.KeyboardEvent('keydown', {key:'ArrowRight'}));
assert.equal(active(), 'Documentos');
assert.equal(root.querySelector('[data-history="documentos"]').hidden, false);
assert.match(window.location.search, /item=two&seccion=documentos/);
root.querySelector('[data-order-section="0"]').click();
assert.equal(root.querySelector('[data-shortcut="abonos"]').hidden, false);
assert.equal(root.querySelector('[data-shortcut="abonos"]').search, '?op=QA-OP&from=abonos&prueba=' + sandbox);
assert.equal(root.querySelector('[data-shortcut="remisiones"]').search, '?op=QA-OP&from=remisiones&prueba=' + sandbox);
assert.equal(window.location.search.includes('seccion='), false);
await openOrder(['*'], 0);
assert.equal(root.querySelector('a[href*="abono.html?op"]'), null);
assert.ok(root.querySelector('[data-history="remisiones"] .od-card-head a'), 'Payment does not confirm dispatch');
await openOrder(['*'], 80, 'ANULADA');
assert.equal(root.querySelector('.ow-history .od-card-head a'), null);
assert.equal(root.querySelector('[data-shortcut],.ow-summary progress'), null);
await openOrder(['ordenes.read','abonos.read','remisiones.read']);
assert.equal(root.querySelector('.ow-history .od-card-head a'), null);
assert.ok(root.querySelector('[data-history="abonos"] .od-timeline a'));
assert.equal(root.querySelector('[data-shortcut],.ow-primary[href*="remision.html"]'), null);
await openOrder(['ordenes.read']);
assert.equal(active(), 'Muebles');
assert.equal(root.querySelector('[data-order-section="2"],[data-order-section="3"],.ow-history a'), null);
await openOrder(['*'], -20);
assert.match(root.querySelector('.ow-due').textContent, /Saldo a favor/);
assert.equal(root.querySelector('.ow-summary progress').value, 100);
assert.equal(root.querySelector('[data-shortcut="abonos"]'), null);
await openOrder(['*'], 80, 'CONFIRMADA', []);
assert.equal(active(), 'Abonos');
assert.equal(root.querySelector('[data-shortcut="remisiones"]'), null);
root.querySelector('[data-order-section="0"]').click();
assert.match(root.querySelector('.ow-workbench').textContent, /no tiene muebles/);
console.log('Order actions, payment and dispatch histories, permissions and sandbox navigation verified.');
