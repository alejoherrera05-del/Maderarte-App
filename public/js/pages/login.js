import { APP_CONFIG } from '../core/config.js';
import { readSessionSnapshot } from '../core/session.js';
import { homeUrl, sendPasswordReset, signIn } from '../core/auth.js';
import { initializeTheme, redirectAfterLogin } from '../core/shell.js';
import { setBusy } from '../core/ui.js';

initializeTheme();

const form = document.getElementById('login-form');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const rememberInput = document.getElementById('remember');
const submitButton = document.getElementById('login-button');
const resetButton = document.getElementById('reset-password-button');
const message = document.getElementById('form-message');
const previewNotice = document.getElementById('preview-notice');
const visibilityButton = document.getElementById('password-visibility');

function setPasswordVisible(visible) {
  passwordInput.type = visible ? 'text' : 'password';
  visibilityButton?.setAttribute('aria-pressed', String(visible));
}
visibilityButton?.addEventListener('click', () => setPasswordVisible(passwordInput.type === 'password'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPasswordVisible(false);
});

if (APP_CONFIG.preview.enabled) previewNotice.hidden = false;

const next = new URL(window.location.href).searchParams.get('next') || homeUrl();
if (readSessionSnapshot() && !APP_CONFIG.preview.enabled) redirectAfterLogin(next);

function showMessage(value, success = false) {
  message.textContent = value || '';
  message.classList.toggle('success', success);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitButton.disabled || resetButton.disabled) return;
  if (!emailInput.value.trim() || !emailInput.validity.valid) {
    showMessage('Escribe un correo electrónico válido.');
    emailInput.focus();
    return;
  }
  if (!passwordInput.value) {
    showMessage('Escribe tu contraseña.');
    passwordInput.focus();
    return;
  }
  setPasswordVisible(false);
  if (visibilityButton) visibilityButton.disabled = true;
  showMessage('');
  resetButton.disabled = true;
  setBusy(submitButton, true, 'Verificando cuenta…');
  let notice;
  try {
    await signIn(emailInput.value, passwordInput.value, rememberInput.checked, () => {
      submitButton.textContent = 'Abriendo sesión…';
      notice = window.setTimeout(() => {
        showMessage('Maddy sigue abriendo tu sesión. Puedes esperar aquí sin volver a ingresar tus datos.', true);
      }, 8_000);
    });
    showMessage('');
    redirectAfterLogin(next);
  } catch (error) {
    const timedOut = ['REQUEST_TIMEOUT', 'UPSTREAM_TIMEOUT'].includes(error.code);
    showMessage(timedOut
      ? 'Maddy no pudo abrir tu sesión a tiempo. Intenta ingresar de nuevo. Si vuelve a ocurrir, informa al administrador.'
      : error.message || 'No fue posible iniciar sesión.');
    resetButton.disabled = false;
    if (visibilityButton) visibilityButton.disabled = false;
    setBusy(submitButton, false);
  } finally {
    window.clearTimeout(notice);
  }
});

resetButton.addEventListener('click', async () => {
  const email = emailInput.value.trim();
  if (!email) {
    showMessage('Escribe primero el correo de la cuenta.');
    emailInput.focus();
    return;
  }
  setBusy(resetButton, true, 'Enviando…');
  try {
    await sendPasswordReset(email);
    showMessage(APP_CONFIG.preview.enabled
      ? 'La vista local no envía correos.'
      : 'Se enviaron las instrucciones para restablecer la contraseña.', true);
  } catch (error) {
    showMessage(error.message || 'No fue posible enviar el correo.');
  } finally {
    setBusy(resetButton, false);
  }
});
