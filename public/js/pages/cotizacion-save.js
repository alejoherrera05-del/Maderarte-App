import { apiRequest } from '../core/api.js?v=runtime-1';
import { APP_CONFIG } from '../core/config.js';
import { currentSandboxId, sandboxLink } from '../core/order-sandbox-context.js';
import { createDocumentProgress } from '../core/order-progress.js?v=quote-real-1';
import { prepareQuoteMedia } from '../core/quote-media.js?v=quote-real-1';
import { createQuoteSave } from '../core/quote-save.js?v=quote-001';
import { readSessionSnapshot } from '../core/session.js';
import { hasPermission } from '../core/permissions.js';
import { readFurniture, readCommercialValues } from '../core/commercial-form-values.js?v=lifecycle-1';

const value = id => document.getElementById(id)?.value?.trim() || '';

function collectPayload(branch) {
  const values = readCommercialValues();
  const items = [...document.querySelectorAll('.quote-item')].map((card, index) => {
    const item = readFurniture(card, index);
    return {
      clientLineId: String(card.dataset.itemId || index + 1),
      description: item.description,
      category: item.category,
      quantity: item.quantity,
      unitValue: item.unitValue,
      fabric: item.fabric,
      wood: item.wood,
      specifications: item.specifications,
      photos: []
    };
  });
  return {
    schemaVersion: 1,
    branch,
    client: {
      document: value('quote-client-document'),
      name: value('quote-client-name'),
      phone: value('quote-client-phone'),
      alternatePhone: value('quote-client-alternatePhone'),
      email: value('quote-client-email'),
      address: value('quote-client-address'),
      city: value('quote-client-city')
    },
    items,
    discount: values.discount,
    notes: value('quote-notes')
  };
}

export function bindQuoteSave({ session, validate, branch, photos, draft, mediaBusy, request = apiRequest,
  navigate = path => window.location.assign(path) }) {
  const form = document.getElementById('quote-form');
  const button = document.getElementById('quote-submit');
  const note = document.querySelector('.quote-write-note');
  if (!form || !button || !note) return null;
  if (APP_CONFIG.preview.enabled) {
    note.textContent = 'Vista de prueba. Puedes revisar el documento sin emitirlo.';
    return null;
  }
  const canCreate = hasPermission(session, 'cotizaciones.create');
  const gate = document.getElementById('quote-branch-gate');
  const workspace = document.getElementById('quote-workspace');
  const recovery = document.createElement('section');
  recovery.className = 'quote-recovery';
  recovery.hidden = true;
  const title = document.createElement('h1');
  recovery.append(title);
  gate.before(recovery);
  const progress = createDocumentProgress({ kind: 'quote', mode: 'save' });
  const status = document.createElement('div');
  status.id = 'quote-save-status';
  status.className = 'quote-save-actions';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.hidden = true;
  note.insertAdjacentElement('afterend', status);
  const disabled = new Map();
  let locked = false;
  let manager;
  const disableForm = flag => {
    locked = flag;
    draft()?.setLocked(flag);
    if (!flag) {
      for (const [node, previous] of disabled) node.disabled = previous;
      disabled.clear();
      return;
    }
    document.querySelectorAll('#quote-form input, #quote-form select, #quote-form textarea, #quote-form button, #quote-change-branch, [data-quote-branch], #quote-preview-button, #quote-draft-status button')
      .forEach(node => {
        if (node === button || status.contains(node)) return;
        if (!disabled.has(node)) disabled.set(node, node.disabled);
        node.disabled = true;
      });
  };
  const action = (label, handler) => {
    const control = document.createElement('button'); control.type = 'button'; control.className = 'quote-secondary-action'; control.textContent = label;
    control.addEventListener('click', () => void handler()); status.append(control);
  };
  const openQuote = number => navigate(sandboxLink('/cotizacion-ver.html?cot=' + encodeURIComponent(number)));

  function render(state) {
    if (state.phase === 'confirmed' && state.ownsDraft) draft()?.complete();
    disableForm(Boolean(state.locked));
    progress.sync(state);
    // The previous receipt may outlive both the tab and its draft. Keep its
    // actions outside the branch chooser, even when no branch was restored.
    const recovering = state.locked && state.phase !== 'saving';
    recovery.hidden = !recovering;
    gate.hidden = recovering;
    workspace.hidden = recovering || !branch();
    if (recovering) {
      title.textContent = state.number ? 'Cotización ' + state.number : 'Revisar emisión';
      recovery.append(note, status);
    } else {
      button.after(note, status);
      if (!branch()) gate.classList.remove('is-closed');
    }
    button.disabled = !state.canSave || !canCreate;
    button.textContent = state.phase === 'saving' ? 'Emitiendo cotización…' : state.phase === 'documents' ? 'Documentos pendientes' : state.phase === 'confirmed' ? 'Cotización emitida' : 'Emitir cotización';
    button.setAttribute('aria-busy', String(['saving','checking'].includes(state.phase)));
    note.textContent = !state.locked && !canCreate ? 'Tu cuenta permite consultar cotizaciones. Pide acceso para emitirlas.'
      : state.phase === 'ready' ? (currentSandboxId() ? 'Emisión de prueba sin validez comercial.' : 'Al emitir, se asignará el número y se generará el PDF.')
      : state.message;
    status.replaceChildren();
    status.hidden = (!canCreate && !state.locked) || state.canSave || state.working === true || !['disabled','uncertain','retry','confirmed','documents','other-tab','blocked','rejected'].includes(state.phase);
    if (!status.hidden) {
      if (state.phase === 'confirmed') {
        action('Abrir cotización', () => openQuote(state.number));
        if (canCreate && !currentSandboxId()) action('Nueva cotización', async () => {
          const result = await manager.startNew();
          if (result.phase === 'new') window.location.reload();
        });
      } else if (state.phase === 'documents') {
        action('Completar archivo', () => manager.refresh());
        if (state.number) action('Abrir cotización registrada', () => openQuote(state.number));
      } else {
        action(state.locked ? 'Consultar resultado' : 'Comprobar disponibilidad', () => manager.refresh());
        if (state.phase === 'retry') action('Reenviar el mismo intento', () => manager.retry());
      }
    }
  }

  try {
    manager = createQuoteSave({
      uid: session.profile.uid,
      scope: currentSandboxId(),
      request,
      durable: window.localStorage,
      temporary: window.sessionStorage,
      locks: window.navigator.locks,
      crypto: window.crypto,
      activeUid: () => readSessionSnapshot()?.profile?.uid || '',
      onState: render,
      onProgress: progress.update
    });
  } catch {
    note.textContent = 'No se pudo preparar la recuperación. Revisa el almacenamiento de este navegador antes de emitir.';
    return null;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (locked || !canCreate || !manager.getState().canSave || !validate()) return;
    if (mediaBusy() || [...form.querySelectorAll('[data-photo-input]')].some(input => input.files?.length)) {
      note.textContent = 'Espera a que terminen de cargar las fotos y vuelve a emitir.';
      return;
    }
    const payload = collectPayload(branch());
    const references = new Map([...photos()].map(([id, values]) => [id, values.map(value => ({ ...value }))]));
    let prepared;
    try {
      draft()?.save();
      disableForm(true); button.disabled = true; button.setAttribute('aria-busy', 'true');
      progress.begin();
      progress.update({ step: 'prepare', status: 'running' });
      prepared = await prepareQuoteMedia(payload, references, progress.update);
      progress.update({ step: 'prepare', status: 'complete' });
    } catch (error) {
      disableForm(false); button.disabled = !manager.getState().canSave;
      button.setAttribute('aria-busy', 'false');
      note.textContent = error.message || 'No se pudieron preparar las referencias.';
      progress.pause(note.textContent); return;
    }
    const result = await manager.save(prepared);
    if (result.phase === 'confirmed') openQuote(result.number);
  });

  window.addEventListener('storage', event => { if (event.key === manager.key) void manager.refresh(); });
  window.addEventListener('pageshow', event => { if (event.persisted) void manager.refresh(); });
  window.addEventListener('beforeunload', event => {
    if (locked && manager.getState().phase !== 'confirmed') { event.preventDefault(); event.returnValue = ''; }
  });
  const url = new URL(window.location.href);
  const newQuote = url.searchParams.get('nueva') === '1' && canCreate && !branch();
  if (url.searchParams.has('nueva')) {
    url.searchParams.delete('nueva');
    window.history.replaceState(window.history.state, '', url);
  }
  void manager.refresh({ newQuote });
  return manager;
}

