import type { CustomShape, Terrain } from '../data/enums';
import type { MapLayout } from '../data/map-layout';
import {
  CUSTOM_SHAPE_RULE,
  customShapeOf,
  mapFromRows,
  mapRows,
  type MapDefinition,
} from '../data/maps';
import { isBasicTerrain } from '../data/terrains';

// A custom map on its own (the custom map editor's Save, Save as and Load): a `.tmmap` file,
// readable JSON, the map only:
//   { "Format": "tmmap", "Version": 1, "Rows": [ "PMFLDWPSWFLWS", "DRRPSRRDSRRD", ... ] }
export interface MapLoadResult {
  readonly map: MapDefinition | null;
  readonly shape: CustomShape;
  readonly error: string | null;
  readonly twelveTop: boolean;
}

export const MAP_FILE_FORMAT = 'tmmap';
export const MAP_FILE_VERSION = 1;
export const MAP_FILE_EXTENSION = 'tmmap';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mapError(error: string): MapLoadResult {
  return {
    map: null,
    shape: 'ThirteenTop',
    error,
    twelveTop: false,
  };
}

export function mapFileToJson(layout: MapLayout, terrain: readonly Terrain[]): string {
  return JSON.stringify(
    {
      Format: MAP_FILE_FORMAT,
      Version: MAP_FILE_VERSION,
      Rows: mapRows(layout, terrain).split('/'),
    },
    null,
    2,
  );
}

export function mapFileFromJson(json: string): MapLoadResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return mapError(`Not a readable map: ${message}`);
  }

  if (!isRecord(parsed)) {
    return mapError('Not a Terra Mystica Calculator map.');
  }

  if (parsed.Version !== undefined && typeof parsed.Version !== 'number') {
    return mapError('Not a readable map: Version must be a number.');
  }
  if (
    parsed.Rows !== undefined &&
    parsed.Rows !== null &&
    (!Array.isArray(parsed.Rows) || parsed.Rows.some((row) => typeof row !== 'string'))
  ) {
    return mapError('Not a readable map: Rows must be an array of strings.');
  }

  if (parsed.Format !== MAP_FILE_FORMAT || !Array.isArray(parsed.Rows)) {
    return mapError('Not a Terra Mystica Calculator map.');
  }

  const version = typeof parsed.Version === 'number' ? parsed.Version : 0;
  if (version > MAP_FILE_VERSION) {
    return mapError(
      `Saved by a newer version (format ${version}; this one reads up to ${MAP_FILE_VERSION}).`,
    );
  }

  const rows = parsed.Rows as string[];
  const map = mapFromRows(rows.join('/'));
  if (map === null) {
    return mapError('The map has an empty row or an unknown letter.');
  }

  const shape = customShapeOf(map.layout);
  if (shape === null) {
    return mapError(CUSTOM_SHAPE_RULE);
  }

  if (map.hexTerrain.some((terrain) => terrain !== 'River' && !isBasicTerrain(terrain))) {
    return mapError('A custom map has river and the seven terrains of the wheel only.');
  }

  return {
    map,
    shape,
    error: null,
    twelveTop: shape === 'TwelveTop',
  };
}

export const MapFile = {
  format: MAP_FILE_FORMAT,
  version: MAP_FILE_VERSION,
  extension: MAP_FILE_EXTENSION,
  toJson: mapFileToJson,
  fromJson: mapFileFromJson,
} as const;
