import {
  describeMove,
  factionName,
  History,
  INITIAL_GAME_STATE,
  playerNextBuilding,
  playerOf,
  Rules,
  type Faction,
  type GameState,
  type Move,
  type MoveResult,
  type Piece,
  type PieceKind,
} from '@core/index';
import type { ConversionResult, ConversionStop, ScoreDifference } from './conversion-result';

// One entry of a site's log, as the report cites it: a BGA notification, a row of Snellman's log.
export interface SiteLogEntry {
  readonly place: string; // "#152" (BGA's move number), "row 152"
  readonly moveId: string | null; // the same for the app's message: "152"
  readonly line: string | null; // the log line in plain words; null if it has none
  toString(): string;
}

export interface SiteScoreEntry {
  readonly faction: Faction;
  readonly player: string;
  readonly total: number | null;
  readonly lines: string | null;
}

export interface DeferredMove {
  readonly player: Faction;
  readonly move: Move;
  readonly note: SiteLogEntry;
}

function padRight(value: string, width: number): string {
  return value.length >= width ? value : value.padEnd(width, ' ');
}

function formatMove(move: Move): string {
  const entries = Object.entries(move as unknown as Record<string, unknown>).filter(
    ([key, value]) => key !== '$type' && value !== undefined,
  );
  if (entries.length === 0) return `${move.$type} { }`;
  const parts = entries.map(([key, value]) => `${key} = ${JSON.stringify(value)}`);
  return `${move.$type} { ${parts.join(', ')} }`;
}

// Replays a game from a site's log through Core's rules, one log entry at a time, turning each
// into the Core moves that do the same thing. Moves Core does on its own (income, cult rewards,
// town bonuses, VP) are not sent; they are checked instead, against the site's own counts.
// A move Core refuses stops the conversion; everything up to it is kept.
//
// This is what every site shares: making the moves, moving a conversion before an action, the
// report and the trace. BgaConverter (bga/) and SnellmanConverter (snellman/) read their site's log.
export abstract class GameConverter {
  protected history = new History(INITIAL_GAME_STATE);
  protected readonly applied: Move[] = []; // every move accepted, in order: the save is rebuilt from these
  // Where the active player's current action began: the index in `applied` of its first move and the state before it.
  protected actionStart: { readonly index: number; readonly before: GameState } | null = null;
  protected readonly traceLines: string[] = [];
  private readonly problemLines: string[] = [];
  private readonly lastDiff = new Map<string, number>(); // last reported difference, Core - site
  protected moves = 0;
  protected checks = 0;
  private problemCount = 0;
  private mismatchCount = 0;
  protected stopped = false;
  private stopReason: string | null = null;
  private stopInfo: ConversionStop | null = null;
  private refused: string | null = null; // the Core move just refused, in the log's words (for stopInfo)
  protected readonly versionDiffs: string[] = [];
  protected header = '';

  // Conversions and burns the site logs in the middle of an action (free spades still to spend,
  // a favor or town to take, offers still being answered, ...): Core takes free actions only
  // between actions, so they wait and are made as soon as the action is complete, at the latest
  // before the turn ends.
  protected readonly deferred: DeferredMove[] = [];

  // Spaded hexes a move just closed (spades all spent, no dwelling affordable there in Strict):
  // a conversion the site logs next, before a dwelling on one of them, paid for that dwelling,
  // so it goes before the action too.
  protected closedSpaded: number[] = [];

  // Conversions being made at an earlier point of the game than their place in the log.
  protected convertingEarlier = false;

  protected get state(): GameState {
    return this.history.current;
  }

  // ---------- What each site says ----------

  protected abstract get site(): string; // "BGA": whose log and counts these are
  protected abstract get gameId(): string; // the site's name for the game
  protected abstract get gameName(): string; // "BGA table 333098289"
  protected abstract get fileStem(): string; // "bga-333098289": the files made from it
  protected abstract get logSize(): string; // "2207 notifications"
  protected abstract get checkedAgainst(): string; // "packets checked": what `checks` counts
  protected abstract get current(): SiteLogEntry | null; // the entry being read (for an error's place)
  protected abstract get inProgress(): boolean; // the log has no end of the game yet
  protected abstract setup(): void;
  protected abstract play(): void;
  protected abstract finish(): void;
  // Each faction's player and final score on the site (null: not known), and the site's own final scoring lines.
  protected abstract siteScores(): Iterable<SiteScoreEntry>;
  // A dwelling on one of `closedSpaded` hexes follows in the log, in the same go.
  protected abstract buildOnClosedSpadedHexFollows(faction: Faction, note: SiteLogEntry): boolean;
  // After each move accepted (what a site's log needs to remember about it).
  protected afterMove(
    _before: GameState,
    _move: Move,
    _result: MoveResult,
    _note: SiteLogEntry | null,
  ): void {}

  // ---------- The conversion ----------

  public run(): ConversionResult {
    try {
      this.setup();
      if (!this.stopped) this.play();
      if (!this.stopped) this.finish();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const detail = error instanceof Error && error.stack ? error.stack : String(error);
      this.stopped = true;
      this.stopReason ??= `converter error at ${this.current?.place ?? 'the end'}: ${message}`;
      this.stopInfo ??= {
        logMove: this.current?.moveId ?? null,
        logLine: this.current?.line ?? null,
        refusedMove: null,
        reason: `The converter failed here (${message}).`,
      };
      this.problem(this.current, `CONVERTER ERROR: ${detail}`);
    }

    // Moves put back before an action (moveBeforeAction) left side lines in `history`:
    // the save is the moves as finally made.
    const clean = new History(INITIAL_GAME_STATE);
    for (const move of this.applied) {
      if (!clean.apply(move).accepted) {
        this.problem(null, `CONVERTER ERROR: rebuilding the save, ${formatMove(move)} was refused`);
        break;
      }
    }
    this.history = clean;
    this.history.markGameLine();

    // A game in progress (its log has no final scoring yet): converted when every entry was read.
    const caughtUp = !this.stopped && this.state.phase !== 'Finished' && this.inProgress;
    const completed = !this.stopped && (this.state.phase === 'Finished' || caughtUp);

    const summaryLines = [
      `${this.gameName}: ${this.logSize}, ${this.moves} Core moves.`,
      caughtUp
        ? `Game in progress: converted to its latest move (${GameConverter.nameOf(this.state.activePlayer)} to act).`
        : completed
          ? 'Converted to the end of the game.'
          : `Stopped: ${this.stopReason ?? `Core is in ${this.state.phase}, not at the end of the game.`}`,
      `${this.checks} ${this.checkedAgainst} against ${this.site}'s counts: ${this.mismatchCount} differences, ${this.problemCount} other problems.`,
    ];
    const summary = `${summaryLines.join('\n')}\n`;

    const reportParts: string[] = [
      `Conversion report — ${this.gameName}\n\n`,
      this.header,
      '\n== Summary\n',
      summary,
      '\n== Problems and differences, in game order\n',
      `(Differences: "Core x, ${this.site} y" after that part of the log. A difference is reported again only when it changes.)\n`,
      this.problemLines.length === 0 ? 'None.\n' : `${this.problemLines.join('\n')}\n`,
      '\n',
      this.finalScoresReport(),
    ];

    const stop: ConversionStop | null = completed
      ? null
      : (this.stopInfo ?? {
          logMove: null,
          logLine: null,
          refusedMove: null,
          reason: `${this.site}'s log ended before the game did here (${this.state.phase}).`,
        });

    const trace = this.traceLines.length === 0 ? '' : `${this.traceLines.join('\n')}\n`;

    return {
      history: this.history,
      report: reportParts.join(''),
      trace,
      summary,
      completed,
      site: this.site,
      gameId: this.gameId,
      gameName: this.gameName,
      fileStem: this.fileStem,
      inProgress: this.inProgress,
      stop,
      scoreDifferences: this.scoreDifferences(),
      versionDifferences: [...this.versionDiffs],
    };
  }

  // ---------- Final scores ----------

  // The final scores here that differ from the site's (none unless the game reached its end).
  private scoreDifferences(): ScoreDifference[] {
    if (this.state.phase !== 'Finished') return [];
    const diffs: ScoreDifference[] = [];
    for (const s of this.siteScores()) {
      if (s.total === null) continue;
      const core = this.state.finalScores.find((score) => score.faction === s.faction);
      if (core !== undefined && core.total !== s.total) {
        diffs.push({
          faction: s.faction,
          player: s.player,
          core: core.total,
          site: s.total,
        });
      }
    }
    return diffs;
  }

  // Core's final scoring beside the site's.
  private finalScoresReport(): string {
    const lines: string[] = ['== Final scoring'];
    if (this.state.phase !== 'Finished') {
      lines.push("Core's game did not reach the end.");
      return `${lines.join('\n')}\n`;
    }
    for (const { faction, player, total, lines: siteLines } of this.siteScores()) {
      const core = this.state.finalScores.find((s) => s.faction === faction);
      lines.push(
        `${factionName(faction)} (${player}): Core ${core?.total ?? '?'}, ${this.site} ${total ?? '?'}`,
      );
      if (core !== undefined) {
        lines.push(
          `  Core: ${core.victoryPointsBefore} before final scoring; cults ${core.trackPoints.join('/')} (steps ${core.trackSteps.join('/')}); ` +
            `network ${core.network} → ${core.networkPoints}; tile ${core.tile ?? 'none'} ${core.tileValue} → ${core.tilePoints}; coins ${core.coins} → ${core.coinPoints}`,
        );
      }
      if (siteLines !== null) {
        lines.push(`  ${this.site}: ${siteLines}`);
      }
    }
    return `${lines.join('\n')}\n`;
  }

  // One of a faction's counts after this entry, Core's beside the site's (null: the site doesn't say).
  // Reported when the difference changes.
  protected compare(
    at: SiteLogEntry,
    faction: Faction,
    what: string,
    siteValue: number | null,
    coreValue: number,
  ): void {
    if (siteValue === null) return;
    const diff = coreValue - siteValue;
    const key = `${faction}:${what}`;
    const before = this.lastDiff.get(key) ?? 0;
    this.lastDiff.set(key, diff);
    if (diff === before) return;
    if (diff !== 0) this.mismatchCount++;
    this.appendProblemLine(
      at,
      diff === 0
        ? `  ok again: ${factionName(faction)} ${what} (Core ${coreValue}, ${this.site} ${siteValue})`
        : `DIFFERENCE ${factionName(faction)} ${what}: Core ${coreValue}, ${this.site} ${siteValue}`,
    );
  }

  // ---------- Making moves ----------

  protected appendTrace(line: string): void {
    this.traceLines.push(line);
  }

  protected doMove(move: Move, note: SiteLogEntry | null): boolean {
    if (this.stopped) return false;
    const before = this.state;
    const result = this.history.apply(move);
    const at = note === null ? 'setup' : note.place;
    if (!result.accepted) {
      const reason = result.issues
        .filter((i) => i.severity === 'Error')
        .map((i) => i.message)
        .join(' ');
      const moveText = formatMove(move);
      this.traceLines.push(`${padRight(at, 7)} REFUSED ${moveText} — ${reason}`);
      try {
        this.refused = describeMove(before, move, [], before);
      } catch {
        this.refused = moveText;
      }
      this.stop(note, `Core REFUSED ${moveText}: ${reason}`);
      return false;
    }
    this.moves++;
    this.applied.push(move);
    this.afterMove(before, move, result, note);
    this.noteActionStart(before, result.state, move);
    let described: string;
    try {
      described = describeMove(before, move, result.events, result.state);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      described = `(no log line: ${message})`;
    }
    this.traceLines.push(`${padRight(at, 7)} ${described}`);
    for (const issue of result.issues) {
      if (issue.severity === 'Error') continue;
      this.traceLines.push(`        ${issue.severity}: ${issue.message}`);
      if (issue.severity === 'Warning') {
        this.problem(note, `warning: ${issue.message}`);
      }
    }
    return true;
  }

  // A conversion or burn: made now, before the action, or held until the action is complete.
  protected free(faction: Faction, move: Move, note: SiteLogEntry): void {
    // Converting earlier (convertBeforeLastEndTurn); or mid-action where Core allows it
    // (a town still to be formed: 931629591 #359), unless a dwelling on a hex the action left
    // closed follows (that conversion paid for it: made before the action, below).
    if (
      this.convertingEarlier ||
      (this.deferred.length === 0 &&
        Rules.isMidAction(this.state, faction) &&
        !this.buildOnClosedSpadedHexFollows(faction, note) &&
        Rules.apply(this.state, move).accepted)
    ) {
      this.doMove(move, note);
      return;
    }
    if (
      this.deferred.length === 0 &&
      (Rules.isMidAction(this.state, faction) ||
        this.buildOnClosedSpadedHexFollows(faction, note)) &&
      this.moveBeforeAction(faction, move, note)
    ) {
      return;
    }
    if (this.deferred.length > 0 || Rules.isMidAction(this.state, faction)) {
      if (this.deferred.length === 0) {
        this.traceLines.push(
          `${padRight(note.place, 7)} (conversion can't go before the action either: held until the ${GameConverter.nameOf(faction)}' action is complete)`,
        );
      }
      this.deferred.push({ player: faction, move, note });
      return;
    }
    this.doMove(move, note);
  }

  private noteActionStart(before: GameState, after: GameState, move: Move): void {
    if (
      before.spadedHexes.length > 0 &&
      after.spadedHexes.length === 0 &&
      after.activePlayer === before.activePlayer
    ) {
      for (const hex of before.spadedHexes) {
        if (!this.closedSpaded.includes(hex)) {
          this.closedSpaded.push(hex);
        }
      }
    }
    // A transform whose hex is not open for a dwelling afterwards (not affordable yet in Strict).
    const transformed =
      move.$type === 'TransformTerrain' || move.$type === 'SpendSpades' ? move.hex : null;
    if (
      transformed !== null &&
      !after.spadedHexes.includes(transformed) &&
      after.activePlayer === before.activePlayer
    ) {
      if (!this.closedSpaded.includes(transformed)) {
        this.closedSpaded.push(transformed); // all the action's closed hexes
      }
    }
    if (after.activePlayer !== before.activePlayer || after.phase !== 'Playing') {
      this.actionStart = null;
      this.closedSpaded = [];
    } else if (!before.actionTaken && after.actionTaken) {
      this.actionStart = { index: this.applied.length - 1, before };
    }
  }

  // A conversion the site logs in the middle of an action: made just before the action instead,
  // the action's moves then made again after it. False (and nothing changed) if that doesn't work.
  protected moveBeforeAction(faction: Faction, move: Move, note: SiteLogEntry): boolean {
    if (this.actionStart === null || this.state.activePlayer !== faction) return false;
    const { index, before: start } = this.actionStart;
    const tail = this.applied.slice(index);
    const restore = (): void => {
      while (this.history.current !== start && this.history.undo()) {
        // step back to action start
      }
      for (const t of tail) {
        this.history.apply(t); // the old positions are still there: the same states again
      }
    };
    for (let guard = 0; guard <= tail.length + 1 && this.history.current !== start; guard++) {
      this.history.undo();
    }
    if (this.history.current !== start) {
      restore();
      return false;
    }
    const converted = this.history.apply(move);
    if (!converted.accepted) {
      restore();
      return false;
    }
    const afterConversion = this.history.current;
    for (const t of tail) {
      if (!this.history.apply(t).accepted) {
        // the action no longer works with the conversion first: back as it was
        while (this.history.current !== start && this.history.undo()) {
          // rewind
        }
        for (const u of tail) {
          this.history.apply(u);
        }
        return false;
      }
    }
    this.applied.splice(index, tail.length, move, ...tail);
    this.actionStart = { index: index + 1, before: afterConversion };
    this.moves++;
    let described: string;
    try {
      described = describeMove(start, move, converted.events, converted.state);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      described = `(no log line: ${message})`;
    }
    this.traceLines.push(
      `${padRight(note.place, 7)} ${described} (logged mid-action by ${this.site}: made before the action)`,
    );
    return true;
  }

  protected flushDeferred(): void {
    while (this.deferred.length > 0 && !this.stopped) {
      const first = this.deferred[0]!;
      if (this.state.activePlayer !== first.player || Rules.isMidAction(this.state, first.player)) {
        return;
      }
      this.deferred.shift();
      this.doMove(first.move, first.note);
    }
  }

  // ---------- Stopping, problems ----------

  protected stop(note: SiteLogEntry | null, reason: string): void {
    this.stopped = true;
    this.stopReason ??= `${note === null ? 'setup' : note.place}: ${reason}`;
    if (this.stopInfo === null) {
      // A refusal: doMove's reason is "Core REFUSED <move>: <Core's words>"; the user gets Core's words.
      const refused = this.refused !== null && reason.startsWith('Core REFUSED ');
      const at = refused ? reason.indexOf('}: ') : -1;
      const colon = refused ? reason.indexOf(': ') : -1;
      const words =
        refused && at >= 0
          ? reason.slice(at + 3)
          : refused && colon >= 0
            ? reason.slice(colon + 2)
            : reason;
      this.stopInfo = {
        logMove: note?.moveId ?? null,
        logLine: note?.line ?? null,
        refusedMove: refused ? this.refused : null,
        reason: words,
      };
    }
    this.problem(note, reason);
    if (note !== null) {
      this.appendProblemLine(note, `  ${this.site}: ${String(note)}`);
    }
  }

  protected problem(note: SiteLogEntry | null, text: string): void {
    this.problemCount++;
    this.appendProblemLine(note, text);
  }

  private appendProblemLine(note: SiteLogEntry | null, text: string): void {
    this.problemLines.push(`${padRight(note === null ? 'setup' : note.place, 7)} ${text}`);
  }

  // ---------- Small helpers ----------

  protected static nameOf(faction: Faction | null): string {
    return faction !== null ? factionName(faction) : 'nobody';
  }

  protected nextPiece(faction: Faction, kind: PieceKind): Piece {
    const piece = playerNextBuilding(playerOf(this.state, faction), kind);
    if (piece === null) {
      throw new Error(`The ${factionName(faction)} have no ${kind} left in Core.`);
    }
    return piece;
  }
}
