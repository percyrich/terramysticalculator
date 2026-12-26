import { moveFromWire, moveToWire } from '../moves/wire-mapping';
import { INITIAL_GAME_STATE } from '../state/game-state';
import { History, type HistoryData, type LoadProblem, type PositionData } from './history';
import { fromVersion1 } from './save-migration';

export type { HistoryData, LoadProblem, PositionData };

export interface LoadResult {
  readonly history: History | null;
  readonly error: string | null;
  readonly problem: LoadProblem | null;
}

export const SAVE_GAME_FORMAT = 'tmcalc';
export const SAVE_GAME_VERSION = 2;
export const SAVE_GAME_EXTENSION = 'tmcalc';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function positionToWire(pos: PositionData): Record<string, unknown> {
  return {
    Id: pos.id,
    Parent: pos.parent,
    Moves: pos.moves.map(moveToWire),
    Bookmark: pos.bookmark,
    Next: pos.next,
  };
}

function historyToWire(data: HistoryData): Record<string, unknown> {
  return {
    Positions: data.positions.map(positionToWire),
    Current: data.current,
    GameEnd: data.gameEnd,
    Used: { ...data.used },
  };
}

function positionFromWire(raw: unknown): PositionData {
  if (!isRecord(raw)) {
    throw new Error('Expected position object.');
  }
  if (typeof raw.Id !== 'number') {
    throw new Error('Position Id must be a number.');
  }
  if (raw.Parent !== null && raw.Parent !== undefined && typeof raw.Parent !== 'number') {
    throw new Error('Position Parent must be a number or null.');
  }
  if (!Array.isArray(raw.Moves)) {
    throw new Error('Position Moves must be an array.');
  }
  if (raw.Bookmark !== null && raw.Bookmark !== undefined && typeof raw.Bookmark !== 'string') {
    throw new Error('Position Bookmark must be a string or null.');
  }
  if (raw.Next !== null && raw.Next !== undefined && typeof raw.Next !== 'number') {
    throw new Error('Position Next must be a number or null.');
  }

  const moves = raw.Moves.map((item) => {
    if (!isRecord(item)) {
      throw new Error('Expected move object.');
    }
    return moveFromWire(item);
  });

  return {
    id: raw.Id,
    parent: typeof raw.Parent === 'number' ? raw.Parent : null,
    moves,
    bookmark: typeof raw.Bookmark === 'string' ? raw.Bookmark : null,
    next: typeof raw.Next === 'number' ? raw.Next : null,
  };
}

function historyFromWire(raw: Record<string, unknown>): HistoryData {
  if (!Array.isArray(raw.Positions)) {
    throw new Error('History Positions must be an array.');
  }
  if (typeof raw.Current !== 'number') {
    throw new Error('History Current must be a number.');
  }
  if (raw.GameEnd !== null && raw.GameEnd !== undefined && typeof raw.GameEnd !== 'number') {
    throw new Error('History GameEnd must be a number or null.');
  }
  const used: Record<string, number> = {};
  if (raw.Used !== null && raw.Used !== undefined) {
    if (!isRecord(raw.Used)) {
      throw new Error('History Used must be an object.');
    }
    for (const [key, value] of Object.entries(raw.Used)) {
      if (typeof value !== 'number') {
        throw new Error(`History Used["${key}"] must be a number.`);
      }
      used[key] = value;
    }
  }

  return {
    positions: raw.Positions.map(positionFromWire),
    current: raw.Current,
    gameEnd: typeof raw.GameEnd === 'number' ? raw.GameEnd : null,
    used,
  };
}

// The save file (`.tmcalc`): readable JSON `{ "Format": "tmcalc", "Version": 2, "History": { ... } }`.
// Indented 2 spaces, matching C# `SaveGame.ToJson`.
export function saveGameToJson(history: History): string {
  const payload = {
    Format: SAVE_GAME_FORMAT,
    Version: SAVE_GAME_VERSION,
    History: historyToWire(history.export()),
  };
  return JSON.stringify(payload, null, 2);
}

// Loads a `.tmcalc` save (migrating format version 1 before deserializing moves) and replays
// every position's moves through the rules.
export function saveGameFromJson(json: string): LoadResult {
  let root: unknown;
  let historyData: HistoryData | null = null;
  let format: unknown = null;
  let version = 0;

  try {
    root = JSON.parse(json);
    if (
      isRecord(root) &&
      root.Format === SAVE_GAME_FORMAT &&
      root.Version === 1 &&
      isRecord(root.History)
    ) {
      root.History = fromVersion1(root.History);
      root.Version = SAVE_GAME_VERSION;
    }

    if (isRecord(root)) {
      format = root.Format;
      if (root.Version !== undefined) {
        if (typeof root.Version !== 'number') {
          throw new Error('Version must be a number.');
        }
        version = root.Version;
      }
      if (root.History !== undefined && root.History !== null) {
        if (!isRecord(root.History)) {
          throw new Error('History must be an object.');
        }
        // Only deserialize moves when the file is our format and supported version (matching C#
        // deserialization when valid, while reporting version errors cleanly for newer formats).
        if (format === SAVE_GAME_FORMAT && version <= SAVE_GAME_VERSION) {
          historyData = historyFromWire(root.History);
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      history: null,
      error: `Not a readable save: ${message}`,
      problem: null,
    };
  }

  if (!isRecord(root) || format !== SAVE_GAME_FORMAT || !isRecord(root.History)) {
    return {
      history: null,
      error: 'Not a Terra Mystica Calculator save.',
      problem: null,
    };
  }
  if (version > SAVE_GAME_VERSION) {
    return {
      history: null,
      error: `Saved by a newer version (format ${version}; this one reads up to ${SAVE_GAME_VERSION}).`,
      problem: null,
    };
  }

  const { history, problem } = History.import(historyData!, INITIAL_GAME_STATE);
  return {
    history,
    error: null,
    problem,
  };
}

export const SaveGame = {
  format: SAVE_GAME_FORMAT,
  version: SAVE_GAME_VERSION,
  extension: SAVE_GAME_EXTENSION,
  toJson: saveGameToJson,
  fromJson: saveGameFromJson,
} as const;
