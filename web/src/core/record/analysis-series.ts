import { PHASES, type Faction, type Phase } from '../data/enums';
import { factionCoinsPerVictoryPoint } from '../data/factions';
import { KEY_TILES } from '../data/key-tiles';
import { POWER_ACTIONS } from '../data/power-actions';
import { isEdit } from '../rules';
import { isInGame, playerOf, type GameState } from '../state/game-state';
import { scorePreviewCultPoints } from '../state/game-state-parts';
import { previewEndGame } from './end-game';
import { computeGameStats } from './game-stats';
import type { LogEntry } from './history';

const PHASE_INDEX: Readonly<Record<Phase, number>> = Object.freeze(
  Object.fromEntries(PHASES.map((phase, index) => [phase, index])) as Record<Phase, number>,
);

export interface AnalysisTurnPoint {
  readonly position: number;
  readonly entryIndex: number;
  readonly round: number;
  readonly label: string;
  readonly isRoundStart: boolean;
  readonly isFinished: boolean;
  readonly rawVp: readonly number[];
  readonly projectedVp: readonly number[];
}

export interface AnalysisRoundMarker {
  readonly label: string;
  readonly round: number;
  readonly isEnd: boolean;
  readonly position: number;
  readonly entryIndex: number;
  readonly pointIndex: number;
  readonly rawVpByFaction: readonly number[];
  readonly projectedVpByFaction: readonly number[];
}

export interface VpBreakdownCategory {
  readonly id: string;
  readonly label: string;
  readonly isLoss: boolean;
  readonly values: readonly number[];
}

export interface VpBreakdown {
  readonly categories: readonly VpBreakdownCategory[];
  readonly totals: readonly number[];
  readonly places: readonly number[];
  readonly tied: readonly boolean[];
}

export interface RoundEconomyFactionMetrics {
  readonly coins: number;
  readonly workers: number;
  readonly priests: number;
  readonly power: number;
  readonly startIncomeCoins: number;
  readonly startIncomeWorkers: number;
  readonly startIncomePriests: number;
  readonly startIncomePower: number;
}

export interface RoundEconomyPoint {
  readonly round: number;
  readonly label: string;
  readonly position: number;
  readonly byFaction: readonly RoundEconomyFactionMetrics[];
}

export interface AnalysisSeries {
  readonly factions: readonly Faction[];
  readonly currentPosition: number;
  readonly currentEntryIndex: number;
  readonly currentPointIndex: number;
  readonly turnPoints: readonly AnalysisTurnPoint[];
  readonly roundMarkers: readonly AnalysisRoundMarker[];
  readonly vpBreakdown: VpBreakdown;
  readonly roundEconomy: readonly RoundEconomyPoint[];
}

function emptySeries(currentPosition: number, currentEntryIndex: number): AnalysisSeries {
  return {
    factions: [],
    currentPosition,
    currentEntryIndex,
    currentPointIndex: -1,
    turnPoints: [],
    roundMarkers: [],
    vpBreakdown: {
      categories: [],
      totals: [],
      places: [],
      tied: [],
    },
    roundEconomy: [],
  };
}

function isPlayState(state: GameState): boolean {
  return (
    state.round >= 1 ||
    state.phase === 'Playing' ||
    state.phase === 'RoundEndSpades' ||
    state.phase === 'Finished'
  );
}

function computeVpArrays(
  state: GameState,
  factions: readonly Faction[],
): { readonly rawVp: readonly number[]; readonly projectedVp: readonly number[] } {
  const rawVp = factions.map((faction) =>
    isInGame(state, faction) ? playerOf(state, faction).victoryPoints : 0,
  );

  if (state.phase === 'Finished' && state.finalScores.length > 0) {
    const projectedVp = factions.map((faction, idx) => {
      const score = state.finalScores.find((s) => s.faction === faction);
      return score ? score.total : rawVp[idx]!;
    });
    return { rawVp, projectedVp };
  }

  const previews = previewEndGame(state);
  const projectedVp = factions.map((faction, idx) => {
    if (!isInGame(state, faction)) return 0;
    const player = playerOf(state, faction);
    const preview = previews.find((p) => p.faction === faction);
    const cultPts = preview ? scorePreviewCultPoints(preview) : 0;
    const networkPts = preview ? preview.networkPoints : 0;
    const tilePts = preview ? preview.tilePoints : 0;
    const coinPts = Math.trunc(Math.max(0, player.coins) / factionCoinsPerVictoryPoint(faction));
    return rawVp[idx]! + cultPts + networkPts + tilePts + coinPts;
  });

  return { rawVp, projectedVp };
}

function buildVpBreakdown(
  played: readonly LogEntry[],
  currentState: GameState,
  factions: readonly Faction[],
): VpBreakdown {
  const stats = computeGameStats(played, currentState);
  const n = factions.length;
  const colMap = factions.map((faction) => stats.factions.indexOf(faction));

  const zeros = (): number[] => new Array<number>(n).fill(0);
  const buckets: Record<string, number[]> = {
    starting: zeros(),
    round: zeros(),
    favors: zeros(),
    pass: zeros(),
    towns: zeros(),
    faction: zeros(),
    endgame: zeros(),
    adjustments: zeros(),
    losses: zeros(),
  };

  let section = '';
  for (const row of stats.victoryPoints.rows) {
    if (row.isSection) {
      section = row.label;
      continue;
    }
    if (row.values === null || section === 'Total') continue;

    let targetKey: string | null = null;
    if (row.label === 'Starting VPs') {
      targetKey = 'starting';
    } else if (section === 'Gains') {
      switch (row.label) {
        case 'Round bonus':
          targetKey = 'round';
          break;
        case 'Favor tiles':
          targetKey = 'favors';
          break;
        case 'Pass tiles':
          targetKey = 'pass';
          break;
        case 'Towns':
          targetKey = 'towns';
          break;
        default:
          // Landscapes, Faction ability, Faction Stronghold, Spade upgrade, Shipping upgrade
          targetKey = 'faction';
          break;
      }
    } else if (section === 'Losses') {
      targetKey = 'losses';
    } else if (section === 'Endgame') {
      if (row.label === 'Adjustments') {
        targetKey = 'adjustments';
      } else {
        targetKey = 'endgame';
      }
    } else if (row.label === 'Adjustments') {
      targetKey = 'adjustments';
    }

    if (targetKey === null) continue;
    const bucket = buckets[targetKey]!;
    for (let i = 0; i < n; i++) {
      const statsCol = colMap[i]!;
      if (statsCol >= 0) {
        bucket[i] = bucket[i]! + (row.values[statsCol] ?? 0);
      }
    }
  }

  const orderedDefs: readonly {
    readonly id: string;
    readonly label: string;
    readonly isLoss: boolean;
    readonly optional?: boolean;
  }[] = [
    { id: 'starting', label: 'Starting VP', isLoss: false },
    { id: 'round', label: 'Round Bonus', isLoss: false },
    { id: 'favors', label: 'Favors', isLoss: false },
    { id: 'pass', label: 'Pass Tiles', isLoss: false },
    { id: 'towns', label: 'Towns', isLoss: false },
    { id: 'faction', label: 'Faction & Upgrades', isLoss: false },
    { id: 'endgame', label: 'Endgame Scoring', isLoss: false, optional: true },
    { id: 'adjustments', label: 'Adjustments', isLoss: false, optional: true },
    { id: 'losses', label: 'Power / VP Losses', isLoss: true, optional: true },
  ];

  const categories: VpBreakdownCategory[] = [];
  for (const def of orderedDefs) {
    const values = buckets[def.id]!;
    const hasNonZero = values.some((v) => v !== 0);
    if (def.optional && !hasNonZero) continue;
    categories.push({
      id: def.id,
      label: def.label,
      isLoss: def.isLoss,
      values,
    });
  }

  const totals = factions.map((faction, i) => {
    const statsCol = colMap[i]!;
    if (statsCol >= 0) return stats.totals[statsCol] ?? 0;
    return isInGame(currentState, faction) ? playerOf(currentState, faction).victoryPoints : 0;
  });
  const places = totals.map((total) => 1 + totals.filter((other) => other > total).length);
  const tied = totals.map((total) => totals.filter((other) => other === total).length > 1);

  return { categories, totals, places, tied };
}

interface MutableRoundEcon {
  round: number;
  position: number;
  coins: number[];
  workers: number[];
  priests: number[];
  power: number[];
  startIncomeCoins: number[];
  startIncomeWorkers: number[];
  startIncomePriests: number[];
  startIncomePower: number[];
}

function createRoundEcon(round: number, position: number, n: number): MutableRoundEcon {
  return {
    round,
    position,
    coins: new Array<number>(n).fill(0),
    workers: new Array<number>(n).fill(0),
    priests: new Array<number>(n).fill(0),
    power: new Array<number>(n).fill(0),
    startIncomeCoins: new Array<number>(n).fill(0),
    startIncomeWorkers: new Array<number>(n).fill(0),
    startIncomePriests: new Array<number>(n).fill(0),
    startIncomePower: new Array<number>(n).fill(0),
  };
}

/**
 * Pure, DOM-free time-series & breakdown computation along the active history line.
 */
export function computeAnalysisSeries(
  logEntries: readonly LogEntry[],
  logIndex: number,
  currentState: GameState,
): AnalysisSeries {
  const clampedIndex =
    logEntries.length === 0 ? -1 : Math.max(0, Math.min(logIndex, logEntries.length - 1));
  const currentPosition = clampedIndex >= 0 ? logEntries[clampedIndex]!.position : 0;

  if (logEntries.length === 0 || currentState.players.length === 0) {
    return emptySeries(currentPosition, clampedIndex);
  }

  const played = logEntries.slice(0, clampedIndex + 1);
  const statsForOrder = computeGameStats(logEntries, logEntries[logEntries.length - 1]!.after);
  const factions = statsForOrder.factions;
  const n = factions.length;
  if (n === 0) {
    return emptySeries(currentPosition, clampedIndex);
  }

  const factionIdx = new Map<Faction, number>();
  for (let i = 0; i < n; i++) {
    factionIdx.set(factions[i]!, i);
  }

  const turnPoints: AnalysisTurnPoint[] = [];
  const roundMarkers: AnalysisRoundMarker[] = [];
  const econByRound = new Map<number, MutableRoundEcon>();

  let seenRound = 0;
  let seenFinished = false;
  let turnCounterInRound = 0;
  let currentPointIndex = -1;

  // Find when actual play begins (matching computeGameStats start threshold)
  let playStartIndex = -1;
  for (let i = 0; i < logEntries.length; i++) {
    const entry = logEntries[i]!;
    if (
      entry.before !== null &&
      PHASE_INDEX[entry.before.phase] < PHASE_INDEX.OrderingTurns &&
      PHASE_INDEX[entry.after.phase] >= PHASE_INDEX.OrderingTurns
    ) {
      playStartIndex = i;
      break;
    }
  }

  for (let i = 0; i < logEntries.length; i++) {
    const entry = logEntries[i]!;
    const before = entry.before;
    const after = entry.after;

    // ---- Per-round economy accumulation ----
    if (playStartIndex >= 0 && i >= playStartIndex && entry.move !== null && before !== null) {
      let roundStartedEventRound: number | null = null;
      for (const ev of entry.events) {
        if (ev.kind === 'RoundStarted') {
          roundStartedEventRound = ev.round;
          break;
        }
      }
      const effectiveRound =
        roundStartedEventRound ??
        (after.round >= 1 && after.round <= 6
          ? after.round
          : before.round >= 1 && before.round <= 6
            ? before.round
            : 0);

      if (effectiveRound >= 1 && effectiveRound <= 6) {
        let bucket = econByRound.get(effectiveRound);
        if (!bucket) {
          bucket = createRoundEcon(effectiveRound, entry.position, n);
          econByRound.set(effectiveRound, bucket);
        }

        const move = entry.move;
        const edit =
          isEdit(move) || move.$type === 'CalculatorGain' || move.$type === 'TakePassTileCoin';
        const finishing = after.phase === 'Finished' && before.phase !== 'Finished';

        for (const ev of entry.events) {
          if (ev.kind === 'PowerGained' && ev.source !== 'Calculator') {
            const idx = factionIdx.get(ev.faction);
            if (idx !== undefined && ev.amount > 0) {
              bucket.power[idx] = bucket.power[idx]! + ev.amount;
            }
          }
        }

        for (let c = 0; c < n; c++) {
          const faction = factions[c]!;
          if (!isInGame(before, faction) || !isInGame(after, faction)) continue;
          let expCoins = 0;
          let expWorkers = 0;
          let expPriests = 0;

          const addExplained = (coins: number, workers: number, priests: number): void => {
            if (coins > 0) {
              bucket.coins[c] = bucket.coins[c]! + coins;
              expCoins += coins;
            }
            if (workers > 0) {
              bucket.workers[c] = bucket.workers[c]! + workers;
              expWorkers += workers;
            }
            if (priests > 0) {
              bucket.priests[c] = bucket.priests[c]! + priests;
              expPriests += priests;
            }
          };

          for (const ev of entry.events) {
            switch (ev.kind) {
              case 'IncomeReceived':
                if (ev.faction === faction) {
                  addExplained(ev.income.coins, ev.income.workers, ev.income.priests);
                  bucket.startIncomeCoins[c] = bucket.startIncomeCoins[c]! + ev.income.coins;
                  bucket.startIncomeWorkers[c] = bucket.startIncomeWorkers[c]! + ev.income.workers;
                  bucket.startIncomePriests[c] = bucket.startIncomePriests[c]! + ev.income.priests;
                  bucket.startIncomePower[c] = bucket.startIncomePower[c]! + ev.income.power;
                }
                break;
              case 'RoundEndRewardReceived':
                if (ev.faction === faction) {
                  addExplained(ev.income.coins, ev.income.workers, ev.income.priests);
                }
                break;
              case 'PassTileTaken':
                if (ev.faction === faction) {
                  addExplained(ev.coins, 0, 0);
                }
                break;
              case 'TownFormed':
                if (ev.faction === faction) {
                  const inc = KEY_TILES[ev.tile.id]!.income;
                  addExplained(inc.coins, inc.workers, inc.priests);
                }
                break;
              case 'SafeOpened':
                if (ev.faction === faction) {
                  addExplained(ev.coins, ev.workers, ev.priests);
                }
                break;
            }
          }

          if (move.$type === 'TakePowerAction' && move.player === faction && !edit) {
            const inc = POWER_ACTIONS[move.action]!.income;
            addExplained(inc.coins, inc.workers, inc.priests);
          }

          if (!edit && !finishing) {
            const was = playerOf(before, faction);
            const now = playerOf(after, faction);
            const diffCoins = now.coins - was.coins - expCoins;
            const diffWorkers = now.workers - was.workers - expWorkers;
            const diffPriests = now.priests.length - was.priests.length - expPriests;
            if (diffCoins > 0) bucket.coins[c] = bucket.coins[c]! + diffCoins;
            if (diffWorkers > 0) bucket.workers[c] = bucket.workers[c]! + diffWorkers;
            if (diffPriests > 0) bucket.priests[c] = bucket.priests[c]! + diffPriests;
          }
        }
      }
    }

    // ---- VP Trajectory sampling (from R1 / Playing onward) ----
    if (!isPlayState(after)) continue;

    const hasRoundStarted = entry.events.some((ev) => ev.kind === 'RoundStarted');
    const isRoundStart =
      after.round >= 1 && (after.round > seenRound || (hasRoundStarted && after.round >= 1));
    const isNewlyFinished = after.phase === 'Finished' && !seenFinished;
    const hasPassOrRoundEnd = entry.events.some(
      (ev) => ev.kind === 'Passed' || ev.kind === 'RoundEnded',
    );
    const activePlayerChanged = before !== null && before.activePlayer !== after.activePlayer;
    const isCursorEntry = i === clampedIndex;
    const isLastEntry = i === logEntries.length - 1;

    if (
      !isRoundStart &&
      !isNewlyFinished &&
      !hasPassOrRoundEnd &&
      !activePlayerChanged &&
      !isCursorEntry &&
      !isLastEntry
    ) {
      continue;
    }

    if (isRoundStart) {
      seenRound = Math.max(seenRound, after.round);
      turnCounterInRound = 0;
    } else if (!isNewlyFinished) {
      turnCounterInRound += 1;
    }

    if (isNewlyFinished) {
      seenFinished = true;
    }

    const round = after.round >= 1 ? after.round : Math.max(1, seenRound);
    const label = isNewlyFinished
      ? 'End'
      : isRoundStart
        ? `R${round} Start`
        : `R${round} · T${turnCounterInRound}`;

    const { rawVp, projectedVp } = computeVpArrays(after, factions);
    const pointIndex = turnPoints.length;

    turnPoints.push({
      position: entry.position,
      entryIndex: i,
      round,
      label,
      isRoundStart,
      isFinished: isNewlyFinished,
      rawVp,
      projectedVp,
    });

    if (isRoundStart) {
      roundMarkers.push({
        label: `R${round}`,
        round,
        isEnd: false,
        position: entry.position,
        entryIndex: i,
        pointIndex,
        rawVpByFaction: rawVp,
        projectedVpByFaction: projectedVp,
      });
    } else if (isNewlyFinished) {
      roundMarkers.push({
        label: 'End',
        round,
        isEnd: true,
        position: entry.position,
        entryIndex: i,
        pointIndex,
        rawVpByFaction: rawVp,
        projectedVpByFaction: projectedVp,
      });
    }

    if (i <= clampedIndex) {
      currentPointIndex = pointIndex;
    }
  }

  const vpBreakdown = buildVpBreakdown(played, currentState, factions);

  const roundEconomy: RoundEconomyPoint[] = [];
  for (let r = 1; r <= 6; r++) {
    const bucket = econByRound.get(r);
    if (!bucket) continue;
    const byFaction: RoundEconomyFactionMetrics[] = [];
    for (let c = 0; c < n; c++) {
      byFaction.push({
        coins: bucket.coins[c]!,
        workers: bucket.workers[c]!,
        priests: bucket.priests[c]!,
        power: bucket.power[c]!,
        startIncomeCoins: bucket.startIncomeCoins[c]!,
        startIncomeWorkers: bucket.startIncomeWorkers[c]!,
        startIncomePriests: bucket.startIncomePriests[c]!,
        startIncomePower: bucket.startIncomePower[c]!,
      });
    }
    roundEconomy.push({
      round: r,
      label: `R${r}`,
      position: bucket.position,
      byFaction,
    });
  }

  return {
    factions,
    currentPosition,
    currentEntryIndex: clampedIndex,
    currentPointIndex,
    turnPoints,
    roundMarkers,
    vpBreakdown,
    roundEconomy,
  };
}
