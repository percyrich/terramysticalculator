import { CONFIG } from './config';
import type { PieceKind } from './enums';

// Every building kind, in the order the banks are listed.
export const ALL_BUILDINGS = [
  'Dwelling',
  'TradingPost',
  'Temple',
  'Stronghold',
  'Sanctuary',
] as const;

export type BuildingKind = (typeof ALL_BUILDINGS)[number];

export function buildingsPerPlayer(kind: PieceKind): number {
  switch (kind) {
    case 'Dwelling':
      return CONFIG.dwellingsPerPlayer;
    case 'TradingPost':
      return CONFIG.tradingPostsPerPlayer;
    case 'Temple':
      return CONFIG.templesPerPlayer;
    case 'Stronghold':
      return CONFIG.strongholdsPerPlayer;
    case 'Sanctuary':
      return CONFIG.sanctuariesPerPlayer;
    default:
      throw new RangeError(`Not a building: ${kind}`);
  }
}

// The building an upgrade to this kind replaces on the map; null for non-upgrades.
export function upgradedFrom(kind: PieceKind): PieceKind | null {
  switch (kind) {
    case 'TradingPost':
      return 'Dwelling';
    case 'Temple':
      return 'TradingPost';
    case 'Stronghold':
      return 'TradingPost';
    case 'Sanctuary':
      return 'Temple';
    default:
      return null;
  }
}

export function isUpgrade(kind: PieceKind): boolean {
  return upgradedFrom(kind) !== null;
}

// Every kind an existing building of this kind can be upgraded to.
export function upgradesOf(kind: PieceKind): readonly PieceKind[] {
  return ALL_BUILDINGS.filter((to) => upgradedFrom(to) === kind);
}

// For messages: "trading post", "temple", "special landscape", ...
export function buildingNoun(kind: PieceKind): string {
  switch (kind) {
    case 'TradingPost':
      return 'trading post';
    case 'Landscape':
      return 'special landscape';
    default:
      return kind.toLowerCase();
  }
}
