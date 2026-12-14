// Keep a contact search separate from the ID until a complete record is selected.
// All data stays in the current form; persistence belongs to the commercial API.
export function bindClientLookup({ input, list, message, fields, search, load, onSelect = () => {}, delay = 220 }) {
  const doc = input.ownerDocument;
  const view = doc.defaultView;
  const wrap = input.closest('.quote-client-lookup');
  let timer = 0;
  let revision = 0;
  let options = [];
  let active = -1;
  let selectedDocument = '';
  const filled = new Map();
  const documentKey = value => String(value || '').trim().toUpperCase();
  const comparableNumber = value => documentKey(value).replace(/[.\s-]/g, '');
  const contactMode = () => input.dataset.searchMode === 'contact';
  const locked = () => input.readOnly || input.disabled;
  const duplicateMessage = 'Hay varias fichas con esta identificación. Revisa el duplicado antes de continuar.';

  function say(text = '', error = false) {
    message.textContent = text;
    message.classList.toggle('is-error', error);
  }

  function hide() {
    list.hidden = true;
    list.replaceChildren();
    options = [];
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function cancel() {
    revision += 1;
    view.clearTimeout(timer);
    if (input.getAttribute('aria-busy') === 'true') say();
    input.setAttribute('aria-busy', 'false');
    hide();
  }

  function clearPreviousClient() {
    if (!selectedDocument || documentKey(input.value) === selectedDocument) return;
    for (const [key, value] of filled) {
      if (fields[key].value === value) fields[key].value = '';
    }
    filled.clear();
    selectedDocument = '';
  }

  function ambiguous() {
    hide();
    if (!contactMode()) input.setCustomValidity(duplicateMessage);
    say(duplicateMessage, true);
  }

  async function select(client, explicit = false) {
    if (locked() || (contactMode() && !explicit)) return;
    if (options.filter(item => documentKey(item.document) === documentKey(client.document)).length > 1) {
      ambiguous();
      return;
    }
    if (explicit) input.focus({ preventScroll: true });
    cancel();
    const token = revision;
    const query = input.value.trim();
    const byContact = contactMode();
    input.setAttribute('aria-busy', 'true');
    say('Completando los datos del cliente…');
    try {
      const full = await load(String(client.document));
      if (token !== revision || query !== input.value.trim() || locked() || byContact !== contactMode()) return;
      if (!full || documentKey(full.document) !== documentKey(client.document)) {
        throw new Error('No se pudieron cargar los datos del cliente. Vuelve a consultar la cédula.');
      }
      input.value = String(full.document).trim();
      input.setCustomValidity('');
      selectedDocument = documentKey(full.document);
      filled.clear();
      for (const [key, field] of Object.entries(fields)) {
        field.value = String(full[key] || '');
        filled.set(key, field.value);
      }
      say('Cliente seleccionado. Verifica sus datos antes de continuar.');
      onSelect(explicit);
    } catch (error) {
      if (token !== revision) return;
      if (error.code === 'CLIENT_DOCUMENT_AMBIGUOUS') ambiguous();
      else say(error.message || 'No fue posible cargar el cliente.', true);
    } finally {
      if (token === revision) input.setAttribute('aria-busy', 'false');
    }
  }

  function highlight(index) {
    active = index;
    [...list.children].forEach((option, i) => option.setAttribute('aria-selected', String(i === active)));
    const option = list.children[active];
    if (option) {
      input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView?.({ block: 'nearest' });
    }
  }

  function render(items) {
    hide();
    options = items;
    items.forEach((client, index) => {
      const option = doc.createElement('button');
      option.type = 'button';
      option.className = 'quote-client-option';
      option.id = `${list.id}-${index}`;
      option.tabIndex = -1;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const copy = doc.createElement('span');
      copy.className = 'quote-client-option-copy';
      const identity = doc.createElement('strong');
      const detail = doc.createElement('span');
      const title = client.name || 'Sin nombre';
      const id = [client.documentType, client.document].filter(Boolean).join(' ');
      identity.textContent = contactMode() ? title : id;
      detail.textContent = [contactMode() ? id : title, client.phone, client.city,
        client.status === 'INACTIVO' ? 'Inactivo' : ''].filter(Boolean).join(' · ');
      copy.append(identity, detail);
      const arrow = doc.createElement('span');
      arrow.textContent = '›';
      arrow.setAttribute('aria-hidden', 'true');
      option.append(copy, arrow);
      option.addEventListener('mousedown', event => event.preventDefault());
      option.addEventListener('click', () => { void select(client, true); });
      list.append(option);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    // The keyboard can leave the list below the visual viewport. Keep the focused
    // field and its label under the sticky header when revealing the results.
    const top = view.visualViewport?.offsetTop || 0;
    const dock = doc.querySelector('.sale-dock')?.getBoundingClientRect();
    const bottom = Math.min(top + (view.visualViewport?.height || view.innerHeight), dock?.height ? dock.top : Infinity);
    const field = input.getBoundingClientRect();
    const overflow = list.getBoundingClientRect().bottom + 12 - bottom;
    if (doc.activeElement === input && field.top < bottom && overflow > 0) {
      const margin = parseFloat(view.getComputedStyle(input).scrollMarginTop) || 110;
      const distance = Math.min(overflow, field.top - top - margin);
      if (distance > 0) view.scrollBy({ top: distance, behavior: 'instant' });
    }
  }

  async function lookup(query, token) {
    const byContact = contactMode();
    input.setAttribute('aria-busy', 'true');
    say('Buscando coincidencias…');
    try {
      const response = await search(query);
      if (token !== revision || query !== input.value.trim() || locked() || byContact !== contactMode()) return;
      const rows = Array.isArray(response) ? response : response?.items;
      const items = Array.isArray(rows) ? rows.filter(item => documentKey(item?.document)) : [];
      const exact = items.filter(item => comparableNumber(item.document) === comparableNumber(query));
      if (!byContact && exact.length > 1 && new Set(exact.map(item => documentKey(item.document))).size === 1) {
        ambiguous();
        return;
      }
      if (!byContact && exact.length === 1) {
        await select(exact[0]);
        return;
      }
      if (items.length) {
        render(items);
        const total = Number(response?.total);
        if (total > items.length) {
          say(`Mostrando ${items.length} de ${total.toLocaleString('es-CO')}. Escribe más para precisar la búsqueda.`);
        } else {
          say(byContact ? 'Comprueba el documento y elige un cliente.' : 'Selecciona un cliente o continúa escribiendo la cédula.');
        }
      } else {
        hide();
        say(byContact ? 'Sin coincidencias. Prueba con otro nombre o teléfono.' : 'Sin coincidencias. Continúa con los datos del cliente.');
      }
    } catch (error) {
      if (token === revision) {
        hide();
        say(error.message || 'No fue posible consultar clientes. Intenta nuevamente.', true);
      }
    } finally {
      if (token === revision) input.setAttribute('aria-busy', 'false');
    }
  }

  function schedule(event) {
    if (locked()) return;
    cancel();
    // Returning to an existing draft must not overwrite manually edited contact data.
    if (event?.type === 'focus' && !contactMode() && Object.values(fields).some(field => field.value)) return;
    if (!contactMode()) {
      input.setCustomValidity('');
      clearPreviousClient();
    }
    say();
    const query = input.value.trim();
    if (query.length < 2 || (!contactMode() && selectedDocument === documentKey(query))) return;
    const token = revision;
    const wait = event?.type === 'keydown' ? 0 : delay;
    timer = view.setTimeout(() => { void lookup(query, token); }, wait);
  }

  input.addEventListener('input', schedule);
  input.addEventListener('focus', schedule);
  input.addEventListener('keydown', event => {
    if (locked() || event.isComposing) return;
    if (event.key === 'Escape') { cancel(); return; }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (active >= 0) void select(options[active], true);
      else if (options.length) highlight(0);
      else if (input.getAttribute('aria-busy') !== 'true') schedule(event);
      return;
    }
    if (list.hidden || !options.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      highlight(active < 0 ? (direction > 0 ? 0 : options.length - 1) : (active + direction + options.length) % options.length);
    }
  });
  wrap.addEventListener('focusout', event => {
    if (!wrap.contains(event.relatedTarget)) cancel();
  });
  doc.addEventListener('click', event => { if (!event.composedPath().includes(wrap)) cancel(); });
  for (const [key, field] of Object.entries(fields)) {
    field.addEventListener('input', () => {
      filled.delete(key);
      cancel();
    });
  }
  return { cancel };
}
