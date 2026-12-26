import { FACTION_LIST, type Faction, type FactionKind } from '../data/enums';
import { factionKind } from '../data/factions';
import { STARTING_VICTORY_POINTS } from './history';

type JsonObject = Record<string, unknown>;

const KNOWN_FACTIONS = new Set<string>(FACTION_LIST);

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asJsonObject(value: unknown, label: string): JsonObject {
  if (!isJsonObject(value)) {
    throw new Error(`Expected JSON object for ${label}.`);
  }
  return value;
}

function asJsonObjectArray(value: unknown, label: string): JsonObject[] {
  if (!Array.isArray(value)) {
    throw new Error(`Expected JSON array for ${label}.`);
  }
  return value.map((item, i) => asJsonObject(item, `${label}[${i}]`));
}

function asNumber(value: unknown, label: string): number {
  if (typeof value !== 'number') {
    throw new Error(`Expected number for ${label}.`);
  }
  return value;
}

function asNullableNumber(value: unknown, label: string): number | null {
  if (value === null || value === undefined) return null;
  return asNumber(value, label);
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function typeOf(move: JsonObject): string {
  return typeof move.$type === 'string' ? move.$type : '';
}

function newMove(type: string, field?: string, value?: unknown): JsonObject {
  const move: JsonObject = { $type: type };
  if (field !== undefined) {
    move[field] = value;
  }
  return move;
}

// A position of the migrated save: its moves, its bookmark, where redo goes; `oldId`: the old
// position it stands for (after Start), null for a rebuilt setup position.
class Rebuilt {
  readonly parent: Rebuilt | null;
  readonly moves: JsonObject[];
  bookmark: string | null;
  readonly children: Rebuilt[] = [];
  next: Rebuilt | null = null;
  readonly oldId: number | null;
  id = 0;

  constructor(
    parent: Rebuilt | null,
    moves: JsonObject[],
    bookmark: string | null,
    oldId: number | null = null,
  ) {
    this.parent = parent;
    this.moves = moves;
    this.bookmark = bookmark;
    this.oldId = oldId;
  }
}

interface Step {
  readonly moves: JsonObject[];
  readonly startingVictoryPoints: boolean;
}

function collectAll(from: Rebuilt, out: Rebuilt[] = []): Rebuilt[] {
  out.push(from);
  for (const child of from.children) {
    collectAll(child, out);
  }
  return out;
}

function kindOfFaction(faction: string): FactionKind | null {
  return KNOWN_FACTIONS.has(faction) ? factionKind(faction as Faction) : null;
}

// What a line's old setup moves had chosen, as far as they went.
class OldSetup {
  private game: JsonObject | null = null;
  private map: JsonObject | null = null;
  private readonly modes: JsonObject[] = [];
  private readonly adjustments: JsonObject[] = [];
  private readonly others: JsonObject[] = [];
  private readonly players: string[] = [];
  private readonly turnOrder: string[] = [];
  private readonly terrains = new Map<string, JsonObject>();
  private readonly favors = new Map<string, JsonObject>();
  private readonly changelings = new Map<string, JsonObject>();
  private readonly roundTiles: number[] = [];
  private readonly passTiles: number[] = [];
  private roundTilesConfirmed = false;
  private started = false;

  static from(moves: Iterable<JsonObject>): OldSetup {
    const setup = new OldSetup();
    for (const move of moves) {
      setup.read(move);
    }
    return setup;
  }

  private read(move: JsonObject): void {
    const text = (field: string): string => (typeof move[field] === 'string' ? move[field] : '');
    const number = (field: string): number => (typeof move[field] === 'number' ? move[field] : -1);

    switch (typeOf(move)) {
      case 'ChooseGame':
        this.game = move;
        break;
      case 'SetMode':
        this.modes.push(move);
        break;
      case 'AddPlayer':
        this.players.push(text('Faction'));
        break;
      case 'RemovePlayer': {
        const faction = text('Faction');
        const idx = this.players.indexOf(faction);
        if (idx >= 0) this.players.splice(idx, 1);
        this.terrains.delete(faction);
        this.favors.delete(faction);
        break;
      }
      case 'ChooseStartingTerrain':
        this.terrains.set(text('Player'), move);
        break;
      case 'TakeFavour':
        this.favors.set(text('Player'), move);
        break;
      case 'ChooseChangelingTerrains':
        this.changelings.set(text('Player'), move);
        break;
      case 'ConfirmFactions':
      case 'ConfirmTurnOrder':
        break;
      case 'ChooseTurnOrder': {
        this.turnOrder.push(text('Faction'));
        if (this.players.length - this.turnOrder.length === 1) {
          // the last place filled at once
          const remaining = this.players.find((player) => !this.turnOrder.includes(player));
          if (remaining !== undefined) {
            this.turnOrder.push(remaining);
          }
        }
        break;
      }
      case 'UnchooseTurnOrder': {
        const place = this.turnOrder.indexOf(text('Faction'));
        if (place >= 0) {
          this.turnOrder.splice(place);
        }
        break;
      }
      case 'AdjustStartingVictoryPoints':
        this.adjustments.push(move);
        break;
      case 'ChooseMap':
      case 'ChooseCustomMap':
        this.map = move;
        break;
      case 'ChooseRoundTile':
        this.roundTiles.push(number('Tile'));
        break;
      case 'UnchooseRoundTile': {
        const round = this.roundTiles.indexOf(number('Tile'));
        if (round >= 0) {
          this.roundTiles.splice(round);
        }
        break;
      }
      case 'ConfirmRoundTiles':
        this.roundTilesConfirmed = true;
        break;
      case 'AddPassTile':
        this.passTiles.push(number('Tile'));
        break;
      case 'RemovePassTile': {
        const idx = this.passTiles.indexOf(number('Tile'));
        if (idx >= 0) this.passTiles.splice(idx, 1);
        break;
      }
      case 'StartGame':
        this.started = true;
        break;
      default:
        this.others.push(move); // kept, just before Start
        break;
    }
  }

  // The setup in today's order, one position a step, as far as the old moves went.
  steps(): Step[] {
    const steps: Step[] = [];
    const add = (...moves: JsonObject[]) => {
      steps.push({ moves: moves.map((move) => deepClone(move)), startingVictoryPoints: false });
    };

    if (this.game === null) return steps;
    add(this.game);
    for (const mode of this.modes) {
      add(mode);
    }
    if (this.map === null) return steps;
    add(this.map);
    for (const tile of this.roundTiles) {
      add(newMove('ChooseRoundTile', 'Tile', tile));
    }
    if (!this.roundTilesConfirmed) return steps;
    add(newMove('ConfirmRoundTiles'));

    const options = isJsonObject(this.game.Options) ? this.game.Options : null;
    const calculator = options?.Calculator === true;
    const inProgress = options?.SetUpInProgress === true;
    const archivistsTile =
      this.players.includes('Archivists') && this.passTiles.length > 0
        ? this.passTiles[this.passTiles.length - 1]!
        : null;
    const sortedPassTiles = this.passTiles
      .filter((tile) => tile !== archivistsTile)
      .sort((a, b) => a - b);
    for (const tile of sortedPassTiles) {
      add(newMove('AddPassTile', 'Tile', tile));
    }
    if (!this.started) return steps;
    add(newMove('ConfirmPassTiles'));

    // The turn order (Calculator and a game in progress: the order the factions were added).
    const order =
      calculator || inProgress || this.turnOrder.length === 0
        ? this.players
        : [...this.turnOrder, ...this.players.filter((player) => !this.turnOrder.includes(player))];

    for (const faction of order) {
      add(newMove('AddPlayer', 'Faction', faction));
      const kind = kindOfFaction(faction);
      if (kind === 'Ice' || kind === 'Variable') {
        const terrain = this.terrains.get(faction);
        if (terrain) add(terrain);
      }
      const favor = this.favors.get(faction);
      if (favor) add(favor);
      if (faction === 'Archivists' && archivistsTile !== null) {
        add(newMove('AddPassTile', 'Tile', archivistsTile));
      }
    }
    add(newMove('ConfirmFactions'));

    if (!inProgress) {
      for (const faction of order) {
        if (kindOfFaction(faction) === 'Volcano') {
          const terrain = this.terrains.get(faction);
          if (terrain) add(terrain);
        }
      }
    }
    for (const faction of order) {
      const changelings = this.changelings.get(faction);
      if (changelings) add(changelings);
    }

    const startingVictoryPoints = !calculator && !inProgress;
    if (startingVictoryPoints && steps.length > 0) {
      const last = steps[steps.length - 1]!;
      steps[steps.length - 1] = { ...last, startingVictoryPoints: true };
    }

    // The starting VP changes, those to one faction in a row in one position.
    for (let i = 0; i < this.adjustments.length;) {
      const player = this.adjustments[i]!.Player;
      const run: JsonObject[] = [];
      while (i < this.adjustments.length && this.adjustments[i]!.Player === player) {
        run.push(this.adjustments[i]!);
        i++;
      }
      add(...run);
    }

    for (const other of this.others) {
      add(other);
    }
    if (startingVictoryPoints) {
      add(newMove('StartGame'));
    }

    return steps;
  }
}

// Saves of format version 1 were made with the old setup order (game, factions, turn order, map,
// round tiles, pass tiles, Start). Before such a save is loaded, its setup is rebuilt in today's
// order directly on the parsed JSON.
export function fromVersion1(history: JsonObject): JsonObject {
  const saved = asJsonObjectArray(history.Positions, 'Positions');
  const byId = new Map<number, JsonObject>();
  for (const pos of saved) {
    byId.set(asNumber(pos.Id, 'Position.Id'), pos);
  }

  const parentOf = (id: number): number | null => {
    const pos = byId.get(id);
    if (!pos) throw new Error(`Missing position ${id}.`);
    return asNullableNumber(pos.Parent, 'Position.Parent');
  };

  const pathTo = (id: number): number[] => {
    const path: number[] = [];
    for (let at: number | null = id; at !== null && parentOf(at) !== null; at = parentOf(at)) {
      path.unshift(at);
    }
    return path;
  };

  const movesOf = (id: number): JsonObject[] => {
    const pos = byId.get(id);
    if (!pos) throw new Error(`Missing position ${id}.`);
    return asJsonObjectArray(pos.Moves, 'Position.Moves');
  };

  const isStart = (id: number): boolean => movesOf(id).some((move) => typeOf(move) === 'StartGame');

  const roots = saved.filter((p) => p.Parent === null || p.Parent === undefined);
  if (roots.length !== 1) {
    throw new Error('Expected exactly one root position.');
  }
  const rootId = asNumber(roots[0]!.Id, 'Root.Id');
  const current = asNumber(history.Current, 'History.Current');
  const gameEnd = asNullableNumber(history.GameEnd, 'History.GameEnd');

  const starts = saved
    .map((p) => asNumber(p.Id, 'Position.Id'))
    .filter(isStart)
    .sort((a, b) => a - b);

  const startAbove = (id: number): number | null => {
    for (const at of pathTo(id)) {
      if (isStart(at)) return at;
    }
    return null;
  };

  // The line followed: the one the player is on, else the game line, else the latest made.
  const primary =
    startAbove(current) ??
    (gameEnd !== null ? startAbove(gameEnd) : null) ??
    (starts.length > 0 ? starts[starts.length - 1]! : null);

  const root = new Rebuilt(null, [], asNullableString(byId.get(rootId)!.Bookmark));
  const mapped = new Map<number, Rebuilt>([[rootId, root]]);
  let startingVp = 0;
  const used: JsonObject = isJsonObject(history.Used) ? deepClone(history.Used) : {};

  // Each line's setup, in today's order, as positions under Session start (shared where the same).
  const insert = (
    steps: readonly Step[],
  ): { readonly last: Rebuilt; readonly chain: Rebuilt[] } => {
    const chain: Rebuilt[] = [];
    let at = root;
    for (const step of steps) {
      const key = JSON.stringify(step.moves);
      let next = at.children.find(
        (child) => child.oldId === null && JSON.stringify(child.moves) === key,
      );
      if (!next) {
        next = new Rebuilt(at, step.moves, null);
        at.children.push(next);
        if (step.startingVictoryPoints) {
          startingVp++;
          next.bookmark =
            startingVp === 1 ? STARTING_VICTORY_POINTS : `${STARTING_VICTORY_POINTS}_${startingVp}`;
        }
      }
      chain.push(next);
      at = next;
    }
    return { last: at, chain };
  };

  let lines = starts.length > 0 ? [...starts] : [current];
  if (primary !== null) {
    // inserted last, so it is the line redo follows
    lines = [...lines.filter((id) => id !== primary), primary];
  }

  let primaryChain: Rebuilt[] = [];
  for (const line of lines) {
    const lineMoves: JsonObject[] = [];
    for (const stepId of pathTo(line)) {
      lineMoves.push(...movesOf(stepId));
    }
    const setup = OldSetup.from(lineMoves);
    const { last, chain } = insert(setup.steps());
    if (line === primary || primary === null) {
      primaryChain = chain;
    }
    if (!isStart(line)) continue;
    mapped.set(line, last);
    last.bookmark ??= asNullableString(byId.get(line)!.Bookmark);
  }

  // Everything after Start as it was, under the rebuilt setup's last position.
  const sortedIds = [...byId.keys()].sort((a, b) => a - b);
  for (const id of sortedIds) {
    const start = startAbove(id);
    if (mapped.has(id) || start === null || id === start) continue;
    const parentId = parentOf(id)!;
    const parent = mapped.get(parentId)!;
    const position = new Rebuilt(
      parent,
      deepClone(movesOf(id)),
      asNullableString(byId.get(id)!.Bookmark),
      id,
    );
    parent.children.push(position);
    mapped.set(id, position);
  }

  // Where redo goes: the old choice after Start; along the followed line's setup; elsewhere the
  // latest made.
  for (const [id, position] of mapped) {
    const nextId = asNullableNumber(byId.get(id)!.Next, 'Position.Next');
    if (nextId !== null) {
      const to = mapped.get(nextId);
      if (to && to.parent === position) {
        position.next = to;
      }
    }
  }
  for (let i = 0; i < primaryChain.length; i++) {
    const before = i === 0 ? root : primaryChain[i - 1]!;
    before.next ??= primaryChain[i]!;
  }
  const allPositions = collectAll(root);
  for (const position of allPositions) {
    if (position.next === null && position.children.length > 0) {
      position.next = position.children[position.children.length - 1]!;
    }
  }

  // Numbered again, each before its children.
  for (let i = 0; i < allPositions.length; i++) {
    allPositions[i]!.id = i;
  }
  const positions = allPositions.map((position) => ({
    Id: position.id,
    Parent: position.parent?.id ?? null,
    Moves: deepClone(position.moves),
    Bookmark: position.bookmark,
    Next: position.next?.id ?? null,
  }));

  if (startingVp > 0) {
    used[STARTING_VICTORY_POINTS] = startingVp;
  }

  const currentNow =
    mapped.get(current) ??
    (primaryChain.length > 0 ? primaryChain[primaryChain.length - 1]! : root);
  const gameEndNow = gameEnd !== null ? (mapped.get(gameEnd)?.id ?? null) : null;

  return {
    Positions: positions,
    Current: currentNow.id,
    GameEnd: gameEndNow,
    Used: used,
  };
}

export const SaveMigration = {
  fromVersion1,
} as const;
