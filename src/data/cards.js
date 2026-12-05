// Mazos de cartas del diseñador.
// Claves internas: challenge (Castigo), reward (Ayuda), sponsor (Patrocinio).
// Cada copia es una carta con id propio; el mazo se baraja y al agotarse se rebaraja el descarte.
//
// Formato: { id, deck, title, text, effect: { type, value }, art }
// Tipos de efecto soportados por el motor (src/engine/index.js):
//   Diseñador: nothing, volcano, beastAttack, poisonFog, zoneSkip, drawSponsor, hide, extraMove,
//              gainMedicine, nearestSkip, coffee, gainKnife
//   Heredados (siguen funcionando por si se reutilizan): heal, wound, atkBonus, skipTurn, moveRandom,
//              moveToCornucopia, extraTurn, loseItem, gainWeapon, damageOthersInRing

export const DECK_NAMES = {
  challenge: 'Castigo',
  reward: 'Ayuda',
  sponsor: 'Patrocinio',
};

// Plantillas: [copias, title, text, effect, art]  (art = clave de ilustración para la UI)
const TEMPLATES = {
  challenge: [
    [10, 'Nada', 'Por esta vez, la arena te deja en paz.', { type: 'nothing' }, 'castigo-nada'],
    [1, 'El volcán hizo erupción',
      'Se sortea al azar si la lava cubre las casillas pares o las impares: los tributos en esos sectores mueren (la cornucopia está a salvo).',
      { type: 'volcano' }, 'castigo-volcan'],
    [1, 'Unas ardillas carnívoras te atacan',
      'Tira un dado y suma el ataque de tu arma: debes superar el dado de la bestia o quedarás herido.',
      { type: 'beastAttack' }, 'castigo-ardillas'],
    [1, 'Unos flamencos de pico filoso te atacan',
      'Tira un dado y suma el ataque de tu arma: debes superar el dado de la bestia o quedarás herido.',
      { type: 'beastAttack' }, 'castigo-flamencos'],
    [1, 'Niebla venenosa se expande',
      'Zona: la niebla cubre tu sector y los 3 de cada lado. Tira los dados y huye; si terminas dentro, mueres.',
      { type: 'poisonFog' }, 'castigo-niebla'],
    // Nota: el original usaba un nombre de criatura propio de otra obra; se usa un nombre genérico.
    [1, 'Unas aves imitadoras te torturan imitando la voz de tu familia',
      'Zona: tú y todos los tributos en tu zona pierden el siguiente turno.',
      { type: 'zoneSkip' }, 'castigo-charlajos'],
  ],
  reward: [
    [10, 'Un patrocinador te manda un regalo', 'Saca una carta de Patrocinio.', { type: 'drawSponsor' }, 'ayuda-regalo'],
    [1, 'Te escondes en una cueva',
      'No te mueves en tu siguiente turno, pero nadie puede atacarte hasta que termine.',
      { type: 'hide' }, 'ayuda-cueva'],
    [4, 'Conseguiste comida', 'Con energías renovadas, tira los dados de nuevo y muévete.', { type: 'extraMove' }, 'ayuda-comida'],
    [3, 'Conseguiste hierbas curativas', 'Obtienes 1 medicina (se usa sola si estás herido).',
      { type: 'gainMedicine', value: 1 }, 'ayuda-hierbas'],
    [2, 'El enemigo más cercano se resbala y pierde un turno',
      'El tributo vivo más cercano a ti pierde su siguiente turno.',
      { type: 'nearestSkip' }, 'ayuda-resbalon'],
  ],
  sponsor: [
    [1, 'Café', 'Una ficha de café: en una ronda de noche podrás moverte mientras los demás duermen.',
      { type: 'coffee' }, 'patrocinio-cafe'],
    [4, 'Medicina', 'Obtienes 1 medicina (se usa sola si estás herido).', { type: 'gainMedicine', value: 1 }, 'patrocinio-medicina'],
    [2, 'Te mandan un cuchillo', 'Obtienes un Cuchillo (ataque 2) si tu arma actual es peor.',
      { type: 'gainKnife' }, 'patrocinio-cuchillo'],
  ],
};

const PREFIX = { challenge: 'C', reward: 'A', sponsor: 'P' };

function build() {
  const list = [];
  for (const deck of Object.keys(TEMPLATES)) {
    let n = 0;
    for (const [copies, title, text, effect, art] of TEMPLATES[deck]) {
      for (let i = 0; i < copies; i++) {
        n += 1;
        list.push({
          id: `${PREFIX[deck]}${String(n).padStart(2, '0')}`,
          deck,
          title,
          text,
          effect: { ...effect },
          art,
        });
      }
    }
  }
  return list;
}

export const CARDS = build();

export const CARDS_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export function deckIds(deck) {
  return CARDS.filter((c) => c.deck === deck).map((c) => c.id);
}

export function getCard(id) {
  return CARDS_BY_ID[id] || null;
}
