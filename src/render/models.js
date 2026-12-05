// Modelos low-poly generados por código: peón, cuerno dorado, suministros, decoración.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, woodTexture } from './textures.js';

// ---------- Peón ----------
let pawnGeo = null;
function getPawnGeometry() {
  if (pawnGeo) return pawnGeo;
  const prof = [
    [0, 0], [0.3, 0], [0.31, 0.05], [0.27, 0.1], [0.2, 0.14], [0.15, 0.22],
    [0.115, 0.4], [0.105, 0.5], [0.2, 0.54], [0.2, 0.59], [0.09, 0.62], [0, 0.62],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.LatheGeometry(prof, 10);
  const head = new THREE.IcosahedronGeometry(0.17, 1);
  head.translate(0, 0.77, 0);
  const base = new THREE.CylinderGeometry(0.33, 0.34, 0.05, 20);
  base.translate(0, 0.025, 0);
  pawnGeo = { body, head, base };
  return pawnGeo;
}

/**
 * Peón: group (raíz en la base). Devuelve { group, body, materials }.
 * body: subgrupo con pivote en la base (para squash / caída).
 */
export function makePawn(color) {
  const g = getPawnGeometry();
  const col = new THREE.Color(color);
  const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.42, metalness: 0.08, flatShading: true });
  const baseMat = new THREE.MeshStandardMaterial({
    color: col.clone().multiplyScalar(0.55), roughness: 0.5, metalness: 0.3,
  });
  const body = new THREE.Group();
  for (const [geo, m] of [[g.body, mat], [g.head, mat], [g.base, baseMat]]) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    body.add(mesh);
  }
  const group = new THREE.Group();
  group.add(body);
  return { group, body, materials: [mat, baseMat], mainMat: mat };
}

// ---------- Cuerno dorado ----------
function hornGeometry(curve, { tubular = 110, radial = 30, r0 = 1.0, r1 = 0.05, scale = 1 } = {}) {
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos = [], uv = [], idx = [];
  const P = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    curve.getPointAt(t, P);
    const N = frames.normals[i], B = frames.binormals[i];
    const base = r1 + (r0 - r1) * Math.pow(1 - t, 1.35);
    const band = 1 + 0.06 * Math.pow(Math.max(0, Math.sin(t * Math.PI * 11)), 12);
    const lip = t < 0.03 ? 1 + (0.03 - t) * 3 : 1;
    const r = base * band * lip * scale;
    for (let j = 0; j <= radial; j++) {
      const v = (j / radial) * Math.PI * 2;
      d.copy(N).multiplyScalar(Math.cos(v)).addScaledVector(B, Math.sin(v));
      pos.push(P.x + d.x * r, P.y + d.y * r, P.z + d.z * r);
      uv.push(j / radial, t);
    }
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function makeCornucopiaHorn() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.75, 1.0, 0),
    new THREE.Vector3(0.75, 0.82, 0.08),
    new THREE.Vector3(-0.3, 0.64, 0.05),
    new THREE.Vector3(-1.2, 0.66, -0.12),
    new THREE.Vector3(-1.85, 1.1, -0.2),
    new THREE.Vector3(-2.0, 1.85, -0.08),
    new THREE.Vector3(-1.65, 2.5, 0.15),
    new THREE.Vector3(-1.1, 2.7, 0.3),
    new THREE.Vector3(-0.75, 2.5, 0.38),
  ], false, 'catmullrom', 0.5);
  const group = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xf5b93c, metalness: 0.85, roughness: 0.28, envMapIntensity: 1.5, emissive: 0x3a2200, emissiveIntensity: 0.4 });
  const inner = new THREE.MeshStandardMaterial({ color: 0x5c3d0d, metalness: 0.4, roughness: 0.6, side: THREE.BackSide });
  const outer = new THREE.Mesh(hornGeometry(curve), gold);
  outer.castShadow = true;
  outer.receiveShadow = true;
  const inn = new THREE.Mesh(hornGeometry(curve, { scale: 0.94 }), inner);
  group.add(outer, inn);
  // Borde de la boca
  const P0 = curve.getPointAt(0), T0 = curve.getTangentAt(0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.07, 10, 40), gold);
  rim.position.copy(P0);
  rim.lookAt(P0.clone().add(T0));
  rim.castShadow = true;
  group.add(rim);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), gold);
  tip.position.copy(curve.getPointAt(1));
  group.add(tip);
  group.userData.mouth = P0.clone();
  group.userData.goldMat = gold;
  return group;
}

// ---------- Suministros ----------
const M = {};
function mats() {
  if (M.steel) return M;
  M.steel = new THREE.MeshStandardMaterial({ color: 0xd8dee6, metalness: 0.9, roughness: 0.25 });
  M.wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 });
  M.gold = new THREE.MeshStandardMaterial({ color: 0xe9b53b, metalness: 0.9, roughness: 0.3 });
  M.white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
  M.red = new THREE.MeshStandardMaterial({ color: 0xd32f2f, roughness: 0.5 });
  M.string = new THREE.MeshBasicMaterial({ color: 0xeeeeee });
  M.crate = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.85 });
  M.barrel = new THREE.MeshStandardMaterial({ color: 0x7a4f27, roughness: 0.8 });
  M.hoop = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, metalness: 0.7, roughness: 0.4 });
  M.sack = new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 1, flatShading: true });
  return M;
}

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}
function cyl(r, h, m, seg = 8) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m);
  mesh.castShadow = true;
  return mesh;
}

/** Objeto 3D de suministro (1..6), tumbado, centrado en el origen, longitud ~0.6. */
export function makeSupplyItem(id) {
  const m = mats();
  const g = new THREE.Group();
  switch (id) {
    case 1: { // cuchillo
      g.add(box(0.3, 0.02, 0.07, m.steel, 0.1, 0.03, 0));
      g.add(box(0.16, 0.05, 0.06, m.wood, -0.12, 0.03, 0));
      break;
    }
    case 2: { // hacha
      const h = cyl(0.025, 0.6, m.wood); h.rotation.z = Math.PI / 2; h.position.y = 0.03; g.add(h);
      g.add(box(0.1, 0.03, 0.2, m.steel, 0.24, 0.04, 0.07));
      break;
    }
    case 3: { // lanza
      const s = cyl(0.02, 0.85, m.wood); s.rotation.z = Math.PI / 2; s.position.y = 0.03; g.add(s);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 6), m.steel);
      tip.rotation.z = -Math.PI / 2; tip.position.set(0.5, 0.03, 0); tip.castShadow = true; g.add(tip);
      break;
    }
    case 4: { // arco
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.022, 6, 18, Math.PI * 0.8), m.wood);
      bow.rotation.x = -Math.PI / 2; bow.rotation.z = Math.PI * 0.6; bow.position.y = 0.03; bow.castShadow = true;
      g.add(bow);
      const str = box(0.005, 0.005, 0.57, m.string, -0.09, 0.03, 0);
      g.add(str);
      break;
    }
    case 5: { // botiquín
      g.add(box(0.34, 0.2, 0.24, m.white, 0, 0.1, 0));
      g.add(box(0.06, 0.202, 0.16, m.red, 0, 0.1, 0));
      g.add(box(0.2, 0.202, 0.06, m.red, 0, 0.1, 0));
      g.add(box(0.12, 0.03, 0.03, m.hoop, 0, 0.215, 0));
      break;
    }
    case 6: { // espada
      g.add(box(0.55, 0.025, 0.07, m.steel, 0.12, 0.035, 0));
      g.add(box(0.04, 0.04, 0.24, m.gold, -0.17, 0.035, 0));
      g.add(box(0.14, 0.04, 0.04, m.wood, -0.26, 0.035, 0));
      break;
    }
    default:
      g.add(box(0.2, 0.2, 0.2, m.white, 0, 0.1, 0));
  }
  return g;
}

export function makeCrate(s = 0.5) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mats().crate);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.position.y = s / 2;
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

export function makeBarrel() {
  const m = mats();
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(0.22, 0.22, 0.56, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const k = 1 + 0.12 * (1 - Math.pow(y / 0.28, 2));
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const b = new THREE.Mesh(geo, m.barrel);
  b.position.y = 0.28;
  b.castShadow = b.receiveShadow = true;
  g.add(b);
  for (const y of [0.1, 0.46]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.012, 4, 16), m.hoop);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y;
    g.add(hoop);
  }
  return g;
}

export function makeSack() {
  const geo = new THREE.IcosahedronGeometry(0.24, 1);
  geo.scale(1, 0.75, 1);
  const m = new THREE.Mesh(geo, mats().sack);
  m.position.y = 0.16;
  m.castShadow = m.receiveShadow = true;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// ---------- Decoración exterior ----------
export function makeTrees(count, rMin, rMax, seed = 3) {
  const r = rng(seed);
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const pine = mergeGeometries([
    new THREE.ConeGeometry(1.1, 1.6, 7).translate(0, 1.5, 0),
    new THREE.ConeGeometry(0.85, 1.4, 7).translate(0, 2.2, 0),
    new THREE.ConeGeometry(0.55, 1.1, 7).translate(0, 2.85, 0),
  ]);
  const round = new THREE.IcosahedronGeometry(1.1, 0).translate(0, 1.9, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const pines = new THREE.InstancedMesh(pine, leafMat, count);
  const rounds = new THREE.InstancedMesh(round, leafMat, count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const c = new THREE.Color();
  let np = 0, nr = 0;
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const rad = rMin + Math.pow(r(), 0.8) * (rMax - rMin);
    const sc = 0.7 + r() * 0.8;
    p.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
    s.set(sc, sc * (0.9 + r() * 0.3), sc);
    m4.compose(p, q, s);
    trunks.setMatrixAt(i, m4);
    if (r() < 0.6) {
      pines.setMatrixAt(np, m4);
      c.setHSL(0.3 + r() * 0.06, 0.45 + r() * 0.15, 0.22 + r() * 0.1);
      pines.setColorAt(np++, c);
    } else {
      rounds.setMatrixAt(nr, m4);
      c.setHSL(0.22 + r() * 0.1, 0.45 + r() * 0.2, 0.3 + r() * 0.12);
      rounds.setColorAt(nr++, c);
    }
  }
  for (let i = np; i < count; i++) pines.setMatrixAt(i, zero);
  for (let i = nr; i < count; i++) rounds.setMatrixAt(i, zero);
  pines.count = np;
  rounds.count = nr;
  const g = new THREE.Group();
  for (const im of [trunks, pines, rounds]) {
    im.castShadow = true;
    im.receiveShadow = true;
    g.add(im);
  }
  return g;
}

export function makeRocks(count, rMin, rMax, seed = 11) {
  const r = rng(seed);
  const geo = new THREE.DodecahedronGeometry(0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const im = new THREE.InstancedMesh(geo, mat, count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const e = new THREE.Euler(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const rad = rMin + r() * (rMax - rMin);
    const sc = 0.4 + r() * 1.3;
    p.set(Math.cos(a) * rad, sc * 0.15, Math.sin(a) * rad);
    q.setFromEuler(e.set(r() * 3, r() * 3, r() * 3));
    s.set(sc * (1 + r() * 0.5), sc * 0.7, sc);
    m4.compose(p, q, s);
    im.setMatrixAt(i, m4);
    const l = 0.45 + r() * 0.15;
    im.setColorAt(i, c.setRGB(l, l * 0.98, l * 0.95));
  }
  im.castShadow = im.receiveShadow = true;
  return im;
}

export function makeMountains(count, rMin, rMax, seed = 21) {
  const r = rng(seed);
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, vertexColors: true });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.2;
    const rad = rMin + r() * (rMax - rMin);
    const h = 18 + r() * 30;
    const geo = new THREE.ConeGeometry(14 + r() * 14, h, 6 + ((r() * 3) | 0), 3);
    const pos = geo.attributes.position;
    const colors = [];
    const c = new THREE.Color();
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k);
      if (y < h / 2 - 0.01 && y > -h / 2 + 0.01) {
        pos.setX(k, pos.getX(k) * (0.85 + r() * 0.3));
        pos.setZ(k, pos.getZ(k) * (0.85 + r() * 0.3));
      }
      const t = (y + h / 2) / h;
      if (t > 0.78) c.set(0xf2f4f7);
      else if (t > 0.4) c.set(0x6f7a72);
      else c.set(0x4f6e45);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(Math.cos(a) * rad, h / 2 - 2, Math.sin(a) * rad);
    m.rotation.y = r() * 6;
    g.add(m);
  }
  return g;
}

/** Antorcha: devuelve { group, flame, light? } (luz opcional). */
export function makeTorch(withLight) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.4, 6), mats().wood);
  pole.position.y = 0.7;
  pole.castShadow = true;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.09, 0.2, 8), mats().hoop);
  cup.position.y = 1.45;
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa531, transparent: true, opacity: 0.95, depthWrite: false });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.45, 7), flameMat);
  flame.position.y = 1.75;
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.25, 6), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
  core.position.y = -0.08;
  flame.add(core);
  g.add(pole, cup, flame);
  let light = null;
  if (withLight) {
    light = new THREE.PointLight(0xff9a3c, 0, 22, 1.4);
    light.position.y = 1.9;
    g.add(light);
  }
  return { group: g, flame, light };
}
