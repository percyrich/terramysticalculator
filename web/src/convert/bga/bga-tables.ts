import {
  FACTION_LIST,
  type Faction,
  type FinalScoringTile,
  type PieceKind,
  type Terrain,
  type Track,
} from '@core/index';
import { BgaFormatError } from './bga-game';

// BGA's numbers and names for Terra Mystica's pieces, and Core's. Matched by what each tile does
// (the type tables in gameui.gamedatas carry BGA's descriptions).

// gamedatas.scoring_tiles[round].scoring_type -> Core RoundTiles id.
const ROUND_TILE_IDS: ReadonlyMap<number, number> = new Map([
  [1, 2],
  [2, 1],
  [3, 7],
  [4, 3],
  [5, 6],
  [6, 0],
  [7, 4],
  [8, 5],
  [9, 8],
]);

// gamedatas.bonus_cards[id].bonus_type -> Core PassTiles id.
const PASS_TILE_IDS: ReadonlyMap<number, number> = new Map([
  [1, 6],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 1],
  [6, 8],
  [7, 7],
  [8, 2],
  [9, 4],
  [10, 9],
]);

// favor_type -> Core Favors id.
const FAVOR_IDS: ReadonlyMap<number, number> = new Map([
  [1, 2],
  [2, 5],
  [3, 8],
  [4, 11],
  [5, 1],
  [6, 4],
  [7, 7],
  [8, 10],
  [9, 0],
  [10, 3],
  [11, 6],
  [12, 9],
]);

// town_type -> Core KeyTiles id.
const KEY_TILE_IDS: ReadonlyMap<number, number> = new Map([
  [1, 0],
  [2, 1],
  [3, 2],
  [4, 3],
  [5, 4],
  [6, 6],
  [7, 5],
  [8, 7],
]);

// power action_id -> Core PowerActions id (BGA has 7 coins and 2 workers the other way round).
const POWER_ACTION_IDS: ReadonlyMap<number, number> = new Map([
  [1, 0],
  [2, 1],
  [3, 3],
  [4, 2],
  [5, 4],
  [6, 5],
]);

const FACTION_BY_LOWER: ReadonlyMap<string, Faction> = new Map(
  FACTION_LIST.map((f) => [f.toLowerCase(), f]),
);

function look(table: ReadonlyMap<number, number>, key: number, what: string): number {
  const id = table.get(key);
  if (id === undefined) {
    throw new BgaFormatError(`Unknown ${what} ${key}.`);
  }
  return id;
}

export function bgaRoundTile(bgaType: number): number {
  return look(ROUND_TILE_IDS, bgaType, 'scoring tile type');
}

export function bgaPassTile(bgaType: number): number {
  return look(PASS_TILE_IDS, bgaType, 'bonus card type');
}

export function bgaFavor(bgaType: number): number {
  return look(FAVOR_IDS, bgaType, 'favour tile type');
}

export function bgaKeyTile(bgaType: number): number {
  return look(KEY_TILE_IDS, bgaType, 'town tile type');
}

export function bgaPowerAction(bgaId: number): number {
  return look(POWER_ACTION_IDS, bgaId, 'power action');
}

// order_space_id (cos_no): 0 is the 1-step space (the priest comes back), 1-4 the 3, 2, 2, 2 spaces.
export function bgaPriestSlot(cosNo: number): number {
  return cosNo === 0 ? 4 : cosNo - 1;
}

// cult_id 1-4, or a name such as "Cult of Earth" / "earth".
export function bgaToTrack(text: string): Track {
  const t = text.trim().toLowerCase();
  if (t === '1' || t.includes('fire')) return 'Fire';
  if (t === '2' || t.includes('water')) return 'Water';
  if (t === '3' || t.includes('earth')) return 'Earth';
  if (t === '4' || t.includes('air')) return 'Air';
  throw new BgaFormatError(`Unknown cult "${text}".`);
}

export function bgaToTerrain(text: string): Terrain {
  switch (text.trim().toLowerCase()) {
    case 'plains':
      return 'Plains';
    case 'swamp':
      return 'Swamp';
    case 'lakes':
    case 'lake':
      return 'Lake';
    case 'forest':
      return 'Forest';
    case 'mountains':
    case 'mountain':
      return 'Mountain';
    case 'wasteland':
      return 'Wasteland';
    case 'desert':
      return 'Desert';
    case 'ice':
      return 'Ice';
    case 'volcano':
      return 'Volcano';
    case 'river':
      return 'River';
    default:
      throw new BgaFormatError(`Unknown terrain "${text}".`);
  }
}

export function bgaToBuilding(text: string): PieceKind {
  switch (text.trim().toLowerCase()) {
    case 'dwelling':
      return 'Dwelling';
    case 'tradinghouse':
      return 'TradingPost';
    case 'temple':
      return 'Temple';
    case 'stronghold':
      return 'Stronghold';
    case 'sanctuary':
      return 'Sanctuary';
    case 'landscape':
      return 'Landscape';
    default:
      throw new BgaFormatError(`Unknown structure "${text}".`);
  }
}

// BGA's faction type ("chaosmagicians") -> Core's Faction.
export function bgaToFaction(bgaType: string): Faction {
  const t = bgaType.trim().toLowerCase();
  if (t === 'theenlightened') return 'Enlightened';
  if (t === 'golddiggers') return 'Prospectors'; // BGA's name for them (its factions table says "Prospectors")
  const found = FACTION_BY_LOWER.get(t);
  if (found !== undefined) return found;
  throw new BgaFormatError(`Unknown faction "${bgaType}".`);
}

// fire_ice_end_scoring_tile: index 4 is "Greatest Distance" (seen); the others are matched by their title.
export function bgaToFinalScoring(
  index: string | null,
  title: string | null,
): FinalScoringTile | null {
  const t = (title ?? '').toLowerCase();
  if (index === '4' || t.includes('distance')) return 'Distance';
  if (t.includes('stronghold') || t.includes('sanctuary')) return 'StrongholdSanctuary';
  if (t.includes('cluster') || t.includes('settlement')) return 'Clusters';
  if (t.includes('edge') || t.includes('border') || t.includes('outpost')) return 'Edges';
  return null;
}

export const BgaTables = {
  roundTile: bgaRoundTile,
  passTile: bgaPassTile,
  favor: bgaFavor,
  keyTile: bgaKeyTile,
  powerAction: bgaPowerAction,
  priestSlot: bgaPriestSlot,
  toTrack: bgaToTrack,
  toTerrain: bgaToTerrain,
  toBuilding: bgaToBuilding,
  toFaction: bgaToFaction,
  toFinalScoring: bgaToFinalScoring,
} as const;
