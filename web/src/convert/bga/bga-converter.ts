import {
  layoutContains,
  layoutIndexOf,
  playerOf,
  Rules,
  type Faction,
  type GameState,
  type History,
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
import { bgaSiteScores } from './bga-converter-checks';
import { playBga, settleTreasury } from './bga-converter-play';
import { finishBga } from './bga-converter-rounds';
import { setupBga } from './bga-converter-setup';
import { BgaFormatError, BgaNote, type BgaGameData } from './bga-game';

// A conversion or burn BGA logs just before an action of the same player that can't be part of the
// action already taken (a priest sent, an upgrade, a power action): it belongs to the player's next
// turn (everyone else has passed), so the turn ends first, as for an action (the priest in a
// returning slot is back by then).
const NEW_ACTION_TYPES = new Set<string>([
  'orderAPriest',
  'structureUpgraded',
  'powerActionConvert',
  'powerActionBridge',
]);

// Internal interface shared by the BGA converter modules (setup, play, power-offers, rounds, checks).
export interface BgaConverterHost {
  readonly game: BgaGameData;
  readonly state: GameState;
  readonly history: History;
  readonly applied: Move[];
  actionStart: { readonly index: number; readonly before: GameState } | null;
  readonly deferred: DeferredMove[];
  closedSpaded: number[];
  convertingEarlier: boolean;
  stopped: boolean;
  checks: number;
  header: string;
  readonly versionDiffs: string[];
  readonly inProgress: boolean;

  readonly factionById: Map<string, Faction>; // BGA player id -> faction
  readonly idByName: Map<string, string>; // BGA player name -> id
  readonly nameById: Map<string, string>;
  readonly bridgeSpots: Map<number, { readonly up: string; readonly down: string }>; // bbs_id -> the two hexes (BGA ids)
  readonly passTiles: Map<number, number>; // bonus_id -> Core pass tile
  readonly keyTiles: Map<number, number>; // town_id -> Core key tile
  readonly consumed: Set<number>; // notes already turned into moves
  readonly usedNotes: Set<number>; // notes consumed with another note
  readonly unknownTypes: Set<string>;
  readonly bgaScore: Map<string, number>; // BGA's VP total so far, by player id
  readonly bridgeById: Map<string, { readonly a: number; readonly b: number }>; // BGA bridge_id -> where it stands
  readonly cultStepsTaken: Map<number, number>; // advanceCultTrack note -> steps taken from it so far
  readonly preConverted: Map<number, number>; // conversionsApplied note -> power-to-coin already converted before pyro
  pos: number;
  treasuryOfferPacket: number | null;
  atlanteansTown: BgaNote | null;
  pyroLater: { readonly faction: Faction; readonly steps: number; readonly note: BgaNote } | null;
  shownHexes: Map<string, number> | null;

  doMove(move: Move, note: SiteLogEntry | null): boolean;
  free(faction: Faction, move: Move, note: SiteLogEntry): void;
  flushDeferred(): void;
  stop(note: SiteLogEntry | null, reason: string): void;
  problem(note: SiteLogEntry | null, text: string): void;
  compare(
    at: SiteLogEntry,
    faction: Faction,
    what: string,
    siteValue: number | null,
    coreValue: number,
  ): void;
  appendTrace(line: string): void;
  nextPiece(faction: Faction, kind: PieceKind): Piece;

  withPlayer(note: BgaNote, act: (faction: Faction) => void): void;
  playerOf(note: BgaNote): Faction | null;
  idOfFaction(faction: Faction): string | undefined;
  changelingDwelling(note: BgaNote, hex: number, spaded?: boolean): Piece;
  passTileOf(note: BgaNote): number;
  hex(bts: string | null): number;
  keyHex(faction: Faction, hex: number): number;
  startsNextTurn(faction: Faction, note: BgaNote): boolean;
}

// Replays a BGA game, one BGA notification at a time (GameConverter says what every site shares).
// After every BGA packet, each player's coins, power, spades, workers, priests, VP and cult steps
// are compared with BGA's counts.
export class BgaConverter extends GameConverter {
  private readonly g: BgaGameData;
  private readonly factionById = new Map<string, Faction>();
  private readonly idByName = new Map<string, string>();
  private readonly nameById = new Map<string, string>();
  private readonly bridgeSpots = new Map<number, { readonly up: string; readonly down: string }>();
  private readonly passTiles = new Map<number, number>();
  private readonly keyTiles = new Map<number, number>();
  private readonly consumed = new Set<number>();
  private readonly usedNotes = new Set<number>();
  private readonly unknownTypes = new Set<string>();
  private readonly bgaScore = new Map<string, number>();
  private readonly bridgeById = new Map<string, { readonly a: number; readonly b: number }>();
  private readonly cultStepsTaken = new Map<number, number>();
  private readonly preConverted = new Map<number, number>();
  private pos = 0;
  private treasuryOfferPacket: number | null = null;
  private atlanteansTown: BgaNote | null = null;
  private pyroLater: {
    readonly faction: Faction;
    readonly steps: number;
    readonly note: BgaNote;
  } | null = null;
  private shownHexes: Map<string, number> | null = null;

  constructor(game: BgaGameData) {
    super();
    this.g = game;
  }

  protected override get site(): string {
    return 'BGA';
  }

  protected override get gameId(): string {
    return this.g.tableId;
  }

  protected override get gameName(): string {
    return `BGA table ${this.g.tableId}`;
  }

  protected override get fileStem(): string {
    return `bga-${this.g.tableId}`;
  }

  protected override get logSize(): string {
    return `${this.g.notes.length} notifications`;
  }

  protected override get checkedAgainst(): string {
    return 'packets checked';
  }

  protected override get current(): SiteLogEntry | null {
    return this.pos < this.g.notes.length ? this.g.notes[this.pos]! : null;
  }

  // A game still being played on BGA: no final scoring in its log.
  protected override get inProgress(): boolean {
    return !this.g.notes.some((m) => m.type === 'finalScoring');
  }

  // The packet whose move made the Treasurers' Safe offer.
  protected override afterMove(
    before: GameState,
    _move: Move,
    result: MoveResult,
    note: SiteLogEntry | null,
  ): void {
    if (before.treasuryOffer === null && result.state.treasuryOffer !== null) {
      this.treasuryOfferPacket = note instanceof BgaNote ? note.packet : null;
    }
  }

  protected override setup(): void {
    setupBga(this.host);
  }

  protected override play(): void {
    playBga(this.host);
  }

  protected override finish(): void {
    finishBga(this.host, settleTreasury);
  }

  protected override siteScores(): Iterable<SiteScoreEntry> {
    return bgaSiteScores(this.host);
  }

  protected override buildOnClosedSpadedHexFollows(faction: Faction, entry: SiteLogEntry): boolean {
    const n = entry as BgaNote;
    if (this.closedSpaded.length === 0 || this.state.activePlayer !== faction) return false;
    const notes = this.g.notes;
    for (let i = n.index + 1; i < notes.length; i++) {
      const m = notes[i]!;
      if (m.packet > n.packet + 1) break;
      if (m.type === 'dwellingPlaced' && m.str('player_id') === n.str('player_id')) {
        const bts = m.str('bts_id');
        return bts !== null && this.closedSpaded.includes(this.hex(bts));
      }
    }
    return false;
  }

  // ---------- Small helpers ----------

  private startsNextTurn(faction: Faction, note: BgaNote): boolean {
    if (
      this.state.activePlayer !== faction ||
      !this.state.actionTaken ||
      Rules.isMidAction(this.state, faction) ||
      this.closedSpaded.length !== 0
    ) {
      return false;
    }
    const notes = this.g.notes;
    for (let i = note.index + 1; i < notes.length; i++) {
      const m = notes[i]!;
      if (m.packet !== note.packet) break;
      if (NEW_ACTION_TYPES.has(m.type) && m.str('player_id') === note.str('player_id')) {
        return true;
      }
    }
    return false;
  }

  // BGA lets a town's key lie on its own piece on a river (Riverwalkers, Selkies); Core doesn't.
  // The key's hex matters to no score, so it goes on a land hex of the same town instead.
  private keyHex(faction: Faction, hex: number): number {
    if (
      faction === 'Mermaids' ||
      !layoutContains(this.state.layout, hex) ||
      this.state.hexTerrain[hex] !== 'River'
    ) {
      return hex;
    }
    for (const town of Rules.formableTowns(this.state, faction)) {
      if (town.includes(hex)) {
        const land = town.find(
          (h) =>
            this.state.hexTerrain[h] !== 'River' && !this.state.placedKeys.some((k) => k.hex === h),
        );
        return land ?? hex;
      }
    }
    return hex;
  }

  private withPlayer(note: BgaNote, act: (faction: Faction) => void): void {
    const f = this.playerOf(note);
    if (f !== null) {
      act(f);
    } else {
      this.problem(note, `unknown player in ${String(note)}`);
    }
  }

  private playerOf(note: BgaNote): Faction | null {
    let id = note.str('player_id');
    if (id === null || id === 'null') {
      const name = note.str('player_name');
      id = name !== null ? (this.idByName.get(name) ?? null) : null;
    }
    return id !== null ? (this.factionById.get(id) ?? null) : null;
  }

  private idOfFaction(faction: Faction): string | undefined {
    for (const [id, f] of this.factionById) {
      if (f === faction) return id;
    }
    return undefined;
  }

  // The Changelings' dwelling BGA built: the one beside the stronghold (struct_order 9), else one
  // Core accepts on that hex, of its terrain if any (each dwelling has its own terrain: A, B or C);
  // the leftmost if none.
  private changelingDwelling(note: BgaNote, hex: number, spaded = false): Piece {
    const player = playerOf(this.state, 'Changelings');
    if (note.int('struct_order') === 9 && player.extraDwelling !== null) {
      return player.extraDwelling;
    }
    // One of the hex's own terrain first (BGA logs any transform before it), so Core doesn't transform again.
    const hexTerrain = this.state.hexTerrain[hex];
    const candidates = player.dwellingBank
      .filter((p): p is Piece => p !== null)
      .sort((a, b) => {
        const ka = Rules.changelingTerrain(player, a) === hexTerrain ? 0 : 1;
        const kb = Rules.changelingTerrain(player, b) === hexTerrain ? 0 : 1;
        return ka - kb;
      });
    for (const piece of candidates) {
      const move: Move = spaded
        ? { $type: 'BuildOnSpadedHex', dwelling: piece, hex }
        : { $type: 'BuildDwelling', dwelling: piece, hex };
      if (Rules.apply(this.state, move).accepted) {
        return piece;
      }
    }
    return this.nextPiece('Changelings', 'Dwelling');
  }

  private passTileOf(note: BgaNote): number {
    const id = note.int('bonus_id') ?? -1;
    const tile = this.passTiles.get(id);
    if (tile === undefined) {
      throw new BgaFormatError(`Bonus card ${id} is not in the game data.`);
    }
    return tile;
  }

  // A BGA hex id ("H6": row H, 6th space counting rivers) -> Core's hex number on the map being played.
  private hex(bts: string | null): number {
    if (bts === null || bts.length < 2 || !/^\d+$/.test(bts.slice(1))) {
      throw new BgaFormatError(`Not a BGA hex id: "${bts ?? ''}".`);
    }
    const column = Number.parseInt(bts.slice(1), 10);
    const row = bts[0]!.toUpperCase().charCodeAt(0) - 65; // 'A'
    const hex = layoutIndexOf(this.state.layout, row, column - 1);
    if (hex < 0) {
      throw new BgaFormatError(`BGA hex ${bts} is off Core's map.`);
    }
    return hex;
  }

  private readonly host: BgaConverterHost = this.createHost();

  private createHost(): BgaConverterHost {
    const adapter: Partial<BgaConverterHost> = {
      doMove: (move, note) => this.doMove(move, note),
      free: (faction, move, note) => this.free(faction, move, note),
      flushDeferred: () => this.flushDeferred(),
      stop: (note, reason) => this.stop(note, reason),
      problem: (note, text) => this.problem(note, text),
      compare: (at, faction, what, siteValue, coreValue) =>
        this.compare(at, faction, what, siteValue, coreValue),
      appendTrace: (line) => this.appendTrace(line),
      nextPiece: (faction, kind) => this.nextPiece(faction, kind),
      withPlayer: (note, act) => this.withPlayer(note, act),
      playerOf: (note) => this.playerOf(note),
      idOfFaction: (faction) => this.idOfFaction(faction),
      changelingDwelling: (note, hex, spaded) => this.changelingDwelling(note, hex, spaded),
      passTileOf: (note) => this.passTileOf(note),
      hex: (bts) => this.hex(bts),
      keyHex: (faction, hex) => this.keyHex(faction, hex),
      startsNextTurn: (faction, note) => this.startsNextTurn(faction, note),
    };
    Object.defineProperties(adapter, {
      game: { get: () => this.g },
      state: { get: () => this.state },
      history: { get: () => this.history },
      applied: { get: () => this.applied },
      actionStart: {
        get: () => this.actionStart,
        set: (v: { readonly index: number; readonly before: GameState } | null) => {
          this.actionStart = v;
        },
      },
      deferred: { get: () => this.deferred },
      closedSpaded: {
        get: () => this.closedSpaded,
        set: (v: number[]) => {
          this.closedSpaded = v;
        },
      },
      convertingEarlier: {
        get: () => this.convertingEarlier,
        set: (v: boolean) => {
          this.convertingEarlier = v;
        },
      },
      stopped: {
        get: () => this.stopped,
        set: (v: boolean) => {
          this.stopped = v;
        },
      },
      checks: {
        get: () => this.checks,
        set: (v: number) => {
          this.checks = v;
        },
      },
      header: {
        get: () => this.header,
        set: (v: string) => {
          this.header = v;
        },
      },
      versionDiffs: { get: () => this.versionDiffs },
      inProgress: { get: () => this.inProgress },
      factionById: { get: () => this.factionById },
      idByName: { get: () => this.idByName },
      nameById: { get: () => this.nameById },
      bridgeSpots: { get: () => this.bridgeSpots },
      passTiles: { get: () => this.passTiles },
      keyTiles: { get: () => this.keyTiles },
      consumed: { get: () => this.consumed },
      usedNotes: { get: () => this.usedNotes },
      unknownTypes: { get: () => this.unknownTypes },
      bgaScore: { get: () => this.bgaScore },
      bridgeById: { get: () => this.bridgeById },
      cultStepsTaken: { get: () => this.cultStepsTaken },
      preConverted: { get: () => this.preConverted },
      pos: {
        get: () => this.pos,
        set: (v: number) => {
          this.pos = v;
        },
      },
      treasuryOfferPacket: {
        get: () => this.treasuryOfferPacket,
        set: (v: number | null) => {
          this.treasuryOfferPacket = v;
        },
      },
      atlanteansTown: {
        get: () => this.atlanteansTown,
        set: (v: BgaNote | null) => {
          this.atlanteansTown = v;
        },
      },
      pyroLater: {
        get: () => this.pyroLater,
        set: (
          v: { readonly faction: Faction; readonly steps: number; readonly note: BgaNote } | null,
        ) => {
          this.pyroLater = v;
        },
      },
      shownHexes: {
        get: () => this.shownHexes,
        set: (v: Map<string, number> | null) => {
          this.shownHexes = v;
        },
      },
    });
    return adapter as BgaConverterHost;
  }
}
