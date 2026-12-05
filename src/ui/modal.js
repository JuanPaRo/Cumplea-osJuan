import { h } from './dom.js';
import { renderMarkdown } from './markdown.js';

/** Abre un modal. Devuelve { el, close }. */
export function openModal({ title, body, actions = [], className = '', dismissible = true, onClose } = {}) {
  const root = document.getElementById('modal-root');
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    wrap.classList.remove('in');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => wrap.remove(), 250);
    onClose && onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape' && dismissible) close(); };
  const panel = h('div', { class: `modal ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' },
    title ? h('header', { class: 'modal-head' }, h('h2', {}, title),
      dismissible ? h('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: close }, '✕') : null) : null,
    h('div', { class: 'modal-body' }, body),
    actions.length ? h('footer', { class: 'modal-foot' }, actions.map((a) =>
      h('button', { class: `btn ${a.primary ? 'btn-gold' : ''}`, onclick: () => { const keep = a.onClick && a.onClick(); if (keep !== true) close(); } }, a.label))) : null);
  const wrap = h('div', { class: 'modal-wrap', onclick: (e) => { if (e.target === wrap && dismissible) close(); } }, panel);
  root.append(wrap);
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => wrap.classList.add('in'));
  return { el: panel, close };
}

let rulesCache = null;
export async function openRules() {
  const body = h('div', { class: 'md' }, h('p', { class: 'muted' }, 'Cargando reglas…'));
  openModal({ title: 'Reglas del juego', body, className: 'modal-wide' });
  try {
    if (!rulesCache) {
      const res = await fetch('docs/GUIA.md', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      rulesCache = await res.text();
    }
    body.innerHTML = renderMarkdown(rulesCache);
  } catch (e) {
    body.innerHTML = '<p>No se pudo cargar la guía (<code>docs/GUIA.md</code>). Inténtalo de nuevo más tarde.</p>';
  }
}

export function confirmModal(title, text, okLabel = 'Aceptar') {
  return new Promise((resolve) => {
    let answered = false;
    openModal({
      title, body: h('p', {}, text),
      actions: [
        { label: 'Cancelar', onClick: () => { answered = true; resolve(false); } },
        { label: okLabel, primary: true, onClick: () => { answered = true; resolve(true); } },
      ],
      onClose: () => { if (!answered) resolve(false); },
    });
  });
}
