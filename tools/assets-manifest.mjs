// Genera assets/manifest.json con la lista de imágenes disponibles (evita 404 en la consola).
// Uso: npm run assets   (ejecutar cada vez que se añadan o quiten imágenes en assets/)
import { readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dir = join(root, 'assets');
const out = [];
function walk(d) {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(name)) out.push(relative(root, p).split(sep).join('/'));
  }
}
if (existsSync(dir)) walk(dir);
out.sort();
writeFileSync(join(dir, 'manifest.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`assets/manifest.json: ${out.length} imágenes`);
