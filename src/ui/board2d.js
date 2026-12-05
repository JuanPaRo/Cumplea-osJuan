// Tablero 2D de respaldo (canvas) con la misma API que createBoard3D.
// Se usa si src/render/board3d.js no está disponible o si WebGL falla (?board=2d lo fuerza).
const RINGS = 15, SECTORS = 24;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createBoard3D(container) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block';
  container.append(canvas);
  const ctx = canvas.getContext('2d');
  let state = null, moves = [], onPick = null, pos = {}, night = false, raf = 0;

  const geom = () => {
    const w = canvas.clientWidth, hgt = canvas.clientHeight;
    const R = Math.min(w, hgt) * 0.46;
    return { cx: w / 2, cy: hgt / 2, R, step: R / (RINGS + 1) };
  };
  const cellXY = (c) => {
    const { cx, cy, step } = geom();
    if (!c || c.ring === 0) return [cx, cy];
    const a = ((c.sector + 0.5) / SECTORS) * Math.PI * 2 - Math.PI / 2;
    const r = (c.ring + 0.5) * step;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function draw() {
    const { cx, cy, R, step } = geom();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.4);
    g.addColorStop(0, night ? '#1b2340' : '#2c3b26'); g.addColorStop(1, night ? '#05070f' : '#0d120b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    ctx.strokeStyle = 'rgba(212,168,67,0.18)'; ctx.lineWidth = 1;
    for (let r = 1; r <= RINGS + 1; r++) { ctx.beginPath(); ctx.arc(cx, cy, r * step, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(212,168,67,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 5 * step, 0, Math.PI * 2); ctx.arc(cx, cy, 6 * step, 0, Math.PI * 2, true); ctx.fillStyle = 'rgba(212,168,67,0.08)'; ctx.fill();
    ctx.strokeStyle = 'rgba(212,168,67,0.12)'; ctx.lineWidth = 1;
    for (let s = 0; s < SECTORS; s++) {
      const a = (s / SECTORS) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * step, cy + Math.sin(a) * step); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
    }
    ctx.fillStyle = '#d4a843'; ctx.beginPath(); ctx.arc(cx, cy, step * 0.9, 0, Math.PI * 2); ctx.fill();
    for (const m of moves) {
      const [x, y] = cellXY(m.dest);
      ctx.fillStyle = 'rgba(120,255,180,0.35)'; ctx.strokeStyle = '#7dffb3';
      ctx.beginPath(); ctx.arc(x, y, step * 0.42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (!state) return;
    state.players.forEach((p) => {
      if (p.status === 'dead') return;
      const xy = pos[p.id] || cellXY(p);
      ctx.fillStyle = p.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(xy[0], xy[1], step * 0.36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
  }
  canvas.addEventListener('click', (e) => {
    if (!moves.length || !onPick) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const { step } = geom();
    let best = -1, bd = Infinity;
    moves.forEach((m, i) => { const [mx, my] = cellXY(m.dest); const d = Math.hypot(mx - x, my - y); if (d < bd) { bd = d; best = i; } });
    if (best >= 0 && bd < step * 0.8) onPick(best);
  });
  const ro = new ResizeObserver(resize); ro.observe(container);
  resize();

  return {
    setState(s) { state = s; night = !!s.isNight; pos = {}; draw(); },
    async playEvents(events) {
      for (const ev of events || []) {
        if (ev.type === 'move' && ev.path && state) {
          for (const c of ev.path) { pos[ev.playerId] = cellXY(c); draw(); await sleep(110); }
        } else if (ev.type === 'combat' || ev.type === 'death') await sleep(300);
        else if (ev.type === 'phase') { night = ev.isNight; draw(); }
      }
    },
    highlightMoves(m, cb) { moves = m || []; onPick = cb; draw(); },
    focusPlayer() {},
    dispose() { ro.disconnect(); cancelAnimationFrame(raf); canvas.remove(); },
  };
}
