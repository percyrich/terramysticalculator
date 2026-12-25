/**
 * Foundational contracts for the pure TypeScript Terra Mystica rules engine (`@core/*`).
 *
 * Conventions:
 * - Use American spelling (`color`, `favor`, `center`) in TypeScript types, properties, and code.
 * - Map British names (`Favour`, `Colour`, etc.) strictly at the `.tmcalc` / `.tmmap` JSON boundary
 *   in `SaveGame` so save files stay 100% round-trip compatible with the Godot desktop client.
 * - Keep `@core/*` strictly immutable (except `History`), framework-agnostic, and DOM-free.
 */

export type PlayMode = 'Strict' | 'Lenient' | 'Free';

export type Phase =
  | 'ChoosingGame'
  | 'ChoosingMap'
  | 'ChoosingRoundTiles'
  | 'ChoosingPassTiles'
  | 'ChoosingFactions'
  | 'SettingStartingVictoryPoints'
  | 'PlacingStartingDwellings'
  | 'ChoosingStartingPassTiles'
  | 'Playing'
  | 'Ended';

export type IssueSeverity = 'Note' | 'Warning' | 'Error';

export interface Issue {
  readonly severity: IssueSeverity;
  readonly message: string;
}

export interface GameEvent {
  readonly kind: string;
}

export interface Move {
  readonly $type: string;
}

export interface GameState {
  readonly phase: Phase;
  readonly mode: PlayMode;
  readonly round: number;
}

export interface MoveResult {
  readonly accepted: boolean;
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly issues: readonly Issue[];
}

export const INITIAL_GAME_STATE: GameState = Object.freeze({
  phase: 'ChoosingGame',
  mode: 'Strict',
  round: 0,
});
