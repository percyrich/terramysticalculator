import {
  createIncome,
  formatIncome,
  isZeroIncome,
  ZERO_INCOME,
  type Income,
} from '../state/income';
import { buildingNoun } from './buildings';
import type { PieceKind, Track } from './enums';

export interface RoundTileDefinition {
  readonly miniExpansion: boolean;
  readonly scoredBuildings: readonly PieceKind[];
  readonly victoryPointsPerBuilding: number;
  readonly victoryPointsPerSpade: number;
  readonly victoryPointsPerTown: number;
  readonly track: Track | null;
  readonly stepsPerReward: number;
  readonly reward: Income;
  readonly spadesPerReward: number;
  readonly coinsPerPriestOnTracks: number;
}

function roundTileDef(extra: Partial<RoundTileDefinition>): RoundTileDefinition {
  return Object.freeze({
    miniExpansion: extra.miniExpansion ?? false,
    scoredBuildings: Object.freeze(extra.scoredBuildings ?? []),
    victoryPointsPerBuilding: extra.victoryPointsPerBuilding ?? 0,
    victoryPointsPerSpade: extra.victoryPointsPerSpade ?? 0,
    victoryPointsPerTown: extra.victoryPointsPerTown ?? 0,
    track: extra.track ?? null,
    stepsPerReward: extra.stepsPerReward ?? 1,
    reward: extra.reward ?? ZERO_INCOME,
    spadesPerReward: extra.spadesPerReward ?? 0,
    coinsPerPriestOnTracks: extra.coinsPerPriestOnTracks ?? 0,
  });
}

const STRONGHOLD_OR_SANCTUARY: readonly PieceKind[] = Object.freeze(['Stronghold', 'Sanctuary']);

// Indexed by tile id (0..8).
export const ROUND_TILES: readonly RoundTileDefinition[] = Object.freeze([
  roundTileDef({
    scoredBuildings: STRONGHOLD_OR_SANCTUARY,
    victoryPointsPerBuilding: 5,
    track: 'Fire',
    stepsPerReward: 2,
    reward: createIncome(0, 1, 0, 0),
  }),
  roundTileDef({
    scoredBuildings: ['Dwelling'],
    victoryPointsPerBuilding: 2,
    track: 'Fire',
    stepsPerReward: 4,
    reward: createIncome(0, 0, 0, 4),
  }),
  roundTileDef({
    scoredBuildings: ['Dwelling'],
    victoryPointsPerBuilding: 2,
    track: 'Water',
    stepsPerReward: 4,
    reward: createIncome(0, 0, 1, 0),
  }),
  roundTileDef({
    scoredBuildings: ['TradingPost'],
    victoryPointsPerBuilding: 3,
    track: 'Water',
    stepsPerReward: 4,
    spadesPerReward: 1,
  }),
  roundTileDef({
    victoryPointsPerSpade: 2,
    track: 'Earth',
    stepsPerReward: 1,
    reward: createIncome(1, 0, 0, 0),
  }),
  roundTileDef({
    victoryPointsPerTown: 5,
    track: 'Earth',
    stepsPerReward: 4,
    spadesPerReward: 1,
  }),
  roundTileDef({
    scoredBuildings: STRONGHOLD_OR_SANCTUARY,
    victoryPointsPerBuilding: 5,
    track: 'Air',
    stepsPerReward: 2,
    reward: createIncome(0, 1, 0, 0),
  }),
  roundTileDef({
    scoredBuildings: ['TradingPost'],
    victoryPointsPerBuilding: 3,
    track: 'Air',
    stepsPerReward: 4,
    spadesPerReward: 1,
  }),
  roundTileDef({
    scoredBuildings: ['Temple'],
    victoryPointsPerBuilding: 4,
    coinsPerPriestOnTracks: 2,
    miniExpansion: true,
  }),
]);

export const ROUND_TILE_COUNT = ROUND_TILES.length;

export function roundTileVictoryPointsFor(tile: RoundTileDefinition, kind: PieceKind): number {
  return tile.scoredBuildings.includes(kind) ? tile.victoryPointsPerBuilding : 0;
}

export function describeRoundTile(id: number): string {
  const tile = ROUND_TILES[id];
  if (!tile) throw new RangeError(`Unknown round tile id: ${id}`);
  const lines: string[] = [];
  if (tile.victoryPointsPerBuilding > 0) {
    lines.push(
      `${tile.scoredBuildings.map(buildingNoun).join(', ')}: +${tile.victoryPointsPerBuilding} VP`,
    );
  }
  if (tile.victoryPointsPerSpade > 0) {
    lines.push(`Spade: +${tile.victoryPointsPerSpade} VP`);
  }
  if (tile.victoryPointsPerTown > 0) {
    lines.push(`Town: +${tile.victoryPointsPerTown} VP`);
  }
  if (tile.track !== null) {
    let reward = !isZeroIncome(tile.reward) ? formatIncome(tile.reward) : '';
    if (tile.spadesPerReward > 0) {
      reward = `${tile.spadesPerReward} spade`;
    }
    lines.push(`End: ${reward} per ${tile.stepsPerReward} ${tile.track}`);
  }
  if (tile.coinsPerPriestOnTracks > 0) {
    lines.push(`End: ${tile.coinsPerPriestOnTracks} coins per priest on the tracks`);
  }
  return lines.join('\n');
}
