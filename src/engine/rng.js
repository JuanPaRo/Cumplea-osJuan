// Generadores aleatorios sembrables (útiles para pruebas y repeticiones).

/** mulberry32: rng determinista en [0,1). */
export function createRng(seed = 1) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * rng que produce una secuencia fija de dados (1..6). Cuando se agota,
 * usa `fallback` (por defecto, siempre 0 → dado 1).
 */
export function diceRng(values, fallback = () => 0) {
  const queue = [...values];
  return function rng() {
    if (queue.length) return (queue.shift() - 0.5) / 6;
    return fallback();
  };
}

export function rollDie(rng) {
  return Math.min(6, Math.floor(rng() * 6) + 1);
}

export function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
