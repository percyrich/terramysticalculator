export {
  INITIAL_GAME_STATE,
  type GameEvent,
  type GameState,
  type Issue,
  type IssueSeverity,
  type Move,
  type MoveResult,
  type Phase,
  type PlayMode,
} from './types';

import { INITIAL_GAME_STATE, type GameState, type Move, type MoveResult } from './types';

/**
 * Single rules entrypoint mirroring C# `Rules.Apply(state, move)`.
 * Wave 1 replaces this scaffold stub with the complete ported rules engine.
 */
export function applyMove(state: GameState, move: Move): MoveResult {
  return {
    accepted: false,
    state,
    events: [],
    issues: [
      {
        severity: 'Error',
        message: `Move "${move.$type}" is not implemented yet (scaffold placeholder).`,
      },
    ],
  };
}

export function createInitialState(): GameState {
  return INITIAL_GAME_STATE;
}
