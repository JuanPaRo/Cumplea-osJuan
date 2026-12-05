// Cartas que se voltean al sacarlas. Diseño distinto por mazo.
import { h, sleep } from './dom.js';
import { applyImage, ASSET, cardArt } from './assets.js';

export const DECKS = {
  challenge: { name: 'Castigo', cls: 'deck-challenge', icon: '☠' },
  reward: { name: 'Ayuda', cls: 'deck-reward', icon: '✚' },
  sponsor: { name: 'Patrocinio', cls: 'deck-sponsor', icon: '★' },
};

function cardEl(card) {
  const d = DECKS[card.deck] || DECKS.challenge;
  const back = h('div', { class: 'flip-back' },
    h('div', { class: 'card-back-art' }, h('span', { class: 'card-back-icon' }, d.icon), h('span', { class: 'card-back-name' }, d.name)));
  const art = h('div', { class: 'card-art' }, h('span', { class: 'card-art-icon' }, d.icon));
  const el = h('div', { class: `flip-card ${d.cls}` },
    h('div', { class: 'flip-inner' }, back,
      h('div', { class: 'flip-front' },
        h('div', { class: 'card-deck' }, h('span', {}, d.icon), d.name),
        art,
        h('div', { class: 'card-title' }, card.title || 'Carta'),
        h('div', { class: 'card-text' }, card.text || ''))));
  const backImg = h('div', { class: 'card-back-img' });
  back.append(backImg);
  applyImage(backImg, ASSET.cardBack(card.deck)).then((ok) => { if (ok) back.classList.add('has-img'); });
  const a = cardArt(card);
  if (a) applyImage(art, ASSET.card(a));
  return el;
}

/** Cola de presentación: agrupa cartas consecutivas en una misma mesa. */
export class CardTable {
  constructor() {
    this.layer = document.getElementById('card-layer');
    this.row = null;
    this.hideTimer = null;
  }
  /** Muestra una carta (volteándola). */
  async show(card, who, fast = false) {
    clearTimeout(this.hideTimer);
    if (!this.row) {
      this.layer.innerHTML = '';
      this.row = h('div', { class: 'card-row' });
      this.whoEl = h('div', { class: 'card-who' });
      const hint = h('div', { class: 'card-hint' }, 'Toca para continuar');
      this.layer.append(h('div', { class: 'card-stage' }, this.whoEl, this.row, hint));
      this.layer.classList.add('show');
    }
    if (who) this.whoEl.textContent = who;
    const el = cardEl(card);
    this.row.append(el);
    await sleep(60);
    el.classList.add('dealt');
    await sleep(fast ? 280 : 420);
    el.classList.add('flipped');
    await sleep(fast ? 650 : 900);
  }
  /** Mantiene las cartas visibles un momento y las retira. */
  async finish(fast = false) {
    if (!this.row) return;
    await new Promise((resolve) => {
      let done = false;
      const end = () => { if (done) return; done = true; this.layer.removeEventListener('click', end); resolve(); };
      this.layer.addEventListener('click', end);
      this.hideTimer = setTimeout(end, fast ? 1100 : 2600);
    });
    this.layer.classList.remove('show');
    await sleep(250);
    this.layer.innerHTML = '';
    this.row = null;
  }
}
