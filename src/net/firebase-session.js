// Sesión online SIN anfitrión: la partida vive en Firebase Realtime Database.
//
// rooms/{CODE}
//   meta      { createdAt, creatorId, status: 'lobby'|'playing'|'ended' }
//   players   { [clientId]: { name, color, isBot, joinedAt } }
//   presence  { [clientId]: { online, lastSeen, visible } }   (.info/connected + onDisconnect)
//   autoplay  { [playerId]: true }   la IA juega por ese humano hasta que vuelva
//   kicked    { [clientId]: true }   expulsados por el creador
//   game      { version, stateJson, eventsJson, actor, at }   (JSON en texto: RTDB borra arrays vacíos/null)
//
// Cada acción es un runTransaction sobre `game`: se vuelve a validar con el motor dentro del handler.
// Misma interfaz que las demás sesiones: mode, myId, code, on(evt), dispatch, canControl, animationsDone, leave.
import * as fb from '../../vendor/firebase.js';
import { firstFreeColor, botName } from '../ui/colors.js';
import { randomCode } from './transport.js';

const BOT_DELAY = 650;          // retardo del bot tras terminar las animaciones
const FALLBACK_AFTER = 8000;    // si el conductor no mueve al bot en 8 s, lo hace otro
// «Jugar por X» solo tras 3 min ausente en su turno (con el emulador, ?fbabsent=segundos para pruebas).
const PLAY_FOR_AFTER = (() => {
  try { const q = new URLSearchParams(location.search); if (q.get('fbemu') && q.get('fbabsent')) return Number(q.get('fbabsent')) * 1000; } catch (e) { /* */ }
  return 3 * 60 * 1000;
})();
const OLD_ROOM_MS = 2 * 24 * 3600 * 1000;
const LAST_ROOM_KEY = 'arena-fb-last-room';

class Emitter {
  constructor() { this._h = {}; }
  on(e, cb) { (this._h[e] ||= []).push(cb); return this; }
  emit(e, ...a) { (this._h[e] || []).forEach((cb) => { try { cb(...a); } catch (err) { console.error(err); } }); }
}

const rid = (p) => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/** Identificador persistente de este navegador (sobrevive a recargas y cierres). */
export function getPersistentClientId() {
  try {
    let id = localStorage.getItem('arena-fb-client-id');
    if (!id) { id = rid('c-'); localStorage.setItem('arena-fb-client-id', id); }
    return id;
  } catch (e) { return rid('c-'); }
}

export function getLastRoom() {
  try {
    const r = JSON.parse(localStorage.getItem(LAST_ROOM_KEY) || 'null');
    if (r && r.code && Date.now() - (r.at || 0) < OLD_ROOM_MS) return r.code;
  } catch (e) { /* */ }
  return null;
}
function setLastRoom(code) {
  try { if (code) localStorage.setItem(LAST_ROOM_KEY, JSON.stringify({ code, at: Date.now() })); else localStorage.removeItem(LAST_ROOM_KEY); } catch (e) { /* */ }
}

let fbSingleton = null;
function getDb(resolved) {
  if (fbSingleton) return fbSingleton;
  const app = fb.initializeApp(resolved.config, 'arena');
  const db = fb.getDatabase(app);
  if (resolved.emulator) fb.connectDatabaseEmulator(db, resolved.emulator.host, resolved.emulator.port);
  fbSingleton = db;
  return db;
}

/** ¿Existe la sala y soy miembro? (para reconectar al abrir la página). */
export async function probeRoom(resolved, code) {
  const db = getDb(resolved);
  const me = getPersistentClientId();
  const [meta, player, kicked] = await Promise.all([
    fb.get(fb.ref(db, `rooms/${code}/meta`)), fb.get(fb.ref(db, `rooms/${code}/players/${me}`)), fb.get(fb.ref(db, `rooms/${code}/kicked/${me}`)),
  ]);
  return { exists: meta.exists(), status: meta.val()?.status, member: player.exists() && !kicked.val() };
}

export class FirebaseSession extends Emitter {
  /** me: { name, color } ; resolved: resultado de resolveFirebaseConfig() */
  constructor(engine, me, resolved) {
    super();
    this.mode = 'fb'; this.online = true; this.engine = engine; this.me = me;
    this.db = getDb(resolved);
    this.myId = getPersistentClientId();
    this.code = null; this.meta = null; this.players = {}; this.presence = {}; this.autoplay = {};
    this.state = null; this.version = 0; this.recvAt = 0;
    this.animDoneVersion = -1; this.animDoneAt = 0; this.botBusy = false;
    this.connected = false; this.everConnected = false; this.serverOffset = 0;
    this.unsubs = []; this.left = false; this.missedWhileHidden = 0; this.botCommits = [];
    this.onVisible = () => this.resync('visible');
    this.onOnline = () => this.resync('online');
  }

  r(path = '') { return fb.ref(this.db, `rooms/${this.code}${path ? '/' + path : ''}`); }
  serverNow() { return Date.now() + this.serverOffset; }

  /* ---------------- Crear / unirse ---------------- */
  async create() {
    this.cleanupOld(); // best effort, sin esperar
    for (let i = 0; i < 6; i++) {
      const code = randomCode();
      const res = await fb.runTransaction(fb.ref(this.db, `rooms/${code}/meta`), (cur) => {
        if (cur) return; // ocupado: abortar
        return { createdAt: Date.now(), creatorId: this.myId, status: 'lobby' };
      }, { applyLocally: false });
      if (res.committed) {
        this.code = code;
        await fb.set(this.r('players/' + this.myId), { name: this.me.name, color: this.me.color, isBot: false, joinedAt: Date.now() });
        this.attach();
        return code;
      }
    }
    throw new Error('No se pudo crear la sala. Inténtalo de nuevo.');
  }

  async join(code) {
    this.code = code;
    const [metaS, playersS, kickedS] = await Promise.all([fb.get(this.r('meta')), fb.get(this.r('players')), fb.get(this.r('kicked/' + this.myId))]);
    if (!metaS.exists()) { const e = new Error('No existe la sala ' + code + '.'); e.notFound = true; throw e; }
    if (kickedS.val()) throw new Error('Has sido expulsado de esta sala.');
    const meta = metaS.val();
    const players = playersS.val() || {};
    if (!players[this.myId]) {
      if (meta.status !== 'lobby') throw new Error('La partida de la sala ' + code + ' ya ha empezado.');
      const list = Object.values(players);
      if (list.length >= 12) throw new Error('La sala está llena (12 jugadores).');
      await fb.set(this.r('players/' + this.myId), {
        name: this.me.name, color: firstFreeColor(list.map((p) => p.color), this.me.color), isBot: false, joinedAt: Date.now(),
      });
    }
    this.attach();
    return code;
  }

  /** Borra salas de más de 2 días (best effort). */
  async cleanupOld() {
    try {
      const q = fb.query(fb.ref(this.db, 'rooms'), fb.orderByChild('meta/createdAt'), fb.endAt(Date.now() - OLD_ROOM_MS), fb.limitToFirst(20));
      const snap = await fb.get(q);
      const jobs = [];
      snap.forEach((c) => { jobs.push(fb.remove(c.ref).catch(() => {})); });
      await Promise.all(jobs);
    } catch (e) { /* sin permiso o sin índice: no importa */ }
  }

  /* ---------------- Suscripciones ---------------- */
  attach() {
    setLastRoom(this.code);
    try { const u = new URL(location.href); u.searchParams.set('sala', this.code); history.replaceState(null, '', u); } catch (e) { /* */ }
    const listen = (ref, cb) => { const un = fb.onValue(ref, cb, (err) => console.warn('Firebase:', err && err.message)); this.unsubs.push(un); };

    listen(fb.ref(this.db, '.info/serverTimeOffset'), (s) => { this.serverOffset = s.val() || 0; });
    listen(fb.ref(this.db, '.info/connected'), (s) => this.onConnected(!!s.val()));
    listen(this.r('meta'), (s) => {
      const had = !!this.meta;
      this.meta = s.val();
      if (!this.meta && had && !this.left) { this.left = true; this.emit('closed', 'La sala ya no existe.'); return; }
      this.emitLobby();
    });
    listen(this.r('players'), (s) => {
      const prev = this.players;
      this.players = s.val() || {};
      if (this.meta?.status === 'lobby') {
        for (const [id, p] of Object.entries(this.players)) if (!prev[id] && id !== this.myId && Object.keys(prev).length && !p.isBot) this.emit('status', { kind: 'joined', name: p.name });
        for (const [id, p] of Object.entries(prev)) if (!this.players[id] && !p.isBot) {
          if (id === this.myId && !this.left) { this.left = true; this.emit('closed', 'El creador te ha retirado de la sala.'); return; }
          this.emit('status', { kind: 'left', name: p.name });
        }
      }
      this.emitLobby();
    });
    listen(this.r('presence'), (s) => { this.presence = s.val() || {}; this.emitLobby(); this.tick(); });
    listen(this.r('autoplay'), (s) => {
      this.autoplay = s.val() || {};
      if (this.autoplay[this.myId] && this.connected) this.reclaim();
      this.emitLobby(); this.tick();
    });
    listen(this.r('kicked/' + this.myId), (s) => {
      if (s.val() && !this.left) { this.kicked = true; this.left = true; setLastRoom(null); this.detach(); this.emit('closed', 'El creador de la sala te ha expulsado.'); }
    });
    listen(this.r('game'), (s) => this.onGame(s.val()));

    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('online', this.onOnline);
    window.addEventListener('pageshow', this.onVisible);
    this.ticker = setInterval(() => this.tick(), 300);
    this.netWatch = setInterval(() => this.emitConn(), 2000);
  }

  onConnected(on) {
    this.connected = on;
    if (on) {
      this.everConnected = true;
      const pres = this.r('presence/' + this.myId);
      fb.onDisconnect(pres).set({ online: false, lastSeen: fb.serverTimestamp(), visible: false })
        .then(() => fb.set(pres, { online: true, lastSeen: fb.serverTimestamp(), visible: !document.hidden }))
        .catch((e) => console.warn(e));
      if (this.autoplay[this.myId]) this.reclaim();
    } else {
      this.lostAt = Date.now();
    }
    this.emitConn();
  }

  /** Volví: recupero el control de mi tributo (salvo que me hayan expulsado). */
  reclaim() {
    clearTimeout(this.reclaimTimer);
    this.reclaimTimer = setTimeout(async () => {
      if (this.left || this.kicked || !this.autoplay[this.myId]) return;
      try {
        if ((await fb.get(this.r('kicked/' + this.myId))).val()) return;
        await fb.remove(this.r('autoplay/' + this.myId));
        if (this.state) this.emit('status', { kind: 'autoplay-back' });
      } catch (e) { /* */ }
    }, 600);
  }

  emitConn() {
    let level = 'ok';
    if (!this.connected) level = (typeof navigator !== 'undefined' && navigator.onLine === false) || Date.now() - (this.lostAt || 0) > 12000 || !this.everConnected ? 'down' : 'flaky';
    if (level !== this.lastLevel) { this.lastLevel = level; this.emit('status', { kind: 'conn', level }); }
  }

  /** Al volver de segundo plano o recuperar la red: reconectar y releer la partida. */
  async resync(why) {
    if (this.left || !this.code) return;
    if (document.hidden) { this.setVisible(false); return; }
    this.setVisible(true);
    try {
      if (!this.connected) { fb.goOffline(this.db); fb.goOnline(this.db); } else fb.goOnline(this.db);
    } catch (e) { /* */ }
    try {
      const s = await fb.get(this.r('game'));
      this.onGame(s.val());
    } catch (e) { /* sin red todavía: llegará por onValue */ }
    if (this.missedWhileHidden > 1) this.emit('status', { kind: 'resynced' });
    this.missedWhileHidden = 0;
    this.emitConn();
    this.tick();
  }

  setVisible(v) {
    if (!this.connected || !this.code) return;
    fb.update(this.r('presence/' + this.myId), { visible: v, lastSeen: fb.serverTimestamp() }).catch(() => {});
  }

  /* ---------------- Estado de la partida ---------------- */
  onGame(val) {
    if (this.left || !val || !val.stateJson) return;
    const v = Number(val.version) || 0;
    if (v <= this.version) return;
    let state, events = [];
    try { state = JSON.parse(val.stateJson); } catch (e) { console.error('Estado ilegible', e); return; }
    const consecutive = v === this.version + 1;
    const first = this.version === 0;
    if (consecutive) { try { events = JSON.parse(val.eventsJson || '[]'); } catch (e) { events = []; } }
    const hidden = typeof document !== 'undefined' && document.hidden;
    const jumped = !consecutive && !first;
    const sync = jumped || (first && v > 1) || hidden;
    if (hidden) this.missedWhileHidden++;
    this.version = v; this.state = state; this.recvAt = Date.now();
    this.emit('state', { state, events: sync ? [] : events, sync });
    if (jumped && !hidden) this.emit('status', { kind: 'resynced' });
    if (first && v > 1) this.emit('status', { kind: 'rejoined-room' });
    if (state.phase === 'ended') { setLastRoom(null); if (this.meta?.status !== 'ended') fb.update(this.r('meta'), { status: 'ended' }).catch(() => {}); }
    this.tick();
  }

  /** Ejecuta una acción del motor de forma atómica sobre `game`. build(state) → { state, events } | null */
  async transact(expectedVersion, build) {
    let outcome = null;
    const res = await fb.runTransaction(this.r('game'), (cur) => {
      outcome = null;
      if (!cur) return cur; // sin caché: el servidor reintentará con el valor real
      if (Number(cur.version) !== expectedVersion) { outcome = { error: 'La partida ha cambiado; vuelve a intentarlo.' }; return; }
      let st;
      try { st = JSON.parse(cur.stateJson); } catch (e) { outcome = { error: 'Estado ilegible' }; return; }
      const r = build(st);
      if (!r || r.error) { outcome = { error: r?.error || 'Acción no válida' }; return; }
      outcome = { ok: true, state: r.state };
      return { version: expectedVersion + 1, stateJson: JSON.stringify(r.state), eventsJson: JSON.stringify(r.events || []), actor: this.myId, at: Date.now() };
    }, { applyLocally: false });
    if (res.committed && outcome?.ok) { this.onGame(res.snapshot.val()); return { ok: true }; }
    return outcome || { error: 'No se pudo aplicar la acción.' };
  }

  canControl(playerId) { return playerId === this.myId && !this.kicked; }

  async dispatch(action) {
    if (!this.state) return;
    if (!this.connected) this.emit('status', { kind: 'queued' });
    const v = this.version;
    try {
      const res = await this.transact(v, (st) => {
        const cur = st.players[st.currentIndex];
        if (st.phase !== 'playing' || !cur || cur.id !== this.myId) return { error: 'No es tu turno.' };
        const r = this.engine.applyAction(st, this.myId, action);
        return r.error ? { error: r.error } : r;
      });
      if (res.error) this.emit('error', res.error);
    } catch (e) { console.error(e); this.emit('error', 'No se pudo enviar la jugada: ' + e.message); }
  }

  /* ---------------- Bots y conductor ---------------- */
  isAuto(p) { return !!p && (p.isBot || !!this.autoplay[p.id]); }
  needsBot() {
    const st = this.state;
    const cur = st && st.players[st.currentIndex];
    return !!(st && st.phase === 'playing' && cur && this.isAuto(cur));
  }
  /** Conductor: el cliente online (preferiblemente visible) con clientId menor. */
  conductorId() {
    const on = Object.entries(this.presence).filter(([id, p]) => p && p.online && this.players[id]);
    const vis = on.filter(([, p]) => p.visible !== false);
    const pool = (vis.length ? vis : on).map(([id]) => id).sort();
    return pool[0] || null;
  }
  animationsDone(idle = true) {
    if (!idle) return;
    this.animDoneVersion = this.version; this.animDoneAt = Date.now();
    setTimeout(() => this.tick(), BOT_DELAY + 20);
  }
  tick() {
    if (this.left || this.botBusy || !this.connected || !this.needsBot()) return;
    const v = this.version, now = Date.now();
    const doneAt = this.animDoneVersion === v ? this.animDoneAt : null;
    if (this.conductorId() === this.myId) {
      if ((doneAt && now - doneAt >= BOT_DELAY) || now - this.recvAt > 20000) this.botStep(v);
    } else {
      const base = doneAt ?? this.recvAt + 12000;
      if (now - base >= FALLBACK_AFTER) this.botStep(v);
    }
  }
  async botStep(v) {
    this.botBusy = true;
    try {
      const res = await this.transact(v, (st) => {
        const cur = st.players[st.currentIndex];
        if (st.phase !== 'playing' || !this.isAuto(cur)) return { error: 'no-bot' };
        let r = null;
        try { const a = this.engine.botChooseAction(st, Math.random); if (a) r = this.engine.applyAction(st, cur.id, a); } catch (e) { console.error(e); }
        if (!r || r.error) {
          const avail = this.engine.getAvailableActions(st) || [];
          const alt = avail[0] && (avail[0].type === 'CHOOSE_MOVE' && avail[0].index == null ? { ...avail[0], index: 0 } : avail[0]);
          if (alt) r = this.engine.applyAction(st, cur.id, alt);
        }
        return r;
      });
      if (res.ok) this.botCommits.push(v);
      if (res.error && res.error !== 'no-bot' && !/cambiado/.test(res.error)) console.warn('El bot no pudo actuar:', res.error);
    } catch (e) { console.warn(e); }
    finally { this.botBusy = false; }
  }

  /* ---------------- Lobby ---------------- */
  get isCreator() {
    if (!this.meta) return false;
    if (this.meta.creatorId === this.myId) return true;
    // Si el creador abandonó la sala de espera, manda el humano más antiguo.
    if (this.players[this.meta.creatorId]) return false;
    const humans = Object.entries(this.players).filter(([, p]) => !p.isBot).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
    return humans[0]?.[0] === this.myId;
  }
  lobbyList() {
    return Object.entries(this.players).sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0)).map(([id, p]) => {
      const pr = this.presence[id];
      return {
        id, name: p.name, color: p.color, isBot: !!p.isBot,
        isHost: this.meta?.creatorId === id,
        connected: p.isBot ? true : !!(pr && pr.online),
        lastSeen: pr?.lastSeen || p.joinedAt || 0,
        autoplay: !!this.autoplay[id],
      };
    });
  }
  emitLobby() { if (!this.left) this.emit('lobby', this.lobbyList()); }

  addBot() {
    const list = Object.values(this.players);
    if (this.meta?.status !== 'lobby' || list.length >= 12) return;
    const id = rid('bot-');
    fb.set(this.r('players/' + id), { name: botName(list.map((p) => p.name)), color: firstFreeColor(list.map((p) => p.color)), isBot: true, joinedAt: Date.now() })
      .catch((e) => this.emit('error', 'No se pudo añadir el bot: ' + e.message));
  }
  canRemove(id) { const p = this.players[id]; return !!p && id !== this.myId && this.meta?.status === 'lobby' && (this.isCreator || p.isBot); }
  removePlayer(id) {
    if (!this.canRemove(id)) return;
    fb.remove(this.r('players/' + id)).catch(() => {});
    if (!this.players[id].isBot) fb.remove(this.r('presence/' + id)).catch(() => {});
  }

  async start() {
    if (!this.isCreator) return false;
    const list = this.lobbyList();
    if (list.length < 2) return false;
    const st = this.engine.createGame(list.map((p) => ({ id: p.id, name: p.name, color: p.color, isBot: p.isBot })));
    const cur = st.players[st.currentIndex];
    const res = await fb.runTransaction(this.r('game'), (g) => {
      if (g && g.version) return; // ya empezó
      return { version: 1, stateJson: JSON.stringify(st), eventsJson: JSON.stringify(cur ? [{ type: 'turn', playerId: cur.id }] : []), actor: this.myId, at: Date.now() };
    }, { applyLocally: false });
    if (res.committed) await fb.update(this.r('meta'), { status: 'playing' }).catch(() => {});
    return true;
  }

  /* ---------------- Ausencias ---------------- */
  /** Milisegundos que lleva ausente un humano (0 si está conectado). */
  absentFor(id) {
    const p = this.players[id];
    if (!p || p.isBot) return 0;
    const pr = this.presence[id];
    if (pr && pr.online) return 0;
    return Math.max(0, this.serverNow() - (pr?.lastSeen || p.joinedAt || 0));
  }
  canPlayFor(id) {
    const st = this.state;
    const cur = st && st.players[st.currentIndex];
    return !!(cur && cur.id === id && id !== this.myId && st.phase === 'playing' && !cur.isBot && !this.autoplay[id] && this.absentFor(id) > PLAY_FOR_AFTER);
  }
  playFor(id) { if (this.canPlayFor(id)) fb.set(this.r('autoplay/' + id), true).catch(() => {}); }
  canKick(id) { const p = this.players[id]; return !!p && !p.isBot && id !== this.myId && this.isCreator && this.meta?.status === 'playing'; }
  async kick(id) {
    if (!this.canKick(id)) return;
    await fb.update(this.r(), { ['kicked/' + id]: true, ['autoplay/' + id]: true }).catch((e) => this.emit('error', e.message));
  }

  /* ---------------- Salir ---------------- */
  detach() {
    this.unsubs.forEach((u) => { try { u(); } catch (e) { /* */ } });
    this.unsubs = [];
    clearInterval(this.ticker); clearInterval(this.netWatch);
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('pageshow', this.onVisible);
  }
  leave() {
    const wasLeft = this.left;
    this.left = true;
    this.detach();
    if (!this.code || wasLeft && this.kicked) return;
    setLastRoom(null);
    const pres = this.r('presence/' + this.myId);
    const status = this.meta?.status;
    if (status === 'lobby') {
      fb.remove(this.r('players/' + this.myId)).catch(() => {});
      fb.onDisconnect(pres).cancel().catch(() => {});
      fb.remove(pres).catch(() => {});
    } else {
      // La partida sigue sin mí: la IA juega por mí hasta que vuelva.
      if (status === 'playing' && this.state?.phase === 'playing') fb.set(this.r('autoplay/' + this.myId), true).catch(() => {});
      fb.set(pres, { online: false, lastSeen: fb.serverTimestamp(), visible: false }).catch(() => {});
    }
  }
}
