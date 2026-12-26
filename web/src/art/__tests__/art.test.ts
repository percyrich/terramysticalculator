import { describe, expect, it } from 'vitest';
import {
  FACTION_LIST,
  PLAYER_COLORS as PLAYER_COLOR_LIST,
  TERRAINS,
  TRACKS,
} from '@core/data/enums';
import { createMapLayout } from '@core/data/map-layout';
import {
  BLANK_TILE_SIZES,
  BOARD_LAYOUT,
  BOWL_EDGES,
  BOWL_FILLS,
  bridgeTransform,
  buildRiverBankShapes,
  CULT_TRACK_METRICS,
  factionLandscapeUrl,
  factionPortraitUrl,
  FRAME_COLORS,
  getIconSpec,
  getPieceRenderData,
  HEX_RADIUS,
  hexCenter,
  hexCorners,
  hexPointsString,
  ICON_IDS,
  layoutSvgBounds,
  LOG_PLAYER_COLORS,
  luminance,
  mixColor,
  PLAYER_COLORS,
  PRIEST_ZONE_METRICS,
  RIVER_BANK_COLORS,
  shadeColor,
  TERRAIN_COLORS,
  TRACK_COLORS,
  type RenderablePieceKind,
} from '../index';

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

describe('palette', () => {
  it('defines valid hex colors for all 10 terrains, 9 player colors, and 4 tracks', () => {
    expect(TERRAINS).toHaveLength(10);
    for (const terrain of TERRAINS) {
      expect(TERRAIN_COLORS[terrain]).toMatch(HEX_COLOR_RE);
      expect(FRAME_COLORS[terrain]).toMatch(HEX_COLOR_RE);
    }
    expect(PLAYER_COLOR_LIST).toHaveLength(9);
    for (const color of PLAYER_COLOR_LIST) {
      expect(PLAYER_COLORS[color]).toMatch(HEX_COLOR_RE);
      expect(LOG_PLAYER_COLORS[color]).toMatch(HEX_COLOR_RE);
    }
    for (const track of TRACKS) {
      expect(TRACK_COLORS[track]).toMatch(HEX_COLOR_RE);
    }
    expect(BOWL_EDGES).toHaveLength(3);
    expect(BOWL_FILLS).toHaveLength(3);
    for (const fill of BOWL_FILLS) {
      expect(fill).toMatch(HEX_COLOR_RE);
    }
  });

  it('computes mixColor, shadeColor, and luminance accurately', () => {
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(shadeColor('#808080', 0)).toBe('#808080');
    expect(shadeColor('#000000', 1)).toBe('#ffffff');
    expect(shadeColor('#ffffff', -1)).toBe('#000000');
    expect(luminance('#000000')).toBeCloseTo(0, 5);
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
    expect(luminance(PLAYER_COLORS.Black)).toBeLessThan(0.25);
    expect(luminance(PLAYER_COLORS.White)).toBeGreaterThan(0.9);
  });
});

describe('hex geometry & river banks', () => {
  const layout = createMapLayout([13, 12, 13, 12, 13, 12, 13, 12, 13]);

  it('computes pointy-topped hex centers, corners, bounds, and bridges', () => {
    const c0 = hexCenter(layout, 0);
    const c1 = hexCenter(layout, 1);
    expect(c1.x - c0.x).toBeCloseTo(Math.sqrt(3) * HEX_RADIUS, 3);
    expect(c1.y).toBe(c0.y);

    const row1Col0 = hexCenter(layout, 13);
    expect(row1Col0.x - c0.x).toBeCloseTo(0.5 * Math.sqrt(3) * HEX_RADIUS, 3);
    expect(row1Col0.y - c0.y).toBeCloseTo(1.5 * HEX_RADIUS, 3);

    const corners = hexCorners(c0.x, c0.y);
    expect(corners).toHaveLength(6);
    expect(hexPointsString(c0.x, c0.y).split(' ')).toHaveLength(6);

    const bounds = layoutSvgBounds(layout);
    expect(bounds.width).toBeGreaterThan(1500);
    expect(bounds.height).toBeGreaterThan(900);
    expect(bounds.viewBox.split(' ')).toHaveLength(4);

    const bridge = bridgeTransform(layout, 0, 14);
    expect(bridge.length).toBeGreaterThan(0);
    expect(bridge.width).toBeGreaterThan(0);
    expect(Number.isFinite(bridge.angleDeg)).toBe(true);
  });

  it('generates valid ordered river bank shapes for all 64 neighbor edge masks', () => {
    for (let mask = 0; mask < 64; mask++) {
      const landEdges = Array.from({ length: 6 }, (_, bit) => ((mask >> bit) & 1) === 1);
      const shapes = buildRiverBankShapes(100, 100, HEX_RADIUS, landEdges);
      if (mask === 0) {
        expect(shapes).toHaveLength(0);
        continue;
      }
      expect(shapes.length).toBeGreaterThan(0);
      expect(shapes[0]!.fill).toBe(RIVER_BANK_COLORS.sandHaze);
      expect(shapes[shapes.length - 1]!.fill).toBe(RIVER_BANK_COLORS.shore);
      for (const shape of shapes) {
        expect(shape.points.split(' ').length).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('3D projected pieces', () => {
  const kinds: readonly RenderablePieceKind[] = [
    'Dwelling',
    'TradingPost',
    'Temple',
    'Sanctuary',
    'Stronghold',
    'Priest',
    'Worker',
    'PowerToken',
    'Plate',
    'Bridge',
  ];

  it('produces valid shaded SVG polygons for every piece and prop kind', () => {
    for (const kind of kinds) {
      const data = getPieceRenderData(kind, PLAYER_COLORS.Blue);
      expect(data.width).toBeGreaterThan(0);
      expect(data.height).toBeGreaterThan(0);
      expect(data.viewBox).toBe(`0 0 ${data.width} ${data.height}`);
      expect(data.faces.length).toBeGreaterThan(0);
      for (const face of data.faces) {
        expect(face.fill).toMatch(HEX_COLOR_RE);
        expect(face.points.split(' ').length).toBeGreaterThanOrEqual(3);
      }
      // Memoized identity
      expect(getPieceRenderData(kind, PLAYER_COLORS.Blue)).toBe(data);
    }
  });
});

describe('icons', () => {
  it('produces non-empty vector shapes for every IconId', () => {
    expect(ICON_IDS.length).toBe(60);
    for (const id of ICON_IDS) {
      const spec = getIconSpec(id);
      expect(spec.viewBox.split(' ')).toHaveLength(4);
      expect(spec.shapes.length).toBeGreaterThan(0);
    }
  });
});

describe('tile art & asset resolvers', () => {
  it('maps all 40 factions to valid portrait SVG URLs', () => {
    expect(FACTION_LIST).toHaveLength(40);
    for (const faction of FACTION_LIST) {
      const url = factionPortraitUrl(faction);
      expect(url).toMatch(/assets\/portraits\/[a-z]+\.svg$/);
    }
  });

  it('resolves official and fan faction landscape URLs', () => {
    expect(factionLandscapeUrl('Auren')).toMatch(/assets\/landscapes\/auren\.svg$/);
    expect(factionLandscapeUrl('Yetis')).toMatch(/assets\/landscapes\/yetis\.svg$/);
    expect(factionLandscapeUrl('Architects', 1)).toMatch(
      /assets\/fan-landscapes\/architects-1\.svg$/,
    );
    expect(factionLandscapeUrl('TimeTravellers', 1, 'A')).toMatch(
      /assets\/fan-landscapes\/timetravellers-1a\.svg$/,
    );
    expect(factionLandscapeUrl('TimeTravellers', 1, 'B')).toMatch(
      /assets\/fan-landscapes\/timetravellers-1b\.svg$/,
    );
    expect(factionLandscapeUrl('Treasurers', 4, 'A')).toMatch(
      /assets\/fan-landscapes\/treasurers-2\.svg$/,
    );
    expect(factionLandscapeUrl('Treasurers', 4, 'B')).toMatch(
      /assets\/fan-landscapes\/treasurers-3\.svg$/,
    );
    expect(factionLandscapeUrl('Changelings', 1)).toBeNull();
    expect(factionLandscapeUrl('Architects')).toBeNull();
  });

  it('exports exact Godot tile, cult track, priest zone, and board layout dimensions', () => {
    expect(BLANK_TILE_SIZES.Round).toEqual({ width: 312, height: 164 });
    expect(BLANK_TILE_SIZES.Pass).toEqual({ width: 120, height: 375 });
    expect(BLANK_TILE_SIZES.KeyToken).toEqual({ width: 150, height: 172 });
    expect(BLANK_TILE_SIZES.PowerAction).toEqual({ width: 247, height: 127 });
    expect(BLANK_TILE_SIZES.Favor).toEqual({ width: 220, height: 112 });

    expect(CULT_TRACK_METRICS.width).toBe(120);
    expect(CULT_TRACK_METRICS.height).toBe(404);
    expect(CULT_TRACK_METRICS.PITCH).toBe(36);
    expect(CULT_TRACK_METRICS.POWER_THRESHOLDS).toEqual({ 3: 1, 5: 2, 7: 2, 10: 3 });
    expect(CULT_TRACK_METRICS.stepRect(0).y).toBeGreaterThan(CULT_TRACK_METRICS.stepRect(9).y);

    expect(PRIEST_ZONE_METRICS.width).toBe(214);
    expect(PRIEST_ZONE_METRICS.height).toBe(282);
    expect(PRIEST_ZONE_METRICS.slots).toHaveLength(5);

    expect(BOARD_LAYOUT.viewport).toEqual({ width: 1920, height: 1080 });
  });
});
