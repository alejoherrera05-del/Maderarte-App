import { itemIcon } from '../core/furniture-category.js?v=venta-1';
import { createOrderFlow, orderReturnPath, newOperationPath } from '../core/order-flow-context.js';
import { renderSaveFeedback } from '../core/commercial-save-feedback.js';
import { createEntrance } from '../core/maddy-entrance.js?v=1';
import { apiRequest } from '../core/api.js?v=runtime-1';
import { guardStandalonePage } from '../core/page-guard.js';
import { readSessionSnapshot } from '../core/session.js';
import { hasPermission } from '../core/permissions.js';
import { APP_CONFIG } from '../core/config.js';
import { dateTime, escapeHtml as esc } from '../core/format.js';
import { createRemissionSave } from '../core/remission-save.js';
import { currentSandboxId, sandboxLink, bindSandboxBanner } from '../core/order-sandbox-context.js';
const $=id=>document.getElementById('remission-'+id);
const path=n=>sandboxLink('/remision.html?remision='+encodeURIComponent(n)+'&from=remisiones');
const orderPath=n=>orderReturnPath(n);
const flow=createOrderFlow({cover:$('cover'),workflow:$('workflow'),label:'Remisiones'});
const key=n=>n.trim().replace(/\s+/g,' ').toLocaleUpperCase('es');
const silhouette='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/></svg>';
let entrance;
let account=null,manager,locked=false,sequence=0,searchTimer;
const availableUnits = item => item && !item.blocked ? Math.max(0, Math.min(item.pending, item.available ?? item.pending)) : 0;
function button(root,label,run){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>void run());root.append(b);return b;}
function renderPeople(role){
  const list=role==='transporter'?account?.people.transporters:account?.people.assistants;
  const query=key($(role).value),root=$(role+'-people');root.replaceChildren();
  for(const person of (list||[]).filter(p=>!query||key(p.name).includes(query)).slice(0,12)){
    const b=button(root,'',()=>{
      $(role).value=person.name;
      $(role+'-favorite').checked=person.favorite;
      if(role==='transporter'&&['PIALLERO','PROPIETARIO','OTRO'].includes(person.mode)){
        $('mode-person').value=person.mode;
        labelTransporter();
      }
      root.replaceChildren();
      calculate();
    });
    b.className='rm-person';b.setAttribute('aria-pressed',String(key(person.name)===query));b.innerHTML=silhouette+`<span>${esc(person.name)}<small>${person.favorite?'★ Favorito':'Reciente'}</small></span>`;
  }
}
function labelTransporter(){document.querySelector('label[for="remission-transporter"]').textContent=$('mode-person').value==='PIALLERO'?'Nombre del piallero':$('mode-person').value==='PROPIETARIO'?'Nombre del propietario':'Nombre del transportador';}
function selection(){return [...$('items').querySelectorAll('.rm-item')].filter(row=>row.querySelector('[type=checkbox]').checked).map(row=>({itemId:row.dataset.itemId,quantity:Number(row.querySelector('[type=number]').value)}));}
function validQuantity(line) {
  const item = account.position.items.find(candidate => candidate.id === line.itemId);
  return Number.isSafeInteger(line.quantity) && line.quantity > 0 && line.quantity <= availableUnits(item);
}
function calculate(){
  if(!account)return;
  const selected=selection(), sum=selected.reduce((n,i)=>n+i.quantity,0);
  const valid=selected.length>0 && selected.length<=100 && selected.every(validQuantity);
  $('selection').textContent=!selected.length?''
    : selected.length>100?'Máximo 100 muebles por remisión.'
    : !valid?'Revisa la cantidad disponible de cada mueble.'
    : `${sum===1?'1 unidad seleccionada':sum+' unidades seleccionadas'} en ${selected.length} ${selected.length===1?'mueble':'muebles'}.`;
  $('selection').classList.toggle('is-selected',valid);
  $('selection').classList.toggle('is-invalid',!valid && Boolean(selected.length));
  $('all').textContent=selected.length?'Desmarcar':'Marcar disponibles';
  $('physical').disabled=!valid;
  if(!locked){
    $('submit').textContent=valid?'Confirmar despacho · '+sum+(sum===1?' unidad':' unidades'):'Confirmar despacho y crear remisión';
    $('submit').disabled=!manager?.getState().canSave || !account.canDeliver || !valid || !$('physical').checked ||
      !$('transporter').value.trim() || ($('accompanied').checked && !$('assistant').value.trim());
  }
}
function updateItem(row, quantity){
  const check=row.querySelector('[type=checkbox]'), qty=row.querySelector('[type=number]');
  check.checked=quantity>0;
  qty.disabled=!check.checked;
  qty.required=check.checked;
  qty.value=check.checked?String(quantity):'';
  updateQuantity(row);
}
function updateQuantity(row){
  // La revisión física vale para la selección exacta que el asesor verificó.
  $('physical').checked=false;
  const qty=row.querySelector('[type=number]');
  row.classList.toggle('is-selected',!qty.disabled);
  const controls=row.querySelector('.rm-stepper');
  controls.hidden=qty.disabled || Number(qty.max)<=1;
  controls.firstElementChild.disabled=Number(qty.value)<=1;
  controls.lastElementChild.disabled=Number(qty.value)>=Number(qty.max);
}
function toggleAvailable(){
  if(locked || !manager?.getState().canSave || !account?.canDeliver)return;
  const clear=selection().length>0;
  for(const row of $('items').querySelectorAll('.rm-item')){
    if(!row.querySelector('[type=checkbox]').disabled){
      updateItem(row,clear?0:Number(row.querySelector('[type=number]').max));
    }
  }
  calculate();
}
function itemStatus(item,available){
  if(!item.pending && !item.cancelled)return '✓ Despacho completo';
  const status=[];
  if(available)status.push(available+(available===1?' disponible hoy':' disponibles hoy'));
  if(item.pending>available)status.push(item.pending+(item.pending===1?' pendiente':' pendientes'));
  if(item.delivered)status.push(item.delivered+(item.delivered===1?' despachada':' despachadas'));
  if(item.cancelled)status.push(item.cancelled+(item.cancelled===1?' retirada':' retiradas'));
  return status.join(' · ');
}
function renderItems(){
  const root=$('items');root.replaceChildren();
  for(const [index,item] of account.position.items.entries()){
    const row=document.createElement('div'),available=availableUnits(item);
    row.className='rm-item'+(!item.pending&&!item.cancelled?' is-complete':!available?' is-blocked':'');
    if(available && available===item.pending && !item.cancelled && !item.delivered)row.classList.add('is-available');
    row.dataset.itemId=item.id;
    row.innerHTML=`
      <input type="checkbox" id="rm-select-${index}" ${available?'':'disabled'}>
      <label for="rm-select-${index}">
        <img class="rm-furniture" src="${esc(itemIcon(item))}" width="48" height="48" alt="">
        <span>${esc(item.description)}</span>
        <small class="rm-item-status">${esc(itemStatus(item,available))}</small>
        ${item.blocked&&item.pending?`<small>${esc(item.blocked)}</small>`:''}
      </label>
      <div class="rm-stepper" hidden>
        <button type="button" aria-label="Restar una unidad de ${esc(item.description)}">−</button>
        <input id="rm-qty-${index}" type="number" min="1" max="${available}" step="1" inputmode="numeric" disabled aria-label="Cantidad a despachar de ${esc(item.description)}">
        <button type="button" aria-label="Sumar una unidad de ${esc(item.description)}">+</button>
      </div>`;
    const check=row.querySelector('[type=checkbox]'),qty=row.querySelector('[type=number]');
    row.addEventListener('click',event=>{
      if(event.target===row && !check.disabled)check.click();
    });
    check.addEventListener('change',()=>{updateItem(row,check.checked?1:0);calculate();});
    qty.addEventListener('input',()=>{updateQuantity(row);calculate();});
    row.querySelectorAll('button').forEach((control,index)=>control.addEventListener('click',()=>{
      if(index===0)qty.stepDown();else qty.stepUp();
      updateQuantity(row);calculate();
    }));
    root.append(row);
  }
  const choices=account.position.items.filter(item=>availableUnits(item)>0);
  $('all').hidden=choices.length>100 || choices.reduce((n,item)=>n+availableUnits(item),0)<=1;
  calculate();
}
function renderSave(state){
  renderSaveFeedback($('recovery'),$('submit'),state,'Confirmar despacho y crear remisión');
  const hasAvailable=account?.position.items.some(item=>availableUnits(item)>0);
  const canDispatch=account?.canDeliver && hasAvailable;
  locked=state.locked;$('fields').disabled=locked||!canDispatch||!state.canSave;
  const current=state.phase==='confirmed' && new URLSearchParams(window.location.search).get('remision')===state.number;
  const search=$('new-search');
  search.disabled=locked && !current;
  search.setAttribute('aria-label',current?'Nuevo despacho':'Nueva búsqueda');
  search.querySelector('span').textContent=current?'Nuevo despacho':'Buscar otra orden';
  $('query').disabled=locked;for(const control of $('search-form').querySelectorAll('button'))control.disabled=locked;
  $('submit').disabled=!state.canSave||!canDispatch;
  $('form').hidden=Boolean(account && (!account.canDeliver || !account.position.items.some(item=>item.pending>0)));
  $('mode').textContent=account&&!account.canDeliver?'Esta orden no admite despachos.'
    : $('form').hidden?'Todos los muebles de esta orden están despachados o retirados.'
    : account&&!hasAvailable?'Hay muebles pendientes, pero ninguno está disponible para despacho.'
    : state.phase==='disabled'?'Solo consulta. El registro de despachos no está disponible.'
    : '';
  $('form').classList.toggle('is-readonly',!canDispatch || state.phase==='disabled');
  if(state.phase==='ready')calculate();
  const root=$('recovery');root.hidden=current || ['disabled','ready','new'].includes(state.phase);
  if(root.hidden)return;
  if(state.phase==='confirmed'){
    const params=new URLSearchParams(window.location.search);
    if(!account){
      root.querySelector('.commercial-save-message').textContent='Último despacho confirmado en este dispositivo';
      root.querySelector('.commercial-save-steps')?.remove();
    }
    if(params.has('remision'))$('result').after(root);
    if(params.get('remision')!==state.number)button(root,'Abrir remisión',()=>window.location.assign(path(state.number)));
    const target=account?.order.number || params.get('op');
    button(root,target?'Nuevo despacho en '+target:'Nuevo despacho',async()=>{
      if((await manager.startNew()).phase==='new')window.location.assign(newOperationPath('/remision.html',target));
    });
  }else if(!['saving','checking'].includes(state.phase)&&!state.working){
    if(state.phase==='rejected'&&account){
      const target=account.order.number;
      const retry=button(root,'Actualizar cantidades',async()=>{
        retry.disabled=true;$('feedback').textContent='Actualizando las cantidades…';
        try{await selectOrder(target);}finally{retry.disabled=false;}
      });
    }
    if(state.phase!=='rejected')button(root,'Consultar resultado',()=>manager.refresh());
    if(state.phase==='retry')button(root,'Reenviar el mismo intento',()=>manager.retry());
    if(state.phase==='documents')button(root,'Abrir despacho registrado',()=>window.location.assign(path(state.number)));
  }
  if(state.locked){flow.ready();if($('workflow').hidden)entrance?.open();}
}
async function selectOrder(number){
  if(locked)return;clearTimeout(searchTimer);
  const ticket=++sequence;account=null;$('account').hidden=true;$('results').replaceChildren();searchStatus('Consultando cantidades y despachos…','loading');
  try{const {data}=await apiRequest('REMISION_CUENTA',{number});if(ticket!==sequence)return;
    account=data;$('form').reset();$('query').value=number;$('client').textContent=data.order.client;$('address').textContent=[data.order.address,data.order.city].filter(Boolean).join(' · ');$('contact').textContent=[data.order.document,data.order.phone,data.order.alternatePhone].filter(Boolean).join(' · ');$('order-link').textContent=number;$('dispatcher').textContent=data.dispatcher;
    for(const [label,prop] of [['total','quantity'],['dispatched','delivered'],['pending','pending']])$(label).textContent=data.position.items.reduce((n,i)=>n+i[prop],0);
    const cancelled=data.position.items.reduce((n,i)=>n+(i.cancelled||0),0);
    $('cancelled').textContent=cancelled;
    $('cancelled').parentElement.hidden=!cancelled;
    $('notes').value=data.order.notes||'';$('assistant-section').hidden=true;$('assistant').required=false;
    renderItems();labelTransporter();renderPeople('transporter');renderPeople('assistant');
    const agendaId=new URLSearchParams(location.search).get('agenda');
    let fromAgenda=false;
    if(agendaId){
      const agenda=await apiRequest('AGENDA_LISTAR',{number});if(ticket!==sequence)return;
      const planned=agenda.data.items.find(e=>e.id===agendaId&&e.status==='PROGRAMADA');
      if(planned){
        for(const row of $('items').querySelectorAll('.rm-item')){
          const item=planned.items.find(i=>i.id===row.dataset.itemId),check=row.querySelector('[type=checkbox]'),qty=row.querySelector('[type=number]');
          if(item?.remaining>0&&!check.disabled)updateItem(row,Math.min(item.remaining,Number(qty.max)));
        }
        if(planned.notes)$('notes').value=planned.notes;calculate();
        fromAgenda=true;
      }
    }
    $('notes').closest('details').open=Boolean($('notes').value.trim());
    const history=$('history');history.replaceChildren();
    for(const r of [...data.position.history].reverse()){const row=document.createElement('article');row.className='rm-history-row';row.innerHTML=`<strong>${esc(r.number)}</strong><p>${esc(dateTime(r.date))} · Transporta ${esc(r.transporter.name)}</p><p>${esc(r.items.map(i=>i.quantity+' × '+i.description).join(' · '))}</p><a href="${esc(path(r.number))}">Ver remisión y PDF</a>`;history.append(row);}
    $('count').textContent='('+history.children.length+')';
    history.parentElement.hidden=!history.children.length;
    history.parentElement.open=Boolean(history.children.length && (!manager?.getState().canSave ||
      !data.canDeliver || !data.position.items.some(item=>availableUnits(item)>0)));
    searchStatus('');$('clear').hidden=false;
    if(manager?.getState().phase==='rejected')await manager.refresh();
    if(ticket!==sequence)return;
    $('feedback').textContent='';
    $('account').hidden=false;$('error').textContent='';renderSave(manager?.getState()||{phase:'disabled',canSave:false,locked:false});flow.ready();entrance?.open();
    $('back').href=fromAgenda?'/agenda.html':orderPath(number);
    $('back').setAttribute('aria-label',fromAgenda?'Volver a la agenda':'Volver a la orden');
    if(fromAgenda)$('order-link').href=orderPath(number);else $('order-link').removeAttribute('href');
  }catch(e){if(ticket===sequence){
    searchStatus(e.message+' Puedes revisar el número y volver a buscar.','error');
    if(manager?.getState().phase==='rejected')$('feedback').textContent=e.message;
    else flow.fail(e.message);
  }}
}
function searchStatus(message,state='idle'){
  $('search-status').textContent=message;$('search-form').dataset.state=state;
  $('results').setAttribute('aria-busy',String(state==='loading'));
}
function clearSearch(){
  clearTimeout(searchTimer);sequence++;account=null;$('account').hidden=true;$('results').replaceChildren();
  $('clear').hidden=!$('query').value;
  searchStatus('');
}
function renderOrderResults(data){
  const groups=new Map();
  for(const order of data.items){
    const identity=order.document||key(order.client);
    if(!groups.has(identity))groups.set(identity,[]);groups.get(identity).push(order);
  }
  searchStatus(data.items.length?`${data.total} ${data.total===1?'orden encontrada':'órdenes encontradas'}. Elige la que vas a despachar.${data.total>data.items.length?' Hay más resultados; completa el nombre o la cédula.':''}`:'No encontramos órdenes con esos datos. Revisa la cédula o prueba con el nombre del cliente.');
  for(const orders of groups.values()){
    const client=orders[0],group=document.createElement('section');group.className='rm-client-group';
    group.innerHTML=`<header class="rm-client-heading">${silhouette}<div><h2>${esc(client.client)}</h2><p>${esc(client.document||'Sin cédula registrada')}${client.city?' · '+esc(client.city):''}</p></div><span>${orders.length} ${orders.length===1?'OP':'OPs'}</span></header>`;
    for(const order of orders){
      const row=button(group,'',()=>selectOrder(order.number));row.className='rm-order-option';
      const date=order.date?dateTime(order.date).split(',')[0]:'';
      row.innerHTML=`<span class="rm-order-copy"><strong>${esc(order.number)}</strong><span class="rm-order-detail">${esc(order.description||'Consultar muebles y cantidades pendientes')}</span><small>${esc([date,order.address].filter(Boolean).join(' · '))}</small></span><img src="/assets/icons/caret-right.svg" alt="" aria-hidden="true">`;
    }
    $('results').append(group);
  }
}
async function search(){
  clearTimeout(searchTimer);if(locked)return;const query=$('query').value.trim(),ticket=++sequence;account=null;$('account').hidden=true;$('results').replaceChildren();
  if(!query){searchStatus('Escribe una OP, nombre o cédula.');return;}
  if(/^[A-Z]{2}(?:-QA-[A-Z0-9]+)?-OP-\d{4,}$/i.test(query)){await selectOrder(query.toUpperCase());return;}
  searchStatus('Buscando las órdenes del cliente…','loading');
  try{const {data}=await apiRequest('ORDENES_LISTAR',{query,limit:50});if(ticket!==sequence)return;
    const exact=data.items.find(order=>key(order.number)===key(query));
    if(exact){await selectOrder(exact.number);return;}renderOrderResults(data);
  }catch(e){if(ticket===sequence)searchStatus(e.message+' Pulsa Buscar para volver a intentar.','error');}
}
async function openPdf(number){
  const popup=window.open('about:blank','_blank');if(popup)popup.opener=null;
  try{const {data}=await apiRequest('REMISION_PDF_LEER',{number},{timeoutMs:90000});if(data?.mime!=='application/pdf'||!data.base64)throw Error('No se pudo abrir el PDF.');
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0))],{type:'application/pdf'}));
    if(popup)popup.location=url;else{const a=document.createElement('a');a.href=url;a.download=data.name;a.click();}setTimeout(()=>URL.revokeObjectURL(url),120000);
  }catch(e){popup?.close();$('feedback').textContent=e.message;}
}
async function showRemission(number){
  flow.ready();entrance?.open();$('mode').textContent='';
  $('entry').hidden=true;$('result').hidden=false;$('result').textContent='Consultando la remisión…';
  try{const {data:r}=await apiRequest('REMISION_OBTENER',{number}),d=r.document;
    $('back').href=orderPath(r.orderNumber);$('back').setAttribute('aria-label','Volver a la orden');
    const units=d.items.reduce((n,item)=>n+Number(item.quantity),0);
    const role=d.transporter.mode==='PROPIETARIO'?'Propietario':d.transporter.mode==='PIALLERO'?'Piallero':'Transportador';
    $('result').innerHTML=`
      <div class="document-top">
        <img src="/assets/icons/check.svg" alt="">
        <div><p>Despacho registrado</p><h2>${esc(r.number)}</h2></div>
        <time>${esc(dateTime(d.date))}</time>
      </div>
      <div class="document-client">
        <a href="${esc(orderPath(r.orderNumber))}">${esc(r.orderNumber)}</a>
        <h3>${esc(d.client.name)}</h3><p>${esc([d.client.address,d.client.city].filter(Boolean).join(' · '))}</p>
      </div>
      <div class="document-total">${units===1?'1 unidad':units+' unidades'}</div>
      <ul class="rm-doc-items">${d.items.map(i=>`<li><span>${esc(i.quantity)} × ${esc(i.description)}</span>
        <small>${i.pendingAfter===0?'Mueble completo':esc(i.pendingAfter)+(i.pendingAfter===1?' pendiente':' pendientes')}</small></li>`).join('')}</ul>
      <dl class="document-lines">
        <div><dt>${role}</dt><dd>${esc(d.transporter.name)}</dd></div>
        ${d.assistant?`<div><dt>Acompaña</dt><dd>${esc(d.assistant)}</dd></div>`:''}
        <div><dt>Despacha</dt><dd>${esc(d.dispatcher)}</dd></div>
        ${d.notes?`<div class="document-note"><dt>Indicaciones</dt><dd>${esc(d.notes)}</dd></div>`:''}
      </dl>
      ${r.complete?'':'<p>El despacho ya se registró. Falta completar el PDF.</p>'}
      <div class="document-actions"></div>`;
    const actions=$('result').querySelector('.document-actions');
    if(r.complete)button(actions,'Abrir PDF',()=>openPdf(number)).className='document-pdf';
    else if(manager && (manager.getState().canSave || (manager.hasJournal()
      && (await apiRequest('REMISION_CAPACIDADES',{}).catch(()=>null))?.data?.enabled===true))){
      const complete=button(actions,'Completar PDF',async()=>{
        complete.disabled=true;
        try{$('feedback').textContent='Generando y archivando la remisión…';await apiRequest('REMISION_DOCUMENTOS_FINALIZAR',{number},{timeoutMs:150000});$('feedback').textContent='';await showRemission(number);}
        catch(e){$('feedback').textContent=e.message;complete.disabled=false;}
      });
    }
    if(manager?.getState().phase==='confirmed' && manager.getState().number===number)button(actions,'Otro despacho de esta orden',async()=>{if((await manager.startNew()).phase==='new')window.location.assign(sandboxLink('/remision.html?op='+encodeURIComponent(r.orderNumber)+'&from=remisiones'));});
  }catch(e){$('result').textContent=e.message;button($('result'),'Volver a intentar',()=>showRemission(number));}
}
guardStandalonePage({permission:'remisiones.read',async render({session}){
  $('app').hidden=false;
  entrance=createEntrance({cover:$('cover'),workflow:$('workflow'),input:$('query'),newSearch:$('new-search'),onReturn:()=>{
    if(locked){
      const state=manager?.getState();
      if(state?.phase==='confirmed' && state.number===new URLSearchParams(window.location.search).get('remision')){
        void manager.startNew().then(next=>{if(next.phase==='new')window.location.assign(sandboxLink('/remision.html'));});
      }
      return false;
    }
    flow.clear();window.history.replaceState(null,'',sandboxLink('/remision.html'));$('entry').hidden=false;$('result').hidden=true;$('query').value='';clearSearch();}});
bindSandboxBanner($('app'));$('version').textContent=`Maderarte · Sistema Maddy · v${APP_CONFIG.version} · ${new Date().getFullYear()}`;
  const params=new URLSearchParams(location.search),op=params.get('op'),number=params.get('remision');if(op){$('back').href=orderPath(op);$('back').setAttribute('aria-label','Volver a la orden');}
  $('search-form').addEventListener('submit',e=>{e.preventDefault();void search();});
  $('query').addEventListener('input',()=>{clearSearch();if($('query').value.trim().length>=3)searchTimer=setTimeout(()=>void search(),450);});
  $('clear').addEventListener('click',()=>{$('query').value='';clearSearch();$('query').focus();});
  $('all').addEventListener('click',toggleAvailable);
  $('form').addEventListener('input',event=>{
    if(event.target.closest('.rm-item'))return;
    $('error').textContent='';calculate();
  });
  $('form').addEventListener('keydown',event=>{
    if(event.key==='Enter' && event.target.tagName==='INPUT')event.preventDefault();
  });
  $('mode-person').addEventListener('change',labelTransporter);
  for(const role of ['transporter','assistant'])$(role).addEventListener('input',()=>{const person=(role==='transporter'?account?.people.transporters:account?.people.assistants)?.find(p=>key(p.name)===key($(role).value));$(role+'-favorite').checked=person?.favorite===true;renderPeople(role);});
  $('accompanied').addEventListener('change',()=>{$('assistant-section').hidden=!$('accompanied').checked;$('assistant').required=$('accompanied').checked;if($('accompanied').checked)$('assistant').focus();});
  if(hasPermission(session,'remisiones.create'))try{
    manager=createRemissionSave({uid:session.profile.uid,scope:currentSandboxId(),request:apiRequest,durable:localStorage,temporary:sessionStorage,locks:navigator.locks,crypto:window.crypto,activeUid:()=>readSessionSnapshot()?.profile.uid||'',onState:renderSave});await manager.refresh();window.addEventListener('storage',e=>{if(e.key===manager.key)void manager.refresh();});
  }catch{$('mode').textContent='No se pudo asegurar la recuperación del despacho. Puedes consultar las remisiones.';}
  if(number)await showRemission(number);else if(op&&!locked)await selectOrder(op);
  $('form').addEventListener('submit',async e=>{
    e.preventDefault();if(locked||!account?.canDeliver||!manager?.getState().canSave)return;
    const items=selection();
    if(!items.length||items.length>100||!items.every(validQuantity)){$('error').textContent='Selecciona al menos un mueble y revisa las cantidades disponibles para despacho.';return;}
    if(!$('transporter').value.trim()||($('accompanied').checked&&!$('assistant').value.trim())||!$('physical').checked){$('error').textContent='Completa los responsables y la verificación física.';return;}
    $('error').textContent='';const result=await manager.save({number:account.order.number,fingerprint:account.position.fingerprint,items,transporter:{name:$('transporter').value.trim(),mode:$('mode-person').value,favorite:$('transporter-favorite').checked},assistant:{name:$('accompanied').checked?$('assistant').value.trim():'',favorite:$('accompanied').checked&&$('assistant-favorite').checked},notes:$('notes').value.trim(),physicalCheck:true});
    if(result.phase==='confirmed')window.location.assign(path(result.number));
  });
}});


