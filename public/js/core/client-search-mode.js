// A contact query never becomes the document for the sale or its draft.
export function bindClientSearchMode(input, lookup) {
  const label = input.labels[0];
  const button = input.closest('.quote-client-lookup').querySelector('[data-client-mode]');
  const original = { label: label.textContent, placeholder: input.placeholder, inputMode: input.inputMode };
  let previous = '';
  function change(contact) {
    input.dataset.searchMode = contact ? 'contact' : 'document';
    label.textContent = contact ? 'Nombre o teléfono' : original.label;
    input.placeholder = contact ? 'Busca un cliente registrado' : original.placeholder;
    input.inputMode = contact ? 'text' : original.inputMode;
    button.textContent = contact ? 'Usar cédula' : 'Nombre o teléfono';
    button.setAttribute('aria-label', contact ? 'Volver a cédula o NIT' : 'Buscar por nombre o teléfono');
  }
  button.addEventListener('click', () => {
    if (input.readOnly || input.disabled) return;
    lookup.cancel();
    const contact = input.dataset.searchMode !== 'contact';
    if (contact) previous = input.value;
    change(contact);
    input.value = contact ? '' : previous;
    input.focus();
    input.dispatchEvent(new input.ownerDocument.defaultView.Event('input', { bubbles: true }));
  });
  return {
    selected() { change(false); previous = ''; },
    draftValue() { return input.dataset.searchMode === 'contact' ? previous : input.value; }
  };
}
