// Tablero 3D de "Arena de la Cornucopia" (three.js).
// API (ver SPEC.md): createBoard3D(container) -> { setState, playEvents, highlightMoves, focusPlayer, dispose, ... }
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  zoneTexture, waterTexture, labelTexture, iconTexture, textTexture, dotTexture, rng,
} from './textures.js';
import {
  makePawn, makeCornucopiaHorn, makeSupplyItem, makeCrate, makeBarrel, makeSack,
  makeTrees, makeRocks, makeMountains, makeTorch,
} from './models.js';
import { Tweens, FX, ease } from './fx.js';

// ---------- Geometría del tablero ----------
export const RINGS = 15;
export const SECTORS = 24;
export const START_RING = 5;
const R0 = 4.2;            // radio de la cornucopia
const W = 1.15;            // ancho de cada anillo
const TOP = 0.3;           // altura de la cara superior de las casillas
const STEP = (Math.PI * 2) / SECTORS;
const OUTER = R0 + RINGS * W;
const WALL_IN = OUTER + 0.08, WALL_OUT = WALL_IN + 0.95, WALL_H = 0.55;
const MOAT_OUT = WALL_OUT + 3.2;
const CORN_SLOT_R = 3.25;
const PIECE_SCALE = 1.2;

const SUPPLY_INFO = {
  1: { name: 'Cuchillo', icon: 'knife', weapon: true },
  2: { name: 'Hacha', icon: 'axe', weapon: true },
  3: { name: 'Lanza', icon: 'spear', weapon: true },
  4: { name: 'Arco', icon: 'bow', weapon: true },
  5: { name: 'Botiquín', icon: 'medkit', weapon: false },
  6: { name: 'Espada', icon: 'sword', weapon: true },
};

function zoneOf(ring) {
  if (ring <= 4) return 'meadow';
  if (ring === START_RING) return 'start';
  if (ring <= 9) return 'forest';
  if (ring <= 12) return 'hills';
  return 'rock';
}

/** Ángulo central (en el plano XZ: x=cos, z=sin) del sector. Sector 0 al "norte" (−z), crece en sentido horario visto desde arriba. */
function sectorAngle(s) { return -Math.PI / 2 + (s + 0.5) * STEP; }

/** Normaliza una celda ({ring,sector} | "r:s" | "0") a { ring, sector, key }. */
function normCell(c) {
  if (c == null) return null;
  if (typeof c === 'string' || typeof c === 'number') {
    const str = String(c);
    if (str === '0') return { ring: 0, sector: null, key: '0' };
    const [r, s] = str.split(':').map(Number);
    return normCell({ ring: r, sector: s });
  }
  const ring = Number(c.ring);
  if (!ring || c.sector == null) return { ring: 0, sector: null, key: '0' };
  const sector = ((Number(c.sector) % SECTORS) + SECTORS) % SECTORS;
  return { ring, sector, key: `${ring}:${sector}` };
}

function cellCenter(cell, out = new THREE.Vector3()) {
  if (!cell || cell.ring === 0) return out.set(0, TOP, 0);
  const r = R0 + (cell.ring - 0.5) * W, a = sectorAngle(cell.sector);
  return out.set(Math.cos(a) * r, TOP, Math.sin(a) * r);
}

function sectorShape(rIn, rOut, a0, a1, segs) {
  const s = new THREE.Shape();
  s.moveTo(Math.cos(a0) * rIn, Math.sin(a0) * rIn);
  s.lineTo(Math.cos(a0) * rOut, Math.sin(a0) * rOut);
  for (let i = 1; i <= segs; i++) { const a = a0 + (a1 - a0) * (i / segs); s.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut); }
  s.lineTo(Math.cos(a1) * rIn, Math.sin(a1) * rIn);
  for (let i = segs - 1; i >= 0; i--) { const a = a0 + (a1 - a0) * (i / segs); s.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn); }
  return s;
}

const GAP = 0.07, BEVEL = 0.035, DEPTH = 0.2;
function cellShape(ring, sector, extraInset = 0) {
  const rIn = R0 + (ring - 1) * W + GAP / 2 + BEVEL + extraInset;
  const rOut = R0 + ring * W - GAP / 2 - BEVEL - extraInset;
  const rMid = (rIn + rOut) / 2;
  const da = (GAP / 2 + BEVEL + extraInset) / rMid;
  const a0 = -Math.PI / 2 + sector * STEP + da;
  const a1 = -Math.PI / 2 + (sector + 1) * STEP - da;
  const segs = Math.max(3, Math.ceil(rOut * (a1 - a0) * 2.2));
  return sectorShape(rIn, rOut, a0, a1, segs);
}

// Forma plana (cara superior) para resaltados, ya orientada en XZ a la altura y.
function topFaceGeometry(key, y, inset = 0.02, frame = false) {
  let geo;
  if (key === '0') {
    geo = frame ? new THREE.RingGeometry(R0 - 0.34, R0 - 0.16, 64, 1) : new THREE.RingGeometry(2.35, R0 - 0.18, 48, 1);
  } else {
    const c = normCell(key);
    const shape = cellShape(c.ring, c.sector, inset - BEVEL * 0.6);
    if (frame) {
      const inner = cellShape(c.ring, c.sector, inset - BEVEL * 0.6 + 0.13);
      shape.holes.push(new THREE.Path(inner.getPoints().reverse()));
    }
    geo = new THREE.ShapeGeometry(shape);
  }
  geo.rotateX(Math.PI / 2);
  geo.translate(0, y, 0);
  return geo;
}

// ---------- Fábrica principal ----------
export function createBoard3D(container, options = {}) {
  const assetBase = options.assetBase ?? '';
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const mobile = coarse || Math.min(window.innerWidth, window.innerHeight) < 600;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvasEl = renderer.domElement;
  canvasEl.style.display = 'block';
  canvasEl.style.width = '100%';
  canvasEl.style.height = '100%';
  canvasEl.style.touchAction = 'none';
  canvasEl.style.outline = 'none';
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.appendChild(canvasEl);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 900);
  const HOME_BASE = new THREE.Vector3(0, 33, 31);
  const HOME_POS = HOME_BASE.clone();
  let userMovedCamera = false;
  camera.position.copy(HOME_POS);

  const controls = new OrbitControls(camera, canvasEl);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 7;
  controls.maxDistance = 110;
  controls.maxPolarAngle = 1.38;
  controls.screenSpacePanning = false;
  controls.target.set(0, 0, 0);
  controls.update();

  let disposed = false;
  const tweens = new Tweens();
  const fx = new FX(scene);
  const disposables = [];

  // ---------- Entorno (reflejos para el oro) ----------
  const pmrem = new THREE.PMREMGenerator(renderer);
  {
    const envScene = new THREE.Scene();
    const sg = new THREE.SphereGeometry(10, 32, 16);
    const cols = [];
    const p = sg.attributes.position;
    const top = new THREE.Color(0x9cc8ff), hor = new THREE.Color(0xfff0d0), bot = new THREE.Color(0x4a5a30), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 10;
      if (y > 0) c.lerpColors(hor, top, Math.pow(y, 0.5)); else c.lerpColors(hor, bot, Math.min(1, -y * 3));
      cols.push(c.r, c.g, c.b);
    }
    sg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    envScene.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 12, 9) }));
    lamp.position.set(5, 7, 4);
    envScene.add(lamp);
    const lamp2 = lamp.clone(); lamp2.scale.setScalar(0.7); lamp2.position.set(-6, 3, -5); envScene.add(lamp2);
    scene.environment = pmrem.fromScene(envScene, 0.03).texture;
    envScene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  }

  // ---------- Cielo, luces ----------
  const skyUniforms = {
    top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
    dayTex: { value: null }, nightTex: { value: null }, useTex: { value: 0 }, mixK: { value: 0 },
    // Desplazamiento vertical (en v) para que el horizonte de cada panorama quede algo por encima del tablero.
    dayOff: { value: 0.04 }, nightOff: { value: 0.16 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(450, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: skyUniforms,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;
        uniform sampler2D dayTex; uniform sampler2D nightTex; uniform float useTex; uniform float mixK; uniform float dayOff; uniform float nightOff;
        void main(){ vec3 d = normalize(vP); float h = d.y;
        vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h*1.4,0.0,1.0), 0.7)) : mix(mid, bottom, clamp(-h*5.0,0.0,1.0));
        if (useTex > 0.5) {
          float u = atan(d.z, d.x) * 0.1591549 + 0.5;
          float e = asin(clamp(h, -1.0, 1.0)) * 0.3183099;
          vec3 a = texture2D(dayTex, vec2(u, clamp(0.5 + e - dayOff, 0.002, 0.998))).rgb;
          vec3 b = texture2D(nightTex, vec2(u, clamp(0.5 + e - nightOff, 0.002, 0.998))).rgb;
          c = mix(a, b, mixK);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        }`,
    }),
  );
  sky.renderOrder = -10;
  scene.add(sky);
  let skyTextured = false;

  // Estrellas
  const starMat = new THREE.PointsMaterial({ size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false, map: fx.dot, color: 0xffffff });
  {
    const r = rng(42), n = 1400, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = r() * Math.PI * 2, y = 0.08 + r() * 0.92, rr = Math.sqrt(1 - y * y);
      arr.set([Math.cos(th) * rr * 400, y * 400, Math.sin(th) * rr * 400], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const stars = new THREE.Points(g, starMat);
    stars.renderOrder = -9;
    scene.add(stars);
  }
  function discTexture(inner, outer) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, inner); gr.addColorStop(0.35, inner); gr.addColorStop(0.42, outer); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTexture('#fffbe8', 'rgba(255,220,150,0.35)'), fog: false, depthWrite: false, transparent: true }));
  sunSprite.scale.setScalar(70);
  const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTexture('#e8eeff', 'rgba(160,180,255,0.25)'), fog: false, depthWrite: false, transparent: true, opacity: 0 }));
  moonSprite.scale.setScalar(55);
  scene.add(sunSprite, moonSprite);

  scene.fog = new THREE.Fog(0xcfe6f2, 70, 230);

  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x5d7a3a, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 160 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const hornLight = new THREE.PointLight(0xffc560, 0, 10, 1.8);
  hornLight.position.set(1.5, 3.5, 2.5);
  scene.add(hornLight);

  const DAY = {
    top: new THREE.Color(0x3d86d6), mid: new THREE.Color(0xc4e3f7), bottom: new THREE.Color(0x7a9a6a),
    fog: new THREE.Color(0xc9e1ee), fogNear: 55, fogFar: 190,
    light: new THREE.Color(0xfff1d8), lightI: 2.9, lightPos: new THREE.Vector3(14, 46, -32),
    hemiSky: new THREE.Color(0xd3e9ff), hemiGround: new THREE.Color(0x5d7a3a), hemiI: 1.05, env: 0.9, exposure: 1.0,
  };
  const NIGHT = {
    top: new THREE.Color(0x02040f), mid: new THREE.Color(0x15204a), bottom: new THREE.Color(0x05070d),
    fog: new THREE.Color(0x0d1530), fogNear: 40, fogFar: 160,
    light: new THREE.Color(0x8fa8ff), lightI: 0.55, lightPos: new THREE.Vector3(26, 40, 28),
    hemiSky: new THREE.Color(0x3a4a90), hemiGround: new THREE.Color(0x0a0d18), hemiI: 0.22, env: 0.1, exposure: 0.85,
  };
  let nightK = 0;
  let fogScale = 1;
  const tmpV = new THREE.Vector3();
  function applyNight(k) {
    nightK = k;
    skyUniforms.top.value.lerpColors(DAY.top, NIGHT.top, k);
    skyUniforms.mid.value.lerpColors(DAY.mid, NIGHT.mid, k);
    skyUniforms.bottom.value.lerpColors(DAY.bottom, NIGHT.bottom, k);
    scene.fog.color.lerpColors(DAY.fog, NIGHT.fog, k);
    scene.fog.near = THREE.MathUtils.lerp(DAY.fogNear, NIGHT.fogNear, k) * fogScale;
    scene.fog.far = THREE.MathUtils.lerp(DAY.fogFar, NIGHT.fogFar, k) * fogScale;
    sun.color.lerpColors(DAY.light, NIGHT.light, k);
    // El sol baja y la luna sube: intensidad mínima a mitad de transición.
    sun.intensity = k < 0.5 ? DAY.lightI * (1 - k * 2) + 0.15 : NIGHT.lightI * (k * 2 - 1) + 0.15;
    sun.position.copy(k < 0.5 ? DAY.lightPos : NIGHT.lightPos);
    hemi.color.lerpColors(DAY.hemiSky, NIGHT.hemiSky, k);
    hemi.groundColor.lerpColors(DAY.hemiGround, NIGHT.hemiGround, k);
    hemi.intensity = THREE.MathUtils.lerp(DAY.hemiI, NIGHT.hemiI, k);
    scene.environmentIntensity = THREE.MathUtils.lerp(DAY.env, NIGHT.env, k);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(DAY.exposure, NIGHT.exposure, k);
    skyUniforms.mixK.value = k;
    starMat.opacity = skyTextured ? 0 : Math.max(0, k * 1.3 - 0.3);
    sunSprite.position.copy(tmpV.copy(DAY.lightPos).normalize().multiplyScalar(400)).y -= k * 160;
    moonSprite.position.copy(tmpV.copy(NIGHT.lightPos).normalize().multiplyScalar(400)).y -= (1 - k) * 160;
    sunSprite.material.opacity = skyTextured ? 0 : 1 - k;
    moonSprite.material.opacity = skyTextured ? 0 : k;
    hornLight.intensity = k * 30;
    for (const t of torches) {
      t.flame.visible = k > 0.02;
      t.flame.scale.setScalar(Math.max(0.01, k));
    }
  }

  // ---------- Suelo exterior, muro, foso, decoración ----------
  const texGround = zoneTexture('ground');
  texGround.repeat.set(70, 70);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 64), new THREE.MeshStandardMaterial({ map: texGround, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Base oscura bajo las casillas (se ve por las juntas)
  const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(OUTER + 0.1, OUTER + 0.1, 0.1, 96), new THREE.MeshStandardMaterial({ color: 0x2b2216, roughness: 1 }));
  baseDisc.position.y = 0.05;
  baseDisc.receiveShadow = true;
  scene.add(baseDisc);

  // Muro de piedra
  const texStone = zoneTexture('stone');
  {
    const prof = [[WALL_IN, 0], [WALL_IN, WALL_H - 0.05], [WALL_IN + 0.06, WALL_H], [WALL_OUT - 0.06, WALL_H], [WALL_OUT, WALL_H - 0.05], [WALL_OUT + 0.15, 0]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    const wallGeo = new THREE.LatheGeometry(prof, 120);
    // UV en coordenadas de mundo para que la piedra no se estire
    const p = wallGeo.attributes.position, uv = wallGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
      const a = Math.atan2(z, x);
      uv.setXY(i, a * OUTER * 0.35, (y + Math.hypot(x, z)) * 0.35);
    }
    const wall = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ map: texStone, roughness: 0.9 }));
    wall.castShadow = wall.receiveShadow = true;
    scene.add(wall);
  }
  // Números de sector (1..24) sobre el muro
  const numberGroup = new THREE.Group();
  for (let s = 0; s < SECTORS; s++) {
    const { texture, aspect } = textTexture(String(s + 1), '#ffd76a', 72);
    const h = 0.8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * aspect, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
    const a = sectorAngle(s), r = (WALL_IN + WALL_OUT) / 2;
    m.position.set(Math.cos(a) * r, WALL_H + 0.01, Math.sin(a) * r);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -a - Math.PI / 2;
    numberGroup.add(m);
  }
  scene.add(numberGroup);

  // Foso de agua
  const texWater = waterTexture();
  texWater.repeat.set(12, 12);
  const water = new THREE.Mesh(
    new THREE.RingGeometry(WALL_OUT + 0.1, MOAT_OUT, 128, 1),
    new THREE.MeshStandardMaterial({ map: texWater, color: 0xbfe6ff, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.92 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.06;
  water.receiveShadow = true;
  // UV planas de mundo
  {
    const p = water.geometry.attributes.position, uv = water.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 40, p.getY(i) / 40);
  }
  scene.add(water);
  // orilla
  const bank = new THREE.Mesh(new THREE.RingGeometry(MOAT_OUT - 0.1, MOAT_OUT + 0.5, 128, 1), new THREE.MeshStandardMaterial({ color: 0xb59b6a, roughness: 1 }));
  bank.rotation.x = -Math.PI / 2; bank.position.y = 0.03; bank.receiveShadow = true;
  scene.add(bank);

  const trees = makeTrees(mobile ? 160 : 260, MOAT_OUT + 2, 75);
  scene.add(trees);
  scene.add(makeRocks(70, MOAT_OUT + 1, 60));
  const mountains = makeMountains(16, 150, 200);
  scene.add(mountains);

  // ---------- Panoramas del cielo (día / noche) con crossfade; fallback: cielo procedural ----------
  function avgColor(img, y0, y1) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 32;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, 64, 32);
    const d = g.getImageData(0, Math.floor(y0 * 32), 64, Math.max(1, Math.floor((y1 - y0) * 32))).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
    return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
  }
  {
    const loader = new THREE.TextureLoader();
    const load = (name) => new Promise((res, rej) => loader.load(assetBase + 'assets/sky/' + name, res, undefined, rej));
    Promise.all([load('dia-cielo.jpg'), load('noche-cielo.jpg')]).then(([dayT, nightT]) => {
      if (disposed) { dayT.dispose(); nightT.dispose(); return; }
      for (const t of [dayT, nightT]) {
        t.colorSpace = THREE.SRGBColorSpace;
        t.mapping = THREE.EquirectangularReflectionMapping;
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
        t.wrapS = THREE.RepeatWrapping;
        t.needsUpdate = true;
      }
      skyUniforms.dayTex.value = dayT;
      skyUniforms.nightTex.value = nightT;
      skyUniforms.useTex.value = 1;
      skyTextured = true;
      // La niebla toma el color de la franja bajo el horizonte de cada panorama para fundirse con ella.
      try {
        DAY.fog.copy(avgColor(dayT.image, 0.56, 0.7));
        NIGHT.fog.copy(avgColor(nightT.image, 0.68, 0.8));
      } catch (e) { /* canvas contaminado: se mantienen los colores por defecto */ }
      mountains.visible = false; // el panorama ya trae montañas
      applyNight(nightK);
    }).catch((err) => {
      console.warn('[board3d] No se pudo cargar el cielo panorámico; se usa el cielo procedural.', err?.message || err);
    });
  }

  // Antorchas sobre el muro
  const torches = [];
  for (let i = 0; i < 8; i++) {
    const t = makeTorch(i % 2 === 0);
    const a = -Math.PI / 2 + i * (Math.PI / 4);
    const r = (WALL_IN + WALL_OUT) / 2;
    t.group.position.set(Math.cos(a) * r, WALL_H, Math.sin(a) * r);
    t.phase = Math.random() * 10;
    torches.push(t);
    scene.add(t.group);
  }

  // ---------- Casillas ----------
  const zoneMats = {};
  for (const z of ['meadow', 'start', 'forest', 'hills', 'rock']) {
    const tex = zoneTexture(z);
    tex.repeat.set(0.33, 0.33);
    zoneMats[z] = new THREE.MeshStandardMaterial({
      map: tex, vertexColors: true, roughness: z === 'start' ? 0.7 : 0.92, metalness: 0,
      emissive: z === 'start' ? new THREE.Color(0x3a2a08) : new THREE.Color(0),
    });
  }
  {
    const byZone = {};
    const linePts = [];
    const r = rng(1234);
    for (let ring = 1; ring <= RINGS; ring++) {
      const zone = zoneOf(ring);
      for (let s = 0; s < SECTORS; s++) {
        const shape = cellShape(ring, s);
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: DEPTH, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 1, curveSegments: 1,
        });
        geo.rotateX(Math.PI / 2);
        geo.translate(0, TOP - BEVEL, 0);
        const n = geo.attributes.normal;
        const checker = (ring + s) % 2 === 0;
        const tint = (zone === 'start' ? (checker ? 1 : 0.86) : (checker ? 1 : 0.93)) * (0.95 + r() * 0.05);
        const cols = new Float32Array(n.count * 3);
        for (let i = 0; i < n.count; i++) {
          const k = n.getY(i) > 0.7 ? tint : tint * 0.6;
          cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = k;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        (byZone[zone] ||= []).push(geo);
        // contorno superior
        const pts = shape.getPoints();
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          linePts.push(a.x, TOP + 0.004, a.y, b.x, TOP + 0.004, b.y);
        }
      }
    }
    for (const [zone, geos] of Object.entries(byZone)) {
      const merged = mergeGeometries(geos);
      geos.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, zoneMats[zone]);
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x1d160c, transparent: true, opacity: 0.45 }));
    scene.add(lines);
  }
  // Anillo de inicio: borde dorado
  for (const rr of [R0 + (START_RING - 1) * W, R0 + START_RING * W]) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.045, 6, 160), new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 0.8, roughness: 0.35 }));
    m.rotation.x = Math.PI / 2;
    m.position.y = TOP + 0.01;
    scene.add(m);
  }

  const cellDecor = [];
  // Pequeña decoración en las casillas (matas y piedras en las esquinas)
  {
    const r = rng(99);
    const bushGeo = new THREE.ConeGeometry(0.11, 0.3, 6).translate(0, 0.15, 0);
    const pebbleGeo = new THREE.DodecahedronGeometry(0.08, 0);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 400);
    const pebbles = new THREE.InstancedMesh(pebbleGeo, bushMat, 300);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    let nb = 0, np = 0;
    for (let ring = 1; ring <= RINGS; ring++) {
      const zone = zoneOf(ring);
      if (zone === 'start') continue;
      for (let s = 0; s < SECTORS; s++) {
        const count = zone === 'forest' ? 2 : zone === 'rock' ? 1 : zone === 'hills' ? (r() < 0.5 ? 1 : 0) : 0;
        for (let k = 0; k < count; k++) {
          // Esquinas de la casilla (lejos del centro donde van las fichas)
          const ru = r() < 0.5 ? 0.13 : 0.87, au = r() < 0.5 ? 0.12 : 0.88;
          const rad = R0 + (ring - 1 + ru) * W, a = -Math.PI / 2 + (s + au) * STEP;
          p.set(Math.cos(a) * rad, TOP, Math.sin(a) * rad);
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6);
          const rocky = zone === 'rock' || zone === 'hills';
          const s0 = 0.7 + r() * 0.8;
          sc.set(s0, s0 * (rocky ? 0.6 : 1.1), s0);
          m4.compose(p, q, sc);
          if (rocky && np < 300) {
            pebbles.setMatrixAt(np, m4);
            const l = 0.3 + r() * 0.1;
            pebbles.setColorAt(np++, c.setRGB(l, l, l * 0.97));
          } else if (nb < 400) {
            bushes.setMatrixAt(nb, m4);
            c.setHSL(0.3 + r() * 0.05, 0.55, 0.16 + r() * 0.06);
            bushes.setColorAt(nb++, c);
          }
        }
      }
    }
    bushes.count = nb; pebbles.count = np;
    bushes.castShadow = pebbles.castShadow = true;
    scene.add(bushes, pebbles);
    cellDecor.push(bushes, pebbles);
  }

  // ---------- Cornucopia ----------
  const cornGroup = new THREE.Group();
  scene.add(cornGroup);
  {
    const texPlat = zoneTexture('platform');
    texPlat.repeat.set(0.4, 0.4);
    const platGeo = new THREE.CylinderGeometry(R0 - 0.08, R0 - 0.02, TOP - 0.02, 64);
    const p = platGeo.attributes.position, uv = platGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i) + p.getY(i));
    const plat = new THREE.Mesh(platGeo, new THREE.MeshStandardMaterial({ map: texPlat, roughness: 0.75 }));
    plat.position.y = (TOP - 0.02) / 2;
    plat.receiveShadow = true;
    cornGroup.add(plat);
    const inlay = new THREE.Mesh(new THREE.TorusGeometry(R0 - 0.35, 0.05, 6, 96), new THREE.MeshStandardMaterial({ color: 0xe9b53b, metalness: 0.9, roughness: 0.3 }));
    inlay.rotation.x = Math.PI / 2; inlay.position.y = TOP - 0.01;
    cornGroup.add(inlay);
    const inlay2 = inlay.clone(); inlay2.scale.setScalar(0.62); cornGroup.add(inlay2);
  }
  const horn = makeCornucopiaHorn();
  horn.position.y = TOP - 0.02;
  horn.position.x = -0.25;
  cornGroup.add(horn);

  // Cajas con suministros delante de la boca del cuerno
  const supplyAnchors = {};
  const supplyItems = {};
  const SUPPLY_ANGLES = [-50, -30, -10, 10, 30, 50];
  for (let i = 0; i < 6; i++) {
    const id = i + 1;
    const a = THREE.MathUtils.degToRad(SUPPLY_ANGLES[i]);
    const crate = makeCrate(0.46);
    crate.position.set(Math.cos(a) * 3.0, TOP - 0.02, Math.sin(a) * 3.0);
    crate.rotation.y = -a + (Math.random() - 0.5) * 0.3;
    cornGroup.add(crate);
    const item = makeSupplyItem(id);
    item.position.set(crate.position.x, TOP - 0.02 + 0.46, crate.position.z);
    item.rotation.y = -a + Math.PI / 2 + (i % 2 ? 0.4 : -0.4);
    item.scale.setScalar(id === 3 ? 0.75 : 1);
    cornGroup.add(item);
    supplyAnchors[id] = item.position.clone();
    supplyItems[id] = item;
  }
  // Decoración: barriles, sacos y cajas derramadas detrás/junto a la boca
  {
    const deco = [
      [makeBarrel(), 2.25, 0.9], [makeBarrel(), 2.5, -1.25], [makeSack(), 1.95, 1.45], [makeSack(), 2.25, -0.4],
      [makeCrate(0.4), 2.2, 0.25], [makeSack(), -0.6, 1.3], [makeBarrel(), -1.1, -1.25], [makeCrate(0.35), 0.5, -1.35],
    ];
    for (const [obj, x, z] of deco) {
      obj.position.set(x, TOP - 0.02, z);
      obj.rotation.y = Math.random() * 6;
      cornGroup.add(obj);
    }
  }

  // ---------- Fichas ----------
  const pieces = new Map();
  const order = [];
  const pieceRoot = new THREE.Group();
  scene.add(pieceRoot);
  const woundGeo = new THREE.RingGeometry(0.36, 0.48, 28);
  woundGeo.rotateX(-Math.PI / 2);
  const markerGeo = new THREE.TorusGeometry(0.44, 0.035, 6, 36);
  markerGeo.rotateX(Math.PI / 2);
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.95 });
  const turnMarker = new THREE.Group();
  {
    const ring = new THREE.Mesh(markerGeo, markerMat);
    ring.position.y = 0.03;
    turnMarker.add(ring);
    for (let i = 0; i < 3; i++) {
      const tri = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 3), markerMat);
      const a = (i / 3) * Math.PI * 2;
      tri.position.set(Math.cos(a) * 0.58, 0.04, Math.sin(a) * 0.58);
      tri.rotation.z = Math.PI / 2;
      tri.rotation.y = -a;
      turnMarker.add(tri);
    }
    turnMarker.visible = false;
    scene.add(turnMarker);
  }
  let currentId = null;

  function iconKinds(pc) {
    const k = [];
    if (pc.weapon != null && SUPPLY_INFO[pc.weapon]?.weapon) k.push(SUPPLY_INFO[pc.weapon].icon);
    if (pc.medicine > 0) k.push('medkit');
    if (pc.hidden) k.push('cave');
    return k;
  }
  const iconCache = {};
  const LABEL_H = 0.36; // altura base en mundo; se ajusta con la distancia a la cámara en cada frame
  function updateIcons(pc) {
    const sig = iconKinds(pc).join(',');
    if (sig === pc.iconSig) return;
    pc.iconSig = sig;
    setLabel(pc);
  }

  function setLabel(pc) {
    if (pc.label) { pc.group.remove(pc.label); pc.label.material.map.dispose(); pc.label.material.dispose(); }
    const kinds = iconKinds(pc);
    const imgs = kinds.map((k) => (iconCache[k] ||= iconTexture(k)).image);
    const { texture, aspect } = labelTexture(pc.name, pc.color, imgs);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, transparent: true }));
    sp.center.set(0.5, -0.1 - (pc.stackIndex || 0) * 1.3);
    sp.scale.set(LABEL_H * aspect, LABEL_H, 1);
    sp.position.y = 1.15;
    sp.renderOrder = 10;
    sp.material.opacity = Math.min(1, (pc.opacity ?? 1) * 1.6);
    pc.group.add(sp);
    pc.label = sp;
    pc.labelAspect = aspect;
    pc.iconPop = kinds.length ? 0 : 1;
  }

  function createPiece(p) {
    const color = p.color || '#cccccc';
    const pawn = makePawn(color);
    const pc = {
      id: p.id, name: p.name || String(p.id), color, group: pawn.group, body: pawn.body, mats: pawn.materials, mainMat: pawn.mainMat,
      cell: null, dead: false, wounded: false, weapon: null, medicine: 0, hidden: false, opacity: 1, scale: 1,
      iconSig: '', label: null, busy: false, stackIndex: 0, labelAspect: 1, iconPop: 1,
    };
    const wound = new THREE.Mesh(woundGeo, new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    wound.position.y = 0.03;
    wound.visible = false;
    pc.group.add(wound);
    pc.woundRing = wound;
    setLabel(pc);
    pieceRoot.add(pc.group);
    pieces.set(p.id, pc);
    order.push(p.id);
    return pc;
  }

  function removePiece(id) {
    const pc = pieces.get(id);
    if (!pc) return;
    pieceRoot.remove(pc.group);
    pc.group.traverse((o) => {
      if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
    pieces.delete(id);
    order.splice(order.indexOf(id), 1);
  }

  function setOpacity(pc, op) {
    pc.opacity = op;
    for (const m of pc.mats) { m.transparent = op < 0.999; m.opacity = op; m.depthWrite = op > 0.6; }
    if (pc.label) pc.label.material.opacity = Math.min(1, op * 1.6);
  }
  function baseOpacity(pc) { return pc.hidden ? 0.45 : 1; }

  // Posiciones de reposo de todas las fichas vivas (desplazadas si comparten casilla)
  function computeSlots() {
    const groups = new Map();
    for (const id of order) {
      const pc = pieces.get(id);
      if (!pc || pc.dead || !pc.cell) continue;
      if (!groups.has(pc.cell)) groups.set(pc.cell, []);
      groups.get(pc.cell).push(pc);
    }
    const slots = new Map();
    for (const [key, list] of groups) {
      const n = list.length;
      list.forEach((pc, i) => { pc.stackIndex = i; });
      if (key === '0') {
        // Alrededor del cuerno, evitando la zona de cajas (boca hacia +X)
        const arc = THREE.MathUtils.degToRad(250), start = THREE.MathUtils.degToRad(55);
        const spacing = Math.min(THREE.MathUtils.degToRad(34), arc / n);
        const center = THREE.MathUtils.degToRad(115);
        list.forEach((pc, i) => {
          let a = center + (i - (n - 1) / 2) * spacing;
          a = THREE.MathUtils.clamp(a, start, start + arc);
          slots.set(pc.id, { pos: new THREE.Vector3(Math.cos(a) * CORN_SLOT_R, TOP, Math.sin(a) * CORN_SLOT_R), scale: 1 });
        });
        continue;
      }
      const c = normCell(key);
      const center = cellCenter(c);
      if (n === 1) { slots.set(list[0].id, { pos: center, scale: 1 }); continue; }
      const a = sectorAngle(c.sector);
      const u = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), t = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const rr = n === 2 ? 0.27 : n <= 4 ? 0.3 : 0.4;
      const scale = n <= 3 ? 0.92 : n <= 5 ? 0.78 : 0.64;
      list.forEach((pc, i) => {
        const ang = (i / n) * Math.PI * 2 + (n === 2 ? Math.PI / 2 : Math.PI / 4);
        const pos = center.clone().addScaledVector(u, Math.cos(ang) * rr).addScaledVector(t, Math.sin(ang) * rr);
        slots.set(pc.id, { pos, scale });
      });
    }
    for (const v of slots.values()) v.scale *= PIECE_SCALE;
    return slots;
  }

  function relayout(animate = true, skipId = null) {
    const slots = computeSlots();
    const proms = [];
    for (const [id, s] of slots) {
      const pc = pieces.get(id);
      if (id === skipId) continue;
      pc.scale = s.scale;
      if (!animate) {
        pc.group.position.copy(s.pos);
        pc.group.scale.setScalar(s.scale);
        continue;
      }
      if (pc.group.position.distanceTo(s.pos) < 0.001 && Math.abs(pc.group.scale.x - s.scale) < 0.001) continue;
      const from = pc.group.position.clone(), s0 = pc.group.scale.x;
      proms.push(tweens.add(0.3, (k) => {
        pc.group.position.lerpVectors(from, s.pos, k);
        pc.group.scale.setScalar(THREE.MathUtils.lerp(s0, s.scale, k));
      }));
    }
    return Promise.all(proms);
  }

  // ---------- Resaltado de movimientos ----------
  const hlGroup = new THREE.Group();
  scene.add(hlGroup);
  const hlDestMat = new THREE.MeshBasicMaterial({ color: 0xffb300, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const hlHoverMat = new THREE.MeshBasicMaterial({ color: 0x5dffa0, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const hlPathMat = new THREE.MeshBasicMaterial({ color: 0x18b4ff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const hlFrameMat = new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const hlFrameHoverMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const beamGeo = new THREE.CylinderGeometry(0.34, 0.46, 2.4, 18, 1, true);
  beamGeo.translate(0, 1.2, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const beamSelMat = new THREE.MeshBasicMaterial({ color: 0x5dffa0, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const gemGeo = new THREE.OctahedronGeometry(0.26, 0);
  gemGeo.scale(1, 1.5, 1);
  const gemMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa800, emissiveIntensity: 0.9, metalness: 0.3, roughness: 0.3 });
  const faceGeoCache = new Map();
  function faceGeo(key, y, frame = false) {
    const k = key + '@' + y + (frame ? 'f' : '');
    if (!faceGeoCache.has(k)) faceGeoCache.set(k, topFaceGeometry(key, y, 0.02, frame));
    return faceGeoCache.get(k);
  }
  const emptyHl = () => ({ moves: [], onPick: null, onSelect: null, byKey: new Map(), destMeshes: new Map(), beams: new Map(), hoverKey: null, selKey: null, pathMeshes: [], label: null, gems: [], sig: '' });
  let hl = emptyHl();

  function clearPath() {
    for (const m of hl.pathMeshes) hlGroup.remove(m);
    hl.pathMeshes = [];
    if (hl.label) { hlGroup.remove(hl.label); hl.label.material.map.dispose(); hl.label.material.dispose(); hl.label = null; }
  }
  /** Muestra el camino hacia `key` (vista previa con el ratón o destino seleccionado con un toque). */
  function setHover(key) {
    if (key === hl.hoverKey) return;
    if (hl.hoverKey && hl.destMeshes.get(hl.hoverKey)) {
      const old = hl.destMeshes.get(hl.hoverKey);
      old.material = hlDestMat; old.userData.frame.material = hlFrameMat;
      const ob = hl.beams.get(hl.hoverKey); if (ob) ob.material = beamMat;
    }
    clearPath();
    hl.hoverKey = key;
    canvasEl.style.cursor = key ? 'pointer' : '';
    if (!key) return;
    const dm = hl.destMeshes.get(key);
    if (dm) { dm.material = hlHoverMat; dm.userData.frame.material = hlFrameHoverMat; }
    const bm = hl.beams.get(key); if (bm) bm.material = beamSelMat;
    const mv = hl.moves[hl.byKey.get(key)];
    if (!mv) return;
    for (const c of mv.path || []) {
      const nc = normCell(c);
      if (!nc || nc.key === key) continue;
      const m = new THREE.Mesh(faceGeo(nc.key, TOP + 0.015), hlPathMat);
      m.renderOrder = 2;
      hlGroup.add(m);
      hl.pathMeshes.push(m);
    }
    if (mv.label) {
      const { texture, aspect } = textTexture(String(mv.label), '#fff3c4', 44);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
      sp.center.set(0.5, 0);
      sp.scale.set(0.42 * aspect, 0.42, 1);
      const p = key === '0' ? new THREE.Vector3(0, TOP, 0) : cellCenter(normCell(key));
      sp.position.copy(p).add(new THREE.Vector3(0, key === '0' ? 3.4 : 2.6, 0));
      sp.renderOrder = 30;
      hlGroup.add(sp);
      hl.label = sp;
    }
  }

  /** Selecciona (o deselecciona con null) un destino por índice de movimiento, sin confirmar. */
  function selectMove(index, notify = false) {
    let key = null;
    if (index != null) for (const [k, i] of hl.byKey) if (i === index) key = k;
    hl.selKey = key;
    setHover(key);
    if (notify && hl.onSelect) hl.onSelect(key == null ? null : hl.byKey.get(key));
  }

  /**
   * Resalta los destinos clicables. onPick(index) confirma el movimiento.
   * opts: { onSelect(index|null) — un toque selecciona sin confirmar (la UI muestra «Mover aquí»),
   *         frame: { top, bottom } px ocupados por la interfaz (para encuadrar los destinos) | false }
   */
  function highlightMoves(moves, onPick, opts = {}) {
    const list = moves || [];
    const sig = list.map((m) => normCell(m.dest)?.key).join('|');
    if (sig && sig === hl.sig) { // mismos destinos: conserva selección y cámara
      hl.moves = list; hl.onPick = onPick || null; hl.onSelect = opts.onSelect || null;
      return;
    }
    setHover(null);
    for (const m of [...hlGroup.children]) hlGroup.remove(m);
    hl = emptyHl();
    hl.moves = list; hl.onPick = onPick || null; hl.onSelect = opts.onSelect || null; hl.sig = sig;
    hl.moves.forEach((mv, i) => {
      const d = normCell(mv.dest);
      if (!d || hl.byKey.has(d.key)) return;
      hl.byKey.set(d.key, i);
      const mesh = new THREE.Mesh(faceGeo(d.key, TOP + 0.02), hlDestMat);
      mesh.renderOrder = 3;
      const frame = new THREE.Mesh(faceGeo(d.key, TOP + 0.025, true), hlFrameMat);
      frame.renderOrder = 4;
      mesh.userData.frame = frame;
      hlGroup.add(mesh, frame);
      hl.destMeshes.set(d.key, mesh);
      const p = d.key === '0' ? new THREE.Vector3(2.0, TOP, 2.5) : cellCenter(d);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.copy(p);
      beam.renderOrder = 5;
      if (d.key === '0') beam.scale.set(2.2, 1.3, 2.2);
      hlGroup.add(beam);
      hl.beams.set(d.key, beam);
      const gem = new THREE.Mesh(gemGeo, gemMat);
      gem.position.copy(p).add(new THREE.Vector3(0, 1.25, 0));
      gem.userData.baseY = gem.position.y;
      gem.userData.phase = i * 0.7;
      hlGroup.add(gem);
      hl.gems.push(gem);
    });
    if (hl.byKey.size && opts.frame !== false) frameMoves(opts.frame || {});
  }

  /** Encuadra los destinos resaltados (y la ficha del jugador) para que se vean grandes y tocables. */
  let lastInsets = { top: 64, bottom: 0 };
  function frameMoves(insets = {}) {
    const pts = [];
    for (const k of hl.byKey.keys()) {
      if (k === '0') { pts.push(new THREE.Vector3(-R0 * 0.7, TOP, 0), new THREE.Vector3(R0 * 0.7, TOP, 0), new THREE.Vector3(0, TOP, -R0 * 0.7), new THREE.Vector3(0, TOP, R0 * 0.7)); }
      else pts.push(cellCenter(normCell(k)));
    }
    const me = currentId != null ? pieces.get(currentId) : null;
    if (me && !me.dead && me.group.visible) pts.push(me.group.position.clone().setY(TOP));
    return framePoints(pts, insets);
  }
  /** ¿Están todos los puntos dentro de la pantalla (con margen)? */
  function pointsVisible(pts, m = 0.85) {
    const v = new THREE.Vector3();
    const h = canvasEl.getBoundingClientRect().height || 1;
    const yTop = Math.min(m, 1 - (2 * (lastInsets.top + 100)) / h); // deja sitio a la barra superior y a los avisos
    const yBot = Math.max(-m, -1 + (2 * lastInsets.bottom) / h);
    return pts.every((p) => { v.copy(p).project(camera); return v.z < 1 && Math.abs(v.x) < m && v.y < yTop && v.y > yBot; });
  }
  /** Encuadra una lista de puntos del tablero en la zona libre de la pantalla (insets = px ocupados por la UI). */
  function framePoints(pts, insets = {}) {
    if (!pts.length) return Promise.resolve();
    lastInsets = { top: insets.top ?? 64, bottom: insets.bottom ?? 0 };
    const rect = canvasEl.getBoundingClientRect();
    const w = rect.width || 1, h = rect.height || 1;
    const top = Math.max(0, insets.top ?? 64), bottom = Math.max(0, insets.bottom ?? 0);
    const marg = Math.min(56, w * 0.09);
    const nx0 = -1 + (2 * marg) / w, nx1 = 1 - (2 * marg) / w;
    let ny1 = 1 - (2 * (top + 110)) / h, ny0 = -1 + (2 * (bottom + 26)) / h;
    if (ny1 - ny0 < 0.5) { const c = (ny1 + ny0) / 2; ny1 = c + 0.25; ny0 = c - 0.25; }
    // Dirección: la actual (acimut), algo más cenital para que las casillas sean fáciles de tocar.
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 1);
    dir.normalize();
    const minY = mobile ? 0.84 : 0.72;
    if (dir.y < minY) { const xz = Math.hypot(dir.x, dir.z) || 1; const hh = Math.sqrt(1 - minY * minY); dir.set(dir.x / xz * hh, minY, dir.z / xz * hh); }
    const cam = camera.clone();
    const center = new THREE.Vector3();
    for (const p of pts) center.add(p);
    center.multiplyScalar(1 / pts.length);
    const target = center.clone();
    const tmp = new THREE.Vector3();
    const bbox = (tgt, d) => {
      cam.position.copy(tgt).addScaledVector(dir, d);
      cam.lookAt(tgt);
      cam.updateMatrixWorld(true);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) {
        tmp.copy(p).project(cam);
        x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x); y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y);
      }
      return { x0, x1, y0, y1 };
    };
    const maxD = Math.max(HOME_POS.length() * 1.15, 20);
    let lo = 9, hi = maxD;
    const fits = (d) => { const b = bbox(target, d); return b.x1 - b.x0 <= (nx1 - nx0) * 0.92 && b.y1 - b.y0 <= (ny1 - ny0) * 0.92; };
    if (fits(lo)) hi = lo;
    else for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    const dist = hi;
    // Centra el encuadre en la zona libre de la pantalla (desplazando cámara y objetivo sobre el plano).
    const ground = (nx, ny, out) => {
      raycaster.setFromCamera(ndc.set(nx, ny), cam);
      return raycaster.ray.intersectPlane(plane, out);
    };
    for (let it = 0; it < 3; it++) {
      const b = bbox(target, dist);
      const gb = ground((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, new THREE.Vector3());
      const ga = ground((nx0 + nx1) / 2, (ny0 + ny1) / 2, new THREE.Vector3());
      if (!gb || !ga) break;
      target.add(gb.sub(ga).setY(0));
    }
    target.y = 0;
    const pos = target.clone().addScaledVector(dir, dist);
    return animateCamera(pos, target, 0.9);
  }

  // ---------- Objetivos atacables (paso de combate) ----------
  const tgtGroup = new THREE.Group();
  scene.add(tgtGroup);
  const tgtRingGeo = new THREE.RingGeometry(0.52, 0.78, 40);
  tgtRingGeo.rotateX(-Math.PI / 2);
  const tgtMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const tgtBeamMat = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const tgtConeGeo = new THREE.ConeGeometry(0.2, 0.42, 4);
  tgtConeGeo.rotateX(Math.PI);
  let targets = [];
  let targetSig = '';
  /** Resalta en rojo las fichas atacables (y las encuadra con el atacante). highlightTargets([]) limpia. */
  function highlightTargets(ids, opts = {}) {
    const sig = (ids || []).join('|');
    if (sig === targetSig) return;
    targetSig = sig;
    for (const t of targets) tgtGroup.remove(t.obj);
    targets = [];
    for (const id of ids || []) {
      const pc = pieces.get(id);
      if (!pc || pc.dead) continue;
      const g = new THREE.Group();
      const ring = new THREE.Mesh(tgtRingGeo, tgtMat); ring.position.y = 0.04; ring.renderOrder = 6;
      const beam = new THREE.Mesh(beamGeo, tgtBeamMat); beam.scale.set(1.1, 1.0, 1.1); beam.renderOrder = 6;
      const cone = new THREE.Mesh(tgtConeGeo, tgtMat); cone.position.y = 2.3; cone.renderOrder = 6;
      g.add(ring, beam, cone);
      tgtGroup.add(g);
      targets.push({ id, obj: g, cone });
    }
    if (opts.frame) lastInsets = { top: opts.frame.top ?? 64, bottom: opts.frame.bottom ?? 0 };
    if (targets.length && opts.frame !== false) {
      const pts = targets.map((t) => pieces.get(t.id).group.position.clone());
      const me = currentId != null ? pieces.get(currentId) : null;
      if (me && !me.dead) pts.push(me.group.position.clone());
      if (!pointsVisible(pts, 0.8)) framePoints(pts, opts.frame || lastInsets);
    }
  }

  // ---------- Selección con puntero (raycast contra el plano del tablero) ----------
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP);
  const ndc = new THREE.Vector2();
  function cellAtEvent(e) {
    const rect = canvasEl.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, hit)) return null;
    const r = Math.hypot(hit.x, hit.z);
    if (r < R0) return '0';
    const ring = Math.floor((r - R0) / W) + 1;
    if (ring > RINGS) return null;
    let a = Math.atan2(hit.z, hit.x) + Math.PI / 2;
    a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return `${ring}:${Math.floor(a / STEP) % SECTORS}`;
  }
  function screenOf(key) {
    const rect = canvasEl.getBoundingClientRect();
    const v = (key === '0' ? new THREE.Vector3(0, TOP, 0) : cellCenter(normCell(key))).project(camera);
    if (v.z > 1) return null;
    return { x: rect.left + (v.x + 1) / 2 * rect.width, y: rect.top + (1 - v.y) / 2 * rect.height };
  }
  /** Destino resaltado bajo el puntero o, si no, el más cercano dentro de un radio generoso en píxeles. */
  function destNear(e, radius) {
    const exact = cellAtEvent(e);
    if (exact && hl.byKey.has(exact)) return exact;
    let best = null, bd = Infinity;
    for (const k of hl.byKey.keys()) {
      const p = screenOf(k);
      if (!p) continue;
      const d = Math.hypot(p.x - e.clientX, p.y - e.clientY) - (k === '0' ? 40 : 0);
      if (d < bd) { bd = d; best = k; }
    }
    return bd <= radius ? best : null;
  }
  const TAP_SLOP = 10;           // px: más movimiento = arrastre (rotar / zoom), no toque
  const pointers = new Map();
  let multiTouch = false;
  function onPointerMove(e) {
    const pt = pointers.get(e.pointerId);
    if (pt && Math.hypot(e.clientX - pt.x, e.clientY - pt.y) > TAP_SLOP) pt.drag = true;
    if (!hl.byKey.size || e.pointerType === 'touch' || pointers.size) return;
    const key = destNear(e, 40);
    setHover(key || hl.selKey);
  }
  function onPointerDown(e) {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), drag: false });
    if (pointers.size > 1) multiTouch = true;
  }
  function onPointerUp(e) {
    const pt = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    const wasMulti = multiTouch;
    if (!pointers.size) multiTouch = false;
    if (!pt || wasMulti || pt.drag || Math.hypot(e.clientX - pt.x, e.clientY - pt.y) > TAP_SLOP) return;
    if (performance.now() - pt.t > 900 || !hl.byKey.size) return;
    const touch = e.pointerType !== 'mouse';
    const key = destNear(e, touch ? 48 : 40);
    if (!key) {
      if (touch && hl.selKey) selectMove(null, true);
      return;
    }
    const idx = hl.byKey.get(key);
    // Ratón (con vista previa al pasar), destino único o segundo toque sobre el seleccionado: confirma.
    // Táctil con varios destinos: el toque selecciona y la UI muestra «Mover aquí».
    if (!touch || hl.byKey.size === 1 || hl.selKey === key || !hl.onSelect) {
      const cb = hl.onPick;
      if (cb) cb(idx);
      return;
    }
    selectMove(idx, true);
  }
  function onPointerCancel(e) { pointers.delete(e.pointerId); if (!pointers.size) multiTouch = false; }
  function onPointerLeave(e) { if (hl.byKey.size && e.pointerType === 'mouse') setHover(hl.selKey); }
  canvasEl.addEventListener('pointermove', onPointerMove);
  canvasEl.addEventListener('pointerdown', onPointerDown);
  canvasEl.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('pointercancel', onPointerCancel);
  canvasEl.addEventListener('pointerleave', onPointerLeave);

  // ---------- Cámara ----------
  let camTweenId = 0;
  let shake = 0;
  let orbitWinner = null;
  controls.addEventListener('start', () => { userMovedCamera = true; camTweenId++; controls.autoRotate = false; orbitWinner = null; });

  function animateCamera(toPos, toTarget, dur = 1.1) {
    const id = ++camTweenId;
    const p0 = camera.position.clone(), t0 = controls.target.clone();
    return tweens.add(dur, (k) => {
      if (id !== camTweenId) return;
      camera.position.lerpVectors(p0, toPos, k);
      controls.target.lerpVectors(t0, toTarget, k);
    }, ease.inOut);
  }

  function focusPlayer(id) {
    const pc = pieces.get(id);
    if (!pc) return Promise.resolve();
    const target = pc.group.position.clone();
    target.y = 0.5;
    const dir = camera.position.clone().sub(controls.target);
    dir.y = Math.max(dir.y, 0.1);
    dir.normalize();
    if (dir.y < 0.62) { dir.y = 0.62; const h = Math.sqrt(1 - 0.62 * 0.62); const xz = Math.hypot(dir.x, dir.z) || 1; dir.x *= h / xz; dir.z *= h / xz; }
    return animateCamera(target.clone().addScaledVector(dir, 11), target, 1.1);
  }

  function resetCamera(dur = 1.2) { return animateCamera(HOME_POS.clone(), new THREE.Vector3(0, 0, 0), dur); }

  // ---------- Animaciones de eventos ----------
  const UP = new THREE.Vector3(0, 1, 0);

  function hop(pc, from, to, dur, h, squash = 0.25) {
    return tweens.add(dur, (k) => {
      let sy;
      if (k < 0.15) { pc.group.position.copy(from); sy = 1 - 0.22 * (k / 0.15); }
      else if (k < 0.82) {
        const u = (k - 0.15) / 0.67;
        pc.group.position.lerpVectors(from, to, u);
        pc.group.position.y += 4 * h * u * (1 - u);
        sy = u < 0.25 ? 0.78 + 0.34 * (u / 0.25) : 1.12 - 0.12 * ((u - 0.25) / 0.75);
      } else {
        const v = (k - 0.82) / 0.18;
        pc.group.position.copy(to);
        sy = 1 - squash * Math.sin(v * Math.PI);
      }
      pc.body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    }, ease.linear);
  }

  async function animMove(ev) {
    const pc = pieces.get(ev.playerId);
    if (!pc || pc.dead) return;
    const path = (ev.path || []).map(normCell).filter(Boolean);
    if (path.length && path[0].key === pc.cell) path.shift();
    if (!path.length) return;
    pc.busy = true;
    const oldCell = pc.cell;
    pc.cell = path[path.length - 1].key;
    const slots = computeSlots();
    const finalSlot = slots.get(pc.id);
    let from = pc.group.position.clone();
    for (let i = 0; i < path.length; i++) {
      const last = i === path.length - 1;
      const to = last ? finalSlot.pos.clone() : (path[i].key === '0' ? new THREE.Vector3(CORN_SLOT_R, TOP, 0).applyAxisAngle(UP, -Math.PI / 2) : cellCenter(path[i]));
      const dist = from.distanceTo(to);
      // salto más alto si la casilla intermedia está ocupada
      const occupied = !last && [...pieces.values()].some((o) => o !== pc && !o.dead && o.cell === path[i].key);
      await hop(pc, from, to, 0.24 + Math.min(0.2, dist * 0.05), 0.35 + dist * 0.12 + (occupied ? 0.5 : 0), last ? 0.28 : 0.14);
      from = to;
    }
    pc.group.scale.setScalar(finalSlot.scale);
    pc.scale = finalSlot.scale;
    pc.body.scale.set(1, 1, 1);
    pc.busy = false;
    if (oldCell !== pc.cell) await relayout(true, pc.id);
  }

  function shakeCamera(amount = 0.3) { shake = Math.max(shake, amount); }

  // Proyectiles: flecha (arco) o hacha giratoria (hacha arrojadiza).
  function makeArrow() {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.7 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xd8dde3, metalness: 0.8, roughness: 0.3 });
    const feather = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.9, side: THREE.DoubleSide });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6), wood);
    shaft.rotation.z = -Math.PI / 2; // a lo largo de +X
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), steel);
    tip.rotation.z = -Math.PI / 2; tip.position.x = 0.58;
    g.add(shaft, tip);
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.09), feather);
      f.position.x = -0.42;
      f.rotation.x = (i / 3) * Math.PI;
      g.add(f);
    }
    return g;
  }

  async function animRangedCombat(ev, rest) {
    const A = pieces.get(ev.attackerId), D = pieces.get(ev.defenderId);
    if (!A || !D) return;
    const pa = A.group.position.clone(), pd = D.group.position.clone();
    const flat = pd.clone().sub(pa); flat.y = 0;
    const dist = Math.max(0.5, flat.length());
    const dir = flat.clone().normalize();
    const side = new THREE.Vector3().crossVectors(UP, dir).normalize();
    const weapon = ev.weapon ?? A.weapon;
    const isAxe = weapon === 2;
    // Si el atacante o el objetivo quedan fuera de pantalla, encuadra a ambos antes del disparo.
    if (!pointsVisible([pa, pd], 0.85)) await framePoints([pa, pd], lastInsets);
    // Preparación (tensar / echar el brazo atrás)
    await tweens.add(0.22, (k) => { A.body.scale.set(1 + 0.08 * k, 1 - 0.12 * k, 1 + 0.08 * k); A.group.position.copy(pa).addScaledVector(dir, -0.12 * k); });
    A.body.scale.set(1, 1, 1);
    const start = pa.clone().add(new THREE.Vector3(0, 1.0, 0)).addScaledVector(dir, 0.3);
    const end = pd.clone().add(new THREE.Vector3(0, 0.75, 0));
    if (ev.result === 'miss') end.addScaledVector(side, 0.75).addScaledVector(dir, 0.35).setY(TOP + 0.15);
    const apex = isAxe ? 0.9 + dist * 0.18 : 1.3 + dist * 0.32;
    let proj;
    if (isAxe) { proj = makeSupplyItem(2); proj.scale.setScalar(2.4); }
    else proj = makeArrow();
    proj.traverse((o) => { o.castShadow = true; });
    scene.add(proj);
    const at = (u, out) => out.lerpVectors(start, end, u).setY(THREE.MathUtils.lerp(start.y, end.y, u) + 4 * apex * u * (1 - u));
    const p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
    const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
    let lastTrail = 0;
    const dur = (isAxe ? 0.55 : 0.5) + dist * 0.05;
    await tweens.add(dur, (u) => {
      at(u, p1);
      proj.position.copy(p1);
      if (isAxe) {
        // gira sobre el eje perpendicular a la trayectoria
        proj.quaternion.setFromUnitVectors(X, dir);
        proj.rotateOnWorldAxis(side, -u * Math.PI * 2 * (2 + Math.round(dist / 3)));
      } else {
        at(Math.min(1, u + 0.02), p2);
        const tan = p2.sub(p1);
        if (tan.lengthSq() > 1e-8) { q.setFromUnitVectors(X, tan.normalize()); proj.quaternion.copy(q); }
      }
      if (u - lastTrail > 0.08) {
        lastTrail = u;
        fx.burst({ pos: p1.clone(), count: 3, speed: 0.3, colors: isAxe ? [0xd8dde3] : [0xfff3c4], size: 0.12, life: 0.4, gravity: 0 });
      }
    }, ease.linear);
    const hit = proj.position.clone();
    fx.burst({ pos: hit, count: ev.result === 'miss' ? 25 : 55, speed: ev.result === 'miss' ? 2.5 : 4.5, colors: ev.result === 'miss' ? [0xa08060, 0xd0c0a0] : [0xffe28a, 0xffa53c, 0xffffff], size: 0.2, life: 0.7, gravity: 7 });
    shakeCamera(ev.result === 'miss' ? 0.08 : 0.22);
    fx.floatText(String(ev.atk), pa.clone().add(new THREE.Vector3(0, 1.9, 0)), { color: '#ffb347', height: 0.6 });
    fx.floatText(String(ev.def), pd.clone().add(new THREE.Vector3(0, 1.9, 0)), { color: '#7cc7ff', height: 0.6 });
    const axis = side.clone();
    const pushTo = pd.clone().addScaledVector(dir, 0.22);
    if (ev.result !== 'miss') {
      await tweens.add(0.35, (k) => {
        const s = Math.sin(k * Math.PI);
        D.body.quaternion.setFromAxisAngle(axis, 0.45 * s);
        D.group.position.lerpVectors(pd, pushTo, s);
        proj.position.copy(hit).addScaledVector(dir, 0.22 * s);
      }, ease.out);
      D.body.quaternion.identity();
    } else {
      await tweens.wait(0.25);
    }
    const txt = ev.result === 'kill' ? '¡Eliminado!' : ev.result === 'wound' ? '¡Herido!' : '¡Falla!';
    const col = ev.result === 'kill' ? '#ff4040' : ev.result === 'wound' ? '#ff8a3d' : '#d0d6de';
    fx.floatText(txt, pd.clone().add(new THREE.Vector3(0, 2.4, 0)), { color: col, height: 0.5, life: 1.8 });
    if (ev.result === 'wound') {
      D.wounded = true;
      fx.burst({ pos: pd.clone().add(new THREE.Vector3(0, 0.6, 0)), count: 30, speed: 2.5, colors: [0xff2a2a, 0xff6b6b], size: 0.2, life: 0.8, gravity: 4 });
    }
    // El proyectil se desvanece
    const mats = [];
    proj.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; mats.push(o.material); } });
    await tweens.add(0.5, (k) => { for (const m of mats) m.opacity = 1 - k; });
    scene.remove(proj);
    proj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    if (ev.result === 'kill' && !hasLaterDeath(rest, D.id)) await animDeath({ playerId: D.id });
  }

  async function animCombat(ev, rest) {
    if (ev.ranged) return animRangedCombat(ev, rest);
    const A = pieces.get(ev.attackerId), D = pieces.get(ev.defenderId);
    if (!A || !D) return;
    const pa = A.group.position.clone(), pd = D.group.position.clone();
    let dir = pd.clone().sub(pa); dir.y = 0;
    if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    const dist = dir.length();
    dir.normalize();
    const lungeTo = pa.clone().addScaledVector(dir, Math.max(0.05, dist - 0.42));
    // Preparación
    await tweens.add(0.18, (k) => { A.body.rotation.set(0, 0, 0); A.body.scale.set(1 + 0.1 * k, 1 - 0.15 * k, 1 + 0.1 * k); });
    // Embestida
    await tweens.add(0.18, (k) => {
      A.group.position.lerpVectors(pa, lungeTo, k);
      A.group.position.y = pa.y + Math.sin(k * Math.PI) * 0.25;
      A.body.scale.set(1, 1, 1);
    }, ease.in);
    const hit = pa.clone().lerp(pd, 0.7); hit.y = TOP + 0.6;
    fx.burst({ pos: hit, count: 60, speed: 5, colors: [0xffe28a, 0xffa53c, 0xffffff], size: 0.22, life: 0.7, gravity: 7 });
    shakeCamera(ev.result === 'miss' ? 0.12 : 0.3);
    const axis = new THREE.Vector3().crossVectors(UP, dir).normalize();
    const pushTo = pd.clone().addScaledVector(dir, 0.18);
    fx.floatText(String(ev.atk), A.group.position.clone().add(new THREE.Vector3(0, 1.9, 0)), { color: '#ffb347', height: 0.6 });
    fx.floatText(String(ev.def), pd.clone().add(new THREE.Vector3(0, 1.9, 0)), { color: '#7cc7ff', height: 0.6 });
    await Promise.all([
      tweens.add(0.35, (k) => {
        const s = Math.sin(k * Math.PI);
        D.body.quaternion.setFromAxisAngle(axis, 0.45 * s);
        D.group.position.lerpVectors(pd, pushTo, s);
      }, ease.out),
      tweens.add(0.35, (k) => { A.group.position.lerpVectors(lungeTo, pa, k); }, ease.inOut),
    ]);
    D.body.quaternion.identity();
    const txt = ev.result === 'kill' ? '¡Eliminado!' : ev.result === 'wound' ? '¡Herido!' : '¡Falla!';
    const col = ev.result === 'kill' ? '#ff4040' : ev.result === 'wound' ? '#ff8a3d' : '#d0d6de';
    fx.floatText(txt, pd.clone().add(new THREE.Vector3(0, 2.4, 0)), { color: col, height: 0.5, life: 1.8 });
    if (ev.result === 'wound') {
      D.wounded = true;
      fx.burst({ pos: pd.clone().add(new THREE.Vector3(0, 0.6, 0)), count: 30, speed: 2.5, colors: [0xff2a2a, 0xff6b6b], size: 0.2, life: 0.8, gravity: 4 });
    }
    await tweens.wait(0.55);
    if (ev.result === 'kill' && !hasLaterDeath(rest, D.id)) await animDeath({ playerId: D.id });
  }

  function hasLaterDeath(rest, id) { return rest.some((e) => e.type === 'death' && e.playerId === id); }

  async function animDeath(ev) {
    const pc = pieces.get(ev.playerId);
    if (!pc || pc.dead) return;
    const dirA = Math.random() * Math.PI * 2;
    const axis = new THREE.Vector3(Math.cos(dirA), 0, Math.sin(dirA));
    const pos = pc.group.position.clone();
    fx.floatText('✝', pos.clone().add(new THREE.Vector3(0, 1.6, 0)), { color: '#ffffff', height: 0.55, life: 1.6 });
    await tweens.add(0.75, (k) => { pc.body.quaternion.setFromAxisAngle(axis, (Math.PI / 2) * k); }, ease.outBounce);
    fx.burst({ pos: pos.clone().add(new THREE.Vector3(0, 0.2, 0)), count: 26, speed: 1.2, colors: [0x8a8a8a, 0x5a5a5a, 0xb0b0b0], size: 0.8, life: 1.3, gravity: -0.8, puff: true, blending: THREE.NormalBlending, grow: 1.5 });
    pc.wounded = false;
    pc.woundRing.visible = false;
    if (currentId === pc.id) turnMarker.visible = false;
    await tweens.add(0.9, (k) => { setOpacity(pc, 1 - k); pc.group.position.y = pos.y - 0.25 * k; });
    pc.dead = true;
    pc.group.visible = false;
    pc.body.quaternion.identity();
    setOpacity(pc, 1);
    await relayout(true);
  }

  async function animSupply(ev) {
    const pc = pieces.get(ev.playerId);
    const id = ev.supplyId;
    const corn = new THREE.Vector3(0, TOP, 0);
    // Haz de luz desde la cornucopia
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 14, 32, 1, true), beamMat);
    beam.position.set(0, TOP + 7, 0);
    fx.custom(beam, 1.8, (dt, k) => { beamMat.opacity = Math.sin(k * Math.PI) * 0.35; beam.rotation.y += dt; });
    fx.burst({ pos: corn.clone().add(new THREE.Vector3(0.5, 1.5, 0)), count: 70, speed: 3.5, colors: [0xffe28a, 0xfff6d0, 0xffb84d], size: 0.25, life: 1.4, gravity: 1.5, up: true, spread: 2 });
    if (ev.rolls && ev.rolls.length > 1) fx.floatText('Dados: ' + ev.rolls.join(', '), new THREE.Vector3(0, TOP + 4.2, 0), { color: '#fff3c4', height: 0.45, life: 2 });
    await tweens.wait(0.45);
    const info = SUPPLY_INFO[id];
    if (!pc || !info) { await tweens.wait(0.6); return; }
    const src = supplyItems[id];
    const flyer = src ? src.clone() : new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe28a }));
    if (src) src.visible = false;
    const p0 = src ? supplyAnchors[id].clone() : corn.clone().add(new THREE.Vector3(0, 1.5, 0));
    flyer.position.copy(p0);
    scene.add(flyer);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: fx.dot, color: 0xffd36b, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(1.2);
    flyer.add(glow);
    const p1 = pc.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
    const h = 2.5 + p0.distanceTo(p1) * 0.15;
    await tweens.add(1.0, (k) => {
      flyer.position.lerpVectors(p0, p1, k);
      flyer.position.y += 4 * h * k * (1 - k);
      flyer.rotation.y = k * Math.PI * 4;
      flyer.scale.setScalar(1 - 0.6 * k);
    }, ease.inOut);
    scene.remove(flyer);
    fx.burst({ pos: p1, count: 40, speed: 2.5, colors: [0xffe28a, 0xffffff], size: 0.2, life: 0.8, gravity: 2 });
    if (info.weapon) pc.weapon = id; else pc.medicine = (pc.medicine || 0) + 1;
    updateIcons(pc);
    fx.floatText(info.name, pc.group.position.clone().add(new THREE.Vector3(0, 2.3, 0)), { color: '#ffe28a', height: 0.5, life: 1.8 });
    await tweens.wait(0.5);
  }

  async function animHeal(ev) {
    const pc = pieces.get(ev.playerId);
    if (!pc) return;
    const p = pc.group.position.clone();
    fx.burst({ pos: p.clone().add(new THREE.Vector3(0, 0.2, 0)), count: 50, speed: 2.2, colors: [0x6dff8a, 0xc8ffd2, 0x2fd36a], size: 0.22, life: 1.3, gravity: -1.5, up: true, spread: 0.6 });
    fx.floatText('¡Curado!', p.clone().add(new THREE.Vector3(0, 2.3, 0)), { color: '#6dff8a', height: 0.5 });
    pc.wounded = false;
    if (pc.medicine > 0) pc.medicine--;
    updateIcons(pc);
    await tweens.wait(0.9);
  }

  async function animSkip(ev) {
    const pc = pieces.get(ev.playerId);
    if (!pc || pc.dead) return;
    fx.floatText('Pierde turno', pc.group.position.clone().add(new THREE.Vector3(0, 2.3, 0)), { color: '#b9c6ff', height: 0.42 });
    fx.floatText('z z z', pc.group.position.clone().add(new THREE.Vector3(0.3, 1.0, 0)), { color: '#ffffff', height: 0.32, rise: 1.6 });
    await tweens.add(0.7, (k) => { pc.body.rotation.z = Math.sin(k * Math.PI * 3) * 0.12; });
    pc.body.rotation.z = 0;
  }

  async function animWin(ev) {
    const pc = pieces.get(ev.playerId);
    const center = pc ? pc.group.position.clone() : new THREE.Vector3();
    fx.confetti(center, { life: 7 });
    for (let i = 0; i < 5; i++) {
      setTimeout(() => {
        const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 4;
        fx.firework(center.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)));
      }, i * 550);
    }
    if (pc) {
      fx.floatText('¡Victoria!', center.clone().add(new THREE.Vector3(0, 2.6, 0)), { color: '#ffd23f', height: 0.9, life: 3.5, rise: 0.8 });
      tweens.add(0.6, (k) => { pc.body.scale.setScalar(1 + 0.25 * Math.sin(k * Math.PI)); });
    }
    // Órbita de cámara alrededor del ganador
    const id = ++camTweenId;
    const target = center.clone(); target.y = 0.6;
    const t0 = controls.target.clone(), p0 = camera.position.clone();
    const off0 = p0.clone().sub(t0);
    const a0 = Math.atan2(off0.z, off0.x);
    const r0 = Math.hypot(off0.x, off0.z), y0 = off0.y;
    await tweens.add(5.5, (k) => {
      if (id !== camTweenId) return;
      const a = a0 + k * Math.PI * 2;
      const r = THREE.MathUtils.lerp(r0, 11, Math.min(1, k * 3));
      const y = THREE.MathUtils.lerp(y0, 6.5, Math.min(1, k * 3));
      controls.target.lerpVectors(t0, target, Math.min(1, k * 3));
      camera.position.set(controls.target.x + Math.cos(a) * r, controls.target.y + y, controls.target.z + Math.sin(a) * r);
    }, ease.inOut);
    if (id === camTweenId) { controls.autoRotate = true; controls.autoRotateSpeed = 1.2; orbitWinner = ev.playerId; }
  }

  async function animPhase(ev) {
    const to = ev.isNight ? 1 : 0;
    const from = nightK;
    if (Math.abs(to - from) < 0.001) return;
    fx.floatText(ev.isNight ? 'Cae la noche' : 'Amanece', new THREE.Vector3(0, TOP + 5, 0), { color: ev.isNight ? '#b9c6ff' : '#ffe28a', height: 0.9, life: 2.4, rise: 0.6 });
    await tweens.add(2.4, (k) => applyNight(THREE.MathUtils.lerp(from, to, k)), ease.inOut);
  }

  // Zona (niebla venenosa / voces): sobre los sectores y anillos indicados
  function zoneCells(sectors, rings) {
    // rings puede ser [min,max] o la lista completa de anillos (contigua): usamos min..max.
    const rl = Array.isArray(rings) && rings.length ? rings.map(Number) : [1, RINGS];
    const rMin = Math.min(...rl), rMax = Math.max(...rl);
    const keys = [];
    if (rMin <= 0) keys.push('0');
    for (let r = Math.max(1, rMin); r <= Math.min(RINGS, rMax); r++) for (const s of sectors || []) keys.push(`${r}:${((s % SECTORS) + SECTORS) % SECTORS}`);
    return keys;
  }
  function overlayFor(keys, color, y = TOP + 0.03) {
    const geo = mergeGeometries(keys.map((k) => topFaceGeometry(k, y)));
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 4;
    return m;
  }

  async function animZone(ev) {
    const keys = zoneCells(ev.sectors, ev.rings);
    if (!keys.length) return;
    const voices = ev.kind === 'voices';
    const color = voices ? 0x8a2be2 : 0x4fd11a;
    const ov = overlayFor(keys, color);
    const life = 3.4;
    fx.custom(ov, life, (dt, k) => {
      const env = Math.min(1, k * 5) * Math.min(1, (1 - k) * 4);
      ov.material.opacity = env * (0.42 + 0.14 * Math.sin(k * life * (voices ? 9 : 4)));
    });
    const centers = keys.map((k) => (k === '0' ? new THREE.Vector3(0, TOP, 0) : cellCenter(normCell(k))));
    if (!voices) {
      // Niebla: nubes verdes que se arrastran
      const n = centers.length * 2;
      const arr = new Float32Array(n * 3), drift = [];
      for (let i = 0; i < n; i++) {
        const c = centers[i % centers.length];
        arr.set([c.x + (Math.random() - 0.5) * 0.8, TOP + 0.3 + Math.random() * 0.6, c.z + (Math.random() - 0.5) * 0.8], i * 3);
        drift.push((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const mat = new THREE.PointsMaterial({ size: 3.4, map: fx.puff, color: 0x66e02a, transparent: true, opacity: 0, depthWrite: false });
      const pts = new THREE.Points(g, mat);
      fx.custom(pts, life, (dt, k) => {
        for (let i = 0; i < n; i++) { arr[i * 3] += drift[i * 2] * dt; arr[i * 3 + 2] += drift[i * 2 + 1] * dt; arr[i * 3 + 1] += 0.05 * dt; }
        g.attributes.position.needsUpdate = true;
        mat.opacity = Math.min(1, k * 4) * Math.min(1, (1 - k) * 3) * 0.75;
      });
      fx.floatText('Niebla venenosa', centers[Math.floor(centers.length / 2)].clone().add(new THREE.Vector3(0, 2.6, 0)), { color: '#8dff5a', height: 0.6, life: 2.6 });
    } else {
      // Voces: ondas moradas concéntricas desde varias casillas
      const sources = centers.filter((_, i) => i % 5 === 0).slice(0, 14);
      for (const c of sources) {
        for (let w = 0; w < 3; w++) {
          const geo = new THREE.RingGeometry(0.85, 1, 40);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshBasicMaterial({ color: 0xd9a6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
          const ring = new THREE.Mesh(geo, mat);
          ring.position.copy(c).add(new THREE.Vector3(0, 0.08 + w * 0.01, 0));
          const delay = w * 0.33;
          fx.custom(ring, life, (dt, k) => {
            const t = k * life - delay;
            if (t < 0) return;
            const ph = (t % 1.1) / 1.1;
            ring.scale.setScalar(0.2 + ph * 1.8);
            mat.opacity = (1 - ph) * 0.8 * Math.min(1, (1 - k) * 4);
            ring.position.y = c.y + 0.08 + ph * 0.6;
          });
        }
      }
      fx.floatText('Voces en la arena…', centers[Math.floor(centers.length / 2)].clone().add(new THREE.Vector3(0, 2.6, 0)), { color: '#d9a6ff', height: 0.6, life: 2.6 });
    }
    await tweens.wait(life * 0.85);
  }

  async function animVolcano(ev, rest) {
    // parity 'odd': números 1..24 impares → índice de sector par; 'even': índice impar.
    const sectors = [];
    for (let s = ev.parity === 'even' ? 1 : 0; s < SECTORS; s += 2) sectors.push(s);
    const keys = zoneCells(sectors, [1, RINGS]);
    const ov = overlayFor(keys, 0xff3a00);
    const lavaA = new THREE.Color(0xff2a00), lavaB = new THREE.Color(0xffa31a);
    const life = 3.6;
    fx.custom(ov, life, (dt, k) => {
      const env = Math.min(1, k * 4) * Math.min(1, (1 - k) * 3);
      const w = 0.5 + 0.5 * Math.sin(k * life * 9);
      ov.material.color.lerpColors(lavaA, lavaB, w);
      ov.material.opacity = env * (0.6 + 0.15 * w);
      if (k < 0.75) shake = Math.max(shake, 0.18);
    });
    fx.floatText('¡Erupción!', new THREE.Vector3(0, TOP + 5, 0), { color: '#ff7a3d', height: 1.0, life: 2.8, rise: 0.8 });
    // Ceniza cayendo y brasas subiendo
    for (let i = 0; i < 6; i++) {
      setTimeout(() => {
        const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 14;
        fx.burst({ pos: new THREE.Vector3(Math.cos(a) * r, 9 + Math.random() * 3, Math.sin(a) * r), count: 40, speed: 1, colors: [0x4a4440, 0x6a625c, 0x35302d], size: 2.2, life: 2.6, gravity: 1.6, puff: true, blending: THREE.NormalBlending, spread: 8 });
      }, i * 250);
    }
    for (let i = 0; i < 10; i++) {
      const s = sectors[(Math.random() * sectors.length) | 0], ring = 1 + ((Math.random() * RINGS) | 0);
      const c = cellCenter({ ring, sector: s });
      setTimeout(() => fx.burst({ pos: c, count: 25, speed: 3.5, colors: [0xff6a00, 0xffc04d, 0xff2a00], size: 0.25, life: 1.2, gravity: 5, up: true }), i * 200);
    }
    await tweens.wait(life * 0.8);
    for (const id of ev.victims || []) {
      if (!hasLaterDeath(rest, id)) await animDeath({ playerId: id });
    }
  }

  // Ataque de bestia: una sombra con ojos rojos rodea a la ficha, embiste y deja un zarpazo.
  let clawTex = null;
  function getClawTex() {
    if (clawTex) return clawTex;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const x = 30 + i * 30;
      g.strokeStyle = 'rgba(255,60,60,0.95)'; g.lineWidth = 10;
      g.beginPath(); g.moveTo(x, 18); g.quadraticCurveTo(x + 18, 64, x + 6, 110); g.stroke();
      g.strokeStyle = 'rgba(255,220,220,0.9)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, 18); g.quadraticCurveTo(x + 18, 64, x + 6, 110); g.stroke();
    }
    clawTex = new THREE.CanvasTexture(c); clawTex.colorSpace = THREE.SRGBColorSpace;
    return clawTex;
  }
  async function animBeast(ev, rest) {
    const pc = pieces.get(ev.playerId);
    if (!pc || pc.dead) return;
    const p = pc.group.position.clone();
    // Sombra: grupo de bolas oscuras + ojos
    const beast = new THREE.Group();
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1412, roughness: 0.9, flatShading: true, transparent: true, opacity: 0, emissive: 0x1a0505 });
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 + Math.random() * 0.1, 0), darkMat);
      b.position.set((Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.25, (Math.random() - 0.5) * 0.3);
      beast.add(b);
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0 });
    for (const z of [-0.09, 0.09]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat);
      e.position.set(0.26, 0.42, z);
      beast.add(e);
    }
    beast.scale.setScalar(1.7);
    scene.add(beast);
    const R = 1.4;
    const a0 = Math.random() * Math.PI * 2;
    const place = (a, rad, yy = 0) => {
      beast.position.set(p.x + Math.cos(a) * rad, p.y + yy, p.z + Math.sin(a) * rad);
      beast.lookAt(p.x, beast.position.y, p.z);
      beast.rotateY(-Math.PI / 2);
    };
    fx.floatText('¡Una bestia ataca!', p.clone().add(new THREE.Vector3(0, 2.5, 0)), { color: '#ff9a7a', height: 0.45, life: 1.6 });
    await tweens.add(1.0, (k) => {
      darkMat.opacity = Math.min(1, k * 3) * 0.95; eyeMat.opacity = darkMat.opacity;
      place(a0 + k * Math.PI * 1.5, R, Math.abs(Math.sin(k * Math.PI * 6)) * 0.12);
      if (Math.random() < 0.5) fx.burst({ pos: beast.position.clone().add(new THREE.Vector3(0, 0.3, 0)), count: 4, speed: 0.4, colors: [0x2a2420, 0x3a3030], size: 1.1, life: 0.6, gravity: -0.5, puff: true, blending: THREE.NormalBlending });
    }, ease.inOut);
    const aEnd = a0 + Math.PI * 1.5;
    const immune = ev.result === 'immune';
    await tweens.add(0.22, (k) => place(aEnd, THREE.MathUtils.lerp(R, immune ? 0.8 : 0.35, k), Math.sin(k * Math.PI) * 0.4), ease.in);
    if (ev.total != null && ev.beastRoll != null) {
      fx.floatText(String(ev.total), p.clone().add(new THREE.Vector3(-0.3, 1.9, 0)), { color: '#7cc7ff', height: 0.55 });
      fx.floatText(String(ev.beastRoll), beast.position.clone().add(new THREE.Vector3(0, 1.3, 0)), { color: '#ff6b6b', height: 0.55 });
    }
    if (!immune && ev.result !== 'miss') {
      const claw = new THREE.Sprite(new THREE.SpriteMaterial({ map: getClawTex(), transparent: true, depthTest: false }));
      claw.position.copy(p).add(new THREE.Vector3(0, 0.7, 0));
      claw.renderOrder = 25;
      fx.custom(claw, 0.8, (dt, k) => { claw.scale.setScalar(0.4 + k * 0.6); claw.material.opacity = 1 - k; });
      fx.burst({ pos: p.clone().add(new THREE.Vector3(0, 0.6, 0)), count: 30, speed: 2.5, colors: [0xff2a2a, 0x8a0000], size: 0.2, life: 0.8, gravity: 5 });
      shakeCamera(0.2);
      tweens.add(0.3, (k) => { pc.body.rotation.z = Math.sin(k * Math.PI) * 0.35; });
    } else {
      fx.burst({ pos: p.clone().add(new THREE.Vector3(0, 0.6, 0)), count: 25, speed: 2, colors: immune ? [0x9fd8ff, 0xffffff] : [0xdddddd], size: 0.18, life: 0.6, gravity: 2 });
    }
    const txt = { kill: '¡Eliminado!', wound: '¡Herido!', miss: '¡Lo esquiva!', immune: 'A salvo en la cueva' }[ev.result] || '';
    const col = { kill: '#ff4040', wound: '#ff8a3d', miss: '#d0d6de', immune: '#9fd8ff' }[ev.result] || '#fff';
    if (txt) fx.floatText(txt, p.clone().add(new THREE.Vector3(0, 2.4, 0)), { color: col, height: 0.5, life: 1.8 });
    if (ev.result === 'wound') pc.wounded = true;
    await tweens.add(0.6, (k) => {
      place(aEnd, THREE.MathUtils.lerp(0.4, 3, k), 0);
      darkMat.opacity = eyeMat.opacity = 1 - k;
    });
    pc.body.rotation.z = 0;
    scene.remove(beast);
    beast.traverse((o) => o.geometry?.dispose());
    darkMat.dispose(); eyeMat.dispose();
    if (ev.result === 'kill' && !hasLaterDeath(rest, pc.id)) await animDeath({ playerId: pc.id });
  }

  function animTurn(ev) {
    currentId = ev.playerId;
    attachMarker();
  }

  function attachMarker() {
    const pc = currentId != null ? pieces.get(currentId) : null;
    if (!pc || pc.dead) { turnMarker.visible = false; return; }
    turnMarker.visible = true;
  }

  const handlers = {
    move: animMove, combat: animCombat, death: animDeath, supply: animSupply, heal: animHeal,
    skip: animSkip, win: animWin, phase: animPhase, zone: animZone, volcano: animVolcano, turn: animTurn, beast: animBeast,
  };

  let queue = Promise.resolve();
  function playEvents(events) {
    const list = Array.isArray(events) ? events.slice() : [];
    const run = async () => {
      for (let i = 0; i < list.length; i++) {
        const ev = list[i];
        const h = ev && handlers[ev.type];
        if (!h) continue;
        try { await h(ev, list.slice(i + 1)); } catch (err) { console.error('[board3d] error animando', ev, err); }
      }
    };
    queue = queue.then(run, run);
    return queue;
  }

  // ---------- setState ----------
  let lastState = null;
  function setState(state) {
    if (!state || !Array.isArray(state.players)) return;
    lastState = state;
    const seen = new Set();
    for (const p of state.players) {
      seen.add(p.id);
      let pc = pieces.get(p.id);
      if (!pc) pc = createPiece(p);
      const color = p.color || '#cccccc';
      if (pc.color !== color) { pc.color = color; pc.mainMat.color.set(color); pc.mats[1].color.set(color).multiplyScalar(0.55); setLabel(pc); }
      if (pc.name !== (p.name || String(p.id))) { pc.name = p.name || String(p.id); setLabel(pc); }
      const cell = p.ring == null ? null : normCell({ ring: p.ring, sector: p.sector });
      pc.cell = cell ? cell.key : null;
      pc.dead = p.status === 'dead';
      pc.wounded = !!p.wounded && !pc.dead;
      pc.weapon = p.weapon ?? null;
      pc.medicine = (p.items && p.items.medicine) || 0;
      pc.hidden = !!p.hidden;
      pc.group.visible = !pc.dead && !!pc.cell;
      pc.body.quaternion.identity();
      pc.body.rotation.set(0, 0, 0);
      pc.body.scale.set(1, 1, 1);
      updateIcons(pc);
      setOpacity(pc, baseOpacity(pc));
    }
    for (const id of [...pieces.keys()]) if (!seen.has(id)) removePiece(id);
    // Orden de colocación = orden del estado
    order.length = 0;
    for (const p of state.players) order.push(p.id);
    currentId = state.phase === 'ended' ? null : state.players[state.currentIndex]?.id ?? null;
    attachMarker();
    if (state.supplies) for (const id of Object.keys(supplyItems)) supplyItems[id].visible = state.supplies[id] == null;
    applyNight(state.isNight ? 1 : 0);
    relayout(false);
  }

  // ---------- Bucle ----------
  const clock = new THREE.Clock();
  let elapsed = 0;
  const shakeOff = new THREE.Vector3();
  function frame() {
    // Tiempo real: las animaciones duran lo mismo a cualquier fps (los saltos de fotograma se absorben).
    const dt = Math.min(clock.getDelta(), 1);
    elapsed += dt;
    tweens.update(dt);
    fx.update(dt);
    adaptQuality(dt);

    // Restringe el objetivo de la cámara al área del tablero
    const t = controls.target;
    const r = Math.hypot(t.x, t.z);
    if (r > OUTER) { t.x *= OUTER / r; t.z *= OUTER / r; }
    t.y = THREE.MathUtils.clamp(t.y, 0, 3);
    if (orbitWinner != null) {
      const pc = pieces.get(orbitWinner);
      if (pc) controls.target.lerp(new THREE.Vector3(pc.group.position.x, 0.6, pc.group.position.z), 0.05);
    }
    controls.update();
    sky.position.copy(camera.position);

    // Pulsos
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.5);
    hlDestMat.opacity = 0.45 + 0.4 * pulse;
    hlFrameMat.opacity = 0.75 + 0.25 * pulse;
    hlPathMat.opacity = 0.4 + 0.2 * pulse;
    hlHoverMat.opacity = 0.75 + 0.2 * pulse;
    beamMat.opacity = 0.14 + 0.16 * pulse;
    beamSelMat.opacity = 0.3 + 0.2 * pulse;
    if (targets.length) {
      tgtMat.opacity = 0.6 + 0.4 * pulse;
      tgtBeamMat.opacity = 0.15 + 0.2 * pulse;
      for (const t of targets) {
        const pc = pieces.get(t.id);
        if (!pc || pc.dead || !pc.group.visible) { t.obj.visible = false; continue; }
        t.obj.visible = true;
        t.obj.position.copy(pc.group.position);
        t.obj.scale.setScalar(pc.group.scale.x * (1 + 0.08 * pulse));
        t.cone.position.y = 2.3 + 0.15 * Math.sin(elapsed * 5);
        t.cone.rotation.y += dt * 2;
      }
    }
    if (hl.gems) for (const g of hl.gems) { g.rotation.y += dt * 2; g.position.y = g.userData.baseY + Math.sin(elapsed * 3 + g.userData.phase) * 0.12; }
    gemMat.emissiveIntensity = 0.6 + 0.6 * pulse;
    for (const pc of pieces.values()) {
      if (!pc.group.visible) continue;
      const w = pc.wounded;
      pc.woundRing.visible = w;
      if (w) {
        const wp = 0.5 + 0.5 * Math.sin(elapsed * 6);
        pc.woundRing.material.opacity = 0.35 + 0.6 * wp;
        pc.woundRing.scale.setScalar(1 + 0.25 * wp);
        pc.mainMat.emissive.setRGB(0.55 * wp, 0, 0);
      } else if (pc.mainMat.emissive.r !== 0) pc.mainMat.emissive.setRGB(0, 0, 0);
      if (pc.iconPop < 1) pc.iconPop = Math.min(1, pc.iconPop + dt * 2.5);
      {
        // Tamaño de etiqueta: crece con la distancia (legible de lejos) con límites.
        const d = camera.position.distanceTo(pc.group.position);
        const lh = THREE.MathUtils.clamp(d * 0.021, 0.3, 0.68 * fogScale) / (pc.group.scale.x || 1);
        const s = 0.75 + 0.25 * ease.outBack(pc.iconPop);
        pc.label.scale.set(lh * pc.labelAspect * s, lh * s, 1);
      }
      pc.label.center.y = -0.1 - pc.stackIndex * 1.3;
    }
    if (turnMarker.visible) {
      const pc = pieces.get(currentId);
      if (pc && pc.group.visible) {
        turnMarker.position.copy(pc.group.position);
        turnMarker.scale.setScalar(pc.group.scale.x * (1 + 0.06 * Math.sin(elapsed * 3)));
        turnMarker.rotation.y += dt * 1.2;
      } else turnMarker.visible = false;
    }
    for (const tr of torches) {
      const f = 0.85 + 0.15 * Math.sin(elapsed * 13 + tr.phase) * Math.sin(elapsed * 7.3 + tr.phase * 2);
      if (tr.light) tr.light.intensity = nightK * 45 * f;
      tr.flame.scale.y = Math.max(0.01, nightK) * (0.9 + 0.25 * f);
    }
    texWater.offset.x = elapsed * 0.01;
    texWater.offset.y = elapsed * 0.006;

    // Temblor de cámara
    if (shake > 0.001) {
      shakeOff.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      camera.position.add(shakeOff);
      renderer.render(scene, camera);
      camera.position.sub(shakeOff);
      shake *= Math.pow(0.02, dt);
    } else {
      renderer.render(scene, camera);
    }
  }
  renderer.setAnimationLoop(frame);

  // Si la pestaña está oculta, el rAF se detiene: avanzamos las animaciones para no bloquear las promesas.
  let hiddenTimer = null;
  function onVisibility() {
    if (document.hidden) {
      if (!hiddenTimer) hiddenTimer = setInterval(() => { tweens.update(0.5); fx.update(0.5); }, 150);
    } else if (hiddenTimer) { clearInterval(hiddenTimer); hiddenTimer = null; clock.getDelta(); }
  }
  document.addEventListener('visibilitychange', onVisibility);

  // ---------- Calidad adaptativa ----------
  // options.quality: 'auto' (por defecto) | 'high' | 'low'. En 'auto', si la media de fps < 25 durante 2 s, baja a 'low'.
  let quality = 'high';
  let qAcc = 0, qFrames = 0, qWarm = 0;
  function setQuality(q) {
    if (q === quality) return;
    quality = q;
    const low = q === 'low';
    renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    resize();
    renderer.shadowMap.enabled = !low;
    sun.castShadow = !low;
    scene.traverse((o) => {
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) m.needsUpdate = true;
    });
    for (const d of cellDecor) d.visible = !low;
    for (const im of trees.children) {
      if (im.userData.fullCount == null) im.userData.fullCount = im.count;
      im.count = low ? Math.floor(im.userData.fullCount * 0.4) : im.userData.fullCount;
    }
    fx.particleScale = low ? 0.4 : 1;
  }
  function adaptQuality(dt) {
    if ((options.quality || 'auto') !== 'auto' || quality === 'low' || document.hidden) return;
    qWarm += dt;
    if (qWarm < 2.5) return; // ignora la compilación inicial de shaders
    qAcc += dt; qFrames++;
    if (qAcc >= 2) {
      const fps = qFrames / qAcc;
      qAcc = 0; qFrames = 0;
      if (fps < 25) { console.info(`[board3d] ${fps.toFixed(1)} fps: calidad reducida`); setQuality('low'); }
    }
  }

  // ---------- Tamaño ----------
  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(quality === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // En pantallas verticales alejamos la cámara para que quepa el tablero a lo ancho
    const aspect = w / h;
    camera.fov = aspect < 0.8 ? 50 : 45;
    camera.updateProjectionMatrix();
    const homeK = aspect < 1.25 ? Math.max(1, Math.min(2.3, 1.25 / Math.max(aspect, 0.3) * 0.85)) : 1;
    // En vertical, vista más cenital (el tablero ocupa mejor la pantalla alta)
    if (aspect < 1) HOME_POS.set(0, 44, 15).normalize().multiplyScalar(HOME_BASE.length() * homeK * 0.92);
    else HOME_POS.copy(HOME_BASE).multiplyScalar(homeK);
    fogScale = homeK;
    applyNight(nightK);
    if (!userMovedCamera && camTweenId === 0) camera.position.copy(HOME_POS);
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(container); else window.addEventListener('resize', resize);
  resize();
  applyNight(0);
  if (options.quality === 'low') setQuality('low');

  function dispose() {
    disposed = true;
    renderer.setAnimationLoop(null);
    if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    if (hiddenTimer) clearInterval(hiddenTimer);
    canvasEl.removeEventListener('pointermove', onPointerMove);
    canvasEl.removeEventListener('pointerdown', onPointerDown);
    canvasEl.removeEventListener('pointerup', onPointerUp);
    canvasEl.removeEventListener('pointerleave', onPointerLeave);
    canvasEl.removeEventListener('pointercancel', onPointerCancel);
    controls.dispose();
    tweens.finishAll();
    fx.clear();
    const textures = new Set();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { for (const v of Object.values(m)) if (v && v.isTexture) textures.add(v); m.dispose(); }
    });
    for (const g of faceGeoCache.values()) g.dispose();
    for (const t of textures) t.dispose();
    for (const t of Object.values(iconCache)) t.dispose();
    scene.environment?.dispose();
    pmrem.dispose();
    renderer.dispose();
    canvasEl.remove();
    pieces.clear();
  }

  return {
    setState,
    playEvents,
    highlightMoves,
    highlightTargets,
    selectMove: (index) => selectMove(index, false),
    frameMoves,
    focusPlayer,
    dispose,
    // extras opcionales
    resetCamera,
    /** Coordenadas (px CSS, relativas al contenedor) del centro de una celda; útil para tooltips HTML y pruebas. */
    projectCell(cell) {
      const c = normCell(cell);
      if (!c) return null;
      const v = (c.key === '0' ? new THREE.Vector3(0, TOP, 3.2) : cellCenter(c)).project(camera);
      const rect = canvasEl.getBoundingClientRect();
      return { x: (v.x + 1) / 2 * rect.width, y: (1 - v.y) / 2 * rect.height };
    },
    resize,
    setQuality,
    get quality() { return quality; },
    setAnimationSpeed(k) { tweens.speed = Math.max(0.1, Number(k) || 1); },
    setNight(isNight, animate = false) { return animate ? animPhase({ isNight }) : applyNight(isNight ? 1 : 0); },
    get scene() { return scene; },
    get camera() { return camera; },
  };
}
