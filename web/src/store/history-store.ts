import { useSyncExternalStore } from 'react';
import type { GameConversionOutcome } from '@convert/index';
import {
  computeGameStats,
  createInitialState,
  describeMove,
  History,
  logLines as buildLogLines,
  mapFileFromJson,
  mapFileToJson,
  noteLines as buildNoteLines,
  previewEndGame,
  saveGameFromJson,
  saveGameToJson,
  type Bookmark,
  type GameEvent,
  type GameLineStatus,
  type GameState,
  type GameStats,
  type HistoryData,
  type HistoryMap,
  type Issue,
  type LogEntry,
  type LogLine,
  type MapLoadResult,
  type Move,
  type MoveResult,
  type NoteEntry,
  type NoteLine,
  type ScorePreview,
} from '@core/index';
import { loadAutosaveJson, saveAutosaveJson, type FileSystemFileHandleLike } from '@storage/index';
import type { HistoryTransition, TransitionKind } from '@ui/contracts';

export type AutosaveState = 'idle' | 'pending' | 'saved' | 'error';

export interface HistorySnapshot {
  readonly state: GameState;
  readonly lastIssues: readonly Issue[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly canBookmark: boolean;
  readonly hasGameLine: boolean;
  readonly activeLineIsGameLine: boolean;
  readonly gameLineStatus: GameLineStatus | null;
  readonly logEntries: readonly LogEntry[];
  readonly logLines: readonly LogLine[];
  readonly logIndex: number;
  readonly historyMap: HistoryMap;
  readonly notes: readonly NoteEntry[];
  readonly noteLines: readonly NoteLine[];
  readonly scorePreviews: readonly ScorePreview[];
  readonly note: string | null;
  readonly prompt: string | null;
  readonly autosaveState: AutosaveState;
  readonly activeFileName: string | null;
  readonly hasFileHandle: boolean;
  readonly sharedGameLoaded: boolean;
  readonly revision: number;
  readonly lastTransition: HistoryTransition | null;
}

export interface LoadSaveOptions {
  readonly handle?: FileSystemFileHandleLike | null;
  readonly fileName?: string | null;
}

export interface LoadHistoryOptions extends LoadSaveOptions {
  readonly skipAutosave?: boolean;
  readonly sharedGame?: boolean;
}

export interface LoadSaveOutcome {
  readonly ok: boolean;
  readonly error: string | null;
  readonly warning: string | null;
}

export interface ImportGameOutcome {
  readonly ok: boolean;
  readonly outcome: GameConversionOutcome | null;
  readonly error: string | null;
}

export interface HistoryStoreOptions {
  readonly autosaveDelayMs?: number;
  readonly defaultNoteDurationMs?: number;
  readonly saveAutosave?: (json: string) => Promise<void>;
  readonly loadAutosave?: () => Promise<string | null>;
}

type Listener = () => void;

const DEFAULT_AUTOSAVE_DELAY_MS = 2000;
const DEFAULT_NOTE_DURATION_MS = 5000;

/**
 * Zero-dependency reactive wrapper around `@core/index`'s mutable `History` timeline tree,
 * exposing frozen snapshots for React 19's `useSyncExternalStore` and managing debounced
 * IndexedDB autosave, `.tmcalc` / `.tmmap` / BGA & Snellman `.json` I/O, and transient notes.
 */
export class HistoryStore {
  private readonly listeners = new Set<Listener>();
  private readonly autosaveDelayMs: number;
  private readonly defaultNoteDurationMs: number;
  private readonly saveAutosaveFn: (json: string) => Promise<void>;
  private readonly loadAutosaveFn: () => Promise<string | null>;

  private history: History;
  private lastIssues: readonly Issue[] = [];
  private note: string | null = null;
  private prompt: string | null = null;
  private autosaveState: AutosaveState = 'idle';
  private activeFileHandle: FileSystemFileHandleLike | null = null;
  private activeFileName: string | null = null;
  private sharedGameLoaded = false;
  private revision = 0;
  private lastTransition: HistoryTransition | null = null;

  private noteTimer: ReturnType<typeof setTimeout> | null = null;
  private autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private autosaveSequence = 0;
  private snapshot: HistorySnapshot;

  constructor(initialState: GameState = createInitialState(), options: HistoryStoreOptions = {}) {
    this.autosaveDelayMs = options.autosaveDelayMs ?? DEFAULT_AUTOSAVE_DELAY_MS;
    this.defaultNoteDurationMs = options.defaultNoteDurationMs ?? DEFAULT_NOTE_DURATION_MS;
    this.saveAutosaveFn = options.saveAutosave ?? saveAutosaveJson;
    this.loadAutosaveFn = options.loadAutosave ?? loadAutosaveJson;
    this.history = new History(initialState);
    this.snapshot = this.buildSnapshot();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): HistorySnapshot => this.snapshot;

  // ---------- Timeline & game actions ----------

  dispatch(move: Move): MoveResult {
    const before = this.history.current;
    const result = this.history.apply(move);
    this.lastIssues = result.issues;

    if (result.issues.length > 0) {
      const message = result.issues.map((issue) => issue.message).join('\n');
      this.setNoteInternal(message, this.defaultNoteDurationMs);
    }

    if (result.accepted) {
      this.sharedGameLoaded = false;
      this.scheduleAutosave();
      this.recordTransition('dispatch', before, this.history.current, move, result.events);
    }

    this.emit();
    return result;
  }

  undo(): boolean {
    const before = this.history.current;
    const undoneMove = this.history.currentMove;
    const undoneEvents = this.history.currentEvents;
    if (!this.history.undo()) return false;
    this.lastIssues = [];
    this.recordTransition('undo', before, this.history.current, undoneMove, undoneEvents);
    this.emit();
    return true;
  }

  redo(): boolean {
    const before = this.history.current;
    if (!this.history.redo()) return false;
    this.lastIssues = [];
    this.recordTransition(
      'redo',
      before,
      this.history.current,
      this.history.currentMove,
      this.history.currentEvents,
    );
    this.emit();
    return true;
  }

  addBookmark(): Bookmark | null {
    const bookmark = this.history.addBookmark();
    if (bookmark === null) return null;
    this.scheduleAutosave();
    this.emit();
    return bookmark;
  }

  deleteBookmark(bookmark: Bookmark): boolean {
    if (!this.history.deleteBookmark(bookmark)) return false;
    this.scheduleAutosave();
    this.emit();
    return true;
  }

  renameBookmark(bookmark: Bookmark, name: string): Bookmark | null {
    const renamed = this.history.renameBookmark(bookmark, name);
    if (renamed === null) return null;
    this.scheduleAutosave();
    this.emit();
    return renamed;
  }

  toggleBookmark(position: number): boolean {
    if (!this.history.toggleBookmark(position)) return false;
    this.scheduleAutosave();
    this.emit();
    return true;
  }

  jumpToBookmark(bookmark: Bookmark): boolean {
    const before = this.history.current;
    if (!this.history.jumpTo(bookmark)) return false;
    this.lastIssues = [];
    this.recordTransition('jump', before, this.history.current, null, []);
    this.emit();
    return true;
  }

  jumpToPosition(position: number): boolean {
    const before = this.history.current;
    if (!this.history.jumpToPosition(position)) return false;
    this.lastIssues = [];
    this.recordTransition('jump', before, this.history.current, null, []);
    this.emit();
    return true;
  }

  markGameLine(): void {
    this.history.markGameLine();
    this.scheduleAutosave();
    this.emit();
  }

  returnToGameLine(): boolean {
    const before = this.history.current;
    if (!this.history.returnToGameLine()) return false;
    this.lastIssues = [];
    this.recordTransition('jump', before, this.history.current, null, []);
    this.emit();
    return true;
  }

  reset(initialState: GameState = createInitialState()): void {
    const before = this.history.current;
    this.cancelAutosaveTimer();
    this.autosaveSequence++;
    this.history = new History(initialState);
    this.lastIssues = [];
    this.autosaveState = 'idle';
    this.activeFileHandle = null;
    this.activeFileName = null;
    this.sharedGameLoaded = false;
    this.clearNoteTimer();
    this.note = null;
    this.prompt = null;
    this.recordTransition('reset', before, this.history.current, null, []);
    this.emit();
  }

  showNote(text: string | null, durationMs: number = this.defaultNoteDurationMs): void {
    this.setNoteInternal(text, durationMs);
    this.emit();
  }

  showPrompt(text: string | null): void {
    this.prompt = text && text.length > 0 ? text : null;
    this.emit();
  }

  clearNote(): void {
    this.clearNoteTimer();
    if (this.note === null) return;
    this.note = null;
    this.emit();
  }

  computeGameStats(): GameStats {
    const played = this.snapshot.logEntries.slice(0, this.snapshot.logIndex + 1);
    return computeGameStats(played, this.snapshot.state);
  }

  // ---------- Save / Load / Convert ----------

  getActiveFileHandle(): FileSystemFileHandleLike | null {
    return this.activeFileHandle;
  }

  setActiveFileHandle(handle: FileSystemFileHandleLike | null, fileName?: string | null): void {
    this.activeFileHandle = handle;
    this.activeFileName = fileName ?? handle?.name ?? null;
    this.emit();
  }

  clearActiveFileHandle(): void {
    if (this.activeFileHandle === null && this.activeFileName === null) return;
    this.activeFileHandle = null;
    this.activeFileName = null;
    this.emit();
  }

  dismissSharedBanner(): void {
    if (!this.sharedGameLoaded) return;
    this.sharedGameLoaded = false;
    this.emit();
  }

  exportHistoryData(): HistoryData {
    return this.history.export();
  }

  loadHistoryData(data: HistoryData, options: LoadHistoryOptions = {}): LoadSaveOutcome {
    const { history, problem } = History.import(data, createInitialState());
    const before = this.history.current;
    this.history = history;
    this.lastIssues = [];
    this.prompt = null;
    this.activeFileHandle = options.handle ?? null;
    this.activeFileName = options.fileName ?? options.handle?.name ?? null;
    this.sharedGameLoaded = options.sharedGame === true;
    this.recordTransition('load', before, this.history.current, null, []);

    let warning: string | null = null;
    if (problem !== null) {
      const desc = describeMove(problem.before, problem.move, [], problem.before);
      warning = `Loaded game, but stopped at a move the rules refuse: ${desc} (${problem.reason})`;
      this.setNoteInternal(warning, this.defaultNoteDurationMs);
    }

    if (options.skipAutosave) {
      this.cancelAutosaveTimer();
      this.autosaveSequence++;
      this.autosaveState = 'idle';
    } else {
      this.scheduleAutosave();
    }

    this.emit();
    return { ok: true, error: null, warning };
  }

  exportSaveJson(): string {
    return saveGameToJson(this.history);
  }

  loadSaveJson(json: string, options: LoadSaveOptions = {}): LoadSaveOutcome {
    const loaded = saveGameFromJson(json);
    if (loaded.history === null) {
      return {
        ok: false,
        error: loaded.error ?? 'Not a readable Terra Mystica Calculator save.',
        warning: null,
      };
    }

    const before = this.history.current;
    this.history = loaded.history;
    this.lastIssues = [];
    this.prompt = null;
    this.activeFileHandle = options.handle ?? null;
    this.activeFileName = options.fileName ?? options.handle?.name ?? null;
    this.sharedGameLoaded = false;
    this.recordTransition('load', before, this.history.current, null, []);

    let warning: string | null = null;
    if (loaded.problem !== null) {
      const desc = describeMove(
        loaded.problem.before,
        loaded.problem.move,
        [],
        loaded.problem.before,
      );
      warning = `Loaded save, but stopped at a move the rules refuse: ${desc} (${loaded.problem.reason})`;
      this.setNoteInternal(warning, this.defaultNoteDurationMs);
    }

    this.scheduleAutosave();
    this.emit();
    return { ok: true, error: null, warning };
  }

  async importGameJson(json: string, options: LoadSaveOptions = {}): Promise<ImportGameOutcome> {
    const asSave = saveGameFromJson(json);
    if (asSave.history !== null) {
      const before = this.history.current;
      this.history = asSave.history;
      this.lastIssues = [];
      this.prompt = null;
      this.activeFileHandle = options.handle ?? null;
      this.activeFileName = options.fileName ?? options.handle?.name ?? null;
      this.sharedGameLoaded = false;
      this.recordTransition('load', before, this.history.current, null, []);
      if (asSave.problem !== null) {
        const desc = describeMove(
          asSave.problem.before,
          asSave.problem.move,
          [],
          asSave.problem.before,
        );
        this.setNoteInternal(
          `Loaded save, but stopped at a move the rules refuse: ${desc} (${asSave.problem.reason})`,
          this.defaultNoteDurationMs,
        );
      }
      this.scheduleAutosave();
      this.emit();
      return { ok: true, outcome: null, error: null };
    }

    const { convertGameJson } = await import('@convert/index');
    const outcome = convertGameJson(json);
    if (outcome.result === null) {
      return {
        ok: false,
        outcome,
        error: outcome.error ?? 'Converter failed: incorrect JSON.',
      };
    }

    const history = outcome.result.history;
    if (!history.hasGameLine) {
      history.markGameLine();
    }
    const before = this.history.current;
    this.history = history;
    this.lastIssues = [];
    this.prompt = null;
    // Imported BGA/Snellman JSON does not become an in-place .tmcalc save path.
    this.activeFileHandle = null;
    this.activeFileName = null;
    this.sharedGameLoaded = false;
    this.recordTransition('load', before, this.history.current, null, []);
    this.scheduleAutosave();
    this.emit();
    return { ok: true, outcome, error: null };
  }

  exportCustomMapJson(_name: string): string {
    return mapFileToJson(this.history.current.layout, this.history.current.hexTerrain);
  }

  loadCustomMapJson(json: string): MapLoadResult {
    return mapFileFromJson(json);
  }

  async restoreAutosave(): Promise<boolean> {
    try {
      const json = await this.loadAutosaveFn();
      if (json === null) return false;
      const loaded = saveGameFromJson(json);
      if (loaded.history === null) return false;
      const before = this.history.current;
      this.cancelAutosaveTimer();
      this.autosaveSequence++;
      this.history = loaded.history;
      this.lastIssues = [];
      this.prompt = null;
      this.sharedGameLoaded = false;
      this.autosaveState = 'saved';
      this.recordTransition('load', before, this.history.current, null, []);
      this.emit();
      return true;
    } catch {
      return false;
    }
  }

  async flushAutosave(): Promise<void> {
    this.cancelAutosaveTimer();
    if (!this.history.canUndo && !this.history.canRedo) {
      return;
    }
    const sequence = ++this.autosaveSequence;
    const json = saveGameToJson(this.history);
    try {
      await this.saveAutosaveFn(json);
      if (sequence === this.autosaveSequence) {
        this.autosaveState = 'saved';
        this.emit();
      }
    } catch {
      if (sequence === this.autosaveSequence) {
        this.autosaveState = 'error';
        this.emit();
      }
    }
  }

  dispose(): void {
    this.clearNoteTimer();
    this.cancelAutosaveTimer();
    this.autosaveSequence++;
    this.listeners.clear();
  }

  // ---------- Internals ----------

  private setNoteInternal(text: string | null, durationMs: number): void {
    this.clearNoteTimer();
    if (text === null || text.length === 0) {
      this.note = null;
      return;
    }
    this.note = text;
    if (Number.isFinite(durationMs) && durationMs > 0) {
      this.noteTimer = setTimeout(() => {
        this.noteTimer = null;
        if (this.note === text) {
          this.note = null;
          this.emit();
        }
      }, durationMs);
    }
  }

  private clearNoteTimer(): void {
    if (this.noteTimer !== null) {
      clearTimeout(this.noteTimer);
      this.noteTimer = null;
    }
  }

  private scheduleAutosave(): void {
    if (!this.history.canUndo && !this.history.canRedo) {
      return;
    }
    this.cancelAutosaveTimer();
    const sequence = ++this.autosaveSequence;
    this.autosaveState = 'pending';
    this.autosaveTimer = setTimeout(() => {
      this.autosaveTimer = null;
      const json = saveGameToJson(this.history);
      void this.saveAutosaveFn(json).then(
        () => {
          if (sequence === this.autosaveSequence) {
            this.autosaveState = 'saved';
            this.emit();
          }
        },
        () => {
          if (sequence === this.autosaveSequence) {
            this.autosaveState = 'error';
            this.emit();
          }
        },
      );
    }, this.autosaveDelayMs);
  }

  private cancelAutosaveTimer(): void {
    if (this.autosaveTimer !== null) {
      clearTimeout(this.autosaveTimer);
      this.autosaveTimer = null;
    }
  }

  private recordTransition(
    kind: TransitionKind,
    before: GameState,
    after: GameState,
    move: Move | null,
    events: readonly GameEvent[],
  ): void {
    this.lastTransition = Object.freeze({
      revision: this.revision + 1,
      kind,
      before,
      after,
      move,
      events,
    });
  }

  private buildSnapshot(): HistorySnapshot {
    const state = this.history.current;
    const logEntries = this.history.log();
    const logIndex = this.history.logIndex;
    const currentPosition = logEntries[logIndex]?.position ?? 0;
    const notes = this.history.notes();

    return Object.freeze({
      state,
      lastIssues: this.lastIssues,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      canBookmark: this.history.canBookmark,
      hasGameLine: this.history.hasGameLine,
      activeLineIsGameLine: this.history.activeLineIsGameLine,
      gameLineStatus: this.history.gameLineStatus,
      logEntries,
      logLines: buildLogLines(logEntries, logIndex + 1),
      logIndex,
      historyMap: this.history.map(),
      notes,
      noteLines: buildNoteLines(notes, currentPosition),
      scorePreviews: previewEndGame(state),
      note: this.note,
      prompt: this.prompt,
      autosaveState: this.autosaveState,
      activeFileName: this.activeFileName,
      hasFileHandle: this.activeFileHandle !== null,
      sharedGameLoaded: this.sharedGameLoaded,
      revision: this.revision,
      lastTransition: this.lastTransition,
    });
  }

  private emit(): void {
    this.revision += 1;
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const defaultHistoryStore = new HistoryStore();

export function useHistoryStore(store: HistoryStore = defaultHistoryStore): HistorySnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
