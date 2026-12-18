import { itemIcon } from '../core/furniture-category.js?v=venta-1';
import {exchangeNumber,prepareExchange} from '../core/order-exchange.js';
import { sandboxDraftType, bindSandboxBanner } from '../core/order-sandbox-context.js';
import { apiRequest } from '../core/api.js?v=runtime-1';
import { APP_CONFIG, withPreview } from '../core/config.js';
import { COMPANY_PROFILE, companyBranch } from '../core/company-profile.js';
import { COMMERCIAL_DOCUMENT } from '../core/commercial-document.js?v=agreements-1';
import { openDocumentPreview, closeDocumentPreview } from './cotizacion-document-polish.js?v=quote-001';
import { previewApiData } from '../core/auth.js';
import { guardStandalonePage } from '../core/page-guard.js';
import { escapeHtml } from '../core/format.js';
import { bindClientLookup } from '../core/client-lookup.js?v=directorio-1';
import { bindClientSearchMode } from '../core/client-search-mode.js';
import { bindSaleEditor } from './venta.js';
import { paymentAmount } from '../core/commercial-rules.js?v=agreements-1';
import { bindOrderEntry, readOrderEntry, syncOrderAllocation } from '../core/order-entry.js?v=lifecycle-1';

import { bindOrderAgreements } from '../core/order-agreements.js?v=lifecycle-1';
import { financialPosition } from '../core/order-lifecycle.js?v=lifecycle-1';
import { bindFormDraft } from '../core/form-draft.js?v=device-1';
import { bindOrderSave } from './pedido-save.js?v=returns-1';
import { bindQuoteSave } from './cotizacion-save.js?v=emision-2';
import { readFurniture, readCommercialValues } from '../core/commercial-form-values.js?v=lifecycle-1';
import { conversionNumber, loadQuoteOrder, lockQuoteSource } from '../core/quote-to-order.js';
import { sandboxLink } from '../core/order-sandbox-context.js';

const moneyFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0
});

const dateFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});

const BRANCH_FALLBACKS = Object.freeze({
  MP: { branch: 'MP', branchName: 'Maderarte Principal' },
  TP: { branch: 'TP', branchName: 'Maderarte Terraplaza' }
});

const state = {
  session: null,
  quoteMeta: null,
  nextItemId: 1,
  removedItems: [],
  mediaReads: 0,
  photos: new Map()
};

function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? moneyFormatter.format(number) : '—';
}

function parseMoney(value) {
  return paymentAmount(value);
}

function formatDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

function hasPermission(permission) {
  const permissions = Array.isArray(state.session?.permissions) ? state.session.permissions : [];
  const scope = String(permission || '').split('.')[0];
  return permissions.includes('*') || permissions.includes(permission) || permissions.includes(`${scope}.*`);
}

function allowedBranches() {
  const profile = state.session?.profile || {};
  const branches = Array.isArray(profile.branches) ? profile.branches : [];
  const normalized = branches.map(value => String(value || '').trim().toUpperCase()).filter(Boolean);
  if (normalized.length) return normalized;
  return profile.mainBranch ? [String(profile.mainBranch).trim().toUpperCase()] : [];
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
      return { status: 'success', code: 'BASE_ZERO_COMPAT', data: { items: [], total: 0 } };
    }
    throw error;
  }
}

function fallbackQuoteMeta(branch) {
  const base = BRANCH_FALLBACKS[branch] || { branch, branchName: branch };
  const companyLocation = companyBranch(branch);
  return {
    ...base,
    branchAddress: companyLocation?.address || '',
    branchPhone: COMPANY_PROFILE.mobile,
    previewNumber: '',
    numberStatus: 'PENDIENTE',
    issuedAt: new Date().toISOString(),
    advisor: state.session?.profile?.name || '',
    company: COMPANY_PROFILE
  };
}

async function requestQuoteMeta(branch) {
  // A draft order must never consume or display a quotation consecutive.
  if (COMMERCIAL_DOCUMENT.isOrder || APP_CONFIG.preview.enabled) return fallbackQuoteMeta(branch);
  try {
    const response = await apiRequest('COTIZACION_META', { branch });
    return { ...fallbackQuoteMeta(branch), ...(response.data || {}) };
  } catch (error) {
    if (String(error?.code || '') === 'ACTION_NOT_FOUND') return fallbackQuoteMeta(branch);
    throw error;
  }
}

function renderBranchAvailability() {
  const available = allowedBranches();
  document.querySelectorAll('[data-quote-branch]').forEach(button => {
    const branch = String(button.dataset.quoteBranch || '').toUpperCase();
    const allowed = !available.length || available.includes(branch);
    button.hidden = !allowed;
    button.disabled = !allowed;
  });
}

function setGateMessage(value = '', error = false) {
  const message = document.getElementById('quote-gate-message');
  if (!message) return;
  message.textContent = value;
  message.classList.toggle('is-error', Boolean(error));
}

function setGateBusy(busy, code) {
  document.getElementById('branch-cancel').disabled = busy;
  document.querySelectorAll('[data-quote-branch]').forEach(button => {
    if (!button.hidden) button.disabled = Boolean(busy);
    if (busy && button.dataset.quoteBranch === code) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
  });
  document.getElementById('quote-gate-options')?.classList.toggle('is-busy', Boolean(busy));
}

function updateDocumentMeta() {
  const meta = state.quoteMeta || fallbackQuoteMeta('');
  const number = meta.previewNumber || 'Borrador';
  const status = meta.previewNumber ? 'Consecutivo previsto' : COMMERCIAL_DOCUMENT.isOrder ? 'Sin confirmar' : 'Sin emitir';
  const numberEl = document.getElementById('quote-meta-number');
  const statusEl = document.getElementById('quote-number-status');
  const dateEl = document.getElementById('quote-meta-date');
  const advisorEl = document.getElementById('quote-meta-advisor');
  const branchEl = document.getElementById('quote-meta-branch');
  const branchNameEl = document.getElementById('quote-meta-branch-name');
  if (numberEl) numberEl.textContent = number;
  if (statusEl) statusEl.textContent = status;
  if (dateEl) dateEl.textContent = formatDate(meta.issuedAt);
  if (advisorEl) advisorEl.textContent = meta.advisor || state.session?.profile?.name || '—';
  const option = [...document.querySelectorAll('[data-quote-branch]')].find(button => button.dataset.quoteBranch === meta.branch);
  if (branchEl) {
    branchEl.textContent = meta.branch || '—';
    branchEl.dataset.branch = meta.branch || '';
  }
  if (branchNameEl) branchNameEl.textContent = option?.querySelector('strong')?.textContent || meta.branchName || 'Sede sin definir';
  document.querySelector('.sale-location').open = false;
}

async function selectBranch(branch, { focusClient = true } = {}) {
  const code = String(branch || '').trim().toUpperCase();
  const available = allowedBranches();
  if (!Object.hasOwn(BRANCH_FALLBACKS, code) || (available.length && !available.includes(code))) return;
  const selectionTrigger = document.activeElement;
  const changing = !document.getElementById('branch-cancel').hidden;
  setGateBusy(true, code);
  setGateMessage(code === 'MP' ? 'Abriendo Sede principal…' : 'Abriendo Terraplaza…');
  try {
    state.quoteMeta = await requestQuoteMeta(code);
    updateDocumentMeta();
    document.getElementById('quote-workspace').hidden = false;
    document.getElementById('quote-preview-button').disabled = false;
    closeBranchGate(changing);
    setGateMessage('');
    state.draft?.save();
    window.setTimeout(() => {
      const idleFocus = document.activeElement === document.body || document.activeElement === selectionTrigger;
      if (!changing && focusClient && idleFocus && !window.matchMedia?.('(pointer: coarse)').matches) {
        document.getElementById('quote-client-document')?.focus({ preventScroll: true });
      }
    }, 340);
  } catch (error) {
    setGateMessage(error.message || 'No fue posible preparar la sede seleccionada.', true);
  } finally {
    setGateBusy(false);
  }
}

function closeBranchGate(returnToEditor) {
  document.getElementById('quote-branch-gate').classList.add('is-closed');
  document.getElementById('branch-cancel').hidden = true;
  if (!returnToEditor) return;
  document.getElementById('quote-workspace').inert = false;
  const location = document.querySelector('.sale-location');
  location.open = false;
  location.querySelector('summary').focus({ preventScroll: true });
}

function openBranchGate() {
  const gate = document.getElementById('quote-branch-gate');
  gate?.classList.remove('is-closed');
  setGateMessage('');
  if (!state.quoteMeta) return;
  document.getElementById('branch-cancel').hidden = false;
  document.getElementById('quote-workspace').inert = true;
  gate.querySelectorAll('[data-quote-branch]').forEach(button => {
    if (button.dataset.quoteBranch === state.quoteMeta.branch) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
  gate.querySelector('[aria-current="true"]:not([hidden])')?.focus({ preventScroll: true });
}

function itemMarkup(id) {
  return `<article class="quote-item" data-item-id="${id}">
    <button class="sale-item-summary" data-edit-line type="button" aria-controls="quote-item-${id}-description">
      <img alt="" width="44" height="44"><span><strong></strong><small></small></span><span data-amount></span>
    </button>
    <div class="quote-item-head">
      <div class="quote-item-index"><img data-sale-art alt="" height="52" width="52"><span data-item-position>01</span><div><strong data-item-caption>Mueble</strong><small data-item-units></small></div></div>
      <button class="quote-remove-item" type="button" data-remove-item>Eliminar</button>
    </div>
    <div class="quote-item-grid quote-item-essential">
      <div class="quote-field quote-item-description"><label for="quote-item-${id}-description">Descripción del mueble</label><input id="quote-item-${id}-description" data-field="description" placeholder="Ej. Sala Oslo de 2.10 m" required></div>
      <div class="quote-field quote-item-quantity"><label for="quote-item-${id}-quantity">Cantidad</label><input id="quote-item-${id}-quantity" data-field="quantity" type="number" min="1" step="1" value="1" inputmode="numeric" required></div>
      <div class="quote-field quote-item-value"><label for="quote-item-${id}-unitValue">Precio por unidad</label><input id="quote-item-${id}-unitValue" data-field="unitValue" inputmode="numeric" placeholder="$ 0" required></div>
      <div class="quote-item-line-total"><span>Total de este mueble</span><strong data-line-total>$ 0</strong></div>
    </div>
    <p class="quote-helper" data-quantity-help hidden>Si las unidades tienen acuerdos distintos, añádelas en líneas separadas.</p>
    <details class="quote-item-details"><summary>Acabados, medidas y fotos</summary>
      <div class="quote-item-grid quote-item-customization">
        <div class="quote-field quote-item-category"><label for="quote-item-${id}-category">Categoría</label><select id="quote-item-${id}-category" data-field="category"><option value="">Seleccionar</option><option value="SALA">Sala</option><option value="SOFA">Sofá</option><option value="COMEDOR">Comedor</option><option value="SILLA">Silla</option><option value="MESA">Mesa</option><option value="ALCOBA">Alcoba</option><option value="INFANTIL">Infantil</option><option value="OFICINA">Oficina</option><option value="COMPLEMENTO">Complemento</option><option value="OTRO">Otro</option></select></div>
        <div class="quote-field quote-item-fabric"><label for="quote-item-${id}-fabric">Tela / acabado</label><input id="quote-item-${id}-fabric" data-field="fabric" placeholder="Tela, tono o textura"></div>
        <div class="quote-field quote-item-wood"><label for="quote-item-${id}-wood">Madera / acabado</label><input id="quote-item-${id}-wood" data-field="wood" placeholder="Madera, pintura o tono"></div>
        <div class="quote-field quote-item-specifications"><label for="quote-item-${id}-specifications">Medidas y especificaciones</label><textarea id="quote-item-${id}-specifications" data-field="specifications" rows="3" placeholder="Medidas, distribución, espuma, herrajes o cambios especiales…"></textarea></div>
      </div>
      <div class="quote-photo-area">
        <div class="quote-photo-head"><div><strong>Referencias visuales</strong><span>Fotos o bocetos de este mueble.</span></div><small>Se incluyen en el anexo del documento.</small></div>
        <button class="quote-photo-drop" type="button" data-add-photos><span class="quote-photo-plus">+</span><span><strong>Agregar fotografías</strong><small>Puedes seleccionar varias imágenes.</small></span></button>
        <input class="quote-photo-input" data-photo-input type="file" accept="image/*" multiple>
        <div class="quote-photo-list" data-photo-list></div>
      </div>
    </details>
  </article>`;
}

function renumberItems() {
  const cards = Array.from(document.querySelectorAll('.quote-item'));
  cards.forEach((card, index) => {
    const position = card.querySelector('[data-item-position]');
    if (position) position.textContent = String(index + 1).padStart(2, '0');
    const remove = card.querySelector('[data-remove-item]');
    if (remove) remove.disabled = cards.length === 1;
  });
}

function renderPhotos(itemId) {
  const card = document.querySelector(`.quote-item[data-item-id="${itemId}"]`);
  const list = card?.querySelector('[data-photo-list]');
  if (!list) return;
  const photos = state.photos.get(itemId) || [];
  list.innerHTML = photos.map((photo, index) => `<div class="quote-photo-thumb"><img src="${escapeHtml(photo.dataUrl)}" alt="Referencia ${index + 1} del mueble"><button class="quote-photo-remove" type="button" data-remove-photo="${index}" aria-label="Eliminar fotografía">×</button></div>`).join('');
  list.querySelectorAll('[data-remove-photo]').forEach(button => {
    button.addEventListener('click', () => {
      const current = state.photos.get(itemId) || [];
      current.splice(Number(button.dataset.removePhoto), 1);
      state.photos.set(itemId, current);
      renderPhotos(itemId);
      state.draft?.changed();
    });
  });
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, type: file.type, dataUrl: String(reader.result || '') });
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function addPhotos(itemId, files) {
  const images = Array.from(files || []).filter(file => String(file.type || '').startsWith('image/'));
  if (!images.length) return;
  let loaded;
  state.mediaReads++;
  try { loaded = await Promise.all(images.map(readFile)); }
  finally { state.mediaReads--; }
  const removed = state.removedItems.find(item => item.id === itemId);
  if (document.querySelector(`.quote-item[data-item-id="${itemId}"]`)) {
    state.photos.set(itemId, (state.photos.get(itemId) || []).concat(loaded));
    renderPhotos(itemId);
  } else if (removed) removed.photos.push(...loaded);
  state.draft?.changed();
}

function renderRemovedItem(restoredName = '') {
  const root = document.getElementById('quote-removed-item');
  if (!root) return;
  const item = state.removedItems.at(-1);
  root.hidden = !item && !restoredName;
  root.replaceChildren();
  if (root.hidden) return;
  const message = document.createElement('span');
  const name = item?.fields.description || 'Mueble';
  message.textContent = restoredName ? `Se recuperó ${restoredName}.` : `Se quitó ${name} del borrador.`;
  if (COMMERCIAL_DOCUMENT.isOrder) {
    const help = document.createElement('small');
    help.textContent = 'Los pagos conservan sus valores. Revisa el total y la distribución del abono.';
    message.append(help);
  }
  root.append(message);
  if (item) {
    const undo = document.createElement('button');
    undo.type = 'button'; undo.textContent = restoredName ? 'Deshacer otra eliminación' : 'Deshacer';
    undo.dataset.undoItem = ''; undo.addEventListener('click', undoRemoveItem);
    root.append(undo);
  }
}

function removeItem(card) {
  const id = Number(card.dataset.itemId);
  state.removedItems.push({
    id, index: [...card.parentElement.children].indexOf(card),
    fields: Object.fromEntries([...card.querySelectorAll('[data-field]')].map(input => [input.dataset.field, input.value])),
    detailsOpen: card.querySelector('details').open,
    photos: state.photos.get(id) || [],
    agreement: state.agreements?.captureItem(id),
    allocation: document.getElementById(`order-allocation-${id}`)?.value || ''
  });
  state.removedItems = state.removedItems.slice(-20);
  state.photos.delete(id); card.remove();
  renumberItems(); calculate(); renderRemovedItem();
  document.querySelector('[data-undo-item]')?.focus();
  state.draft?.changed();
}

function undoRemoveItem() {
  const saved = state.removedItems.pop();
  if (!saved) return;
  addItem(saved.id);
  const card = document.querySelector(`.quote-item[data-item-id="${saved.id}"]`);
  for (const input of card.querySelectorAll('[data-field]')) input.value = saved.fields[input.dataset.field] || '';
  const root = card.parentElement;
  root.insertBefore(card, root.children[saved.index] || null);
  card.querySelector('details').open = Boolean(saved.detailsOpen);
  state.photos.set(saved.id, saved.photos); renderPhotos(saved.id);
  state.agreements?.restoreItem(saved.id, saved.agreement);
  const allocation = document.getElementById(`order-allocation-${saved.id}`);
  if (allocation) allocation.value = saved.allocation;
  renumberItems(); calculate(); renderRemovedItem(saved.fields.description || 'el mueble');
  card.querySelector('[data-field="description"]').focus();
  state.draft?.changed();
}

function bindItem(card) {
  const itemId = Number(card.dataset.itemId);
  card.querySelector('[data-edit-line]').addEventListener('click', () => {
    card.classList.remove('is-compact');
    card.querySelector('[data-field="description"]').focus({ preventScroll: true });
    card.scrollIntoView?.({ block: 'nearest' });
  });
  card.querySelector('[data-remove-item]')?.addEventListener('click', () => {
    if (document.querySelectorAll('.quote-item').length <= 1) return;
    removeItem(card);
  });

  card.querySelectorAll('[data-field="quantity"], [data-field="unitValue"]').forEach(input => {
    input.addEventListener('input', calculate);
  });

  const unitValue = card.querySelector('[data-field="unitValue"]');
  unitValue?.addEventListener('blur', () => {
    const value = parseMoney(unitValue.value);
    if (Number.isFinite(value)) unitValue.value = value ? money(value) : '';
  });
  unitValue?.addEventListener('focus', () => {
    const value = parseMoney(unitValue.value);
    if (Number.isFinite(value)) unitValue.value = value ? String(value) : '';
  });

  card.querySelector('[data-field="description"]').addEventListener('input', calculate);
  card.querySelector('[data-field="category"]').addEventListener('change', calculate);

  const photoInput = card.querySelector('[data-photo-input]');
  card.querySelector('[data-add-photos]')?.addEventListener('click', () => photoInput?.click());
  photoInput?.addEventListener('change', async () => {
    await addPhotos(itemId, photoInput.files);
    photoInput.value = '';
  });
}

// Close only complete quote lines. Orders keep the delivery agreement in view.
function summarizeLines() {
  if (COMMERCIAL_DOCUMENT.isOrder || state.mediaReads) return;
  const items = readCommercialValues().items;
  document.querySelectorAll('.quote-item').forEach((card, i) => {
    const item = items[i];
    if (!item?.description?.trim() || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 ||
        !Number.isSafeInteger(item.subtotal) || item.subtotal <= 0 || card.querySelector('[aria-invalid="true"]')) return;
    const row = card.querySelector('[data-edit-line]');
    row.querySelector('strong').textContent = item.description;
    row.querySelector('img').src = itemIcon(item);
    const photos = state.photos.get(Number(card.dataset.itemId))?.length || 0;
    row.querySelector('small').textContent = `${item.quantity} × ${money(item.unitValue)}${photos ? ' · ' + photos + (photos === 1 ? ' foto' : ' fotos') : ''}`;
    row.querySelector('[data-amount]').textContent = money(item.subtotal);
    row.setAttribute('aria-label', `Editar ${item.description}, ${item.quantity} × ${money(item.unitValue)}, total ${money(item.subtotal)}`);
    card.classList.add('is-compact');
  });
}

function addItem(restoredId) {
  const root = document.getElementById('quote-items');
  if (!root) return;
  const id = Number.isSafeInteger(restoredId) && restoredId > 0 ? restoredId : state.nextItemId++;
  state.nextItemId = Math.max(state.nextItemId, id + 1);
  root.insertAdjacentHTML('beforeend', itemMarkup(id));
  state.photos.set(id, []);
  const card = root.querySelector(`.quote-item[data-item-id="${id}"]`);
  if (card) bindItem(card);
  renumberItems();
  calculate();
  state.draft?.changed();
}

function calculate() {
  state.agreements?.sync();
  const values = readCommercialValues();
  const count = document.getElementById('quote-item-count');
  if (count) {
    const lines = values.items.filter(item => item.description.trim() || item.unitValue > 0).length;
    count.textContent = lines ? `${lines} ${lines === 1 ? 'mueble' : 'muebles'}` : 'Sin muebles';
  }
  [...document.querySelectorAll('.quote-item')].forEach((card, index) => {
    const item = values.items[index];
    card.querySelector('[data-line-total]').textContent = money(item.subtotal);
    const icon = card.querySelector('[data-sale-art]');
    const src = itemIcon(item);
    if (icon.getAttribute('src') !== src) icon.src = src;
    icon.hidden = src.endsWith('/stack.svg');
    card.querySelector('[data-item-caption]').textContent = state.conversion ? item.description : item.category ? card.querySelector('[data-field="category"] option:checked')?.textContent : 'Mueble';
    card.querySelector('[data-item-units]').textContent = state.conversion ? `${item.quantity} × ${money(item.unitValue)}` : '';
    const splitHelp = card.querySelector('[data-quantity-help]');
    if (splitHelp) splitHelp.hidden = !(item.quantity > 1);
  });
  document.getElementById('quote-subtotal').textContent = money(values.subtotal);
  document.getElementById('quote-total').textContent = money(values.total);
  document.getElementById('sale-total').textContent = money(values.total);
  if (COMMERCIAL_DOCUMENT.isOrder) {
    document.getElementById('order-discount-summary').textContent = money(values.discount);
    syncOrderAllocation(values, calculate);
    const entry = readOrderEntry(values.total);
    const position = Number.isSafeInteger(values.total) && values.total >= 0 && Number.isSafeInteger(entry.paid) && entry.paid >= 0 ? financialPosition(values.total, entry.paid) : null;
    const balance = position && !position.credit ? position.due : NaN;
    document.getElementById('order-paid').textContent = money(entry.paid);
    document.getElementById('order-balance').textContent = money(balance);
    const hasPaymentContent = [...document.querySelectorAll('[data-payment-row] input, [data-payment-row] select')].some(input => input.value);
    document.getElementById('order-payment-error').textContent = position?.credit ? `Los abonos indicados superan el total por ${money(position.credit)}. Revisa los valores antes de continuar.` : hasPaymentContent || state.validating ? entry.error : '';
    const noPayment = document.getElementById('order-no-payment').checked;
    document.getElementById('order-payment-editor').hidden = noPayment && !hasPaymentContent;
    document.getElementById('order-allocation-error').textContent = entry.allocate ? entry.allocationError : '';
    const assigned = entry.allocation.reduce((sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0), 0);
    document.getElementById('order-allocation-total').textContent = entry.allocate ? `Abono: ${money(entry.paid)} · Asignado: ${money(assigned)} · ${assigned > entry.paid ? 'Exceso' : 'Falta'}: ${money(Math.abs(entry.paid - assigned))}` : '';
    document.getElementById('order-operational-summary').replaceChildren(...values.items.map(item => {
      const row = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = item.description || `Mueble ${item.position}`;
      const detail = document.createElement('span');
      detail.textContent = item.agreement ? `${item.quantity || '—'} · ${item.agreement.label}${item.fulfillment?.code === 'PARA_SOLICITAR' ? ' · necesita fábrica' : ''}` : 'Acuerdo pendiente';
      row.append(title, detail);
      return row;
    }));
    for (const [id, value] of [['order-live-total', values.total], ['order-live-paid', entry.paid], ['order-live-balance', balance]]) {
      document.getElementById(id).textContent = money(value);
    }
    const due = document.getElementById('sale-due');
    if (due) due.textContent = money(balance);
    document.getElementById('sale-due-mobile').textContent = money(balance);
  }
}

function showFieldError(input, message) {
  if (!input) return;
  state.agreements?.reveal(input);
  state.editor?.reveal(input);
  input.setAttribute('aria-invalid', 'true');
  const details = input.closest('details');
  if (details) details.open = true;
  const field = input.closest('.quote-field') || input.closest('.quote-discount-field');
  let error = field?.querySelector('[data-field-error]');
  if (field && !error) {
    error = document.createElement('p');
    error.className = 'quote-helper is-error';
    error.dataset.fieldError = '';
    error.id = `${input.id}-error`;
    field.append(error);
    input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), error.id].filter(Boolean).join(' '));
  }
  if (error) error.textContent = message;
  document.getElementById('quote-form-error').textContent = message;
  input.focus();
}

function validateForm() {
  const missing = (selector, message, invalid) => {
    const input = document.querySelector(selector);
    if (input && (invalid ? invalid(input) : !input.value.trim())) { showFieldError(input, message); return true; }
    return false;
  };
  const identification = document.getElementById('quote-client-document');
  if (identification.dataset.searchMode === 'contact' || identification.validity.customError) {
    showFieldError(identification, identification.dataset.searchMode === 'contact' ? 'Selecciona un cliente o vuelve a cédula / NIT.' : identification.validationMessage);
    return false;
  }
  for (const [selector, message] of [
    ['#quote-client-document', 'Escribe la cédula o NIT del cliente.'],
    ['#quote-client-name', 'Escribe el nombre del cliente.'],
    ['#quote-client-phone', 'Escribe un teléfono de contacto.'],
    ['#quote-client-email', 'Escribe el correo del cliente o N/A si no tiene.'],
    ['#quote-client-address', 'Escribe la dirección del cliente.'],
    ['#quote-client-city', 'Escribe la ciudad del cliente.']
  ]) if (missing(selector, message)) return false;
  if (!identification.readOnly && missing('#quote-client-document', 'Usa solo letras, números, puntos o guiones en la identificación.', input => !/^[A-Za-z0-9.-]+$/.test(input.value.trim()))) return false;
  if (missing('#quote-client-email', 'Escribe un correo válido o N/A si el cliente no tiene correo.', input => {
    const value = input.value.trim();
    if (value.toUpperCase() === 'N/A') return false;
    const email = document.createElement('input');
    email.type = 'email';
    email.value = value;
    return !email.validity.valid || (!COMMERCIAL_DOCUMENT.isOrder && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
  })) return false;
  for (const card of document.querySelectorAll('.quote-item')) {
    const prefix = `.quote-item[data-item-id="${card.dataset.itemId}"]`;
    const item = readFurniture(card);
    if (missing(`${prefix} [data-field="description"]`, 'Describe el mueble que estás incluyendo.')) return false;
    if (missing(`${prefix} [data-field="quantity"]`, 'La cantidad debe ser un número entero mayor que cero.', () => !Number.isSafeInteger(item.quantity))) return false;
    if (missing(`${prefix} [data-field="unitValue"]`, 'Escribe un precio mayor que cero, en pesos completos y sin negativos.', () => !Number.isSafeInteger(item.unitValue) || item.unitValue <= 0 || !Number.isSafeInteger(item.subtotal))) return false;
    if (COMMERCIAL_DOCUMENT.isOrder) {
      if (!item.agreement) { showFieldError(state.agreements.validationTarget(item.itemId, 'agreement'), 'Selecciona el acuerdo de la compra o el de este mueble.'); return false; }
      if (!item.fulfillment) { showFieldError(state.agreements.validationTarget(item.itemId, 'fulfillment'), 'Indica la disponibilidad de la compra o la de este mueble.'); return false; }
    }
  }
  const values = readCommercialValues();
  if (missing('#quote-discount', 'El descuento debe ser válido y no superar el subtotal.', () => !Number.isSafeInteger(values.total))) return false;
  if (COMMERCIAL_DOCUMENT.isOrder) {
    const entry = readOrderEntry(values.total);
    if (entry.error) {
      const row = document.querySelectorAll('[data-payment-row]')[entry.errorIndex];
      const method = row?.querySelector('[data-payment-method]');
      showFieldError(method?.value ? row.querySelector('[data-payment-amount]') : method, entry.error);
      return false;
    }
    if (entry.allocationError) {
      const input = [...document.querySelectorAll('[data-item-allocation]')].find(node => node.dataset.itemAllocation === entry.allocationErrorId) || document.querySelector('[data-item-allocation]');
      showFieldError(input, entry.allocationError);
      return false;
    }
  }
  return true;
}

function openPreview() {
  if (!state.quoteMeta) { openBranchGate(); return; }
  state.validating = true;
  calculate();
  if (!validateForm()) return;
  document.getElementById('quote-form-error').textContent = '';
  openDocumentPreview();
}

function bindGlobalInteractions() {
  document.getElementById('quote-client-email')?.addEventListener('blur', event => {
    const value = event.target.value.trim();
    event.target.value = value.toUpperCase() === 'N/A' ? 'N/A' : value;
    state.draft?.changed();
  });
  document.querySelectorAll('[data-quote-branch]').forEach(button => {
    button.addEventListener('click', () => selectBranch(button.dataset.quoteBranch));
  });
  document.getElementById('quote-change-branch')?.addEventListener('click', openBranchGate);
  const cancel = document.getElementById('branch-cancel');
  cancel.addEventListener('click', () => closeBranchGate(true));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !cancel.hidden && !cancel.disabled) closeBranchGate(true);
  });
  document.getElementById('quote-add-item')?.addEventListener('click', () => {
    state.editor?.summarizeContact();
    summarizeLines();
    addItem();
    const description = document.querySelector('.quote-item:last-child [data-field="description"]');
    description?.focus({ preventScroll: true });
    description?.closest('article')?.scrollIntoView?.({ block: 'start' });
  });
  document.getElementById('quote-preview-button')?.addEventListener('click', openPreview);
  document.getElementById('quote-summary-preview')?.addEventListener('click', openPreview);
  document.getElementById('quote-preview-close')?.addEventListener('click', closeDocumentPreview);
  document.getElementById('quote-preview-overlay')?.addEventListener('click', event => {
    if (event.target === event.currentTarget) closeDocumentPreview();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !document.querySelector('.order-progress-dialog[open]') && document.getElementById('quote-preview-overlay')?.classList.contains('is-open')) closeDocumentPreview();
  });

  const discount = document.getElementById('quote-discount');
  discount?.addEventListener('input', calculate);
  discount?.addEventListener('blur', () => {
    const value = parseMoney(discount.value);
    if (Number.isFinite(value)) discount.value = value ? money(value) : '';
    calculate();
  });
  discount?.addEventListener('focus', () => {
    const value = parseMoney(discount.value);
    if (Number.isFinite(value)) discount.value = value ? String(value) : '';
  });

  const lookup = bindClientLookup({
    input: document.getElementById('quote-client-document'),
    list: document.getElementById('quote-client-suggestions'),
    message: document.getElementById('quote-client-message'),
    fields: Object.fromEntries(['name', 'phone', 'alternatePhone', 'email', 'address', 'city'].map(key => [key, document.getElementById(`quote-client-${key}`)])),
    onSelect: explicit => {
      state.clientMode.selected();
      state.editor?.clientSelected(explicit);
      state.draft?.changed();
    },
    async search(query) {
      const response = await requestClients({ query, limit: 8, lookupOnly: true });
      return response.data || { items: [] };
    },
    async load(document) {
      const response = previewApiData('CLIENTE_OBTENER') || await apiRequest('CLIENTE_OBTENER', { document, lookupOnly: true });
      return response.data?.client || null;
    }
  });
  state.clientMode = bindClientSearchMode(document.getElementById('quote-client-document'), lookup);
  const form = document.getElementById('quote-form');
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', event => {
    event.target.removeAttribute('aria-invalid');
    const error = event.target.closest('.quote-field, .quote-discount-field')?.querySelector('[data-field-error]');
    if (error) error.textContent = '';
    document.getElementById('quote-form-error').textContent = '';
  });
  form.addEventListener('change', event => {
    event.target.removeAttribute('aria-invalid');
    const error = event.target.closest('.quote-field')?.querySelector('[data-field-error]');
    if (error) error.textContent = '';
  });
}

function captureDraft() {
  return {
    ...(state.conversion ? { quoteOrigin: state.conversion } : {}),
    branch: state.quoteMeta?.branch || '',
    agreementModes: state.agreements?.modes(),
    removedItems: state.removedItems,
    itemIds: [...document.querySelectorAll('.quote-item')].map(card => Number(card.dataset.itemId)),
    paymentIds: [...document.querySelectorAll('[data-payment-row]')].map(row => Number(row.dataset.paymentRow)),
    fields: [...document.querySelectorAll('#quote-form input[id]:not([type=file]), #quote-form select[id], #quote-form textarea[id]')]
      .map(input => ({ id: input.id, value: input.id === 'quote-client-document' ? state.clientMode.draftValue() : input.value, checked: input.checked })),
    photos: [...state.photos].filter(([, photos]) => photos.length)
  };
}

async function restoreDraft(data) {
  if (state.conversion && (data?.quoteOrigin?.number !== state.conversion.number || data?.quoteOrigin?.fingerprint !== state.conversion.fingerprint)) throw new Error('La propuesta del borrador cambió.');
  if (!data || !Array.isArray(data.itemIds) || !data.itemIds.length || data.itemIds.length > 100
    || !data.itemIds.every(id => Number.isSafeInteger(id) && id > 0) || new Set(data.itemIds).size !== data.itemIds.length
    || !Array.isArray(data.fields) || data.fields.length > 2000
    || !Array.isArray(data.paymentIds) || data.paymentIds.length > 100
    || !data.paymentIds.every(id => Number.isSafeInteger(id) && id > 0)) throw new Error('Borrador incompatible');
  const removed = Array.isArray(data.removedItems) ? data.removedItems.slice(-20) : [];
  const removedIds = new Set(data.itemIds);
  state.removedItems = removed.filter(item => {
    if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 || item.id >= Number.MAX_SAFE_INTEGER || removedIds.has(item.id)
      || !Number.isSafeInteger(item.index) || item.index < 0 || item.index > 100 || !item.fields || typeof item.fields !== 'object') return false;
    removedIds.add(item.id); return true;
  }).map(item => ({ ...item,
    fields: Object.fromEntries(Object.entries(item.fields).filter(([key,value]) => ['description','quantity','unitValue','category','fabric','wood','specifications'].includes(key) && typeof value === 'string')),
    photos: (Array.isArray(item.photos) ? item.photos : []).filter(photo => /^data:image\/(?:png|jpeg|webp|gif);base64,/.test(photo?.dataUrl || '')),
    allocation: typeof item.allocation === 'string' ? item.allocation : ''
  }));
  state.nextItemId = Math.max(state.nextItemId, ...state.removedItems.map(item => item.id + 1));
  document.getElementById('quote-items').replaceChildren();
  state.photos.clear();
  data.itemIds.forEach(addItem);
  if (state.payments) {
    state.payments.clear();
    // A converted quote has no payment IDs yet. Keep a first, blank payment row.
    (data.paymentIds.length ? data.paymentIds : [1]).forEach(state.payments.addPayment);
  }
  for (const saved of data.fields) {
    const input = document.getElementById(saved.id);
    if (!input?.closest('#quote-form') || input.type === 'file') continue;
    input.value = typeof saved.value === 'string' ? saved.value : '';
    if (input.type === 'checkbox') input.checked = Boolean(saved.checked);
  }
  state.agreements?.restoreModes(data.agreementModes);
  // Allocation inputs are created from the restored furniture IDs, then populated.
  calculate();
  for (const saved of data.fields.filter(field => field.id.startsWith('order-allocation-'))) {
    const input = document.getElementById(saved.id);
    if (input) input.value = String(saved.value || '');
  }
  for (const card of document.querySelectorAll('.quote-item')) {
    if ([...card.querySelectorAll('details [data-field]')].some(input => input.value)) card.querySelector('details').open = true;
  }
  for (const [id, photos] of Array.isArray(data.photos) ? data.photos : []) {
    if (!data.itemIds.includes(id) || !Array.isArray(photos)) continue;
    state.photos.set(id, photos.filter(photo => /^data:image\/(?:png|jpeg|webp|gif);base64,/.test(photo.dataUrl || '')));
    renderPhotos(id);
  }
  renderRemovedItem();
  if (data.branch && allowedBranches().includes(data.branch)) await selectBranch(data.branch, { focusClient: false });
  calculate();
  if (state.conversion) lockQuoteSource();
}

guardStandalonePage({
  permission: COMMERCIAL_DOCUMENT.permission,
  async render({ session }) {
    state.session = session;
    window.dispatchEvent(new window.Event('maddy:commercial-ready'));
    const app = document.getElementById('quote-app');
    if (app) app.hidden = false;
    const back = document.querySelector('.quote-header a');
    if (back) back.href = withPreview('/index.html');
    renderBranchAvailability();
    bindGlobalInteractions();
    if (COMMERCIAL_DOCUMENT.isOrder) state.agreements = bindOrderAgreements(() => { calculate(); state.draft?.changed(); });
    addItem();
    if (COMMERCIAL_DOCUMENT.isOrder) state.payments = bindOrderEntry(() => { calculate(); state.draft?.changed(); });
    if (COMMERCIAL_DOCUMENT.isOrder && new URLSearchParams(window.location.search).has('cotizacion')) {
      try {
        const number = conversionNumber(window.location.search);
        document.querySelectorAll('[data-quote-branch]').forEach(button => { button.disabled = true; });
        document.getElementById('quote-gate-message').textContent = 'Recuperando la cotización y sus referencias…';
        const prepared = await loadQuoteOrder(number, apiRequest);
        if (prepared.convertedOrder) { window.location.replace(sandboxLink(`/orden.html?op=${encodeURIComponent(prepared.convertedOrder)}`)); return; }
        state.conversion = prepared.origin;
        await restoreDraft(prepared.draft);
        const notice = document.createElement('a');
        notice.id = 'quote-origin-notice';
        notice.textContent = `Cotización ${number}`;
        notice.href = sandboxLink(`/cotizacion-ver.html?cot=${encodeURIComponent(number)}`);
        document.querySelector('#sale-client .quote-section-title').append(notice);
        if (back) {
          back.href = notice.href;
          back.setAttribute('aria-label', 'Volver a la cotización');
        }
      } catch (error) {
        app.innerHTML = `<section class="quote-panel"><h1>No se pudo preparar el pedido</h1><p>${escapeHtml(error.message)}</p><a href="/cotizaciones.html">Volver a cotizaciones</a><button type="button" id="conversion-retry">Volver a intentar</button></section>`;
        document.getElementById('conversion-retry').addEventListener('click', () => window.location.reload());
        return;
      }
    }
    // QA preview stays ephemeral; real sessions recover only their own tab draft.
    if (!APP_CONFIG.preview.enabled) {
      state.draft = bindFormDraft({ session, type: sandboxDraftType(state.conversion ? `order-from-${state.conversion.number}` : COMMERCIAL_DOCUMENT.isOrder ? (exchangeNumber()?`order-change-${exchangeNumber()}`:'order') : 'quote'), capture: captureDraft, restore: restoreDraft });
      await state.draft?.ready;
    }
    if(COMMERCIAL_DOCUMENT.isOrder&&exchangeNumber()){try{await prepareExchange(exchangeNumber());state.draft?.changed();}catch(error){document.getElementById('quote-form-error').textContent=error.message;}}
    bindSandboxBanner(app, { prefill: true });
    state.editor = bindSaleEditor({ fromQuote: Boolean(state.conversion) });
    const bindSave = COMMERCIAL_DOCUMENT.isOrder ? bindOrderSave : bindQuoteSave;
    state.save = bindSave({
      session, validate: () => {
        if (!state.quoteMeta) { openBranchGate(); return false; }
        state.validating = true;
        calculate();
        return validateForm();
      },
      branch: () => state.quoteMeta?.branch || '', photos: () => state.photos,
      draft: () => state.draft, mediaBusy: () => state.mediaReads > 0, quoteOrigin: () => state.conversion
    });
  }
});


