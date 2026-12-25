import { BgaConverter, isJsonObject, parseBgaGame } from './bga';
import type { ConversionResult } from './conversion-result';
import type { GameConverter } from './game-converter';
import { isSnellmanExport, parseSnellmanGame, SnellmanConverter } from './snellman';

export interface GameConversionOutcome {
  readonly result: ConversionResult | null;
  readonly error: string | null;
}

export function convertBga(
  logJson: string,
  bgaGameData: string | null = null,
): GameConversionOutcome {
  let converter: BgaConverter;
  try {
    const game = parseBgaGame(logJson, bgaGameData);
    if (game.notes.length === 0) {
      return { result: null, error: 'The file holds no moves.' };
    }
    converter = new BgaConverter(game);
  } catch (error) {
    return {
      result: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  return { result: converter.run(), error: null };
}

export function convertSnellman(json: string): GameConversionOutcome {
  let converter: SnellmanConverter;
  try {
    const root: unknown = JSON.parse(json);
    if (!isJsonObject(root) || !isSnellmanExport(root)) {
      return { result: null, error: 'The file is not a Snellman export.' };
    }
    converter = new SnellmanConverter(parseSnellmanGame(root));
  } catch (error) {
    return {
      result: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  return { result: converter.run(), error: null };
}

// The way in, for the app and the console tool: the text of a file a TM Export bookmarklet saved
// -> its conversion. Which site it is from is read from the file ("format"). `error` (and no
// `result`) when the text isn't JSON or isn't a Terra Mystica export; otherwise the `result`,
// complete or stopped part-way (`ConversionResult.stop`).
// `bgaGameData`: the game data of a BGA move log saved without it (the console tool only).
export function convertGameJson(
  json: string,
  bgaGameData: string | null = null,
): GameConversionOutcome {
  let converter: GameConverter;
  try {
    const root: unknown = JSON.parse(json);
    if (isJsonObject(root) && isSnellmanExport(root)) {
      converter = new SnellmanConverter(parseSnellmanGame(root));
    } else {
      const game = parseBgaGame(json, bgaGameData);
      if (game.notes.length === 0) {
        return { result: null, error: 'The file holds no moves.' };
      }
      converter = new BgaConverter(game);
    }
  } catch (error) {
    return {
      result: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  return { result: converter.run(), error: null };
}

export const GameConversion = {
  convert: convertGameJson,
  convertBga,
  convertSnellman,
} as const;
