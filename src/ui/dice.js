// Dados en CSS 3D: giran, caen, rebotan y muestran el resultado.
import { h, sleep, waitClickOrTimeout } from './dom.js';

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
// Rotación del cubo para dejar cada valor mirando a la cámara.
const FINAL = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
const FACE_ORDER = [1, 6, 2, 5, 3, 4];

function face(n) {
  return h('div', { class: `die-face f${n}` }, Array.from({ length: 9 }, (_, i) =>
    h('span', { class: PIPS[n].includes(i + 1) ? 'pip' : '' })));
}

function makeDie() {
  const cube = h('div', { class: 'die' }, FACE_ORDER.map(face));
  const wrap = h('div', { class: 'die-wrap' }, h('div', { class: 'die-shadow' }), cube);
  return { wrap, cube };
}

/**
 * Anima una tirada. values: [a] o [a,b]. opts: { label, color, fast }
 * Devuelve una promesa que se resuelve al terminar (el usuario puede tocar para acelerar).
 */
export async function rollDice(values, opts = {}) {
  const layer = document.getElementById('dice-layer');
  layer.innerHTML = '';
  const dice = values.map(() => makeDie());
  const isDouble = values.length === 2 && values[0] === values[1];
  const total = values.reduce((a, b) => a + b, 0);
  const caption = h('div', { class: 'dice-caption' },
    opts.label ? h('div', { class: 'dice-who', style: { color: opts.color || '' } }, opts.label) : null,
    h('div', { class: 'dice-total' }, opts.caption || (values.length > 1 ? `${values.join(' + ')} = ${total}` : String(total))),
    isDouble && !opts.noDoubleText ? h('div', { class: 'dice-double' }, '¡Dobles! Carta de patrocinio') : null);
  const tray = h('div', { class: 'dice-tray' }, dice.map((d) => d.wrap));
  const box = h('div', { class: 'dice-box' + (isDouble ? ' is-double' : '') }, tray, caption);
  layer.append(box);
  layer.classList.add('show');

  // Estado inicial: arriba y girando.
  dice.forEach((d, i) => {
    const rx = 360 * (2 + Math.floor(Math.random() * 2)), ry = 360 * (2 + Math.floor(Math.random() * 2));
    const [fx, fy] = FINAL[values[i]];
    d.cube.style.transform = `rotateX(${Math.random() * 360}deg) rotateY(${Math.random() * 360}deg) rotateZ(${Math.random() * 90}deg)`;
    d.wrap.style.setProperty('--delay', `${i * 90}ms`);
    d.target = `rotateX(${fx + rx}deg) rotateY(${fy + ry}deg) rotateZ(0deg)`;
  });
  await sleep(30);
  box.classList.add('rolling');
  dice.forEach((d) => { d.cube.style.transform = d.target; });
  await sleep(opts.fast ? 900 : 1150);
  box.classList.add('landed');
  await waitClickOrTimeout(layer, opts.fast ? 700 : (isDouble ? 1700 : 1100));
  layer.classList.remove('show');
  await sleep(220);
  layer.innerHTML = '';
}
