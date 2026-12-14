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
  let clientDetails;
  let active = -1;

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
  grid.addEventListener('input', refreshClient);
  refreshClient();

  if (fromQuote) {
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
  }
  id('sale-more').addEventListener('click', () => id('quote-add-item').click());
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
  function track() {
    // Printing can replace the editor DOM without a page navigation.
    if (!form.isConnected) return;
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
  select(0);
  window.addEventListener('scroll', track, { passive: true });
  window.addEventListener('resize', track);
  window.addEventListener('pageshow', track);
  return {
    refreshClient,
    reveal(input) {
      if (clientDetails && grid.contains(input)) clientDetails.open = true;
      if (input.closest('.quote-item-essential')) input.closest('.quote-item').classList.add('show-source');
    }
  };
}
