import { PLAYER_COLORS, type PlayerColor, type Terrain } from './enums';

// The terrain wheel: seven basic terrains in cycle order by color
// (Red, Yellow, Brown, Black, Blue, Green, Gray, and back to Red).
export const TERRAIN_WHEEL = [
  'Wasteland',
  'Desert',
  'Plains',
  'Swamp',
  'Lake',
  'Forest',
  'Mountain',
] as const;

export type BasicTerrain = (typeof TERRAIN_WHEEL)[number];

export function isBasicTerrain(terrain: Terrain): terrain is BasicTerrain {
  return (TERRAIN_WHEEL as readonly string[]).includes(terrain);
}

// The color of a terrain: its place on the wheel; White for Ice, Orange for Volcano.
export function colorOfTerrain(terrain: Terrain): PlayerColor {
  if (terrain === 'Ice') return 'White';
  if (terrain === 'Volcano') return 'Orange';
  if (terrain === 'River') {
    throw new RangeError('Rivers have no color.');
  }
  const index = (TERRAIN_WHEEL as readonly Terrain[]).indexOf(terrain);
  const color = PLAYER_COLORS[index];
  if (color === undefined) {
    throw new RangeError(`Unknown terrain: ${terrain}`);
  }
  return color;
}

// Spades needed to turn one basic terrain into another: shortest distance around the wheel.
// Returns null if either terrain is not a basic terrain (River, Ice, Volcano).
export function spadesBetween(from: Terrain, to: Terrain): number | null {
  const a = (TERRAIN_WHEEL as readonly Terrain[]).indexOf(from);
  const b = (TERRAIN_WHEEL as readonly Terrain[]).indexOf(to);
  if (a < 0 || b < 0) return null;
  const steps = Math.abs(a - b);
  return Math.min(steps, TERRAIN_WHEEL.length - steps);
}

// True if two basic terrains sit directly next to each other on the terrain wheel.
export function areWheelNeighbors(a: Terrain, b: Terrain): boolean {
  return spadesBetween(a, b) === 1;
}
