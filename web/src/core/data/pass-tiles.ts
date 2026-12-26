import type { GameState } from '../state/game-state';
import { createIncome, formatIncome, ZERO_INCOME, type Income } from '../state/income';
import { describeBonusAction } from './bonus-actions';
import { buildingNoun } from './buildings';
import type { BonusAction, Faction, PieceKind } from './enums';
import { landscapeCountsAs } from './landscape-sets';

export interface PassTileDefinition {
  readonly miniExpansion: boolean;
  readonly income: Income;
  readonly bonusAction: BonusAction | null;
  readonly passScoredBuildings: readonly PieceKind[];
  readonly passVictoryPointsPerBuilding: number;
  readonly passVictoryPointsPerShipping: number;
  readonly shippingBonus: number;
}

function passTileDef(extra: Partial<PassTileDefinition>): PassTileDefinition {
  return Object.freeze({
    miniExpansion: extra.miniExpansion ?? false,
    income: extra.income ?? ZERO_INCOME,
    bonusAction: extra.bonusAction ?? null,
    passScoredBuildings: Object.freeze(extra.passScoredBuildings ?? []),
    passVictoryPointsPerBuilding: extra.passVictoryPointsPerBuilding ?? 0,
    passVictoryPointsPerShipping: extra.passVictoryPointsPerShipping ?? 0,
    shippingBonus: extra.shippingBonus ?? 0,
  });
}

// Indexed by tile id (0..9).
export const PASS_TILES: readonly PassTileDefinition[] = Object.freeze([
  passTileDef({ income: createIncome(6, 0, 0, 0) }),
  passTileDef({ income: createIncome(2, 0, 0, 0), bonusAction: 'OneSpade' }),
  passTileDef({
    income: createIncome(0, 1, 0, 0),
    passScoredBuildings: ['TradingPost'],
    passVictoryPointsPerBuilding: 2,
  }),
  passTileDef({ income: createIncome(0, 1, 0, 3) }),
  passTileDef({
    income: createIncome(0, 2, 0, 0),
    passScoredBuildings: ['Stronghold', 'Sanctuary'],
    passVictoryPointsPerBuilding: 4,
  }),
  passTileDef({ income: createIncome(0, 0, 0, 3), shippingBonus: 1 }),
  passTileDef({ income: createIncome(0, 0, 1, 0) }),
  passTileDef({
    income: createIncome(2, 0, 0, 0),
    passScoredBuildings: ['Dwelling'],
    passVictoryPointsPerBuilding: 1,
  }),
  passTileDef({ income: createIncome(4, 0, 0, 0), bonusAction: 'CultStep' }),
  passTileDef({
    income: createIncome(0, 0, 0, 3),
    passVictoryPointsPerShipping: 3,
    miniExpansion: true,
  }),
]);

export const PASS_TILE_COUNT = PASS_TILES.length;

// Victory points this faction scores for passing with this tile: from its buildings on the map,
// and from its own shipping level (not counting any shipping bonus).
export function passTileVictoryPoints(state: GameState, faction: Faction, id: number): number {
  const tile = PASS_TILES[id];
  if (!tile) throw new RangeError(`Unknown pass tile id: ${id}`);
  const player = state.players.find((p) => p.faction === faction);
  if (!player) throw new Error(`Faction ${faction} is not in the game.`);
  let buildings = 0;
  for (const piece of state.map) {
    if (
      piece !== null &&
      piece.owner === faction &&
      tile.passScoredBuildings.includes(landscapeCountsAs(state, piece))
    ) {
      buildings++;
    }
  }
  return (
    buildings * tile.passVictoryPointsPerBuilding +
    player.shipping * tile.passVictoryPointsPerShipping
  );
}

export function describePassTile(id: number): string {
  const tile = PASS_TILES[id];
  if (!tile) throw new RangeError(`Unknown pass tile id: ${id}`);
  const lines: string[] = [`Income: ${formatIncome(tile.income)}`];
  if (tile.bonusAction !== null) {
    lines.push(`Bonus action: ${describeBonusAction(tile.bonusAction)}`);
  }
  if (tile.passVictoryPointsPerBuilding > 0) {
    lines.push(
      `Pass: +${tile.passVictoryPointsPerBuilding} VP per ${tile.passScoredBuildings.map(buildingNoun).join('/')}`,
    );
  }
  if (tile.passVictoryPointsPerShipping > 0) {
    lines.push(`Pass: +${tile.passVictoryPointsPerShipping} VP per shipping level`);
  }
  if (tile.shippingBonus > 0) {
    lines.push(`+${tile.shippingBonus} shipping`);
  }
  return lines.join('\n');
}
