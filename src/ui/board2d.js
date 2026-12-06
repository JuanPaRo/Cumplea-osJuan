// Tablero 2D de respaldo (canvas) con la misma API que createBoard3D.
// Se usa si src/render/board3d.js no está disponible o si WebGL falla (?board=2d lo fuerza).
const RINGS = 15, SECTORS = 24;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keyOf = (c) => (!c || c.ring === 0 || c.sector == null ? '0' : `${c.ring}:${c.sector}`);
const TAP_SLOP = 10;

export function createBoard3D(container) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none';
  container.append(canvas);
  const ctx = canvas.getContext('2d');
  let state = null, pos = {}, night = false, raf = 0;
  // Resaltado de movimientos: destinos, selección (toque) y vista previa (ratón)
  let hl = { moves: [], onPick: null, onSelect: null, sig: '', selKey: null, hoverKey: null, byKey: new Map() };
  let targets = [];            // ids atacables (paso de combate)
  let shots = [];              // proyectiles en vuelo { from:[x,y], to:[x,y], k, kind }
  // Vista (zoom/encuadre): pantalla = base * s + t
  const view = { s: 1, tx: 0, ty: 0 };
  let viewAnim = 0;
  let pulseT = 0;

  const geom = () => {
    const w = canvas.clientWidth, hgt = canvas.clientHeight;
    const R = Math.min(w, hgt) * 0.46;
    return { cx: w / 2, cy: hgt / 2, R, step: R / (RINGS + 1) };
  };
  const cellXY = (c) => {
    const { cx, cy, step } = geom();
    if (!c || c.ring === 0 || c.sector == null) return [cx, cy];
    const a = ((c.sector + 0.5) / SECTORS) * Math.PI * 2 - Math.PI / 2;
    const r = (c.ring + 0.5) * step;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const toScreen = ([x, y]) => [x * view.s + view.tx, y * view.s + view.ty];
  const keyCell = (k) => (k === '0' ? { ring: 0, sector: null } : { ring: +k.split(':')[0], sector: +k.split(':')[1] });

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr;
    draw();
  }
  function cellPath(c, inset = 0) {
    const { cx, cy, step } = geom();
    ctx.beginPath();
    if (!c || c.ring === 0) { ctx.arc(cx, cy, step * 0.95, 0, Math.PI * 2); return; }
    const a0 = (c.sector / SECTORS) * Math.PI * 2 - Math.PI / 2, a1 = ((c.sector + 1) / SECTORS) * Math.PI * 2 - Math.PI / 2;
    const r0 = c.ring * step + inset, r1 = (c.ring + 1) * step - inset;
    ctx.arc(cx, cy, r1, a0 + 0.01, a1 - 0.01);
    ctx.arc(cx, cy, r0, a1 - 0.01, a0 + 0.01, true);
    ctx.closePath();
  }
  function draw() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = night ? '#05070f' : '#0d120b'; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.tx, dpr * view.ty);
    const { cx, cy, R, step } = geom();
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.4);
    g.addColorStop(0, night ? '#1b2340' : '#2c3b26'); g.addColorStop(1, night ? '#05070f' : '#0d120b');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(212,168,67,0.18)'; ctx.lineWidth = 1 / view.s;
    for (let r = 1; r <= RINGS + 1; r++) { ctx.beginPath(); ctx.arc(cx, cy, r * step, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(cx, cy, 5 * step, 0, Math.PI * 2); ctx.arc(cx, cy, 6 * step, 0, Math.PI * 2, true); ctx.fillStyle = 'rgba(212,168,67,0.08)'; ctx.fill();
    ctx.strokeStyle = 'rgba(212,168,67,0.12)';
    for (let s = 0; s < SECTORS; s++) {
      const a = (s / SECTORS) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * step, cy + Math.sin(a) * step); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
    }
    ctx.fillStyle = '#d4a843'; ctx.beginPath(); ctx.arc(cx, cy, step * 0.9, 0, Math.PI * 2); ctx.fill();
    const pulse = 0.5 + 0.5 * Math.sin(pulseT * 4.5);
    // Camino del destino seleccionado / bajo el ratón
    const showKey = hl.hoverKey || hl.selKey;
    const mvShown = showKey != null ? hl.moves[hl.byKey.get(showKey)] : null;
    if (mvShown) {
      ctx.fillStyle = `rgba(24,180,255,${0.35 + 0.2 * pulse})`;
      for (const c of mvShown.path || []) { if (keyOf(c) === showKey) continue; cellPath(c, step * 0.08); ctx.fill(); }
    }
    for (const [k] of hl.byKey) {
      const c = keyCell(k);
      const sel = k === showKey;
      cellPath(c, step * 0.04);
      ctx.fillStyle = sel ? `rgba(93,255,160,${0.6 + 0.3 * pulse})` : `rgba(255,190,40,${0.4 + 0.35 * pulse})`;
      ctx.fill();
      ctx.lineWidth = (sel ? 3 : 2) / view.s; ctx.strokeStyle = sel ? '#ffffff' : '#fff1b0'; ctx.stroke();
    }
    if (!state) return;
    state.players.forEach((p) => {
      if (p.status === 'dead') return;
      const xy = pos[p.id] || cellXY(p);
      if (targets.includes(p.id)) {
        ctx.strokeStyle = `rgba(255,42,42,${0.6 + 0.4 * pulse})`; ctx.lineWidth = 3.5 / view.s;
        ctx.beginPath(); ctx.arc(xy[0], xy[1], step * (0.55 + 0.1 * pulse), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = p.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2 / view.s;
      ctx.globalAlpha = p.hidden ? 0.5 : 1;
      ctx.beginPath(); ctx.arc(xy[0], xy[1], step * 0.36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = 1;
    });
    for (const sh of shots) {
      const x = sh.from[0] + (sh.to[0] - sh.from[0]) * sh.k, y = sh.from[1] + (sh.to[1] - sh.from[1]) * sh.k - Math.sin(sh.k * Math.PI) * step * (sh.kind === 'axe' ? 1.2 : 2);
      ctx.strokeStyle = 'rgba(255,240,190,0.5)'; ctx.lineWidth = 1.5 / view.s; ctx.setLineDash([4 / view.s, 4 / view.s]);
      ctx.beginPath(); ctx.moveTo(sh.from[0], sh.from[1]); ctx.lineTo(sh.to[0], sh.to[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.save(); ctx.translate(x, y);
      if (sh.kind === 'axe') { ctx.rotate(sh.k * Math.PI * 6); ctx.font = `${step * 0.9}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🪓', 0, 0); }
      else { ctx.rotate(Math.atan2(sh.to[1] - sh.from[1], sh.to[0] - sh.from[0])); ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 2.5 / view.s; ctx.beginPath(); ctx.moveTo(-step * 0.5, 0); ctx.lineTo(step * 0.5, 0); ctx.stroke(); ctx.fillStyle = '#d8dde3'; ctx.beginPath(); ctx.moveTo(step * 0.6, 0); ctx.lineTo(step * 0.38, -step * 0.14); ctx.lineTo(step * 0.38, step * 0.14); ctx.fill(); }
      ctx.restore();
    }
  }
  // Bucle ligero mientras haya algo animado (pulsos de resaltado)
  function loop() {
    raf = 0;
    pulseT += 1 / 60;
    draw();
    if (hl.byKey.size || targets.length || shots.length) raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

  function animateView(to, dur = 450) {
    const id = ++viewAnim;
    const from = { ...view };
    const t0 = performance.now();
    return new Promise((resolve) => {
      const stepFn = () => {
        if (id !== viewAnim) return resolve();
        const k = Math.min(1, (performance.now() - t0) / dur);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        view.s = from.s + (to.s - from.s) * e; view.tx = from.tx + (to.tx - from.tx) * e; view.ty = from.ty + (to.ty - from.ty) * e;
        draw();
        if (k < 1) requestAnimationFrame(stepFn); else resolve();
      };
      requestAnimationFrame(stepFn);
    });
  }
  /** Encuadra destinos + ficha actual en la zona libre de la pantalla. */
  function frameMoves(insets = {}) {
    const pts = [...hl.byKey.keys()].map((k) => cellXY(keyCell(k)));
    const cur = state && state.players[state.currentIndex];
    if (cur && cur.status !== 'dead') pts.push(cellXY(cur));
    return framePts(pts, insets);
  }
  function framePts(pts, insets = {}) {
    if (!pts.length) return;
    const { step } = geom();
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const top = (insets.top ?? 64) + 16, bottom = (insets.bottom ?? 0) + 16, side = 16;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs) - step, x1 = Math.max(...xs) + step, y0 = Math.min(...ys) - step, y1 = Math.max(...ys) + step;
    const aw = Math.max(80, W - 2 * side), ah = Math.max(80, H - top - bottom);
    const s = Math.max(1, Math.min(3.2, aw / (x1 - x0), ah / (y1 - y0)));
    const tx = side + aw / 2 - ((x0 + x1) / 2) * s, ty = top + ah / 2 - ((y0 + y1) / 2) * s;
    return animateView({ s, tx, ty });
  }

  function destNear(sx, sy, radius) {
    let best = null, bd = Infinity;
    for (const k of hl.byKey.keys()) {
      const [x, y] = toScreen(cellXY(keyCell(k)));
      const d = Math.hypot(x - sx, y - sy);
      if (d < bd) { bd = d; best = k; }
    }
    const { step } = geom();
    return bd <= Math.max(radius, step * view.s * 0.8) ? best : null;
  }
  function selectKey(k, notify) {
    hl.selKey = k;
    draw();
    if (notify && hl.onSelect) hl.onSelect(k == null ? null : hl.byKey.get(k));
  }

  const pointers = new Map();
  let multi = false;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), drag: false });
    if (pointers.size > 1) multi = true;
  });
  canvas.addEventListener('pointermove', (e) => {
    const pt = pointers.get(e.pointerId);
    if (pt && Math.hypot(e.clientX - pt.x, e.clientY - pt.y) > TAP_SLOP) pt.drag = true;
    if (e.pointerType !== 'mouse' || !hl.byKey.size) return;
    const [x, y] = local(e);
    const k = destNear(x, y, 40);
    if (k !== hl.hoverKey) { hl.hoverKey = k; canvas.style.cursor = k ? 'pointer' : ''; draw(); }
  });
  canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); if (!pointers.size) multi = false; });
  canvas.addEventListener('pointerup', (e) => {
    const pt = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    const wasMulti = multi;
    if (!pointers.size) multi = false;
    if (!pt || wasMulti || pt.drag || Math.hypot(e.clientX - pt.x, e.clientY - pt.y) > TAP_SLOP || !hl.byKey.size) return;
    const touch = e.pointerType !== 'mouse';
    const [x, y] = local(e);
    const k = destNear(x, y, touch ? 48 : 40);
    if (!k) { if (touch && hl.selKey) selectKey(null, true); return; }
    const idx = hl.byKey.get(k);
    if (!touch || hl.byKey.size === 1 || hl.selKey === k || !hl.onSelect) { if (hl.onPick) hl.onPick(idx); return; }
    selectKey(k, true);
  });
  const ro = new ResizeObserver(resize); ro.observe(container);
  resize();

  return {
    setState(s) { state = s; night = !!s.isNight; pos = {}; draw(); },
    async playEvents(events) {
      for (const ev of events || []) {
        if (ev.type === 'move' && ev.path && state) {
          for (const c of ev.path) { pos[ev.playerId] = cellXY(c); draw(); await sleep(110); }
        } else if (ev.type === 'combat' && ev.ranged && state) {
          const a = state.players.find((p) => p.id === ev.attackerId), d = state.players.find((p) => p.id === ev.defenderId);
          if (a && d) {
            const sh = { from: pos[a.id] || cellXY(a), to: pos[d.id] || cellXY(d), k: 0, kind: ev.weapon === 2 ? 'axe' : 'arrow' };
            shots.push(sh);
            const t0 = performance.now(), dur = 600;
            while (sh.k < 1) { await sleep(16); sh.k = Math.min(1, (performance.now() - t0) / dur); draw(); }
            await sleep(250);
            shots = shots.filter((x) => x !== sh);
            draw();
          }
        } else if (ev.type === 'combat' || ev.type === 'death') await sleep(300);
        else if (ev.type === 'phase') { night = ev.isNight; draw(); }
      }
    },
    /** Igual que en 3D: onPick(index) confirma; opts.onSelect(index|null) para el toque que solo selecciona; opts.frame encuadra. */
    highlightMoves(m, cb, opts = {}) {
      const list = m || [];
      const sig = list.map((x) => keyOf(x.dest)).join('|');
      if (sig && sig === hl.sig) { hl.moves = list; hl.onPick = cb; hl.onSelect = opts.onSelect || null; return; }
      hl = { moves: list, onPick: cb, onSelect: opts.onSelect || null, sig, selKey: null, hoverKey: null, byKey: new Map() };
      list.forEach((mv, i) => { const k = keyOf(mv.dest); if (!hl.byKey.has(k)) hl.byKey.set(k, i); });
      if (hl.byKey.size) { if (opts.frame !== false) frameMoves(opts.frame || {}); kick(); }
      else if (view.s !== 1 || view.tx || view.ty) animateView({ s: 1, tx: 0, ty: 0 });
      draw();
    },
    highlightTargets(ids, opts = {}) {
      const sig = (ids || []).join('|');
      const changed = sig !== targets.join('|');
      targets = [...(ids || [])];
      if (targets.length && changed && opts.frame && state) {
        const cur = state.players[state.currentIndex];
        const pts = state.players.filter((p) => targets.includes(p.id) || p.id === cur?.id).map((p) => cellXY(p));
        framePts(pts, opts.frame);
      } else if (!targets.length && changed && !hl.byKey.size && (view.s !== 1 || view.tx || view.ty)) animateView({ s: 1, tx: 0, ty: 0 });
      draw();
      if (targets.length) kick();
    },
    selectMove(index) {
      let k = null;
      if (index != null) for (const [kk, i] of hl.byKey) if (i === index) k = kk;
      selectKey(k, false);
    },
    frameMoves,
    /** Centro de una celda en px CSS relativos al contenedor (pruebas y tooltips). */
    projectCell(cell) { const [x, y] = toScreen(cellXY(cell)); return { x, y }; },
    focusPlayer() {},
    resetCamera() { return animateView({ s: 1, tx: 0, ty: 0 }); },
    dispose() { ro.disconnect(); cancelAnimationFrame(raf); canvas.remove(); },
  };
}
