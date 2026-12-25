import { useSyncExternalStore } from 'react';
import {
  applyMove,
  createInitialState,
  type GameState,
  type Issue,
  type Move,
  type MoveResult,
} from '@core/index';

export interface HistorySnapshot {
  readonly state: GameState;
  readonly lastIssues: readonly Issue[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly revision: number;
}

type Listener = () => void;

/**
 * Zero-dependency reactive wrapper around the mutable History timeline holding immutable GameState
 * values — mirroring Godot's `Main` + `Core.History` architecture.
 */
export class HistoryStore {
  private readonly listeners = new Set<Listener>();
  private past: GameState[] = [];
  private future: GameState[] = [];
  private snapshot: HistorySnapshot;

  constructor(initialState: GameState = createInitialState()) {
    this.snapshot = Object.freeze({
      state: initialState,
      lastIssues: [],
      canUndo: false,
      canRedo: false,
      revision: 0,
    });
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): HistorySnapshot => this.snapshot;

  dispatch(move: Move): MoveResult {
    const result = applyMove(this.snapshot.state, move);
    if (result.accepted) {
      this.past.push(this.snapshot.state);
      this.future = [];
    }
    this.updateSnapshot(result.state, result.issues);
    return result;
  }

  undo(): boolean {
    const previous = this.past.pop();
    if (!previous) return false;
    this.future.push(this.snapshot.state);
    this.updateSnapshot(previous, []);
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.snapshot.state);
    this.updateSnapshot(next, []);
    return true;
  }

  reset(state: GameState = createInitialState()): void {
    this.past = [];
    this.future = [];
    this.updateSnapshot(state, []);
  }

  private updateSnapshot(state: GameState, lastIssues: readonly Issue[]): void {
    this.snapshot = Object.freeze({
      state,
      lastIssues,
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
      revision: this.snapshot.revision + 1,
    });
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const defaultHistoryStore = new HistoryStore();

export function useHistoryStore(store: HistoryStore = defaultHistoryStore): HistorySnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
