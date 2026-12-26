import { describe, expect, it } from 'vitest';

import {
  GameStatistics,
  History,
  INITIAL_GAME_STATE,
  playerOf,
  type Faction,
  type StatRow,
  type StatTable,
} from '..';
import { G, TWO_PLAYER_START, W, build, concat, solo } from './test-helpers';

// The end-of-game statistics (GameStatistics), worked out from the log.
describe('GameStatsTests', () => {
  const row = (table: StatTable, label: string): StatRow => {
    const found = table.rows.find((r) => r.label === label);
    expect(found).toBeDefined();
    return found!;
  };

  it('statistics count what each faction did by source', () => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of concat(TWO_PLAYER_START, [
      { $type: 'ConvertWorkerToCoin', player: W },
      build(W, 2, 10),
    ])) {
      expect(history.apply(move).accepted, JSON.stringify(move)).toBe(true);
    }
    const stats = GameStatistics.compute(
      history.log().slice(0, history.logIndex + 1),
      history.current,
    );

    expect(stats.factions).toEqual([W, G]);
    expect(row(stats.victoryPoints, 'Starting VPs').values).toEqual([20, 20]);
    expect(stats.totals[0]).toBe(playerOf(history.current, W).victoryPoints);
    expect(
      stats.victoryPoints.rows.some(
        (r) => r.label === 'Adjustments' || r.label === 'Fire & Ice scoring',
      ),
    ).toBe(false);
    expect(stats.victoryPoints.rows.some((r) => r.label === 'Landscapes')).toBe(true); // the tests' games have the expansion (DEFAULT_GAME_OPTIONS)
    expect(stats.victoryPoints.rows.some((r) => r.label === 'Faction Stronghold')).toBe(false); // neither can have any
    expect(row(stats.victoryPoints, 'Faction ability').values).toEqual([0, null]); // the Witches' towns only

    const dwellings = row(stats.actions, 'Dwellings built').values!;
    expect(dwellings[0]).toBe(dwellings[1]! + 1); // the starting ones, and the Witches' one more
    expect(row(stats.actions, 'Number of actions taken').values).toEqual([1, 0]);
    expect(row(stats.actions, 'Transforms to home terrain').values).toEqual([1, 0]);
    expect(row(stats.resources, 'Conversions').values![0]).toBe(1); // coins: the worker's coin
    expect(stats.resources.rows.filter((r) => r.isSection).map((r) => r.label)).toEqual([
      'Coins',
      'Workers',
      'Priests',
      'Power',
    ]);
  });

  // 892842578: the Alchemists' VP sold for coins showed under Adjustments; both trades are their ability.
  it('the Alchemists trades count under their faction ability', () => {
    const Al: Faction = 'Alchemists';
    const history = new History(INITIAL_GAME_STATE);
    for (const move of concat(solo(Al, 7, 101), [
      { $type: 'ConvertVictoryPointToCoin', player: Al },
      { $type: 'ConvertVictoryPointToCoin', player: Al },
      { $type: 'ConvertCoinsToVictoryPoint', player: Al },
    ])) {
      expect(history.apply(move).accepted, JSON.stringify(move)).toBe(true);
    }
    const stats = GameStatistics.compute(
      history.log().slice(0, history.logIndex + 1),
      history.current,
    );

    const abilityRows = stats.victoryPoints.rows.filter((r) => r.label === 'Faction ability');
    expect(abilityRows[0]!.values).toEqual([1]); // gains: 2 coins -> 1 VP
    expect(abilityRows[1]!.values).toEqual([-2]); // losses: 2 VP sold
    expect(stats.victoryPoints.rows.some((r) => r.label === 'Adjustments')).toBe(false);
  });
});
