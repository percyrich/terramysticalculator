import {
  createIncome,
  formatIncome,
  isZeroIncome,
  ZERO_INCOME,
  type Income,
} from '../state/income';
import { CONFIG } from './config';
import type { BonusAction, Track } from './enums';

// One physical favor tile. `id` indexes `FAVORS`; `copy` only distinguishes identical tiles.
export interface FavorTile {
  readonly id: number;
  readonly copy: number;
}

export function favorTilesEqual(a: FavorTile, b: FavorTile): boolean {
  return a.id === b.id && a.copy === b.copy;
}

export interface FavorDefinition {
  readonly track: Track;
  readonly steps: number;
  readonly copies: number;
  readonly income: Income;
  readonly victoryPointsPerDwelling: number;
  readonly victoryPointsPerTradingPost: number;
  readonly passVictoryPoints: readonly number[];
  readonly bonusAction: BonusAction | null;
  readonly townPowerReduction: number;
}

function favorDef(
  track: Track,
  steps: number,
  copies: number,
  extra: Partial<Omit<FavorDefinition, 'track' | 'steps' | 'copies'>> = {},
): FavorDefinition {
  return Object.freeze({
    track,
    steps,
    copies,
    income: extra.income ?? ZERO_INCOME,
    victoryPointsPerDwelling: extra.victoryPointsPerDwelling ?? 0,
    victoryPointsPerTradingPost: extra.victoryPointsPerTradingPost ?? 0,
    passVictoryPoints: Object.freeze(extra.passVictoryPoints ?? []),
    bonusAction: extra.bonusAction ?? null,
    townPowerReduction: extra.townPowerReduction ?? 0,
  });
}

// Indexed by favor id. 0-2 Fire, 3-5 Water, 6-8 Earth, 9-11 Air; within each track: 1, 2, 3 steps.
export const FAVORS: readonly FavorDefinition[] = Object.freeze([
  favorDef('Fire', 1, 3, { income: createIncome(3, 0, 0, 0) }),
  favorDef('Fire', 2, 3, { townPowerReduction: 1 }),
  favorDef('Fire', 3, 1),
  favorDef('Water', 1, 3, { victoryPointsPerTradingPost: 3 }),
  favorDef('Water', 2, 3, { bonusAction: 'CultStep' }),
  favorDef('Water', 3, 1),
  favorDef('Earth', 1, 3, { victoryPointsPerDwelling: 2 }),
  favorDef('Earth', 2, 3, { income: createIncome(0, 1, 0, 1) }),
  favorDef('Earth', 3, 1),
  favorDef('Air', 1, 3, { passVictoryPoints: [0, 2, 3, 3, 4] }),
  favorDef('Air', 2, 3, { income: createIncome(0, 0, 0, 4) }),
  favorDef('Air', 3, 1),
]);

export const FAVOR_COUNT = FAVORS.length;

export function favorPassVictoryPoints(favor: FavorDefinition, tradingPosts: number): number {
  if (favor.passVictoryPoints.length === 0) return 0;
  const idx = Math.min(tradingPosts, favor.passVictoryPoints.length - 1);
  return favor.passVictoryPoints[idx] ?? 0;
}

// Full supply at the start of a game: [id] = every copy, bottom first, top last.
export function fullFavorBank(): readonly (readonly FavorTile[])[] {
  return FAVORS.map((favor, id) =>
    Array.from({ length: favor.copies }, (_, copy): FavorTile => ({ id, copy })),
  );
}

// Short text for a tile, one effect per line, e.g. "Fire +1\nIncome: 3 coins".
export function describeFavor(id: number): string {
  const favor = FAVORS[id];
  if (!favor) throw new RangeError(`Unknown favor id: ${id}`);
  const lines: string[] = [`${favor.track} +${favor.steps}`];
  if (!isZeroIncome(favor.income)) {
    lines.push(`Income: ${formatIncome(favor.income)}`);
  }
  if (favor.victoryPointsPerDwelling > 0) {
    lines.push(`Dwelling: +${favor.victoryPointsPerDwelling} VP`);
  }
  if (favor.victoryPointsPerTradingPost > 0) {
    lines.push(`Trading post: +${favor.victoryPointsPerTradingPost} VP`);
  }
  if (favor.passVictoryPoints.length > 0) {
    lines.push(`Pass: VP for trading posts (${favor.passVictoryPoints.slice(1).join('/')})`);
  }
  if (favor.townPowerReduction > 0) {
    lines.push(`Towns: ${CONFIG.townPower - favor.townPowerReduction} power`);
  }
  if (favor.bonusAction === 'CultStep') {
    lines.push('Bonus action: +1 on any track');
  }
  return lines.join('\n');
}
