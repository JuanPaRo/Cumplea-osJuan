import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, applyAction, getAvailableActions, botChooseAction, getCurrentPlayer,
  cellKey, RINGS, SECTORS, START_RING, createRng, diceRng, isNightRound, combatTargets,
} from '../src/engine/index.js';
import { enumerateMoves, walk, zoneAround } from '../src/engine/board.js';
import { CARDS, deckIds } from '../src/data/cards.js';

// ------------------------------------------------------------------ utilidades

function players(n) {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Jugador ${i}`, color: '#ccc' }));
}

function newGame(n = 2) {
  return createGame(players(n), createRng(42));
}

/** Coloca a un jugador en una celda y lo deja activo. */
function place(s, i, ring, sector, extra = {}) {
  Object.assign(s.players[i], { ring, sector: ring === 0 ? null : sector, status: 'active' }, extra);
}

function cardOf(type) {
  const c = CARDS.find((x) => x.effect.type === type);
  assert.ok(c, `no hay carta ${type}`);
  return c.id;
}
const NOTHING = cardOf('nothing');

/** Fija los mazos: challenge, reward, sponsor (listas de ids). */
function setDecks(s, challenge = [NOTHING], reward = [cardOf('gainMedicine')], sponsor = []) {
  s.decks = { challenge: [...challenge], reward: [...reward], sponsor: [...sponsor] };
  s.discard = { challenge: [], reward: [], sponsor: [] };
}

function act(s, action, rng = () => 0) {
  const pid = getCurrentPlayer(s).id;
  const r = applyAction(s, pid, action, rng);
  assert.equal(r.error, undefined, `error inesperado: ${r.error}`);
  return r;
}

function moveIndex(s, pred) {
  const i = s.turn.moves.findIndex(pred);
  assert.ok(i >= 0, 'movimiento no encontrado');
  return i;
}

// ------------------------------------------------------------------ creación

test('createGame: estado inicial', () => {
  const s = newGame(5);
  assert.equal(s.phase, 'playing');
  assert.equal(s.round, 1);
  assert.equal(s.isNight, false);
  assert.equal(s.turn.step, 'roll');
  const sectors = new Set(s.players.map((p) => p.sector));
  assert.equal(sectors.size, 5);
  for (const p of s.players) {
    assert.equal(p.ring, START_RING);
    assert.equal(p.status, 'start');
    assert.deepEqual(p.items, { medicine: 0, coffee: 0 });
    assert.equal(p.hidden, false);
  }
  assert.equal(s.decks.challenge.length, 15);
  assert.equal(s.decks.reward.length, 20);
  assert.equal(s.decks.sponsor.length, 7);
  assert.throws(() => createGame(players(1)));
  assert.throws(() => createGame(players(13)));
});

test('applyAction es inmutable y valida turno y paso', () => {
  const s = newGame(2);
  const before = JSON.stringify(s);
  const r = applyAction(s, 'p1', { type: 'ROLL' });
  assert.ok(r.error);
  const r2 = applyAction(s, 'p0', { type: 'END_TURN' });
  assert.ok(r2.error);
  const r3 = act(s, { type: 'ROLL' }, diceRng([1, 1]));
  assert.notEqual(r3.state, s);
  assert.equal(JSON.stringify(s), before);
});

// ------------------------------------------------------------------ salida

test('salida con un 5: cornucopia y suministro = otro dado', () => {
  let s = newGame(2);
  let r = act(s, { type: 'ROLL' }, diceRng([5, 3]));
  s = r.state;
  assert.equal(s.turn.step, 'startChoice');
  assert.deepEqual(r.events[0], { type: 'dice', playerId: 'p0', values: [5, 3] });
  const acts = getAvailableActions(s);
  assert.equal(acts[0].type, 'GO_CORNUCOPIA');
  assert.ok(acts.some((a) => a.type === 'CHOOSE_MOVE'));
  r = act(s, { type: 'GO_CORNUCOPIA' });
  s = r.state;
  const p = s.players[0];
  assert.equal(p.ring, 0);
  assert.equal(p.sector, null);
  assert.equal(p.status, 'active');
  assert.equal(p.weapon, 3);
  assert.equal(s.supplies[3], 'p0');
  assert.equal(s.turn.step, 'cards');
  const sup = r.events.find((e) => e.type === 'supply');
  assert.deepEqual(sup, { type: 'supply', playerId: 'p0', supplyId: 3, rolls: [] });
  const mv = r.events.find((e) => e.type === 'move');
  assert.equal(mv.path.length, START_RING);
  assert.equal(cellKey(mv.path.at(-1)), '0');
});

test('salida con doble 5: suministro 5 (botiquín) y dobles', () => {
  let s = newGame(2);
  s = act(s, { type: 'ROLL' }, diceRng([5, 5])).state;
  assert.equal(s.turn.isDouble, true);
  s = act(s, { type: 'GO_CORNUCOPIA' }).state;
  assert.equal(s.players[0].items.medicine, 1);
  assert.equal(s.supplies[5], 'p0');
});

test('salida moviéndose con los dados en vez de ir a la cornucopia', () => {
  let s = newGame(2);
  s = act(s, { type: 'ROLL' }, diceRng([5, 2])).state;
  const i = moveIndex(s, (m) => m.dest.ring === 12);
  s = act(s, { type: 'CHOOSE_MOVE', index: i }).state;
  assert.equal(s.players[0].ring, 12);
  assert.equal(s.players[0].status, 'active');
  assert.equal(s.turn.step, 'cards');
});

test('suma 5 al salir: pierde el siguiente turno', () => {
  let s = newGame(2);
  s = act(s, { type: 'ROLL' }, diceRng([1, 4])).state;
  assert.equal(s.turn.step, 'end');
  assert.equal(s.players[0].skipTurns, 1);
  assert.equal(s.players[0].status, 'start');
  s = act(s, { type: 'END_TURN' }).state; // turno de p1
  assert.equal(getCurrentPlayer(s).id, 'p1');
  s = act(s, { type: 'ROLL' }, diceRng([1, 1])).state; // sin 5: se queda
  assert.equal(s.turn.step, 'end');
  const r = act(s, { type: 'END_TURN' });
  // p0 pierde su turno, vuelve a p1
  assert.ok(r.events.some((e) => e.type === 'skip' && e.playerId === 'p0'));
  assert.equal(getCurrentPlayer(r.state).id, 'p1');
  assert.equal(r.state.players[0].skipTurns, 0);
});

test('sin 5 en la salida: se queda y no saca cartas', () => {
  let s = newGame(2);
  s = act(s, { type: 'ROLL' }, diceRng([2, 2])).state;
  assert.equal(s.turn.step, 'end');
  assert.equal(s.turn.drawn.length, 0);
  assert.equal(s.players[0].ring, START_RING);
});

test('suministro ocupado: se re-tira 1 dado hasta uno libre', () => {
  let s = newGame(2);
  s.supplies[3] = 'otro';
  s.supplies[4] = 'otro';
  s = act(s, { type: 'ROLL' }, diceRng([5, 3])).state;
  const r = act(s, { type: 'GO_CORNUCOPIA' }, diceRng([3, 4, 3, 2]));
  const sup = r.events.find((e) => e.type === 'supply');
  assert.equal(sup.supplyId, 2);
  assert.deepEqual(sup.rolls, [3, 4, 3, 2]);
  assert.equal(r.state.players[0].weapon, 2);
});

test('sin suministros libres no toma nada', () => {
  let s = newGame(2);
  for (const k of Object.keys(s.supplies)) s.supplies[k] = 'otro';
  s = act(s, { type: 'ROLL' }, diceRng([5, 3])).state;
  const r = act(s, { type: 'GO_CORNUCOPIA' });
  assert.equal(r.events.find((e) => e.type === 'supply').supplyId, null);
  assert.equal(r.state.players[0].weapon, null);
});

test('suministro tardío al llegar a la cornucopia (SUPPLY_ROLL)', () => {
  let s = newGame(2);
  place(s, 0, 3, 0);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  const i = moveIndex(s, (m) => m.dest.ring === 0);
  s = act(s, { type: 'CHOOSE_MOVE', index: i }).state;
  assert.equal(s.turn.step, 'supply');
  const r = act(s, { type: 'SUPPLY_ROLL' }, diceRng([6]));
  assert.equal(r.state.players[0].weapon, 6);
  assert.equal(r.state.players[0].tookSupply, true);
  assert.equal(r.state.turn.step, 'cards');
});

// ------------------------------------------------------------------ movimiento

test('prohibido el movimiento angular en el anillo 5', () => {
  assert.equal(walk({ ring: 5, sector: 0 }, 'cw', 3), null);
  assert.equal(walk({ ring: 5, sector: 0 }, 'ccw', 1), null);
  const moves = enumerateMoves({ ring: 5, sector: 0 }, [1, 2]);
  for (const m of moves) {
    const cells = [{ ring: 5, sector: 0 }, ...m.path];
    for (let i = 1; i < cells.length; i++) {
      const a = cells[i - 1];
      const b = cells[i];
      assert.ok(!(a.ring === 5 && b.ring === 5), `movimiento angular en anillo 5: ${m.label}`);
    }
  }
  // Desde el anillo 4: "1 hacia afuera + 3 horario" es ilegal, pero "3 horario + 1 hacia afuera" sí.
  const m4 = enumerateMoves({ ring: 4, sector: 0 }, [1, 3]);
  const to53 = m4.find((m) => cellKey(m.dest) === '5:3');
  assert.ok(to53);
  assert.equal(to53.label, '3 horario + 1 hacia afuera');
});

test('clamp: "in" se detiene en la cornucopia y "out" en el anillo 15', () => {
  const m = enumerateMoves({ ring: 2, sector: 7 }, [3, 4]);
  const toC = m.find((x) => x.label === '7 hacia adentro (suma)');
  assert.equal(cellKey(toC.dest), '0');
  assert.equal(toC.path.length, 2);
  const m2 = enumerateMoves({ ring: 13, sector: 1 }, [3, 4]);
  const out = m2.find((x) => x.label === '7 hacia afuera (suma)');
  assert.equal(out.dest.ring, RINGS);
  assert.equal(out.path.length, 2);
});

test('salida desde la cornucopia por cualquier sector, sin angular', () => {
  const m = enumerateMoves({ ring: 0, sector: null }, [1, 2]);
  const ring3 = m.filter((x) => x.dest.ring === 3);
  assert.equal(ring3.length, SECTORS);
  for (const x of m) assert.notEqual(cellKey(x.dest), '0');
  assert.equal(walk({ ring: 0, sector: null }, 'cw', 2), null);
});

test('destinos únicos, etiquetas en español y ambos órdenes', () => {
  const m = enumerateMoves({ ring: 8, sector: 0 }, [3, 2]);
  const keys = m.map((x) => cellKey(x.dest));
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(m.some((x) => x.label === '3 horario + 2 hacia afuera'));
  // Ambos órdenes: dado 2 horario + dado 3 hacia afuera → 11:2; dado 3 horario + dado 2 hacia afuera → 10:3
  assert.ok(m.some((x) => cellKey(x.dest) === '11:2'));
  assert.ok(m.some((x) => cellKey(x.dest) === '10:3'));
  assert.ok(m.some((x) => x.label === '5 antihorario (suma)'));
  // No se incluye volver a la casilla de origen.
  assert.ok(!keys.includes('8:0'));
  for (const x of m) assert.equal(cellKey(x.path.at(-1)), cellKey(x.dest));
});

// ------------------------------------------------------------------ combate

function combatSetup({ atkWeapon = null, defWeapon = null, defWounded = null, n = 3 } = {}) {
  let s = newGame(n);
  place(s, 0, 7, 0, { weapon: atkWeapon });
  place(s, 1, 7, 3, { weapon: defWeapon, wounded: defWounded });
  for (let i = 2; i < n; i++) place(s, i, 12, 12);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  const i = moveIndex(s, (m) => cellKey(m.dest) === '7:3');
  s = act(s, { type: 'CHOOSE_MOVE', index: i }).state;
  assert.equal(s.turn.step, 'combat');
  assert.deepEqual(s.turn.targets, ['p1']);
  return s;
}

test('combate: muerte si ataque > defensa + 3', () => {
  const s = combatSetup({ atkWeapon: 6 });
  const r = act(s, { type: 'ATTACK', targetId: 'p1' }, diceRng([6, 1]));
  const c = r.events.find((e) => e.type === 'combat');
  assert.deepEqual(c, { type: 'combat', attackerId: 'p0', defenderId: 'p1', atk: 11, def: 1, atkRoll: 6, defRoll: 1, result: 'kill', ranged: false, distance: 0, weapon: 6 });
  assert.equal(r.state.players[1].status, 'dead');
  assert.ok(r.events.some((e) => e.type === 'death' && e.playerId === 'p1'));
  assert.equal(r.state.turn.step, 'cards');
});

test('combate: herida si ataque > defensa', () => {
  const s = combatSetup();
  const r = act(s, { type: 'ATTACK', targetId: 'p1' }, diceRng([4, 2]));
  assert.equal(r.events.find((e) => e.type === 'combat').result, 'wound');
  assert.deepEqual(r.state.players[1].wounded, { turnsLeft: 2 });
});

test('combate: fallo si ataque <= defensa', () => {
  const s = combatSetup({ defWeapon: 1 });
  const r = act(s, { type: 'ATTACK', targetId: 'p1' }, diceRng([4, 2]));
  assert.equal(r.events.find((e) => e.type === 'combat').result, 'miss');
  assert.equal(r.state.players[1].wounded, null);
  assert.equal(r.state.players[1].status, 'active');
});

test('combate: herido que vuelve a ser herido muere', () => {
  const s = combatSetup({ defWounded: { turnsLeft: 2 } });
  const r = act(s, { type: 'ATTACK', targetId: 'p1' }, diceRng([4, 3]));
  assert.equal(r.events.find((e) => e.type === 'combat').result, 'kill');
  assert.equal(r.state.players[1].status, 'dead');
});

test('combate: SKIP_ATTACK pasa a cartas', () => {
  const s = combatSetup();
  const r = act(s, { type: 'SKIP_ATTACK' });
  assert.equal(r.state.turn.step, 'cards');
});

test('combate: un jugador escondido no es objetivo', () => {
  let s = newGame(2);
  place(s, 0, 7, 0);
  place(s, 1, 7, 3, { hidden: true });
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '7:3') }).state;
  assert.equal(s.turn.step, 'cards');
});

// ------------------------------------------------------------------ ataques a distancia

/**
 * p0 (arma `weapon`) va de 7:0 a 7:3 con [1,2]; p1 se coloca en `def` (celda), p2 lejos.
 * Devuelve el estado tras moverse.
 */
function rangedSetup(weapon, def, defExtra = {}, atkExtra = {}) {
  let s = newGame(3);
  place(s, 0, 7, 0, { weapon, ...atkExtra });
  place(s, 1, def[0], def[1], defExtra);
  place(s, 2, 12, 12);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '7:3') }).state;
  return s;
}

test('alcance: el Hacha (2) ataca a 1 y 2 casillas, no a 3', () => {
  for (const [sector, dist] of [[4, 1], [5, 2]]) {
    const s = rangedSetup(2, [7, sector]);
    assert.equal(s.turn.step, 'combat', `hacha a ${dist}`);
    assert.deepEqual(s.turn.targets, ['p1']);
    const a = getAvailableActions(s).find((x) => x.type === 'ATTACK');
    assert.deepEqual(a, { type: 'ATTACK', targetId: 'p1', ranged: true, distance: dist });
  }
  assert.equal(rangedSetup(2, [7, 6]).turn.step, 'cards');
});

test('alcance: el Arco (4) ataca hasta 4 casillas, no a 5 (radial también cuenta)', () => {
  const s = rangedSetup(4, [7, 7]);
  assert.equal(s.turn.step, 'combat');
  assert.equal(getAvailableActions(s).find((x) => x.type === 'ATTACK').distance, 4);
  assert.equal(rangedSetup(4, [7, 8]).turn.step, 'cards');
  // Distancia mixta radial + angular: 9:5 está a 2 + 2 = 4 de 7:3.
  assert.equal(rangedSetup(4, [9, 5]).turn.step, 'combat');
  assert.equal(rangedSetup(4, [10, 5]).turn.step, 'cards');
  // Con Hacha, 9:5 (distancia 4) queda fuera de alcance.
  assert.equal(rangedSetup(2, [9, 5]).turn.step, 'cards');
});

test('alcance: un rival escondido no es objetivo a distancia', () => {
  const s = rangedSetup(4, [7, 5], { hidden: true });
  assert.equal(s.turn.step, 'cards');
});

test('alcance: Cuchillo, Lanza, Espada y sin arma solo atacan en la misma casilla', () => {
  for (const w of [null, 1, 3, 6]) {
    assert.equal(rangedSetup(w, [7, 4]).turn.step, 'cards', `arma ${w} a 1 casilla`);
    const s = rangedSetup(w, [7, 3]);
    assert.equal(s.turn.step, 'combat', `arma ${w} misma casilla`);
    assert.deepEqual(getAvailableActions(s).find((x) => x.type === 'ATTACK'), { type: 'ATTACK', targetId: 'p1', ranged: false, distance: 0 });
  }
});

test('alcance: el Cuchillo de patrocinio no tiene alcance', () => {
  let s = newGame(3);
  place(s, 0, 7, 0);
  place(s, 1, 7, 4);
  place(s, 2, 12, 12);
  setDecks(s, [NOTHING], [cardOf('drawSponsor')], [cardOf('gainKnife')]);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '7:3') }).state;
  assert.equal(s.turn.step, 'cards');
  s = act(s, { type: 'DRAW_CARDS' }).state;
  assert.equal(s.players[0].weapon, 1);
  // Con el cuchillo recibido, el rival a 1 casilla sigue fuera de alcance.
  assert.deepEqual(combatTargets(s, s.players[0]), []);
});

test('ataque a distancia: misma fórmula, evento con ranged y distance', () => {
  const s = rangedSetup(4, [7, 6]);
  const r = act(s, { type: 'ATTACK', targetId: 'p1' }, diceRng([6, 1]));
  const c = r.events.find((e) => e.type === 'combat');
  assert.deepEqual(c, { type: 'combat', attackerId: 'p0', defenderId: 'p1', atk: 10, def: 1, atkRoll: 6, defRoll: 1, result: 'kill', ranged: true, distance: 3, weapon: 4 });
  assert.equal(r.state.players[1].status, 'dead');
  // Herida: 2+4=6 contra 4+0=4
  const s2 = rangedSetup(2, [7, 5], { weapon: null });
  const r2 = act(s2, { type: 'ATTACK', targetId: 'p1' }, diceRng([3, 4]));
  const c2 = r2.events.find((e) => e.type === 'combat');
  assert.equal(c2.result, 'wound');
  assert.equal(c2.ranged, true);
  assert.equal(c2.distance, 2);
  // Fallo: el defensor con Espada se defiende igual que en cuerpo a cuerpo.
  const s3 = rangedSetup(4, [7, 5], { weapon: 6 });
  assert.equal(act(s3, { type: 'ATTACK', targetId: 'p1' }, diceRng([3, 3])).events.find((e) => e.type === 'combat').result, 'miss');
});

test('ataque a distancia: objetivos en la casilla y a distancia a la vez', () => {
  let s = newGame(3);
  place(s, 0, 7, 0, { weapon: 4 });
  place(s, 1, 7, 3);
  place(s, 2, 7, 6);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '7:3') }).state;
  assert.equal(s.turn.step, 'combat');
  const atk = getAvailableActions(s).filter((x) => x.type === 'ATTACK');
  assert.deepEqual(atk, [
    { type: 'ATTACK', targetId: 'p1', ranged: false, distance: 0 },
    { type: 'ATTACK', targetId: 'p2', ranged: true, distance: 3 },
  ]);
  assert.ok(applyAction(s, 'p0', { type: 'ATTACK', targetId: 'p9' }).error);
  const r = act(s, { type: 'ATTACK', targetId: 'p2' }, diceRng([1, 6]));
  const c = r.events.find((e) => e.type === 'combat');
  assert.equal(c.ranged, true);
  assert.equal(c.distance, 3);
  assert.equal(c.result, 'miss');
});

test('ataque a distancia desde la cornucopia (cuenta los anillos)', () => {
  let s = newGame(3);
  place(s, 0, 1, 0, { weapon: 4, tookSupply: true });
  place(s, 1, 4, 10);
  place(s, 2, 12, 12);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '0') }).state;
  assert.equal(s.turn.step, 'combat');
  assert.equal(getAvailableActions(s).find((x) => x.type === 'ATTACK').distance, 4);
});

test('bot: dispara a distancia con ventaja y no sin ella', () => {
  const s = rangedSetup(4, [7, 6], { weapon: 1 });
  assert.deepEqual(botChooseAction(s, () => 0.5), { type: 'ATTACK', targetId: 'p1' });
  const s2 = rangedSetup(2, [7, 5], { weapon: 6 });
  assert.deepEqual(botChooseAction(s2, () => 0.5), { type: 'SKIP_ATTACK' });
});

test('bot: con arco busca casillas con un rival débil a tiro', () => {
  let s = newGame(2);
  place(s, 0, 9, 0, { weapon: 4, tookSupply: true });
  place(s, 1, 9, 12, { weapon: null });
  s.supplies = { 1: 'x', 2: 'x', 3: 'x', 4: 'p0', 5: 'x', 6: 'x' };
  s = act(s, { type: 'ROLL' }, diceRng([4, 5])).state;
  const a = botChooseAction(s, () => 0.5);
  const m = s.turn.moves[a.index];
  const d = Math.abs(m.dest.ring - 9) + Math.min(Math.abs(m.dest.sector - 12), 24 - Math.abs(m.dest.sector - 12));
  assert.ok(d >= 1 && d <= 4 || cellKey(m.dest) === '9:12', `destino ${cellKey(m.dest)} a ${d}`);
});

// ------------------------------------------------------------------ heridas

test('herido sin medicina muere tras 2 turnos propios', () => {
  let s = newGame(2);
  s.players[0].wounded = { turnsLeft: 2 };
  // p0 sigue en el anillo de inicio y no saca 5
  s = act(s, { type: 'ROLL' }, diceRng([2, 2])).state;
  s = act(s, { type: 'END_TURN' }).state;
  assert.deepEqual(s.players[0].wounded, { turnsLeft: 1 });
  s = act(s, { type: 'ROLL' }, diceRng([2, 2])).state; // p1
  s = act(s, { type: 'END_TURN' }).state;
  s = act(s, { type: 'ROLL' }, diceRng([2, 2])).state; // p0
  const r = act(s, { type: 'END_TURN' });
  assert.equal(r.state.players[0].status, 'dead');
  assert.ok(r.events.some((e) => e.type === 'death' && e.playerId === 'p0'));
  assert.equal(r.state.phase, 'ended');
  assert.equal(r.state.winner, 'p1');
});

test('herido que obtiene medicina se cura automáticamente', () => {
  let s = newGame(2);
  place(s, 0, 8, 0, { wounded: { turnsLeft: 1 } });
  setDecks(s, [NOTHING], [cardOf('gainMedicine')]);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: 0 }).state;
  const r = act(s, { type: 'DRAW_CARDS' });
  assert.equal(r.state.players[0].wounded, null);
  assert.equal(r.state.players[0].items.medicine, 0);
  assert.ok(r.events.some((e) => e.type === 'heal'));
  const r2 = act(r.state, { type: 'END_TURN' });
  assert.equal(r2.state.players[0].status, 'active');
});

test('quien tiene medicina se cura al ser herido', () => {
  let s = newGame(3);
  place(s, 0, 7, 0);
  place(s, 1, 7, 3, { items: { medicine: 1, coffee: 0 } });
  place(s, 2, 12, 12);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '7:3') }).state;
  const r = act(s, { type: 'ATTACK', targetId: 'p1' }, diceRng([4, 2]));
  assert.equal(r.state.players[1].wounded, null);
  assert.equal(r.state.players[1].items.medicine, 0);
  assert.ok(r.events.some((e) => e.type === 'heal' && e.playerId === 'p1'));
});

// ------------------------------------------------------------------ cartas y dobles

function activeTurnToCards(s, dice = [1, 2]) {
  s = act(s, { type: 'ROLL' }, diceRng(dice)).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: 0 }).state;
  assert.equal(s.turn.step, 'cards');
  return s;
}

test('dobles → carta de Patrocinio además de Castigo y Ayuda', () => {
  let s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 14, 12);
  setDecks(s, [NOTHING], [cardOf('gainMedicine')], [cardOf('coffee')]);
  s = activeTurnToCards(s, [2, 2]);
  const r = act(s, { type: 'DRAW_CARDS' });
  const decks = r.state.turn.drawn.map((c) => c.deck);
  assert.deepEqual(decks, ['challenge', 'reward', 'sponsor']);
  assert.equal(r.events.filter((e) => e.type === 'card').length, 3);
  assert.equal(r.state.turn.step, 'end');
});

test('sin dobles no hay Patrocinio', () => {
  let s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 14, 12);
  setDecks(s, [NOTHING], [cardOf('gainMedicine')], [cardOf('coffee')]);
  s = activeTurnToCards(s, [1, 2]);
  const r = act(s, { type: 'DRAW_CARDS' });
  assert.deepEqual(r.state.turn.drawn.map((c) => c.deck), ['challenge', 'reward']);
});

test('al agotarse un mazo se rebaraja el descarte', () => {
  let s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 14, 12);
  s.decks.challenge = [];
  s.discard.challenge = [NOTHING];
  s.decks.reward = [];
  s.discard.reward = [cardOf('gainMedicine')];
  s = activeTurnToCards(s);
  const r = act(s, { type: 'DRAW_CARDS' });
  assert.equal(r.state.turn.drawn.length, 2);
  assert.deepEqual(r.state.discard.challenge, [NOTHING]);
});

function drawWith(s, challenge, reward = NOTHING, sponsor = [], rng) {
  setDecks(s, [challenge], [reward], sponsor);
  return act(s, { type: 'DRAW_CARDS' }, rng);
}

test('carta volcán (sorteo impar): mueren los de sector impar (1..24); la cornucopia a salvo', () => {
  let s = newGame(4);
  place(s, 0, 8, 1);  // sector 2 → par → vive
  place(s, 1, 9, 0);  // sector 1 → impar → muere
  place(s, 2, 0, null); // cornucopia → a salvo
  place(s, 3, 12, 4); // sector 5 → impar → muere
  s = activeTurnToCards(s, [1, 2]);
  s.players[0].ring = 8; s.players[0].sector = 1; // vuelve a un sector par (2)
  const r = drawWith(s, cardOf('volcano'));
  const v = r.events.find((e) => e.type === 'volcano');
  assert.deepEqual(v.victims.sort(), ['p1', 'p3']);
  assert.equal(r.state.players[1].status, 'dead');
  assert.equal(r.state.players[3].status, 'dead');
  assert.equal(r.state.players[0].status, 'active');
  assert.equal(r.state.players[2].status, 'active');
});

test('carta volcán (sorteo par): mueren los de sector par (1..24)', () => {
  let s = newGame(4);
  place(s, 0, 8, 1);  // sector 2 → par → muere
  place(s, 1, 9, 0);  // sector 1 → impar → vive
  place(s, 2, 0, null); // cornucopia → a salvo
  place(s, 3, 12, 5); // sector 6 → par → muere
  s = activeTurnToCards(s, [1, 2]);
  s.players[0].ring = 8; s.players[0].sector = 1;
  const r = drawWith(s, cardOf('volcano'), NOTHING, [], () => 0.9);
  const v = r.events.find((e) => e.type === 'volcano');
  assert.equal(v.parity, 'even');
  assert.deepEqual(v.victims.sort(), ['p0', 'p3']);
  assert.equal(r.state.players[1].status, 'active');
  assert.equal(r.state.players[2].status, 'active');
});

test('carta volcán puede matar a quien la saca y terminar la partida', () => {
  let s = newGame(2);
  place(s, 0, 8, 1);
  place(s, 1, 14, 3);
  s = activeTurnToCards(s);
  s.players[0].sector = 0; // sector 1 (impar)
  const r = drawWith(s, cardOf('volcano'));
  assert.equal(r.state.players[0].status, 'dead');
  assert.equal(r.state.phase, 'ended');
  assert.equal(r.state.winner, 'p1');
  assert.ok(r.events.some((e) => e.type === 'win' && e.playerId === 'p1'));
});

test('carta bestia: superarla, quedar herido, morir si ya herido, inmune escondido', () => {
  const base = () => {
    const s = newGame(2);
    place(s, 0, 8, 0);
    place(s, 1, 14, 12);
    return activeTurnToCards(s);
  };
  // supera: dado 1 + arco(4) = 5 > 1
  let s = base();
  s.players[0].weapon = 4;
  let r = drawWith(s, cardOf('beastAttack'));
  assert.equal(r.events.find((e) => e.type === 'beast').result, 'miss');
  assert.equal(r.state.players[0].wounded, null);
  // herido: 1 contra 1 → no supera
  s = base();
  r = drawWith(s, cardOf('beastAttack'));
  assert.equal(r.events.find((e) => e.type === 'beast').result, 'wound');
  assert.deepEqual(r.state.players[0].wounded, { turnsLeft: 2 });
  // la herida de este turno no descuenta al terminar el turno
  const r2 = act(r.state, { type: 'END_TURN' });
  assert.deepEqual(r2.state.players[0].wounded, { turnsLeft: 2 });
  // ya herido → muere
  s = base();
  s.players[0].wounded = { turnsLeft: 2 };
  r = drawWith(s, cardOf('beastAttack'));
  assert.equal(r.state.players[0].status, 'dead');
  // escondido → inmune
  s = base();
  s.players[0].hidden = true;
  r = drawWith(s, cardOf('beastAttack'));
  assert.equal(r.events.find((e) => e.type === 'beast').result, 'immune');
  assert.equal(r.state.players[0].wounded, null);
});

test('carta niebla venenosa: paso escape; morir dentro, sobrevivir fuera; sigue con las cartas pendientes', () => {
  const base = () => {
    const s = newGame(2);
    place(s, 0, 8, 0);
    place(s, 1, 14, 12);
    return activeTurnToCards(s);
  };
  let s = base();
  s.players[0].ring = 8; s.players[0].sector = 0;
  setDecks(s, [cardOf('poisonFog')], [cardOf('gainMedicine')]);
  let r = act(s, { type: 'DRAW_CARDS' }, diceRng([1, 2]));
  s = r.state;
  const z = r.events.find((e) => e.type === 'zone');
  assert.equal(z.kind, 'fog');
  assert.deepEqual([...z.sectors].sort((a, b) => a - b), [0, 1, 2, 3, 21, 22, 23]);
  assert.equal(s.turn.step, 'escape');
  assert.ok(s.turn.moves.length > 0);
  assert.equal(s.turn.drawn.length, 1); // la de Ayuda aún pendiente
  assert.deepEqual(getAvailableActions(s).map((a) => a.type)[0], 'CHOOSE_MOVE');
  // Un destino dentro de la zona → muere
  const inside = moveIndex(s, (m) => m.dest.ring !== 0 && [0, 1, 2, 3, 21, 22, 23].includes(m.dest.sector));
  const dead = act(s, { type: 'CHOOSE_MOVE', index: inside });
  assert.equal(dead.state.players[0].status, 'dead');
  assert.ok(dead.events.some((e) => e.type === 'death' && e.cause === 'niebla venenosa'));
  // Con dados mayores, un destino fuera de la zona → sobrevive
  s = base();
  s.players[0].ring = 8; s.players[0].sector = 0;
  setDecks(s, [cardOf('poisonFog')], [cardOf('gainMedicine')]);
  r = act(s, { type: 'DRAW_CARDS' }, diceRng([4, 2]));
  s = r.state;
  const outside = moveIndex(s, (m) => m.dest.ring !== 0 && ![0, 1, 2, 3, 21, 22, 23].includes(m.dest.sector));
  r = act(s, { type: 'CHOOSE_MOVE', index: outside });
  assert.equal(r.state.players[0].status, 'active');
  assert.equal(r.state.players[0].items.medicine, 1); // carta de Ayuda aplicada tras huir
  assert.equal(r.state.turn.step, 'end');
  assert.equal(r.state.turn.drawn.length, 2);
});

test('zona desde la cornucopia: cornucopia + anillos 1..3', () => {
  const z = zoneAround({ ring: 0, sector: null });
  assert.deepEqual(z.rings, [0, 1, 2, 3]);
  assert.equal(z.sectors.length, SECTORS);
});

test('carta voces (zoneSkip): tú y los de tu zona pierden el siguiente turno', () => {
  let s = newGame(4);
  place(s, 0, 8, 0);
  place(s, 1, 2, 22);  // en zona (±3)
  place(s, 2, 14, 12); // fuera
  place(s, 3, 0, null); // cornucopia: fuera de la zona
  s = activeTurnToCards(s);
  s.players[0].ring = 8; s.players[0].sector = 0;
  const r = drawWith(s, cardOf('zoneSkip'));
  const z = r.events.find((e) => e.type === 'zone');
  assert.equal(z.kind, 'voices');
  assert.deepEqual(r.state.players.map((p) => p.skipTurns), [1, 1, 0, 0]);
});

test('carta regalo (drawSponsor): saca una de Patrocinio y la aplica', () => {
  let s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 14, 12);
  s = activeTurnToCards(s);
  const r = drawWith(s, NOTHING, cardOf('drawSponsor'), [cardOf('gainKnife')]);
  assert.deepEqual(r.state.turn.drawn.map((c) => c.deck), ['challenge', 'reward', 'sponsor']);
  assert.equal(r.state.players[0].weapon, 1);
  assert.equal(r.state.supplies[1], null); // el cuchillo de patrocinio no ocupa el suministro 1
});

test('carta cuchillo no sustituye un arma mejor', () => {
  let s = newGame(2);
  place(s, 0, 8, 0, { weapon: 6 });
  place(s, 1, 14, 12);
  s = activeTurnToCards(s);
  const r = drawWith(s, NOTHING, cardOf('drawSponsor'), [cardOf('gainKnife')]);
  assert.equal(r.state.players[0].weapon, 6);
});

test('carta cueva (hide): inmune hasta terminar su siguiente turno, que no se mueve', () => {
  let s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 7, 0, { weapon: 6 });
  s = activeTurnToCards(s);
  s.players[0].ring = 7; s.players[0].sector = 3;
  s = drawWith(s, NOTHING, cardOf('hide')).state;
  assert.equal(s.players[0].hidden, true);
  s = act(s, { type: 'END_TURN' }).state;
  assert.equal(s.players[0].hidden, true);
  // p1 cae en la casilla de p0: no puede atacar
  setDecks(s);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '7:3') }).state;
  assert.equal(s.turn.step, 'cards');
  s = act(s, { type: 'DRAW_CARDS' }).state;
  s = act(s, { type: 'END_TURN' }).state;
  // turno escondido de p0: va directo a cartas
  assert.equal(getCurrentPlayer(s).id, 'p0');
  assert.equal(s.turn.step, 'cards');
  setDecks(s);
  s = act(s, { type: 'DRAW_CARDS' }).state;
  s = act(s, { type: 'END_TURN' }).state;
  assert.equal(s.players[0].hidden, false);
});

test('carta comida (extraMove): otro movimiento con combate, sin cartas nuevas', () => {
  let s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 8, 9);
  s = activeTurnToCards(s);
  s.players[0].ring = 8; s.players[0].sector = 6;
  setDecks(s, [NOTHING], [cardOf('extraMove')], [cardOf('coffee')]);
  let r = act(s, { type: 'DRAW_CARDS' }, diceRng([1, 1])); // dobles, pero NO dan patrocinio
  s = r.state;
  assert.equal(s.turn.step, 'move');
  assert.deepEqual(s.turn.dice, [1, 1]);
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '8:8') }).state;
  // Sin combate: el turno termina sin cartas nuevas
  assert.equal(s.turn.step, 'end');
  assert.equal(s.turn.drawn.length, 2);
  assert.equal(s.decks.sponsor.length, 1);

  // Con combate
  s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 8, 9);
  s = activeTurnToCards(s);
  s.players[0].ring = 8; s.players[0].sector = 6;
  setDecks(s, [NOTHING], [cardOf('extraMove')]);
  s = act(s, { type: 'DRAW_CARDS' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: moveIndex(s, (m) => cellKey(m.dest) === '8:9') }).state;
  assert.equal(s.turn.step, 'combat');
  s = act(s, { type: 'SKIP_ATTACK' }).state;
  assert.equal(s.turn.step, 'end');
});

test('carta resbalón (nearestSkip): el rival vivo más cercano pierde un turno', () => {
  let s = newGame(4);
  place(s, 0, 8, 0);
  place(s, 1, 8, 4);   // distancia 4
  place(s, 2, 10, 1);  // distancia 3 → el más cercano
  place(s, 3, 9, 0);
  s.players[3].status = 'dead'; // muerto: no cuenta aunque esté más cerca
  s = activeTurnToCards(s);
  s.players[0].ring = 8; s.players[0].sector = 0;
  const r = drawWith(s, NOTHING, cardOf('nearestSkip'));
  assert.deepEqual(r.state.players.map((p) => p.skipTurns), [0, 0, 1, 0]);
});

test('carta café: permite moverse de noche y se gasta', () => {
  let s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 14, 12);
  s = activeTurnToCards(s);
  const r = drawWith(s, NOTHING, cardOf('drawSponsor'), [cardOf('coffee')]);
  assert.equal(r.state.players[0].items.coffee, 1);
  s = r.state;
  s = act(s, { type: 'END_TURN' }).state; // turno de p1
  s.round = 4;
  setDecks(s);
  s = act(s, { type: 'ROLL' }, diceRng([1, 2])).state;
  s = act(s, { type: 'CHOOSE_MOVE', index: 0 }).state;
  s = act(s, { type: 'DRAW_CARDS' }).state;
  const r2 = act(s, { type: 'END_TURN' }); // pasa a la ronda 5: noche
  s = r2.state;
  assert.equal(s.isNight, true);
  assert.equal(getCurrentPlayer(s).id, 'p0');
  assert.equal(s.turn.step, 'roll');
  assert.equal(s.players[0].items.coffee, 0);
});

test('efectos heredados siguen funcionando (wound, heal, skipTurn, extraTurn, moveToCornucopia, ...)', async () => {
  const { CARDS_BY_ID } = await import('../src/data/cards.js');
  const inject = (type, value) => {
    const id = `T-${type}`;
    CARDS_BY_ID[id] = { id, deck: 'challenge', title: `Prueba ${type}`, text: '', effect: { type, value } };
    return id;
  };
  const run = (type, value, setup = () => {}) => {
    let s = newGame(3);
    place(s, 0, 8, 0);
    place(s, 1, 8, 10);
    place(s, 2, 14, 12);
    s = activeTurnToCards(s);
    s.players[0].ring = 8; s.players[0].sector = 0;
    setup(s);
    return drawWith(s, inject(type, value));
  };
  let r = run('wound');
  assert.deepEqual(r.state.players[0].wounded, { turnsLeft: 2 });
  r = run('heal', undefined, (s) => { s.players[0].wounded = { turnsLeft: 1 }; });
  assert.equal(r.state.players[0].wounded, null);
  r = run('skipTurn', 2);
  assert.equal(r.state.players[0].skipTurns, 2);
  r = run('atkBonus', 2);
  assert.equal(r.state.players[0].atkBonus, 2);
  r = run('loseItem', undefined, (s) => { s.players[0].weapon = 4; s.supplies[4] = 'p0'; });
  assert.equal(r.state.players[0].weapon, null);
  assert.equal(r.state.supplies[4], null);
  r = run('gainWeapon', 6);
  assert.equal(r.state.players[0].weapon, 6);
  assert.equal(r.state.supplies[6], 'p0');
  r = run('moveToCornucopia');
  assert.equal(r.state.players[0].ring, 0);
  assert.equal(r.state.players[0].tookSupply, true); // toma suministro al llegar
  r = run('moveRandom', 2);
  assert.ok(r.events.some((e) => e.type === 'move'));
  r = run('damageOthersInRing');
  assert.deepEqual(r.state.players[1].wounded, { turnsLeft: 2 });
  assert.equal(r.state.players[2].wounded, null);
  assert.equal(r.state.players[0].wounded, null);
  r = run('extraTurn');
  const r2 = act(r.state, { type: 'END_TURN' });
  assert.equal(getCurrentPlayer(r2.state).id, 'p0');
  assert.equal(r2.state.turn.step, 'roll');
  for (const k of Object.keys(CARDS_BY_ID)) if (k.startsWith('T-')) delete CARDS_BY_ID[k];
});

// ------------------------------------------------------------------ noche

test('noche cada 5 rondas: sin movimiento, solo cartas; anillo de inicio pasa', () => {
  assert.equal(isNightRound(4), false);
  assert.equal(isNightRound(5), true);
  assert.equal(isNightRound(6), false);
  assert.equal(isNightRound(10), true);
  let s = newGame(3);
  place(s, 0, 8, 0);
  // p1 sigue en el anillo de inicio
  place(s, 2, 12, 5);
  s.round = 4;
  s.currentIndex = 2;
  s.turn.step = 'end';
  const r = act(s, { type: 'END_TURN' });
  s = r.state;
  assert.equal(s.round, 5);
  assert.equal(s.isNight, true);
  assert.ok(r.events.some((e) => e.type === 'phase' && e.isNight === true));
  assert.equal(getCurrentPlayer(s).id, 'p0');
  assert.equal(s.turn.step, 'cards');
  assert.ok(applyAction(s, 'p0', { type: 'ROLL' }).error);
  setDecks(s, [NOTHING], [cardOf('gainMedicine')], [cardOf('coffee')]);
  s = act(s, { type: 'DRAW_CARDS' }).state;
  assert.deepEqual(s.turn.drawn.map((c) => c.deck), ['challenge', 'reward']);
  const r2 = act(s, { type: 'END_TURN' });
  // p1 (anillo de inicio) pasa la noche → turno de p2
  assert.ok(r2.events.some((e) => e.type === 'skip' && e.playerId === 'p1'));
  assert.equal(getCurrentPlayer(r2.state).id, 'p2');
  assert.equal(r2.state.turn.step, 'cards');
  // al acabar la ronda amanece
  let t = act(r2.state, { type: 'DRAW_CARDS' }).state;
  const r3 = act(t, { type: 'END_TURN' });
  assert.equal(r3.state.round, 6);
  assert.equal(r3.state.isNight, false);
  assert.ok(r3.events.some((e) => e.type === 'phase' && e.isNight === false));
  assert.equal(r3.state.turn.step, 'roll');
});

// ------------------------------------------------------------------ orden de turnos y victoria

test('se saltan los jugadores muertos y los que tienen skipTurns', () => {
  let s = newGame(4);
  s.players[1].status = 'dead';
  s.players[2].skipTurns = 2;
  s = act(s, { type: 'ROLL' }, diceRng([2, 2])).state;
  let r = act(s, { type: 'END_TURN' });
  assert.equal(getCurrentPlayer(r.state).id, 'p3');
  assert.ok(r.events.some((e) => e.type === 'skip' && e.playerId === 'p2'));
  assert.equal(r.state.players[2].skipTurns, 1);
  s = act(r.state, { type: 'ROLL' }, diceRng([2, 2])).state;
  r = act(s, { type: 'END_TURN' });
  assert.equal(getCurrentPlayer(r.state).id, 'p0');
  assert.equal(r.state.round, 2);
  const turnEv = r.events.find((e) => e.type === 'turn');
  assert.deepEqual(turnEv, { type: 'turn', playerId: 'p0' });
});

test('victoria: el último tributo vivo gana y no se aceptan más acciones', () => {
  const s = combatSetup({ atkWeapon: 6, n: 2 });
  const r = act(s, { type: 'ATTACK', targetId: 'p1' }, diceRng([6, 1]));
  assert.equal(r.state.phase, 'ended');
  assert.equal(r.state.winner, 'p0');
  assert.ok(r.events.some((e) => e.type === 'win' && e.playerId === 'p0'));
  assert.deepEqual(getAvailableActions(r.state), []);
  assert.ok(applyAction(r.state, 'p0', { type: 'END_TURN' }).error);
});

// ------------------------------------------------------------------ bots

test('bot: va a la cornucopia, ataca con ventaja y no ataca en desventaja', () => {
  let s = newGame(2);
  s = act(s, { type: 'ROLL' }, diceRng([5, 2])).state;
  assert.deepEqual(botChooseAction(s, createRng(1)), { type: 'GO_CORNUCOPIA' });
  let c = combatSetup({ atkWeapon: 6 });
  assert.deepEqual(botChooseAction(c, createRng(1)), { type: 'ATTACK', targetId: 'p1' });
  c = combatSetup({ defWeapon: 6 });
  assert.deepEqual(botChooseAction(c, createRng(1)), { type: 'SKIP_ATTACK' });
});

test('bot: en la niebla elige un destino fuera de la zona si existe', () => {
  let s = newGame(2);
  place(s, 0, 8, 0);
  place(s, 1, 14, 12);
  s = activeTurnToCards(s);
  s.players[0].ring = 8; s.players[0].sector = 0;
  setDecks(s, [cardOf('poisonFog')], [NOTHING]);
  s = act(s, { type: 'DRAW_CARDS' }, diceRng([4, 2])).state;
  const a = botChooseAction(s, createRng(3));
  const r = act(s, a);
  assert.equal(r.state.players[0].status, 'active');
});

test('simulación: 200 partidas solo con bots terminan sin errores', () => {
  let ended = 0;
  for (let g = 0; g < 200; g++) {
    const rng = createRng(1000 + g);
    const n = 2 + (g % 11);
    let s = createGame(players(n).map((p) => ({ ...p, isBot: true })), rng);
    let steps = 0;
    while (s.phase === 'playing' && steps < 20000) {
      const action = botChooseAction(s, rng);
      assert.ok(action, 'el bot debe devolver una acción');
      const r = applyAction(s, getCurrentPlayer(s).id, action, rng);
      assert.equal(r.error, undefined, `partida ${g}: ${r.error}`);
      for (const e of r.events) assert.equal(typeof e.type, 'string');
      s = r.state;
      steps++;
    }
    assert.ok(steps < 20000, `partida ${g} superó el tope de acciones`);
    if (s.phase === 'ended') ended++;
    if (s.winner) assert.notEqual(s.players.find((p) => p.id === s.winner).status, 'dead');
  }
  assert.equal(ended, 200);
});
