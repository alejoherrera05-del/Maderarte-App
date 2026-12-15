import assert from 'node:assert/strict';
import test from 'node:test';
import { sandboxRuntime } from './fixtures/owner-sandbox-runtime.mjs';

const authSheets = ['Usuarios', 'Roles', 'Configuracion', 'Sesiones'];

function setup() {
  const { c, production, ctx, state } = sandboxRuntime();
  const { tables } = production();
  const user = tables.Usuarios.rows[0];
  const touched = new Set();
  const open = c.SpreadsheetApp.openById;
  c.SpreadsheetApp.openById = id => {
    const book = open(id);
    const sheet = book.getSheetByName;
    book.getSheetByName = name => {
      touched.add(name);
      return sheet(name);
    };
    return book;
  };

  c.lookupFirebaseUser_ = token => {
    assert.equal(token, 'qa-firebase');
    return { uid: user.UID_Firebase, email: user.Email };
  };
  c.jsonOutput_ = body => JSON.parse(JSON.stringify(body));
  const post = (action, payload, sessionToken) => c.doPost({
    postData: { contents: JSON.stringify({ proxyToken: state.props.MADERARTE_PROXY_TOKEN, action, payload, sessionToken }) }
  });
  const login = () => post('AUTH_LOGIN', { firebaseIdToken: 'qa-firebase' });
  const original = c.validateSessionToken_;
  let count = 0;
  c.validateSessionToken_ = (...args) => {
    count++;
    return original(...args);
  };
  const validate = (token = ctx.sessionToken) => {
    count = 0;
    const response = post('AUTH_SESSION_VALIDATE', {}, token);
    assert.equal(count, 1, 'One session check per validation request');
    return response;
  };
  return { c, tables, user, touched, login, validate };
}

function rejected(response, code) {
  assert.equal(response.status, 'error');
  assert.equal(response.code, code);
  assert.equal(response.data, undefined);
}

test('Login reads only authentication sheets even if a commercial sheet has changed', () => {
  const { tables, touched, login } = setup();
  tables.Clientes.headers.push('Extra_QA');
  assert.equal(login().code, 'OK');
  assert.deepEqual(touched, new Set(authSheets));
});

test('Full schema verification still covers commercial sheets', () => {
  const { c, tables, touched } = setup();
  assert.equal(c.verifySchema_(), true);
  assert.deepEqual(touched, new Set(Object.keys(c.REQUIRED_HEADERS)));
  tables.Clientes.headers.push('Extra_QA');
  assert.throws(() => c.verifySchema_(), { appCode: 'SHEET_SCHEMA_MISMATCH' });
});

for (const name of authSheets) {
  test('Login enforces exact headers for ' + name + ' before creating a session', () => {
    const { tables, login } = setup();
    const { headers } = tables[name];
    const size = tables.Sesiones.rows.length;
    headers.push('Extra_QA');
    rejected(login(), 'SHEET_SCHEMA_MISMATCH');
    headers.pop();
    [headers[0], headers[1]] = [headers[1], headers[0]];
    rejected(login(), 'SHEET_SCHEMA_MISMATCH');
    headers[1] = headers[0];
    rejected(login(), 'SHEET_SCHEMA_DUPLICATE_HEADER');
    assert.equal(tables.Sesiones.rows.length, size);
  });
}

test('Validation returns only public fields, preserves role grants and updates stale activity', () => {
  const { tables, user, validate } = setup();
  const row = tables.Sesiones.rows[0];
  const oldActivity = '2000-01-01T00:00:00Z';
  row.Ultima_Actividad = oldActivity;
  const response = validate();
  assert.equal(response.code, 'OK');
  assert.deepEqual(response.data, {
    profile: {
      uid: user.UID_Firebase, email: user.Email, name: user.Nombre_Completo, role: 'PROPIETARIO',
      status: 'ACTIVO', mainBranch: 'MP', branches: ['MP', 'TP']
    },
    permissions: ['*'], expiresAt: new Date(row.Expira_En).toISOString(), persistent: false
  });
  assert.notEqual(row.Ultima_Actividad, oldActivity);
});

test('Inactive users cannot log in and their sessions are revoked', () => {
  const { user, login, validate, tables } = setup();
  user.Estado = 'INACTIVO';
  rejected(login(), 'USER_INACTIVE');
  rejected(validate(), 'USER_INACTIVE');
  assert.equal(tables.Sesiones.rows[0].Estado, 'REVOCADA');
  user.Estado = 'ACTIVO';
  rejected(validate(), 'SESSION_REVOKED');
});

test('Expired and unknown sessions are rejected', () => {
  const { tables, validate } = setup();
  tables.Sesiones.rows[0].Expira_En = '2000-01-01T00:00:00Z';
  rejected(validate(), 'SESSION_EXPIRED');
  assert.equal(tables.Sesiones.rows[0].Estado, 'VENCIDA');
  rejected(validate('qa-unknown'), 'NO_SESSION');
});

test('Individual permissions are applied at login and rechecked after access is removed', () => {
  const { c, tables, user, login, validate } = setup();
  user.Rol = 'VENDEDOR';
  const inherited = ['app.access', 'clientes.read'];
  tables.Roles.rows.push({ Rol: user.Rol, Activo: 'SI', Permisos_JSON: JSON.stringify(inherited) });
  assert.deepEqual(login().data.permissions, inherited);
  const policy = { Clave: c.upKey_(user.Email), Valor: JSON.stringify({ version: 1, permissions: ['app.access'] }) };
  tables.Configuracion.rows.push(policy);
  const response = login();
  assert.equal(response.code, 'OK');
  const { permissions, sessionToken } = response.data;
  assert.deepEqual(permissions, ['app.access']);
  assert.ok(sessionToken);
  assert.deepEqual(validate(sessionToken).data.permissions, permissions);
  const size = tables.Sesiones.rows.length;
  policy.Valor = JSON.stringify({ version: 1, permissions: [] });
  rejected(validate(sessionToken), 'PERMISSION_DENIED');
  rejected(login(), 'PERMISSION_DENIED');
  assert.equal(tables.Sesiones.rows.length, size);
});
