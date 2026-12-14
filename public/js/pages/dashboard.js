import { APP_CONFIG, withPreview } from '../core/config.js';
import { escapeHtml } from '../core/format.js';
import { guardPage } from '../core/page-guard.js';
import { mountToday } from '../core/dashboard-today.js?v=home-12';
import { getHomeMoment } from '../core/home-moment.js?v=maddy-1';
import { filterByPermission } from '../core/permissions.js';

const MENU_GROUPS = Object.freeze([
  {
    key: 'diario', tone: 'orange', items: [
      { key: 'ventas', label: 'Ventas', description: 'Crear o consultar pedidos', icon: 'clipboard-text', permission: 'ordenes.read', options: [
        { permission: 'ordenes.create', label: 'Nueva orden', description: 'Registrar una venta y sus muebles', href: '/pedido.html' },
        { label: 'Ver órdenes', description: 'Consultar OP, pagos y saldos', href: '/ordenes.html' }
      ] },
      { key: 'cotizaciones', label: 'Cotizaciones', description: 'Crear y hacer seguimiento', icon: 'file-text', permission: 'cotizaciones.read', options: [
        { permission: 'cotizaciones.create', label: 'Nueva cotización', description: 'Cotizar muebles y generar el PDF', href: '/cotizacion.html?nueva=1' },
        { label: 'Ver cotizaciones', description: 'Buscar una propuesta o pasarla a pedido', href: '/cotizaciones.html' }
      ] },
      { key: 'abonos', label: 'Abonos', description: 'Cobrar y emitir recibos', icon: 'wallet', permission: 'abonos.read', href: '/abono.html' },
      { key: 'remisiones', label: 'Remisiones', description: 'Preparar una entrega', icon: 'truck', permission: 'remisiones.read', href: '/remision.html' }
    ]
  },
  {
    key: 'operacion', label: 'Más herramientas', tone: 'gold', items: [
      { key: 'produccion', label: 'Producción', description: 'Preparar solicitudes a fábrica', icon: 'stack', permission: 'produccion.read', href: '/produccion.html' },
      
      { key: 'garantias', label: 'Garantías', description: 'Reportes, visitas y reparaciones', icon: 'clipboard-text', permission: 'agenda.read', href: '/garantias.html' },
      { key: 'agenda', label: 'Agenda', description: 'Entregas y compromisos', icon: 'calendar-dots', permission: 'agenda.read', href: '/agenda.html' },
      { key: 'nomina', label: 'Nómina', description: 'Comprobantes y comisiones', icon: 'wallet', permission: 'nomina.read', href: '/nomina.html' },
      { key: 'recaudos', label: 'Recaudos', description: 'Por sede y medio de pago', icon: 'wallet', permission: 'recaudos.read', href: '/recaudos.html' }
      ,{ key: 'facturacion', label: 'Facturación', description: 'Ritmo, meta mínima y control DIAN', icon: 'file-text', permission: 'facturacion.read', href: '/facturacion.html', available: false }
    ]
  }
]);

function firstName(profile) {
  const value = String(profile?.name || '').trim().split(/\s+/)[0];
  return value || 'equipo Maderarte';
}

function menuItem(item, tone) {
  const permission = item.permission ? ` data-permission="${escapeHtml(item.permission)}"` : '';
  const core = `<span class="dashboard-menu-icon"><img src="/assets/icons/${escapeHtml(item.icon)}.svg" alt="" aria-hidden="true"></span>
    <span class="dashboard-menu-copy"><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.description)}</span></span>`;

  if (item.available === false) {
    return `<div class="dashboard-menu-item is-disabled" aria-disabled="true"${permission}>${core}<span class="dashboard-menu-status">En preparación</span></div>`;
  }

  if (item.href) {
    return `<a class="dashboard-menu-item" data-menu-key="${escapeHtml(item.key)}" aria-label="${escapeHtml(item.label)}" href="${escapeHtml(withPreview(item.href))}"${permission}>${core}<img class="dashboard-menu-caret" src="/assets/icons/caret-right.svg" alt="" aria-hidden="true"></a>`;
  }

  return `<button class="dashboard-menu-item" type="button" data-menu-key="${escapeHtml(item.key)}" aria-label="${escapeHtml(item.label)}" data-tone="${escapeHtml(tone)}" aria-haspopup="dialog" aria-expanded="false" aria-controls="dashboard-menu-sheet"${permission}>
    ${core}<img class="dashboard-menu-caret" src="/assets/icons/caret-right.svg" alt="" aria-hidden="true">
  </button>`;
}

function dailyMenu(group) {
  const panel = (title, items) => `<section class="dashboard-menu-group" data-tone="${group.tone}">
    <h2 class="dashboard-group-heading">${escapeHtml(title)}</h2>
    <div class="dashboard-menu-list">${items.map(item => menuItem(item, group.tone)).join('')}</div>
  </section>`;
  return `<nav id="dashboard-group-diario" class="dashboard-groups" aria-label="Día a día">
    ${panel('Gestión', group.items.slice(0, 2))}
    ${panel('Caja y entregas', group.items.slice(2))}
  </nav>`;
}

function findMenuItem(key) {
  for (const group of MENU_GROUPS) {
    const item = group.items.find(candidate => candidate.key === key);
    if (item) return { ...item, tone: group.tone };
  }
  return null;
}

function optionMarkup(option) {
  if (option.disabled) return `<button class="dashboard-dialog-option" type="button" disabled><span><strong>${escapeHtml(option.label)}</strong><small>${escapeHtml(option.description)}</small></span><span class="status-badge">No disponible</span></button>`;
  return `<a class="dashboard-dialog-option" href="${escapeHtml(withPreview(option.href))}"${option.permission ? ` data-permission="${escapeHtml(option.permission)}"` : ''}><span><strong>${escapeHtml(option.label)}</strong><small>${escapeHtml(option.description)}</small></span><img src="/assets/icons/arrow-right.svg" alt="" aria-hidden="true"></a>`;
}

function bindDashboardInteractions(session) {
  const sheet = document.getElementById('dashboard-menu-sheet');
  const sheetTitle = document.getElementById('dashboard-dialog-title');
  const sheetDescription = document.getElementById('dashboard-dialog-description');
  const sheetOptions = document.getElementById('dashboard-dialog-options');
  const sheetClose = document.getElementById('dashboard-sheet-close');

  let trigger = null;
  const background = [...document.querySelectorAll('.dashboard-page,.dashboard-footer,.dashboard-floating-actions')];
  const panel = sheet?.querySelector('[role="dialog"]');
  const closeSheet = () => {
    if (!sheet) return;
    sheet.classList.remove('active'); sheet.setAttribute('aria-hidden', 'true'); sheet.inert = true;
    document.body.style.overflow = ''; background.forEach(node=>node.inert=false); trigger?.setAttribute('aria-expanded','false'); trigger?.focus();
  };
  const positionSheet = () => {
    if(!trigger || !panel || !sheet.classList.contains('active')) return;
    const mobile=window.matchMedia('(max-width: 760px)').matches;
    if(mobile){panel.style.left='';panel.style.top='';return;}
    const rect=trigger.getBoundingClientRect(), width=panel.offsetWidth;
    panel.style.left=Math.max(16,Math.min(rect.left,window.innerWidth-width-16))+'px';
    panel.style.top=Math.max(16,Math.min(rect.bottom+8,window.innerHeight-panel.offsetHeight-16))+'px';
  };
  const openSheet = (item, button, keyboard = false) => {
    if (!sheet || !sheetTitle || !sheetOptions) return;
    sheet.classList.toggle('keyboard-open', keyboard);
    trigger=button;sheetTitle.textContent=item.label;sheetDescription.textContent='';
    sheetOptions.innerHTML=(item.options || []).map(optionMarkup).join('');
    filterByPermission(sheetOptions.querySelectorAll('[data-permission]'),session);
    sheet.inert=false;sheet.setAttribute('aria-hidden','false');sheet.classList.add('active');
    button.setAttribute('aria-expanded','true');document.body.style.overflow='hidden';positionSheet();
    background.forEach(node=>node.inert=true);
    const focusOptions = () => {
      if (sheet.classList.contains('active') && !panel.contains(document.activeElement)) {
        (sheetOptions.querySelector('a:not([hidden])') || sheetClose)?.focus({ preventScroll: true });
      }
    };
    requestAnimationFrame(focusOptions);
    // Visibility transitions can defer focusability until the opening motion ends.
    setTimeout(focusOptions, 220);
  };
  window.addEventListener('resize',positionSheet);
  sheet.inert=true;
  sheet.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const nodes=[...panel.querySelectorAll('button:not([hidden]), a:not([hidden])')];
    const first=nodes[0],last=nodes.at(-1);
    if(!panel.contains(document.activeElement)){event.preventDefault();(event.shiftKey?last:first)?.focus();return;}
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
    if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  });
  document.querySelectorAll('button.dashboard-menu-item').forEach(button => {
    button.addEventListener('click', event => { const item=findMenuItem(button.dataset.menuKey);if(item)openSheet(item,button,event.detail===0); });
  });

  sheet?.addEventListener('click', event => {
    if (event.target === sheet) closeSheet();
  });
  sheetClose?.addEventListener('click', closeSheet);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && sheet?.classList.contains('active')) closeSheet();
  });

  filterByPermission(document.querySelectorAll('[data-permission]'), session);
}

guardPage({
  permission: 'app.access',
  activeKey: 'inicio',
  title: 'Maddy',
  async render({ session, content }) {
    const moment = getHomeMoment();
    const year = new Date().getFullYear();
    content.innerHTML = `<section class="dashboard-page">
      <header class="home-brand" aria-label="Maddy"><img class="home-maddy-logo" src="/assets/brand/maddy-signature.svg" alt="Maddy" width="120" height="62"></header>
      <section class="home-hero" data-moment="${moment.key}" aria-labelledby="dashboard-greeting">
        <div class="home-greeting"><div class="home-endorsement"><img src="/assets/brand/maderarte-logo-2026.webp" alt=""><img src="/assets/brand/maderarte-wordmark-algerian.png" alt="Maderarte"></div><p>${escapeHtml(moment.dateLabel)}</p><h1 id="dashboard-greeting"><span class="home-greeting-welcome">${escapeHtml(moment.greeting)},</span> <span>${escapeHtml(firstName(session.profile))}</span></h1></div>
        <img class="home-interior" src="${moment.image}" alt="${moment.alt}" width="2172" height="724" fetchpriority="high" decoding="async">
      </section>
      <a class="home-client" data-menu-key="clientes" data-permission="clientes.read" href="${escapeHtml(withPreview('/clientes.html'))}">
        <img src="/assets/icons/magnifying-glass.svg" alt="">Buscar cliente<span><img src="/assets/icons/arrow-right.svg" alt=""></span>
      </a>
      ${dailyMenu(MENU_GROUPS[0])}
      <section class="home-today" id="home-today" aria-label="Agenda de hoy"></section>
      <nav class="home-tools" aria-label="Más herramientas">
        <h2 class="dashboard-group-heading">Más herramientas</h2>
        <div class="dashboard-menu-list">${MENU_GROUPS[1].items.map(item=>menuItem(item,'quiet')).join('')}</div>
      </nav>
    </section>
    <footer class="dashboard-footer" aria-label="Información de Maderarte">
      <img class="dashboard-footer-seal" src="/assets/brand/maderarte-logo-2026.webp" alt="" aria-hidden="true">
      <p class="dashboard-footer-title">Maddy · by Maderarte</p>
      <span class="dashboard-footer-version">VERSIÓN ${escapeHtml(APP_CONFIG.version)} &copy; ${year}</span>
    </footer>
    <div class="dashboard-sheet-overlay" id="dashboard-menu-sheet" aria-hidden="true">
      <section class="dashboard-sheet-content" role="dialog" aria-modal="true" aria-labelledby="dashboard-dialog-title">
        <div class="dashboard-sheet-handle" aria-hidden="true"></div>
        <div class="dashboard-dialog-header"><div><h2 id="dashboard-dialog-title"></h2><p id="dashboard-dialog-description"></p></div><button class="dashboard-dialog-close" id="dashboard-sheet-close" type="button" aria-label="Cerrar"><img src="/assets/icons/x.svg" alt="" aria-hidden="true"></button></div>
        <div class="dashboard-dialog-options" id="dashboard-dialog-options"></div>
      </section>
    </div>`;
    const profile = document.getElementById('dashboard-profile-button');
    // Same permission and route as the profile menu.
    profile?.insertAdjacentHTML('beforebegin', `<a class="dashboard-circle-action home-config" href="${escapeHtml(withPreview('/configuracion.html'))}" aria-label="Configuración" data-permission="config.read"><img src="/assets/icons/gear-six.svg" alt=""></a>`);
    // Agenda already owns reminders on this home; do not duplicate it with a bell.
    document.getElementById('dashboard-notifications-button')?.remove();
    document.getElementById('dashboard-notifications-popover')?.remove();
    const refreshMoment = () => {
      const next = getHomeMoment();
      const hero = content.querySelector('.home-hero');
      content.querySelector('.home-greeting > p').textContent = next.dateLabel;
      content.querySelector('.home-greeting-welcome').textContent = next.greeting + ',';
      if (hero.dataset.moment !== next.key) {
        const art = hero.querySelector('.home-interior');
        art.src = next.image;
        art.alt = next.alt;
        hero.dataset.moment = next.key;
      }
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshMoment(); });
    window.setInterval(() => { if (!document.hidden) refreshMoment(); }, 60000);
    bindDashboardInteractions(session);
    mountToday(document.getElementById('home-today'),session);
  }
});


