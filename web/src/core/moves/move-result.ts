import type { GameState } from '../state/game-state';
import type { GameEvent } from './game-events';

// Error = move refused. Warning = move allowed but leaving someone in debt or below 0 VP (refused in Strict).
// Note = move allowed, with something worth knowing (spades lost, a wasted power action, ...).
export const ISSUE_SEVERITIES = ['Note', 'Warning', 'Error'] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

export interface Issue {
  readonly severity: IssueSeverity;
  readonly message: string;
}

export interface MoveResult {
  readonly accepted: boolean;
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly issues: readonly Issue[];
}

export const NO_ISSUES: readonly Issue[] = Object.freeze([]);
const NO_EVENTS: readonly GameEvent[] = Object.freeze([]);

export function moveOk(state: GameState, ...events: GameEvent[]): MoveResult {
  return {
    accepted: true,
    state,
    events,
    issues: NO_ISSUES,
  };
}

export function moveOkWithIssues(
  state: GameState,
  events: readonly GameEvent[],
  issues: readonly Issue[],
): MoveResult {
  return {
    accepted: issues.every((issue) => issue.severity !== 'Error'),
    state,
    events,
    issues,
  };
}

export function moveRejected(unchanged: GameState, message: string): MoveResult {
  return {
    accepted: false,
    state: unchanged,
    events: NO_EVENTS,
    issues: [{ severity: 'Error', message }],
  };
}
