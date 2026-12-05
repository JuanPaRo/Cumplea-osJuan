// Tablero: celdas, claves, movimientos legales. Lógica pura (sin DOM).
import { RINGS, SECTORS, START_RING, ZONE_RADIUS, ZONE_CORNUCOPIA_RINGS } from './config.js';

export const DIRS = ['cw', 'ccw', 'in', 'out'];

export const DIR_LABELS = {
  cw: 'horario',
  ccw: 'antihorario',
  in: 'hacia adentro',
  out: 'hacia afuera',
};

export const CORNUCOPIA = Object.freeze({ ring: 0, sector: null });

export function cellKey(cell) {
  if (!cell || cell.ring === 0) return '0';
  return `${cell.ring}:${cell.sector}`;
}

export function parseKey(key) {
  if (key === '0') return { ring: 0, sector: null };
  const [r, s] = key.split(':').map(Number);
  return { ring: r, sector: s };
}

export function makeCell(ring, sector) {
  return ring === 0 ? { ring: 0, sector: null } : { ring, sector: ((sector % SECTORS) + SECTORS) % SECTORS };
}

export function sameCell(a, b) {
  return cellKey(a) === cellKey(b);
}

export function isAngular(dir) {
  return dir === 'cw' || dir === 'ccw';
}

/**
 * Avanza `steps` casillas en una dirección.
 * Devuelve { end, path } (path sin la celda de origen) o null si es ilegal
 * (angular sobre el anillo de inicio o en la cornucopia).
 * `exitSector` es obligatorio para 'out' desde la cornucopia.
 * Pasos sobrantes contra la cornucopia o el anillo 15 se pierden.
 */
export function walk(from, dir, steps, exitSector = null) {
  let ring = from.ring;
  let sector = from.sector;
  const path = [];
  if (steps <= 0) return { end: makeCell(ring, sector), path };
  if (isAngular(dir)) {
    if (ring === 0 || ring === START_RING) return null;
    const d = dir === 'cw' ? 1 : -1;
    for (let i = 0; i < steps; i++) {
      sector = (sector + d + SECTORS) % SECTORS;
      path.push(makeCell(ring, sector));
    }
    return { end: makeCell(ring, sector), path };
  }
  if (dir === 'in') {
    for (let i = 0; i < steps && ring > 0; i++) {
      ring -= 1;
      path.push(makeCell(ring, sector));
    }
    return { end: makeCell(ring, ring === 0 ? null : sector), path };
  }
  if (dir === 'out') {
    if (ring === 0) {
      if (exitSector == null) return null;
      sector = exitSector;
    }
    for (let i = 0; i < steps && ring < RINGS; i++) {
      ring += 1;
      path.push(makeCell(ring, sector));
    }
    return { end: makeCell(ring, sector), path };
  }
  return null;
}

/** Todas las variantes de un tramo (desde la cornucopia, 'out' se ramifica por cada sector). */
function walkVariants(from, dir, steps) {
  if (dir === 'out' && from.ring === 0) {
    const res = [];
    for (let s = 0; s < SECTORS; s++) {
      const w = walk(from, dir, steps, s);
      if (w) res.push({ ...w, exitSector: s });
    }
    return res;
  }
  const w = walk(from, dir, steps);
  return w ? [{ ...w, exitSector: null }] : [];
}

function segLabel(steps, dir, exitSector) {
  const base = `${steps} ${DIR_LABELS[dir]}`;
  return exitSector == null ? base : `${base} (por el sector ${exitSector + 1})`;
}

/**
 * Enumera los destinos legales únicos para una tirada [a, b].
 * Opciones: suma en una dirección, o dado A en dir1 + dado B en dir2 (en ambos órdenes, dir1 ≠ dir2).
 * Devuelve [{ dest, path, label }]. Se excluye quedarse en la casilla de origen salvo que no haya otra opción.
 */
export function enumerateMoves(from, dice) {
  const [a, b] = dice;
  const found = new Map();
  const add = (dest, path, label) => {
    const k = cellKey(dest);
    if (!found.has(k)) found.set(k, { dest, path, label });
  };

  // Suma en una dirección.
  for (const dir of DIRS) {
    for (const w of walkVariants(from, dir, a + b)) {
      add(w.end, w.path, `${segLabel(a + b, dir, w.exitSector)} (suma)`);
    }
  }
  // Combinaciones dado/dirección en ambos órdenes.
  const orders = a === b ? [[a, b]] : [[a, b], [b, a]];
  for (const [x, y] of orders) {
    for (const d1 of DIRS) {
      for (const w1 of walkVariants(from, d1, x)) {
        for (const d2 of DIRS) {
          if (d2 === d1) continue;
          for (const w2 of walkVariants(w1.end, d2, y)) {
            add(
              w2.end,
              [...w1.path, ...w2.path],
              `${segLabel(x, d1, w1.exitSector)} + ${segLabel(y, d2, w2.exitSector)}`,
            );
          }
        }
      }
    }
  }
  const originKey = cellKey(from);
  const all = [...found.values()];
  const moving = all.filter((m) => cellKey(m.dest) !== originKey);
  return moving.length ? moving : all;
}

/** Distancia en pasos de movimiento (radial + angular, pudiendo cruzar por la cornucopia). */
export function cellDistance(a, b) {
  if (a.ring === 0 || b.ring === 0) return Math.abs(a.ring - b.ring);
  const diff = Math.abs(a.sector - b.sector);
  const ang = Math.min(diff, SECTORS - diff);
  return Math.min(Math.abs(a.ring - b.ring) + ang, a.ring + b.ring);
}

/** Camino directo hacia la cornucopia por el mismo sector. */
export function pathToCornucopia(from) {
  const w = walk(from, 'in', from.ring);
  return w ? w.path : [];
}

/**
 * Zona de las cartas "Zona": sectores a ±ZONE_RADIUS del jugador en todos los anillos 1..15
 * (la cornucopia queda fuera). Desde la cornucopia: la cornucopia + anillos 1..3 completos.
 */
export function zoneAround(cell) {
  if (cell.ring === 0) {
    const rings = [];
    for (let r = 0; r <= ZONE_CORNUCOPIA_RINGS; r++) rings.push(r);
    return { sectors: Array.from({ length: SECTORS }, (_, i) => i), rings };
  }
  const sectors = [];
  for (let d = -ZONE_RADIUS; d <= ZONE_RADIUS; d++) sectors.push((cell.sector + d + SECTORS) % SECTORS);
  const rings = [];
  for (let r = 1; r <= RINGS; r++) rings.push(r);
  return { sectors, rings };
}

export function inZone(zone, cell) {
  if (!zone.rings.includes(cell.ring)) return false;
  return cell.ring === 0 || zone.sectors.includes(cell.sector);
}
