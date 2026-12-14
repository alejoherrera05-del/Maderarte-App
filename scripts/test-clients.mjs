import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const source = readFileSync(resolve('apps-script/Clients.gs'), 'utf8');

const rows = {
  Clientes: [
    { Cedula_NIT: '1001', Tipo_Documento: 'CC', Nombre_Completo: 'Ana Pérez', Telefono: '3001112233', Email: 'ana@example.test', Ciudad: 'Popayán', Sede_Origen: 'MP', Estado: 'ACTIVO' },
    { Cedula_NIT: '2002', Tipo_Documento: 'NIT', Nombre_Completo: 'Empresa Demo', Telefono: '3009990000', Email: 'empresa@example.test', Ciudad: 'Cali', Sede_Origen: 'TP', Estado: 'ACTIVO' }
  ],
  Ordenes_Pedido: [
    { Numero_OP: 'MP-001', Cedula_NIT: '1001', Nombre_Cliente: 'Ana Pérez', Valor_Total: 3000000, Abonado_Total: 1000000, Saldo_Pendiente: 2000000, Estado: 'CONFIRMADA', Fecha: '2026-08-20' },
    { Numero_OP: 'MP-002', Cedula_NIT: '1001', Nombre_Cliente: 'Ana Pérez', Valor_Total: 1500000, Abonado_Total: 1500000, Saldo_Pendiente: 0, Estado: 'COMPLETADA', Fecha: '2026-07-10' },
    { Numero_OP: 'TP-001', Cedula_NIT: '2002', Nombre_Cliente: 'Empresa Demo', Valor_Total: 5000000, Abonado_Total: 0, Saldo_Pendiente: 5000000, Estado: 'ANULADA', Fecha: '2026-08-01' }
  ],
  Cotizaciones: [
    { Numero_Cotizacion: 'COT-001', Cedula_NIT: '1001', Total_Cotizado: 3200000, Estado: 'ENVIADA', Fecha: '2026-08-15' }
  ],
  Abonos: [
    { Numero_Recibo: 'REC-001', Numero_OP: 'MP-001', Cedula_NIT: '1001', Fecha_Pago: '2026-08-21', Valor_Abono: 1000000, Estado_Registro: 'ACTIVO' }
  ]
};

const reads = [];
const context = vm.createContext({
  MADERARTE_APP: Object.freeze({ MAX_PAGE_SIZE: 100 }),
  listRows_: name => { reads.push(name); return rows[name] || []; },
  normalizeCode_: value => String(value || '').trim().toUpperCase(),
  valueNumber_: value => Number(value) || 0,
  valueDateIso_: value => String(value || ''),
  requirePermission_: (session, permission) => {
    const permissions = session?.permissions || [];
    if (!permissions.includes('*') && !permissions.includes(permission)) throw Object.assign(new Error('Denied'), { appCode: 'PERMISSION_DENIED' });
  },
  appError_: (code, message, status) => Object.assign(new Error(message), { appCode: code, httpStatus: status }),
  normalizeOrder_: row => ({
    number: String(row.Numero_OP || ''),
    date: String(row.Fecha || ''),
    client: String(row.Nombre_Cliente || ''),
    total: Number(row.Valor_Total) || 0,
    paid: Number(row.Abonado_Total) || 0,
    balance: Number(row.Saldo_Pendiente) || 0,
    status: String(row.Estado || '').toUpperCase()
  })
});

vm.runInContext(source, context, { filename: 'Clients.gs' });

const owner = { permissions: ['*'] };
const reader = { permissions: ['clientes.read'] };

{
  const result = context.listClients_({ query: 'ana', limit: 10 }, reader);
  assert.equal(result.total, 1);
  assert.equal(result.items[0].document, '1001');
  assert.equal(result.items[0].orderCount, 2);
  assert.equal(result.items[0].balance, 2000000);
}

{
  const result = context.listClients_({ branch: 'TP', limit: 10 }, reader);
  assert.equal(result.total, 1);
  assert.equal(result.items[0].document, '2002');
  assert.equal(result.items[0].balance, 0, 'Las OP anuladas no deben sumar saldo del cliente');
}

{
  const result = context.getClient_({ document: '1001' }, owner);
  assert.equal(result.client.name, 'Ana Pérez');
  assert.equal(result.orders.length, 2);
  assert.equal(result.quotes.length, 1);
  assert.equal(result.payments.length, 1);
  assert.equal(result.summary.balance, 2000000);
  assert.equal(result.summary.paid, 1000000);
}

{
  assert.equal(context.getClient_({ document: '9999' }, reader), null);
  assert.throws(() => context.listClients_({}, { permissions: [] }), error => error.appCode === 'PERMISSION_DENIED');
  assert.throws(() => context.getClient_({}, reader), error => error.appCode === 'CLIENT_DOCUMENT_REQUIRED');
  assert.throws(() => context.listClients_({ lookupOnly: true }, {}), error => error.appCode === 'PERMISSION_DENIED');
  assert.throws(() => context.getClient_({ document: '1001', lookupOnly: true }, {}), error => error.appCode === 'PERMISSION_DENIED');
}

{
  rows.Clientes.push({ Cedula_NIT: '001.002-1', Nombre_Completo: 'Ana Pérez', Telefono: '300 221 1122',
    Telefono_Alterno: '(311) 221 3344', Ciudad: 'Popayán', Estado: 'INACTIVO', Notas: 'Interno' });
  reads.length = 0;
  const result = context.listClients_({ query: 'ana perez', lookupOnly: true }, reader);
  assert.equal(result.total, 2);
  assert.equal(result.items[0].document, '001.002-1');
  assert.ok(!('balance' in result.items[0]), 'La sugerencia no debe aparentar un saldo de cero');
  const detail = context.getClient_({ document: '001.002-1', lookupOnly: true }, reader);
  assert.equal(detail.client.alternatePhone, '(311) 221 3344');
  assert.ok(!('orders' in detail) && !('notes' in detail.client));
  assert.deepEqual(reads, ['Clientes', 'Clientes'], 'Las sugerencias y el autocompletado no leen movimientos');
  for (const query of ['0010021', '3002211122', '3112213344', 'popayan']) {
    assert.equal(context.listClients_({ query, status: 'INACTIVO' }, reader).items[0].document, '001.002-1');
  }
  assert.equal(context.listClients_({ query: 'ana', status: 'ACTIVO' }, reader).total, 1);
  rows.Clientes.push({ Cedula_NIT: ' 1001 ', Nombre_Completo: 'Otro cliente' });
  for (const lookupOnly of [true, false]) {
    assert.throws(() => context.getClient_({ document: '1001', lookupOnly }, reader), error => error.appCode === 'CLIENT_DOCUMENT_AMBIGUOUS');
  }
  rows.Clientes.pop();
}

{
  const count = 20000;
  let orderReads = 0;
  const fixture = { ...rows };
  rows.Clientes = Array.from({ length: count }, (_, index) => ({
    Cedula_NIT: String(10000000 + index),
    Nombre_Completo: index % 5 === 0 ? 'María Pérez' : 'Persona ' + String(index).padStart(5, '0'),
    Telefono: index < 45 ? '000010019999' : '0000' + index, Ciudad: 'Popayán'
  }));
  rows.Clientes.at(-1).Nombre_Completo = 'Zeta';
  rows.Ordenes_Pedido = rows.Clientes.map((client, index) => ({
    get Cedula_NIT() { orderReads++; return client.Cedula_NIT; },
    Saldo_Pendiente: index % 600, Estado: 'ACTIVA'
  }));
  const result = context.listClients_({ query: '10', limit: 8 }, reader);
  assert.equal(result.total, count);
  assert.equal(result.items.length, 8);
  assert.equal(result.items[1].balance, 5);
  assert.equal(orderReads, count, 'Una sola pasada por las OP, incluso con 20.000 coincidencias');
  const exact = context.listClients_({ query: '10019999', limit: 8, lookupOnly: true }, reader);
  assert.equal(exact.total, 46);
  assert.equal(exact.items[0].document, '10019999', 'La cédula exacta va antes que las coincidencias de teléfono');
  assert.equal(context.listClients_({ query: 'maria perez', limit: 8, lookupOnly: true }, reader).total, 4000);
  assert.equal(context.listClients_({ query: 'nadie' }, reader).total, 0);
  assert.equal(orderReads, count, 'Ni las sugerencias ni las consultas vacías recorren las OP');
  Object.assign(rows, fixture);
}
console.log('OK · Clientes: permisos, saldos, identidad y una sola pasada por 20.000 OP con 20.000 clientes');

// Exercise the real search page with synthetic API responses, including out-of-order requests.
const dom = new JSDOM(readFileSync('public/clientes.html', 'utf8'), { url: 'https://app.example.com/clientes.html?search=100' });
const { window } = dom;
window.scrollTo = () => {};
const originalFetch = globalThis.fetch;
Object.assign(globalThis, { window, document: window.document, requestAnimationFrame: callback => callback() });
const calls = [];
let releaseDetail;
let releaseList;
globalThis.fetch = async (_url, options) => {
  const { action, payload } = JSON.parse(options.body);
  calls.push({ action, payload });
  let data;
  if (action === 'CLIENTES_LISTAR') {
    if (payload.query === 'ana') await new Promise(resolve => { releaseList = resolve; });
    data = context.listClients_(payload, reader);
    if (payload.query === 'ana perez') data.total = 4000;
  } else if (action === 'CLIENTE_OBTENER') {
    if (payload.document === '1001') await new Promise(resolve => { releaseDetail = resolve; });
    data = context.getClient_({ document: payload.document === '100' ? '1001' : payload.document }, reader);
  } else assert.fail('Acción inesperada: ' + action);
  return new Response(JSON.stringify({ status: 'success', data }));
};
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail('No terminó la interacción esperada en Clientes');
}
const input = document.getElementById('clients-search-input');
const suggestions = document.getElementById('clients-suggestions');
const key = value => input.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
function search(query) {
  input.value = query;
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  key('Enter');
}
try {
  const { writeSessionSnapshot } = await import('../public/js/core/session.js');
  writeSessionSnapshot({ profile: { uid: 'test-only', email: 'test@example.test', status: 'ACTIVO', branches: ['MP'] },
    permissions: ['*'], expiresAt: new Date(Date.now() + 60000).toISOString() });
  await import('../public/js/pages/clientes.js');
  await until(() => document.querySelector('.clients-error'));
  assert.equal(calls[0].action, 'CLIENTE_OBTENER', 'Un enlace de documento no escoge el primer resultado parcial');
  assert.equal(document.querySelector('.client-name'), null, 'Nunca mostrar una ficha de otra cédula');
  document.getElementById('clients-new-search').click();
  search('ana');
  await until(() => releaseList);
  key('Escape');
  releaseList();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(suggestions.hidden, true, 'Escape descarta las respuestas todavía en curso');
  search('ana perez');
  key('Enter');
  await until(() => suggestions.children.length === 2);
  assert.equal(calls.filter(call => call.payload.query === 'ana perez').length, 1);
  assert.equal(calls.at(-1).payload.lookupOnly, true);
  assert.match(document.getElementById('clients-search-message').textContent, /4\.?000/);
  assert.equal(input.getAttribute('aria-expanded'), 'true');
  assert.equal(document.querySelector('.client-name'), null, 'Un nombre repetido exige elegir la ficha');
  key('ArrowUp');
  assert.equal(suggestions.lastElementChild.getAttribute('aria-selected'), 'true');
  assert.equal(input.getAttribute('aria-activedescendant'), suggestions.lastElementChild.id);
  key('Enter');
  await until(() => releaseDetail);
  document.getElementById('clients-new-search').click();
  search('2002');
  await until(() => document.querySelector('.client-id')?.textContent === '2002');
  releaseDetail();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.querySelector('.client-id').textContent, '2002', 'Una ficha anterior no reemplaza a la actual');
  assert.equal(document.activeElement, document.querySelector('.client-name'));
  console.log('OK · Clientes: homónimos, teclado, consulta compartida y respuestas demoradas');
} finally {
  globalThis.fetch = originalFetch;
  window.close();
}
