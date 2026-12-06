# Guía del jugador — Arena de la Cornucopia

Bienvenido a la arena. Varios tributos empiezan repartidos alrededor de un gran círculo; en el centro brilla la **Cornucopia**, llena de armas y suministros. Corre a por ellos, esquiva a tus rivales (o enfréntate a ellos), sobrevive a los peligros de la arena… y sé el último en pie.

Las reglas marcadas con **(provisional)** son supuestos de esta versión: el diseñador del juego puede cambiarlas más adelante.

## Objetivo

Ser el **último tributo vivo**. En cuanto solo queda uno, la partida termina y ese jugador gana.

## El tablero

La arena es un círculo dividido en:

- **15 anillos** concéntricos, numerados del 1 (el más cercano al centro) al 15 (el borde exterior).
- **24 sectores** por anillo, como las porciones de una pizza, numerados del 1 al 24 en sentido horario. Cada casilla es la combinación de un anillo y un sector.
- La **Cornucopia** (anillo 0): una única casilla en el centro.
- El **anillo de inicio** es el **anillo 5**: ahí empiezan todos los tributos.

Vista esquemática (no están dibujados los 24 sectores ni los 15 anillos, solo la idea):

```
                 anillo 15 (borde)
          .-------------------------.
        /     .---------------.       \
       |    /   anillo 5 (inicio) \     |
       |   |    .-----------.     |    |
       |   |   /  anillos    \    |    |
       |   |  |    1 a 4      |   |    |
       |   |  |   [ CORNU- ]  |   |    |
       |   |  |   [ COPIA  ]  |   |    |
       |   |   \  (anillo 0) /    |    |
       |   |    '-----------'     |    |
       |    \  T  T  T  T  T  T  /     |
        \     '---------------'       /
          '-------------------------'
                anillos 6 a 15

   T = tributos repartidos en el anillo 5
   "in"  = hacia el centro      "out" = hacia el borde
   "cw"  = sentido horario      "ccw" = sentido antihorario
```

Direcciones de movimiento:

| Dirección | Significado |
|-----------|-------------|
| **Hacia dentro** (in) | Un anillo más cerca de la Cornucopia por paso |
| **Hacia fuera** (out) | Un anillo más cerca del borde por paso |
| **Horario** (cw) | Un sector a la derecha dentro del mismo anillo |
| **Antihorario** (ccw) | Un sector a la izquierda dentro del mismo anillo |

## Preparación

1. Pueden jugar de **2 a 12** tributos (personas o bots).
2. Cada tributo se coloca en un sector **al azar** del **anillo 5**, sin repetir sector.
3. Nadie lleva arma ni medicina al empezar.
4. Se barajan los tres mazos: **Castigo**, **Ayuda** y **Patrocinio**.
5. Se juega por turnos, uno detrás de otro. Una **ronda** termina cuando todos los tributos vivos han jugado un turno.

## Tu turno, paso a paso

1. **Lanza los 2 dados.**
2. Si aún estás en el anillo de inicio, mira la sección siguiente para saber si puedes salir.
3. **Muévete** usando los dos dados.
4. Si caes en la casilla de otro tributo, puedes **atacar**.
5. Si estás en la Cornucopia y aún no tienes suministro, puedes **tomar uno**.
6. **Saca cartas**: 1 de Castigo y 1 de Ayuda (y 1 de Patrocinio si sacaste dobles).
7. Termina el turno.

## Cómo salir del anillo de inicio

Mientras estés en el anillo 5 sin haber salido, cada turno lanzas los dados y miras el resultado:

- **La suma es 5** (1+4 o 2+3): ¡mala suerte! **Pierdes tu siguiente turno**. Tu turno acaba aquí.
- **Algún dado es un 5**: puedes salir. Eliges una de dos opciones:
  - **Correr a la Cornucopia**: usas el 5 para llegar al centro y tomas el suministro cuyo número coincide con el **otro dado**. Si sacaste **doble 5**, tomas el suministro 5.
  - **Moverte normalmente** con los dos dados (ver Movimiento).
- **Cualquier otra tirada**: te quedas en el anillo de inicio. Tu turno termina y **no sacas cartas**.

Ejemplos:

- Sacas **5 y 3**: puedes ir a la Cornucopia y tomar el suministro 3 (Lanza), o moverte con el 5 y el 3.
- Sacas **5 y 5**: vas a la Cornucopia y tomas el suministro 5 (Botiquín), o te mueves con los dos 5. Además son **dobles**, así que robarás Patrocinio.
- Sacas **2 y 3**: suman 5. Pierdes el próximo turno.
- Sacas **4 y 6**: no hay ningún 5. Te quedas esperando.

**¿Y si el suministro ya está tomado?** Se lanza 1 dado una y otra vez hasta que salga el número de un suministro libre. Si ya no queda ninguno, llegas a la Cornucopia con las manos vacías.

## La Cornucopia y los suministros

Cada suministro existe **una sola vez**: quien lo toma se lo queda.

| Nº | Suministro | Tipo | Ataque base | Alcance |
|----|------------|------|-------------|---------|
| 1 | Cuchillo | Arma | 2 | 0 (misma casilla) |
| 2 | Hacha | Arma arrojadiza | 3 | **2 casillas** |
| 3 | Lanza | Arma | 3 | 0 (misma casilla) |
| 4 | Arco | Arma a distancia | 4 | **4 casillas** |
| 5 | Botiquín | Medicina (1 uso) | 0 | — |
| 6 | Espada | Arma | 5 | 0 (misma casilla) |

Sin arma, tu ataque base es **0** y solo puedes atacar en tu casilla. El Cuchillo que manda un patrocinador tampoco tiene alcance.
**(provisional)**: los nombres y valores de esta tabla.

**Suministro tardío**: si todavía no has tomado ningún suministro y terminas tu movimiento en la Cornucopia, puedes tomar uno: lanzas 1 dado hasta que salga uno libre.

## Movimiento

Cada dado se aplica en **una sola dirección**. Tienes dos formas de moverte:

- **Dado por dado**: mueves lo que marca un dado en una dirección y luego lo que marca el otro en otra dirección (o en la misma). Puedes elegir el orden.
- **La suma**: mueves la suma de los dos dados en una única dirección.

Siempre se usan **los dos dados**.

Reglas importantes:

- **Prohibido moverse en sentido horario o antihorario sobre el anillo 5** (el anillo de inicio). Por él solo se puede cruzar hacia dentro o hacia fuera.
- Moviéndote **hacia dentro**, te detienes al llegar a la Cornucopia; los pasos que sobren se pierden.
- Moviéndote **hacia fuera**, te detienes en el anillo 15; los pasos que sobren se pierden.
- Desde la Cornucopia puedes salir **hacia fuera por el sector que elijas**. Dentro de la Cornucopia no hay movimiento horario/antihorario.

La app calcula todos los destinos posibles, acerca la cámara y los **resalta** en el tablero:
- Con **ratón**, al pasar por encima ves el camino y con un clic te mueves.
- En el **móvil**, toca la casilla iluminada (no hace falta acertar de lleno: vale tocar cerca). Se marca en verde con su camino
  y aparece el botón grande **«Mover aquí»** (o **«Cancelar»**). Si solo hay un destino posible, basta con un toque.
- También puedes elegir el destino en la **lista** del panel inferior.

### Ejemplos con un 3 y un 2

Estás en el **anillo 8, sector 10**:

- **3 hacia dentro y 2 en horario** → anillo 5… ¡alto! No puedes moverte en horario sobre el anillo 5. Esta combinación no es válida.
- **2 hacia dentro y 3 en horario** → anillo 6, sector 13. Válido.
- **3 en antihorario y 2 hacia fuera** → anillo 10, sector 7.
- **Suma (5) hacia dentro** → anillo 3, sector 10.
- **Suma (5) hacia fuera** → anillo 13, sector 10.

Estás en el **anillo 2, sector 1**:

- **Suma (5) hacia dentro** → llegas a la Cornucopia con 2 pasos y los otros 3 se pierden.

Estás en la **Cornucopia**:

- **3 hacia fuera** (por el sector 18, por ejemplo) y **2 en horario** → anillo 3, sector 20.

Saliendo del anillo de inicio con **5 y 2** desde el **anillo 5, sector 4**:

- **2 hacia fuera y 5 en horario** → anillo 7, sector 9.
- **Suma (7) hacia fuera** → anillo 12, sector 4.

## Combate

Si terminas tu movimiento en la casilla de **otro tributo vivo**, puedes **atacarle** o **dejarlo pasar**. Si hay varios, eliges a quién atacar.

**Ataques a distancia**: con el **Arco** (alcance 4) o el **Hacha** arrojadiza (alcance 2) también puedes atacar a rivales que estén
a **1..alcance casillas** de ti al terminar tu movimiento (o en tu turno de combate aunque no te hayas movido). La distancia se cuenta en
**pasos de movimiento** (anillos hacia dentro/fuera + sectores en horario/antihorario), y la Cornucopia cuenta como una casilla más
(desde el anillo 4 hay 4 pasos hasta ella). No puedes disparar a quien esté **escondido en una cueva**. Las fichas que tienes a tiro se
marcan **en rojo** y los botones dicen, por ejemplo, «Disparar a Ana (3 casillas)» o «Lanzar hacha a Ana (2 casillas)».
La fórmula es la misma que en cuerpo a cuerpo. De noche no hay combate (salvo quien se mueve con Café, que sí tiene su paso de combate).

- **Ataque** = 1 dado + ataque base de tu arma (+ bonificaciones de cartas).
- **Defensa** = 1 dado + ataque base del arma del defensor.

Resultado:

| Situación | Resultado |
|-----------|-----------|
| Ataque **supera la defensa en más de 3** | El defensor **muere** |
| Ataque **supera** la defensa (por 1, 2 o 3) | El defensor queda **herido** (si ya estaba herido, **muere**) |
| Ataque **igual o menor** que la defensa | No pasa nada |

### Ejemplos numéricos

- Atacas con **Espada** (5) y sacas un 4 → ataque **9**. El defensor no tiene arma (0) y saca un 2 → defensa **2**. 9 supera a 2 por 7 (más de 3): **el defensor muere**.
- Atacas con **Lanza** (3) y sacas un 4 → ataque **7**. El defensor tiene **Arco** (4) y saca un 2 → defensa **6**. 7 supera a 6 por 1: **queda herido**.
- Atacas con **Cuchillo** (2) y sacas un 3 → ataque **5**. El defensor tiene **Hacha** (3) y saca un 4 → defensa **7**. No superas: **no pasa nada**.
- Disparas con **Arco** (4) a un rival a 3 casillas y sacas un 5 → ataque **9**. Él tiene **Espada** (5) y saca un 1 → defensa **6**. Lo superas por 3: **queda herido**.
- Atacas sin arma y sacas un 6 → ataque **6**. El defensor, sin arma, saca un 2 → defensa **2**. Lo superas por 4: **muere**. (Por exactamente 3 solo lo habrías herido.)

## Heridas y medicina

- Un tributo herido tiene **2 turnos** para curarse.
- Al final de cada uno de **sus propios turnos** sin curarse, pierde un turno de margen. Cuando llega a 0, **muere**.
- Si tienes **medicina** (o la consigues mientras estás herido), se usa **automáticamente** y te curas.
- Si te vuelven a herir estando herido, mueres.

Ejemplo: te hieren en el turno de otro jugador. Juegas tu turno sin encontrar medicina → te queda 1. Juegas otro turno sin medicina → llegas a 0 y caes. Si en ese segundo turno una carta de Ayuda te da medicina, te curas al instante.

## Cartas

Después de moverte (y atacar, si lo hiciste) sacas cartas y se aplican de inmediato. Hay tres mazos:

- **Castigo**: peligros de la arena.
- **Ayuda**: hallazgos y golpes de suerte.
- **Patrocinio**: regalos de tus patrocinadores.

Cada turno sacas **1 carta de Castigo y 1 de Ayuda**. Si sacaste **dobles** en tu tirada del turno, sacas **además 1 de Patrocinio**.

Los turnos en los que sigues atrapado en el anillo de inicio **no sacan cartas**. Pero si sales con dobles (por ejemplo, 5 y 5), sí cuentan para el Patrocinio.

Los mazos se barajan al empezar; cuando uno se agota, se vuelve a barajar su descarte.

### Mazo de Castigo (15 cartas)

| Copias | Carta | Qué pasa |
|--------|-------|----------|
| 10 | **Nada** | Te libras esta vez. |
| 1 | **El volcán hizo erupción** | Se sortea al azar **pares o impares**: mueren todos los tributos que estén en esas casillas. |
| 1 | **Unas ardillas carnívoras te atacan** | Ataque de bestia (ver abajo). |
| 1 | **Unos flamencos de pico filoso te atacan** | Ataque de bestia (ver abajo). |
| 1 | **Niebla venenosa se expande** (Zona) | Lanzas los dados y huyes con un movimiento normal. Si terminas dentro de la zona, mueres. |
| 1 | **Unas aves imitadoras te torturan imitando la voz de tu familia** (Zona) | Tú y todos los tributos de tu zona perdéis el siguiente turno. |

**Ataque de bestia**: lanzas 1 dado y le sumas el ataque base de tu arma. La bestia lanza 1 dado. Si tu número **supera** al de la bestia, te libras; si no, quedas **herido** (y si ya lo estabas, mueres). Ejemplo: con Hacha (3) sacas un 2 → 5; la bestia saca 5 → no la superas, quedas herido.

**Casillas pares e impares (provisional)**: el volcán sortea al azar si arrasa las casillas pares o las impares. Los sectores se cuentan del 1 al 24 y cuenta el número de sector, sea cual sea el anillo (también el anillo de inicio). La Cornucopia no tiene sector, así que quien esté allí se salva del volcán.

**Zona (provisional)**: tu zona son los 7 sectores formados por el tuyo y los 3 de cada lado, en todos los anillos. Si estás en la Cornucopia, tu zona es la Cornucopia más los anillos 1 a 3. En la niebla venenosa, los demás tributos que estén dentro de la zona no se ven afectados (provisional).

### Mazo de Ayuda (20 cartas)

| Copias | Carta | Qué pasa |
|--------|-------|----------|
| 10 | **Un patrocinador te manda un regalo** | Sacas una carta de Patrocinio. |
| 1 | **Te escondes en una cueva** | En tu siguiente turno no te mueves, pero nadie puede atacarte (ni tributos ni bestias) hasta que termine ese turno. |
| 4 | **Conseguiste comida** | Vuelves a lanzar los dados y te mueves otra vez en el acto (puede haber combate). No sacas cartas nuevas y esos dobles no dan Patrocinio. |
| 3 | **Conseguiste hierbas curativas** | Ganas 1 medicina (se usa sola si estás herido). |
| 2 | **El enemigo más cercano se resbala y pierde un turno** | El tributo vivo más cercano a ti (contando pasos de movimiento) pierde un turno. |

### Mazo de Patrocinio (7 cartas)

| Copias | Carta | Qué pasa |
|--------|-------|----------|
| 1 | **Café** | Te quedas una ficha de café. En una ronda de noche puedes moverte normalmente mientras los demás duermen. Se gasta al usarla. |
| 4 | **Medicina** | Ganas 1 medicina. |
| 2 | **Te mandan un cuchillo** | Recibes un Cuchillo (ataque 2) si tu arma actual es peor. No es el Cuchillo de la Cornucopia, que sigue allí. |

## Día y noche (provisional)

- La partida empieza de día, en la ronda 1.
- **Cada 5 rondas cae la noche**: las rondas 5, 10, 15… son nocturnas y duran **1 ronda**.
- **De noche nadie se mueve**: no se lanzan dados, no hay movimiento, ni combate, ni suministros.
- De noche **sí se sacan cartas** de Castigo y Ayuda, pero como no hay dados tampoco hay dobles, así que **no hay Patrocinio**.
- Quien tenga una ficha de **Café** puede gastarla para moverse normalmente esa noche.
- Quien sigue en el anillo de inicio no saca cartas de noche: su turno simplemente pasa.
- Los heridos **siguen contando** sus turnos de noche.

El tablero se oscurece, aparece la luna y se encienden antorchas para que sepas cuándo es de noche.

## Victoria

Gana el **último tributo vivo**. ¡Que la suerte de los dados te acompañe!

## Cómo jugar en la app

### Modos de juego

- **Local (pasar y jugar)**: todos juegan en el mismo dispositivo. Cuando acabe tu turno, pasa el móvil, tableta u ordenador al siguiente jugador.
- **Crear sala online**: la app genera un **código de sala** de 5 letras. Pulsa **Compartir invitación** (o **Copiar enlace de invitación**) y mándalo por WhatsApp: tus amigos solo tienen que abrir el enlace, escribir su nombre y pulsar **Entrar**.
- **Unirse con código**: escribe el código que te han pasado y pulsa **Entrar** (o abre directamente el enlace de invitación).
- **Bots**: en la sala de espera cualquiera puede añadir jugadores controlados por el ordenador. Quien creó la sala pulsa **Empezar partida**.

### La sala en la nube (recomendado)

La partida se guarda en un servidor en la nube, no en el móvil de nadie. Por eso:

- Puedes **mirar una notificación, contestar un mensaje o apagar la pantalla** sin perder nada: al volver, la app se pone al día sola (verás el aviso «Te reconectaste»).
- **Nadie pierde su turno por salir un momento.** Si a alguien le toca y no está, los demás esperan. En la lista de tributos aparece con un punto gris y «ausente hace…».
- Si alguien lleva **más de 3 minutos ausente en su turno**, a los demás les aparece el botón **Jugar por… (IA)**: el ordenador jugará por él hasta que vuelva. En cuanto vuelve, recupera el control.
- **Si quien creó la sala se va, la partida sigue.**
- Si cierras la app sin querer, vuelve a abrir el enlace del juego: **entrarás solo en tu partida**, con tu mismo tributo (en el mismo móvil y navegador).
- Quien creó la sala puede **expulsar** a un jugador (botón ✕ junto a su nombre); la IA jugará por su tributo.
- Abajo a la izquierda hay un punto de conexión: **verde** = conectado, **ámbar** = reconectando, **rojo** = sin conexión. Si juegas sin conexión un momento, tu jugada se envía al volver.

Si la sala en la nube no está configurada, el menú lo avisa y se usa la **conexión directa entre dispositivos**: en ese modo el que crea la sala hace de anfitrión y debe mantener la app abierta y en primer plano durante toda la partida. Puedes elegir el tipo de conexión en **Conexión online**, debajo de los botones del menú.

### Controles

| Acción | Ratón | Pantalla táctil |
|--------|-------|-----------------|
| Rotar la cámara | Arrastrar | Arrastrar con un dedo |
| Acercar / alejar | Rueda del ratón | Pellizcar con dos dedos |
| Mover tu ficha | Clic en una casilla resaltada | Tocar la casilla resaltada (o cerca) y pulsar «Mover aquí» |

Los botones del panel (Lanzar dados, Ir a la Cornucopia, Atacar, Sacar cartas, Usar café, Terminar turno…) aparecen solo cuando puedes usarlos.
