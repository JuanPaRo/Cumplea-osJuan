// Suministros de la cornucopia (PROVISIONALES). n = valor del dado.
// range = alcance en casillas (pasos de movimiento) de un ataque a distancia; 0 = solo misma casilla.
export const SUPPLIES = {
  1: { id: 1, name: 'Cuchillo', type: 'weapon', atk: 2, range: 0 },
  2: { id: 2, name: 'Hacha', type: 'weapon', atk: 3, range: 2 },   // arrojadiza
  3: { id: 3, name: 'Lanza', type: 'weapon', atk: 3, range: 0 },
  4: { id: 4, name: 'Arco', type: 'weapon', atk: 4, range: 4 },
  5: { id: 5, name: 'Botiquín', type: 'medicine', atk: 0, range: 0 },
  6: { id: 6, name: 'Espada', type: 'weapon', atk: 5, range: 0 },
};

export const SUPPLY_IDS = [1, 2, 3, 4, 5, 6];

/** Ataque base de un arma (null → sin arma → 0). */
export function weaponAtk(weaponId) {
  if (weaponId == null) return 0;
  const s = SUPPLIES[weaponId];
  return s && s.type === 'weapon' ? s.atk : 0;
}

/** Alcance a distancia de un arma (null → sin arma → 0 = solo misma casilla). */
export function weaponRange(weaponId) {
  if (weaponId == null) return 0;
  const s = SUPPLIES[weaponId];
  return s && s.type === 'weapon' ? s.range || 0 : 0;
}

export function supplyName(id) {
  return SUPPLIES[id] ? SUPPLIES[id].name : 'nada';
}
