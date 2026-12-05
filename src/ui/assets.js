// Imágenes opcionales (docs/PROMPTS-IMAGENES.md). Si no existen, la UI usa el diseño CSS.
// Si existe assets/manifest.json (lista de rutas, generada con `npm run assets`), solo se piden
// las imágenes listadas y no aparecen errores 404 en la consola. Sin manifiesto, se prueba cada una.
const cache = new Map();
let manifest = null;

function loadManifest() {
  if (!manifest) {
    manifest = fetch('assets/manifest.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((list) => (Array.isArray(list) ? new Set(list.map((x) => String(x).replace(/^\.?\//, ''))) : null))
      .catch(() => null);
  }
  return manifest;
}

/** Resuelve la URL si la imagen carga; null si no existe. Resultado cacheado. */
export function probeImage(url) {
  if (!cache.has(url)) {
    cache.set(url, loadManifest().then((set) => {
      if (set && !set.has(url)) return null;
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(url);
        img.onerror = () => resolve(null);
        img.src = url;
      });
    }));
  }
  return cache.get(url);
}

/** Aplica una imagen como fondo (o <img src>) solo si existe. */
export async function applyImage(el, url, { asBackground = true, className = 'has-img' } = {}) {
  const ok = await probeImage(url);
  if (!ok || !el) return false;
  if (asBackground) el.style.backgroundImage = `url("${ok}")`;
  else el.src = ok;
  el.classList.add(className);
  return true;
}

export const ASSET = {
  logo: 'assets/logo.png',
  menuBg: 'assets/menu-fondo.jpg',
  victory: 'assets/victoria.jpg',
  cardBack: (deck) => `assets/cards/reverso-${{ challenge: 'castigo', reward: 'ayuda', sponsor: 'patrocinio' }[deck] || 'castigo'}.jpg`,
  card: (art) => `assets/cards/${art}.jpg`,
  item: (name) => `assets/items/${name}.png`,
  tribute: (n) => `assets/tributes/tributo-${String(n).padStart(2, '0')}.jpg`,
};

const ITEM_FILES = { 1: 'item-1-cuchillo', 2: 'item-2-hacha', 3: 'item-3-lanza', 4: 'item-4-arco', 5: 'item-5-botiquin', 6: 'item-6-espada' };
export const itemFile = (supplyId) => ITEM_FILES[supplyId];

/** Nombre del arte de una carta: campo `art` o deducido del efecto/título. */
export function cardArt(card) {
  if (!card) return null;
  if (card.art) return card.art;
  const t = (card.effect && card.effect.type) || '';
  const title = (card.title || '').toLowerCase();
  switch (t) {
    case 'nothing': return 'castigo-nada';
    case 'volcano': return 'castigo-volcan';
    case 'beastAttack': return title.includes('flamenco') ? 'castigo-flamencos' : 'castigo-ardillas';
    case 'poisonFog': return 'castigo-niebla';
    case 'zoneSkip': return 'castigo-charlajos';
    case 'drawSponsor': return 'ayuda-regalo';
    case 'hide': return 'ayuda-cueva';
    case 'extraMove': return 'ayuda-comida';
    case 'gainMedicine': return card.deck === 'sponsor' ? 'patrocinio-medicina' : 'ayuda-hierbas';
    case 'nearestSkip': return 'ayuda-resbalon';
    case 'coffee': return 'patrocinio-cafe';
    case 'gainKnife': return 'patrocinio-cuchillo';
    default: return null;
  }
}
