// Motor del juego: estado inmutable, validación de acciones, cartas, IA de bots.
// Módulo ES puro, sin DOM.
import {
  RINGS, SECTORS, START_RING, NIGHT_EVERY, NIGHT_LENGTH, KILL_MARGIN, WOUND_TURNS,
  MIN_PLAYERS, MAX_PLAYERS,
} from './config.js';
import {
  cellKey, makeCell, sameCell, enumerateMoves, walk, pathToCornucopia, cellDistance,
  zoneAround, inZone, DIRS, isAngular,
} from './board.js';
import { rollDie, shuffle } from './rng.js';
import { SUPPLIES, SUPPLY_IDS, weaponAtk, weaponRange, supplyName } from '../data/supplies.js';
import { CARDS_BY_ID, DECK_NAMES, deckIds } from '../data/cards.js';

export { RINGS, SECTORS, START_RING, NIGHT_EVERY, NIGHT_LENGTH, KILL_MARGIN, WOUND_TURNS } from './config.js';
export { cellKey, parseKey, enumerateMoves, cellDistance, zoneAround, inZone, DIR_LABELS } from './board.js';
export { createRng, diceRng } from './rng.js';

const KNIFE_ID = 1;
const MAX_LOG = 300;

// ---------------------------------------------------------------- utilidades

function blankTurn() {
  return {
    step: 'roll',
    dice: null,
    isDouble: false,
    moves: [],
    targets: [],
    targetDist: {},      // distancia a cada objetivo (0 = misma casilla; >0 = ataque a distancia)
    drawn: [],
    cardsDrawn: false,   // ya se ejecutó DRAW_CARDS en este turno
    cardQueue: [],       // cartas sacadas pendientes de aplicar (tras una interacción)
    zone: null,          // zona activa (niebla venenosa) durante step 'escape'
    moveKind: 'normal',  // 'normal' | 'extra' (carta Conseguiste comida) | 'escape'
    woundedThisTurn: false,
    hidThisTurn: false,
    extraTurn: false,
  };
}

export function isNightRound(round) {
  if (round < NIGHT_EVERY) return false;
  return (round - NIGHT_EVERY) % NIGHT_EVERY < NIGHT_LENGTH;
}

export function getCurrentPlayer(state) {
  return state.players[state.currentIndex];
}

function byId(state, id) {
  return state.players.find((p) => p.id === id);
}

function alive(state) {
  return state.players.filter((p) => p.status !== 'dead');
}

function cellText(cell) {
  if (cell.ring === 0) return 'la cornucopia';
  return `el anillo ${cell.ring}, sector ${cell.sector + 1}`;
}

function log(state, events, text) {
  state.log.push(text);
  if (state.log.length > MAX_LOG) state.log.splice(0, state.log.length - MAX_LOG);
  events.push({ type: 'log', text });
}

function freeSupplies(state) {
  return SUPPLY_IDS.filter((id) => state.supplies[id] == null);
}

function totalAtk(p) {
  return weaponAtk(p.weapon) + (p.atkBonus || 0);
}

function setPos(p, cell) {
  p.ring = cell.ring;
  p.sector = cell.ring === 0 ? null : cell.sector;
}

// ---------------------------------------------------------------- creación

export function createGame(playerList, rng = Math.random) {
  if (!Array.isArray(playerList) || playerList.length < MIN_PLAYERS || playerList.length > MAX_PLAYERS) {
    throw new Error(`Se necesitan entre ${MIN_PLAYERS} y ${MAX_PLAYERS} jugadores.`);
  }
  const sectors = shuffle([...Array(SECTORS).keys()], rng).slice(0, playerList.length);
  const players = playerList.map((p, i) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    isBot: !!p.isBot,
    ring: START_RING,
    sector: sectors[i],
    status: 'start',
    weapon: null,
    items: { medicine: 0, coffee: 0 },
    wounded: null,
    skipTurns: 0,
    tookSupply: false,
    atkBonus: 0,
    hidden: false,
  }));
  const supplies = {};
  for (const id of SUPPLY_IDS) supplies[id] = null;
  const state = {
    phase: 'playing',
    round: 1,
    isNight: false,
    players,
    supplies,
    currentIndex: 0,
    turn: blankTurn(),
    decks: {
      challenge: shuffle(deckIds('challenge'), rng),
      reward: shuffle(deckIds('reward'), rng),
      sponsor: shuffle(deckIds('sponsor'), rng),
    },
    discard: { challenge: [], reward: [], sponsor: [] },
    log: [],
    winner: null,
  };
  state.log.push('¡Comienzan los juegos en la arena! Los tributos esperan en el anillo de inicio.');
  state.log.push(`Turno de ${players[0].name}.`);
  return state;
}

// ---------------------------------------------------------------- acciones disponibles

export function getAvailableActions(state) {
  if (!state || state.phase !== 'playing') return [];
  const t = state.turn;
  switch (t.step) {
    case 'roll':
      return [{ type: 'ROLL' }];
    case 'startChoice':
      return [
        { type: 'GO_CORNUCOPIA' },
        ...t.moves.map((m, index) => ({ type: 'CHOOSE_MOVE', index, label: m.label })),
      ];
    case 'move':
    case 'escape':
      return t.moves.map((m, index) => ({ type: 'CHOOSE_MOVE', index, label: m.label }));
    case 'combat':
      return [
        ...t.targets.map((targetId) => {
          const distance = (t.targetDist && t.targetDist[targetId]) || 0;
          return { type: 'ATTACK', targetId, ranged: distance > 0, distance };
        }),
        { type: 'SKIP_ATTACK' },
      ];
    case 'supply':
      return [{ type: 'SUPPLY_ROLL' }];
    case 'cards':
      return [{ type: 'DRAW_CARDS' }];
    case 'end':
      return [{ type: 'END_TURN' }];
    default:
      return [];
  }
}

// ---------------------------------------------------------------- aplicar acción

export function applyAction(state, playerId, action, rng = Math.random) {
  const fail = (error) => ({ state, events: [], error });
  if (!state || state.phase !== 'playing') return fail('La partida ha terminado.');
  if (!action || typeof action.type !== 'string') return fail('Acción no válida.');
  const current = getCurrentPlayer(state);
  if (!current || current.id !== playerId) return fail('No es tu turno.');
  const avail = getAvailableActions(state);
  if (!avail.some((a) => a.type === action.type)) {
    return fail(`La acción ${action.type} no está permitida ahora (paso: ${state.turn.step}).`);
  }
  if (action.type === 'CHOOSE_MOVE') {
    const i = action.index;
    if (!Number.isInteger(i) || i < 0 || i >= state.turn.moves.length) return fail('Movimiento no válido.');
  }
  if (action.type === 'ATTACK' && !state.turn.targets.includes(action.targetId)) {
    return fail('Objetivo no válido.');
  }

  const s = structuredClone(state);
  const events = [];
  const p = getCurrentPlayer(s);
  switch (action.type) {
    case 'ROLL': doRoll(s, p, events, rng); break;
    case 'GO_CORNUCOPIA': doGoCornucopia(s, p, events, rng); break;
    case 'CHOOSE_MOVE': doChooseMove(s, p, action.index, events, rng); break;
    case 'ATTACK': doAttack(s, p, action.targetId, events, rng); break;
    case 'SKIP_ATTACK':
      log(s, events, `${p.name} decide no atacar.`);
      afterCombat(s, events, rng);
      break;
    case 'SUPPLY_ROLL':
      takeSupply(s, p, null, events, rng);
      goCombatOrCards(s, events, rng);
      break;
    case 'DRAW_CARDS': doDrawCards(s, p, events, rng); break;
    case 'END_TURN': doEndTurn(s, p, events, rng); break;
    default: return fail('Acción desconocida.');
  }
  return { state: s, events };
}

// ---------------------------------------------------------------- pasos del turno

function rollTwo(s, p, events, rng) {
  const dice = [rollDie(rng), rollDie(rng)];
  events.push({ type: 'dice', playerId: p.id, values: dice });
  return dice;
}

function doRoll(s, p, events, rng) {
  const t = s.turn;
  const dice = rollTwo(s, p, events, rng);
  t.dice = dice;
  t.isDouble = dice[0] === dice[1];
  const [a, b] = dice;
  log(s, events, `${p.name} lanza los dados: ${a} y ${b}${t.isDouble ? ' (¡dobles!)' : ''}.`);
  if (p.status === 'start') {
    if (a + b === 5) {
      p.skipTurns += 1;
      log(s, events, `${p.name} suma 5: tropieza al salir y perderá su siguiente turno.`);
      t.step = 'end';
      return;
    }
    if (a === 5 || b === 5) {
      t.moves = enumerateMoves({ ring: p.ring, sector: p.sector }, dice);
      t.step = 'startChoice';
      log(s, events, `${p.name} sacó un 5: puede correr a la cornucopia o moverse.`);
      return;
    }
    log(s, events, `${p.name} no logra salir y se queda en el anillo de inicio.`);
    t.step = 'end';
    return;
  }
  t.moveKind = 'normal';
  t.moves = enumerateMoves({ ring: p.ring, sector: p.sector }, dice);
  if (t.moves.length) t.step = 'move';
  else goCombatOrCards(s, events, rng); // sin movimiento posible: aún puede atacar (a distancia o en su casilla)
}

function doGoCornucopia(s, p, events, rng) {
  const t = s.turn;
  const [a, b] = t.dice;
  const other = a === 5 ? b : a; // si ambos son 5, el suministro es 5
  const path = pathToCornucopia({ ring: p.ring, sector: p.sector });
  setPos(p, makeCell(0, null));
  p.status = 'active';
  t.moves = [];
  events.push({ type: 'move', playerId: p.id, path });
  log(s, events, `${p.name} corre hacia la cornucopia.`);
  takeSupply(s, p, other, events, rng);
  goCombatOrCards(s, events, rng);
}

function doChooseMove(s, p, index, events, rng) {
  const t = s.turn;
  const m = t.moves[index];
  const wasEscape = t.step === 'escape';
  setPos(p, m.dest);
  if (p.status === 'start') p.status = 'active';
  t.moves = [];
  events.push({ type: 'move', playerId: p.id, path: m.path });
  log(s, events, `${p.name} se mueve (${m.label}) hasta ${cellText(m.dest)}.`);
  if (wasEscape) {
    const zone = t.zone;
    t.zone = null;
    t.moveKind = 'normal';
    if (inZone(zone, m.dest)) {
      killPlayer(s, p, 'niebla venenosa', events);
      if (s.phase !== 'playing') return;
    } else {
      log(s, events, `${p.name} escapa de la niebla venenosa.`);
    }
    continueCards(s, events, rng);
    return;
  }
  afterMove(s, events, rng);
}

function afterMove(s, events, rng) {
  const p = getCurrentPlayer(s);
  if (p.ring === 0 && !p.tookSupply && freeSupplies(s).length) {
    s.turn.step = 'supply';
    log(s, events, `${p.name} está en la cornucopia y puede tomar un suministro.`);
    return;
  }
  goCombatOrCards(s, events, rng);
}

/**
 * Objetivos atacables: rivales vivos no escondidos en la misma casilla (distancia 0) o,
 * si el arma tiene alcance (Hacha 2, Arco 4), a distancia 1..alcance en pasos de movimiento.
 * Devuelve [{ id, distance }] ordenado por distancia.
 */
export function combatTargets(s, p) {
  const range = weaponRange(p.weapon);
  const res = [];
  for (const o of s.players) {
    if (o.id === p.id || o.status === 'dead' || o.hidden || o.ring == null) continue;
    const d = sameCell(o, p) ? 0 : cellDistance(p, o);
    if (d === 0 || d <= range) res.push({ id: o.id, distance: d });
  }
  return res.sort((a, b) => a.distance - b.distance);
}

function goCombatOrCards(s, events, rng) {
  const p = getCurrentPlayer(s);
  const found = combatTargets(s, p);
  if (found.length) {
    s.turn.targets = found.map((x) => x.id);
    s.turn.targetDist = Object.fromEntries(found.map((x) => [x.id, x.distance]));
    s.turn.step = 'combat';
    const near = found.filter((x) => x.distance === 0).map((x) => byId(s, x.id).name);
    const far = found.filter((x) => x.distance > 0).map((x) => `${byId(s, x.id).name} (${x.distance} ${x.distance === 1 ? 'casilla' : 'casillas'})`);
    if (near.length) log(s, events, `${p.name} se encuentra con ${near.join(', ')}.`);
    if (far.length) log(s, events, `${p.name} tiene a tiro con su ${supplyName(p.weapon)} a ${far.join(', ')}.`);
    return;
  }
  afterCombat(s, events, rng);
}

function afterCombat(s, events, rng) {
  s.turn.targets = [];
  s.turn.targetDist = {};
  if (s.phase !== 'playing') return;
  if (s.turn.cardsDrawn) {
    // Movimiento extra por carta: no hay cartas nuevas, se siguen aplicando las pendientes.
    s.turn.moveKind = 'normal';
    continueCards(s, events, rng);
  } else {
    s.turn.step = 'cards';
  }
}

function doAttack(s, p, targetId, events, rng) {
  const d = byId(s, targetId);
  const distance = (s.turn.targetDist && s.turn.targetDist[targetId]) || 0;
  const ranged = distance > 0;
  const atkRoll = rollDie(rng);
  const defRoll = rollDie(rng);
  const atk = atkRoll + totalAtk(p);
  const def = defRoll + totalAtk(d);
  p.atkBonus = 0;
  d.atkBonus = 0;
  let result = 'miss';
  if (atk > def + KILL_MARGIN) result = 'kill';
  else if (atk > def) result = d.wounded ? 'kill' : 'wound';
  events.push({ type: 'combat', attackerId: p.id, defenderId: d.id, atk, def, atkRoll, defRoll, result, ranged, distance, weapon: p.weapon });
  if (ranged) {
    const verb = p.weapon === 2 ? 'lanza su hacha contra' : 'dispara a';
    log(s, events, `${p.name} ${verb} ${d.name} a ${distance} ${distance === 1 ? 'casilla' : 'casillas'}: ${atk} contra ${def}.`);
  } else {
    log(s, events, `${p.name} ataca a ${d.name}: ${atk} contra ${def}.`);
  }
  if (result === 'kill') {
    killPlayer(s, d, `a manos de ${p.name}`, events);
  } else if (result === 'wound') {
    woundPlayer(s, d, events, `el ataque de ${p.name}`);
  } else {
    log(s, events, `${d.name} resiste el ataque.`);
  }
  afterCombat(s, events, rng);
}

function doEndTurn(s, p, events, rng) {
  const t = s.turn;
  if (p.hidden && !t.hidThisTurn) {
    p.hidden = false;
    log(s, events, `${p.name} sale de su escondite.`);
  }
  woundTick(s, p, events, !t.woundedThisTurn);
  if (s.phase !== 'playing') return;
  if (p.status !== 'dead' && t.extraTurn) {
    log(s, events, `${p.name} juega un turno extra.`);
    startTurn(s, events);
    return;
  }
  advanceTurn(s, events);
}

// ---------------------------------------------------------------- heridas, muerte, victoria

function useMedicineIfNeeded(s, p, events) {
  if (p.wounded && p.items.medicine > 0) {
    p.items.medicine -= 1;
    p.wounded = null;
    events.push({ type: 'heal', playerId: p.id });
    log(s, events, `${p.name} usa una medicina y se cura.`);
  }
}

function woundPlayer(s, p, events, cause) {
  if (p.status === 'dead') return;
  if (p.wounded) {
    killPlayer(s, p, cause, events);
    return;
  }
  p.wounded = { turnsLeft: WOUND_TURNS };
  if (s.players[s.currentIndex].id === p.id) s.turn.woundedThisTurn = true;
  log(s, events, `${p.name} queda herido por ${cause}.`);
  useMedicineIfNeeded(s, p, events);
}

/** Cuenta atrás del herido al final de un turno propio (también turnos perdidos). */
function woundTick(s, p, events, countThisTurn = true) {
  if (!p.wounded || p.status === 'dead') return;
  useMedicineIfNeeded(s, p, events);
  if (!p.wounded || !countThisTurn) return;
  p.wounded.turnsLeft -= 1;
  if (p.wounded.turnsLeft <= 0) {
    killPlayer(s, p, 'heridas', events);
  } else {
    log(s, events, `${p.name} sigue herido: le quedan ${p.wounded.turnsLeft} turno(s) para curarse.`);
  }
}

function killPlayer(s, p, cause, events) {
  if (p.status === 'dead') return;
  p.status = 'dead';
  p.wounded = null;
  p.hidden = false;
  p.skipTurns = 0;
  events.push({ type: 'death', playerId: p.id, cause });
  log(s, events, `${p.name} ha caído (${cause}).`);
  checkWin(s, events);
}

function checkWin(s, events) {
  if (s.phase !== 'playing') return;
  const live = alive(s);
  if (live.length <= 1) {
    s.phase = 'ended';
    s.winner = live.length ? live[0].id : null;
    s.turn.step = 'end';
    s.turn.moves = [];
    s.turn.targets = [];
    if (live.length) {
      events.push({ type: 'win', playerId: live[0].id });
      log(s, events, `¡${live[0].name} es el último tributo en pie y gana los juegos!`);
    } else {
      log(s, events, 'No queda ningún tributo con vida. La arena gana esta vez.');
    }
  }
}

// ---------------------------------------------------------------- turnos y rondas

function startTurn(s, events) {
  const p = getCurrentPlayer(s);
  s.turn = blankTurn();
  events.push({ type: 'turn', playerId: p.id });
  log(s, events, `Turno de ${p.name}.`);
  if (p.hidden) {
    s.turn.step = 'cards';
    log(s, events, `${p.name} sigue escondido en la cueva y no se mueve.`);
    return;
  }
  if (s.isNight) {
    if (p.items.coffee > 0) {
      p.items.coffee -= 1;
      log(s, events, `${p.name} toma café y se mueve mientras los demás duermen.`);
      return; // turno normal (roll)
    }
    s.turn.step = 'cards';
    log(s, events, `Es de noche: ${p.name} no se mueve.`);
  }
}

function updateNight(s, events) {
  const night = isNightRound(s.round);
  if (night !== s.isNight) {
    s.isNight = night;
    events.push({ type: 'phase', isNight: night });
    log(s, events, night ? `Cae la noche (ronda ${s.round}). Nadie se mueve.` : `Amanece (ronda ${s.round}).`);
  } else {
    log(s, events, `Comienza la ronda ${s.round}.`);
  }
}

function advanceTurn(s, events) {
  const n = s.players.length;
  let idx = s.currentIndex;
  for (let guard = 0; guard < 100000; guard++) {
    idx = (idx + 1) % n;
    if (idx === 0) {
      s.round += 1;
      updateNight(s, events);
    }
    const p = s.players[idx];
    if (p.status === 'dead') continue;
    if (p.skipTurns > 0) {
      p.skipTurns -= 1;
      p.hidden = false;
      events.push({ type: 'skip', playerId: p.id });
      log(s, events, `${p.name} pierde este turno.`);
      woundTick(s, p, events);
      if (s.phase !== 'playing') return;
      continue;
    }
    if (s.isNight && p.status === 'start') {
      events.push({ type: 'skip', playerId: p.id });
      log(s, events, `${p.name} pasa la noche en el anillo de inicio.`);
      woundTick(s, p, events);
      if (s.phase !== 'playing') return;
      continue;
    }
    s.currentIndex = idx;
    startTurn(s, events);
    return;
  }
}

// ---------------------------------------------------------------- suministros

/** Toma un suministro. `initial` = valor de dado ya conocido (o null para tirar). */
function takeSupply(s, p, initial, events, rng) {
  const free = freeSupplies(s);
  if (!free.length) {
    events.push({ type: 'supply', playerId: p.id, supplyId: null, rolls: [] });
    log(s, events, 'No queda ningún suministro en la cornucopia.');
    return null;
  }
  const rolls = [];
  let id = initial;
  if (id == null || s.supplies[id] != null) {
    if (id != null) log(s, events, `El suministro ${id} (${supplyName(id)}) ya no está; ${p.name} busca otro.`);
    for (let i = 0; i < 1000; i++) {
      const r = rollDie(rng);
      rolls.push(r);
      if (s.supplies[r] == null) { id = r; break; }
    }
    if (s.supplies[id] != null || id == null) id = free[0];
  }
  s.supplies[id] = p.id;
  p.tookSupply = true;
  events.push({ type: 'supply', playerId: p.id, supplyId: id, rolls });
  const sup = SUPPLIES[id];
  if (sup.type === 'medicine') {
    p.items.medicine += 1;
    log(s, events, `${p.name} toma ${sup.name}.`);
    useMedicineIfNeeded(s, p, events);
  } else {
    log(s, events, `${p.name} toma ${sup.name} (ataque ${sup.atk}).`);
    giveWeapon(s, p, id);
  }
  return id;
}

/** Equipa el mejor arma; la peor vuelve a la cornucopia si salía de allí. */
function giveWeapon(s, p, id, fromCornucopia = true) {
  if (p.weapon == null || weaponAtk(id) > weaponAtk(p.weapon)) {
    if (p.weapon != null && s.supplies[p.weapon] === p.id) s.supplies[p.weapon] = null;
    p.weapon = id;
  } else if (fromCornucopia && s.supplies[id] === p.id) {
    s.supplies[id] = null;
  }
}

// ---------------------------------------------------------------- cartas

function drawCard(s, deck, rng) {
  if (!s.decks[deck].length) {
    if (!s.discard[deck].length) return null;
    s.decks[deck] = shuffle(s.discard[deck], rng);
    s.discard[deck] = [];
  }
  const id = s.decks[deck].shift();
  s.discard[deck].push(id);
  return structuredClone(CARDS_BY_ID[id]);
}

function doDrawCards(s, p, events, rng) {
  const t = s.turn;
  t.cardsDrawn = true;
  const queue = [];
  for (const deck of ['challenge', 'reward']) {
    const c = drawCard(s, deck, rng);
    if (c) queue.push(c);
  }
  if (t.isDouble) {
    const c = drawCard(s, 'sponsor', rng);
    if (c) {
      queue.push(c);
      log(s, events, `Por sacar dobles, ${p.name} recibe una carta de ${DECK_NAMES.sponsor}.`);
    }
  }
  t.cardQueue = queue;
  continueCards(s, events, rng);
}

/** Aplica las cartas pendientes; se detiene si una requiere interacción. */
function continueCards(s, events, rng) {
  const t = s.turn;
  const p = getCurrentPlayer(s);
  while (t.cardQueue.length && s.phase === 'playing' && p.status !== 'dead') {
    const card = t.cardQueue.shift();
    t.drawn.push(card);
    events.push({ type: 'card', playerId: p.id, card });
    log(s, events, `${p.name} saca «${card.title}» (${DECK_NAMES[card.deck] || card.deck}).`);
    const paused = applyEffect(s, p, card, events, rng);
    if (paused) return;
  }
  if (s.phase !== 'playing') return;
  if (p.status === 'dead') {
    advanceTurn(s, events);
    return;
  }
  t.cardQueue = [];
  t.step = 'end';
}

/** Aplica el efecto. Devuelve true si el turno queda esperando una acción del jugador. */
function applyEffect(s, p, card, events, rng) {
  const e = card.effect || { type: 'nothing' };
  const v = e.value;
  switch (e.type) {
    case 'nothing':
      log(s, events, 'No pasa nada.');
      return false;

    case 'gainMedicine': {
      const n = v || 1;
      p.items.medicine += n;
      log(s, events, `${p.name} obtiene ${n} medicina(s).`);
      useMedicineIfNeeded(s, p, events);
      return false;
    }

    case 'heal':
      if (p.wounded) {
        p.wounded = null;
        events.push({ type: 'heal', playerId: p.id });
        log(s, events, `${p.name} se cura.`);
      }
      return false;

    case 'wound':
      if (p.hidden) { log(s, events, `${p.name} está a salvo en su escondite.`); return false; }
      woundPlayer(s, p, events, card.title);
      return false;

    case 'atkBonus':
      p.atkBonus = (p.atkBonus || 0) + (v || 1);
      log(s, events, `${p.name} gana +${v || 1} de ataque para su próximo combate.`);
      return false;

    case 'skipTurn':
      p.skipTurns += v || 1;
      log(s, events, `${p.name} perderá ${v || 1} turno(s).`);
      return false;

    case 'extraTurn':
      s.turn.extraTurn = true;
      log(s, events, `${p.name} jugará otro turno al terminar este.`);
      return false;

    case 'loseItem':
      if (p.weapon != null) {
        log(s, events, `${p.name} pierde su ${supplyName(p.weapon)}.`);
        if (s.supplies[p.weapon] === p.id) s.supplies[p.weapon] = null;
        p.weapon = null;
      } else if (p.items.medicine > 0) {
        p.items.medicine -= 1;
        log(s, events, `${p.name} pierde una medicina.`);
      } else {
        log(s, events, `${p.name} no tiene nada que perder.`);
      }
      return false;

    case 'gainWeapon': {
      const id = v;
      if (SUPPLIES[id] && s.supplies[id] == null) {
        s.supplies[id] = p.id;
        if (SUPPLIES[id].type === 'medicine') {
          p.items.medicine += 1;
          useMedicineIfNeeded(s, p, events);
        } else {
          giveWeapon(s, p, id);
        }
        log(s, events, `${p.name} recibe ${supplyName(id)}.`);
      } else {
        log(s, events, `${supplyName(id)} ya no está disponible.`);
      }
      return false;
    }

    case 'gainKnife':
      if (weaponAtk(p.weapon) < weaponAtk(KNIFE_ID)) {
        p.weapon = KNIFE_ID; // no ocupa el suministro 1 de la cornucopia
        log(s, events, `${p.name} recibe un Cuchillo de un patrocinador.`);
      } else {
        log(s, events, `${p.name} ya tiene un arma mejor que un cuchillo.`);
      }
      return false;

    case 'coffee':
      p.items.coffee += 1;
      log(s, events, `${p.name} guarda una ficha de café para la noche.`);
      return false;

    case 'hide':
      p.hidden = true;
      s.turn.hidThisTurn = true;
      log(s, events, `${p.name} se esconde en una cueva: nadie podrá atacarle hasta que termine su siguiente turno.`);
      return false;

    case 'drawSponsor': {
      const c = drawCard(s, 'sponsor', rng);
      if (c) s.turn.cardQueue.unshift(c);
      else log(s, events, `No quedan cartas de ${DECK_NAMES.sponsor}.`);
      return false;
    }

    case 'moveRandom': {
      const steps = v || 1;
      const cell = { ring: p.ring, sector: p.sector };
      const dirs = DIRS.filter((d) => !(isAngular(d) && (cell.ring === 0 || cell.ring === START_RING)));
      const dir = dirs[Math.floor(rng() * dirs.length)];
      const exit = cell.ring === 0 ? Math.floor(rng() * SECTORS) : null;
      const w = walk(cell, dir, steps, exit);
      if (w && w.path.length) {
        setPos(p, w.end);
        events.push({ type: 'move', playerId: p.id, path: w.path });
        log(s, events, `${p.name} es arrastrado hasta ${cellText(w.end)}.`);
        autoSupplyAtCornucopia(s, p, events, rng);
      }
      return false;
    }

    case 'moveToCornucopia': {
      if (p.ring !== 0) {
        const path = pathToCornucopia({ ring: p.ring, sector: p.sector });
        setPos(p, makeCell(0, null));
        events.push({ type: 'move', playerId: p.id, path });
        log(s, events, `${p.name} llega a la cornucopia.`);
      }
      autoSupplyAtCornucopia(s, p, events, rng);
      return false;
    }

    case 'damageOthersInRing':
      for (const o of s.players) {
        if (o.id !== p.id && o.status !== 'dead' && !o.hidden && o.ring === p.ring) {
          woundPlayer(s, o, events, card.title);
          if (s.phase !== 'playing') return false;
        }
      }
      return false;

    case 'volcano': {
      // Se elige al azar si la lava cubre los sectores pares o los impares (numeración 1..24).
      const parity = rng() < 0.5 ? 'odd' : 'even';
      const want = parity === 'odd' ? 1 : 0;
      const word = parity === 'odd' ? 'impares' : 'pares';
      const victims = s.players
        .filter((o) => o.status !== 'dead' && o.ring !== 0 && (o.sector + 1) % 2 === want)
        .map((o) => o.id);
      events.push({ type: 'volcano', victims, parity });
      log(s, events, victims.length
        ? `¡El volcán entra en erupción! La lava cubre los sectores ${word}.`
        : `¡El volcán entra en erupción! La lava cubre los sectores ${word}, pero nadie estaba allí.`);
      for (const id of victims) {
        killPlayer(s, byId(s, id), 'erupción del volcán', events);
        if (s.phase !== 'playing') return false;
      }
      return false;
    }

    case 'beastAttack': {
      if (p.hidden) {
        events.push({ type: 'beast', playerId: p.id, roll: null, total: null, beastRoll: null, result: 'immune' });
        log(s, events, `${p.name} está escondido: las bestias no le encuentran.`);
        return false;
      }
      const roll = rollDie(rng);
      const beastRoll = rollDie(rng);
      const total = roll + weaponAtk(p.weapon);
      const beaten = total > beastRoll;
      const result = beaten ? 'miss' : (p.wounded ? 'kill' : 'wound');
      events.push({ type: 'beast', playerId: p.id, roll, total, beastRoll, result });
      log(s, events, `${p.name} se defiende: ${total} contra ${beastRoll} de la bestia.`);
      if (beaten) log(s, events, `${p.name} ahuyenta a las bestias.`);
      else woundPlayer(s, p, events, 'las bestias');
      return false;
    }

    case 'poisonFog': {
      const cell = { ring: p.ring, sector: p.sector };
      const zone = zoneAround(cell);
      events.push({ type: 'zone', sectors: zone.sectors, rings: zone.rings, kind: 'fog' });
      log(s, events, `Una niebla venenosa se expande alrededor de ${p.name}. ¡Debe huir!`);
      const dice = rollTwo(s, p, events, rng);
      s.turn.dice = dice;
      log(s, events, `${p.name} lanza los dados para huir: ${dice[0]} y ${dice[1]}.`);
      s.turn.zone = zone;
      s.turn.moves = enumerateMoves(cell, dice);
      s.turn.moveKind = 'escape';
      s.turn.step = 'escape';
      return true;
    }

    case 'zoneSkip': {
      const zone = zoneAround({ ring: p.ring, sector: p.sector });
      events.push({ type: 'zone', sectors: zone.sectors, rings: zone.rings, kind: 'voices' });
      const affected = s.players.filter((o) => o.status !== 'dead' && (o.id === p.id || inZone(zone, o)));
      for (const o of affected) o.skipTurns += 1;
      log(s, events, `Voces engañosas resuenan en la zona: ${affected.map((o) => o.name).join(', ')} perderán su siguiente turno.`);
      return false;
    }

    case 'nearestSkip': {
      const others = s.players.filter((o) => o.id !== p.id && o.status !== 'dead');
      if (!others.length) return false;
      let best = Infinity;
      let cands = [];
      for (const o of others) {
        const d = cellDistance(p, o);
        if (d < best) { best = d; cands = [o]; } else if (d === best) cands.push(o);
      }
      const target = cands[Math.floor(rng() * cands.length)];
      target.skipTurns += 1;
      log(s, events, `${target.name} se resbala y perderá su siguiente turno.`);
      return false;
    }

    case 'extraMove': {
      const dice = rollTwo(s, p, events, rng);
      s.turn.dice = dice; // sus dobles NO dan patrocinio (isDouble no cambia)
      log(s, events, `${p.name} recupera fuerzas y vuelve a tirar: ${dice[0]} y ${dice[1]}.`);
      s.turn.moves = enumerateMoves({ ring: p.ring, sector: p.sector }, dice);
      if (!s.turn.moves.length) return false;
      s.turn.moveKind = 'extra';
      s.turn.step = 'move';
      return true;
    }

    default:
      log(s, events, `Efecto desconocido: ${e.type}.`);
      return false;
  }
}

function autoSupplyAtCornucopia(s, p, events, rng) {
  if (p.ring === 0 && !p.tookSupply && freeSupplies(s).length) takeSupply(s, p, null, events, rng);
}

// ---------------------------------------------------------------- IA de bots

function threatAt(s, me, cell) {
  // Peligro: rivales vivos con más ataque cerca de la casilla.
  let danger = 0;
  for (const o of s.players) {
    if (o.id === me.id || o.status === 'dead') continue;
    const d = Math.max(0, cellDistance(cell, o) - weaponRange(o.weapon)); // las armas a distancia acercan la amenaza
    const diff = totalAtk(o) - totalAtk(me);
    if (diff >= 0 && d <= 12) danger += (diff + 1) * (13 - d);
  }
  return danger;
}

function scoreMove(s, me, move, rng) {
  const dest = move.dest;
  const t = s.turn;
  let score = rng() * 0.5; // desempate aleatorio
  if (t.step === 'escape' && t.zone) {
    if (inZone(t.zone, dest)) return -1e6;
    score += 1000;
  }
  const freeLeft = freeSupplies(s);
  // 1) Ir a la cornucopia si aún no tomó suministro.
  if (dest.ring === 0 && !me.tookSupply && freeLeft.length) score += 500;
  // 2) Herido sin medicina: el botiquín de la cornucopia, si sigue libre.
  if (me.wounded && me.items.medicine === 0 && dest.ring === 0 && !me.tookSupply && s.supplies[5] == null) {
    score += 300;
  }
  const myAtk = totalAtk(me);
  const others = s.players.filter((o) => o.id !== me.id && o.status !== 'dead');
  // 3) Atacar si tiene ventaja: caer sobre un rival más débil.
  for (const o of others) {
    if (sameCell(o, dest) && !o.hidden) {
      if (myAtk > totalAtk(o) || (myAtk === totalAtk(o) && o.wounded)) score += 200 + (o.wounded ? 50 : 0);
      else if (myAtk < totalAtk(o)) score -= 150;
    }
  }
  // 3b) Con arma a distancia: buscar casillas desde las que un rival más débil quede a tiro.
  const myRange = weaponRange(me.weapon);
  if (myRange > 0) {
    let best = 0;
    for (const o of others) {
      if (o.hidden || sameCell(o, dest)) continue;
      const d = cellDistance(dest, o);
      if (d < 1 || d > myRange) continue;
      if (myAtk > totalAtk(o) || (myAtk === totalAtk(o) && o.wounded)) best = Math.max(best, 160 + (o.wounded ? 50 : 0));
    }
    score += best;
  }
  // 4) Sin arma o herido: huir de los rivales peligrosos.
  if (me.weapon == null || me.wounded) {
    score -= threatAt(s, me, dest) * 2;
  } else {
    // Armado y sano: acercarse al rival más débil.
    const weaker = others.filter((o) => totalAtk(o) < myAtk);
    if (weaker.length) {
      const dmin = Math.min(...weaker.map((o) => cellDistance(dest, o)));
      score += 40 - dmin * 2;
    }
    score -= threatAt(s, me, dest) * 0.5;
  }
  // Sin arma y la cornucopia ya vacía: no quedarse en el anillo de inicio (sin movimiento angular).
  if (dest.ring === START_RING) score -= 5;
  return score;
}

export function botChooseAction(state, rng = Math.random) {
  const actions = getAvailableActions(state);
  if (!actions.length) return null;
  const me = getCurrentPlayer(state);
  const t = state.turn;
  switch (t.step) {
    case 'roll': return { type: 'ROLL' };
    case 'supply': return { type: 'SUPPLY_ROLL' };
    case 'cards': return { type: 'DRAW_CARDS' };
    case 'end': return { type: 'END_TURN' };
    case 'startChoice': {
      // Va a la cornucopia si puede (y queda algo que tomar o viene un arma útil).
      if (freeSupplies(state).length) return { type: 'GO_CORNUCOPIA' };
      return { type: 'CHOOSE_MOVE', index: bestMoveIndex(state, me, rng) };
    }
    case 'move':
    case 'escape':
      return { type: 'CHOOSE_MOVE', index: bestMoveIndex(state, me, rng) };
    case 'combat': {
      const myAtk = totalAtk(me);
      let best = null;
      let bestScore = -Infinity;
      for (const id of t.targets) {
        const o = byId(state, id);
        // El atacante no recibe daño si falla (también a distancia): elige la mayor ventaja.
        const adv = myAtk - totalAtk(o) + (o.wounded ? 2 : 0);
        if (adv > bestScore) { bestScore = adv; best = id; }
      }
      // El atacante no arriesga nada, pero la IA solo ataca con ventaja o igualdad.
      if (best != null && bestScore >= 0) return { type: 'ATTACK', targetId: best };
      return { type: 'SKIP_ATTACK' };
    }
    default:
      return actions[0];
  }
}

function bestMoveIndex(state, me, rng) {
  let bestI = 0;
  let best = -Infinity;
  state.turn.moves.forEach((m, i) => {
    const sc = scoreMove(state, me, m, rng);
    if (sc > best) { best = sc; bestI = i; }
  });
  return bestI;
}
