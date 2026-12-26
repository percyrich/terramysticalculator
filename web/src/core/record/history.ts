import { PHASES, type Phase } from '../data/enums';
import type { GameEvent } from '../moves/game-events';
import type { MoveResult } from '../moves/move-result';
import type { Move } from '../moves/moves';
import { applyMove, mergeKey } from '../rules';
import { gameOptionsOf, isPlanning, type GameState } from '../state/game-state';

const PHASE_INDEX: Readonly<Record<Phase, number>> = Object.freeze(
  Object.fromEntries(PHASES.map((phase, index) => [phase, index])) as Record<Phase, number>,
);

export const SESSION_START = 'Session start';
export const GAME_START = 'Game start';
export const STARTING_VICTORY_POINTS = 'Starting VP';

// A bookmarked position in the history: the position's number (positions are numbered as they are
// made) and its name.
export interface Bookmark {
  readonly position: number;
  readonly name: string;
}

export function bookmarksEqual(a: Bookmark | null, b: Bookmark | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return a.position === b.position && a.name === b.name;
}

// One point on the bookmark map: a bookmark, or the end of the active line when that has no
// bookmark (`bookmark` null). `from`: the vertex its edge comes from, the nearest bookmark before
// it on its line (null for Session start).
export interface MapVertex {
  readonly position: number;
  readonly bookmark: Bookmark | null;
  readonly from: number | null;
  readonly active: boolean;
  readonly indent: number;
  readonly onGameLine: boolean;
}

// Where the player is with respect to the game line (`History.gameLineStatus`): on it, or `moves`
// moves off it since leaving it at position `leftFrom`.
export interface GameLineStatus {
  readonly onLine: boolean;
  readonly moves: number;
  readonly leftFrom: number;
}

// The bookmark map: every vertex in list order, and where the player is: on vertex `at` (`towards`
// null), or between two vertices along the active edge from `at` to `towards`.
export interface HistoryMap {
  readonly vertices: readonly MapVertex[];
  readonly at: number;
  readonly towards: number | null;
}

// One record of the game log: a position on the active line, the move that made it (null for
// Session start), the state before and after it, what the move brought about, and its bookmark.
export interface LogEntry {
  readonly position: number;
  readonly move: Move | null;
  readonly before: GameState | null;
  readonly after: GameState;
  readonly events: readonly GameEvent[];
  readonly bookmark: Bookmark | null;
  readonly onGameLine: boolean;
}

// One record in the notes (`History.notes`), oldest first.
export interface NoteEntry {
  readonly entry: LogEntry;
  readonly depth: number;
  readonly opens: boolean;
  readonly active: boolean;
  readonly number: number;
}

// Serializable representation of one position (`History.export` / `History.import`).
export interface PositionData {
  readonly id: number;
  readonly parent: number | null;
  readonly moves: readonly Move[];
  readonly bookmark: string | null;
  readonly next: number | null;
}

export interface HistoryData {
  readonly positions: readonly PositionData[];
  readonly current: number;
  readonly gameEnd: number | null;
  readonly used: Readonly<Record<string, number>>;
}

// The first saved move the rules refused while loading: at that position, from that state, why.
export interface LoadProblem {
  readonly position: number;
  readonly move: Move;
  readonly before: GameState;
  readonly reason: string;
}

export interface HistoryImportResult {
  readonly history: History;
  readonly problem: LoadProblem | null;
}

class Position {
  readonly id: number;
  readonly parent: Position | null;
  readonly moves: readonly Move[];
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly children: Position[] = [];
  next: Position | null = null;
  bookmark: Bookmark | null = null;

  constructor(
    id: number,
    parent: Position | null,
    moves: readonly Move[],
    state: GameState,
    events: readonly GameEvent[],
  ) {
    this.id = id;
    this.parent = parent;
    this.moves = moves;
    this.state = state;
    this.events = events;
  }

  get move(): Move | null {
    return this.moves.length === 0 ? null : (this.moves[this.moves.length - 1] ?? null);
  }
}

// Deep structural equality for immutable GameState values (plain objects, arrays, primitives).
function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return false;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;

  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);

  for (const key of keysA) {
    if (!deepEqual(objA[key], objB[key])) return false;
  }
  if (keysA.length !== keysB.length) {
    for (const key of keysB) {
      if (!(key in objA) && objB[key] !== undefined) return false;
    }
  }
  return true;
}

// Cheap fields first: the full comparison is deep.
function sameState(a: GameState, b: GameState): boolean {
  if (a === b) return true;
  return (
    a.round === b.round &&
    a.phase === b.phase &&
    a.activePlayer === b.activePlayer &&
    deepEqual(a, b)
  );
}

// "Starting VP" when the starting VP step begins; "Game start" when the starting dwellings (or
// setting up a game in progress) begin; "R3_start" the first time a line reaches round 3's actions.
function automaticName(before: GameState, after: GameState): string | null {
  const beforePhase = PHASE_INDEX[before.phase];
  if (
    after.phase === 'SettingStartingVictoryPoints' &&
    beforePhase < PHASE_INDEX.SettingStartingVictoryPoints
  ) {
    return STARTING_VICTORY_POINTS;
  }
  if (
    (after.phase === 'PlacingDwellings' || after.phase === 'SettingUp') &&
    beforePhase < PHASE_INDEX.PlacingDwellings
  ) {
    return GAME_START;
  }
  if (after.phase === 'Playing' && (before.phase !== 'Playing' || before.round !== after.round)) {
    return `R${after.round}_start`;
  }
  return null;
}

// How far the game has got: Setup before round 1; R1 to R6 during a round and its round-end
// spades; End once over.
function stageOf(state: GameState): string {
  switch (state.phase) {
    case 'Playing':
    case 'RoundEndSpades':
      return `R${state.round}`;
    case 'OrderingTurns':
      return state.round > 0 ? `R${state.round}` : 'Setup';
    case 'Finished':
      return 'End';
    default:
      return 'Setup';
  }
}

// The timeline: a tree of positions, each made by one move from the one before it. This is the
// ONLY mutable object in Core: it never recomputes or copies states; undo, redo and jumps just
// move which position is current.
export class History {
  static readonly SESSION_START = SESSION_START;
  static readonly GAME_START = GAME_START;
  static readonly STARTING_VICTORY_POINTS = STARTING_VICTORY_POINTS;

  private readonly root: Position;
  private currentPos: Position;
  private made = 0;
  private readonly positions = new Map<number, Position>();
  private readonly used = new Map<string, number>();
  private gameEnd: Position | null = null;
  private gameLine = new Set<Position>();

  constructor(initial: GameState) {
    this.root = this.make(null, [], initial, []);
    this.root.bookmark = { position: this.root.id, name: SESSION_START };
    this.currentPos = this.root;
  }

  get current(): GameState {
    return this.currentPos.state;
  }

  get currentEvents(): readonly GameEvent[] {
    return this.currentPos.events;
  }

  get currentMove(): Move | null {
    return this.currentPos.move;
  }

  get canUndo(): boolean {
    return this.currentPos.parent !== null;
  }

  get canRedo(): boolean {
    return this.nextOf(this.currentPos) !== null;
  }

  get canBookmark(): boolean {
    return this.currentPos.bookmark === null;
  }

  apply(move: Move): MoveResult {
    const result = applyMove(this.current, move);
    if (!result.accepted) return result;

    const before = this.currentPos;
    const existing = before.children.find((child) => sameState(child.state, result.state));
    if (existing) {
      this.markDivergence(before, existing);
      before.next = existing;
      this.currentPos = existing;
      return result;
    }

    if (this.gameEnd !== null && this.gameLine.has(before)) {
      const ahead = this.gamePositionAhead(before, result.state);
      if (ahead) {
        this.makeCurrent(ahead);
        return result;
      }
    }

    if (this.gameEnd !== null && !this.gameLine.has(before)) {
      const rejoined = this.gamePositionWith(result.state);
      if (rejoined) {
        before.bookmark ??= this.newBookmark(before); // the side line so far stays on the map
        this.makeCurrent(rejoined);
        return result;
      }
    }

    const key = mergeKey(move);
    if (
      key !== null &&
      before.move !== null &&
      mergeKey(before.move) === key &&
      before.bookmark === null &&
      before.children.length === 0 &&
      before.parent !== null &&
      !this.gameLine.has(before)
    ) {
      const parent = before.parent;
      const idx = parent.children.indexOf(before);
      if (idx >= 0) parent.children.splice(idx, 1);
      this.positions.delete(before.id);
      const merged = this.make(parent, [...before.moves, move], result.state, [
        ...before.events,
        ...result.events,
      ]);
      parent.children.push(merged);
      parent.next = merged;
      this.currentPos = merged;
      return result;
    }

    const leftBehind = this.nextOf(before);
    if (leftBehind !== null) {
      const end = this.lineEnd(leftBehind);
      end.bookmark ??= this.newBookmark(end);
    }

    if (
      !isPlanning(before.state) &&
      isPlanning(result.state) &&
      !gameOptionsOf(result.state).calculator
    ) {
      before.bookmark ??= this.newBookmark(before);
    }

    const made = this.make(before, [move], result.state, result.events);
    this.markDivergence(before, made);
    before.children.push(made);
    before.next = made;
    this.currentPos = made;

    const autoName = automaticName(before.state, made.state);
    if (autoName !== null) {
      made.bookmark = { position: made.id, name: this.numbered(autoName, false) };
    }
    return result;
  }

  // ---------- The game line ----------

  get hasGameLine(): boolean {
    return this.gameEnd !== null;
  }

  get activeLineIsGameLine(): boolean {
    return this.gameEnd !== null && this.lineEnd(this.currentPos) === this.gameEnd;
  }

  markGameLine(): void {
    this.gameEnd = this.lineEnd(this.currentPos);
    this.refreshGameLine();
  }

  get gameLineStatus(): GameLineStatus | null {
    if (this.gameEnd === null) return null;
    let moves = 0;
    let p = this.currentPos;
    while (!this.gameLine.has(p)) {
      moves++;
      p = p.parent!;
    }
    return { onLine: moves === 0, moves, leftFrom: p.id };
  }

  returnToGameLine(): boolean {
    const status = this.gameLineStatus;
    if (status === null) return false;
    if (!status.onLine) {
      this.makeCurrent(this.positions.get(status.leftFrom)!);
    }
    return true;
  }

  undo(): boolean {
    if (this.currentPos.parent === null) return false;
    this.currentPos = this.currentPos.parent;
    return true;
  }

  redo(): boolean {
    const after = this.nextOf(this.currentPos);
    if (after === null) return false;
    this.currentPos.next = after;
    this.currentPos = after;
    return true;
  }

  addBookmark(): Bookmark | null {
    if (!this.canBookmark) return null;
    this.currentPos.bookmark = this.newBookmark(this.currentPos);
    return this.currentPos.bookmark;
  }

  deleteBookmark(bookmark: Bookmark): boolean {
    const position = this.find(bookmark);
    if (position === null || position === this.root) return false;
    position.bookmark = null;
    this.prune();
    return true;
  }

  renameBookmark(bookmark: Bookmark, name: string): Bookmark | null {
    const position = this.find(bookmark);
    const trimmed = name.trim();
    if (position === null || position === this.root || trimmed.length === 0) return null;
    position.bookmark = { position: bookmark.position, name: trimmed };
    return position.bookmark;
  }

  jumpTo(bookmark: Bookmark): boolean {
    const target = this.find(bookmark);
    if (target === null) return false;
    const active = this.activeLine();
    if (!active.includes(target)) {
      const end = active[active.length - 1]!;
      end.bookmark ??= this.newBookmark(end);
    }
    this.makeCurrent(target);
    this.prune();
    return true;
  }

  log(): LogEntry[] {
    return this.activeLine().map((p) => this.entryOf(p));
  }

  notes(): NoteEntry[] {
    const active = this.activeLine();
    const onActive = new Set<Position>(active);
    const activeNext = new Map<Position, Position>();
    for (let i = 0; i + 1 < active.length; i++) {
      activeNext.set(active[i]!, active[i + 1]!);
    }

    const continuation = (p: Position): Position | null => {
      if (this.gameEnd !== null && this.gameLine.has(p)) {
        return p.children.find((child) => this.gameLine.has(child)) ?? null;
      }
      if (this.gameEnd === null) {
        const next = activeNext.get(p);
        if (next) return next;
      }
      return p.children[0] ?? null;
    };

    const result: NoteEntry[] = [];
    const walkLine = (start: Position, depth: number, number: number): void => {
      let currentNumber = number;
      for (let p: Position | null = start; p !== null; p = continuation(p), currentNumber++) {
        result.push({
          entry: this.entryOf(p),
          depth,
          opens: depth > 0 && p === start,
          active: onActive.has(p),
          number: currentNumber,
        });
        const next = continuation(p);
        const branches = p.children.filter((child) => child !== next);
        for (const taken of branches) {
          if (onActive.has(taken)) {
            walkLine(taken, depth + 1, currentNumber + 1);
          }
        }
        for (const other of branches) {
          if (!onActive.has(other)) {
            result.push({
              entry: this.entryOf(other),
              depth: depth + 1,
              opens: true,
              active: false,
              number: currentNumber + 1,
            });
          }
        }
      }
    };

    walkLine(this.root, 0, 0);
    return result;
  }

  get logIndex(): number {
    return this.activeLine().indexOf(this.currentPos);
  }

  jumpToPosition(position: number): boolean {
    const target = this.positions.get(position);
    if (!target) return false;
    if (target === this.currentPos) return true;
    this.currentPos.bookmark ??= this.newBookmark(this.currentPos);
    const active = this.activeLine();
    const elsewhere = !active.includes(target);
    if (elsewhere) {
      const end = active[active.length - 1]!;
      end.bookmark ??= this.newBookmark(end);
    }
    this.makeCurrent(target);
    if (elsewhere) {
      this.prune();
    }
    return true;
  }

  toggleBookmark(position: number): boolean {
    const target = this.positions.get(position);
    if (!target || target === this.root) return false;
    if (target.bookmark !== null) {
      return this.deleteBookmark(target.bookmark);
    }
    target.bookmark = this.newBookmark(target);
    return true;
  }

  map(): HistoryMap {
    const active = this.activeLine();
    const onActive = new Set<Position>(active);
    const end = active[active.length - 1]!;
    const isVertex = (p: Position): boolean => p.bookmark !== null || p === end;

    const from = new Map<Position, Position>();
    const below = new Map<Position, Position[]>();
    const stack: { readonly position: Position; readonly above: Position | null }[] = [
      { position: this.root, above: null },
    ];
    while (stack.length > 0) {
      const { position: p, above } = stack.pop()!;
      let vertexHere = above;
      if (isVertex(p)) {
        below.set(p, []);
        if (above !== null) {
          from.set(p, above);
          below.get(above)!.push(p);
        }
        vertexHere = p;
      }
      for (let i = p.children.length - 1; i >= 0; i--) {
        stack.push({ position: p.children[i]!, above: vertexHere });
      }
    }

    const vertices: MapVertex[] = [];
    const todo: { readonly vertex: Position; readonly indent: number }[] = [
      { vertex: this.root, indent: 0 },
    ];
    while (todo.length > 0) {
      const { vertex: v, indent } = todo.pop()!;
      const fromVertex = from.get(v);
      vertices.push({
        position: v.id,
        bookmark: v.bookmark,
        from: fromVertex ? fromVertex.id : null,
        active: onActive.has(v),
        indent,
        onGameLine: this.gameLine.has(v),
      });
      const main = this.nextVertex(v, isVertex);
      if (main !== null) {
        todo.push({ vertex: main, indent });
      }
      const branches = below.get(v)!;
      for (let i = branches.length - 1; i >= 0; i--) {
        const branch = branches[i]!;
        if (branch !== main) {
          todo.push({ vertex: branch, indent: indent + 1 });
        }
      }
    }

    if (isVertex(this.currentPos)) {
      return { vertices, at: this.currentPos.id, towards: null };
    }
    let at = this.currentPos.parent!;
    while (at.bookmark === null) {
      at = at.parent!;
    }
    return {
      vertices,
      at: at.id,
      towards: this.nextVertex(this.currentPos, isVertex)!.id,
    };
  }

  // ---------- Saving and loading (SaveGame) ----------

  export(): HistoryData {
    const sorted = [...this.positions.values()].sort((a, b) => a.id - b.id);
    const positions: PositionData[] = sorted.map((p) => ({
      id: p.id,
      parent: p.parent?.id ?? null,
      moves: [...p.moves],
      bookmark: p.bookmark?.name ?? null,
      next: p.next?.id ?? null,
    }));
    const used: Record<string, number> = {};
    for (const [series, last] of this.used) {
      used[series] = last;
    }
    return {
      positions,
      current: this.currentPos.id,
      gameEnd: this.gameEnd?.id ?? null,
      used,
    };
  }

  static import(data: HistoryData, initial: GameState): HistoryImportResult {
    let problem: LoadProblem | null = null;
    const history = new History(initial);

    const children = data.positions
      .filter((p) => p.parent !== null)
      .slice()
      .sort((a, b) => a.id - b.id);

    for (const saved of children) {
      const parent = history.positions.get(saved.parent!);
      if (!parent) continue; // its parent could not be replayed

      let state = parent.state;
      const events: GameEvent[] = [];
      let refused: string | null = null;

      for (const move of saved.moves) {
        const result = applyMove(state, move);
        if (!result.accepted) {
          const reason =
            result.issues.find((issue) => issue.severity === 'Error')?.message ?? 'refused';
          refused = reason;
          problem ??= { position: saved.id, move, before: parent.state, reason };
          break;
        }
        state = result.state;
        events.push(...result.events);
      }

      if (refused !== null) continue;

      const position = new Position(saved.id, parent, saved.moves, state, events);
      history.positions.set(saved.id, position);
      parent.children.push(position);
      if (saved.bookmark !== null) {
        position.bookmark = { position: saved.id, name: saved.bookmark };
      }
    }

    let maxId = 0;
    for (const id of history.positions.keys()) {
      if (id > maxId) maxId = id;
    }
    history.made = maxId + 1;

    for (const saved of data.positions) {
      if (saved.next !== null) {
        const from = history.positions.get(saved.id);
        const to = history.positions.get(saved.next);
        if (from && to && to.parent === from) {
          from.next = to;
        }
      }
    }

    for (const [series, last] of Object.entries(data.used)) {
      history.used.set(series, last);
    }

    const parents = new Map<number, number | null>();
    for (const p of data.positions) {
      parents.set(p.id, p.parent);
    }

    const nearest = (id: number): Position => {
      for (let at: number | null = id; at !== null; at = parents.get(at) ?? null) {
        const found = history.positions.get(at);
        if (found) return found;
      }
      return history.root;
    };

    if (data.gameEnd !== null) {
      history.gameEnd = nearest(data.gameEnd);
      history.refreshGameLine();
    }
    history.makeCurrent(nearest(data.current));
    return { history, problem };
  }

  // ---------- Inside ----------

  private make(
    parent: Position | null,
    moves: readonly Move[],
    state: GameState,
    events: readonly GameEvent[],
  ): Position {
    const position = new Position(this.made++, parent, moves, state, events);
    this.positions.set(position.id, position);
    return position;
  }

  private find(bookmark: Bookmark): Position | null {
    const position = this.positions.get(bookmark.position);
    return position && bookmarksEqual(position.bookmark, bookmark) ? position : null;
  }

  private entryOf(p: Position): LogEntry {
    return {
      position: p.id,
      move: p.move,
      before: p.parent?.state ?? null,
      after: p.state,
      events: p.events,
      bookmark: p.bookmark,
      onGameLine: this.gameLine.has(p),
    };
  }

  private markDivergence(from: Position, to: Position): void {
    if (this.gameEnd !== null && this.gameLine.has(from) && !this.gameLine.has(to)) {
      from.bookmark ??= this.newBookmark(from);
    }
  }

  private refreshGameLine(): void {
    this.gameLine = new Set<Position>();
    for (let p = this.gameEnd; p !== null; p = p.parent) {
      this.gameLine.add(p);
    }
  }

  private gamePositionWith(state: GameState): Position | null {
    for (const p of this.gameLine) {
      if (sameState(p.state, state)) return p;
    }
    return null;
  }

  private gamePositionAhead(from: Position, state: GameState): Position | null {
    for (
      let p = from.children.find((child) => this.gameLine.has(child)) ?? null;
      p !== null;
      p = p.children.find((child) => this.gameLine.has(child)) ?? null
    ) {
      if (sameState(p.state, state)) return p;
    }
    return null;
  }

  private nextOf(p: Position): Position | null {
    if (this.gameLine.has(p)) {
      const onLine = p.children.find((child) => this.gameLine.has(child));
      if (onLine) return onLine;
    }
    return p.next;
  }

  private lineEnd(from: Position): Position {
    let p = from;
    for (let next = this.nextOf(p); next !== null; next = this.nextOf(p)) {
      p = next;
    }
    return p;
  }

  private makeCurrent(target: Position): void {
    for (let p = target; p.parent !== null; p = p.parent) {
      p.parent.next = p;
    }
    this.currentPos = target;
  }

  private activeLine(): Position[] {
    const line: Position[] = [];
    for (let p: Position | null = this.currentPos; p !== null; p = p.parent) {
      line.push(p);
    }
    line.reverse();
    for (let p = this.nextOf(this.currentPos); p !== null; p = this.nextOf(p)) {
      line.push(p);
    }
    return line;
  }

  private nextVertex(position: Position, isVertex: (p: Position) => boolean): Position | null {
    for (let p = this.nextOf(position); p !== null; p = this.nextOf(p)) {
      if (isVertex(p)) return p;
    }
    return null;
  }

  private prune(): void {
    const keep = new Set<Position>(this.activeLine());
    for (const p of this.gameLine) {
      keep.add(p); // the game line is never dropped
    }

    const all: Position[] = [];
    const stack: Position[] = [this.root];
    while (stack.length > 0) {
      const p = stack.pop()!;
      all.push(p);
      for (const child of p.children) {
        stack.push(child);
      }
    }

    for (let i = all.length - 1; i >= 0; i--) {
      const p = all[i]!;
      if (p.bookmark !== null || p.children.some((child) => keep.has(child))) {
        keep.add(p);
      }
    }

    for (const p of all) {
      if (!keep.has(p)) {
        this.positions.delete(p.id);
        continue;
      }
      for (let i = p.children.length - 1; i >= 0; i--) {
        if (!keep.has(p.children[i]!)) {
          p.children.splice(i, 1);
        }
      }
      if (p.next !== null && !keep.has(p.next)) {
        p.next = p.children.length > 0 ? p.children[p.children.length - 1]! : null;
      }
    }
  }

  private newBookmark(position: Position): Bookmark {
    return { position: position.id, name: this.numbered(stageOf(position.state), true) };
  }

  private numbered(series: string, numberFirst: boolean): string {
    const n = (this.used.get(series) ?? 0) + 1;
    this.used.set(series, n);
    return n === 1 && !numberFirst ? series : `${series}_${n}`;
  }
}
