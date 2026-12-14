import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { JSDOM } from 'jsdom';

const originalFetch = globalThis.fetch;
const uid = 'synthetic-quote';
const key = 'maderarte.quote-save.v1.' + uid;
const receipt = { uid, version: 1, stage: 'confirmed', requestId: 'QT-0000000000000001', number: 'MP-COT-001', digest: 'a'.repeat(64) };
const calls = [];
const tick = () => new Promise(resolve => setImmediate(resolve));
globalThis.fetch = async (_url, options) => {
  const { action } = JSON.parse(options.body);
  calls.push(action);
  let data;
  if (action === 'COTIZACION_CAPACIDADES') data = { contractVersion: 1, enabled: true, photosReady: true, documentsReady: true };
  else if (action === 'COTIZACION_META') data = { branch: 'MP', previewNumber: 'MP-COT-002' };
  else throw Error('Solicitud inesperada ' + action);
  return new Response(JSON.stringify({ status: 'success', data }));
};

try {
  for (const query of ['', '?nueva=1']) {
    const { window } = new JSDOM(readFileSync('public/cotizacion.html', 'utf8'), { url: 'https://app.example.invalid/cotizacion.html' + query });
    Object.assign(globalThis, { window, document: window.document });
    Object.defineProperty(window, 'crypto', { value: webcrypto });
    Object.defineProperty(window.navigator, 'locks', { value: { request: async (_key, _options, fn) => fn({}) } });
    window.localStorage.setItem(key, JSON.stringify(receipt));
    const { writeSessionSnapshot } = await import('../public/js/core/session.js');
    writeSessionSnapshot({ profile: { uid, status: 'ACTIVO', email: 'qa@example.invalid', branches: ['MP'] },
      permissions: ['cotizaciones.read','cotizaciones.create'], expiresAt: new Date(Date.now() + 60000).toISOString() });
    const $ = selector => document.querySelector(selector);
    await import('../public/js/pages/cotizacion.js?scenario=' + (query ? 'new' : 'recover'));
    await tick();
    if (!query) {
      assert.equal($('#quote-branch-gate').hidden, true);
      assert.equal($('.quote-recovery').hidden, false);
      assert.match($('.quote-recovery').textContent, /MP-COT-001/);
      assert.deepEqual([...document.querySelectorAll('.quote-recovery button')].map(b => b.textContent), ['Abrir cotización', 'Nueva cotización']);
      assert.equal(calls.length, 0);
    } else {
      assert.equal(window.localStorage.getItem(key), null);
      assert.equal(window.location.search, '');
      assert.equal($('#quote-branch-gate').hidden, false);
      assert.equal($('[data-quote-branch="TP"]').disabled, true);
      assert.equal($('#quote-preview-button').disabled, true);
      $('[data-quote-branch="MP"]').click();
      await tick();
      assert.equal($('#quote-workspace').hidden, false);
      assert.equal($('#quote-submit').disabled, false);
      $('#quote-submit').click();
      assert.equal(document.activeElement, $('#quote-client-document'));
      assert.match($('#quote-form-error').textContent, /cédula/);
      for (const [field, value] of Object.entries({document:'000001',name:'QA',phone:'000001',email:'x@y',address:'QA',city:'QA'})) {
        $('#quote-client-' + field).value = value;
      }
      $('#quote-submit').click();
      assert.equal(document.activeElement, $('#quote-client-email'));
      $('#quote-client-email').value = 'N/A';
      $('#quote-submit').click();
      assert.equal(document.activeElement, $('[data-field="description"]'));
      assert.deepEqual(calls, ['COTIZACION_CAPACIDADES', 'COTIZACION_META']);
    }
    window.close();
  }
  console.log('OK · emisión anterior accesible, nueva cotización desde el detalle, permisos de sede y errores en el campo sin escritura.');
} finally {
  globalThis.fetch = originalFetch;
  globalThis.window?.close();
  delete globalThis.window;
  delete globalThis.document;
}
