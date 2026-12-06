// Arranque e integración: menú → sala → partida. Une motor, tablero 3D, HUD y red.
import { h, sleep } from './ui/dom.js';
import { toast } from './ui/toast.js';
import { openRules, openModal, confirmModal } from './ui/modal.js';
import { rollDice } from './ui/dice.js';
import { CardTable } from './ui/cards.js';
import { Hud } from './ui/hud.js';
import { renderMenu, renderLobby, renderVictory } from './ui/screens.js';
import { COLORS, firstFreeColor, botName } from './ui/colors.js';
import { applyImage, ASSET } from './ui/assets.js';
import { LocalSession, HostSession, ClientSession, getClientId } from './net/session.js';
import { normalizeCode } from './net/transport.js';
import { resolveFirebaseConfig, firebaseConfigProblem } from './net/firebase-config.js';

const params = new URLSearchParams(location.search);
const FORCE_2D = params.get('board') === '2d';
const FB = resolveFirebaseConfig();           // null si la sala en la nube no está configurada
let fbModule = null;                          // se carga bajo demanda (vendor/firebase.js)
async function loadFb() { return fbModule || (fbModule = await import('./net/firebase-session.js')); }
function netMode() {
  if (!FB) return 'p2p';
  try { return localStorage.getItem('arena-net-mode') === 'p2p' ? 'p2p' : 'cloud'; } catch (e) { return 'cloud'; }
}

/* ------------------------------------------------------------------ */
/* Carga de dependencias (motor y tablero de los otros módulos)          */
/* ------------------------------------------------------------------ */
async function loadEngine() {
  return import('./engine/index.js');
}
async function loadBoardFactory() {
  if (!FORCE_2D) {
    try { const m = await import('./render/board3d.js'); if (m.createBoard3D) return { create: m.createBoard3D, real: true }; } catch (e) { console.warn('Tablero 3D no disponible, usando vista 2D:', e.message); }
  }
  const m = await import('./ui/board2d.js');
  return { create: m.createBoard3D, real: false };
}
async function loadSupplies() {
  try {
    const m = await import('./data/supplies.js');
    return { name: m.supplyName || ((id) => m.SUPPLIES?.[id]?.name || '?'), atk: m.weaponAtk || ((id) => m.SUPPLIES?.[id]?.atk || 0) };
  } catch (e) {
    const S = { 1: ['Cuchillo', 2], 2: ['Hacha', 3], 3: ['Lanza', 3], 4: ['Arco', 4], 5: ['Botiquín', 0], 6: ['Espada', 5] };
    return { name: (id) => S[id]?.[0] || 'nada', atk: (id) => S[id]?.[1] || 0 };
  }
}

/* ------------------------------------------------------------------ */
/* Estado de la aplicación                                             */
/* ------------------------------------------------------------------ */
const app = {
  engine: null, boardFactory: null, supplies: null,
  me: loadProfile(),
  session: null, lobby: [], screen: 'menu',
  board: null, hud: null, cards: null,
  queue: [], processing: false, busy: false,
  state: null, shownState: null, lastHandoffId: null, victoryEl: null, ended: false,
};

function loadProfile() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem('arena-profile') || '{}'); } catch (e) { /* */ }
  return { id: getClientId(), name: p.name || 'Tributo', color: COLORS.some((c) => c.hex === p.color) ? p.color : COLORS[Math.floor(Math.random() * COLORS.length)].hex };
}
function saveProfile() {
  try { localStorage.setItem('arena-profile', JSON.stringify({ name: app.me.name, color: app.me.color })); } catch (e) { /* */ }
}

const screens = document.getElementById('screens');
const hudRoot = document.getElementById('hud');
const boardRoot = document.getElementById('board');
const atmosphere = document.getElementById('atmosphere');
const netBanner = document.getElementById('net-banner');

/* ------------------------------------------------------------------ */
/* Menú y sala                                                          */
/* ------------------------------------------------------------------ */
function showMenu() {
  app.screen = 'menu';
  document.body.dataset.screen = 'menu';
  atmosphere.hidden = false; hudRoot.hidden = true; screens.hidden = false;
  renderMenu(screens, app.me, {
    onProfile: (name, color) => { app.me.name = name.slice(0, 16); app.me.color = color; saveProfile(); },
    onLocal: startLocal,
    onHost: createRoom,
    onJoin: joinRoom,
    onRules: openRules,
    onNetMode: (m) => { try { localStorage.setItem('arena-net-mode', m); } catch (e) { /* */ } },
  }, { joinCode: normalizeCode(params.get('sala') || ''), netMode: netMode(), cloudAvailable: !!FB, cloudProblem: firebaseConfigProblem() });
}

function showLobby() {
  app.screen = 'lobby';
  document.body.dataset.screen = 'lobby';
  const s = app.session;
  renderLobby(screens, {
    mode: s.mode, code: s.code, online: s.online, players: app.lobby, myId: s.myId,
    isCreator: s.mode === 'fb' ? s.isCreator : undefined,
    canRemove: s.mode === 'fb' ? (id) => s.canRemove(id) : undefined,
  }, {
    onBack: leaveToMenu,
    onStart: async () => {
      if (s.mode === 'local') s.start();
      else if (!(await s.start())) toast('Se necesitan al menos 2 jugadores.', 'bad');
    },
    onAddBot: () => {
      if (s.mode === 'local') {
        const ps = app.lobby;
        if (ps.length >= 12) return;
        s.setPlayers([...ps, { id: 'bot-' + Math.random().toString(36).slice(2, 8), name: botName(ps.map((p) => p.name)), color: firstFreeColor(ps.map((p) => p.color)), isBot: true }]);
      } else s.addBot();
    },
    onAddHuman: (name, color) => {
      const ps = app.lobby;
      if (ps.length >= 12) return;
      s.setPlayers([...ps, { id: 'h-' + Math.random().toString(36).slice(2, 8), name: name.slice(0, 16), color: firstFreeColor(ps.map((p) => p.color), color), isBot: false }]);
    },
    onRemove: (id) => {
      if (s.mode === 'local') s.setPlayers(app.lobby.filter((p) => p.id !== id));
      else s.removePlayer(id);
    },
    onCopy: (text) => {
      navigator.clipboard?.writeText(text).then(() => toast('Copiado al portapapeles', 'good', 1800), () => toast(text, 'info', 6000));
    },
    onShare: (url, code) => {
      const data = { title: 'Arena de la Cornucopia', text: `¡Únete a mi partida! Código de sala: ${code}`, url };
      if (navigator.share) navigator.share(data).catch(() => {});
      else navigator.clipboard?.writeText(url).then(() => toast('Enlace de invitación copiado', 'good', 1800), () => toast(url, 'info', 6000));
    },
  });
}

function bindSession(s) {
  app.session = s;
  s.on('lobby', (players) => {
    app.lobby = players;
    if (app.screen === 'lobby') showLobby();
    else if (app.screen === 'game' && !app.busy && app.hud && app.shownState) refreshHud();
  });
  s.on('state', (upd) => onStateUpdate(upd));
  s.on('error', (msg) => { toast(msg, 'bad'); app.busy = false; refreshHud(); });
  s.on('status', onNetStatus);
  s.on('closed', (reason) => {
    hideNetBanner();
    openModal({ title: 'Conexión terminada', body: h('p', {}, reason || 'La sala se ha cerrado.'), dismissible: false,
      actions: [{ label: 'Volver al menú', primary: true, onClick: () => leaveToMenu(true) }] });
  });
}

function startLocal() {
  const s = new LocalSession(app.engine);
  bindSession(s);
  s.myId = app.me.id;
  showLobby();
  s.setPlayers([{ id: app.me.id, name: app.me.name, color: app.me.color, isBot: false }]);
}

function showConnecting(text) {
  screens.innerHTML = '';
  screens.append(h('div', { class: 'screen' }, h('div', { class: 'menu-card center' }, h('span', { class: 'spinner' }), ' ' + text)));
}

/** Sala en la nube (Firebase): crear. */
async function createRoomCloud() {
  showConnecting('Creando sala en la nube…');
  try {
    const { FirebaseSession } = await loadFb();
    const s = new FirebaseSession(app.engine, { name: app.me.name, color: app.me.color }, FB);
    bindSession(s);
    app.lobby = [];
    await withTimeout(s.create(), 8000, CLOUD_FAIL);
    showLobby();
  } catch (e) {
    console.error(e);
    app.session?.leave(); app.session = null;
    toast(e.message || 'No se pudo crear la sala.', 'bad', 6000);
    showMenu();
  }
}

/** Sala en la nube (Firebase): unirse. Devuelve 'ok' | 'notfound' | 'neterror' | 'error'. */
async function joinRoomCloud(code, { silent = false } = {}) {
  showConnecting(`Entrando en la sala ${code}…`);
  try {
    const { FirebaseSession } = await loadFb();
    const s = new FirebaseSession(app.engine, { name: app.me.name, color: app.me.color }, FB);
    bindSession(s);
    app.lobby = [];
    await withTimeout(s.join(code), 8000, CLOUD_FAIL);
    if (!s.state) showLobby();
    return 'ok';
  } catch (e) {
    app.session?.leave(); app.session = null;
    showMenu();
    if (e.notFound) return 'notfound';
    if (e.message === CLOUD_FAIL) { if (!silent) app.cloudError = e.message; return 'neterror'; }
    if (!silent) toast(e.message || 'No se pudo entrar en la sala.', 'bad', 6000);
    return 'error';
  }
}

const CLOUD_FAIL = 'No se pudo conectar con el servidor de la partida: revisa tu conexión a internet o «databaseURL» en src/net/firebase-config.js (ver docs/FIREBASE.md). También puedes elegir «Directa entre dispositivos» en «Conexión online».';
function withTimeout(p, ms, msg) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })]).finally(() => clearTimeout(t));
}

async function createRoom() {
  if (netMode() === 'cloud') return createRoomCloud();
  const s = new HostSession(app.engine, { id: app.me.id, name: app.me.name, color: app.me.color });
  bindSession(s);
  app.lobby = s.players;
  screens.innerHTML = '';
  screens.append(h('div', { class: 'screen' }, h('div', { class: 'menu-card center' }, h('span', { class: 'spinner' }), ' Creando sala…')));
  const { online } = await s.open();
  if (!online) toast('No se pudo contactar con el servidor online: la sala funciona entre pestañas de este navegador.', 'info', 6000);
  showLobby();
}

async function joinRoom(raw) {
  const code = normalizeCode(raw);
  if (code.length !== 5) { toast('El código tiene 5 letras.', 'bad'); return; }
  app.cloudError = null;
  if (FB && netMode() === 'cloud') {
    // Primero buscamos la sala en la nube; si no existe (o no hay acceso), probamos la conexión directa.
    const r = await joinRoomCloud(code);
    if (r === 'ok' || r === 'error') return;
  }
  const s = new ClientSession({ id: app.me.id, name: app.me.name, color: app.me.color });
  bindSession(s);
  app.lobby = [];
  screens.innerHTML = '';
  screens.append(h('div', { class: 'screen' }, h('div', { class: 'menu-card center' }, h('span', { class: 'spinner' }), ` Conectando con la sala ${code}…`)));
  try {
    await s.connect(code);
    if (!s.state) showLobby();
  } catch (e) {
    s.leave();
    app.session = null;
    toast(app.cloudError || e.message || 'No se pudo entrar en la sala.', 'bad', 6000);
    app.cloudError = null;
    showMenu();
  }
}

async function leaveToMenu(force = false) {
  if (!force && app.screen === 'game' && app.state?.phase === 'playing') {
    const ok = await confirmModal('Salir de la partida', app.session?.mode === 'host'
      ? 'Eres el anfitrión: si sales, la partida terminará para todos.'
      : app.session?.mode === 'fb'
        ? 'La partida seguirá sin ti y la IA jugará por tu tributo. Puedes volver cuando quieras con el mismo código.'
        : '¿Seguro que quieres abandonar la partida?', 'Salir');
    if (!ok) return;
  }
  if (app.session) app.session.leave();
  app.session = null; app.lobby = []; app.queue = []; app.state = null; app.shownState = null; app.ended = false;
  app.lastHandoffId = null; app.busy = false;
  app.victoryEl?.remove(); app.victoryEl = null;
  document.querySelectorAll('.handoff').forEach((e) => e.remove());
  if (app.board) clearBoardMarks();
  document.body.classList.remove('is-night');
  hideNetBanner();
  if (new URLSearchParams(location.search).has('sala')) {
    const u = new URL(location.href); u.searchParams.delete('sala'); history.replaceState(null, '', u);
  }
  setConnDot(null);
  clearInterval(app.presenceTimer);
  if (app.hud) { app.hud = null; hudRoot.innerHTML = ''; }
  showMenu();
}

/* ------------------------------------------------------------------ */
/* Red: avisos                                                          */
/* ------------------------------------------------------------------ */
function onNetStatus(st) {
  switch (st.kind) {
    case 'joined': toast(`${st.name} se ha unido`, 'good'); break;
    case 'left': toast(`${st.name} ha salido de la sala`, 'info'); break;
    case 'disconnected': toast(`${st.name} se ha desconectado. Si no vuelve, jugará la IA por él.`, 'bad', 5000); break;
    case 'rejoined': toast(`${st.name} ha vuelto`, 'good'); break;
    case 'reconnecting': showNetBanner(st.attempt ? `Conexión perdida con el anfitrión. Reintentando (${st.attempt}/8)…` : 'Conexión perdida con el anfitrión. Reintentando…'); break;
    case 'reconnected': hideNetBanner(); toast('Reconectado con el anfitrión', 'good'); break;
    case 'broker-lost': toast('Se perdió el servidor de emparejamiento; las conexiones abiertas siguen activas.', 'info', 5000); break;
    case 'resynced': toast('Te reconectaste: la partida está al día', 'good', 3000); break;
    case 'rejoined-room': toast('Has vuelto a la sala ' + (app.session?.code || ''), 'good', 3000); break;
    case 'autoplay-back': toast('Has recuperado el control de tu tributo', 'good', 3500); break;
    case 'queued': toast('Sin conexión: tu jugada se enviará al reconectar', 'info', 3500); break;
    case 'conn': setConnDot(st.level); break;
    default:
  }
}
const connDot = document.getElementById('net-dot');
function setConnDot(level) {
  if (!connDot) return;
  if (!level) { connDot.hidden = true; return; }
  connDot.hidden = false;
  connDot.dataset.level = level;
  const txt = { ok: 'Conectado', flaky: 'Reconectando…', down: 'Sin conexión' }[level] || '';
  connDot.title = txt; connDot.setAttribute('aria-label', 'Conexión: ' + txt);
  connDot.querySelector('.net-dot-txt').textContent = level === 'ok' ? '' : txt;
}
function showNetBanner(text) { netBanner.hidden = false; netBanner.textContent = text; }
function hideNetBanner() { netBanner.hidden = true; }

/* ------------------------------------------------------------------ */
/* Partida                                                              */
/* ------------------------------------------------------------------ */
function enterGame(state) {
  app.screen = 'game';
  document.body.dataset.screen = 'game';
  screens.innerHTML = ''; screens.hidden = true; atmosphere.hidden = true; hudRoot.hidden = false;
  if (!app.board) {
    try { app.board = app.boardFactory.create(boardRoot); } catch (e) {
      console.warn('Fallo al crear el tablero 3D; se usa la vista 2D:', e);
      boardRoot.innerHTML = '';
      return import('./ui/board2d.js').then((m) => { app.board = m.createBoard3D(boardRoot); finishEnter(state); });
    }
  }
  finishEnter(state);
}
function finishEnter(state) {
  app.hud = new Hud(hudRoot, {
    onAction: dispatch,
    onLeave: () => leaveToMenu(),
    onRules: openRules,
    supplyName: app.supplies.name,
    weaponAtk: app.supplies.atk,
  });
  app.cards = new CardTable();
  app.board.setState(state);
  app.shownState = state;
  clearInterval(app.presenceTimer);
  if (app.session?.mode === 'fb') {
    // «ausente hace X» y el botón «Jugar por X» se actualizan solos.
    app.presenceTimer = setInterval(() => {
      if (!app.hud || !app.shownState || app.busy) return;
      if (controllableNow(app.shownState)) app.hud.renderTributes(app.shownState, hudCtx(app.shownState));
      else refreshHud();
    }, 10000);
  }
}

function onStateUpdate(upd) {
  if (app.screen !== 'game') {
    enterGame(upd.state);
    // El primer estado no se anima salvo el aviso de turno.
  }
  app.queue.push(upd);
  pump();
}

async function pump() {
  if (app.processing) return;
  app.processing = true;
  try {
    while (app.queue.length) {
      const upd = app.queue.shift();
      const fast = app.queue.length > 1;
      await processUpdate(upd, fast);
    }
  } finally {
    app.processing = false;
  }
}

const playerById = (state, id) => state?.players.find((p) => p.id === id);

async function processUpdate({ state, events = [], sync }, fast) {
  if (!app.board || !app.hud) await sleep(50);
  app.busy = true;
  clearBoardMarks();
  if (app.shownState) renderHud(app.shownState);
  const prev = app.shownState || state;
  try {
    if (!sync && events.length) await playSegments(events, prev, state, fast);
  } catch (e) { console.error('Error animando eventos:', e); }
  app.state = state;
  app.shownState = state;
  app.board.setState(state);
  app.busy = false;
  if (state.phase === 'ended') { renderHud(state); showVictory(state); return; }
  await maybeHandoff(state);
  refreshHud();
  app.session?.animationsDone(app.queue.length === 0);
}

const UI_EVENTS = new Set(['dice', 'card', 'beast']);

/** Reproduce los eventos en orden: dados y cartas en la UI, el resto en el tablero. */
async function playSegments(events, prev, next, fast) {
  let batch = [];
  let sawCard = false;
  const flush = async () => {
    if (!batch.length) return;
    const b = batch; batch = [];
    // Límite de seguridad: si el tablero no resuelve (p.ej. GPU muy lenta), la UI sigue.
    const limit = 4000 + b.reduce((n, e) => n + (e.type === 'move' ? 400 * ((e.path && e.path.length) || 1) : e.type === 'log' || e.type === 'turn' ? 300 : 2500), 0);
    let timer;
    await Promise.race([
      Promise.resolve(app.board.playEvents(b)).catch((e) => console.error(e)),
      new Promise((r) => { timer = setTimeout(r, Math.min(limit, 20000)); }),
    ]);
    clearTimeout(timer);
  };
  const who = (id) => playerById(next, id) || playerById(prev, id);
  for (const ev of events) {
    eventToast(ev, prev, next);
    if (ev.type === 'turn') { try { app.board.focusPlayer(ev.playerId); } catch (e) { /* */ } }
    if (!UI_EVENTS.has(ev.type)) { batch.push(ev); continue; }
    await flush();
    if (ev.type === 'dice') {
      if (app.cards.row) await app.cards.finish(true);
      const p = playerById(prev, ev.playerId) || who(ev.playerId);
      await rollDice(ev.values, { label: p ? `Tira ${p.name}` : '', color: p?.color, fast: fast || p?.isBot, noDoubleText: sawCard || (p && p.status === 'start' && !ev.values.includes(5)) });
    } else if (ev.type === 'beast') {
      if (ev.result !== 'immune' && ev.roll != null) {
        const p = who(ev.playerId);
        await rollDice([ev.roll, ev.beastRoll], { label: `${p ? p.name : '¿?'} contra la bestia`, color: p?.color, fast: fast || p?.isBot, noDoubleText: true,
          caption: `${ev.total} contra ${ev.beastRoll} — ${ev.result === 'miss' ? '¡la ahuyenta!' : ev.result === 'kill' ? 'no sobrevive' : 'queda herido'}` });
      }
    } else if (ev.type === 'card') {
      sawCard = true;
      const p = who(ev.playerId);
      await app.cards.show(ev.card, p ? `Cartas de ${p.name}` : 'Cartas', fast || p?.isBot);
      const rest = events.slice(events.indexOf(ev) + 1);
      const nextVisual = rest.find((e) => e.type !== 'log' && e.type !== 'heal');
      const nextIsCard = nextVisual?.type === 'card';
      if (!nextIsCard) await app.cards.finish(fast || p?.isBot);
    }
  }
  await flush();
  if (app.cards.row) await app.cards.finish(fast);
}

function eventToast(ev, prev, next) {
  const name = (id) => (playerById(next, id) || playerById(prev, id))?.name || '¿?';
  switch (ev.type) {
    case 'combat': {
      const r = { kill: 'lo mata', wound: 'lo hiere', miss: 'falla' }[ev.result] || ev.result;
      const how = !ev.ranged ? `⚔ ${name(ev.attackerId)} ataca a ${name(ev.defenderId)}`
        : ev.weapon === 2 ? `🪓 ${name(ev.attackerId)} lanza su hacha a ${name(ev.defenderId)} (${ev.distance} ${ev.distance === 1 ? 'casilla' : 'casillas'})`
          : `🏹 ${name(ev.attackerId)} dispara a ${name(ev.defenderId)} (${ev.distance} ${ev.distance === 1 ? 'casilla' : 'casillas'})`;
      toast(`${how}: ${ev.atk} contra ${ev.def} — ${r}`, ev.result === 'miss' ? 'info' : 'bad', 4200);
      break;
    }
    case 'death': toast(`☠ ${name(ev.playerId)} ha caído${ev.cause ? ` (${ev.cause})` : ''}`, 'bad', 4500); break;
    case 'heal': toast(`✚ ${name(ev.playerId)} usa medicina y se cura`, 'good'); break;
    case 'skip': toast(`${name(ev.playerId)} pierde el turno`, 'info'); break;
    case 'supply':
      if (ev.supplyId != null) toast(`${name(ev.playerId)} consigue ${app.supplies.name(ev.supplyId)}${ev.rolls?.length > 1 ? ` (tiradas: ${ev.rolls.join(', ')})` : ''}`, 'gold');
      else toast(`${name(ev.playerId)} no encuentra suministros libres`, 'info');
      break;
    case 'phase': toast(ev.isNight ? '🌙 Cae la noche: nadie se mueve (salvo con café)' : '☀ Amanece en la arena', ev.isNight ? 'night' : 'gold', 4200); break;
    case 'volcano': {
      const v = (ev.victims || []).map(name);
      const w = ev.parity === 'even' ? 'pares' : 'impares';
      toast(v.length ? `🌋 ¡Erupción! La lava arrasa los sectores ${w}: ${v.join(', ')}` : `🌋 ¡Erupción en los sectores ${w}! Nadie estaba allí`, 'bad', 5500);
      break;
    }
    case 'zone':
      if (ev.kind === 'fog') toast('☁ Una niebla venenosa se extiende: ¡hay que huir de la zona!', 'bad', 5000);
      else toast('🗣 Voces engañosas resuenan en la zona: los que estén en ella perderán su próximo turno', 'night', 5000);
      break;
    case 'beast': {
      const p = name(ev.playerId);
      if (ev.result === 'immune') toast(`${p} está escondido: las bestias no le encuentran`, 'good');
      else toast(`🐾 ${p} se defiende de las bestias: ${ev.total} contra ${ev.beastRoll} — ${ev.result === 'miss' ? 'las ahuyenta' : ev.result === 'kill' ? 'no sobrevive' : 'queda herido'}`, ev.result === 'miss' ? 'good' : 'bad', 4500);
      break;
    }
    default:
  }
}

/** En local con varios humanos: pantalla «pasa el dispositivo». */
async function maybeHandoff(state) {
  const s = app.session;
  if (!s || s.mode !== 'local' || state.phase !== 'playing') return;
  const cur = state.players[state.currentIndex];
  const humans = state.players.filter((p) => !p.isBot && p.status !== 'dead');
  if (cur.isBot || humans.length < 2 || app.lastHandoffId === cur.id) { if (!cur.isBot) app.lastHandoffId = cur.id; return; }
  app.lastHandoffId = cur.id;
  await new Promise((resolve) => {
    const el = h('div', { class: 'handoff' },
      h('div', { class: 'handoff-inner' },
        h('span', { class: 'turn-dot big', style: { background: cur.color } }),
        h('h2', {}, `Turno de ${cur.name}`),
        h('p', { class: 'muted' }, 'Pasa el dispositivo'),
        h('button', { class: 'btn btn-gold btn-big', id: 'btn-handoff', onclick: () => { el.remove(); resolve(); } }, `Soy ${cur.name}, continuar`)));
    document.body.append(el);
  });
}

function controllableNow(state) {
  const s = app.session;
  if (!s || !state || state.phase !== 'playing') return false;
  const cur = state.players[state.currentIndex];
  return !!cur && s.canControl(cur.id) && !cur.isBot;
}

function renderHud(state) {
  if (!app.hud || !state) return;
  const s = app.session;
  const cur = state.players[state.currentIndex];
  const ctrl = controllableNow(state);
  let actions = [];
  if (ctrl) { try { actions = app.engine.getAvailableActions(state) || []; } catch (e) { console.error(e); } }
  app.hud.render(state, hudCtx(state, { actions, controllable: ctrl }));
  // Avisos grandes
  const t = state.turn || {};
  if (state.phase === 'playing' && t.step === 'escape') app.hud.showBanner('¡Huye de la niebla!', 'danger');
  else if (state.phase === 'playing' && state.isNight && t.step === 'roll' && cur && cur.status !== 'dead') app.hud.showBanner('☕ Café: te mueves mientras los demás duermen', 'night');
  else app.hud.showBanner(null);
  // Movimientos clicables en el tablero (un toque selecciona y muestra «Mover aquí»; el botón confirma)
  if (!app.busy && ctrl && ['move', 'startChoice', 'escape'].includes(t.step) && t.moves?.length) {
    const sig = `${state.currentIndex}|${t.step}|${t.moves.map((m) => m.dest.ring + ':' + m.dest.sector).join(',')}`;
    if (sig !== app.moveSig) {
      app.moveSig = sig;
      app.hud.showMoveConfirm(null);
      // En móvil, los paneles desplegables no deben tapar el tablero al elegir casilla.
      if (window.innerWidth <= 900) { app.hud.toggleTributes(false); app.hud.toggleLog(false); }
    }
    app.board.highlightMoves(t.moves, (index) => dispatch({ type: 'CHOOSE_MOVE', index }), {
      onSelect: (index) => onMoveSelected(state, index),
      frame: app.hud.boardInsets(),
    });
  } else if (!app.busy) {
    app.moveSig = null;
    app.board.highlightMoves([], () => {});
    app.hud.showMoveConfirm(null);
  }
  // Fichas atacables (en rojo) durante el paso de combate
  if (!app.busy && state.phase === 'playing' && t.step === 'combat') app.board.highlightTargets?.(t.targets || [], { frame: app.hud.boardInsets() });
  else if (!app.busy) app.board.highlightTargets?.([]);
}

/** Destino tocado en el tablero: muestra «Mover aquí» / «Cancelar». */
function onMoveSelected(state, index) {
  if (index == null) { app.hud.showMoveConfirm(null); return; }
  const m = state.turn?.moves?.[index];
  if (!m) return;
  const d = m.dest;
  const where = !d || d.ring === 0 ? 'Cornucopia' : `Anillo ${d.ring} · Sector ${d.sector + 1}`;
  const here = state.players.filter((p) => p.status !== 'dead' && p.id !== state.players[state.currentIndex]?.id && p.ring === d.ring && (d.ring === 0 || p.sector === d.sector));
  app.hud.showMoveConfirm({
    title: where,
    sub: (here.length ? `⚔ ${here.map((p) => p.name).join(', ')} · ` : '') + (m.label || ''),
    onConfirm: () => dispatch({ type: 'CHOOSE_MOVE', index }),
    onCancel: () => { app.board.selectMove?.(null); app.hud.showMoveConfirm(null); },
  });
}

function clearBoardMarks() {
  app.moveSig = null;
  app.board?.highlightMoves([], () => {});
  app.board?.highlightTargets?.([]);
  app.hud?.showMoveConfirm(null);
}

function hudCtx(state, extra = {}) {
  const s = app.session;
  const cur = state.players[state.currentIndex];
  let waitingText = cur ? `Turno de ${cur.name}…` : '';
  const fbMode = s?.mode === 'fb';
  if (cur?.isBot) waitingText = `${cur.name} (bot) está pensando…`;
  else if (s?.mode === 'local' && cur) waitingText = `Turno de ${cur.name}, pasa el dispositivo`;
  else if (fbMode && cur && s.autoplay?.[cur.id]) waitingText = `La IA juega por ${cur.name}…`;
  else if (fbMode && cur && s.absentFor(cur.id) > 0) waitingText = `Esperando a ${cur.name} (ausente ${fmtAgo(s.absentFor(cur.id))})…`;
  const ctx = {
    actions: [], controllable: false, busy: app.busy, mode: s?.mode, code: s?.mode !== 'local' ? s?.code : null,
    lobby: app.lobby, myId: s?.mode === 'local' ? null : s?.myId, waitingText, ...extra,
  };
  if (fbMode) {
    ctx.absentText = (id) => { const ms = s.absentFor(id); return ms > 0 ? `ausente ${fmtAgo(ms)}` : null; };
    ctx.autoplay = s.autoplay || {};
    ctx.playFor = cur && s.canPlayFor(cur.id) ? { id: cur.id, name: cur.name, onClick: () => { s.playFor(cur.id); toast(`La IA jugará por ${cur.name} hasta que vuelva`, 'info'); } } : null;
    ctx.canKick = (id) => s.canKick(id);
    ctx.onKick = async (id) => {
      const p = playerById(state, id);
      if (await confirmModal('Expulsar jugador', `¿Expulsar a ${p?.name || 'este jugador'}? No podrá volver a la sala y la IA jugará por su tributo.`, 'Expulsar')) s.kick(id);
    };
  }
  return ctx;
}

function fmtAgo(ms) {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `hace ${Math.max(1, sec)} s`;
  const min = Math.round(sec / 60);
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.round(min / 60)} h`;
}

function refreshHud() { if (app.shownState) renderHud(app.shownState); }

function dispatch(action) {
  if (app.busy || !app.session) return;
  if (!controllableNow(app.shownState)) { toast('No es tu turno.', 'bad'); return; }
  app.busy = true;
  clearBoardMarks();
  renderHud(app.shownState);
  app.session.dispatch(action);
  // Si no llega respuesta (p.ej. red lenta), reactivar controles más tarde.
  clearTimeout(app.dispatchTimer);
  app.dispatchTimer = setTimeout(() => { if (app.busy && !app.processing && app.queue.length === 0) { app.busy = false; refreshHud(); } }, 6000);
}

function showVictory(state) {
  if (app.victoryEl) return;
  const winner = playerById(state, state.winner);
  app.victoryEl = renderVictory(document.body, winner, state, {
    onView: () => { app.victoryEl.classList.add('peek'); },
    onMenu: () => leaveToMenu(true),
  });
  app.victoryEl.addEventListener('click', (e) => { if (e.target === app.victoryEl && app.victoryEl.classList.contains('peek')) app.victoryEl.classList.remove('peek'); });
}

/* ------------------------------------------------------------------ */
/* Arranque                                                             */
/* ------------------------------------------------------------------ */
async function boot() {
  applyImage(atmosphere, ASSET.menuBg, { className: 'has-bg' });
  showMenu();
  const [engine, boardFactory, supplies] = await Promise.all([loadEngine(), loadBoardFactory(), loadSupplies()]);
  app.engine = engine; app.boardFactory = boardFactory; app.supplies = supplies;
  window.__arena = app; // depuración
  document.body.classList.add('ready');
  autoRejoin().catch((e) => console.warn('Reconexión automática:', e));
  window.addEventListener('beforeunload', (e) => {
    if (app.screen === 'game' && app.session?.mode === 'host' && app.state?.phase === 'playing') { e.preventDefault(); e.returnValue = ''; }
  });
}

/** Al abrir la página: si estaba en una sala de la nube (enlace ?sala= o última sala), vuelve a entrar. */
async function autoRejoin() {
  if (!FB || app.session) return;
  const linkCode = normalizeCode(params.get('sala') || '');
  const { probeRoom, getLastRoom } = await loadFb();
  const candidates = [...new Set([linkCode, getLastRoom()].filter((c) => c && c.length === 5))];
  for (const code of candidates) {
    let info;
    try { info = await withTimeout(probeRoom(FB, code), 8000, 'timeout'); } catch (e) { continue; }
    if (app.session || app.screen !== 'menu') return;
    if (info.exists && info.member && info.status !== 'ended') { await joinRoomCloud(code, { silent: true }); return; }
  }
}

boot().catch((e) => { console.error(e); toast('Error al iniciar: ' + e.message, 'bad', 10000); });
