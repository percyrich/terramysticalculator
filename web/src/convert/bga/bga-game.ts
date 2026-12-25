import type { SiteLogEntry } from '../game-converter';

export type JsonObject = Record<string, unknown>;

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Reading BGA's JSON, which writes the same value as a string in one place and a number in another.
export function bgaStr(node: unknown): string | null {
  if (node === null || node === undefined) return null;
  if (typeof node === 'string') return node;
  if (typeof node === 'number' || typeof node === 'boolean') return String(node);
  return JSON.stringify(node);
}

export function bgaInt(node: unknown): number | null {
  const s = bgaStr(node);
  if (s === null) return null;
  const trimmed = s.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const n = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(n) ? n : null;
}

// The number inside one of BGA's icon snippets
// ("<div class='tmlogs_icon' title='Power'><div class='power_amount'>3</div></div>"),
// or a plain number; 0 if there is none.
export function bgaAmount(node: unknown): number {
  const text = bgaStr(node) ?? '';
  const trimmed = text.trim();
  if (/^-?\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  const match = />\s*(-?\d+)\s*</.exec(text);
  return match ? Number.parseInt(match[1]!, 10) : 0;
}

// A log line with its ${…} filled in and the icon snippets reduced to "3 Power".
export function bgaPlain(log: string, args: JsonObject): string {
  let text = log.replace(/\$\{(\w+)\}/g, (_match, key: string) => bgaStr(args[key]) ?? '');
  text = text.replace(
    /<div class='tmlogs_icon' title='([^']*)'><div class='[^']*'>([^<]*)<\/div><\/div>/g,
    (_match, title: string, rawAmount: string) => {
      const amount = rawAmount.replace(/&nbsp;/g, '').trim();
      return amount.length > 0 ? `${amount} ${title}` : title;
    },
  );
  text = text.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

export const BgaJson = {
  isObject: isJsonObject,
  str: bgaStr,
  int: bgaInt,
  amount: bgaAmount,
  plain: bgaPlain,
} as const;

// One BGA notification: an entry of a packet's "data" list. `index` is its place in BgaGame.notes;
// `packet` is its packet's place in the log; `moveId` is BGA's move number (empty for packets without one).
export class BgaNote implements SiteLogEntry {
  readonly index: number;
  readonly packet: number;
  readonly moveId: string;
  readonly type: string;
  readonly log: string;
  readonly args: JsonObject;

  constructor(
    index: number,
    packet: number,
    moveId: string,
    type: string,
    log: string,
    args: JsonObject,
  ) {
    this.index = index;
    this.packet = packet;
    this.moveId = moveId;
    this.type = type;
    this.log = log;
    this.args = args;
  }

  get place(): string {
    return `#${this.moveId}`;
  }

  get line(): string | null {
    const plain = bgaPlain(this.log, this.args);
    return plain.length > 0 ? plain : null;
  }

  str(key: string): string | null {
    return bgaStr(this.args[key]);
  }

  int(key: string): number | null {
    return bgaInt(this.args[key]);
  }

  amount(key: string): number {
    return bgaAmount(this.args[key]);
  }

  hasArg(key: string): boolean {
    const val = this.args[key];
    return val !== undefined && val !== null;
  }

  // The hex name BGA shows in brackets after a log line ("[H5]"), without the brackets; "" if none.
  get shown(): string {
    return (this.str('extra') ?? '').trim().replace(/^\[+/, '').replace(/\]+$/, '').trim();
  }

  toString(): string {
    return `#${this.moveId} ${this.type}: ${bgaPlain(this.log, this.args)}`;
  }
}

// What BGA's replay page gives for one table: the move log (logs.html -> data.logs) and the game
// data at the start of the game (gameui.gamedatas on the replay page).
export interface BgaGameData {
  readonly tableId: string;
  readonly notes: readonly BgaNote[];
  readonly gameData: JsonObject;
}

export class BgaFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BgaFormatError';
  }
}

// logJson: the bookmarklet's file ({ logs, gamedatas }), the move log as copied from the Network
// tab (an array of packets), or the whole logs.html response ({ status, data: { logs } }).
// dataJson: the game data (gameui.gamedatas, or an object with "gamedatas"); null if logJson holds it.
// Throws SyntaxError for text that isn't JSON and BgaFormatError for JSON that isn't a Terra Mystica export.
export function parseBgaGame(logJson: string, dataJson: string | null = null): BgaGameData {
  const root: unknown = JSON.parse(logJson);
  if (root === null || root === undefined) {
    throw new BgaFormatError('The file is empty.');
  }
  let logs: unknown[] | null = null;
  let data: JsonObject | null = null;
  let table: string | null = null;

  if (Array.isArray(root)) {
    logs = root;
  } else if (isJsonObject(root)) {
    const rawLogs =
      root.logs !== undefined ? root.logs : isJsonObject(root.data) ? root.data.logs : undefined;
    if (Array.isArray(rawLogs)) logs = rawLogs;
    if (isJsonObject(root.gamedatas)) data = root.gamedatas;
    table = bgaStr(root.table) ?? bgaStr(root.table_id);
  }

  if (logs === null) {
    throw new BgaFormatError(
      'The file holds no move log (expected an array of packets, or an object with "logs" or "data.logs").',
    );
  }
  if (dataJson !== null) {
    const node: unknown = JSON.parse(dataJson);
    if (!isJsonObject(node)) {
      throw new BgaFormatError('The game data file is not a JSON object.');
    }
    data = isJsonObject(node.gamedatas) ? node.gamedatas : node;
  }
  if (data === null) {
    throw new BgaFormatError('No game data: give the gamedatas file as the second argument.');
  }
  if (
    data.board_terrain_spaces === undefined ||
    data.board_terrain_spaces === null ||
    data.scoring_tiles === undefined ||
    data.scoring_tiles === null
  ) {
    throw new BgaFormatError(
      "The game data has no board_terrain_spaces or scoring_tiles: is it Terra Mystica's gameui.gamedatas?",
    );
  }

  const notes: BgaNote[] = [];
  for (let p = 0; p < logs.length; p++) {
    const packet = logs[p];
    if (!isJsonObject(packet) || !Array.isArray(packet.data)) continue;
    table ??= bgaStr(packet.table_id);
    const moveId = bgaStr(packet.move_id) ?? '';
    for (const item of packet.data) {
      if (!isJsonObject(item)) continue;
      const args: JsonObject = isJsonObject(item.args) ? item.args : {};
      notes.push(
        new BgaNote(notes.length, p, moveId, bgaStr(item.type) ?? '', bgaStr(item.log) ?? '', args),
      );
    }
  }
  return {
    tableId: table ?? 'unknown',
    notes,
    gameData: data,
  };
}

export const BgaGame = {
  parse: parseBgaGame,
} as const;
