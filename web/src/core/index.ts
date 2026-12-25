export * from './data';
export * from './moves';
export * from './record';
export * from './rules';
export * from './state';

import { INITIAL_GAME_STATE, type GameState } from './state';

export function createInitialState(): GameState {
  return INITIAL_GAME_STATE;
}
