# Arena de la Cornucopia

Juego de mesa digital, original, de supervivencia en una arena circular en 3D. De 2 a 12 tributos parten del anillo de inicio, corren hacia la **Cornucopia** central en busca de armas y suministros, se enfrentan entre sí, sobreviven a los castigos de la arena y reciben regalos de sus patrocinadores. Gana el último tributo en pie.

- Tablero 3D con three.js: 15 anillos, 24 sectores y la Cornucopia en el centro.
- Ciclo de día y noche.
- Partidas locales (pasar el dispositivo), online entre navegadores (P2P) y con bots.
- Sin compilación: HTML + módulos ES. Funciona como sitio estático (GitHub Pages).
- Todo en español.

Reglas completas: [docs/GUIA.md](docs/GUIA.md).

![Captura del juego](docs/captura.png)

## Ejecutar en local

Los módulos ES no funcionan abriendo `index.html` con doble clic: hace falta un servidor local. Desde la carpeta del proyecto, elige una opción:

```
npm start
```

(si el proyecto tiene `package.json`; si no, equivale a `npx serve .`)

```
python3 -m http.server 8080
```

Después abre `http://localhost:8080` (o la dirección que indique `serve`) en el navegador.

Pruebas del motor:

```
node --test tests/
```

## Publicar en GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo `arena-cornucopia`), público.
2. En la carpeta del proyecto:

```
git init
git add .
git commit -m "Primera versión"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/arena-cornucopia.git
git push -u origin main
```

3. En GitHub, entra en el repositorio → **Settings** → **Pages**.
4. En **Build and deployment**, elige **Source: Deploy from a branch**, rama **main** y carpeta **/ (root)**. Pulsa **Save**.
5. Espera uno o dos minutos. El juego quedará en `https://TU-USUARIO.github.io/arena-cornucopia/`.

Todas las rutas son relativas y las librerías están en `vendor/`, así que no hace falta configurar nada más.

## Multijugador

- **Local**: todos en el mismo dispositivo, pasándolo en cada turno.
- **Online**: se usa [PeerJS](https://peerjs.com/) (WebRTC) para conectar los navegadores directamente (P2P).
  - Quien **crea la sala** es el **anfitrión autoritativo**: ejecuta el motor del juego (incluidos los dados) y envía el estado completo a todos tras cada acción.
  - Los demás **se unen con el código de sala** y solo envían sus acciones (`{type:'action', action}`); reciben `{type:'state', state, events}`.
  - El código de sala es el id del peer del anfitrión (con el prefijo `arena-`).
  - Para encontrarse, los navegadores usan por defecto el **broker público gratuito de PeerJS**. No hace falta servidor propio; si quieres uno, puedes desplegar `peerjs-server` y apuntar la configuración de `src/net/` a él.
  - El anfitrión debe mantener la pestaña abierta: si la cierra, la partida termina.
  - Algunas redes muy restrictivas (NAT simétrico, cortafuegos corporativos) pueden impedir la conexión P2P.
- **Bots**: el anfitrión (o el dispositivo local) juega por ellos con una IA sencilla.

## Estructura del proyecto

```
index.html            entrada: import map, HUD y contenedor 3D
src/main.js           arranque e integración
src/engine/           lógica del juego pura, sin DOM (reglas, turnos, combate, cartas, IA)
src/engine/config.js  parámetros ajustables (p. ej. frecuencia de la noche)
src/render/           escena 3D con three.js (tablero, fichas, animaciones, día/noche)
src/net/              multijugador con PeerJS
src/ui/               HUD, lobby, dados, ventanas y estilos
src/data/supplies.js  suministros de la Cornucopia
src/data/cards.js     mazos de cartas
vendor/               three.js y PeerJS incluidos (sin CDN)
docs/GUIA.md          reglas para jugadores
docs/CARTAS-PLANTILLA.md  plantilla para que el diseñador envíe cartas
tests/                pruebas del motor (node --test)
```

## Cómo agregar cartas

Las cartas están en `src/data/cards.js`. Cada carta es un objeto:

```js
{ id: 'A04', deck: 'reward', title: 'Conseguiste hierbas curativas',
  text: 'Ganas 1 medicina.', effect: { type: 'gainMedicine', value: 1 } }
```

- `id`: identificador único (texto).
- `deck`: mazo: `'challenge'` (Castigo), `'reward'` (Ayuda) o `'sponsor'` (Patrocinio).
- `title`: título visible.
- `text`: texto visible de la carta.
- `effect.type`: tipo de efecto (tabla siguiente).
- `effect.value`: número opcional que usa el efecto.

Si una carta tiene varias copias en el mazo, sigue la convención del propio archivo (un campo de copias si existe, o repetir la entrada con ids distintos).

Tipos de efecto soportados por el motor:

| type | qué hace | value |
|------|----------|-------|
| `nothing` | No pasa nada | — |
| `gainMedicine` | Ganas medicinas (se usan solas si estás herido) | cantidad |
| `heal` | Cura la herida | — |
| `wound` | Hiere al jugador | — |
| `atkBonus` | Bonificación de ataque hasta su próximo combate | puntos |
| `skipTurn` | Pierde turnos | turnos |
| `moveRandom` | Se mueve en una dirección aleatoria | pasos |
| `moveToCornucopia` | Va a la Cornucopia | — |
| `extraTurn` | Juega otro turno | — |
| `loseItem` | Pierde su arma u objeto | — |
| `gainWeapon` | Recibe el suministro indicado si está libre | id de suministro (1-6) |
| `damageOthersInRing` | Hiere a todos los demás de su anillo | — |
| `volcano` | Sortea pares o impares (1..24); mueren los jugadores en esos sectores | — |
| `beastAttack` | d6 + arma contra d6 de la bestia; si no lo supera, herido | — |
| `poisonFog` | Huye con un movimiento; si acaba en la zona, muere | — |
| `zoneSkip` | Él y los jugadores de su zona pierden el siguiente turno | — |
| `drawSponsor` | Saca una carta de Patrocinio | — |
| `hide` | Escondido: inmune hasta el final de su siguiente turno, sin moverse | — |
| `extraMove` | Vuelve a tirar y moverse (sin cartas nuevas ni patrocinio) | — |
| `nearestSkip` | El rival vivo más cercano pierde un turno | — |
| `coffee` | Ficha de café: permite moverse de noche | — |
| `gainKnife` | Recibe un Cuchillo si su arma es peor (no usa el de la Cornucopia) | — |

Para añadir un efecto nuevo hay que implementarlo en `src/engine/` y añadir una prueba en `tests/`. Para proponer cartas sin tocar código, rellena [docs/CARTAS-PLANTILLA.md](docs/CARTAS-PLANTILLA.md).

## Licencia y créditos

Juego original. three.js (MIT) y PeerJS (MIT) se incluyen en `vendor/` con sus licencias.
