# Activar la sala en la nube (Firebase) — guía paso a paso

Con la **sala en la nube** la partida se guarda en un servidor gratuito de Google (Firebase).
Así nadie se desconecta por mirar una notificación, y si alguien cierra la app la partida sigue.

No hace falta saber programar. Tardarás unos 10 minutos. Solo necesitas una cuenta de Google.

> Si ya creaste el proyecto y la configuración ya está pegada en `src/net/firebase-config.js`,
> salta directamente al **Paso 3** (crear la base de datos) y al **Paso 4** (pegar las reglas):
> sin ellos el juego no puede conectarse.

---

## Paso 1 — Crear el proyecto

1. Entra en **https://console.firebase.google.com** con tu cuenta de Google.
2. Pulsa **Crear un proyecto** (o «Agregar proyecto»).
3. Ponle un nombre, por ejemplo `arena-cornucopia`, y pulsa **Continuar**.
4. Cuando pregunte por **Google Analytics**, puedes desactivarlo (no hace falta). Pulsa **Crear proyecto**.
5. Espera a que termine y pulsa **Continuar**.

## Paso 2 — Añadir una app web

1. En la página principal del proyecto, pulsa el icono **`</>`** (Web).
2. Escribe un apodo, por ejemplo `arena`. **No** marques «Firebase Hosting». Pulsa **Registrar app**.
3. Aparecerá un trozo de código con algo así:

   ```js
   const firebaseConfig = {
     apiKey: "AIza...",
     authDomain: "arena-cornucopia.firebaseapp.com",
     databaseURL: "https://arena-cornucopia-default-rtdb.firebaseio.com",
     projectId: "arena-cornucopia",
     ...
   };
   ```

   Déjalo a mano (lo copiarás en el Paso 5). Pulsa **Ir a la consola**.

## Paso 3 — Crear la Realtime Database (¡imprescindible!)

1. En el menú de la izquierda: **Compilación** (o «Build») → **Realtime Database**.
2. Pulsa **Crear base de datos**.
3. **Ubicación**: elige la que quieras (por ejemplo **Estados Unidos (us-central1)** o **Bélgica (europe-west1)**).
   Apunta cuál elegiste. Pulsa **Siguiente**.
4. Elige **Comenzar en modo de prueba** y pulsa **Habilitar**.
5. Arriba verás la dirección de tu base de datos, que empieza por `https://` y es una de estas dos formas:
   - `https://arena-cornucopia-default-rtdb.firebaseio.com` (si elegiste Estados Unidos)
   - `https://arena-cornucopia-default-rtdb.europe-west1.firebasedatabase.app` (otras regiones)

   **Esa es tu `databaseURL`.** Cópiala.

## Paso 4 — Pegar las reglas de seguridad

El «modo de prueba» caduca a los 30 días. Para que funcione siempre:

1. En **Realtime Database**, abre la pestaña **Reglas**.
2. Borra todo lo que hay.
3. Abre el archivo [`database.rules.json`](../database.rules.json) de este repositorio (en GitHub, pulsa el archivo y luego el botón de **copiar** 📋 arriba a la derecha) y pégalo entero.
4. Pulsa **Publicar**.

Estas reglas solo permiten guardar salas de juego (`rooms/CÓDIGO`) con el formato correcto. Es suficiente para jugar entre amigos.

## Paso 5 — Poner la configuración en el juego

1. En GitHub, abre el repositorio y entra en `src/net/firebase-config.js`.
2. Pulsa el **lápiz** ✏️ («Edit this file»), arriba a la derecha.
3. Busca la línea que empieza por `export const firebaseConfig =`.
   - Si pone `null;`, cambia `null` por el objeto que copiaste en el Paso 2 (desde `{` hasta `}`), dejando el `;` al final.
   - Si ya tiene tus datos, solo revisa el punto siguiente.
4. **Comprueba la línea `databaseURL`**: tiene que ser exactamente la dirección del Paso 3 (punto 5), entre comillas.
   Si no existe esa línea, añádela debajo de `authDomain`, así:

   ```js
     databaseURL: "https://arena-cornucopia-default-rtdb.europe-west1.firebasedatabase.app",
   ```

5. Abajo (o arriba a la derecha) pulsa **Commit changes…** y otra vez **Commit changes**.
6. Espera 1 o 2 minutos a que GitHub Pages se actualice.

> Estos datos **no son secretos**: es normal que aparezcan en una página web pública.

## Paso 6 — Probar

1. Abre el juego (tu dirección de GitHub Pages). Si lo tenías abierto, recarga la página.
2. Debajo de los botones verás **Conexión online: sala en la nube**.
3. Pulsa **Crear sala online**. Si aparece el código de 5 letras, ¡ya funciona!
4. Pulsa **Compartir invitación** y mándalo a tus amigos.

### Si algo falla

- **«No se pudo conectar con el servidor de la partida…»**: casi siempre es la `databaseURL`.
  Compárala letra a letra con la de la página Realtime Database (Paso 3). También pasa si no has creado la base de datos.
- **Se queda en «Creando sala…» y luego da error de permisos**: revisa que publicaste las reglas (Paso 4).
- **El menú dice que la sala en la nube no está configurada**: el archivo `src/net/firebase-config.js` sigue con `null`
  o le falta `databaseURL`.
- Puedes ver las salas creadas en la consola, en **Realtime Database → Datos** (carpeta `rooms`).
  Las salas de más de 2 días se borran solas cuando alguien crea una sala nueva.

## ¿Cuánto cuesta?

Nada. El plan gratuito (Spark) permite 100 conexiones a la vez y 1 GB guardado; una partida ocupa unos pocos KB.
