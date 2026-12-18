const scenes = [
  ['Buenos días', '../../public/assets/banners/maddy-morning-v1.png'],
  ['Buenas tardes', '../../public/assets/banners/maddy-afternoon-v1.png'],
  ['Buenas noches', '../../public/assets/banners/maddy-night-v1.png']
];

function renderCover() {
  const now = new Date();
  const timeZone = 'America/Bogota';
  const hour = Number(now.toLocaleString('es-CO',{timeZone,hour:'numeric',hourCycle:'h23'}));
  const current = hour < 5 || hour >= 18 ? 2 : hour < 12 ? 0 : 1;
  const preview = ['manana','tarde','noche'].indexOf(new URLSearchParams(location.search).get('luz'));
  const scene = preview < 0 ? current : preview;
  const date = now.toLocaleDateString('es-CO',{timeZone,weekday:'long',day:'numeric',month:'long'});
  const label = date[0].toUpperCase()+date.slice(1);
  const task = ([cmd,img,text]) => btn(cmd,
    `<span class="glyph">${icon(img)}</span>${text}${arrow}`,'operation');
  const group = (title,items) => `<section><h2>${title}</h2><div class="pair">${items.map(task).join('')}</div></section>`;

  $('header').innerHTML = `<div class="wrap controls">
    <button class="avatar" data-cmd="Cuenta" aria-label="Cuenta de Ana Pérez">AP</button>
    ${btn('sede',site+icon('caret-down'),'location')}
    <button class="calendar" data-cmd="Agenda" aria-label="Agenda de hoy">${icon('calendar-dots')}</button>
    ${btn('menu',icon('dots-three')+'<span>Menú</span>','open-menu')}
  </div>`;
  $('main').innerHTML = `<div class="wrap">
    <section class="cover scene${scene}">
      <img class="showroom" alt="" src="${scenes[scene][1]}" fetchpriority="high">
      ${mark}
      <div class="welcome">
        <time>${label.replace(/ de /,'<span class="month"> de ')}${label.includes(' de ')?'</span>':''}</time>
        <h1>${scenes[scene][0]}, <span>Ana</span></h1>
      </div>
    </section>
    <button data-cmd="Clientes" class="lookup">
      ${icon('magnifying-glass')}<span>Buscar cliente<span class="long">, pedido o cotización</span></span>
      <span class="enter">${icon('arrow-right')}</span>
    </button>
    <div class="operations">
      ${group('Ventas',actions.slice(0,2))}
      ${group('Caja y entregas',actions.slice(2))}
    </div>
  </div>`;
}

function coverMenu() {
  const section = (heading,items) => `<section><h3>${heading}</h3>${items.map(([label,img]) =>
    btn(label,icon(img)+label+arrow,'row')).join('')}</section>`;
  show('Menú',`<div class="groups">
    ${section('Consultas',[['Clientes','users-three'],['Historial','folder-open'],['Cotizaciones','file-text'],['Pedidos','clipboard-text']])}
    ${section('Operación',[['Agenda','calendar-dots'],['Abonos','wallet'],['Remisiones','truck'],['Garantías','folder-open'],['Producción','stack']])}
    ${section('Administración',tools[2][1])}</div>`,'all-tools');
}

function coverSite() {
  show('Elegir sede',['Principal','Terraplaza'].map((name,n) =>
    btn('set'+name,`<span class="store branch${n}"></span>${name}${name===site?icon('check'):''}`,'row')).join(''));
}
