// HUD de la partida: barra superior, lista de tributos, panel del turno, registro.
import { h, esc } from './dom.js';
import { applyImage, ASSET, itemFile } from './assets.js';
import { DECKS } from './cards.js';

const WEAPON_EMOJI = { 1: '🔪', 2: '🪓', 3: '🔱', 4: '🏹', 5: '✚', 6: '⚔️' };

export function cellText(p) {
  if (!p || p.status === 'dead') return '—';
  if (p.ring === 0) return 'Cornucopia';
  return `Anillo ${p.ring} · Sector ${p.sector + 1}`;
}

function icon(file, emoji, title, extraClass = '') {
  const el = h('span', { class: `ico ${extraClass}`, title, 'aria-label': title }, h('span', { class: 'ico-emoji' }, emoji));
  if (file) applyImage(el, ASSET.item(file), { className: 'ico-img' });
  return el;
}

export class Hud {
  /**
   * opts: { onAction(action), onLeave(), onRules(), supplyName(id), weaponAtk(id) }
   */
  constructor(root, opts) {
    this.root = root; this.opts = opts;
    this.logOpen = false; this.tribOpen = window.innerWidth > 900; this.lastLogLen = 0;
    root.innerHTML = '';
    this.round = h('div', { class: 'pill phase-pill' });
    this.codePill = h('button', { class: 'pill code-pill', hidden: true, title: 'Copiar código de sala', onclick: () => this.copyCode() });
    this.logBtn = h('button', { class: 'icon-btn', title: 'Registro', 'aria-label': 'Registro', onclick: () => this.toggleLog() }, '📜');
    this.tribBtn = h('button', { class: 'icon-btn only-mobile', title: 'Tributos', 'aria-label': 'Tributos', onclick: () => this.toggleTributes() }, '👥');
    const top = h('header', { class: 'topbar' },
      h('div', { class: 'top-left' }, this.round, this.codePill),
      h('div', { class: 'top-title' }, 'Arena de la Cornucopia'),
      h('div', { class: 'top-right' }, this.tribBtn, this.logBtn,
        h('button', { class: 'icon-btn', title: 'Reglas', 'aria-label': 'Reglas', onclick: () => opts.onRules() }, '?'),
        h('button', { class: 'icon-btn', title: 'Salir al menú', 'aria-label': 'Salir al menú', onclick: () => opts.onLeave() }, '⏏')));
    this.tribList = h('ul', { class: 'trib-list' });
    this.tribPanel = h('aside', { class: 'panel tributes' + (this.tribOpen ? ' open' : '') },
      h('h3', {}, 'Tributos', h('span', { class: 'trib-count' })), this.tribList);
    this.banner = h('div', { class: 'big-banner', hidden: true });
    this.turnPanel = h('section', { class: 'panel turn-panel' });
    this.logList = h('ol', { class: 'log-list' });
    this.logDrawer = h('aside', { class: 'panel log-drawer' },
      h('header', {}, h('h3', {}, 'Registro'), h('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: () => this.toggleLog(false) }, '✕')),
      this.logList);
    this.turnCollapsed = false;
    // Confirmación flotante del destino tocado en el tablero («Mover aquí» / «Cancelar»)
    this.moveConfirm = h('div', { class: 'move-confirm', hidden: true, role: 'dialog', 'aria-label': 'Confirmar movimiento' });
    root.append(top, this.tribPanel, this.banner, this.turnPanel, this.moveConfirm, this.logDrawer);
  }

  /** opts: { title, sub, onConfirm, onCancel } | null para ocultar. */
  showMoveConfirm(opts) {
    const el = this.moveConfirm;
    if (!opts) { el.hidden = true; el.innerHTML = ''; return; }
    el.innerHTML = '';
    el.append(
      h('div', { class: 'mc-text' }, h('strong', {}, opts.title || 'Destino'), opts.sub ? h('span', {}, opts.sub) : null),
      h('div', { class: 'mc-btns' },
        h('button', { class: 'btn btn-big', id: 'btn-move-cancel', onclick: () => opts.onCancel && opts.onCancel() }, 'Cancelar'),
        h('button', { class: 'btn btn-gold btn-big', id: 'btn-move-here', onclick: (e) => { e.currentTarget.disabled = true; opts.onConfirm && opts.onConfirm(); } }, 'Mover aquí')));
    el.hidden = false;
    this.placeMoveConfirm();
  }
  placeMoveConfirm() {
    if (this.moveConfirm.hidden) return;
    const r = this.turnPanel.getBoundingClientRect();
    const fromBottom = r.height ? Math.max(12, window.innerHeight - r.top + 10) : 16;
    this.moveConfirm.style.bottom = fromBottom + 'px';
  }
  /** Píxeles ocupados arriba/abajo por la interfaz (para encuadrar el tablero en la zona libre). */
  boardInsets() {
    const r = this.turnPanel.getBoundingClientRect();
    const bottom = r.height ? Math.max(0, window.innerHeight - r.top) + 70 : 70; // +70: hueco para «Mover aquí»
    return { top: 60, bottom };
  }
  toggleTurnPanel(force) {
    this.turnCollapsed = force ?? !this.turnCollapsed;
    this.turnPanel.classList.toggle('collapsed', this.turnCollapsed);
    this.placeMoveConfirm();
  }

  toggleLog(force) {
    this.logOpen = force ?? !this.logOpen;
    this.logDrawer.classList.toggle('open', this.logOpen);
    if (this.logOpen) this.logList.scrollTop = this.logList.scrollHeight;
  }
  toggleTributes(force) {
    this.tribOpen = force ?? !this.tribOpen;
    this.tribPanel.classList.toggle('open', this.tribOpen);
  }
  copyCode() {
    if (!this.code) return;
    navigator.clipboard?.writeText(this.code).catch(() => {});
    this.codePill.classList.add('copied');
    setTimeout(() => this.codePill.classList.remove('copied'), 900);
  }

  showBanner(text, kind = '') {
    if (!text) { this.banner.hidden = true; return; }
    this.banner.hidden = false;
    this.banner.className = 'big-banner ' + kind;
    this.banner.textContent = text;
  }

  /**
   * ctx: { actions, controllable, busy, mode, code, lobby, myId, waitingText }
   */
  render(state, ctx) {
    const cur = state.players[state.currentIndex];
    // Barra superior
    this.round.className = 'pill phase-pill ' + (state.isNight ? 'night' : 'day');
    this.round.innerHTML = `<span class="sun-moon" aria-hidden="true"></span><span>${state.isNight ? 'Noche' : 'Día'} · Ronda ${state.round}</span>`;
    this.code = ctx.code;
    this.codePill.hidden = !ctx.code;
    if (ctx.code) this.codePill.textContent = 'Sala ' + ctx.code;
    document.body.classList.toggle('is-night', !!state.isNight);

    this.renderTributes(state, ctx);
    this.renderTurn(state, cur, ctx);
    this.renderLog(state);
  }

  renderTributes(state, ctx) {
    const alive = state.players.filter((p) => p.status !== 'dead').length;
    this.tribPanel.querySelector('.trib-count').textContent = ` ${alive}/${state.players.length}`;
    const conn = new Map((ctx.lobby || []).map((p) => [p.id, p.connected !== false]));
    this.tribList.innerHTML = '';
    state.players.forEach((p, i) => {
      const dead = p.status === 'dead';
      let status;
      if (dead) status = h('span', { class: 'chip chip-dead' }, 'Muerto');
      else if (p.wounded) status = h('span', { class: 'chip chip-wound' }, `Herido · ${p.wounded.turnsLeft} t`);
      else if (p.status === 'start') status = h('span', { class: 'chip chip-start' }, 'En el inicio');
      else status = h('span', { class: 'chip chip-ok' }, 'Vivo');
      const items = h('div', { class: 'trib-items' });
      if (p.weapon != null) items.append(icon(itemFile(p.weapon), WEAPON_EMOJI[p.weapon] || '🗡', `${this.opts.supplyName(p.weapon)} (ataque ${this.opts.weaponAtk(p.weapon)})`),
        h('span', { class: 'ico-label' }, this.opts.supplyName(p.weapon)));
      else if (!dead) items.append(h('span', { class: 'ico-label muted' }, 'Sin arma'));
      const med = p.items?.medicine || 0;
      if (med) items.append(icon('item-medicina', '💊', `Medicina ×${med}`), h('span', { class: 'ico-count' }, '×' + med));
      const coffee = p.items?.coffee || 0;
      if (coffee) items.append(icon('item-cafe', '☕', `Café ×${coffee}`), h('span', { class: 'ico-count' }, '×' + coffee));
      if (p.hidden) items.append(icon(null, '🕳️', 'Escondido en una cueva', 'ico-hidden'), h('span', { class: 'ico-label' }, 'Cueva'));
      if (p.skipTurns > 0 && !dead) items.append(h('span', { class: 'chip chip-skip', title: 'Turnos que perderá' }, `Pierde ${p.skipTurns} t`));
      if (p.atkBonus) items.append(h('span', { class: 'chip chip-gold' }, `+${p.atkBonus} atq`));
      const offline = ctx.mode !== 'local' && conn.has(p.id) && !conn.get(p.id) && !p.isBot;
      const absent = offline && ctx.absentText ? ctx.absentText(p.id) : null;
      const auto = ctx.autoplay && ctx.autoplay[p.id];
      const kick = !dead && ctx.canKick && ctx.canKick(p.id)
        ? h('button', { class: 'icon-btn small kick-btn', title: `Expulsar a ${p.name}`, 'aria-label': `Expulsar a ${p.name}`, onclick: () => ctx.onKick(p.id) }, '✕') : null;
      const li = h('li', { class: 'trib' + (i === state.currentIndex && state.phase === 'playing' ? ' current' : '') + (dead ? ' dead' : '') + (p.id === ctx.myId ? ' me' : '') },
        h('span', { class: 'trib-dot', style: { background: p.color } }),
        h('div', { class: 'trib-main' },
          h('div', { class: 'trib-top' },
            h('span', { class: 'trib-name' }, p.name),
            p.isBot ? h('span', { class: 'tag' }, 'bot') : null,
            p.id === ctx.myId ? h('span', { class: 'tag tag-gold' }, 'tú') : null,
            offline ? h('span', { class: 'tag tag-off', title: 'Desconectado' }, h('span', { class: 'pres-dot' }), absent || 'sin conexión') : null,
            auto ? h('span', { class: 'tag' }, 'IA') : null,
            status, kick),
          h('div', { class: 'trib-pos' }, cellText(p)),
          items));
      this.tribList.append(li);
    });
  }

  renderTurn(state, cur, ctx) {
    const panel = this.turnPanel;
    panel.innerHTML = '';
    if (state.phase !== 'playing' || !cur) return;
    const t = state.turn || {};
    const head = h('div', { class: 'turn-head' },
      h('span', { class: 'turn-dot', style: { background: cur.color } }),
      h('div', {},
        h('div', { class: 'turn-name' }, cur.name, cur.isBot ? h('span', { class: 'tag' }, 'bot') : null),
        h('div', { class: 'turn-sub' }, cellText(cur),
          ' · ', cur.weapon != null ? `${this.opts.supplyName(cur.weapon)} (+${this.opts.weaponAtk(cur.weapon)})` : 'Sin arma',
          (cur.items?.medicine ? ` · 💊×${cur.items.medicine}` : ''),
          (cur.items?.coffee ? ` · ☕×${cur.items.coffee}` : ''),
          cur.wounded ? ` · Herido (${cur.wounded.turnsLeft} t)` : '')),
      t.dice ? h('div', { class: 'mini-dice', title: 'Tirada' }, t.dice.map((v) => h('span', {}, String(v)))) : null,
      h('button', { class: 'icon-btn small collapse-btn only-mobile', title: this.turnCollapsed ? 'Mostrar detalles' : 'Ocultar detalles', 'aria-label': this.turnCollapsed ? 'Mostrar detalles' : 'Ocultar detalles', onclick: () => { this.toggleTurnPanel(); this.renderTurn(state, cur, ctx); } }, this.turnCollapsed ? '▴' : '▾'));
    panel.classList.toggle('collapsed', this.turnCollapsed);
    panel.append(head);

    const msg = stepMessage(state, cur);
    panel.append(h('div', { class: 'turn-msg' + (t.step === 'escape' ? ' danger' : '') }, msg));

    if (t.step === 'cards') {
      const decks = ['challenge', 'reward'];
      if (t.isDouble && !state.isNight) decks.push('sponsor');
      panel.append(h('div', { class: 'deck-peek', 'aria-hidden': 'true' }, decks.map((d) => {
        const el = h('div', { class: `deck-mini ${DECKS[d].cls}` }, h('span', { class: 'deck-mini-ico' }, DECKS[d].icon), h('span', { class: 'deck-mini-label' }, DECKS[d].name));
        applyImage(el, ASSET.cardBack(d));
        return el;
      })));
    }
    if (!ctx.controllable) {
      panel.append(h('div', { class: 'turn-wait' }, h('span', { class: 'spinner' }), ctx.waitingText || `Turno de ${cur.name}…`));
      if (ctx.playFor) panel.append(h('div', { class: 'actions' }, h('button', { class: 'btn', id: 'btn-play-for', onclick: (e) => { e.currentTarget.disabled = true; ctx.playFor.onClick(); } }, `Jugar por ${ctx.playFor.name} (IA)`)));
      return;
    }
    const acts = ctx.actions || [];
    const moves = acts.filter((a) => a.type === 'CHOOSE_MOVE');
    const btns = h('div', { class: 'actions' });
    for (const a of acts) {
      if (a.type === 'CHOOSE_MOVE') continue;
      const label = this.actionLabel(a, state);
      const primary = ['ROLL', 'DRAW_CARDS', 'GO_CORNUCOPIA', 'ATTACK', 'SUPPLY_ROLL'].includes(a.type) || (a.type === 'END_TURN' && acts.length === 1);
      btns.append(h('button', {
        class: `btn ${primary ? 'btn-gold' : ''} ${a.type === 'ATTACK' ? 'btn-red' : ''}`,
        'data-action': a.type, disabled: ctx.busy,
        onclick: (e) => { e.currentTarget.disabled = true; this.opts.onAction(a); },
      }, label));
    }
    if (btns.children.length) panel.append(btns);
    if (moves.length) {
      const list = h('div', { class: 'move-list' });
      moves.forEach((a) => {
        const m = t.moves?.[a.index];
        list.append(h('button', { class: 'chip-btn', disabled: ctx.busy, 'data-move': a.index, onclick: () => this.opts.onAction({ type: 'CHOOSE_MOVE', index: a.index }) },
          moveLabel(m)));
      });
      const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      panel.append(h('details', { class: 'moves' },
        h('summary', {}, touch ? `Toca una casilla iluminada o elige en la lista (${moves.length})` : `Elige casilla en el tablero o en la lista (${moves.length})`), list));
    }
    this.placeMoveConfirm();
  }

  actionLabel(a, state) {
    const name = (id) => state.players.find((p) => p.id === id)?.name || '?';
    switch (a.type) {
      case 'ROLL': return state.isNight ? '☕ Lanzar dados' : 'Lanzar dados';
      case 'GO_CORNUCOPIA': return 'Ir a la cornucopia';
      case 'ATTACK': {
        if (!a.ranged) return `Atacar a ${name(a.targetId)}`;
        const cur = state.players[state.currentIndex];
        const dist = `${a.distance} ${a.distance === 1 ? 'casilla' : 'casillas'}`;
        if (cur && cur.weapon === 2) return `🪓 Lanzar hacha a ${name(a.targetId)} (${dist})`;
        return `🏹 Disparar a ${name(a.targetId)} (${dist})`;
      }
      case 'SKIP_ATTACK': return 'No atacar';
      case 'SUPPLY_ROLL': return 'Tirar por suministro';
      case 'DRAW_CARDS': return 'Sacar cartas';
      case 'END_TURN': return 'Terminar turno';
      case 'USE_COFFEE': return '☕ Usar café';
      default: return a.label || a.type;
    }
  }

  renderLog(state) {
    const log = state.log || [];
    if (log.length === this.lastLogLen && this.logList.children.length) return;
    this.lastLogLen = log.length;
    this.logList.innerHTML = log.slice(-200).map((l) => `<li>${esc(l)}</li>`).join('');
    this.logList.scrollTop = this.logList.scrollHeight;
  }
}

function moveLabel(m) {
  if (!m) return 'Mover';
  const d = m.dest;
  const where = !d || d.ring === 0 ? 'Cornucopia' : `A${d.ring}·S${d.sector + 1}`;
  return `${where} — ${m.label || ''}`;
}

export function stepMessage(state, cur) {
  const t = state.turn || {};
  const after = t.moveKind === 'extra' || (t.drawn && t.drawn.length > 0);
  switch (t.step) {
    case 'roll':
      if (state.isNight) return '☕ Café: te mueves mientras los demás duermen.';
      if (after) return 'Conseguiste comida: tira los dados y mueve otra vez.';
      return cur.status === 'start' ? 'Lanza los dados: con un 5 puedes salir del anillo de inicio.' : 'Lanza los dados para moverte.';
    case 'startChoice': return '¡Ha salido un 5! Corre a la cornucopia o muévete eligiendo una casilla.';
    case 'move': return after ? 'Conseguiste comida: mueve otra vez. Elige tu destino.' : 'Elige tu destino en el tablero.';
    case 'escape': return '¡Huye de la niebla! Sal de la zona o morirás.';
    case 'combat': {
      const ds = Object.values(t.targetDist || {});
      const far = ds.some((d) => d > 0), near = !ds.length || ds.some((d) => d === 0);
      if (far && near) return 'Hay rivales en tu casilla y otros a tiro. ¿Atacas?';
      if (far) return 'Tienes rivales a tiro (en rojo). ¿Atacas a distancia?';
      return 'Hay rivales en tu casilla. ¿Atacas?';
    }
    case 'supply': return 'Estás en la cornucopia sin suministro: tira por uno.';
    case 'cards': return state.isNight ? 'Es de noche: nadie se mueve. Saca tus cartas.' : 'Saca tus cartas de Castigo y Ayuda.';
    case 'end': return 'Fin del turno.';
    default: return '';
  }
}
