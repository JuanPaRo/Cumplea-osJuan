// 12 colores de tributo.
export const COLORS = [
  { id: 'rojo', name: 'Rojo', hex: '#e5484d' },
  { id: 'naranja', name: 'Naranja', hex: '#f5862e' },
  { id: 'ambar', name: 'Ámbar', hex: '#f2c230' },
  { id: 'lima', name: 'Lima', hex: '#9bd13b' },
  { id: 'verde', name: 'Verde', hex: '#2fae64' },
  { id: 'turquesa', name: 'Turquesa', hex: '#1fbfa8' },
  { id: 'cian', name: 'Cian', hex: '#35c4ec' },
  { id: 'azul', name: 'Azul', hex: '#3d7bf0' },
  { id: 'indigo', name: 'Índigo', hex: '#6d5ef2' },
  { id: 'violeta', name: 'Violeta', hex: '#b05cf0' },
  { id: 'rosa', name: 'Rosa', hex: '#ec4f9c' },
  { id: 'blanco', name: 'Blanco', hex: '#e8e4da' },
];

export function firstFreeColor(taken, preferred) {
  const set = new Set(taken);
  if (preferred && !set.has(preferred)) return preferred;
  const c = COLORS.find((c) => !set.has(c.hex));
  return c ? c.hex : COLORS[0].hex;
}

const BOT_NAMES = ['Brasa', 'Sauce', 'Cuervo', 'Ortiga', 'Pedernal', 'Niebla', 'Jade', 'Halcón', 'Roble', 'Ceniza', 'Lince', 'Tormenta'];
export function botName(takenNames) {
  const set = new Set(takenNames);
  const n = BOT_NAMES.find((b) => !set.has(b) && !set.has(b + ' (bot)'));
  return n || 'Bot ' + (takenNames.length + 1);
}
