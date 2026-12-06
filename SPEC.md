# Arena de la Cornucopia — Especificación técnica (contrato compartido)

Juego de mesa digital, original, de supervivencia en una arena circular. El tema es genérico
(tributos, cornucopia, patrocinadores): **no** se usan nombres, personajes, logos, frases
ni arte de ninguna franquicia existente.

Stack: HTML + ES modules sin build. three.js vendorizado en `vendor/three.module.js`
(import map: `"three": "./vendor/three.module.js"`, `"three/addons/": "./vendor/addons/"`).
PeerJS global vía `<script src="vendor/peerjs.min.js">` (`window.Peer`).
Debe funcionar con `npx serve .` / `python3 -m http.server` y en GitHub Pages (estático).
Todo el texto visible está en **español**.

## Estructura
```
index.html            entrada (import map, HUD, contenedor 3D)
src/main.js           arranque e integración (agente UI/red)
src/engine/*.js       lógica pura, sin DOM (agente motor)
src/render/*.js       escena three.js (agente 3D)
src/net/*.js          multijugador PeerJS (agente UI/red)
src/ui/*.js, css      HUD, lobby, dados CSS 3D, modales (agente UI/red)
src/data/supplies.js  suministros (motor)
src/data/cards.js     mazos desafío / recompensa / patrocinio (motor; marcadores provisionales)
docs/GUIA.md          reglas para jugadores (agente docs)
tests/*.test.mjs      pruebas con `node --test` (motor)
```

## Tablero
- 24 sectores (casillas por anillo), 15 anillos. Anillo 0 = **Cornucopia** (una sola casilla central, `sector: null`).
- Anillos 1..15 hacia afuera. **Anillo de inicio = 5**.
- Celda: `{ ring, sector }`, `sector` 0..23 (sentido reloj crece). Clave: `"r:s"` o `"0"` para la cornucopia.

## Reglas (decisiones fijadas; el diseñador puede cambiarlas después)
1. Jugadores 2..12, colocados en sectores aleatorios distintos del anillo 5. Estado `start`.
2. Turno: el jugador lanza 2 dados (`ROLL`).
3. **Salida (estado `start`)**:
   - Si la **suma = 5** (1+4, 2+3): pierde su siguiente turno (`skipTurns += 1`), fin del turno.
   - Si sale un **5** en algún dado: elige
     a) `GO_CORNUCOPIA`: va a la cornucopia con el 5 y toma el suministro = valor del otro dado
        (si ambos son 5, el suministro es 5). Si ese suministro ya está tomado, se lanza 1 dado
        repetidamente hasta salir uno libre (si no queda ninguno, no toma nada).
     b) moverse normalmente con los dados (`CHOOSE_MOVE`), ver Movimiento.
   - Si no: se queda, fin del turno (no saca cartas).
4. **Movimiento**: cada dado se aplica en UNA dirección: `cw`, `ccw` (mismo anillo), `in`, `out` (radial).
   Opciones: dado A en dir1 y luego dado B en dir2 (cualquier orden), o la **suma** en una sola dirección.
   Se usan ambos dados. Prohibido moverse en sentido angular sobre el anillo 5 (anillo de inicio).
   `in` se detiene en la cornucopia (pasos sobrantes se pierden); `out` se detiene en el anillo 15.
   Desde la cornucopia, `out` puede salir por cualquier sector (el jugador elige). En la cornucopia no hay movimiento angular.
   El motor enumera los destinos legales únicos con su camino (`path`, lista de celdas); la UI los resalta y el jugador hace clic.
5. **Combate**: si al terminar el movimiento caes en la casilla de otro jugador vivo puedes `ATTACK` o `SKIP_ATTACK`
   (si hay varios, eliges objetivo). **A distancia**: con un arma con `range > 0` (Hacha 2, Arco 4) también son objetivos los rivales
   vivos no escondidos a distancia 1..range (`cellDistance`, pasos de movimiento; la cornucopia cuenta normal). Se evalúa tras moverse
   (o tras el suministro) y también si no hubo movimiento posible pero el turno tiene paso de combate; de noche no hay paso de combate
   salvo con café. `getAvailableActions` da `{type:'ATTACK', targetId, ranged, distance}`; `turn.targetDist = {id: distancia}`. Ataque = d6 + ataque base del arma. Defensa = d6 + ataque base del arma del defensor.
   - ataque > defensa + 3 → el defensor **muere**.
   - ataque > defensa → el defensor queda **herido** (si ya estaba herido, muere).
   - si no → no pasa nada.
6. **Herido**: `wounded = { turnsLeft: 2 }`. Si tiene/obtiene medicina se usa automáticamente y se cura.
   Al final de cada turno propio del herido sin curarse: `turnsLeft -= 1`; al llegar a 0 muere.
7. **Suministro tardío**: quien aún no tomó suministro y termina en la cornucopia puede tomarlo (`SUPPLY_ROLL`: tira 1 dado hasta uno libre).
8. **Cartas**: tras moverse (y atacar si aplica), el jugador saca 1 carta de **Desafío** y 1 de **Recompensa** y se aplican.
   **Si sacó dobles** en su tirada del turno, saca además 1 carta de **Patrocinio**.
   (Los turnos en que sigue en el anillo de inicio sin salir no sacan cartas; los dobles al salir sí cuentan.)
9. **Victoria**: último tributo vivo.

## Suministros (src/data/supplies.js) — provisionales
| n | nombre | tipo | ataque base | alcance (`range`) |
|---|--------|------|-------------|-------------------|
| 1 | Cuchillo | arma | 2 | 0 |
| 2 | Hacha | arma (arrojadiza) | 3 | 2 |
| 3 | Lanza | arma | 3 | 0 |
| 4 | Arco | arma | 4 | 4 |
| 5 | Botiquín | medicina (1 uso) | 0 | 0 |
| 6 | Espada | arma | 5 | 0 |
Sin arma: ataque base 0, alcance 0 (solo misma casilla). Cuchillo de patrocinio: alcance 0. `weaponRange(id)` en supplies.js.

## Cartas (src/data/cards.js) — formato
```js
{ id: 'R01', deck: 'reward'|'challenge'|'sponsor', title: '...', text: '...', effect: { type, value } }
```
Tipos de efecto que el motor debe soportar: `nothing`, `gainMedicine` (+value), `heal`, `wound`,
`atkBonus` (+value temporal hasta su próximo combate), `skipTurn` (value), `moveRandom` (value pasos en dirección aleatoria),
`moveToCornucopia`, `extraTurn`, `loseItem`, `gainWeapon` (value = id de suministro si libre), `damageOthersInRing`
(hiere a todos en el mismo anillo). ~10 cartas de ejemplo por mazo, marcadas como PROVISIONALES
(el diseñador mandará las reales).

## API del motor (src/engine/index.js)
```js
export function createGame(playerList /* [{id,name,color,isBot?}] */, rng = Math.random) -> state
export function applyAction(state, playerId, action, rng = Math.random) -> { state, events, error? }
  // inmutable (devuelve nuevo estado). Valida que sea el turno de playerId y el paso correcto.
export function getAvailableActions(state) -> [{type, ...}]     // para el jugador actual
export function botChooseAction(state, rng) -> action             // IA simple
export function cellKey(cell) ; export const RINGS=15, SECTORS=24, START_RING=5
```
state:
```js
{ phase:'playing'|'ended', round, players:[{ id,name,color,isBot, ring, sector, status:'start'|'active'|'dead',
   weapon:null|supplyId, items:{medicine:n}, wounded:null|{turnsLeft}, skipTurns, tookSupply, atkBonus }],
  supplies:{1:null|playerId,...6}, currentIndex,
  turn:{ step:'roll'|'startChoice'|'move'|'combat'|'supply'|'cards'|'end', dice:null|[a,b], isDouble, moves:[{dest, path, label}],
         targets:[playerId], drawn:[card] },
  decks:{challenge:[ids], reward:[ids], sponsor:[ids]}, discard:{...}, log:[string], winner:null|playerId }
```
actions: `ROLL`, `GO_CORNUCOPIA`, `CHOOSE_MOVE {index}`, `ATTACK {targetId}`, `SKIP_ATTACK`, `SUPPLY_ROLL`,
`DRAW_CARDS` (saca y aplica todas), `END_TURN`.
events (para animar, en orden): `{type:'dice', playerId, values}`, `{type:'move', playerId, path}`,
`{type:'supply', playerId, supplyId, rolls}`, `{type:'combat', attackerId, defenderId, atk, def, atkRoll, defRoll, result:'kill'|'wound'|'miss', ranged, distance, weapon}`,
`{type:'death', playerId, cause}`, `{type:'heal', playerId}`, `{type:'card', playerId, card}`, `{type:'skip', playerId}`,
`{type:'turn', playerId}`, `{type:'win', playerId}`, `{type:'log', text}`.

## API del render (src/render/board3d.js)
```js
export function createBoard3D(container) -> {
  setState(state),                 // sincroniza fichas (sin animación)
  playEvents(events) -> Promise,   // anima move (saltitos por casilla), combat (choque + partículas; si ranged: flecha parabólica
                                   // o hacha girando del atacante al defensor), death (cae/desvanece), supply, win
  highlightMoves(moves, onPick, { onSelect, frame }), // resalta destinos; onPick(index) confirma. highlightMoves([]) limpia.
                                   // Táctil: un toque (o cerca, radio ~48 px) selecciona → onSelect(index) y la UI muestra «Mover aquí»;
                                   // ratón / destino único / segundo toque: confirma. Arrastre > 10 px no cuenta. frame = {top,bottom} px
                                   // ocupados por la UI: la cámara encuadra los destinos en la zona libre.
  highlightTargets(ids, { frame }),// fichas atacables en rojo durante 'combat'
  selectMove(index|null), projectCell(cell) -> {x,y},
  focusPlayer(playerId),           // cámara suave hacia la ficha
  dispose()
}
```
## Red (src/net/)
**Por defecto: sala en la nube sin anfitrión** (`src/net/firebase-session.js`, Firebase Realtime Database, config en
`src/net/firebase-config.js`, reglas en `database.rules.json`, guía en `docs/FIREBASE.md`). Cada acción es un
`runTransaction` sobre `rooms/{CODE}/game = {version, stateJson, eventsJson, actor, at}` que revalida con `applyAction`.
Bots: los mueve el cliente conectado con clientId menor (o cualquiera tras 8 s). Ausentes: «Jugar por X (IA)» tras 3 min.

Alternativa: host autoritativo con PeerJS: el host ejecuta `applyAction` (RNG del host) y difunde `{type:'state', state, events}`.
Clientes envían `{type:'action', action}`. Lobby con código de sala (id del peer del host con prefijo `arena-`).
Modos: **Local (mismo dispositivo, pasar y jugar)**, **Crear sala online**, **Unirse con código**, y bots.

## Día y noche (regla nueva)
- Una **ronda** = cada jugador vivo juega un turno. Contador `state.round` (empieza en 1).
- **Cada 5 rondas cae la noche**: las rondas 5, 10, 15... son de noche (`NIGHT_EVERY = 5`, `NIGHT_LENGTH = 1` ronda; configurables en `src/engine/config.js`).
- `state.isNight: boolean`. Evento `{type:'phase', isNight}` cuando cambia.
- **De noche nadie se mueve**: el turno salta los pasos `roll/move/startChoice/combat/supply` y va directo a `cards`
  (se siguen sacando Desafío + Recompensa; sin dados no hay dobles → sin Patrocinio). Los jugadores en el anillo de inicio
  no sacan cartas y su turno pasa. Los heridos siguen descontando turnos.
  (Supuesto provisional; el diseñador puede ajustarlo.)
- El render transiciona la iluminación (sol → luna, cielo oscuro, antorchas/estrellas) con `setState` según `state.isNight`.

## Cartas REALES del diseñador (sustituyen a las provisionales)
Mazos (el número = copias en el mazo). Se barajan; al agotarse se rebaraja el descarte.
- Desafío = **Castigo** (`challenge`), Recompensa = **Ayuda** (`reward`), **Patrocinio** (`sponsor`).

### Castigo (15 cartas)
- 10× **Nada** — `nothing`.
- 1× **El volcán hizo erupción** — se sortea al azar pares o impares y mueren los jugadores en esas casillas (decisión del diseñador). `volcano`, evento `{type:'volcano', victims, parity:'odd'|'even'}`.
  Interpretación provisional: sectores numerados 1..24 para el jugador (sector+1); mueren quienes estén en sector impar
  (la cornucopia y el anillo de inicio cuentan igual, por su sector; la cornucopia no tiene sector → a salvo).
- 1× **Unas ardillas carnívoras te atacan** — `beastAttack`: tu número N (d6 + ataque base de tu arma) debe superar un dado (d6) de la bestia; si no, quedas **herido** (si ya lo estabas, mueres).
- 1× **Unos flamencos de pico filoso te atacan** — `beastAttack`, igual.
- 1× **Niebla venenosa se expande** (Zona) — `poisonFog`: la zona son los sectores a ±3 del tuyo (7 sectores, todos los anillos; si estás en la cornucopia, toda la cornucopia + anillos 1..3). Lanzas los dados y huyes (movimiento normal, el motor da las opciones con `turn.step='escape'`); si terminas dentro de la zona mueres. Los demás jugadores dentro de la zona no se ven afectados (provisional).
- 1× **Unas aves imitadoras te torturan imitando la voz de tu familia** (Zona) — `zoneSkip`: tú y todos los jugadores en tu zona (misma definición) pierden el siguiente turno.

### Ayuda (20 cartas)
- 10× **Un patrocinador te manda un regalo** — `drawSponsor`: sacas una carta de Patrocinio.
- 1× **Te escondes en una cueva** — `hide`: no te mueves en tu siguiente turno, pero nadie puede atacarte hasta que termine ese turno (`hidden: true`; inmune a combates y bestias).
- 4× **Conseguiste comida** — `extraMove`: tira los dados de nuevo para moverte (otro movimiento inmediato, con posible combate; sin nuevas cartas; sus dobles NO dan patrocinio).
- 3× **Conseguiste hierbas curativas** — `gainMedicine` 1 (se usa automáticamente si estás herido).
- 2× **El enemigo más cercano se resbala y pierde un turno** — `nearestSkip`: el jugador vivo más cercano (distancia en pasos de movimiento: radial + angular) pierde un turno.

### Patrocinio (7 cartas)
- 1× **Café** — `coffee`: obtienes una ficha de café; en una ronda de noche puedes moverte normalmente mientras los demás duermen (se gasta al usarla, automáticamente o con botón).
- 4× **Medicina** — `gainMedicine` 1.
- 2× **Te mandan un cuchillo** — `gainKnife`: obtienes un Cuchillo (ataque 2) si tu arma actual es peor; no ocupa el suministro 1 de la cornucopia.

La regla de los dobles se mantiene: dobles en tu turno → 1 carta de Patrocinio.
