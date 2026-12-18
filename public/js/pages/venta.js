// Both entry points keep a single form. Navigation moves focus without saving.
export function bindSaleEditor({ fromQuote }) {
  const id = key => document.getElementById(key);
  const form = id('quote-form');
  const client = id('sale-client');
  const grid = client.querySelector('.quote-field-grid-client');
  const steps = [...document.querySelectorAll('.sale-steps button')];
  const sections = steps.map(button => id(button.dataset.saleGo));
  const next = id('sale-next');
  const email = id('quote-client-email');
  const name = id('quote-client-name');
  const identity = form.querySelector('.sale-identity');
  const noEmail = id('sale-no-email');
  const dock = next.parentElement;
  const location = document.querySelector('.sale-location');
  const search = id('quote-client-document');
  const phone = id('quote-client-phone');
  const addContact = id('sale-enter-contact');
  const compact = id('sale-customer');
  const required = [...grid.querySelectorAll('input[required]')];
  let clientDetails;
  let active = -1;
  let enteringContact = false;

  // Keep the original fields mounted. Drafts, validation and the PDF use
  // the very same values whether a customer is collapsed or being edited.
  function contactState(mode) {
    const expanded = mode === 'edit';
    const chosen = mode === 'chosen';
    client.classList.toggle('looking-up', mode === 'search');
    grid.hidden = chosen;
    compact.hidden = !chosen;
    addContact.hidden = mode !== 'search' || search.readOnly;
    addContact.setAttribute('aria-expanded', String(expanded));
    compact.setAttribute('aria-expanded', String(expanded));
    if (chosen) {
      compact.querySelector('strong').textContent = name.value.trim();
      compact.querySelector('small').textContent = [search.value, phone.value].filter(Boolean).join(' · ');
      compact.querySelector('.sale-monogram').textContent = name.value.trim().split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase();
    }
  }
  function summarizeContact() {
    if (fromQuote || search.dataset.searchMode === 'contact' || search.validity.customError ||
        grid.querySelector('[aria-invalid="true"]') || required.some(field => !field.value.trim())) return;
    contactState('chosen');
  }
  function editContact() {
    enteringContact = true;
    if (search.dataset.searchMode === 'contact') grid.querySelector('[data-client-mode]').click();
    contactState('edit');
    search.focus({ preventScroll: true });
    search.select();
  }

  function refreshClient() {
    const label = name.value.trim();
    identity.hidden = !label;
    identity.textContent = label;
    noEmail.hidden = email.readOnly || !!email.value.trim();
  }

  noEmail.addEventListener('click', () => {
    if (email.disabled || email.readOnly || email.value.trim()) return;
    email.value = 'N/A';
    email.dispatchEvent(new window.Event('input', { bubbles: true }));
    id('quote-client-address').focus();
  });
  grid.addEventListener('input', event => {
    refreshClient();
    if (event.target === search && !fromQuote) {
      const byId = search.dataset.searchMode !== 'contact';
      const populated = [...grid.querySelectorAll('input')].some(field => field !== search && field.value.trim());
      contactState(byId && (enteringContact || search.value.trim() || populated) ? 'edit' : 'search');
    }
  });
  refreshClient();

  if (fromQuote) {
    addContact.hidden = true;
    form.classList.add('from-quote');
    clientDetails = document.createElement('details');
    clientDetails.className = 'sale-contact';
    const summary = document.createElement('summary');
    const customer = document.createElement('strong');
    const contact = document.createElement('span');
    customer.textContent = name.value;
    contact.textContent = [id('quote-client-document').value, id('quote-client-phone').value].filter(Boolean).join(' · ');
    summary.append(customer, contact);
    grid.before(clientDetails);
    clientDetails.append(summary, grid);
    for (const card of form.querySelectorAll('.quote-item')) {
      const details = card.querySelector('.quote-item-details');
      details.open = false;
      const hasExtras = [...details.querySelectorAll('[data-field]')].some(field => field.value.trim());
      const count = details.querySelectorAll('.quote-photo-thumb').length;
      details.hidden = !hasExtras && !count;
      details.querySelector('summary').textContent = 'Ver detalles' + (count ? ' · ' + count + (count === 1 ? ' foto' : ' fotos') : '');
    }
  } else {
    addContact.addEventListener('click', editContact);
    compact.addEventListener('click', editContact);
    const hasContact = [...grid.querySelectorAll('input')].some(field => field.value.trim());
    contactState(hasContact ? 'edit' : 'search');
  }
  document.addEventListener('click', event => {
    if (location.open && !location.contains(event.target)) location.open = false;
  });
  location.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      location.open = false;
      location.querySelector('summary').focus();
    }
  });

  function select(index) {
    if (index === active) return;
    active = index;
    steps.forEach((button, i) => {
      if (index === i) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    dock.hidden = index === steps.length - 1;
    dock.classList.toggle('show-due', sections[index].id === 'sale-payment');
    next.textContent = steps[index + 1]?.textContent || 'Cierre';
  }
  function editingStep() {
    const field = document.activeElement;
    if (!field?.matches?.('input,textarea,select,[contenteditable="true"]')) return -1;
    const rect = field.getBoundingClientRect();
    if (rect.bottom <= steps[0].parentElement.getBoundingClientRect().bottom || rect.top >= window.innerHeight) return -1;
    return sections.findIndex(section => section.contains(field));
  }
  function track() {
    // Printing can replace the editor DOM without a page navigation.
    if (!form.isConnected) return;
    const editing = editingStep();
    if (editing >= 0) { select(editing); return; }
    if (id('quote-workspace').hidden || !window.scrollY) { select(0); return; }
    const edge = steps[0].parentElement.getBoundingClientRect().bottom + 30;
    const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3;
    let index = 0;
    for (let i = 1; i < sections.length; i++) {
      if (sections[i].getBoundingClientRect().top <= edge) index = i;
    }
    // A short last section may share the viewport with the requested one.
    const requested = sections.findIndex(section => section.querySelector('h2') === document.activeElement);
    if (atEnd && requested >= 0 && sections[requested].getBoundingClientRect().top >= edge - 44) {
      select(requested);
    } else {
      select(atEnd ? steps.length - 1 : index);
    }
  }
  function visit(section) {
    if (!section) return;
    if (section !== client) summarizeContact();
    const heading = section.querySelector('h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    section.scrollIntoView?.({ block: 'start' });
    select(sections.indexOf(section));
  }
  for (const button of document.querySelectorAll('[data-sale-go]')) {
    button.addEventListener('click', () => visit(id(button.dataset.saleGo)));
  }
  next.addEventListener('click', () => visit(sections[active + 1]));
  form.addEventListener('focusin', event => {
    const index = sections.findIndex(section => section.contains(event.target));
    if (index >= 0) select(index);
  });
  select(0);
  window.addEventListener('scroll', track, { passive: true });
  window.addEventListener('resize', track);
  window.addEventListener('pageshow', track);
  return {
    refreshClient,
    clientSelected(explicit) {
      if (!fromQuote) contactState('edit');
      refreshClient();
      if (explicit) {
        summarizeContact();
        if (!compact.hidden) {
          compact.focus({ preventScroll: true });
          if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
    },
    summarizeContact,
    reveal(input) {
      if (clientDetails && grid.contains(input)) clientDetails.open = true;
      if (!fromQuote && grid.contains(input)) contactState('edit');
      input.closest('.quote-item')?.classList.remove('is-compact');
      if (input.closest('.quote-item-essential')) input.closest('.quote-item').classList.add('show-source');
    }
  };
}
