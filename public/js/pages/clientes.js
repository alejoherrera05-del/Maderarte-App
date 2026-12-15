import { createEntrance } from '../core/maddy-entrance.js?v=1';
import { sandboxLink } from '../core/order-sandbox-context.js';
import { quoteOrderPath } from '../core/quote-to-order.js';
import { apiRequest } from '../core/api.js?v=runtime-1';
import { previewApiData } from '../core/auth.js';
import { withPreview } from '../core/config.js';
import { guardStandalonePage } from '../core/page-guard.js';
import { date, escapeHtml, humanizeCode, initials, money, normalizeCode, safeExternalUrl } from '../core/format.js';

let entrance;
let searchSequence = 0;
const state = {
  session: null,
  suggestions: [],
  selectedIndex: -1,
  currentSearch: null,
  activeClient: null,
  searchTimer: 0
};

const app = () => document.getElementById('clients-app');
const searchInput = () => document.getElementById('clients-search-input');
const suggestionsEl = () => document.getElementById('clients-suggestions');
const messageEl = () => document.getElementById('clients-search-message');
const resultEl = () => document.getElementById('clients-result-content');

function hasPermission(permission) {
  const permissions = Array.isArray(state.session?.permissions) ? state.session.permissions : [];
  const scope = String(permission || '').split('.')[0];
  return permissions.includes('*') || permissions.includes(permission) || permissions.includes(`${scope}.*`);
}

async function confirmZeroClients() {
  if (!hasPermission('config.read')) return false;
  try {
    const response = await apiRequest('SISTEMA_ESTADO', {});
    return Number(response.data?.counts?.clients ?? -1) === 0;
  } catch {
    return false;
  }
}

async function requestClients(payload = {}) {
  const preview = previewApiData('CLIENTES_LISTAR');
  if (preview) return preview;
  try {
    return await apiRequest('CLIENTES_LISTAR', payload);
  } catch (error) {
    if (String(error?.code || '') === 'ACTION_NOT_FOUND' && await confirmZeroClients()) {
      return { status: 'success', code: 'BASE_ZERO_COMPAT', msg: 'Base comercial vacía.', data: { items: [], total: 0 }, requestId: error.requestId || '' };
    }
    throw error;
  }
}

async function requestClient(document) {
  const preview = previewApiData('CLIENTE_OBTENER');
  if (preview) return preview;
  try {
    return await apiRequest('CLIENTE_OBTENER', { document });
  } catch (error) {
    if (String(error?.code || '') === 'ACTION_NOT_FOUND' && await confirmZeroClients()) {
      return { status: 'success', code: 'BASE_ZERO_COMPAT', msg: 'Base comercial vacía.', data: null, requestId: error.requestId || '' };
    }
    throw error;
  }
}

function setMessage(message = '', isError = false) {
  const element = messageEl();
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('is-error', Boolean(isError));
}

function hideSuggestions() {
  const element = suggestionsEl();
  if (!element) return;
  element.hidden = true;
  element.innerHTML = '';
  state.suggestions = [];
  state.selectedIndex = -1;
  searchInput().setAttribute('aria-expanded', 'false');
  searchInput().removeAttribute('aria-activedescendant');
}

function cancelSearch() {
  ++searchSequence;
  window.clearTimeout(state.searchTimer);
  state.currentSearch = null;
  searchInput().setAttribute('aria-busy', 'false');
  hideSuggestions();
  setMessage('');
}

function suggestionMarkup(item, index) {
  const id = [item.documentType, item.document].filter(Boolean).join(' ');
  const contact = [item.phone, item.city, item.status === 'INACTIVO' ? 'Inactivo' : ''].filter(Boolean).join(' · ');
  return `<button class="clients-suggestion" id="clients-option-${index}" type="button" role="option" tabindex="-1" aria-selected="false" data-client-document="${escapeHtml(item.document)}">
    <span class="clients-suggestion-avatar" aria-hidden="true">${escapeHtml(initials(item.name))}</span>
    <span class="clients-suggestion-copy"><strong>${escapeHtml(item.name || 'Sin nombre')}</strong>
      <span class="clients-suggestion-details"><b>${escapeHtml(id)}</b>${contact ? `<span>${escapeHtml(contact)}</span>` : ''}</span>
    </span>
    <span class="clients-suggestion-chevron" aria-hidden="true">›</span>
  </button>`;
}

function renderSuggestions(items) {
  const element = suggestionsEl();
  hideSuggestions();
  state.suggestions = items;
  element.innerHTML = items.map(suggestionMarkup).join('');
  element.hidden = false;
  searchInput().setAttribute('aria-expanded', 'true');
  element.querySelectorAll('[data-client-document]').forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => loadClient(button.dataset.clientDocument));
  });
}

function moveSelection(step) {
  const count = state.suggestions.length;
  const active = state.selectedIndex;
  state.selectedIndex = active < 0 ? (step > 0 ? 0 : count - 1) : (active + step + count) % count;
  const options = suggestionsEl().children;
  for (let i = 0; i < options.length; i++) options[i].setAttribute('aria-selected', String(i === state.selectedIndex));
  const option = options[state.selectedIndex];
  searchInput().setAttribute('aria-activedescendant', option.id);
  option.scrollIntoView?.({ block: 'nearest' });
}

const documentKey = value => String(value || '').trim().toUpperCase();

async function updateSuggestions(submit = false) {
  window.clearTimeout(state.searchTimer);
  const ticket = ++searchSequence;
  const query = searchInput()?.value.trim() || '';
  if (query.length < 2) {
    hideSuggestions();
    setMessage(submit ? 'Escribe al menos dos caracteres.' : '', submit);
    return;
  }
  searchInput().setAttribute('aria-busy', 'true');
  setMessage('Buscando…');
  try {
    // Enter and the debounce share one request, only while this search is on screen.
    if (state.currentSearch?.query !== query) {
      state.currentSearch = { query, response: requestClients({ query, limit: 8, lookupOnly: true }) };
    }
    const response = await state.currentSearch.response;
    if (ticket !== searchSequence) return;
    const rows = response.data?.items;
    const items = Array.isArray(rows) ? rows.filter(item => documentKey(item?.document)) : [];
    if (!items.length) {
      hideSuggestions();
      setMessage('Sin coincidencias. Prueba con el nombre, la cédula o el teléfono.');
      return;
    }
    const exact = items.filter(item => documentKey(item.document) === documentKey(query));
    if (submit && exact.length === 1) {
      await loadClient(exact[0].document);
      return;
    }
    renderSuggestions(items);
    const total = Number(response.data?.total) || items.length;
    if (total > items.length) setMessage(`Mostrando ${items.length} de ${total.toLocaleString('es-CO')}. Escribe más o busca por documento.`);
    else setMessage(`${items.length} ${items.length === 1 ? 'coincidencia' : 'coincidencias'}. Verifica el documento y elige un cliente.`);
  } catch (error) {
    if (ticket !== searchSequence) return;
    state.currentSearch = null;
    hideSuggestions();
    setMessage(error.message || 'No fue posible consultar clientes.', true);
  } finally {
    if (ticket === searchSequence) searchInput().setAttribute('aria-busy', 'false');
  }
}

function statusClass(status) {
  const code = normalizeCode(status);
  if (['ANULADA', 'ANULADO', 'INACTIVO'].includes(code)) return 'is-danger';
  if (['PENDIENTE', 'EN_PROCESO', 'BORRADOR'].includes(code)) return 'is-warning';
  if (['COMPLETADA', 'COMPLETADO', 'CONVERTIDA'].includes(code)) return 'is-neutral';
  return '';
}

function paymentRows(payments) {
  if (!payments.length) return '<div class="client-empty-history">Todavía no hay abonos registrados para esta orden.</div>';
  const total = payments.reduce((sum, payment) => sum + Number(payment.value || 0), 0);
  return `${payments.map(payment => {
    const pdf = safeExternalUrl(payment.pdfUrl);
    const content = `<span class="client-payment-left"><span class="client-payment-icon">$</span><span class="client-payment-name">${escapeHtml(payment.number || humanizeCode(payment.method) || 'Abono')}</span></span><span class="client-payment-date">${escapeHtml(date(payment.date))}</span><strong class="client-payment-amount">${escapeHtml(money(payment.value))}</strong>`;
    return pdf ? `<a class="client-payment-row" href="${escapeHtml(pdf)}" target="_blank" rel="noopener noreferrer">${content}</a>` : `<div class="client-payment-row">${content}</div>`;
  }).join('')}<div class="client-payment-total"><span>Total recibido en estos abonos</span><strong>${escapeHtml(money(total))}</strong></div>`;
}

function orderMarkup(order, allPayments, index) {
  const payments = allPayments.filter(payment => String(payment.orderNumber || '') === String(order.number || ''));
  const total = Number(order.total || 0);
  const paid = Number(order.paid || 0);
  const balance = Number(order.balance || 0);
  const cancelled = normalizeCode(order.status) === "ANULADA";
  const credit = cancelled ? 0 : Math.max(0, Number(order.credit ?? (paid - total)));
  const progress = total > 0 ? Math.max(0, Math.min(100, (paid / total) * 100)) : 0;
  const historyId = `client-order-history-${index}`;
  const description = order.description || order.notes || 'Orden de pedido Maderarte';
  const orderUrl = withPreview(`/orden.html?op=${encodeURIComponent(order.number || '')}`);

  return `<article class="clients-card client-order">
    <div class="client-doc-head">
      <strong class="client-doc-code">${escapeHtml(order.number || 'OP')}</strong>
      <div class="client-doc-head-right"><span class="client-status ${statusClass(order.status)}">${escapeHtml(humanizeCode(order.status || 'ACTIVA'))}</span></div>
    </div>
    <div class="client-order-layout">
      <div><p class="client-order-desc">${escapeHtml(description)}</p><p class="client-doc-date"><img src="/assets/icons/calendar-dots.svg" alt="" aria-hidden="true">${escapeHtml(date(order.date))}${order.branch ? ` · ${escapeHtml(order.branch)}` : ''}</p></div>
      <div class="client-finance">
        <div class="client-finance-left"><div class="client-finance-label">Valor vigente</div><div class="client-total">${escapeHtml(money(total))}</div></div>
        <div>
          <div class="client-paid-head"><span>Abono neto</span><strong>${escapeHtml(money(paid))}</strong></div>
          ${!cancelled && balance > 0 ? `<div class="client-progress" aria-label="Porcentaje abonado"><span style="width:${progress.toFixed(1)}%"></span></div>` : ""}
          <div class="client-balance-label">${cancelled ? "Estado" : credit > 0 ? "Saldo a favor" : "Por pagar"}</div><div class="client-balance ${credit > 0 ? "client-credit-value" : ""}">${cancelled ? "Orden anulada" : escapeHtml(money(credit > 0 ? credit : balance))}</div>
        </div>
      </div>
    </div>
    <div class="client-doc-actions">
      <button class="client-history-toggle" type="button" aria-expanded="false" aria-controls="${historyId}" data-history-target="${historyId}" aria-label="Historial de abonos">Abonos <span class="client-history-count">${payments.length}</span><span class="client-history-chevron">⌄</span></button>
      <a class="client-view-doc" href="${escapeHtml(orderUrl)}">${credit > 0 ? "Ver saldo" : "Ver OP"}</a>
    </div>
    <div class="client-history-panel" id="${historyId}"><div class="client-history-box"><div class="client-history-title">Movimientos de esta orden</div>${paymentRows(payments)}</div></div>
  </article>`;
}

function quoteMarkup(quote) {
  const pdf = safeExternalUrl(quote.pdfUrl);
  const target = quote.convertedOrder && hasPermission('ordenes.read')
    ? `/orden.html?op=${encodeURIComponent(quote.convertedOrder)}` : quoteOrderPath(quote, state.session);
  const orderUrl = target ? sandboxLink(withPreview(target)) : '';
  const description = quote.description || quote.notes || 'Cotización Maderarte';
  return `<article class="clients-card client-quote">
    <div class="client-doc-head"><strong class="client-doc-code">${escapeHtml(quote.number || 'Cotización')}</strong><div class="client-doc-head-right"><span class="client-status ${statusClass(quote.status)}">${escapeHtml(humanizeCode(quote.status || 'BORRADOR'))}</span></div></div>
    <div class="client-quote-body">${escapeHtml(description)}<div class="client-doc-date">${escapeHtml(date(quote.date))}${quote.branch ? ` · ${escapeHtml(quote.branch)}` : ''}</div></div>
    <div class="client-quote-total"><span>Valor cotizado</span><strong>${escapeHtml(money(quote.total))}</strong></div>
    ${quote.number ? `<a class="client-quote-action" href="${escapeHtml(sandboxLink(withPreview(`/cotizacion-ver.html?cot=${encodeURIComponent(quote.number)}`)))}">Abrir cotización</a>` : ''}
    ${(pdf || orderUrl) ? `<div class="client-quote-actions">${pdf ? `<a class="client-quote-action" href="${escapeHtml(pdf)}" target="_blank" rel="noopener noreferrer">Ver PDF</a>` : ''}${orderUrl ? `<a class="client-quote-action primary" href="${escapeHtml(orderUrl)}">${quote.convertedOrder ? 'Ver OP convertida' : 'Pasar a pedido'}</a>` : ''}</div>` : ''}
  </article>`;
}

function contactHrefPhone(phone) {
  const normalized = String(phone || '').replace(/[^+\d]/g, '');
  return normalized ? `tel:${normalized}` : '';
}

function whatsappHref(phone) {
  const normalized = String(phone || '').replace(/\D/g, '');
  if (!normalized) return '';
  const international = normalized.length === 10 ? `57${normalized}` : normalized;
  return `https://wa.me/${encodeURIComponent(international)}`;
}

function renderClientDossier(data) {
  const client = data?.client || {};
  const summary = data?.summary || {};
  const orders = Array.isArray(data?.orders) ? data.orders : [];
  const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
  const payments = Array.isArray(data?.payments) ? data.payments : [];
  const phoneHref = contactHrefPhone(client.phone);
  const whatsApp = whatsappHref(client.phone);
  const email = String(client.email || '').trim();
  const activeOrders = orders.filter(order => normalizeCode(order.status) !== "ANULADA");
  const totalDue = activeOrders.reduce((sum, order) => sum + Math.max(0, Number(order.balance || 0)), 0);
  const totalCredit = activeOrders.reduce((sum, order) => sum + Math.max(0, Number(order.credit ?? (Number(order.paid || 0) - Number(order.total || 0)))), 0);
  const address = [client.address, client.city].filter(Boolean).join(' · ') || 'Sin dirección registrada';

  return `<section class="clients-card client-contact-card">
    <div class="client-identity">
      <div class="client-avatar" aria-hidden="true">${escapeHtml(initials(client.name))}</div>
      <div><h1 class="client-name">${escapeHtml(client.name || 'Cliente Maderarte')}</h1><div class="client-id-label">${escapeHtml(client.documentType || 'Identificación')}</div><div class="client-id">${escapeHtml(client.document || '—')}</div></div>
      <details class="client-extra"><summary class="client-more" aria-label="Más datos del cliente"><img src="/assets/icons/dots-three.svg" alt="" aria-hidden="true"></summary><div class="client-extra-panel"><h2>Datos del cliente</h2><dl><div><dt>Identificación</dt><dd>${escapeHtml(client.documentType || 'Documento')} · ${escapeHtml(client.document || '—')}</dd></div><div><dt>Otro teléfono</dt><dd>${escapeHtml(client.alternatePhone || 'No registrado')}</dd></div><div><dt>Sede</dt><dd>${escapeHtml(client.branch || 'No registrada')}</dd></div></dl></div></details>
    </div>

    <div class="client-contact-grid">
      <div class="client-contact-item"><span class="client-contact-icon"><img src="/assets/icons/phone.svg" alt="" aria-hidden="true"></span><span><span class="client-contact-label">Teléfono</span><span class="client-contact-value">${escapeHtml(client.phone || 'Sin teléfono')}</span></span></div>
      <div class="client-contact-item"><span class="client-contact-icon"><img src="/assets/icons/map-pin.svg" alt="" aria-hidden="true"></span><span><span class="client-contact-label">Dirección</span><span class="client-contact-value">${escapeHtml(address)}</span></span></div>
    </div>
    <div class="client-email-row"><span class="client-contact-icon"><img src="/assets/icons/envelope.svg" alt="" aria-hidden="true"></span><span>${escapeHtml(email || 'Sin correo registrado')}</span></div>

    ${(whatsApp || phoneHref || email) ? `<div class="client-contact-actions">${whatsApp ? `<a class="client-primary-contact" href="${escapeHtml(whatsApp)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : phoneHref ? `<a class="client-primary-contact" href="${escapeHtml(phoneHref)}">Llamar cliente</a>` : `<a class="client-primary-contact" href="mailto:${encodeURIComponent(email)}">Enviar correo</a>`}${phoneHref && whatsApp ? `<a class="client-secondary-contact" href="${escapeHtml(phoneHref)}">Llamar</a>` : email ? `<a class="client-secondary-contact" href="mailto:${encodeURIComponent(email)}">Correo</a>` : ''}</div>` : ''}


  </section>

  <section class="client-account" aria-label="Estado de cuenta">
    <div class="client-account-heading"><h2>Estado de cuenta</h2><span>${activeOrders.length} ${activeOrders.length === 1 ? "OP vigente" : "OP vigentes"}</span></div>
    <div class="client-account-values"><div><span>Por pagar</span><strong data-total-due>${escapeHtml(money(totalDue))}</strong></div><div class="client-credit-card"><span>Saldo a favor</span><strong data-total-credit>${escapeHtml(money(totalCredit))}</strong></div></div>
    ${totalCredit > 0 ? '<p>El saldo permanece en su OP de origen hasta que registres su uso o devolución.</p>' : ''}
  </section>

  <div class="client-tabs" role="tablist" aria-label="Historial del cliente"><button class="client-tab is-active" type="button" role="tab" aria-selected="true" data-client-tab="orders">Órdenes <span class="client-tab-count">${orders.length}</span></button><button class="client-tab" type="button" role="tab" aria-selected="false" data-client-tab="quotes">Cotizaciones <span class="client-tab-count">${quotes.length}</span></button></div>
  <section class="client-panel is-active" data-client-panel="orders">${orders.length ? orders.map((order, index) => orderMarkup(order, payments, index)).join('') : '<div class="client-empty-panel">Este cliente todavía no tiene órdenes de pedido.</div>'}</section>
  <section class="client-panel" data-client-panel="quotes">${quotes.length ? quotes.map(quoteMarkup).join('') : '<div class="client-empty-panel">Este cliente todavía no tiene cotizaciones.</div>'}</section>`;
}

function renderLoading() {
  const element = resultEl();
  if (!element) return;
  element.innerHTML = '<div class="clients-loading"><img src="/assets/icons/magnifying-glass.svg" alt="" aria-hidden="true"><p>Consultando el expediente del cliente…</p></div>';
}

function renderNotFound() {
  const element = resultEl();
  if (!element) return;
  element.innerHTML = '<div class="clients-not-found"><img src="/assets/icons/magnifying-glass.svg" alt="" aria-hidden="true"><h2>Cliente no encontrado</h2><p>Revisa la identificación o el nombre e intenta una nueva búsqueda.</p></div>';
}

function renderError(error) {
  const element = resultEl();
  if (!element) return;
  const code = String(error?.code || '');
  const deploymentMessage = code === 'ACTION_NOT_FOUND'
    ? 'La interfaz de Clientes está lista, pero el Cerebro publicado aún no tiene desplegadas las rutas de lectura de esta etapa.'
    : (error?.message || 'No fue posible consultar el cliente.');
  element.innerHTML = `<div class="clients-error"><h2>No pudimos abrir el expediente</h2><p>${escapeHtml(deploymentMessage)}</p>${error?.requestId ? `<p>Referencia: ${escapeHtml(error.requestId)}</p>` : ''}</div>`;
}

function bindDossierInteractions() {
  const extra = document.querySelector(".client-extra");
  extra?.addEventListener("keydown", event => { if (event.key === "Escape") { extra.open = false; extra.querySelector("summary").focus(); } });
  document.querySelectorAll('[data-client-tab]').forEach(button => {
    button.addEventListener('click', () => {
      const tab = button.dataset.clientTab;
      document.querySelectorAll('[data-client-tab]').forEach(other => {
        const active = other === button;
        other.classList.toggle('is-active', active);
        other.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('[data-client-panel]').forEach(panel => panel.classList.toggle('is-active', panel.dataset.clientPanel === tab));
    });
  });

  document.querySelectorAll('[data-history-target]').forEach(button => {
    button.addEventListener('click', () => {
      const panel = document.getElementById(button.dataset.historyTarget);
      if (!panel) return;
      const open = !panel.classList.contains('is-open');
      panel.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', String(open));
    });
  });
}

function openResults(document) {
  cancelSearch();
  app()?.classList.add('is-results');
  entrance?.open();
  const url = new URL(window.location.href);
  url.searchParams.set('search', document);
  window.history.replaceState({}, '', `${url.pathname}${url.search}`);
}

function returnToSearch({ clear = true } = {}) {
  cancelSearch();
  app()?.classList.remove('is-results');
  state.activeClient = null;
  if (clear && searchInput()) searchInput().value = '';
  entrance?.close();
  const url = new URL(window.location.href);
  url.searchParams.delete('search');
  window.history.replaceState({}, '', `${url.pathname}${url.search}`);
  if (resultEl()) resultEl().innerHTML = '';
  searchInput()?.focus({ preventScroll: true });
}

async function loadClient(document) {
  const normalized = String(document || '').trim();
  if (!normalized) return;
  if (state.suggestions.filter(item => documentKey(item.document) === documentKey(normalized)).length > 1) {
    setMessage('Hay varias fichas con esta identificación. Revisa el duplicado antes de continuar.', true);
    return;
  }
  openResults(normalized);
  const ticket = searchSequence;
  renderLoading();
  try {
    const response = await requestClient(normalized);
    if (ticket !== searchSequence) return;
    if (!response.data?.client) {
      renderNotFound();
      return;
    }
    if (documentKey(response.data.client.document) !== documentKey(normalized)) {
      throw new Error('La identificación recibida no coincide con la solicitada. Vuelve a buscar el cliente.');
    }
    state.activeClient = response.data;
    resultEl().innerHTML = renderClientDossier(response.data);
    bindDossierInteractions();
    const heading = resultEl().querySelector('h1');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  } catch (error) {
    if (ticket === searchSequence) renderError(error);
  }
}

function submitSearch() {
  const selected = state.suggestions[state.selectedIndex];
  if (selected) return loadClient(selected.document);
  return updateSuggestions(true);
}

function bindSearchInteractions() {
  const form = document.getElementById('clients-search-form');
  const input = searchInput();
  input.placeholder = 'Nombre, cédula o teléfono';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-label', 'Buscar cliente por nombre, cédula o teléfono');
  input.setAttribute('aria-controls', suggestionsEl().id);
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('enterkeyhint', 'search');
  suggestionsEl().setAttribute('role', 'listbox');
  form?.addEventListener('submit', event => {
    event.preventDefault();
    submitSearch();
  });
  input?.addEventListener('input', () => {
    cancelSearch();
    if (input.value.trim().length >= 2) state.searchTimer = window.setTimeout(updateSuggestions, 230);
  });
  input?.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelSearch();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submitSearch();
    } else if (state.suggestions.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      moveSelection(event.key === 'ArrowDown' ? 1 : -1);
    }
  });
  document.addEventListener('click', event => {
    const extra = document.querySelector('.client-extra');
    if (extra?.open && !extra.contains(event.target)) extra.open = false;
    if (!app().classList.contains('is-results') && !form.contains(event.target)) cancelSearch();
  });
  document.getElementById('clients-new-search')?.addEventListener('click', () => returnToSearch());
  document.getElementById('clients-result-back')?.addEventListener('click', () => window.location.assign(withPreview('/index.html')));
}

guardStandalonePage({
  permission: 'clientes.read',
  async render({ session }) {
    state.session = session;
    const root = app();
    if (!root) return;
    root.hidden = false;
    entrance=createEntrance({cover:document.getElementById('clients-search-screen'),workflow:document.getElementById('clients-result-screen'),input:searchInput()});
    bindSearchInteractions();

    const params = new URLSearchParams(window.location.search);
    const autoSearch = params.get('search');
    if (autoSearch) {
      if (searchInput()) searchInput().value = autoSearch;
      entrance.update();
      if (/^[A-Za-z0-9.-]*\d[A-Za-z0-9.-]*$/.test(autoSearch.trim())) await loadClient(autoSearch);
      else await updateSuggestions();
    }
  }
});



