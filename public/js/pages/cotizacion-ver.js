import { itemIcon } from '../core/furniture-category.js?v=venta-1';
import { sandboxLink, bindSandboxBanner, currentSandboxId } from '../core/order-sandbox-context.js';
import { apiRequest } from '../core/api.js?v=runtime-1';
import { guardStandalonePage } from '../core/page-guard.js';
import { escapeHtml } from '../core/format.js';
import { finishQuoteDocuments } from '../core/quote-media.js?v=quote-real-1';
import { hasPermission } from '../core/permissions.js';
import { quoteOrderPath } from '../core/quote-to-order.js';

const money = value => new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(Number(value)||0);
const params = new URLSearchParams(location.search);
const number = String(params.get('cot') || '').trim();

function itemMarkup(item){
  const facts=[item.category,item.fabric,item.wood].filter(Boolean).join(' · ');
  return `<article class="qv-item"><img class="qv-picture" src="${itemIcon(item)}" alt="" width="58" height="58"><div><h3>${escapeHtml(item.description||'Mueble')}</h3><p>${escapeHtml([`${item.quantity} × ${money(item.unitValue)}`,facts,item.specifications].filter(Boolean).join(' · '))}</p></div><strong class="qv-item-price">${escapeHtml(money(item.subtotal))}</strong></article>`;
}

async function resumePdf(button, session) {
  const message = document.getElementById('qv-message');
  button.disabled = true;
  message.textContent = 'Comprobando el archivo de esta cotización…';
  try {
    await finishQuoteDocuments(number, [], apiRequest, text => { message.textContent = text; });
    const response = await apiRequest('COTIZACION_OBTENER', { number });
    if (response.data?.number !== number || !response.data.documents?.complete) throw new Error('Falta confirmar el PDF. Vuelve a consultar esta misma cotización.');
    render(response.data, session);
  } catch (error) {
    message.textContent = error.message || 'No se pudo completar el PDF. Conserva esta cotización y vuelve a intentarlo.';
  } finally { button.disabled = false; }
}

async function openPdf(){
  const button=document.getElementById('qv-open-pdf');
  if(button) button.disabled=true;
  const message = document.getElementById('qv-message');
  message.textContent = 'Abriendo el PDF de ' + number + '…';
  const popup=window.open('about:blank','_blank'); if(popup) popup.opener=null;
  try{
    const response=await apiRequest('COTIZACION_PDF_LEER',{number},{timeoutMs:90000});
    if(response.data?.mime!=='application/pdf'||typeof response.data.base64!=='string') throw new Error('No se recibió un PDF válido.');
    const bytes=Uint8Array.from(atob(response.data.base64),c=>c.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    if(popup) popup.location.replace(url); else { const a=document.createElement('a'); a.href=url; a.download=response.data.name||`${number}.pdf`; a.click(); }
    message.textContent = popup ? 'El PDF se abrió en otra pestaña.' : 'PDF descargado.';
    setTimeout(()=>URL.revokeObjectURL(url),120000);
  }catch(error){ popup?.close(); document.getElementById('qv-message').textContent=error.message||'No se pudo abrir el PDF.'; }
  finally{ if(button) button.disabled=false; }
}

function render(data,session){
  const app=document.getElementById('quote-view-app');
  const c=data.clientDetail||{};
  const items=Array.isArray(data.items)?data.items:[];
  const docs=data.documents||{complete:false,files:[]};
  const canIssue = hasPermission(session, 'cotizaciones.create');
  const missingPhoto = docs.files?.some(file => file.type === 'FOTO' && !file.ready);
  const canResume = !docs.complete && !missingPhoto && docs.files?.some(file => file.type === 'COTIZACION')
    && canIssue && (hasPermission(session, 'cotizaciones.update.all') || session.profile.uid === data.createdBy);
  const orderPath = quoteOrderPath(data, session);
  const date = new Date(data.date);
  const issued = Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('es-CO',{dateStyle:'medium',timeZone:'America/Bogota'}).format(date) : '';
  app.innerHTML=`<div class="qv-shell">
    <header class="qv-header">
      <a class="qv-back" href="/cotizaciones.html" aria-label="Volver a cotizaciones"><img src="/assets/icons/arrow-left.svg" alt="" width="20" height="20"></a>
      <div class="qv-title"><img src="/assets/brand/maderarte-logo-2026.webp" alt=""><h1>Cotización</h1></div>
      ${canIssue && !currentSandboxId() ? '<a class="qv-action" href="/cotizacion.html?nueva=1">Nueva cotización</a>' : ''}
    </header>
    <section class="qv-card qv-hero">
      <div>
        <p class="qv-eyebrow">${escapeHtml(data.number)}</p>
        <h2 class="qv-number">${escapeHtml(data.client || c.name || 'Propuesta comercial')}</h2>
        <p class="qv-meta">${escapeHtml([data.branch,issued].filter(Boolean).join(' · '))}</p>
      </div>
      <div class="qv-total"><small>Total cotizado</small><strong>${escapeHtml(money(data.total))}</strong></div>
      <div class="qv-next">
        <span class="qv-status ${docs.complete?'':'pending'}">${docs.complete?'PDF confirmado':'PDF pendiente'}</span>
        <span class="qv-state">${escapeHtml(data.convertedOrder ? 'Convertida en pedido' : data.status || 'ACTIVA')}</span>
        <div class="qv-actions">
          ${data.convertedOrder ? `<a class="qv-action qv-action-primary" href="/orden.html?op=${encodeURIComponent(data.convertedOrder)}">Ver OP ${escapeHtml(data.convertedOrder)}</a>` : ''}
          ${orderPath ? `<a class="qv-action qv-action-primary" href="${escapeHtml(orderPath)}">Preparar orden de pedido</a>` : ''}
          ${docs.complete ? '<button class="qv-action" id="qv-open-pdf" type="button">Abrir PDF</button>' : ''}
          ${canResume ? '<button class="qv-action qv-action-primary" id="qv-resume" type="button">Completar PDF</button>' : ''}
          ${!docs.complete ? '<button class="qv-action" id="qv-refresh" type="button">Actualizar estado</button>' : ''}
        </div>
        <p id="qv-message" class="qv-meta" role="status">${docs.complete ? '' : missingPhoto
          ? 'Faltan fotos. Vuelve a la pestaña donde emitiste la cotización y pulsa «Completar archivo».'
          : 'La cotización ya tiene número. Completa el PDF sin volver a emitirla.'}</p>
      </div>
    </section>
    <section class="qv-card"><h2 class="qv-section-title">Muebles cotizados</h2><div class="qv-items">${items.map(itemMarkup).join('')}</div></section>
    <details class="qv-card qv-contact"><summary>Datos de contacto</summary><div class="qv-grid"><div class="qv-field"><small>Nombre</small><strong>${escapeHtml(data.client||c.name||'—')}</strong></div><div class="qv-field"><small>Cédula / NIT</small><strong>${escapeHtml(data.document||c.document||'—')}</strong></div><div class="qv-field"><small>Teléfono</small><strong>${escapeHtml(data.phone||c.phone||'—')}</strong></div><div class="qv-field"><small>Correo</small><strong>${escapeHtml(c.email||'—')}</strong></div><div class="qv-field"><small>Ciudad</small><strong>${escapeHtml(c.city||'—')}</strong></div><div class="qv-field"><small>Dirección</small><strong>${escapeHtml(c.address||data.address||'—')}</strong></div></div></details>
    <section class="qv-card"><h2 class="qv-section-title">Resumen</h2><div class="qv-finance"><div><span>Subtotal</span><strong>${escapeHtml(money(data.subtotal))}</strong></div><div><span>Descuento</span><strong>${escapeHtml(money(data.discount))}</strong></div><div><span>Total</span><strong>${escapeHtml(money(data.total))}</strong></div></div>${data.observations?`<p class="qv-note">${escapeHtml(data.observations)}</p>`:''}</section>
  </div>`;
  app.hidden=false;
  document.getElementById('qv-resume')?.addEventListener('click', event => void resumePdf(event.currentTarget, session));
  document.getElementById('qv-refresh')?.addEventListener('click', () => window.location.reload());
  app.querySelectorAll('a[href^="/"]').forEach(link=>{link.href=sandboxLink(link.getAttribute('href'));});
  bindSandboxBanner(app);
  document.getElementById('qv-open-pdf')?.addEventListener('click',openPdf);
}

function renderError(error){
  const app=document.getElementById('quote-view-app'); app.hidden=false;
  app.innerHTML=`<div class="qv-shell"><section class="qv-card qv-error"><h2>No pude abrir esta cotización</h2><p>${escapeHtml(error.message||'Revisa el número e inténtalo nuevamente.')}</p><a class="qv-action" href="/cotizaciones.html">Volver a seguimiento</a></section></div>`;
}

guardStandalonePage({permission:'cotizaciones.read',async render({session}){
  if(!number){renderError(new Error('Falta el número de cotización.'));return;}
  const app = document.getElementById('quote-view-app');
  app.hidden = false;
  app.innerHTML = '<div class="qv-shell"><p class="qv-card" role="status">Abriendo la cotización…</p></div>';
  try {
    const response = await apiRequest('COTIZACION_OBTENER', { number });
    if (response.data?.number !== number) throw new Error('No se pudo confirmar el número de la cotización.');
    render(response.data, session);
  } catch (error) { renderError(error); }
}});

