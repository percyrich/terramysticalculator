import { factionName, type Faction, type Terrain } from '@core/index';
import type { SiteLogEntry } from '../game-converter';
import { toFaction, toTerrain } from './snellman-tables';

export type JsonObject = Record<string, unknown>;

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function jsonStr(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export function jsonInt(value: unknown): number | null {
  const text = jsonStr(value);
  if (text === null) return null;
  const trimmed = text.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

// One command of a log row ("burn 3", "build E4", "Leech 2 from witches"), in lower case.
export class Command {
  public readonly row: LogRow;
  public readonly index: number;
  public readonly text: string;

  public constructor(row: LogRow, index: number, text: string) {
    this.row = row;
    this.index = index;
    this.text = text;
  }

  // The command matched against a pattern written in lower case; null if it is something else.
  public as(pattern: string): RegExpMatchArray | null {
    return this.text.match(new RegExp(`^(?:${pattern})$`));
  }

  public is(pattern: string): boolean {
    return this.as(pattern) !== null;
  }
}

// One row of the game's log (state.ledger): a comment ("Round 2, turn 3"), or what a faction did
// in one go, with that faction's resources afterwards. Number counts from 1.
export class LogRow implements SiteLogEntry {
  public readonly number: number;
  public readonly comment: string | null;
  public readonly faction: Faction | null;
  public readonly text: string;
  public commands: readonly Command[];
  private readonly counts: JsonObject | null;

  private constructor(
    number: number,
    comment: string | null,
    faction: Faction | null,
    text: string,
    counts: JsonObject | null,
  ) {
    this.number = number;
    this.comment = comment;
    this.faction = faction;
    this.text = text;
    this.counts = counts;
    this.commands = [];
  }

  // A count after the row: "VP", "C", "W", "P" (priests in hand), "P1" to "P3" (the power bowls),
  // "FIRE", "WATER", ...
  public count(key: string): number | null {
    const entry = this.counts?.[key];
    return isJsonObject(entry) ? jsonInt(entry.value) : null;
  }

  public change(key: string): number {
    const entry = this.counts?.[key];
    return isJsonObject(entry) ? (jsonInt(entry.delta) ?? 0) : 0;
  }

  public get place(): string {
    return `row ${this.number}`;
  }

  public get moveId(): string {
    return String(this.number);
  }

  public get line(): string {
    return (
      this.comment ?? `${this.faction !== null ? factionName(this.faction) : '?'}: ${this.text}`
    );
  }

  public toString(): string {
    return `${this.place} ${this.line}`;
  }

  public static read(row: JsonObject, number: number): LogRow {
    const comment = jsonStr(row.comment);
    if (comment !== null) {
      return new LogRow(number, comment.trim(), null, '', null);
    }
    const text = (jsonStr(row.commands) ?? '').trim();
    const read = new LogRow(number, null, toFaction(jsonStr(row.faction) ?? ''), text, row);
    const parts = text
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .split('.')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    read.commands = parts.map((part, i) => new Command(read, i, part));
    return read;
  }
}

// A game exported from terra.snellman.net by its bookmarklet: { format: "snellman-tm", game, saved, state },
// state being what the site's own page is drawn from.
export class SnellmanGame {
  public readonly id: string;
  public readonly state: JsonObject;
  public readonly rows: readonly LogRow[];

  // The board as it began, row by row; null: the site's default map, the original one. The first
  // rows may be empty (the maps beginning with a short row: their hexes are named from B on),
  // which firstRow counts.
  public board: readonly (readonly Terrain[])[] | null = null;
  public firstRow = 0;

  private constructor(id: string, state: JsonObject, rows: readonly LogRow[]) {
    this.id = id;
    this.state = state;
    this.rows = rows;
  }

  public static isExport(root: unknown): root is JsonObject {
    return isJsonObject(root) && jsonStr(root.format) === 'snellman-tm';
  }

  public static parse(root: JsonObject): SnellmanGame {
    const state = root.state;
    if (!isJsonObject(state) || !Array.isArray(state.ledger) || state.ledger.length === 0) {
      throw new Error('The file holds no game log (state.ledger).');
    }
    const rows: LogRow[] = [];
    for (const entry of state.ledger) {
      if (isJsonObject(entry)) {
        rows.push(LogRow.read(entry, rows.length + 1));
      }
    }
    return new SnellmanGame(jsonStr(root.game) ?? 'unknown', state, rows);
  }

  public get finished(): boolean {
    const fin = jsonStr(this.state.finished);
    return fin === '1' || fin === 'true';
  }

  public has(option: string): boolean {
    const options = this.state.options;
    if (!isJsonObject(options)) return false;
    return Object.keys(options).some((key) => key === option || key.startsWith(`${option}/`));
  }

  public readBoard(): void {
    const metadata = this.state.metadata;
    const list = isJsonObject(metadata) ? metadata.base_map : null;
    if (!Array.isArray(list) || list.length === 0) return;

    const rows: Terrain[][] = [[]];
    for (const node of list) {
      if (jsonStr(node) === 'E') {
        rows.push([]);
      } else {
        rows[rows.length - 1]!.push(toTerrain(jsonStr(node) ?? ''));
      }
    }
    let first = 0;
    while (first < rows.length && rows[first]!.length === 0) {
      first++;
    }
    this.firstRow = first;
    this.board = rows.filter((row) => row.length > 0);
  }
}

export function isSnellmanExport(root: unknown): root is JsonObject {
  return SnellmanGame.isExport(root);
}

export function parseSnellmanGame(root: JsonObject): SnellmanGame {
  return SnellmanGame.parse(root);
}
