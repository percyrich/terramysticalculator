import {
  isInGame,
  playerOf,
  TRACK_INDEX,
  TRACKS,
  type Faction,
  type GameState,
  type Move,
  type MoveResult,
  type Piece,
  type PieceKind,
} from '@core/index';
import {
  GameConverter,
  type DeferredMove,
  type SiteLogEntry,
  type SiteScoreEntry,
} from '../game-converter';
import { afterMoveSnellman, settleSnellman } from './snellman-converter-answers';
import { finishSnellman, playCommand, playSnellman } from './snellman-converter-play';
import { onSite, playerName, setupSnellman } from './snellman-converter-setup';
import {
  jsonInt,
  type Command,
  type JsonObject,
  type LogRow,
  type SnellmanGame,
} from './snellman-game';

// Commands that take a faction's turn, as opposed to conversions and answers.
export const MAIN_COMMAND_PATTERN =
  'action .*|build .*|upgrade .*|send .*|advance .*|transform .*|dig .*|pass.*|bridge .*';

// Shared host surface used by the setup, play, and answers modules of SnellmanConverter.
export interface SnellmanConverterHost {
  readonly game: SnellmanGame;
  readonly factions: Faction[];
  readonly hexes: Map<string, number>;
  readonly used: Set<Command>;
  readonly ahead: Map<Faction, number>;
  rowIndex: number;
  commandIndex: number;
  started: boolean;
  lastBuilt: number | null;
  connected: number | null;
  incomeRows: boolean;
  readonly state: GameState;
  readonly stopped: boolean;
  readonly inProgress: boolean;
  readonly current: SiteLogEntry | null;
  readonly deferred: readonly DeferredMove[];
  setHeader(value: string): void;
  doMove(move: Move, note: SiteLogEntry | null): boolean;
  free(faction: Faction, move: Move, note: SiteLogEntry): void;
  moveBeforeAction(faction: Faction, move: Move, note: SiteLogEntry): boolean;
  flushDeferred(): void;
  stop(note: SiteLogEntry | null, reason: string): void;
  problem(note: SiteLogEntry | null, text: string): void;
  nextPiece(faction: Faction, kind: PieceKind): Piece;
  nameOf(faction: Faction | null): string;
  aheadCommands(): Iterable<Command>;
  restOfRow(): Iterable<Command>;
  use(command: Command): void;
  takeFromRow(pattern: string): Command | null;
  hex(name: string): number;
  check(row: LogRow): void;
  onSite(faction: Faction): JsonObject | null;
  playerName(faction: Faction): string;
  settle(): void;
  playCommand(faction: Faction, command: Command, row: LogRow): void;
}

// Replays a game from terra.snellman.net, one row of its log at a time (GameConverter says what
// every site shares). A row is what one faction did in one go ("burn 2. action ACT5. build E4"),
// with its resources afterwards: after each row they are compared with Core's.
//
// Snellman logs the answers to an action (power taken or declined, the Cultists' step, the
// Shapeshifters' token, the Riverwalkers' unlocks) in later rows, often after other players'
// turns; Core asks for them at once. They are looked up ahead and marked used
// (snellman-converter-answers.ts).
export class SnellmanConverter extends GameConverter {
  private readonly game: SnellmanGame;
  private readonly factions: Faction[] = []; // in turn order
  private readonly hexes = new Map<string, number>(); // "e4", "r12" -> Core's hex
  private readonly used = new Set<Command>(); // commands already turned into moves (by identity)
  private readonly ahead = new Map<Faction, number>(); // last row of a faction's used before its turn came
  private rowIndex = 0; // the row being read (index in game.rows)
  private commandIndex = 0; // and its command
  private started = false; // the faction whose row this is has been given its turn
  private lastBuilt: number | null = null; // hex last built on or upgraded in this row
  private connected: number | null = null; // river hex of "connect r12": Mermaids' town across it
  private incomeRows = true; // before the round's first turn: the setup, the income rows
  private readonly host: SnellmanConverterHost;

  public constructor(game: SnellmanGame) {
    super();
    this.game = game;
    this.host = SnellmanConverter.createHost(this);
  }

  private static createHost(converter: SnellmanConverter): SnellmanConverterHost {
    return {
      get game(): SnellmanGame {
        return converter.game;
      },
      get factions(): Faction[] {
        return converter.factions;
      },
      get hexes(): Map<string, number> {
        return converter.hexes;
      },
      get used(): Set<Command> {
        return converter.used;
      },
      get ahead(): Map<Faction, number> {
        return converter.ahead;
      },
      get rowIndex(): number {
        return converter.rowIndex;
      },
      set rowIndex(value: number) {
        converter.rowIndex = value;
      },
      get commandIndex(): number {
        return converter.commandIndex;
      },
      set commandIndex(value: number) {
        converter.commandIndex = value;
      },
      get started(): boolean {
        return converter.started;
      },
      set started(value: boolean) {
        converter.started = value;
      },
      get lastBuilt(): number | null {
        return converter.lastBuilt;
      },
      set lastBuilt(value: number | null) {
        converter.lastBuilt = value;
      },
      get connected(): number | null {
        return converter.connected;
      },
      set connected(value: number | null) {
        converter.connected = value;
      },
      get incomeRows(): boolean {
        return converter.incomeRows;
      },
      set incomeRows(value: boolean) {
        converter.incomeRows = value;
      },
      get state(): GameState {
        return converter.state;
      },
      get stopped(): boolean {
        return converter.stopped;
      },
      get inProgress(): boolean {
        return converter.inProgress;
      },
      get current(): SiteLogEntry | null {
        return converter.current;
      },
      get deferred(): readonly DeferredMove[] {
        return converter.deferred;
      },
      setHeader(value: string): void {
        converter.header = value;
      },
      doMove(move: Move, note: SiteLogEntry | null): boolean {
        return converter.doMove(move, note);
      },
      free(faction: Faction, move: Move, note: SiteLogEntry): void {
        converter.free(faction, move, note);
      },
      moveBeforeAction(faction: Faction, move: Move, note: SiteLogEntry): boolean {
        return converter.moveBeforeAction(faction, move, note);
      },
      flushDeferred(): void {
        converter.flushDeferred();
      },
      stop(note: SiteLogEntry | null, reason: string): void {
        converter.stop(note, reason);
      },
      problem(note: SiteLogEntry | null, text: string): void {
        converter.problem(note, text);
      },
      nextPiece(faction: Faction, kind: PieceKind): Piece {
        return converter.nextPiece(faction, kind);
      },
      nameOf(faction: Faction | null): string {
        return GameConverter.nameOf(faction);
      },
      aheadCommands(): Iterable<Command> {
        return converter.aheadCommands();
      },
      restOfRow(): Iterable<Command> {
        return converter.restOfRow();
      },
      use(command: Command): void {
        converter.use(command);
      },
      takeFromRow(pattern: string): Command | null {
        return converter.takeFromRow(pattern);
      },
      hex(name: string): number {
        return converter.hex(name);
      },
      check(row: LogRow): void {
        converter.check(row);
      },
      onSite(faction: Faction): JsonObject | null {
        return onSite(converter.game, faction);
      },
      playerName(faction: Faction): string {
        return playerName(converter.game, faction);
      },
      settle(): void {
        settleSnellman(converter.host);
      },
      playCommand(faction: Faction, command: Command, row: LogRow): void {
        playCommand(converter.host, faction, command, row);
      },
    };
  }

  protected override get site(): string {
    return 'Snellman';
  }

  protected override get gameId(): string {
    return this.game.id;
  }

  protected override get gameName(): string {
    return `Snellman game ${this.game.id}`;
  }

  protected override get fileStem(): string {
    return `snellman-${this.game.id}`;
  }

  protected override get logSize(): string {
    return `${this.game.rows.length} log rows`;
  }

  protected override get checkedAgainst(): string {
    return 'log rows checked';
  }

  protected override get current(): SiteLogEntry | null {
    return this.rowIndex < this.game.rows.length ? (this.game.rows[this.rowIndex] ?? null) : null;
  }

  protected override get inProgress(): boolean {
    return !this.game.finished && !this.game.rows.some((row) => row.comment === 'Scoring network');
  }

  // ---------- What the log says further on ----------

  // The commands from the one being read on, in order. Not those used.
  private *aheadCommands(): Iterable<Command> {
    for (let r = this.rowIndex; r < this.game.rows.length; r++) {
      const row = this.game.rows[r]!;
      for (const command of row.commands) {
        if ((r > this.rowIndex || command.index >= this.commandIndex) && !this.used.has(command)) {
          yield command;
        }
      }
    }
  }

  // The rest of the row being read.
  private *restOfRow(): Iterable<Command> {
    for (const command of this.aheadCommands()) {
      if (command.row.number !== this.rowIndex + 1) break;
      yield command;
    }
  }

  private use(command: Command): void {
    this.used.add(command);
    if (command.row.number > this.rowIndex + 1 && command.row.faction !== null) {
      const faction = command.row.faction;
      const prev = this.ahead.get(faction) ?? 0;
      this.ahead.set(faction, Math.max(prev, command.row.number));
    }
  }

  // The next command of the row matching the pattern, marked used; null if there is none.
  private takeFromRow(pattern: string): Command | null {
    for (const command of this.restOfRow()) {
      if (command.is(pattern)) {
        this.use(command);
        return command;
      }
    }
    return null;
  }

  protected override buildOnClosedSpadedHexFollows(faction: Faction, _note: SiteLogEntry): boolean {
    if (this.closedSpaded.length === 0 || this.state.activePlayer !== faction) return false;
    for (const command of this.restOfRow()) {
      const build = command.as('build (\\w+)');
      if (build !== null && this.closedSpaded.includes(this.hex(build[1]!))) {
        return true;
      }
    }
    return false;
  }

  // ---------- Small helpers ----------

  private hex(name: string): number {
    const found = this.hexes.get(name);
    if (found === undefined) {
      throw new Error(`No hex "${name.toUpperCase()}" on this map.`);
    }
    return found;
  }

  // After a row: the faction's resources, power, VP and cult steps in Core and in the log.
  // Not while Core is ahead of the log for this faction (an answer of a later row already given).
  private check(row: LogRow): void {
    const faction = row.faction;
    if (
      faction === null ||
      !isInGame(this.state, faction) ||
      (this.ahead.get(faction) ?? 0) > row.number ||
      row.count('VP') === null
    ) {
      return;
    }
    this.checks++;
    const player = playerOf(this.state, faction);
    const compareCount = (what: string, key: string, core: number): void => {
      this.compare(row, faction, what, row.count(key), core);
    };
    compareCount('coins', 'C', player.coins);
    compareCount('workers', 'W', player.workers);
    compareCount('priests', 'P', player.priests.length);
    compareCount('power in bowl 1', 'P1', player.power.bowl1);
    compareCount('power in bowl 2', 'P2', player.power.bowl2);
    compareCount('power in bowl 3', 'P3', player.power.bowl3);
    compareCount('VP', 'VP', player.victoryPoints);
    for (const track of TRACKS) {
      compareCount(
        `steps on ${track}`,
        track.toUpperCase(),
        player.trackSteps[TRACK_INDEX[track]]!,
      );
    }
  }

  protected override *siteScores(): Iterable<SiteScoreEntry> {
    for (const faction of this.factions) {
      const lines: string[] = [];
      for (const row of this.game.rows) {
        if (row.faction !== faction) continue;
        for (const command of row.commands) {
          if (command.is('\\+\\d+vp for .*')) {
            lines.push(command.text.replaceAll('vp', ' VP'));
          }
        }
      }
      const siteFaction = onSite(this.game, faction);
      yield {
        faction,
        player: playerName(this.game, faction),
        total: jsonInt(siteFaction?.VP),
        lines: lines.length > 0 ? lines.join('; ') : null,
      };
    }
  }

  // ---------- Lifecycle hooks ----------

  protected override setup(): void {
    setupSnellman(this.host);
  }

  protected override play(): void {
    playSnellman(this.host);
  }

  protected override finish(): void {
    finishSnellman(this.host);
  }

  protected override afterMove(
    before: GameState,
    move: Move,
    result: MoveResult,
    note: SiteLogEntry | null,
  ): void {
    afterMoveSnellman(this.host, before, move, result, note);
  }
}
