// Utilidades de animación: tweens con Promise, partículas, texto flotante, confeti.
import * as THREE from 'three';
import { dotTexture, textTexture, puffTexture } from './textures.js';

export const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outBounce: (t) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

export class Tweens {
  constructor() { this.list = []; this.speed = 1; }
  /** Llama fn(k) con k en 0..1 (ya suavizado) durante `dur` segundos. */
  add(dur, fn, easing = ease.inOut) {
    return new Promise((resolve) => {
      if (dur <= 0) { fn(1); resolve(); return; }
      this.list.push({ t: 0, dur, fn, easing, resolve });
    });
  }
  wait(dur) { return this.add(dur, () => {}); }
  update(dt) {
    dt *= this.speed;
    const done = [];
    for (const tw of this.list) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(tw.easing(k));
      if (k >= 1) done.push(tw);
    }
    if (done.length) {
      this.list = this.list.filter((t) => !done.includes(t));
      for (const t of done) t.resolve();
    }
  }
  finishAll() {
    const l = this.list;
    this.list = [];
    for (const t of l) { t.fn(t.easing(1)); t.resolve(); }
  }
}

/** Sistema de efectos con vida limitada actualizados por frame. */
export class FX {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.dot = dotTexture();
    this.puff = puffTexture();
  }

  update(dt) {
    for (const it of this.items) {
      it.age += dt;
      it.update(dt, it.age / it.life);
    }
    const dead = this.items.filter((i) => i.age >= i.life);
    if (dead.length) {
      this.items = this.items.filter((i) => i.age < i.life);
      for (const d of dead) {
        this.scene.remove(d.obj);
        d.obj.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) { if (o.material.map && o.material.map !== this.dot && o.material.map !== this.puff) o.material.map.dispose(); o.material.dispose(); }
        });
      }
    }
  }

  clear() { for (const i of this.items) i.age = i.life; this.update(0); }

  /** Partículas: opts { pos, count, speed, colors:[hex], size, life, gravity, up, spread, blending } */
  burst(opts) {
    const n = Math.max(1, Math.round((opts.count ?? 40) * (this.particleScale ?? 1)));
    const life = opts.life ?? 1;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    const c = new THREE.Color();
    const colors = opts.colors || [0xffffff];
    for (let i = 0; i < n; i++) {
      pos[i * 3] = opts.pos.x + (Math.random() - 0.5) * (opts.spread ?? 0);
      pos[i * 3 + 1] = opts.pos.y;
      pos[i * 3 + 2] = opts.pos.z + (Math.random() - 0.5) * (opts.spread ?? 0);
      const th = Math.random() * Math.PI * 2;
      const ph = opts.up ? Math.random() * Math.PI * 0.45 : Math.acos(2 * Math.random() - 1);
      const sp = (opts.speed ?? 3) * (0.4 + Math.random() * 0.6);
      vel[i * 3] = Math.sin(ph) * Math.cos(th) * sp;
      vel[i * 3 + 1] = Math.cos(ph) * sp;
      vel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
      c.set(colors[(Math.random() * colors.length) | 0]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: opts.size ?? 0.25, map: opts.puff ? this.puff : this.dot, vertexColors: true, transparent: true,
      depthWrite: false, blending: opts.blending ?? THREE.AdditiveBlending, opacity: 1,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    const g = opts.gravity ?? 6;
    const drag = opts.drag ?? 0.98;
    this.items.push({
      obj: pts, age: 0, life,
      update: (dt, k) => {
        const dk = Math.pow(drag, dt * 60);
        for (let i = 0; i < n; i++) {
          vel[i * 3 + 1] -= g * dt;
          vel[i * 3] *= dk; vel[i * 3 + 2] *= dk;
          pos[i * 3] += vel[i * 3] * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        }
        geo.attributes.position.needsUpdate = true;
        mat.opacity = 1 - Math.pow(k, 2);
        if (opts.grow) mat.size = (opts.size ?? 0.25) * (1 + k * opts.grow);
      },
    });
    return pts;
  }

  /** Texto que sube y se desvanece. */
  floatText(text, pos, { color = '#fff', height = 0.5, life = 1.6, rise = 1.2, size = 64 } = {}) {
    const { texture, aspect } = textTexture(text, color, size);
    const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.renderOrder = 20;
    s.scale.set(height * aspect, height, 1);
    s.position.copy(pos);
    this.scene.add(s);
    const y0 = pos.y;
    this.items.push({
      obj: s, age: 0, life,
      update: (dt, k) => {
        const pop = k < 0.15 ? ease.outBack(k / 0.15) : 1;
        s.scale.set(height * aspect * pop, height * pop, 1);
        s.position.y = y0 + ease.out(k) * rise;
        mat.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      },
    });
  }

  /** Confeti cayendo sobre `center` durante `life` segundos. */
  confetti(center, { count: count0 = 260, life = 6, radius = 6, height = 9 } = {}) {
    const count = Math.max(20, Math.round(count0 * (this.particleScale ?? 1)));
    const geo = new THREE.PlaneGeometry(0.14, 0.22);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true });
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.frustumCulled = false;
    const data = [];
    const c = new THREE.Color();
    const palette = [0xff4d6d, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xb388ff, 0xffffff, 0xff9f1c];
    for (let i = 0; i < count; i++) {
      data.push({
        p: new THREE.Vector3(center.x + (Math.random() - 0.5) * radius * 2, center.y + height * (0.5 + Math.random()), center.z + (Math.random() - 0.5) * radius * 2),
        v: new THREE.Vector3((Math.random() - 0.5) * 1.5, -(1 + Math.random() * 1.5), (Math.random() - 0.5) * 1.5),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        w: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        ph: Math.random() * 6,
      });
      im.setColorAt(i, c.set(palette[i % palette.length]));
    }
    this.scene.add(im);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    this.items.push({
      obj: im, age: 0, life,
      update: (dt, k) => {
        const t = k * life;
        for (let i = 0; i < count; i++) {
          const d = data[i];
          d.p.addScaledVector(d.v, dt);
          d.p.x += Math.sin(t * 2 + d.ph) * dt * 0.8;
          if (d.p.y < center.y) d.p.y = center.y + height * 0.9; // recicla
          d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
          m4.compose(d.p, q.setFromEuler(d.r), one);
          im.setMatrixAt(i, m4);
        }
        im.instanceMatrix.needsUpdate = true;
        mat.opacity = k > 0.85 ? 1 - (k - 0.85) / 0.15 : 1;
      },
    });
  }

  /** Fuego artificial: estela que sube y estalla. */
  firework(pos, color) {
    const start = pos.clone();
    const top = pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 6 + Math.random() * 3, (Math.random() - 0.5) * 2));
    const trail = this.burst({ pos: start, count: 1, speed: 0, size: 0.4, life: 0.7, gravity: 0, colors: [0xfff3c4] });
    const tp = trail.geometry.attributes.position;
    this.items.push({
      obj: new THREE.Object3D(), age: 0, life: 0.7,
      update: (dt, k) => {
        const p = start.clone().lerp(top, ease.out(k));
        tp.setXYZ(0, p.x, p.y, p.z); tp.needsUpdate = true;
        if (k >= 0.999 || this._fwDone) return;
      },
    });
    setTimeout(() => {
      const hue = color ?? new THREE.Color().setHSL(Math.random(), 0.9, 0.6).getHex();
      this.burst({ pos: top, count: 140, speed: 6, size: 0.3, life: 1.6, gravity: 2.5, drag: 0.95, colors: [hue, 0xffffff] });
    }, 700);
  }

  /** Objeto con update arbitrario y vida limitada. */
  custom(obj, life, update) {
    this.scene.add(obj);
    this.items.push({ obj, age: 0, life, update });
  }
}
