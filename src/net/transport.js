// Capa de transporte abstracta. Una "conexión" expone:
//   { kind, send(obj), onData(cb), onClose(cb), close() }
// Implementaciones: PeerJS (WebRTC, internet) y BroadcastChannel (pestañas del mismo navegador, sin internet).

export const PEER_PREFIX = 'arena-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}
export function normalizeCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function makeConn(kind, sendFn, closeFn) {
  const dataCbs = [], closeCbs = [];
  let closed = false;
  return {
    kind,
    send(obj) { if (!closed) { try { sendFn(obj); } catch (e) { /* conexión rota */ } } },
    onData(cb) { dataCbs.push(cb); },
    onClose(cb) { closeCbs.push(cb); },
    close() { if (closed) return; closed = true; try { closeFn && closeFn(); } catch (e) { /* */ } closeCbs.forEach((c) => c()); },
    _emit(d) { if (!closed) dataCbs.forEach((c) => c(d)); },
    _closed() { if (closed) return; closed = true; closeCbs.forEach((c) => c()); },
    get closed() { return closed; },
  };
}

/* ------------------------------------------------------------------ */
/* BroadcastChannel                                                    */
/* ------------------------------------------------------------------ */

export function bcAvailable() { return typeof BroadcastChannel !== 'undefined'; }

/** El anfitrión escucha conexiones en el canal de la sala. */
export function bcListen(code, onConn) {
  const ch = new BroadcastChannel('arena-net-' + code);
  const hostId = uid();
  const conns = new Map();
  ch.onmessage = (ev) => {
    const m = ev.data;
    if (!m || m.to && m.to !== hostId && m.to !== 'host') return;
    if (m.kind === 'probe') { ch.postMessage({ kind: 'here', to: m.from, from: hostId }); return; }
    if (m.kind === 'connect') {
      const old = conns.get(m.from);
      if (old) old._closed();
      const conn = makeConn('local', (obj) => ch.postMessage({ kind: 'data', to: m.from, from: hostId, data: obj }),
        () => { ch.postMessage({ kind: 'close', to: m.from, from: hostId }); conns.delete(m.from); });
      conns.set(m.from, conn);
      ch.postMessage({ kind: 'accept', to: m.from, from: hostId });
      onConn(conn);
      return;
    }
    const conn = conns.get(m.from);
    if (!conn) return;
    if (m.kind === 'data') conn._emit(m.data);
    else if (m.kind === 'close') { conns.delete(m.from); conn._closed(); }
  };
  const bye = () => { for (const [id] of conns) ch.postMessage({ kind: 'close', to: id, from: hostId }); };
  window.addEventListener('pagehide', bye);
  return {
    close() { bye(); window.removeEventListener('pagehide', bye); conns.forEach((c) => c._closed()); conns.clear(); ch.close(); },
  };
}

/** Un cliente se conecta a la sala por BroadcastChannel. Rechaza si nadie responde. */
export function bcConnect(code, timeoutMs = 900) {
  return new Promise((resolve, reject) => {
    if (!bcAvailable()) return reject(new Error('sin BroadcastChannel'));
    const ch = new BroadcastChannel('arena-net-' + code);
    const me = uid();
    let hostId = null, conn = null;
    const t = setTimeout(() => { if (!conn) { ch.close(); reject(new Error('timeout')); } }, timeoutMs);
    ch.onmessage = (ev) => {
      const m = ev.data;
      if (!m || m.to !== me) return;
      if (m.kind === 'accept' && !conn) {
        clearTimeout(t);
        hostId = m.from;
        conn = makeConn('local', (obj) => ch.postMessage({ kind: 'data', to: hostId, from: me, data: obj }),
          () => { ch.postMessage({ kind: 'close', to: hostId, from: me }); window.removeEventListener('pagehide', bye); ch.close(); });
        const bye = () => ch.postMessage({ kind: 'close', to: hostId, from: me });
        window.addEventListener('pagehide', bye);
        resolve(conn);
        return;
      }
      if (!conn || m.from !== hostId) return;
      if (m.kind === 'data') conn._emit(m.data);
      else if (m.kind === 'close') { conn._closed(); ch.close(); }
    };
    ch.postMessage({ kind: 'connect', to: 'host', from: me });
  });
}

/* ------------------------------------------------------------------ */
/* PeerJS                                                              */
/* ------------------------------------------------------------------ */

export function peerAvailable() { return typeof window !== 'undefined' && typeof window.Peer === 'function'; }

function wrapPeerConn(dc) {
  const conn = makeConn('online', (obj) => dc.send(obj), () => dc.close());
  dc.on('data', (d) => conn._emit(d));
  dc.on('close', () => conn._closed());
  dc.on('error', () => conn._closed());
  return conn;
}

/**
 * El anfitrión registra el id `arena-CODE` en el servidor de PeerJS.
 * Resuelve { close } o rechaza con Error('unavailable-id' | 'network' | ...).
 */
export function peerListen(code, onConn, { timeoutMs = 9000, onBrokerLost } = {}) {
  return new Promise((resolve, reject) => {
    if (!peerAvailable()) return reject(new Error('no-peerjs'));
    const peer = new window.Peer(PEER_PREFIX + code, { debug: 0 });
    let opened = false;
    const t = setTimeout(() => { if (!opened) { peer.destroy(); reject(new Error('network')); } }, timeoutMs);
    peer.on('open', () => {
      opened = true; clearTimeout(t);
      resolve({ close() { peer.destroy(); } });
    });
    peer.on('connection', (dc) => {
      dc.on('open', () => onConn(wrapPeerConn(dc)));
    });
    peer.on('disconnected', () => {
      // Se perdió el servidor de emparejamiento: las conexiones abiertas siguen; intentamos reconectar.
      if (opened && !peer.destroyed) { onBrokerLost && onBrokerLost(); setTimeout(() => { try { peer.reconnect(); } catch (e) { /* */ } }, 1500); }
    });
    peer.on('error', (err) => {
      if (!opened) { clearTimeout(t); peer.destroy(); reject(new Error(err.type || 'error')); }
    });
  });
}

let clientPeer = null;
function getClientPeer(timeoutMs) {
  return new Promise((resolve, reject) => {
    if (clientPeer && !clientPeer.destroyed && clientPeer.open) return resolve(clientPeer);
    if (clientPeer) { try { clientPeer.destroy(); } catch (e) { /* */ } }
    const peer = new window.Peer({ debug: 0 });
    clientPeer = peer;
    const t = setTimeout(() => { reject(new Error('network')); }, timeoutMs);
    peer.on('open', () => { clearTimeout(t); resolve(peer); });
    peer.on('error', (err) => { clearTimeout(t); reject(new Error(err.type || 'error')); });
  });
}

/** Un cliente se conecta al anfitrión por PeerJS. */
export async function peerConnect(code, timeoutMs = 9000) {
  if (!peerAvailable()) throw new Error('no-peerjs');
  const peer = await getClientPeer(timeoutMs);
  return new Promise((resolve, reject) => {
    const dc = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
    const onErr = (err) => { if (err && err.type === 'peer-unavailable') { cleanup(); reject(new Error('peer-unavailable')); } };
    const cleanup = () => { clearTimeout(t); peer.off('error', onErr); };
    const t = setTimeout(() => { cleanup(); try { dc.close(); } catch (e) { /* */ } reject(new Error('timeout')); }, timeoutMs);
    peer.on('error', onErr);
    dc.on('open', () => { cleanup(); resolve(wrapPeerConn(dc)); });
  });
}

/** ¿Forzar transporte local? (?net=local) */
export function forcedLocalNet() {
  try { return new URLSearchParams(location.search).get('net') === 'local'; } catch (e) { return false; }
}
