import {
  FACTION_LIST,
  TRACKS,
  type Faction,
  type FinalScoringTile,
  type PieceKind,
  type Terrain,
  type Track,
} from '@core/data';

// Snellman's names for Terra Mystica's pieces, and Core's. Matched by what each tile does
// (state.bonus_tiles, state.favors, state.towns, state.actions and state.score_tiles describe them).

// SCOREn, BONn, FAVn, TWn, ACTn -> Core id: the n-th entry (n from 1).
const ROUND_TILE_IDS: readonly number[] = [4, 5, 2, 0, 1, 3, 6, 7, 8];
const PASS_TILE_IDS: readonly number[] = [1, 8, 0, 5, 3, 4, 2, 6, 7, 9];
const FAVOR_IDS: readonly number[] = [2, 5, 8, 11, 1, 4, 7, 10, 0, 3, 6, 9];
const KEY_TILE_IDS: readonly number[] = [4, 2, 0, 3, 1, 7, 5, 6];
const POWER_ACTION_IDS: readonly number[] = [0, 1, 3, 2, 4, 5];

const TRACK_BY_LOWER = new Map<string, Track>(TRACKS.map((track) => [track.toLowerCase(), track]));

const FACTION_BY_LOWER = new Map<string, Faction>(
  FACTION_LIST.map((faction) => [faction.toLowerCase(), faction]),
);

function look(table: readonly number[], n: number, what: string): number {
  const id = n >= 1 && n <= table.length ? table[n - 1] : undefined;
  if (id === undefined) {
    throw new Error(`Unknown tile ${what}${n}.`);
  }
  return id;
}

export function roundTile(n: number): number {
  return look(ROUND_TILE_IDS, n, 'SCORE');
}

export function passTile(n: number): number {
  return look(PASS_TILE_IDS, n, 'BON');
}

export function favor(n: number): number {
  return look(FAVOR_IDS, n, 'FAV');
}

export function keyTile(n: number): number {
  return look(KEY_TILE_IDS, n, 'TW');
}

export function powerAction(n: number): number {
  return look(POWER_ACTION_IDS, n, 'ACT');
}

// Terrains go by their color ("x": river).
export function toTerrain(color: string): Terrain {
  switch (color.trim().toLowerCase()) {
    case 'red':
      return 'Wasteland';
    case 'yellow':
      return 'Desert';
    case 'brown':
      return 'Plains';
    case 'black':
      return 'Swamp';
    case 'blue':
      return 'Lake';
    case 'green':
      return 'Forest';
    case 'gray':
    case 'grey':
      return 'Mountain';
    case 'ice':
      return 'Ice';
    case 'volcano':
      return 'Volcano';
    case 'x':
    case 'white':
      return 'River';
    default:
      throw new Error(`Unknown terrain colour "${color}".`);
  }
}

export function toBuilding(text: string): PieceKind {
  switch (text.toLowerCase()) {
    case 'd':
      return 'Dwelling';
    case 'tp':
      return 'TradingPost';
    case 'te':
      return 'Temple';
    case 'sh':
      return 'Stronghold';
    case 'sa':
      return 'Sanctuary';
    default:
      throw new Error(`Unknown building "${text}".`);
  }
}

export function toTrack(text: string): Track {
  const track = TRACK_BY_LOWER.get(text.trim().toLowerCase());
  if (track === undefined) {
    throw new Error(`Unknown cult "${text}".`);
  }
  return track;
}

export function toFaction(name: string): Faction {
  const faction = FACTION_BY_LOWER.get(name.trim().toLowerCase());
  if (faction === undefined) {
    throw new Error(`Unknown faction "${name}".`);
  }
  return faction;
}

// "Added final scoring tile: connected-distance".
export function toFinalScoring(name: string): FinalScoringTile {
  switch (name) {
    case 'connected-distance':
      return 'Distance';
    case 'connected-sa-sh-distance':
      return 'StrongholdSanctuary';
    case 'connected-clusters':
      return 'Clusters';
    case 'building-on-edge':
      return 'Edges';
    default:
      throw new Error(`Unknown final scoring tile "${name}".`);
  }
}

export const SnellmanTables = {
  roundTile,
  passTile,
  favor,
  keyTile,
  powerAction,
  toTerrain,
  toBuilding,
  toTrack,
  toFaction,
  toFinalScoring,
} as const;
