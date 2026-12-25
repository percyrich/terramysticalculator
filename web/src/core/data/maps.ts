import { CONFIG } from './config';
import { CUSTOM_SHAPES, type CustomShape, type MapId, type Terrain } from './enums';
import { createMapLayout, mapLayoutsEqual, type MapLayout } from './map-layout';
import { TERRAIN_WHEEL } from './terrains';

export interface MapDefinition {
  readonly layout: MapLayout;
  readonly hexTerrain: readonly Terrain[];
}

const LETTERS = 'WDPSLFMIVR';

function toLetter(terrain: Terrain): string {
  switch (terrain) {
    case 'Wasteland':
      return 'W';
    case 'Desert':
      return 'D';
    case 'Plains':
      return 'P';
    case 'Swamp':
      return 'S';
    case 'Lake':
      return 'L';
    case 'Forest':
      return 'F';
    case 'Mountain':
      return 'M';
    case 'Ice':
      return 'I';
    case 'Volcano':
      return 'V';
    default:
      return 'R';
  }
}

function fromLetter(letter: string): Terrain {
  switch (letter) {
    case 'W':
      return 'Wasteland';
    case 'D':
      return 'Desert';
    case 'P':
      return 'Plains';
    case 'S':
      return 'Swamp';
    case 'L':
      return 'Lake';
    case 'F':
      return 'Forest';
    case 'M':
      return 'Mountain';
    case 'I':
      return 'Ice';
    case 'V':
      return 'Volcano';
    case 'R':
      return 'River';
    default:
      throw new Error(`Unknown terrain letter '${letter}'.`);
  }
}

export function parseMap(...rows: readonly string[]): MapDefinition {
  const layout = createMapLayout(rows.map((row) => row.length));
  const hexTerrain: Terrain[] = [];
  for (const row of rows) {
    for (const ch of row) {
      hexTerrain.push(fromLetter(ch));
    }
  }
  return Object.freeze({
    layout,
    hexTerrain: Object.freeze(hexTerrain),
  });
}

// The premade maps (1:1 with Core/Data/Maps.cs).
export const MAPS = Object.freeze({
  base: parseMap(
    'PMFLDWPSWFLWS',
    'DRRPSRRDSRRD',
    'RRSRMRFRFRMRR',
    'FLDRRWLRWRWP',
    'SPWLSPMDRRFSL',
    'MFRRDFRRRPMP',
    'RRRMRWRFRDSLD',
    'DLPRRRLSRMPM',
    'WSMLWFDPMRLFW',
  ),
  originalV2: parseMap(
    'PMFLPWPSWLFWS',
    'DRRDSRRDFRRD',
    'RRSRMRFRSRWRR',
    'FLDRRWLRWRMP',
    'SPWLDPFDRRFSW',
    'MFRRSMRRRPMD',
    'RRRMRWRFRDSLP',
    'DLPRRRLSRMPW',
    'LSMLWFDPMRLFM',
  ),
  fireAndIce: parseMap(
    'PRPSDRMFWLDL',
    'WDRLMWRRRDPSM',
    'FSRRRPFDRRRR',
    'DMFDSRLWPRFLF',
    'RRPRRWSFMRPS',
    'FWRRFRRRPLRMW',
    'MRDMLWFRWMRS',
    'SLRSPMLRDSRWL',
    'MFRWDSDRLPRP',
  ),
  fjords: parseMap(
    'FSRPDMSMDWSLD',
    'LPRLFWRRRRRP',
    'MFWRRPRSMPDRM',
    'RRRMRRFWLFWR',
    'WMDRLWRPDMPRS',
    'SPRFDFRMLFRM',
    'DLRSMSLRPSRFW',
    'FRPWPDWRRRWL',
    'SRRFLMLRFDSPD',
  ),
  lakes: parseMap(
    'MLWPDLDWRRFL',
    'DSFRRSPRFMRPS',
    'PRRFWMRSLWRD',
    'LWMRDPFRRDRSW',
    'FDRSLRRWRMFP',
    'MRPMRDRMRPSLW',
    'WRRRWFPSDRRM',
    'DLSRLMLRRMFRL',
    'SPRFRRRFWPDS',
  ),
  archipelago: parseMap(
    'SLWFLPRWPSRLF',
    'FMSWMDRRFRSM',
    'DSDPLFRLRRRRL',
    'RMWRRRPDRWDR',
    'LRFRWRRWFRPSP',
    'WRRMSRRRRMFR',
    'MPFLDLRMSRRRL',
    'SMDWMFRPRDSW',
    'LDFPSPRDMRWPD',
  ),
});

export const PREMADE_MAPS: readonly MapId[] = Object.freeze([
  'Original',
  'OriginalV2',
  'FireAndIce',
  'Fjords',
  'Lakes',
  'Archipelago',
]);

export function mapById(id: MapId): MapDefinition {
  switch (id) {
    case 'Original':
      return MAPS.base;
    case 'OriginalV2':
      return MAPS.originalV2;
    case 'FireAndIce':
      return MAPS.fireAndIce;
    case 'Fjords':
      return MAPS.fjords;
    case 'Lakes':
      return MAPS.lakes;
    case 'Archipelago':
      return MAPS.archipelago;
    default:
      throw new RangeError(`No premade map for id: ${id}`);
  }
}

export function mapName(id: MapId): string {
  switch (id) {
    case 'Original':
      return 'Base Map';
    case 'OriginalV2':
      return 'Revised Base Map';
    case 'FireAndIce':
      return 'Fire & Ice';
    case 'Fjords':
      return 'Fjords';
    case 'Lakes':
      return 'Lakes';
    case 'Archipelago':
      return 'Archipelago';
    case 'Custom':
      return 'Custom';
  }
}

// ---------- Custom maps ----------

export function customLayout(shape: CustomShape): MapLayout {
  switch (shape) {
    case 'TwelveTop':
      return createMapLayout(Array.from({ length: 9 }, (_, row) => (row % 2 === 0 ? 12 : 13)));
    case 'FourteenTop':
      return createMapLayout(Array.from({ length: 10 }, (_, row) => (row % 2 === 0 ? 14 : 13)));
    default:
      return createMapLayout(Array.from({ length: 9 }, (_, row) => (row % 2 === 0 ? 13 : 12)));
  }
}

export function customLayoutFromTwelveTop(twelveTop: boolean): MapLayout {
  return customLayout(twelveTop ? 'TwelveTop' : 'ThirteenTop');
}

export function customShapeOf(layout: MapLayout): CustomShape | null {
  for (const shape of CUSTOM_SHAPES) {
    if (mapLayoutsEqual(customLayout(shape), layout)) {
      return shape;
    }
  }
  return null;
}

export const CUSTOM_SHAPE_RULE =
  'A custom map has nine rows of 13 and 12 hexes in turn, or ten of 14 and 13.';

export function mapRows(layout: MapLayout, terrain: readonly Terrain[]): string {
  const rows: string[] = [];
  let hex = 0;
  for (const length of layout.rowLengths) {
    let row = '';
    for (let i = 0; i < length; i++) {
      row += toLetter(terrain[hex + i]!);
    }
    rows.push(row);
    hex += length;
  }
  return rows.join('/');
}

export function mapFromRows(rows: string | null | undefined): MapDefinition | null {
  const parts = (rows ?? '').split('/');
  if (parts.some((part) => part.length === 0)) return null;
  for (const part of parts) {
    for (const ch of part) {
      if (!LETTERS.includes(ch)) return null;
    }
  }
  return parseMap(...parts);
}

export interface TerrainShortfall {
  readonly terrain: Terrain;
  readonly missing: number;
}

export function mapShortfall(terrain: Iterable<Terrain>): TerrainShortfall[] {
  const counts = new Map<Terrain, number>();
  for (const t of terrain) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  const result: TerrainShortfall[] = [];
  for (const t of TERRAIN_WHEEL) {
    const missing = CONFIG.customMapMinimumHexes - (counts.get(t) ?? 0);
    if (missing > 0) {
      result.push({ terrain: t, missing });
    }
  }
  return result;
}
