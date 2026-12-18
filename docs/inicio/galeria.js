const urls=['inicio.html','inicio.html?cliente','Agenda/index.html'];
const captions=[
  'Inicia una cotización o un pedido con un toque. Busca por nombre o número de documento.',
  'Elige un cliente para ver su pedido y saldo antes de registrar un abono o preparar una remisión.',
  'Consulta las citas y las ventas del día. Marca un pendiente o inicia una nueva operación.'
];
const screens=document.querySelectorAll('iframe');
const buttons=document.querySelectorAll('nav button');
function fit(){
  screens.forEach(frame=>{
    const scale=frame.parentElement.clientWidth/Number(frame.width);
    frame.style.transform='scale('+scale+')';
    frame.parentElement.style.height=Number(frame.height)*scale+'px';
  });
}
function select(n){
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===n)));
  document.querySelector('p').textContent=captions[n];
  document.querySelector('a').href=urls[n];
  screens.forEach(f=>f.src=urls[n]);
  fit();
}
buttons.forEach((b,i)=>b.onclick=()=>select(i));
window.addEventListener('resize',fit);
select(0);
