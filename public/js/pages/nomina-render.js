import {payrollDocument} from '../core/payroll-document.js';

export async function renderPayroll(d, target) {
  if (d.documentKind !== 'payroll' || !d.number || !d.employee || !Array.isArray(d.lines)) throw Error('Invalid payroll document');
  document.body.className = 'payroll-print';
  const limits = {conceptLimit: 8, saleLimit: 9};
  // Repartir filas antes de imprimir. El cierre solo aparece en la última página de conceptos.
  for (;;) {
    target.innerHTML = payrollDocument(d, limits);
    await Promise.all([...target.querySelectorAll('img')].map(i => i.decode()));
    await document.fonts.ready;
    const pages = [...target.querySelectorAll('.np-paper')];
    let retry = false;
    for (const page of pages) {
      const footer = page.querySelector('footer');
      const overlaps = () => footer.previousElementSibling.getBoundingClientRect().bottom > footer.getBoundingClientRect().top - 6;
      if (overlaps()) page.classList.add('np-compact');
      if (!overlaps()) continue;
      const key = page.querySelector('.np-annex') ? 'saleLimit' : 'conceptLimit';
      const rows = page.querySelectorAll('tbody tr').length;
      if (rows <= 1 && limits[key] === 1) throw Error('El contenido supera una página de nómina.');
      limits[key] = Math.max(1, Math.min(limits[key] - 1, rows > 1 ? rows - 1 : limits[key] - 1));
      retry = true;
      break;
    }
    if (!retry) return {pages: pages.length};
  }
}
