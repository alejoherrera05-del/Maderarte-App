import assert from 'node:assert/strict';
import { upstreamTimeoutMs } from '../functions/api/maderarte.js';
globalThis.window = { location: { href: 'https://app.example.com/' } };
const { requestTimeoutMs } = await import('../public/js/core/api.js');
for (const action of ['ORDEN_CAPACIDADES','ORDEN_CREAR','ORDENES_LISTAR','COTIZACION_CREAR','COTIZACIONES_LISTAR','RECIBO_CUENTA','RECIBO_CREAR','REMISION_CUENTA','REMISION_CREAR','PRODUCCION_REGISTRAR','SISTEMA_ESTADO','USUARIOS_LISTAR','CLIENTE_OBTENER']) {
  assert.equal(upstreamTimeoutMs(action),90_000);
  assert.equal(requestTimeoutMs(action),120_000);
  assert.ok(requestTimeoutMs(action)>upstreamTimeoutMs(action),'the edge returns its bounded error before the browser abandons');
}
for (const action of ['AUTH_LOGIN','AUTH_SESSION_VALIDATE']) {
  assert.equal(upstreamTimeoutMs(action),60_000);
  assert.equal(requestTimeoutMs(action),75_000);
  assert.ok(requestTimeoutMs(action) > upstreamTimeoutMs(action));
  assert.equal(requestTimeoutMs(action,false,8_000),8_000);
  assert.equal(requestTimeoutMs(action,true),120_000);
  assert.equal(upstreamTimeoutMs(action,true),90_000);
}
assert.equal(upstreamTimeoutMs('PING'),20_000);
assert.equal(requestTimeoutMs('PING'),18_000);
assert.equal(upstreamTimeoutMs('PING',true),90_000);
assert.equal(requestTimeoutMs('PING',true),120_000);
assert.equal(requestTimeoutMs('RECIBO_CREAR',false,150_000),150_000);
console.log('OK · Límites de sesión y operaciones comerciales verificados en cliente y Worker.');

