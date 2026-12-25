import { CONFIG } from '../data/config';
import { TRACK_INDEX, TRACKS, type Faction } from '../data/enums';
import { factionCoinsPerVictoryPoint, factionHasShipping } from '../data/factions';
import { LANDSCAPES_CONFIG } from '../data/landscapes';
import { layoutNeighbors } from '../data/map-layout';
import type { GameEvent, PointsArea } from '../moves/game-events';
import { adjacentHexes, conversionGain, skipRange } from '../rules';
import {
  gameOptionsOf,
  hasLandscape,
  hexesBuiltOnBy,
  landscapeHex,
  playerOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import {
  scorePreviewCultPoints,
  type FinalScore,
  type ScorePreview,
} from '../state/game-state-parts';
import { burnPowerOnce, spendPower } from '../state/power';
import { finalScoringValue } from './final-scoring';

export { scorePreviewCultPoints, type FinalScore, type ScorePreview };

export const TRACK_PLACE_POINTS: readonly number[] = Object.freeze([8, 4, 2]);
export const NETWORK_PLACE_POINTS: readonly number[] = Object.freeze([18, 12, 6]);
export const COINS_PER_VICTORY_POINT = CONFIG.endGameCoinsPerVictoryPoint;

// Points for each value by its place, highest value first. Only places up to the number of players
// count. Players tied share the points of every place they cover: added up, divided among them,
// rounded down. Values of 0 or less score nothing (and take no place).
// e.g. values 5, 5, 3 with points 8, 4, 2: (8 + 4) / 2 = 6 each, then 2.
export function rankPoints(values: readonly number[], points: readonly number[]): number[] {
  const places = Math.min(points.length, values.length);
  const result = new Array<number>(values.length).fill(0);
  const groups = new Map<number, number[]>();

  for (let index = 0; index < values.length; index++) {
    const value = values[index]!;
    if (value <= 0) continue;
    let group = groups.get(value);
    if (!group) {
      group = [];
      groups.set(value, group);
    }
    group.push(index);
  }

  const sortedValues = [...groups.keys()].sort((a, b) => b - a);
  let place = 0;
  for (const value of sortedValues) {
    const tied = groups.get(value)!;
    let shared = 0;
    for (let offset = 0; offset < tied.length; offset++) {
      const p = place + offset;
      if (p < places) {
        shared += points[p]!;
      }
    }
    const each = Math.trunc(shared / tied.length);
    for (const index of tied) {
      result[index] = each;
    }
    place += tied.length;
  }

  return result;
}

// The final state: resources converted, every VP added, scores recorded, winners decided.
export function finishEndGame(state: GameState, events: GameEvent[]): GameState {
  const befores = state.players.map((player) => player.victoryPoints);

  // 1. Everything to coins.
  for (const player of [...state.players]) {
    // Priests become workers, then coins; the Dynion Geifr's give 2 workers and 2 coins each, as
    // their conversion during play does.
    const priestFactor =
      player.faction === 'DynionGeifr'
        ? CONFIG.dynionGeifrPriestWorkers + CONFIG.dynionGeifrPriestCoins
        : 1;
    const workers = player.workers + player.priests.length * priestFactor;
    let power = player.power; // every possible burn (the Children of the Wyrm move 2 on for each)
    const doubleMove = player.faction === 'ChildrenOfTheWyrm';
    while (power.bowl2 >= 2) {
      power = burnPowerOnce(power, doubleMove);
    }
    // Power to coins as the faction converts it (the Enlightened with their stronghold: 2 coins a
    // power, as BGA: 893445224).
    const coins = player.coins + workers + power.bowl3 * conversionGain(state, player.faction);
    state = withPlayer(state, {
      ...player,
      priests: [],
      priestSupply: [...[...player.priests].reverse(), ...player.priestSupply],
      workers: 0,
      power: spendPower(power, power.bowl3),
      coins,
    });
  }

  const coinPoints = state.players.map((player) =>
    Math.trunc(Math.max(0, player.coins) / factionCoinsPerVictoryPoint(player.faction)),
  );

  // 2.-4. Tracks, network and the final scoring tile (step 1 changes none of them).
  const previews = previewEndGame(state);

  const scores: FinalScore[] = [];
  for (let p = 0; p < state.players.length; p++) {
    const player = state.players[p]!;
    const preview = previews[p]!;
    const before = befores[p]!;
    const cp = coinPoints[p]!;
    const total =
      before + cp + scorePreviewCultPoints(preview) + preview.networkPoints + preview.tilePoints;
    scores.push({
      faction: player.faction,
      victoryPointsBefore: before,
      coins: player.coins,
      coinPoints: cp,
      trackSteps: player.trackSteps,
      trackPoints: preview.trackPoints,
      network: preview.network,
      networkPoints: preview.networkPoints,
      tile: preview.tile,
      tileValue: preview.tileValue,
      tilePoints: preview.tilePoints,
      total,
    });
  }

  for (const score of scores) {
    state = withPlayer(state, {
      ...playerOf(state, score.faction),
      victoryPoints: score.total,
    });
  }
  addScoredEvents(state, scores, events);

  let best = -Infinity;
  for (const score of scores) {
    if (score.total > best) best = score.total;
  }
  const winners = scores.filter((score) => score.total === best).map((score) => score.faction);
  events.push({ kind: 'GameEnded', winners });

  return {
    ...state,
    phase: 'Finished',
    activePlayer: null,
    winners,
    finalScores: scores,
  };
}

// Each part of final scoring as an event, for the view's lights (`FinalPointsScored`), in the
// scoring table's order, a part at a time for every player: coins, each track (from the track and
// the player's marker), the largest network (from its buildings), the final scoring tile.
function addScoredEvents(
  state: GameState,
  scores: readonly FinalScore[],
  events: GameEvent[],
): void {
  const add = (
    faction: Faction,
    amount: number,
    source: PointsArea,
    trigger: PointsArea = source,
  ) => {
    if (amount !== 0) {
      events.push({ kind: 'FinalPointsScored', faction, amount, source, trigger });
    }
  };

  for (const score of scores) {
    add(score.faction, score.coinPoints, { kind: 'Coins' });
  }
  for (const track of TRACKS) {
    const trackIdx = TRACK_INDEX[track];
    for (const score of scores) {
      add(
        score.faction,
        score.trackPoints[trackIdx]!,
        { kind: 'CultTrack', track },
        { kind: 'Marker', track },
      );
    }
  }
  for (const score of scores) {
    if (score.networkPoints !== 0) {
      const allNetworks = networks(state, score.faction);
      let largest = allNetworks[0]!;
      for (let i = 1; i < allNetworks.length; i++) {
        const candidate = allNetworks[i]!;
        if (candidate.length > largest.length) {
          largest = candidate;
        }
      }
      add(score.faction, score.networkPoints, { kind: 'Network', hexes: largest });
    }
  }
  for (const score of scores) {
    add(score.faction, score.tilePoints, { kind: 'FinalTile' });
  }
}

// Final scoring's steps 2 to 4 for every player as things stand (nothing changed; resources not
// converted), in the order of `state.players`: each track 8 / 4 / 2, the largest network
// 18 / 12 / 6, and the final scoring tile (if one was chosen) 18 / 12 / 6 by its value.
export function previewEndGame(state: GameState): ScorePreview[] {
  const options = gameOptionsOf(state);

  // 2. Tracks. The Cultists with their Cult Palace break ties: half a step ahead of where they are
  // (on a track they have a step on).
  const trackPoints = state.players.map(() => new Array<number>(CONFIG.trackCount).fill(0));
  for (const track of TRACKS) {
    const trackIdx = TRACK_INDEX[track];
    const ranked = state.players.map((player) => {
      const steps = player.trackSteps[trackIdx]!;
      const palace =
        player.faction === 'Cultists' &&
        hasLandscape(state, player.faction) &&
        steps > 0 &&
        options.landscapeSet === 'Official'; // (IKM's Cult Palace breaks no ties)
      return steps * 2 + (palace ? 1 : 0);
    });
    const points = rankPoints(ranked, TRACK_PLACE_POINTS);
    for (let p = 0; p < state.players.length; p++) {
      trackPoints[p]![trackIdx] = points[p]!;
    }
  }

  // 3. Largest network.
  const networkSizes = state.players.map((player) => largestNetwork(state, player.faction));
  const networkPoints = rankPoints(networkSizes, NETWORK_PLACE_POINTS);

  // 4. The final scoring tile.
  const tile = options.finalScoring;
  const tileValues = state.players.map((player) =>
    tile !== null ? finalScoringValue(state, player.faction, tile) : 0,
  );
  const tilePoints =
    tile === null
      ? new Array<number>(state.players.length).fill(0)
      : rankPoints(tileValues, NETWORK_PLACE_POINTS);

  return state.players.map((player, p) => ({
    faction: player.faction,
    trackPoints: trackPoints[p]!,
    network: networkSizes[p]!,
    networkPoints: networkPoints[p]!,
    tile,
    tileValue: tileValues[p]!,
    tilePoints: tilePoints[p]!,
  }));
}

// The most buildings in one network (`networks`).
export function largestNetwork(state: GameState, faction: Faction): number {
  let max = 0;
  for (const network of networks(state, faction)) {
    if (network.length > max) max = network.length;
  }
  return max;
}

// The faction's buildings in groups (networks), where two buildings are joined if one is within
// reach of the other: touching (or bridged), or across at most Shipping river hexes.
export function networks(state: GameState, faction: Faction): number[][] {
  const buildings = new Set(hexesBuiltOnBy(state, faction));
  const shipping = playerOf(state, faction).shipping; // no pass tile bonus: main phase only
  const seen = new Set<number>();
  const result: number[][] = [];

  for (const start of buildings) {
    if (seen.has(start)) continue;
    seen.add(start);
    const group = [start];
    for (let i = 0; i < group.length; i++) {
      for (const hex of landWithinReach(state, faction, group[i]!, shipping)) {
        if (buildings.has(hex) && !seen.has(hex)) {
          seen.add(hex);
          group.push(hex);
        }
      }
    }
    result.push(group);
  }
  return result;
}

// Land hexes touching this one (or bridged to it), or reached across at most `shipping` river hexes.
// Fakirs and Dwarves: instead of shipping, any hex their carpet or tunnel could reach (at most
// `skipRange` hexes of any kind skipped).
function landWithinReach(
  state: GameState,
  faction: Faction,
  from: number,
  shipping: number,
): number[] {
  if (!factionHasShipping(faction)) {
    const tunnelHex = landscapeHex(state, faction);
    // Dwarves: from their Great Tunnel, a tunnel skips 2 hexes.
    const reach =
      faction === 'Dwarves' && tunnelHex === from
        ? LANDSCAPES_CONFIG.dwarvesTunnelSkip + 1
        : skipRange(state, faction) + 1;
    const near = within(state, from, reach);
    // ... and so the Great Tunnel is within reach of whatever its tunnels reach (both ways).
    if (
      faction === 'Dwarves' &&
      tunnelHex !== null &&
      tunnelHex !== from &&
      within(state, from, LANDSCAPES_CONFIG.dwarvesTunnelSkip + 1).has(tunnelHex)
    ) {
      near.add(tunnelHex);
    }
    for (const adj of adjacentHexes(state, faction, from)) {
      near.add(adj);
    }
    near.delete(from);
    const result: number[] = [];
    for (const hex of near) {
      const piece = state.map[hex] ?? null;
      if (state.hexTerrain[hex] !== 'River' || (piece !== null && piece.owner === faction)) {
        result.push(hex);
      }
    }
    return result;
  }

  const isRiver = (hex: number) => state.hexTerrain[hex] === 'River';
  // A river hex holding the faction's own piece (a landscape or town on a river, a Selkies
  // dwelling) is part of the network like any building: reached like land, and crossed like river
  // (BGA table 242946108).
  const own = (hex: number) => {
    const piece = state.map[hex] ?? null;
    return piece !== null && piece.owner === faction;
  };
  const found = new Set<number>();
  const rivers = new Set<number>();
  let frontier: number[] = [from];

  for (let crossed = 0; frontier.length > 0; crossed++) {
    const next: number[] = [];
    for (const hex of frontier) {
      for (const neighbor of adjacentHexes(state, faction, hex)) {
        if (!isRiver(neighbor) || own(neighbor)) {
          found.add(neighbor);
        }
        if (isRiver(neighbor) && crossed < shipping && !rivers.has(neighbor)) {
          rivers.add(neighbor);
          next.push(neighbor);
        }
      }
    }
    frontier = next;
  }
  found.delete(from);
  return [...found];
}

// Every hex at most `distance` hexes from this one (counting through any hex), itself included.
function within(state: GameState, from: number, distance: number): Set<number> {
  const near = new Set<number>([from]);
  let ring: number[] = [from];
  for (let step = 0; step < distance; step++) {
    const nextRing: number[] = [];
    for (const hex of ring) {
      for (const neighbor of layoutNeighbors(state.layout, hex)) {
        if (!near.has(neighbor)) {
          near.add(neighbor);
          nextRing.push(neighbor);
        }
      }
    }
    ring = nextRing;
  }
  return near;
}

export const EndGame = {
  trackPlacePoints: TRACK_PLACE_POINTS,
  networkPlacePoints: NETWORK_PLACE_POINTS,
  coinsPerVictoryPoint: COINS_PER_VICTORY_POINT,
  rankPoints,
  finish: finishEndGame,
  preview: previewEndGame,
  largestNetwork,
  networks,
} as const;
