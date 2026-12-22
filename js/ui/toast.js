let toastTimer = null;
let currentAction = null;

export function showToast(msg, kind = 'info', options = {}) {
  const el = document.getElementById('toast');
  if (!el) return;

  const { label = '', onAction = null, duration = onAction ? 4500 : 2600 } = options;

  let textEl = document.getElementById('toast-text');
  let btnEl = document.getElementById('toast-undo');

  if (!textEl) {
    el.innerHTML = '<span id="toast-text"></span><button type="button" id="toast-undo" class="toast-action" hidden></button>';
    textEl = document.getElementById('toast-text');
    btnEl = document.getElementById('toast-undo');
    btnEl.addEventListener('click', () => {
      const fn = currentAction;
      currentAction = null;
      el.classList.remove('show');
      clearTimeout(toastTimer);
      fn?.();
    });
  }

  textEl.textContent = msg;
  if (onAction && label) {
    currentAction = onAction;
    btnEl.textContent = label;
    btnEl.hidden = false;
  } else {
    currentAction = null;
    btnEl.hidden = true;
  }

  el.className = `toast ${kind} show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    currentAction = null;
    el.classList.remove('show');
  }, duration);
}
