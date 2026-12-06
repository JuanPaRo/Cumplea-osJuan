// =====================================================================
//  CONFIGURACIÓN DE LA SALA EN LA NUBE (Firebase Realtime Database)
// =====================================================================
//
//  Si esto valiera `null`, el juego usa la conexión directa entre
//  dispositivos (menos estable). Para activar las salas en la nube:
//
//   1. Sigue la guía docs/FIREBASE.md (crear el proyecto es gratis).
//   2. En la consola de Firebase copia el objeto de configuración de tu
//      app web: lo que va entre llaves { ... } después de
//      "const firebaseConfig =".
//   3. Sustituye la palabra  null  de abajo por ese objeto, por ejemplo:
//
//      export const firebaseConfig = {
//        apiKey: "AIza...",
//        authDomain: "mi-arena.firebaseapp.com",
//        databaseURL: "https://mi-arena-default-rtdb.europe-west1.firebasedatabase.app",
//        projectId: "mi-arena",
//        storageBucket: "mi-arena.appspot.com",
//        messagingSenderId: "123456789",
//        appId: "1:123456789:web:abcdef"
//      };
//
//   IMPORTANTE: debe aparecer la línea  databaseURL  (la dirección de tu
//   Realtime Database). Si no aparece, cópiala de la página
//   "Realtime Database" de la consola (arriba, empieza por https://).
//
//   Estos datos NO son secretos: es normal que estén en una web pública.
//
export const firebaseConfig = {
  apiKey: "AIzaSyAOTMbKWiwAe0YxxyVXr9ddk5TBYD-KNtY",
  authDomain: "arena-cornucopia.firebaseapp.com",
  // ↓↓↓ Dirección de tu Realtime Database. Si elegiste una región distinta de Estados Unidos
  //     (us-central1), cópiala de la consola; será del estilo
  //     https://arena-cornucopia-default-rtdb.europe-west1.firebasedatabase.app
  databaseURL: "https://arena-cornucopia-default-rtdb.firebaseio.com",
  projectId: "arena-cornucopia",
  storageBucket: "arena-cornucopia.firebasestorage.app",
  messagingSenderId: "672025458846",
  appId: "1:672025458846:web:3aa9790b0c2aaebfffe38f"
};

// ---------------------------------------------------------------------
//  No hace falta tocar nada de aquí para abajo.
// ---------------------------------------------------------------------

/**
 * Devuelve { config, emulator } o null si no hay sala en la nube disponible.
 * `?fbemu=host:puerto` en la URL usa el emulador local de Firebase (pruebas).
 */
export function resolveFirebaseConfig() {
  let emu = null;
  try { emu = new URLSearchParams(location.search).get('fbemu'); } catch (e) { /* */ }
  if (emu) {
    const [host, port] = emu.split(':');
    return {
      config: { apiKey: 'demo-key', projectId: 'demo-arena', appId: 'demo-app', databaseURL: 'https://demo-arena-default-rtdb.firebaseio.com' },
      emulator: { host: host || '127.0.0.1', port: Number(port) || 9000 },
    };
  }
  if (firebaseConfig && typeof firebaseConfig === 'object' && firebaseConfig.databaseURL) return { config: firebaseConfig, emulator: null };
  return null;
}

/** Explica por qué no está disponible (para el aviso del menú). */
export function firebaseConfigProblem() {
  if (resolveFirebaseConfig()) return null;
  if (firebaseConfig && !firebaseConfig.databaseURL) return 'Falta «databaseURL» en src/net/firebase-config.js (ver docs/FIREBASE.md).';
  return 'La sala en la nube aún no está configurada (ver docs/FIREBASE.md). Se usa la conexión directa.';
}
