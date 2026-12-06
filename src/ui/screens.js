// Pantallas fuera de la partida: menú inicial y sala de espera (lobby).
import { h } from './dom.js';
import { COLORS, firstFreeColor } from './colors.js';
import { applyImage, ASSET } from './assets.js';

export function colorPicker(selected, taken = [], onPick) {
  const wrap = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Color' });
  for (const c of COLORS) {
    const isTaken = taken.includes(c.hex) && c.hex !== selected;
    wrap.append(h('button', {
      class: 'swatch' + (c.hex === selected ? ' sel' : ''), style: { '--c': c.hex }, title: c.name + (isTaken ? ' (ocupado)' : ''),
      role: 'radio', 'aria-checked': String(c.hex === selected), 'aria-label': c.name, disabled: isTaken, 'data-color': c.hex,
      onclick: () => { wrap.querySelectorAll('.swatch').forEach((s) => { s.classList.remove('sel'); s.setAttribute('aria-checked', 'false'); });
        const b = wrap.querySelector(`[data-color="${c.hex}"]`); b.classList.add('sel'); b.setAttribute('aria-checked', 'true'); onPick(c.hex); },
    }));
  }
  return wrap;
}

function logo() {
  const img = h('img', { class: 'logo-img', alt: '', hidden: true });
  applyImage(img, ASSET.logo, { asBackground: false }).then((ok) => { if (ok) img.hidden = false; });
  return h('div', { class: 'logo' }, img,
    h('div', { class: 'emblem', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('h1', {}, h('small', {}, 'Arena de la'), 'Cornucopia'),
    h('p', { class: 'tagline' }, 'Sobrevive a la arena. Sé el último en pie.'));
}

/**
 * Menú inicial. handlers: { onLocal(), onHost(), onJoin(code), onRules(), onProfile(name,color) }
 */
export function renderMenu(root, me, handlers, { joinCode = '', netMode = 'p2p', cloudAvailable = false, cloudProblem = null } = {}) {
  root.innerHTML = '';
  const name = h('input', { id: 'in-name', class: 'input', maxlength: 16, value: me.name, placeholder: 'Tu nombre', autocomplete: 'nickname',
    oninput: () => handlers.onProfile(name.value.trim() || 'Tributo', me.color) });
  const code = h('input', { id: 'in-code', class: 'input code-input', maxlength: 5, value: joinCode, placeholder: 'CÓDIGO', autocapitalize: 'characters', spellcheck: 'false',
    oninput: () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); },
    onkeydown: (e) => { if (e.key === 'Enter') join(); } });
  const join = () => handlers.onJoin(code.value);
  const card = h('section', { class: 'menu-card' },
    h('label', { class: 'field' }, h('span', {}, 'Nombre del tributo'), name),
    h('div', { class: 'field' }, h('span', {}, 'Color'), colorPicker(me.color, [], (c) => { me.color = c; handlers.onProfile(name.value.trim() || 'Tributo', c); })),
    h('div', { class: 'mode-grid' },
      h('button', { class: 'mode-btn', id: 'btn-local', onclick: () => handlers.onLocal() },
        h('span', { class: 'mode-ico' }, '⇄'), h('span', { class: 'mode-title' }, 'Local'), h('span', { class: 'mode-sub' }, 'Pasar el dispositivo')),
      h('button', { class: 'mode-btn', id: 'btn-host', onclick: () => handlers.onHost() },
        h('span', { class: 'mode-ico' }, '✦'), h('span', { class: 'mode-title' }, 'Crear sala online'), h('span', { class: 'mode-sub' }, 'Invita con un código')),
      h('div', { class: 'mode-btn mode-join' },
        h('span', { class: 'mode-ico' }, '⌖'), h('span', { class: 'mode-title' }, 'Unirse con código'),
        h('div', { class: 'join-row' }, code, h('button', { class: 'btn btn-gold', id: 'btn-join', onclick: join }, 'Entrar')))),
    netChooser(netMode, cloudAvailable, cloudProblem, handlers.onNetMode),
    h('div', { class: 'menu-foot' },
      h('button', { class: 'link-btn', onclick: () => handlers.onRules() }, 'Cómo se juega'),
      h('span', { class: 'muted' }, 'Puedes añadir bots en la sala.')));
  root.append(h('div', { class: 'screen menu-screen' }, logo(), card));
}

/** Selector del tipo de conexión online: nube (Firebase) o directa (PeerJS). */
function netChooser(mode, cloudAvailable, problem, onPick) {
  const opt = (value, title, sub, disabled) => h('label', { class: 'net-opt' + (disabled ? ' disabled' : '') },
    h('input', { type: 'radio', name: 'net-mode', value, checked: mode === value, disabled, onchange: () => onPick && onPick(value) }),
    h('span', {}, h('b', {}, title), h('small', { class: 'muted' }, sub)));
  return h('details', { class: 'net-chooser', open: !cloudAvailable },
    h('summary', {}, 'Conexión online: ', h('b', { id: 'net-mode-label' }, mode === 'cloud' ? 'sala en la nube' : 'directa entre dispositivos')),
    h('div', { class: 'net-opts', onchange: (e) => { const l = e.currentTarget.parentElement.querySelector('#net-mode-label'); if (l && e.target.value) l.textContent = e.target.value === 'cloud' ? 'sala en la nube' : 'directa entre dispositivos'; } },
      opt('cloud', 'Sala en la nube (recomendado)', 'La partida se guarda en el servidor: aguanta cortes, pantallas apagadas y que alguien se vaya.', !cloudAvailable),
      opt('p2p', 'Directa entre dispositivos', 'Sin servidor. El anfitrión debe mantener la app abierta todo el rato.', false)),
    problem ? h('p', { class: 'muted small net-warn' }, '⚠ ' + problem) : null);
}

/**
 * Sala de espera.
 * ctx: { mode, code, online, players, myId, canStart }
 * handlers: { onStart, onBack, onAddBot, onAddHuman(name,color), onRemove(id), onCopy }
 */
export function renderLobby(root, ctx, handlers) {
  root.innerHTML = '';
  const { mode, players } = ctx;
  const cloud = mode === 'fb';
  const isAdmin = mode === 'local' || mode === 'host' || (cloud && ctx.isCreator);
  const canRemove = (p) => cloud ? ctx.canRemove(p.id) : isAdmin && p.id !== ctx.myId;
  const title = mode === 'local' ? 'Partida local' : (mode === 'host' || (cloud && ctx.isCreator)) ? 'Tu sala' : 'Sala de espera';

  const list = h('ul', { class: 'lobby-list' });
  players.forEach((p) => {
    list.append(h('li', { class: 'lobby-row' + (p.connected === false ? ' off' : '') },
      h('span', { class: 'trib-dot', style: { background: p.color } }),
      h('span', { class: 'lobby-name' }, p.name),
      p.isHost ? h('span', { class: 'tag tag-gold' }, cloud ? 'creador' : 'anfitrión') : null,
      p.isBot ? h('span', { class: 'tag' }, 'bot') : null,
      p.id === ctx.myId ? h('span', { class: 'tag tag-gold' }, 'tú') : null,
      p.connected === false ? h('span', { class: 'tag tag-red' }, 'sin conexión') : null,
      canRemove(p) ? h('button', { class: 'icon-btn small', title: 'Quitar', 'aria-label': `Quitar a ${p.name}`, onclick: () => handlers.onRemove(p.id) }, '✕') : null));
  });

  const full = players.length >= 12;
  const tools = h('div', { class: 'lobby-tools' });
  if (isAdmin || cloud) tools.append(h('button', { class: 'btn', id: 'btn-add-bot', disabled: full, onclick: () => handlers.onAddBot() }, '+ Añadir bot'));
  if (mode === 'local') {
    let col = firstFreeColor(players.map((p) => p.color));
    const nm = h('input', { class: 'input', maxlength: 16, placeholder: 'Nombre', value: '' });
    const picker = colorPicker(col, players.map((p) => p.color), (c) => { col = c; });
    tools.append(h('details', { class: 'add-human' },
      h('summary', { class: 'btn' }, '+ Añadir humano'),
      h('div', { class: 'add-human-body' }, nm, picker,
        h('button', { class: 'btn btn-gold', disabled: full, onclick: () => handlers.onAddHuman(nm.value.trim() || `Jugador ${players.filter((p) => !p.isBot).length + 1}`, col) }, 'Añadir'))));
  }

  let codeBox = null;
  if (mode === 'host' && ctx.code) {
    const url = location.origin + location.pathname + '?sala=' + ctx.code;
    codeBox = h('div', { class: 'code-box' },
      h('div', { class: 'muted' }, 'Código de sala'),
      h('div', { class: 'code-big', id: 'room-code' }, ctx.code.split('').map((c) => h('span', {}, c))),
      h('div', { class: 'code-actions' },
        h('button', { class: 'btn small', onclick: () => handlers.onCopy(ctx.code) }, 'Copiar código'),
        h('button', { class: 'btn small', onclick: () => handlers.onCopy(url) }, 'Copiar enlace')),
      h('p', { class: 'muted small' }, ctx.online
        ? 'Comparte el código: tus amigos lo escriben en «Unirse con código».'
        : 'Sin conexión al servidor de emparejamiento: la sala solo es accesible desde otras pestañas de este navegador.'));
  } else if (cloud && ctx.code) {
    const u = new URL(location.href);
    u.searchParams.set('sala', ctx.code);
    u.searchParams.delete('board');
    const url = u.toString();
    codeBox = h('div', { class: 'code-box' },
      h('div', { class: 'muted' }, 'Código de sala'),
      h('div', { class: 'code-big', id: 'room-code' }, ctx.code.split('').map((c) => h('span', {}, c))),
      h('div', { class: 'code-actions' },
        h('button', { class: 'btn small', onclick: () => handlers.onCopy(ctx.code) }, 'Copiar código'),
        h('button', { class: 'btn small btn-gold', id: 'btn-invite', onclick: () => handlers.onShare(url, ctx.code) }, navigator.share ? 'Compartir invitación' : 'Copiar enlace de invitación')),
      h('p', { class: 'muted small' }, 'Sala guardada en la nube: aunque alguien cierre la app o mire otra cosa, la partida sigue y puede volver con el mismo código.'));
  } else if (mode === 'client') {
    codeBox = h('div', { class: 'code-box' }, h('div', { class: 'muted' }, 'Conectado a la sala'),
      h('div', { class: 'code-big' }, (ctx.code || '').split('').map((c) => h('span', {}, c))));
  }

  const start = isAdmin
    ? h('button', { class: 'btn btn-gold btn-big', id: 'btn-start', disabled: players.length < 2, onclick: () => handlers.onStart() },
      players.length < 2 ? 'Faltan jugadores (mín. 2)' : 'Empezar partida')
    : h('div', { class: 'turn-wait' }, h('span', { class: 'spinner' }), cloud ? 'Esperando a que el creador de la sala empiece…' : 'Esperando a que el anfitrión empiece…');

  root.append(h('div', { class: 'screen lobby-screen' },
    h('section', { class: 'menu-card lobby-card' },
      h('header', { class: 'lobby-head' },
        h('button', { class: 'icon-btn', title: 'Volver', 'aria-label': 'Volver', onclick: () => handlers.onBack() }, '←'),
        h('h2', {}, title), h('span', { class: 'muted' }, `${players.length}/12`)),
      codeBox, list, tools, start)));
}

/** Pantalla de victoria. */
export function renderVictory(root, winner, state, handlers) {
  const bg = h('div', { class: 'victory-bg' });
  applyImage(bg, ASSET.victory);
  const dead = state.players.filter((p) => p.id !== winner?.id);
  const el = h('div', { class: 'victory' }, bg,
    h('div', { class: 'victory-inner' },
      h('div', { class: 'victory-crown', 'aria-hidden': 'true' }, '✦'),
      h('p', { class: 'victory-kicker' }, 'Último tributo en pie'),
      h('h1', { style: { color: winner?.color } }, winner ? winner.name : 'Nadie'),
      h('p', { class: 'muted' }, `Tras ${state.round} ronda${state.round === 1 ? '' : 's'} en la arena.`),
      h('ul', { class: 'victory-list' }, dead.map((p) => h('li', {}, h('span', { class: 'trib-dot', style: { background: p.color } }), p.name))),
      h('div', { class: 'victory-actions' },
        h('button', { class: 'btn', onclick: () => handlers.onView() }, 'Ver el tablero'),
        h('button', { class: 'btn btn-gold', onclick: () => handlers.onMenu() }, 'Volver al menú'))));
  root.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  return el;
}
