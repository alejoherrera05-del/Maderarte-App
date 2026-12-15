import { clearFormDrafts } from './form-draft.js?v=device-1';
import { APP_CONFIG, withPreview } from './config.js';
import { apiRequest, ApiError } from './api.js?v=sandbox-1';
import { clearSessionSnapshot, getDeviceMetadata, readSessionSnapshot, writeSessionSnapshot } from './session.js';

const FIREBASE_BASE = 'https://identitytoolkit.googleapis.com/v1';
export const SESSION_REVALIDATE_AFTER_MS = 5 * 60 * 1000;

async function firebaseRequest(endpoint, payload, signal) {
  const response = await fetch(`${FIREBASE_BASE}/${endpoint}?key=${encodeURIComponent(APP_CONFIG.firebase.apiKey)}`, {
    method: 'POST',
    signal,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify(payload)
  });
  const body = await response.json().catch(error => {
    if (signal?.aborted || error?.name === 'AbortError') throw error;
    return {};
  });
  if (!response.ok) {
    const code = String(body?.error?.message || 'FIREBASE_ERROR');
    const messages = {
      EMAIL_NOT_FOUND: 'No existe una cuenta con ese correo.',
      INVALID_PASSWORD: 'La contraseña no es correcta.',
      INVALID_LOGIN_CREDENTIALS: 'El correo o la contraseña no son correctos.',
      USER_DISABLED: 'Esta cuenta está deshabilitada.',
      EMAIL_EXISTS: 'La cuenta ya existe. Ingresa con tu cuenta autorizada de Maderarte.',
      WEAK_PASSWORD: 'La contraseña debe tener al menos seis caracteres.',
      TOO_MANY_ATTEMPTS_TRY_LATER: 'Se bloquearon temporalmente los intentos. Inténtalo más tarde.'
    };
    throw new ApiError(messages[code] || 'No fue posible validar la cuenta.', { code, status: response.status });
  }
  return body;
}

export async function signIn(email, password, remember = false, onOpeningSession) {
  if (APP_CONFIG.preview.enabled) return createPreviewSession(remember ? 'local' : 'session');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25_000);
  let firebase;
  try {
    firebase = await firebaseRequest('accounts:signInWithPassword', {
      email: String(email || '').trim().toLowerCase(),
      password: String(password || ''),
      returnSecureToken: true
    }, controller.signal);
  } catch (error) {
    if (controller.signal.aborted || error?.name === 'AbortError') {
      throw new ApiError('No se pudo verificar tu cuenta a tiempo. Intenta ingresar de nuevo.', { code: 'IDENTITY_TIMEOUT', transient: true });
    }
    throw error;
  } finally { window.clearTimeout(timer); }
  if (!firebase?.idToken) throw new ApiError('No se pudo verificar tu cuenta. Intenta ingresar de nuevo.');
  onOpeningSession?.();
  const response = await apiRequest('AUTH_LOGIN', {
    firebaseIdToken: firebase.idToken,
    device: getDeviceMetadata(),
    persistent: Boolean(remember)
  });
  return writeSessionSnapshot(response.data, remember ? 'local' : 'session');
}

export async function createFirebaseAccount(email, password) {
  return firebaseRequest('accounts:signUp', {
    email: String(email || '').trim().toLowerCase(),
    password: String(password || ''),
    returnSecureToken: true
  });
}

export async function signInFirebaseOnly(email, password) {
  return firebaseRequest('accounts:signInWithPassword', {
    email: String(email || '').trim().toLowerCase(),
    password: String(password || ''),
    returnSecureToken: true
  });
}

export async function sendPasswordReset(email) {
  if (APP_CONFIG.preview.enabled) return { preview: true };
  return firebaseRequest('accounts:sendOobCode', {
    requestType: 'PASSWORD_RESET',
    email: String(email || '').trim().toLowerCase()
  });
}

async function validateSessionRemote({ allowCachedOnTransient = true } = {}) {
  try {
    const response = await apiRequest('AUTH_SESSION_VALIDATE', { device: getDeviceMetadata() });
    const cached = readSessionSnapshot();
    return writeSessionSnapshot(response.data, cached?.persistence || 'session');
  } catch (error) {
    const cached = readSessionSnapshot();
    if (allowCachedOnTransient && error?.transient && cached) return { ...cached, offline: true };
    if (!error?.transient) clearSessionSnapshot();
    throw error;
  }
}

export async function validateSession({ allowCachedOnTransient = true, preferCache = false } = {}) {
  if (APP_CONFIG.preview.enabled) return createPreviewSession('session');
  const cached = readSessionSnapshot();
  if (preferCache && cached) {
    return {
      ...cached,
      cacheFirst: true,
      needsRevalidation: Date.now() - Number(cached.validatedAt || 0) >= SESSION_REVALIDATE_AFTER_MS
    };
  }
  return validateSessionRemote({ allowCachedOnTransient });
}

export async function revalidateSession({ allowCachedOnTransient = true } = {}) {
  if (APP_CONFIG.preview.enabled) return createPreviewSession('session');
  return validateSessionRemote({ allowCachedOnTransient });
}

export async function logout() {
  try {
    if (!APP_CONFIG.preview.enabled) await apiRequest('AUTH_LOGOUT', { device: getDeviceMetadata() }, { timeoutMs: 8_000 });
  } catch {
    // La limpieza local debe ejecutarse incluso si la red falla.
  } finally {
    try { clearFormDrafts(); } catch { /* Storage may be unavailable. */ }
    clearSessionSnapshot();
  }
}

export async function activateInvitation(token, firebaseIdToken, persistence = 'session') {
  const response = await apiRequest('INVITACION_ACTIVAR', {
    token: String(token || '').trim(),
    firebaseIdToken,
    device: getDeviceMetadata(),
    persistent: persistence === 'local'
  });
  return writeSessionSnapshot(response.data, persistence);
}

export async function validateInvitation(token) {
  const response = await apiRequest('INVITACION_VALIDAR', { token: String(token || '').trim() });
  return response.data;
}

export function loginRedirect(next = window.location.pathname + window.location.search) {
  const url = new URL(APP_CONFIG.loginPath, window.location.origin);
  const safeNext = String(next || '').startsWith('/') ? String(next) : APP_CONFIG.homePath;
  url.searchParams.set('next', safeNext);
  if (APP_CONFIG.preview.enabled) url.searchParams.set('preview', '1');
  return `${url.pathname}${url.search}`;
}

export function createPreviewSession(persistence = 'session') {
  const session = {
    profile: {
      uid: 'preview-local',
      email: 'vista@local.test',
      name: 'Vista local',
      role: 'PROPIETARIO',
      status: 'ACTIVO',
      mainBranch: 'MP',
      branches: ['MP', 'TP']
    },
    permissions: ['*'],
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString()
  };
  return writeSessionSnapshot(session, persistence);
}

export function previewApiData(action, payload = {}) {
  if (!APP_CONFIG.preview.enabled) return null;
  const common = { status: 'success', code: 'PREVIEW_LOCAL', msg: 'Vista local sin datos comerciales.', requestId: 'PREVIEW-LOCAL' };
  if (action.startsWith('ACTIVIDAD_')) {
    const items = [
      {id:'sample-1',actor:'Administración · muestra',date:'2026-09-16T20:15:00Z',module:'EQUIPO',action:'PERMISOS_INDIVIDUALES',reference:'Persona de muestra',status:'CONFIRMADA',device:'Equipo de muestra',browser:'Safari',platform:'iOS',hasBefore:true,changes:[{field:'Permisos',before:'app.access, config.read',after:'app.access, config.read, auditoria.read'}]},
      {id:'sample-2',actor:'Operación · muestra',date:'2026-09-16T17:30:00Z',module:'PRODUCCION',action:'PRODUCCION_REGISTRAR',reference:'Mueble de muestra',status:'CONFIRMADA',device:'Computador de muestra',hasBefore:true,changes:[{field:'Estado de producción',before:'EN_FABRICACION',after:'EN_BODEGA'}]}
    ];
    if(action==='ACTIVIDAD_OBTENER')return {...common,data:items.find(x=>x.id===payload.id)||items[0]};
    const filtered=items.filter(x=>(!payload.module||x.module===payload.module)&&(!payload.actor||x.actor===payload.actor)&&(!payload.status||x.status===payload.status)&&(!payload.query||JSON.stringify(x).toLowerCase().includes(payload.query.toLowerCase()))&&(!payload.from||x.date.slice(0,10)>=payload.from)&&(!payload.to||x.date.slice(0,10)<=payload.to));
    return {...common,data:{items:filtered,total:filtered.length,hasMore:false,modules:['EQUIPO','PRODUCCION'],actors:items.map(x=>x.actor)}};
  }
  if (action === 'DASHBOARD_RESUMEN') return { ...common, data: { metrics: { activeOrders: 0, pendingBalance: 0, pendingProduction: 0, readyDelivery: 0 }, priorities: [], mode: 'PREPARACION' } };
  if (action === 'FACTURACION_RESUMEN') {
    const today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Bogota'}),ago=days=>new Date(Date.now()-days*86400000).toISOString().slice(0,10),recent=[{id:'sample-invoice',date:ago(8),branch:'MP',prefix:'FE',number:'1042',cufe:'muestra'.repeat(16),amount:6800000,status:'FIRMADA',orders:['MP-0084'],client:'Cliente de muestra',notes:'',source:'MANUAL_FACTURATECH',registeredAt:ago(8)}];
    return {...common,msg:'Datos demostrativos locales.',data:{today,config:{minimumMonthly:20000000,minimumWeekly:2,warningDays:5,urgentDays:8},alert:{level:'urgent',message:'Ojo: llevas 8 días sin registrar una factura firmada.',daysSince:8},month:{key:today.slice(0,7),total:6800000,count:1,target:20000000,remaining:13200000,progress:34,expectedToDate:18000000},week:{from:today,to:today,count:0,target:2,remaining:2},last:recent[0],recent,candidates:[{number:'MP-0091',date:ago(18),branch:'MP',document:'1061000001',client:'María López',total:7400000,status:'ACTIVA'},{number:'MP-0095',date:ago(10),branch:'MP',document:'1061000002',client:'Carlos Ruiz',total:5350000,status:'ACTIVA'},{number:'TP-0048',date:ago(6),branch:'TP',document:'1061000003',client:'Ana Muñoz',total:9200000,status:'ACTIVA'}],enabled:false,setup:true}};
  }
  if (action === 'CLIENTES_LISTAR') return { ...common, data: { items: [], total: 0 } };
  if (action === 'CLIENTE_OBTENER') return { ...common, data: null };
  if (action === 'ORDENES_LISTAR') return { ...common, data: { items: [], total: 0 } };
  if (action === 'ORDEN_OBTENER') return { ...common, data: null };
  if (action === 'COTIZACIONES_LISTAR') {
    const ago = days => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const items = [
      { number: 'MP-0251', date: ago(2), branch: 'MP', document: '1061760852', client: 'María Fernanda López', phone: '3125559081', description: 'Sofá Oslo, poltronas Nova y mesa Mandala', observations: 'Cliente revisando tonos finales de tela antes de confirmar.', subtotal: 7300000, discount: 300000, total: 7000000, validityDays: 15, deliveryTime: '25–30 días', paymentTerms: '', status: 'ACTIVA', convertedOrder: '', pdfUrl: '', advisor: 'Alejandro Herrera' },
      { number: 'TP-0128', date: ago(6), branch: 'TP', document: '1029456721', client: 'Carolina Ruiz', phone: '3154408921', description: 'Sala Canoa y mesa de centro', observations: 'Solicitó comparar dos opciones de tela antes de tomar decisión.', subtotal: 4950000, discount: 150000, total: 4800000, validityDays: 15, deliveryTime: '25–30 días', paymentTerms: '', status: 'ACTIVA', convertedOrder: '', pdfUrl: '', advisor: 'Laura Gómez' },
      { number: 'MP-0247', date: ago(10), branch: 'MP', document: '76311842', client: 'Sergio Muñoz', phone: '3007182045', description: 'Comedor Mándala 6 puestos', observations: 'Pendiente confirmar acabado de madera y fecha estimada de entrega.', subtotal: 9350000, discount: 0, total: 9350000, validityDays: 15, deliveryTime: '25–30 días', paymentTerms: '', status: 'EN_SEGUIMIENTO', convertedOrder: '', pdfUrl: '', advisor: 'Alejandro Herrera' },
      { number: 'TP-0124', date: ago(14), branch: 'TP', document: '34670281', client: 'Paula Gómez', phone: '3162229180', description: 'Cama Milán y mesas de noche', observations: '', subtotal: 3200000, discount: 0, total: 3200000, validityDays: 15, deliveryTime: '25–30 días', paymentTerms: '', status: 'ACTIVA', convertedOrder: '', pdfUrl: '', advisor: 'Laura Gómez' },
      { number: 'MP-0239', date: ago(18), branch: 'MP', document: '1061734260', client: 'Andrés Burbano', phone: '3015507712', description: 'Sala Portobelo completa', observations: 'Sin respuesta después de enviar la propuesta. Requiere nuevo contacto comercial.', subtotal: 12400000, discount: 0, total: 12400000, validityDays: 15, deliveryTime: '25–30 días', paymentTerms: '', status: 'VENCIDA', convertedOrder: '', pdfUrl: '', advisor: 'Alejandro Herrera' },
      { number: 'MP-0235', date: ago(23), branch: 'MP', document: '1085314702', client: 'Juliana Paz', phone: '3189012477', description: 'Alcoba Turqueza', observations: 'Cotización convertida en orden de pedido.', subtotal: 5750000, discount: 0, total: 5750000, validityDays: 15, deliveryTime: '25–30 días', paymentTerms: '', status: 'CONVERTIDA', convertedOrder: 'MP-0084', pdfUrl: '', advisor: 'Alejandro Herrera' }
    ];
    return { ...common, msg: 'Datos demostrativos locales para validar seguimiento.', data: { items, total: items.length, amount: items.reduce((sum, item) => sum + item.total, 0) } };
  }
  if (action === 'SISTEMA_ESTADO') return { ...common, data: { appVersion: APP_CONFIG.version, mode: 'PREPARACION', commercialWrites: 'DESHABILITADAS', sheets: [], counts: { clients: 0, orders: 0, payments: 0, remissions: 0 } } };
  if (action === 'USUARIOS_LISTAR') return { ...common, data: { items: [], total: 0 } };
  return { ...common, data: {} };
}

export function homeUrl() {
  return withPreview(APP_CONFIG.homePath);
}
