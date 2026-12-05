# Plantilla de cartas — Arena de la Cornucopia

Usa esta plantilla para enviar o modificar las cartas del juego. Ya está **rellenada con las cartas actuales** del diseñador: cambia lo que quieras, añade filas o borra las que sobren, y envía el archivo.

## Cómo rellenarla

- **id**: código único. Usa la letra del mazo y un número: **C** = Castigo, **A** = Ayuda, **P** = Patrocinio (C01, A01, P01…).
- **copias**: cuántas veces aparece la carta en el mazo.
- **título**: nombre corto que se ve en la carta.
- **texto**: lo que se lee en la carta (puede ser una frase de ambientación más la regla).
- **efecto**: qué hace en el juego. Usa uno de los efectos de la lista final; si necesitas uno nuevo, descríbelo con palabras y lo programaremos.
- **valor**: número asociado al efecto, si lo tiene (por ejemplo, cuántas medicinas). Déjalo vacío si no aplica.

## Mazo de Castigo (se saca 1 por turno)

| id | copias | título | texto | efecto | valor |
|----|--------|--------|-------|--------|-------|
| C01 | 10 | Nada | Te libras esta vez. | nothing | |
| C02 | 1 | El volcán hizo erupción | Se sortea pares o impares; mueren los jugadores en esas casillas. | volcano | |
| C03 | 1 | Unas ardillas carnívoras te atacan | Lanza un dado y suma tu arma; si no superas el dado de la bestia, quedas herido. | beastAttack | |
| C04 | 1 | Unos flamencos de pico filoso te atacan | Lanza un dado y suma tu arma; si no superas el dado de la bestia, quedas herido. | beastAttack | |
| C05 | 1 | Niebla venenosa se expande | Zona. Lanza los dados y huye; si terminas dentro de la zona, mueres. | poisonFog | |
| C06 | 1 | Unas aves imitadoras te torturan imitando la voz de tu familia | Zona. Tú y todos los jugadores de tu zona pierden el siguiente turno. | zoneSkip | |
| | | | | | |

## Mazo de Ayuda (se saca 1 por turno)

| id | copias | título | texto | efecto | valor |
|----|--------|--------|-------|--------|-------|
| A01 | 10 | Un patrocinador te manda un regalo | Saca una carta de Patrocinio. | drawSponsor | |
| A02 | 1 | Te escondes en una cueva | No te mueves en tu siguiente turno, pero nadie puede atacarte hasta que termine. | hide | |
| A03 | 4 | Conseguiste comida | Tira los dados de nuevo para moverte. | extraMove | |
| A04 | 3 | Conseguiste hierbas curativas | Ganas 1 medicina. | gainMedicine | 1 |
| A05 | 2 | El enemigo más cercano se resbala y pierde un turno | El jugador vivo más cercano pierde un turno. | nearestSkip | |
| | | | | | |

## Mazo de Patrocinio (se saca 1 si sacas dobles, o por la carta de Ayuda "regalo")

| id | copias | título | texto | efecto | valor |
|----|--------|--------|-------|--------|-------|
| P01 | 1 | Café | Ficha de café: en una ronda de noche puedes moverte mientras los demás duermen. | coffee | |
| P02 | 4 | Medicina | Ganas 1 medicina. | gainMedicine | 1 |
| P03 | 2 | Te mandan un cuchillo | Obtienes un Cuchillo (ataque 2) si tu arma actual es peor. | gainKnife | |
| | | | | | |

## Dudas pendientes para el diseñador

Estas reglas se han interpretado provisionalmente. Indica si son correctas o cómo deberían funcionar:

- **Casillas pares/impares** (volcán, sorteo al azar):  se cuenta el número de sector del 1 al 24, en cualquier anillo; la Cornucopia está a salvo. ¿Correcto?
- **Zona** (niebla, aves imitadoras): ahora son 7 sectores (el tuyo y 3 a cada lado) en todos los anillos; desde la Cornucopia, la Cornucopia y los anillos 1 a 3. ¿Correcto?
- **Niebla venenosa**: ¿afecta también a los demás jugadores que estén en la zona? Ahora no.
- Respuestas / comentarios:

```
(escribe aquí)
```

## Efectos disponibles

| efecto | qué hace | usa valor |
|--------|----------|-----------|
| nothing | No pasa nada | No |
| gainMedicine | Ganas medicinas | Sí (cantidad) |
| heal | Te cura si estás herido | No |
| wound | Quedas herido | No |
| atkBonus | Suma al ataque en tu próximo combate | Sí (puntos) |
| skipTurn | Pierdes turnos | Sí (turnos) |
| moveRandom | Te mueves en una dirección al azar | Sí (pasos) |
| moveToCornucopia | Vas a la Cornucopia | No |
| extraTurn | Juegas otro turno | No |
| loseItem | Pierdes tu arma u objeto | No |
| gainWeapon | Recibes un suministro de la Cornucopia, si está libre | Sí (nº de suministro 1-6) |
| damageOthersInRing | Hiere a todos los demás de tu anillo | No |
| volcano | Sortea pares o impares; mueren los jugadores en esas casillas | No |
| beastAttack | Una bestia te ataca (dado + arma contra dado) | No |
| poisonFog | Huyes de la zona o mueres | No |
| zoneSkip | Tú y tu zona perdéis el siguiente turno | No |
| drawSponsor | Sacas una carta de Patrocinio | No |
| hide | Te escondes: inmune hasta el final de tu siguiente turno | No |
| extraMove | Vuelves a tirar y moverte | No |
| nearestSkip | El rival más cercano pierde un turno | No |
| coffee | Ficha de café para moverte de noche | No |
| gainKnife | Recibes un Cuchillo extra | No |
