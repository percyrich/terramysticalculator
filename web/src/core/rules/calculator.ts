import { CONFIG } from '../data/config';
import { layoutContains } from '../data/map-layout';
import type { GameEvent } from '../moves/game-events';
import {
  moveOk,
  moveOkWithIssues,
  moveRejected,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  CalculatorGainMove,
  PlaceNeutralBridgeMove,
  PlaceNeutralDwellingMove,
  PlaceNeutralPriestMove,
  RemoveNeutralBridgeMove,
  RemoveNeutralDwellingMove,
  RemoveNeutralPriestMove,
  TakePassTileCoinMove,
} from '../moves/moves';
import {
  gameOptionsOf,
  isBridged,
  isHexOccupied,
  isInGame,
  isSlotTaken,
  neutralsOf,
  playerOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import type { NeutralBoard } from '../state/game-state-parts';
import { powerGainCapacity } from '../state/power';
import { phaseIndex } from './checks';
import { gainPriest } from './cults';
import { gainPower } from './power';
import { name } from './rules';
import { bridgeEdges } from './towns';

type NeutralMove =
  | PlaceNeutralDwellingMove
  | RemoveNeutralDwellingMove
  | PlaceNeutralBridgeMove
  | RemoveNeutralBridgeMove
  | PlaceNeutralPriestMove
  | RemoveNeutralPriestMove;

export function applyNeutral(state: GameState, move: NeutralMove): MoveResult {
  if (!gameOptionsOf(state).calculator) {
    return moveRejected(state, 'Only Calculator games have a neutral opponent.');
  }
  if (phaseIndex(state.phase) < phaseIndex('PlacingDwellings')) {
    return moveRejected(
      state,
      "The neutral opponent's pieces go on the board once the game has started.",
    );
  }
  const board = neutralsOf(state);
  let changed: NeutralBoard | null = null;
  let refusal: string | null = null;
  switch (move.$type) {
    case 'PlaceNeutralDwelling':
      if (!layoutContains(state.layout, move.hex) || state.hexTerrain[move.hex] === 'River') {
        refusal = 'A neutral dwelling goes on a land hex.';
      } else if (isHexOccupied(state, move.hex)) {
        refusal = 'That hex is already occupied.';
      } else {
        changed = { ...board, hexes: [...board.hexes, move.hex] };
      }
      break;
    case 'RemoveNeutralDwelling': {
      const idx = board.hexes.indexOf(move.hex);
      if (idx < 0) {
        refusal = 'There is no neutral dwelling there.';
      } else {
        changed = {
          ...board,
          hexes: [...board.hexes.slice(0, idx), ...board.hexes.slice(idx + 1)],
        };
      }
      break;
    }
    case 'PlaceNeutralBridge': {
      const a = Math.min(move.hexA, move.hexB);
      const b = Math.max(move.hexA, move.hexB);
      if (!bridgeEdges(state).some((e) => e.hexA === a && e.hexB === b)) {
        refusal = 'A bridge must join two land hexes across the edge between two river hexes.';
      } else if (isBridged(state, a, b)) {
        refusal = 'There is already a bridge there.';
      } else {
        changed = { ...board, bridges: [...board.bridges, { hexA: a, hexB: b }] };
      }
      break;
    }
    case 'RemoveNeutralBridge': {
      const a = Math.min(move.hexA, move.hexB);
      const b = Math.max(move.hexA, move.hexB);
      const idx = board.bridges.findIndex((br) => br.hexA === a && br.hexB === b);
      if (idx < 0) {
        refusal = 'There is no neutral bridge there.';
      } else {
        changed = {
          ...board,
          bridges: [...board.bridges.slice(0, idx), ...board.bridges.slice(idx + 1)],
        };
      }
      break;
    }
    case 'PlaceNeutralPriest':
      if (move.slot < 0 || move.slot >= CONFIG.priestSlotsPerZone) {
        refusal = 'There is no such slot.';
      } else if (isSlotTaken(state, move.track, move.slot)) {
        refusal = 'That slot is already taken.';
      } else {
        changed = {
          ...board,
          priests: [...board.priests, { track: move.track, slot: move.slot }],
        };
      }
      break;
    case 'RemoveNeutralPriest': {
      const idx = board.priests.findIndex((p) => p.track === move.track && p.slot === move.slot);
      if (idx < 0) {
        refusal = 'There is no neutral priest there.';
      } else {
        changed = {
          ...board,
          priests: [...board.priests.slice(0, idx), ...board.priests.slice(idx + 1)],
        };
      }
      break;
    }
  }
  if (changed === null) {
    return moveRejected(state, refusal ?? 'Nothing to change.');
  }
  return moveOk({ ...state, neutral: changed });
}

// The +1 panel: a coin, a worker, a priest or a power given to the faction (CalculatorGain).
export function applyCalculatorGain(state: GameState, move: CalculatorGainMove): MoveResult {
  if (!gameOptionsOf(state).calculator) {
    return moveRejected(state, 'Resources are given by hand only in Calculator games.');
  }
  if (state.phase !== 'Playing' && state.phase !== 'RoundEndSpades') {
    return moveRejected(state, 'Resources are given by hand once play has begun.');
  }
  if (!isInGame(state, move.player)) {
    return moveRejected(state, `The ${name(move.player)} are not in the game.`);
  }
  if (isCalculatorStrict(state) && move.kind !== 'Power') {
    return moveRejected(state, 'Calculator Strict gives power only.');
  }
  const player = playerOf(state, move.player);
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next: GameState;
  switch (move.kind) {
    case 'Coin':
      next = withPlayer(state, { ...player, coins: player.coins + 1 });
      events.push({ kind: 'CoinGained', faction: move.player, newCoins: player.coins + 1 });
      break;
    case 'Worker':
      next = withPlayer(state, { ...player, workers: player.workers + 1 });
      break;
    case 'Priest':
      if (
        player.priestDebt === 0 &&
        player.priestSupply.length === 0 &&
        !(move.player === 'Riverwalkers' && player.wheelPriests.length > 0)
      ) {
        return moveRejected(state, `The ${name(move.player)} have no priest left in their supply.`);
      }
      next = gainPriest(state, move.player, events, warnings);
      break;
    default:
      if (powerGainCapacity(player.power) === 0) {
        return moveRejected(state, `The ${name(move.player)}' power is all in bowl III already.`);
      }
      next = gainPower(state, move.player, 1, 'Calculator', events);
      break;
  }
  return moveOkWithIssues(next, events, warnings);
}

// Calculator Strict (GameOptions.calculatorStrict): debt and the pyro rule refused as in Strict mode.
export function isCalculatorStrict(state: GameState): boolean {
  const opts = gameOptionsOf(state);
  return opts.calculator && opts.calculatorStrict;
}

// A coin off a pass tile in the bank (Calculator: right-click), once the game has started.
export function applyTakePassTileCoin(state: GameState, move: TakePassTileCoinMove): MoveResult {
  if (!gameOptionsOf(state).calculator) {
    return moveRejected(state, 'Coins are taken off pass tiles by hand only in Calculator games.');
  }
  if (
    phaseIndex(state.phase) < phaseIndex('PlacingDwellings') ||
    !state.passTileBank.includes(move.tile)
  ) {
    return moveRejected(state, 'That pass tile is not in the bank.');
  }
  const current = state.passTileCoins[move.tile]!;
  if (current === 0) {
    return moveRejected(state, 'There is no coin on that pass tile.');
  }
  const nextCoins = state.passTileCoins.slice();
  nextCoins[move.tile] = current - 1;
  return moveOk({ ...state, passTileCoins: nextCoins });
}
