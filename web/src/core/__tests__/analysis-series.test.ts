import { describe, expect, it } from 'vitest';

import {
  computeAnalysisSeries,
  computeGameStats,
  factionCoinsPerVictoryPoint,
  History,
  INITIAL_GAME_STATE,
  playerOf,
  previewEndGame,
  scorePreviewCultPoints,
  type Faction,
} from '..';
import { G, TWO_PLAYER_START, W, build, concat, solo } from './test-helpers';

describe('computeAnalysisSeries', () => {
  it('returns an empty safe series for empty log or initial setup state', () => {
    const empty = computeAnalysisSeries([], 0, INITIAL_GAME_STATE);
    expect(empty.factions).toEqual([]);
    expect(empty.turnPoints).toEqual([]);
    expect(empty.roundMarkers).toEqual([]);
    expect(empty.roundEconomy).toEqual([]);
    expect(empty.vpBreakdown.categories).toEqual([]);
    expect(empty.currentPointIndex).toBe(-1);

    const history = new History(INITIAL_GAME_STATE);
    const setupSeries = computeAnalysisSeries(history.log(), history.logIndex, history.current);
    expect(setupSeries.factions).toEqual([]);
    expect(setupSeries.turnPoints).toEqual([]);
    expect(setupSeries.roundMarkers).toEqual([]);
  });

  it('tracks mid-game VP trajectory, projected VP, round economy, and VP breakdown', () => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of concat(TWO_PLAYER_START, [
      { $type: 'ConvertWorkerToCoin', player: W },
      build(W, 2, 10),
      { $type: 'EndTurn', player: W },
    ])) {
      expect(history.apply(move).accepted, JSON.stringify(move)).toBe(true);
    }

    // Both players pass to enter Round 2
    for (const actor of [G, W] as const) {
      const tile = history.current.passTileBank.find((t): t is number => t !== null)!;
      expect(history.apply({ $type: 'Pass', player: actor, passTile: tile }).accepted).toBe(true);
      expect(history.apply({ $type: 'EndTurn', player: actor }).accepted).toBe(true);
    }

    const log = history.log();
    const series = computeAnalysisSeries(log, history.logIndex, history.current);

    expect(series.factions).toEqual([W, G]);
    expect(series.roundMarkers.map((m) => m.label)).toEqual(['R1', 'R2']);
    expect(series.roundMarkers[0]!.entryIndex).toBeLessThan(series.roundMarkers[1]!.entryIndex);
    expect(series.roundMarkers[0]!.pointIndex).toBeLessThan(series.roundMarkers[1]!.pointIndex);
    expect(series.currentPosition).toBe(log[history.logIndex]!.position);
    expect(series.currentPointIndex).toBe(series.turnPoints.length - 1);

    // Projected VP at the latest mid-game point matches rawVp + previewEndGame + coin points
    const latest = series.turnPoints[series.turnPoints.length - 1]!;
    const previews = previewEndGame(history.current);
    for (let i = 0; i < series.factions.length; i++) {
      const faction = series.factions[i]!;
      const player = playerOf(history.current, faction);
      const preview = previews.find((p) => p.faction === faction)!;
      const expectedProjected =
        player.victoryPoints +
        scorePreviewCultPoints(preview) +
        preview.networkPoints +
        preview.tilePoints +
        Math.trunc(Math.max(0, player.coins) / factionCoinsPerVictoryPoint(faction));
      expect(latest.rawVp[i]).toBe(player.victoryPoints);
      expect(latest.projectedVp[i]).toBe(expectedProjected);
      expect(latest.projectedVp[i]!).toBeGreaterThanOrEqual(latest.rawVp[i]!);
    }

    // Round economy is non-negative and captures both R1 and R2
    expect(series.roundEconomy.map((r) => r.round)).toEqual([1, 2]);
    for (const econ of series.roundEconomy) {
      for (const m of econ.byFaction) {
        expect(m.coins).toBeGreaterThanOrEqual(0);
        expect(m.workers).toBeGreaterThanOrEqual(0);
        expect(m.priests).toBeGreaterThanOrEqual(0);
        expect(m.power).toBeGreaterThanOrEqual(0);
        expect(m.startIncomeCoins).toBeGreaterThanOrEqual(0);
        expect(m.startIncomeWorkers).toBeGreaterThanOrEqual(0);
        expect(m.startIncomePriests).toBeGreaterThanOrEqual(0);
        expect(m.startIncomePower).toBeGreaterThanOrEqual(0);
      }
    }

    // VP breakdown sums equal computeGameStats totals
    const stats = computeGameStats(log.slice(0, history.logIndex + 1), history.current);
    expect(series.vpBreakdown.totals).toEqual(stats.totals);
    for (let i = 0; i < series.factions.length; i++) {
      const catSum = series.vpBreakdown.categories.reduce(
        (acc, cat) => acc + (cat.values[i] ?? 0),
        0,
      );
      expect(catSum).toBe(stats.totals[i]);
    }
  });

  it('produces R1..R6 and End markers on a finished game with exact final scores', () => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of TWO_PLAYER_START) {
      expect(history.apply(move).accepted, JSON.stringify(move)).toBe(true);
    }

    // Play through all 6 rounds to Finished by alternating passes
    let guard = 0;
    while (history.current.phase !== 'Finished' && guard < 100) {
      guard++;
      const state = history.current;
      const actor = state.activePlayer!;
      if (state.round < 6) {
        const availableTile = state.passTileBank.find((t): t is number => t !== null);
        expect(availableTile).toBeDefined();
        expect(
          history.apply({ $type: 'Pass', player: actor, passTile: availableTile! }).accepted,
        ).toBe(true);
      } else {
        expect(history.apply({ $type: 'Pass', player: actor }).accepted).toBe(true);
      }
      expect(history.apply({ $type: 'EndTurn', player: actor }).accepted).toBe(true);
    }

    expect(history.current.phase).toBe('Finished');

    const log = history.log();
    const series = computeAnalysisSeries(log, history.logIndex, history.current);

    expect(series.roundMarkers.map((m) => m.label)).toEqual([
      'R1',
      'R2',
      'R3',
      'R4',
      'R5',
      'R6',
      'End',
    ]);

    // Strictly monotonic entryIndex & pointIndex across round markers
    for (let i = 1; i < series.roundMarkers.length; i++) {
      expect(series.roundMarkers[i]!.entryIndex).toBeGreaterThan(
        series.roundMarkers[i - 1]!.entryIndex,
      );
      expect(series.roundMarkers[i]!.pointIndex).toBeGreaterThan(
        series.roundMarkers[i - 1]!.pointIndex,
      );
    }

    // At End, projectedVp must equal finalScores total (not double-counted)
    const endMarker = series.roundMarkers[series.roundMarkers.length - 1]!;
    expect(endMarker.isEnd).toBe(true);
    for (let i = 0; i < series.factions.length; i++) {
      const faction = series.factions[i]!;
      const finalScore = history.current.finalScores.find((s) => s.faction === faction)!;
      expect(endMarker.rawVpByFaction[i]).toBe(finalScore.total);
      expect(endMarker.projectedVpByFaction[i]).toBe(finalScore.total);
    }

    // VP breakdown sums match computeGameStats totals
    const stats = computeGameStats(log.slice(0, history.logIndex + 1), history.current);
    expect(series.vpBreakdown.totals).toEqual(stats.totals);
    for (let i = 0; i < series.factions.length; i++) {
      const catSum = series.vpBreakdown.categories.reduce(
        (acc, cat) => acc + (cat.values[i] ?? 0),
        0,
      );
      expect(catSum).toBe(stats.totals[i]);
    }

    // Jumping back to R3 preserves full timeline markers while updating currentPosition
    const r3 = series.roundMarkers.find((m) => m.label === 'R3')!;
    expect(history.jumpToPosition(r3.position)).toBe(true);
    const midSeries = computeAnalysisSeries(history.log(), history.logIndex, history.current);
    expect(midSeries.currentPosition).toBe(r3.position);
    expect(midSeries.roundMarkers.map((m) => m.label)).toEqual([
      'R1',
      'R2',
      'R3',
      'R4',
      'R5',
      'R6',
      'End',
    ]);
    expect(midSeries.currentPointIndex).toBe(r3.pointIndex);
  });

  it('tracks negative VP losses in vpBreakdown and preserves exact totals', () => {
    const Al: Faction = 'Alchemists';
    const history = new History(INITIAL_GAME_STATE);
    for (const move of concat(solo(Al, 7, 101), [
      { $type: 'ConvertVictoryPointToCoin', player: Al },
      { $type: 'ConvertVictoryPointToCoin', player: Al },
      { $type: 'ConvertCoinsToVictoryPoint', player: Al },
    ])) {
      expect(history.apply(move).accepted, JSON.stringify(move)).toBe(true);
    }

    const log = history.log();
    const series = computeAnalysisSeries(log, history.logIndex, history.current);
    const lossCat = series.vpBreakdown.categories.find((c) => c.id === 'losses');
    expect(lossCat).toBeDefined();
    expect(lossCat!.isLoss).toBe(true);
    expect(lossCat!.values).toEqual([-2]);

    const stats = computeGameStats(log.slice(0, history.logIndex + 1), history.current);
    const catSum = series.vpBreakdown.categories.reduce(
      (acc, cat) => acc + (cat.values[0] ?? 0),
      0,
    );
    expect(catSum).toBe(stats.totals[0]);
  });
});
