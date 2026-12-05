// Texturas procedurales (canvas) para el tablero 3D. Sin imágenes externas.
import * as THREE from 'three';

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Dibuja fn(x, y) repetido en las 9 posiciones para que la textura sea continua (tileable).
function wrapped(size, x, y, fn) {
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) fn(x + dx * size, y + dy * size);
}

function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, f);
  return '#' + c.getHexString();
}

const ZONES = {
  meadow: { base: '#86c157', dots: ['#9ad263', '#74ad48', '#a9db73', '#6b9f40'], blades: true, flowers: ['#fff7d6', '#ffe066', '#f7a8c8'] },
  start: { base: '#d8b46a', dots: ['#e3c27e', '#c9a258', '#ebd09a', '#b8914a'], tiles: true },
  forest: { base: '#3f7a3c', dots: ['#356b33', '#4f8c47', '#2d5d2c', '#5d9a4f'], leaves: true, litter: ['#6b5a34', '#7a6a3c'] },
  hills: { base: '#9b9a5a', dots: ['#aaa966', '#8a8a4c', '#b5ad6e', '#7f7d45'], blades: true, dry: true },
  rock: { base: '#8e8f91', dots: ['#9c9da0', '#7d7e80', '#a8a9ab', '#6f7072'], cracks: true },
  ground: { base: '#5f9a45', dots: ['#6aa84d', '#558c3d', '#73b055', '#4c7f37'], blades: true },
  platform: { base: '#cfa964', dots: ['#d9b673', '#bf9a55', '#e2c48a'], tiles: true, big: true },
  stone: { base: '#8a8378', dots: ['#958e82', '#7b746a', '#a09a8f'], tiles: true, cracks: true },
};

/** Textura de zona (repetible). kind: meadow | start | forest | hills | rock | ground | platform | stone */
export function zoneTexture(kind, size = 256) {
  const z = ZONES[kind] || ZONES.meadow;
  const c = canvas(size);
  const g = c.getContext('2d');
  const r = rng(hashStr(kind));
  g.fillStyle = z.base;
  g.fillRect(0, 0, size, size);

  // Manchas suaves de variación
  for (let i = 0; i < 40; i++) {
    const x = r() * size, y = r() * size, rad = 10 + r() * 40;
    const col = z.dots[(r() * z.dots.length) | 0];
    wrapped(size, x, y, (px, py) => {
      const gr = g.createRadialGradient(px, py, 0, px, py, rad);
      gr.addColorStop(0, col + '66');
      gr.addColorStop(1, col + '00');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(px, py, rad, 0, Math.PI * 2);
      g.fill();
    });
  }
  // Moteado fino
  for (let i = 0; i < size * 6; i++) {
    g.fillStyle = z.dots[(r() * z.dots.length) | 0];
    g.globalAlpha = 0.35 + r() * 0.4;
    g.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
  }
  g.globalAlpha = 1;

  if (z.blades) {
    g.lineWidth = 1.2;
    for (let i = 0; i < size * 2.2; i++) {
      const x = r() * size, y = r() * size, len = 3 + r() * 6, a = -Math.PI / 2 + (r() - 0.5) * 0.9;
      g.strokeStyle = z.dry ? (r() < 0.5 ? '#c2b77a' : '#7d7a42') : (r() < 0.5 ? shade(z.base, 0.1) : shade(z.base, -0.1));
      g.globalAlpha = 0.6;
      wrapped(size, x, y, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
        g.stroke();
      });
    }
    g.globalAlpha = 1;
  }
  if (z.flowers) {
    for (let i = 0; i < 26; i++) {
      const x = r() * size, y = r() * size;
      g.fillStyle = z.flowers[(r() * z.flowers.length) | 0];
      wrapped(size, x, y, (px, py) => { g.beginPath(); g.arc(px, py, 1.6, 0, 7); g.fill(); });
    }
  }
  if (z.leaves) {
    for (let i = 0; i < 160; i++) {
      const x = r() * size, y = r() * size, rx = 3 + r() * 6, ry = 2 + r() * 3, a = r() * Math.PI;
      g.fillStyle = z.dots[(r() * z.dots.length) | 0];
      g.globalAlpha = 0.8;
      wrapped(size, x, y, (px, py) => { g.beginPath(); g.ellipse(px, py, rx, ry, a, 0, 7); g.fill(); });
    }
    for (let i = 0; i < 50; i++) {
      const x = r() * size, y = r() * size;
      g.fillStyle = z.litter[(r() * z.litter.length) | 0];
      g.globalAlpha = 0.7;
      wrapped(size, x, y, (px, py) => g.fillRect(px, py, 2 + r() * 4, 1 + r() * 2));
    }
    g.globalAlpha = 1;
  }
  if (z.tiles) {
    const n = z.big ? 4 : 2;
    const step = size / n;
    g.strokeStyle = shade(z.base, -0.18);
    g.lineWidth = 2;
    g.globalAlpha = 0.55;
    for (let i = 0; i <= n; i++) {
      g.beginPath(); g.moveTo(0, i * step); g.lineTo(size, i * step); g.stroke();
      for (let j = 0; j < n; j++) {
        const off = (i % 2) * step / 2;
        g.beginPath(); g.moveTo(j * step + off, i * step); g.lineTo(j * step + off, (i + 1) * step); g.stroke();
      }
    }
    g.globalAlpha = 1;
  }
  if (z.cracks) {
    g.strokeStyle = shade(z.base, -0.25);
    g.lineWidth = 1;
    g.globalAlpha = 0.6;
    for (let i = 0; i < 14; i++) {
      let x = r() * size, y = r() * size;
      const pts = [[x, y]];
      for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; pts.push([x, y]); }
      wrapped(size, 0, 0, (ox, oy) => {
        g.beginPath();
        g.moveTo(pts[0][0] + ox, pts[0][1] + oy);
        for (const p of pts) g.lineTo(p[0] + ox, p[1] + oy);
        g.stroke();
      });
    }
    g.globalAlpha = 1;
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function woodTexture(size = 128) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const r = rng(77);
  g.fillStyle = '#9a6a3a';
  g.fillRect(0, 0, size, size);
  const planks = 4, h = size / planks;
  for (let i = 0; i < planks; i++) {
    g.fillStyle = shade('#9a6a3a', (r() - 0.5) * 0.12);
    g.fillRect(0, i * h + 1, size, h - 2);
    g.strokeStyle = '#7a4e26';
    g.globalAlpha = 0.5;
    for (let k = 0; k < 6; k++) {
      const y = i * h + r() * h;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(size * 0.3, y + 3, size * 0.6, y - 3, size, y); g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = '#4a2e14';
    g.fillRect(0, i * h, size, 2);
  }
  g.strokeStyle = '#5a3a1c';
  g.lineWidth = 6;
  g.strokeRect(3, 3, size - 6, size - 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function waterTexture(size = 256) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const r = rng(5);
  g.fillStyle = '#2f7fae';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    const x = r() * size, y = r() * size, w = 8 + r() * 26;
    g.strokeStyle = r() < 0.5 ? '#6fc0e6' : '#245f8a';
    g.globalAlpha = 0.35 + r() * 0.3;
    g.lineWidth = 1.5;
    wrapped(size, x, y, (px, py) => {
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + w / 2, py - 3, px + w, py); g.stroke();
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Disco suave para partículas. */
export function dotTexture() {
  const c = canvas(64);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Textura de humo/niebla (manchas suaves). */
export function puffTexture() {
  const c = canvas(128);
  const g = c.getContext('2d');
  const r = rng(9);
  for (let i = 0; i < 14; i++) {
    const x = 34 + r() * 60, y = 34 + r() * 60, rad = 18 + r() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  }
  return new THREE.CanvasTexture(c);
}

function roundRect(g, x, y, w, h, rad) {
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

/** Etiqueta de nombre con iconos opcionales (canvas de iconos de 128px). Devuelve { texture, aspect }. */
export function labelTexture(text, color = '#ffffff', icons = []) {
  const font = '600 44px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const m = canvas(8).getContext('2d');
  m.font = font;
  const tw = Math.ceil(m.measureText(text).width);
  const h = 72, pad = 20, dot = 24, isz = 60;
  const iconsW = icons.length ? icons.length * (isz + 4) + 6 : 0;
  const w = Math.max(h, tw + pad * 2 + dot + 10 + iconsW);
  const c = canvas(w, h);
  const g = c.getContext('2d');
  roundRect(g, 3, 3, w - 6, h - 6, 30);
  g.fillStyle = 'rgba(14,16,24,0.8)';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = color;
  g.stroke();
  g.fillStyle = color;
  g.beginPath(); g.arc(pad + dot / 2, h / 2, dot / 2, 0, 7); g.fill();
  g.font = font;
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, pad + dot + 10, h / 2 + 2);
  let x = pad + dot + 10 + tw + 10;
  for (const img of icons) { g.drawImage(img, x, (h - isz) / 2, isz, isz); x += isz + 4; }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  return { texture: t, aspect: w / h };
}

/** Texto flotante (números de combate, avisos). */
export function textTexture(text, color = '#ffffff', size = 64) {
  const font = `800 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const m = canvas(8).getContext('2d');
  m.font = font;
  const tw = Math.ceil(m.measureText(text).width);
  const w = tw + 24, h = Math.ceil(size * 1.35);
  const c = canvas(w, h);
  const g = c.getContext('2d');
  g.font = font;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.lineWidth = size / 7;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.strokeText(text, w / 2, h / 2);
  g.fillStyle = color;
  g.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  return { texture: t, aspect: w / h };
}

/** Icono redondo: knife | axe | spear | bow | medkit | sword | cave */
export function iconTexture(kind) {
  const S = 128;
  const c = canvas(S);
  const g = c.getContext('2d');
  g.beginPath(); g.arc(64, 64, 58, 0, 7);
  g.fillStyle = kind === 'medkit' ? '#f4f4f4' : kind === 'cave' ? '#4a4038' : 'rgba(20,22,30,0.88)';
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = kind === 'medkit' ? '#d32f2f' : '#f2c14e';
  g.stroke();
  g.save();
  g.translate(64, 64);
  const steel = '#dfe6ee', wood = '#a8723f';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  switch (kind) {
    case 'knife':
      g.rotate(-Math.PI / 4);
      g.fillStyle = steel;
      g.beginPath(); g.moveTo(-6, -6); g.lineTo(34, -6); g.lineTo(42, 0); g.lineTo(-6, 6); g.closePath(); g.fill();
      g.fillStyle = wood; g.fillRect(-36, -7, 30, 14);
      break;
    case 'sword':
      g.rotate(-Math.PI / 4);
      g.fillStyle = steel;
      g.beginPath(); g.moveTo(-10, -6); g.lineTo(38, -6); g.lineTo(46, 0); g.lineTo(38, 6); g.lineTo(-10, 6); g.closePath(); g.fill();
      g.fillStyle = '#f2c14e'; g.fillRect(-14, -18, 7, 36);
      g.fillStyle = wood; g.fillRect(-36, -5, 22, 10);
      g.beginPath(); g.arc(-38, 0, 7, 0, 7); g.fillStyle = '#f2c14e'; g.fill();
      break;
    case 'axe':
      g.rotate(-Math.PI / 4);
      g.strokeStyle = wood; g.lineWidth = 9;
      g.beginPath(); g.moveTo(-40, 0); g.lineTo(38, 0); g.stroke();
      g.fillStyle = steel;
      g.beginPath(); g.moveTo(16, -4); g.quadraticCurveTo(22, -30, 40, -34); g.lineTo(40, 6); g.quadraticCurveTo(28, 4, 16, 6); g.closePath(); g.fill();
      break;
    case 'spear':
      g.rotate(-Math.PI / 4);
      g.strokeStyle = wood; g.lineWidth = 7;
      g.beginPath(); g.moveTo(-46, 0); g.lineTo(22, 0); g.stroke();
      g.fillStyle = steel;
      g.beginPath(); g.moveTo(18, -10); g.lineTo(48, 0); g.lineTo(18, 10); g.closePath(); g.fill();
      break;
    case 'bow':
      g.rotate(-Math.PI / 4);
      g.strokeStyle = wood; g.lineWidth = 8;
      g.beginPath(); g.arc(-10, 0, 40, -Math.PI / 2.4, Math.PI / 2.4); g.stroke();
      g.strokeStyle = '#eee'; g.lineWidth = 2.5;
      const a = Math.PI / 2.4;
      g.beginPath(); g.moveTo(-10 + Math.cos(-a) * 40, Math.sin(-a) * 40); g.lineTo(-10 + Math.cos(a) * 40, Math.sin(a) * 40); g.stroke();
      g.strokeStyle = steel; g.lineWidth = 4;
      g.beginPath(); g.moveTo(-26, 0); g.lineTo(40, 0); g.stroke();
      break;
    case 'medkit':
      g.fillStyle = '#d32f2f';
      g.fillRect(-12, -36, 24, 72);
      g.fillRect(-36, -12, 72, 24);
      break;
    case 'cave':
      g.fillStyle = '#9b8f80';
      g.beginPath(); g.moveTo(-46, 30); g.lineTo(-30, -18); g.lineTo(-6, -36); g.lineTo(22, -30); g.lineTo(44, 0); g.lineTo(46, 30); g.closePath(); g.fill();
      g.fillStyle = '#16120f';
      g.beginPath(); g.moveTo(-20, 30); g.quadraticCurveTo(-18, -12, 4, -14); g.quadraticCurveTo(24, -12, 22, 30); g.closePath(); g.fill();
      break;
    default:
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(0, 0, 14, 0, 7); g.fill();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
