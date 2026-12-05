import { h } from './dom.js';

/** Muestra un aviso breve. kind: info | good | bad | gold | night */
export function toast(text, kind = 'info', ms = 3200) {
  const root = document.getElementById('toasts');
  if (!root) return;
  const el = h('div', { class: `toast toast-${kind}`, role: 'status' }, text);
  root.append(el);
  while (root.children.length > 5) root.firstElementChild.remove();
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
}
