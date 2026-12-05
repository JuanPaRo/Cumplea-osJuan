// Constantes del motor (configurables por el diseñador).
export const RINGS = 15;          // anillos 1..15 (0 = cornucopia)
export const SECTORS = 24;        // casillas por anillo
export const START_RING = 5;      // anillo de inicio (sin movimiento angular)
export const NIGHT_EVERY = 5;     // cada cuántas rondas cae la noche (rondas 5, 10, 15...)
export const NIGHT_LENGTH = 1;    // cuántas rondas dura la noche
export const KILL_MARGIN = 3;     // ataque > defensa + KILL_MARGIN → muerte
export const WOUND_TURNS = 2;     // turnos propios que aguanta un herido sin medicina
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const ZONE_RADIUS = 3;     // zona de cartas "Zona": sectores a ±3 del jugador
export const ZONE_CORNUCOPIA_RINGS = 3; // zona desde la cornucopia: cornucopia + anillos 1..3
