// Sesiones de juego: Local (pasar el dispositivo), Anfitrión online (autoritativo) y Cliente online.
// Todas exponen la misma interfaz para la UI:
//   mode, myId, on(evt, cb)  evt: 'lobby' | 'state' | 'error' | 'status' | 'closed'
//   dispatch(action) ; canControl(playerId) ; animationsDone() ; leave()
import { bcListen, bcConnect, peerListen, peerConnect, randomCode, forcedLocalNet, peerAvailable } from './transport.js';
import { firstFreeColor, botName } from '../ui/colors.js';

const BOT_DELAY = 650;           // retardo del bot tras terminar las animaciones
const BOT_SAFETY = 15000;        // si la UI no avisa, el bot juega igualmente
const AUTOPILOT_AFTER = 20000;   // humano desconectado en su turno → juega la IA
const PING_EVERY = 2500, PING_TIMEOUT = 9000;

class Emitter {
  constructor() { this._h = {}; }
  on(e, cb) { (this._h[e] ||= []).push(cb); return this; }
  emit(e, ...a) { (this._h[e] || []).forEach((cb) => { try { cb(...a); } catch (err) { console.error(err); } }); }
}

const uid = (p) => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);

export function getClientId() {
  try {
    let id = sessionStorage.getItem('arena-client-id');
    if (!id) { id = uid('h-'); sessionStorage.setItem('arena-client-id', id); }
    return id;
  } catch (e) { return uid('h-'); }
}

/* ------------------------------------------------------------------ */
/* Autoridad: aplica acciones con el motor y hace jugar a los bots.     */
/* ------------------------------------------------------------------ */
class Authority {
  constructor(engine, onUpdate, isAuto) {
    this.engine = engine; this.onUpdate = onUpdate; this.isAuto = isAuto;
    this.state = null; this.botTimer = null; this.safetyTimer = null; this.stopped = false;
  }
  start(players) {
    this.state = this.engine.createGame(players.map((p) => ({ id: p.id, name: p.name, color: p.color, isBot: !!p.isBot })));
    const cur = this.current();
    this.onUpdate(this.state, cur ? [{ type: 'turn', playerId: cur.id }] : []);
    this.armSafety();
  }
  current() { return this.state && this.state.players[this.state.currentIndex]; }
  apply(playerId, action) {
    if (!this.state || this.stopped) return { error: 'No hay partida' };
    let res;
    try { res = this.engine.applyAction(this.state, playerId, action); } catch (e) { console.error(e); return { error: 'Error del motor: ' + e.message }; }
    if (res.error) return res;
    this.state = res.state;
    clearTimeout(this.botTimer); this.botTimer = null;
    this.onUpdate(this.state, res.events || []);
    this.armSafety();
    return res;
  }
  armSafety() {
    clearTimeout(this.safetyTimer);
    if (this.needsBot()) this.safetyTimer = setTimeout(() => this.scheduleBot(0), BOT_SAFETY);
  }
  needsBot() {
    const cur = this.current();
    return !!(this.state && this.state.phase === 'playing' && cur && this.isAuto(cur));
  }
  /** Llamar cuando la UI termina de animar. */
  scheduleBot(delay = BOT_DELAY) {
    if (this.stopped || !this.needsBot() || this.botTimer) return;
    this.botTimer = setTimeout(() => { this.botTimer = null; this.botStep(); }, delay);
  }
  botStep() {
    if (!this.needsBot()) return;
    clearTimeout(this.safetyTimer);
    const cur = this.current();
    let action = null;
    try { action = this.engine.botChooseAction(this.state, Math.random); } catch (e) { console.error(e); }
    let res = action ? this.apply(cur.id, action) : { error: 'sin acción' };
    if (res.error) {
      // Plan B: primera acción disponible
      const avail = this.engine.getAvailableActions(this.state) || [];
      const alt = avail[0] && (avail[0].type === 'CHOOSE_MOVE' && avail[0].index == null ? { ...avail[0], index: 0 } : avail[0]);
      if (alt) res = this.apply(cur.id, alt);
      if (res.error) console.warn('El bot no pudo actuar:', res.error);
    }
  }
  stop() { this.stopped = true; clearTimeout(this.botTimer); clearTimeout(this.safetyTimer); }
}

/* ------------------------------------------------------------------ */
/* Local: todos los jugadores en el mismo dispositivo.                  */
/* ------------------------------------------------------------------ */
export class LocalSession extends Emitter {
  constructor(engine) {
    super();
    this.mode = 'local'; this.engine = engine; this.players = []; this.myId = null;
    this.authority = new Authority(engine, (state, events) => this.emit('state', { state, events }), (p) => p.isBot);
  }
  setPlayers(players) { this.players = players; this.emit('lobby', players); }
  start() { this.authority.start(this.players); }
  get state() { return this.authority.state; }
  canControl(playerId) { const p = this.state?.players.find((x) => x.id === playerId); return !!p && !p.isBot; }
  dispatch(action) {
    const cur = this.authority.current();
    if (!cur) return;
    const res = this.authority.apply(cur.id, action);
    if (res.error) this.emit('error', res.error);
  }
  animationsDone() { this.authority.scheduleBot(); }
  leave() { this.authority.stop(); }
}

/* ------------------------------------------------------------------ */
/* Anfitrión online                                                     */
/* ------------------------------------------------------------------ */
export class HostSession extends Emitter {
  constructor(engine, me) {
    super();
    this.mode = 'host'; this.engine = engine;
    this.myId = me.id;
    this.players = [{ id: me.id, name: me.name, color: me.color, isBot: false, isHost: true, connected: true }];
    this.conns = new Map();          // conn -> playerId
    this.disconnectedAt = new Map(); // playerId -> timestamp
    this.started = false; this.code = null; this.transports = [];
    this.authority = new Authority(engine, (state, events) => this.onUpdate(state, events), (p) => p.isBot || this.isAutopilot(p.id));
    this.pingTimer = setInterval(() => this.tick(), PING_EVERY);
  }

  async open() {
    const onConn = (conn) => this.attach(conn);
    // Intentamos PeerJS (internet) con varios códigos; siempre escuchamos también en BroadcastChannel.
    let online = false, lastErr = null;
    if (!forcedLocalNet() && peerAvailable()) {
      for (let attempt = 0; attempt < 3 && !online; attempt++) {
        const code = randomCode();
        try {
          const t = await peerListen(code, onConn, { onBrokerLost: () => this.emit('status', { kind: 'broker-lost' }) });
          this.transports.push(t); this.code = code; online = true;
        } catch (e) { lastErr = e; if (e.message !== 'unavailable-id') break; }
      }
    }
    if (!this.code) this.code = randomCode();
    try { this.transports.push(bcListen(this.code, onConn)); } catch (e) { /* sin BroadcastChannel */ }
    this.online = online;
    this.emit('status', { kind: 'open', code: this.code, online, error: lastErr && lastErr.message });
    this.broadcastLobby();
    return { code: this.code, online };
  }

  attach(conn) {
    conn.onData((msg) => this.onMessage(conn, msg));
    conn.onClose(() => this.onConnClose(conn));
  }

  onMessage(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    conn.lastSeen = Date.now();
    switch (msg.type) {
      case 'hello': return this.onHello(conn, msg);
      case 'action': {
        const pid = this.conns.get(conn);
        if (!pid) return;
        const res = this.authority.apply(pid, msg.action);
        if (res.error) conn.send({ type: 'error', message: res.error });
        return;
      }
      case 'pong': return;
      case 'bye': return conn.close();
      default:
    }
  }

  onHello(conn, msg) {
    const clientId = String(msg.clientId || '').slice(0, 40);
    let p = this.players.find((x) => x.id === clientId);
    if (this.started) {
      if (!p || p.isBot) { conn.send({ type: 'reject', reason: 'La partida ya ha empezado.' }); setTimeout(() => conn.close(), 300); return; }
    } else if (!p) {
      if (this.players.length >= 12) { conn.send({ type: 'reject', reason: 'La sala está llena (12 jugadores).' }); setTimeout(() => conn.close(), 300); return; }
      const name = String(msg.name || 'Tributo').trim().slice(0, 16) || 'Tributo';
      p = { id: clientId, name, color: firstFreeColor(this.players.map((x) => x.color), msg.color), isBot: false, connected: true };
      this.players.push(p);
      this.emit('status', { kind: 'joined', name: p.name });
    }
    // Cerrar conexiones antiguas del mismo jugador
    for (const [c, pid] of this.conns) if (pid === p.id && c !== conn) { this.conns.delete(c); c.close(); }
    this.conns.set(conn, p.id);
    p.connected = true;
    if (this.disconnectedAt.has(p.id)) { this.disconnectedAt.delete(p.id); if (this.started) this.emit('status', { kind: 'rejoined', name: p.name }); }
    conn.send({ type: 'welcome', playerId: p.id, code: this.code, started: this.started });
    if (this.started) conn.send({ type: 'state', state: this.authority.state, events: [], sync: true });
    this.broadcastLobby();
  }

  onConnClose(conn) {
    const pid = this.conns.get(conn);
    this.conns.delete(conn);
    if (!pid) return;
    if ([...this.conns.values()].includes(pid)) return; // sigue con otra conexión
    const p = this.players.find((x) => x.id === pid);
    if (!p) return;
    if (!this.started) {
      this.players = this.players.filter((x) => x.id !== pid);
      this.emit('status', { kind: 'left', name: p.name });
    } else {
      p.connected = false;
      this.disconnectedAt.set(pid, Date.now());
      this.emit('status', { kind: 'disconnected', name: p.name });
    }
    this.broadcastLobby();
  }

  isAutopilot(pid) {
    const t = this.disconnectedAt.get(pid);
    return t != null && Date.now() - t > AUTOPILOT_AFTER;
  }

  tick() {
    const now = Date.now();
    for (const [c] of this.conns) {
      c.send({ type: 'ping', t: now });
      if (c.lastSeen && now - c.lastSeen > PING_TIMEOUT) c.close();
    }
    // Activa el piloto automático si un humano desconectado bloquea la partida.
    if (this.started && this.authority.needsBot()) this.authority.scheduleBot(BOT_DELAY);
  }

  broadcast(msg) { for (const [c] of this.conns) c.send(msg); }
  broadcastLobby() {
    const players = this.players.map((p) => ({ ...p }));
    this.broadcast({ type: 'lobby', players, code: this.code });
    this.emit('lobby', players);
  }

  addBot() {
    if (this.started || this.players.length >= 12) return;
    this.players.push({ id: uid('bot-'), name: botName(this.players.map((p) => p.name)), color: firstFreeColor(this.players.map((p) => p.color)), isBot: true, connected: true });
    this.broadcastLobby();
  }
  removePlayer(id) {
    if (this.started || id === this.myId) return;
    const p = this.players.find((x) => x.id === id);
    if (!p) return;
    if (!p.isBot) for (const [c, pid] of this.conns) if (pid === id) { c.send({ type: 'reject', reason: 'El anfitrión te ha retirado de la sala.' }); this.conns.delete(c); setTimeout(() => c.close(), 200); }
    this.players = this.players.filter((x) => x.id !== id);
    this.broadcastLobby();
  }
  updateMe(name, color) {
    const me = this.players.find((p) => p.id === this.myId);
    if (!me || this.started) return;
    if (name) me.name = name.slice(0, 16);
    if (color && !this.players.some((p) => p.id !== me.id && p.color === color)) me.color = color;
    this.broadcastLobby();
  }

  start() {
    if (this.started || this.players.length < 2) return false;
    this.started = true;
    this.authority.start(this.players);
    this.broadcastLobby();
    return true;
  }

  onUpdate(state, events) {
    this.broadcast({ type: 'state', state, events });
    this.emit('state', { state, events });
  }
  get state() { return this.authority.state; }
  canControl(playerId) { return playerId === this.myId; }
  dispatch(action) {
    const res = this.authority.apply(this.myId, action);
    if (res.error) this.emit('error', res.error);
  }
  animationsDone() { this.authority.scheduleBot(); }
  leave() {
    this.broadcast({ type: 'closed', reason: 'El anfitrión ha cerrado la sala.' });
    clearInterval(this.pingTimer);
    this.authority.stop();
    setTimeout(() => { this.transports.forEach((t) => t.close()); }, 150);
  }
}

/* ------------------------------------------------------------------ */
/* Cliente online                                                       */
/* ------------------------------------------------------------------ */
export class ClientSession extends Emitter {
  constructor(me) {
    super();
    this.mode = 'client'; this.me = me; this.myId = me.id; this.conn = null; this.code = null;
    this.state = null; this.players = []; this.lastSeen = 0; this.leaving = false; this.reconnecting = false;
    this.watch = setInterval(() => this.checkAlive(), 1000);
  }

  async connect(code) {
    this.code = code;
    const conn = await this.openConn(code);
    this.bind(conn);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('El anfitrión no responde.')), 8000);
      this.once = { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } };
    });
  }

  async openConn(code) {
    // 1) misma máquina / sin internet (BroadcastChannel)  2) PeerJS
    try { return await bcConnect(code, 700); } catch (e) { /* no hay anfitrión local */ }
    if (forcedLocalNet() || !peerAvailable()) throw new Error('No se encontró la sala ' + code + '.');
    try { return await peerConnect(code, 9000); } catch (e) {
      if (e.message === 'peer-unavailable') throw new Error('No existe la sala ' + code + '.');
      if (e.message === 'network' || e.message === 'server-error' || e.message === 'socket-error') throw new Error('No se pudo contactar con el servidor de emparejamiento.');
      throw new Error('No se pudo conectar con la sala ' + code + '.');
    }
  }

  bind(conn) {
    this.conn = conn;
    this.lastSeen = Date.now();
    conn.onData((msg) => this.onMessage(msg));
    conn.onClose(() => { if (this.conn === conn) this.lost(); });
    conn.send({ type: 'hello', clientId: this.me.id, name: this.me.name, color: this.me.color });
  }

  onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    this.lastSeen = Date.now();
    switch (msg.type) {
      case 'welcome':
        this.myId = msg.playerId;
        if (this.reconnecting) { this.reconnecting = false; this.emit('status', { kind: 'reconnected' }); }
        if (this.once) { this.once.resolve(msg); this.once = null; }
        return;
      case 'lobby': this.players = msg.players; this.emit('lobby', msg.players); return;
      case 'state': this.state = msg.state; this.emit('state', { state: msg.state, events: msg.events || [], sync: !!msg.sync }); return;
      case 'error': this.emit('error', msg.message); return;
      case 'ping': this.conn && this.conn.send({ type: 'pong', t: msg.t }); return;
      case 'reject':
        this.leaving = true;
        if (this.once) { this.once.reject(new Error(msg.reason)); this.once = null; }
        else this.emit('closed', msg.reason);
        return;
      case 'closed': this.leaving = true; this.emit('closed', msg.reason || 'El anfitrión ha cerrado la sala.'); return;
      default:
    }
  }

  checkAlive() {
    if (this.leaving || this.reconnecting || !this.conn) return;
    if (Date.now() - this.lastSeen > PING_TIMEOUT) { const c = this.conn; this.conn = null; c.close(); this.lost(); }
  }

  async lost() {
    if (this.leaving || this.reconnecting) return;
    this.conn = null;
    this.reconnecting = true;
    this.emit('status', { kind: 'reconnecting', attempt: 0 });
    for (let attempt = 1; attempt <= 8 && !this.leaving; attempt++) {
      await new Promise((r) => setTimeout(r, attempt === 1 ? 800 : 2000));
      this.emit('status', { kind: 'reconnecting', attempt });
      try {
        const conn = await this.openConn(this.code);
        if (this.leaving) { conn.close(); return; }
        this.bind(conn);
        await new Promise((r) => setTimeout(r, 1500));
        if (!this.reconnecting) return; // llegó welcome
      } catch (e) { /* reintentar */ }
    }
    if (!this.leaving) { this.leaving = true; this.emit('closed', 'Se ha perdido la conexión con el anfitrión. Es posible que haya cerrado la partida.'); }
  }

  canControl(playerId) { return playerId === this.myId; }
  dispatch(action) {
    if (!this.conn) { this.emit('error', 'Sin conexión con el anfitrión.'); return; }
    this.conn.send({ type: 'action', action });
  }
  animationsDone() {}
  leave() {
    this.leaving = true;
    clearInterval(this.watch);
    if (this.conn) { this.conn.send({ type: 'bye' }); const c = this.conn; setTimeout(() => c.close(), 100); }
  }
}
