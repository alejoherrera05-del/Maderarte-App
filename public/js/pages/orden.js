import { bindOrderAdjustments } from '../core/order-adjustments.js?v=warranty-case-1';
import { bindProductionTracking } from '../core/production-tracking.js?v=runtime-1';
import { renderWorkbench, bindWorkbench } from '../core/order-workbench.js?v=op-resumen-2';
import { bindProductJourney } from '../core/product-journey.js?v=warranty-case-1';
import { hasPermission } from '../core/permissions.js';
import { bindSandboxBanner, sandboxLink } from '../core/order-sandbox-context.js';
import { bindOrderDocuments } from './orden-documentos.js?v=production-actions-1';
import { apiRequest } from '../core/api.js?v=runtime-1';
import { previewApiData } from '../core/auth.js';
import { date, dateTime, escapeHtml, humanizeCode, money, safeExternalUrl, text } from '../core/format.js';
import { withPreview } from '../core/config.js';
import { guardStandalonePage } from '../core/page-guard.js';

const number = new URL(window.location.href).searchParams.get('op') || '';
const sections = ['muebles', 'cliente', 'abonos', 'remisiones', 'documentos'];

function link(url, label) {
  const safe = safeExternalUrl(url);
  return safe ? `<a class="od-link" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer"><span><strong>${escapeHtml(label)}</strong><span>Abrir documento</span></span><span class="od-link-arrow">↗</span></a>` : '';
}

function kv(label, value) {
  return `<div class="od-kv-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(text(value))}</strong></div>`;
}

function loading() {
  return `<div class="od-loading"><div><div class="od-spinner"></div><strong>Abriendo expediente</strong></div></div>`;
}

function empty(message) {
  return `<div class="od-loading"><div><strong>${escapeHtml(message)}</strong><p><a href="${escapeHtml(sandboxLink(withPreview('/ordenes.html')))}">Buscar otra orden</a></p></div></div>`;
}

function operationLink(path, label) {
  return `<a class="ow-operation" href="${escapeHtml(sandboxLink(path))}">${escapeHtml(label)}</a>`;
}

function renderSummary(order, payPath, dispatchPath, hasAdjustments) {
  const total = Number(order.total);
  const paid = Number(order.paid);
  const credit = order.credit > 0;
  const showProgress = total > 0 && Number.isFinite(paid) && order.status !== 'ANULADA';
  const percent = showProgress ? Math.min(100, Math.max(0, paid / total * 100)) : 0;
  const progressText = percent > 0 && percent < 1 ? '<1%' :
    percent > 99 && percent < 100 ? '>99%' : Math.round(percent) + '%';
  const status = [date(order.date), order.city, order.status && humanizeCode(order.status)].filter(Boolean);
  const shortcut = (path, section, icon, label, detail) => path ? `
    <a data-shortcut="${section}" href="${escapeHtml(sandboxLink(path))}" title="${detail}">
      <img src="/assets/icons/${icon}.svg" alt="">${label}
    </a>` : '';
  return `<section class="ow-summary od-hero" aria-labelledby="ow-name">
    <div class="ow-identity">
      <div class="ow-order-id">${escapeHtml(order.number || number)}</div>
      <h1 id="ow-name">${escapeHtml(order.client || 'Cliente sin nombre')}</h1>
      <div class="ow-order-meta">${escapeHtml(status.join(' · '))}</div>
    </div>
    <div class="ow-amounts">
      <div class="ow-due"><span>${credit ? 'Saldo a favor' : 'Saldo pendiente'}</span>
        <strong>${escapeHtml(money(credit ? order.credit : order.balance))}</strong></div>
      ${showProgress ? `<progress aria-label="Porcentaje abonado" value="${percent}" max="100"></progress>` : ''}
      <div class="ow-paid">
        <span>${hasAdjustments ? 'Abono neto' : 'Abonado'} <b>${escapeHtml(money(order.paid))}</b>${showProgress ? ' · ' + escapeHtml(progressText) : ''}</span>
        <span>Total <b>${escapeHtml(money(order.total))}</b></span>
      </div>
    </div>
    <div class="ow-actions">${shortcut(payPath,'abonos','wallet','Abonar','Registrar abono')}${shortcut(dispatchPath,'remisiones','truck','Remitir','Preparar remisión')}</div>
  </section>`;
}

function renderSections(items, payments, remissions, canReadPayments, canReadRemissions) {
  const tabs = [
    ['Muebles', 'stack', items.length],
    ['Cliente', 'user-circle'],
    canReadPayments && ['Abonos', 'wallet', payments.length],
    canReadRemissions && ['Remisiones', 'truck', remissions.length, 'Salidas'],
    ['Documentos', 'folder-open', null, 'Archivo']
  ];
  return `<nav class="ow-order-tabs" aria-label="Secciones de la orden">${tabs.map((tab, i) => {
    if (!tab) return '';
    const [label, icon, count, shortLabel] = tab;
    const counter = count ? ` data-count="${count}"` : '';
    const compact = shortLabel ? ` data-compact="${shortLabel}"` : '';
    return `<button type="button" data-order-section="${i}" aria-pressed="${i === 0}"${counter}${compact} aria-label="${label}${count ? ' (' + count + ')' : ''}"><img src="/assets/icons/${icon}.svg" alt=""><span>${label}</span></button>`;
  }).join('')}</nav>`;
}

function renderPayments(payments) {
  if (!payments.length) return '<div class="od-empty">Todavía no hay abonos asociados a esta OP.</div>';
  return `<div class="od-timeline">${[...payments].reverse().map(payment => `<article class="od-timeline-row">
    <span class="od-money-pill">${escapeHtml(money(payment.value))}</span>
    <span class="od-timeline-copy"><strong>${escapeHtml(payment.number || 'Abono')} · ${escapeHtml(humanizeCode(payment.method || 'PAGO'))}</strong>
    <span>${escapeHtml(dateTime(payment.date))}</span>
    ${Number.isFinite(payment.newBalance) ? `<span>Saldo tras el abono ${escapeHtml(money(payment.newBalance))}</span>` : ''}
    ${payment.comment || payment.reference ? `<span>${escapeHtml(payment.comment || payment.reference)}</span>` : ''}</span>
    ${payment.number ? operationLink('/abono.html?recibo=' + encodeURIComponent(payment.number) + '&from=abonos', 'Ver recibo') : link(payment.pdfUrl, 'Recibo')}</article>`).join('')}</div>`;
}

function renderRemissions(items) {
  if (!items.length) return '<div class="od-empty">No hay remisiones asociadas.</div>';
  return `<div class="od-timeline">${[...items].reverse().map(item => `<article class="od-timeline-row ow-remission-row">
    <span class="od-timeline-copy"><strong>${escapeHtml(item.number || 'Remisión')}</strong><span>${escapeHtml(dateTime(item.date))} · ${escapeHtml(item.dispatcher ? 'Despacha ' + item.dispatcher : 'Salida del almacén')}</span>
    ${item.receiver ? `<span>Recibe ${escapeHtml(item.receiver)}</span>` : ''}</span>
    ${item.number ? operationLink('/remision.html?remision=' + encodeURIComponent(item.number) + '&from=remisiones', 'Ver remisión') : link(item.pdfUrl, 'Remisión')}</article>`).join('')}</div>`;
}

function renderDocuments(items) {
  const links = items.map(item => link(item.url, item.name || item.type || 'Documento')).filter(Boolean).join('');
  return links || '<div class="od-empty">No hay documentos adicionales.</div>';
}

function renderOrder(data, session) {
  const order = data.order || {};
  const items = Array.isArray(data.items) ? data.items : [];
  const payments = Array.isArray(data.payments) ? data.payments : [];
  const remissions = Array.isArray(data.remissions) ? data.remissions : [];
  const documents = Array.isArray(data.documents) ? data.documents : [];
  const active = ['CONFIRMADA', 'EN_PROCESO'].includes(order.status);
  const canReadPayments = hasPermission(session, 'abonos.read');
  const canReadRemissions = hasPermission(session, 'remisiones.read');
  const canPay = active && order.balance > 0 && canReadPayments && hasPermission(session, 'abonos.create');
  const pending = items.reduce((sum, item) => sum + (item.pending || 0), 0);
  const canDispatch = active && pending > 0 && canReadRemissions && hasPermission(session, 'remisiones.create');
  const op = encodeURIComponent(order.number || number);
  const payPath = canPay && '/abono.html?op=' + op + '&from=abonos';
  const dispatchPath = canDispatch && '/remision.html?op=' + op + '&from=remisiones';
  const primaryLinks = [link(order.pdfUrl, data.adjustments?.length ? 'OP original · consultar ajustes' : 'Orden de pedido'), link(order.clientFolderUrl, 'Carpeta del cliente'), link(order.orderFolderUrl, 'Carpeta de la OP')].filter(Boolean).join('');
  const quoteLink = order.quoteOrigin ? `<a class="od-link" href="${escapeHtml(sandboxLink('/cotizacion-ver.html?cot=' + encodeURIComponent(order.quoteOrigin)))}"><span><strong>Cotización de origen ${escapeHtml(order.quoteOrigin)}</strong><span>Abrir propuesta</span></span><span class="od-link-arrow">↗</span></a>` : '';
  return `<header class="od-header"><div class="od-header-inner"><a class="od-round" href="${escapeHtml(new URLSearchParams(window.location.search).get('from') === 'produccion' ? sandboxLink('/produccion.html') : withPreview('/ordenes.html'))}" aria-label="Volver al listado"><img src="/assets/icons/arrow-left.svg" alt="" aria-hidden="true"></a><div class="ow-header-brand"><img src="/assets/brand/maderarte-logo-2026.webp" alt=""><img src="/assets/brand/maderarte-wordmark-algerian.png" alt="Maderarte"><span>Orden de pedido</span></div><a class="od-round" href="${escapeHtml(withPreview('/index.html'))}" aria-label="Ir al inicio"><img src="/assets/icons/house.svg" alt="" aria-hidden="true"></a></div></header>
  <main class="od-shell">
    ${renderSummary(order, payPath, dispatchPath, data.adjustments?.length)}
    ${renderSections(items, payments, remissions, canReadPayments, canReadRemissions)}
    ${renderWorkbench(items,order,session)}
    <div class="od-layout ow-support" hidden><div class="od-stack">
    <section class="od-card" data-history="cliente"><details class="order-disclosure"><summary><span>Cliente y acuerdos</span><img src="/assets/icons/caret-down.svg" alt=""></summary><div class="od-kv">${kv('Cliente', order.client)}${kv('Cédula o NIT', order.document)}${kv('Teléfono', order.phone)}${order.alternatePhone ? kv('Segundo teléfono', order.alternatePhone) : ''}${kv('Correo', order.email)}${kv('Ciudad', order.city)}${kv('Dirección de entrega', order.address)}${order.deliveryDate ? kv('Entrega estimada', date(order.deliveryDate)) : ''}${kv('Responsable', order.owner)}${kv('Observaciones', order.notes)}</div></details></section>
    <section class="od-card ow-history" data-history="abonos">${canReadPayments ? `<div class="od-card-head"><div><h2>Historial de abonos · ${payments.length}</h2>
      <p>Total ${escapeHtml(money(order.total))} · Abonado ${escapeHtml(money(order.paid))}</p></div>
      ${payPath ? operationLink(payPath, 'Registrar abono') : ''}</div>${renderPayments(payments)}` : ''}</section>
    <section class="od-card ow-history" data-history="remisiones">${canReadRemissions ? `<div class="od-card-head"><div><h2>Remisiones · ${remissions.length}</h2>
      <p>${active ? (pending === 1 ? '1 unidad pendiente de despacho' : escapeHtml(pending) + ' unidades pendientes de despacho') : escapeHtml(humanizeCode(order.status))}</p></div>
      ${dispatchPath ? operationLink(dispatchPath, 'Preparar remisión') : ''}</div>${renderRemissions(remissions)}` : ''}</section></div>
    <aside class="od-stack" data-history="documentos"><section class="od-card"><div class="od-card-head"><h2>Documentos vinculados</h2></div>${quoteLink}${primaryLinks}${!quoteLink && !primaryLinks && !documents.length && data.mediaWorkflow !== 1 ? '<div class="od-empty">Sin archivos todavía.</div>' : ''}${documents.length ? `<details class="order-disclosure order-other-docs"><summary>Otros documentos (${documents.length})</summary>${renderDocuments(documents)}</details>` : ''}</section><div class="order-brand-signature"><img src="/assets/brand/maddy-by-maderarte.svg" alt="Maddy by Maderarte"></div></aside></div>
  </main>`;
}

guardStandalonePage({
  permission: 'ordenes.read',
  async render({ session }) {
    const root = document.getElementById('order-app');
    root.innerHTML = loading();
    root.hidden = false;
    if (!number) {
      root.innerHTML = empty('Falta el número de la orden.');
      return;
    }
    try {
      const response = previewApiData('ORDEN_OBTENER') || await apiRequest('ORDEN_OBTENER', { number });
      if (!response.data) {
        root.innerHTML = empty(`No existe la orden ${number} en la base actual.`);
        return;
      }
      root.innerHTML = renderOrder(response.data, session);
      bindSandboxBanner(root); bindOrderAdjustments(root,response.data,session);
      bindProductJourney(root,response.data,session);
      bindWorkbench(root,response.data,session); void bindProductionTracking(root,response.data,session);
      const support=root.querySelector('.ow-support'), workbench=root.querySelector('.ow-workbench');
      const actions = root.querySelector('.ow-actions');
      const adjustments = root.querySelector('.aj-entry');
      if (adjustments) {
        const original = adjustments.textContent;
        adjustments.title = original;
        adjustments.setAttribute('aria-label', original);
        adjustments.innerHTML = '<img src="/assets/icons/sliders-horizontal.svg" alt="">Ajustes';
        actions.append(adjustments);
      }
      const tabs = [...root.querySelectorAll('[data-order-section]')];
      function selectSection(button) {
        const index=Number(button.dataset.orderSection);
        tabs.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
        workbench.hidden=index!==0;support.hidden=index===0;
        const section = sections[index];
        support.querySelector('.od-stack').hidden = section === 'documentos';
        support.querySelectorAll('[data-history]').forEach(panel => {
          panel.hidden = panel.dataset.history !== section;
          const details = panel.querySelector('details.order-disclosure:not(.order-other-docs)');
          if (details) details.open = !panel.hidden;
        });
        // Each history already includes its own context-aware action.
        actions.querySelectorAll('[data-shortcut]').forEach(link => {
          link.hidden = link.dataset.shortcut === section;
        });
        const url = new URL(window.location.href);
        if (index) url.searchParams.set('seccion', section);
        else url.searchParams.delete('seccion');
        window.history.replaceState(window.history.state, '', url);
      }
      tabs.forEach((button, index) => {
        button.addEventListener('click', () => selectSection(button));
        button.addEventListener('keydown', event => {
          const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
          if (target === undefined) return;
          event.preventDefault();
          const next = tabs[(target + tabs.length) % tabs.length];
          next.focus();
          selectSection(next);
        });
      });
      const requested = new URLSearchParams(window.location.search).get('seccion');
      const initial = tabs.find(button => sections[button.dataset.orderSection] === requested);
      if (initial) selectSection(initial);
      if (response.data.mediaWorkflow === 1) void bindOrderDocuments(root, number);
    } catch (error) {
      root.innerHTML = empty(error.message || 'No fue posible abrir el expediente.');
    }
  }
});

