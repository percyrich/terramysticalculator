import type { Faction, LandscapeSide } from '@core/data/enums';
import {
  FAN_LANDSCAPE_SLUGS,
  fanLandscapeUrl,
  LANDSCAPE_SLUGS,
  landscapeUrl,
  PORTRAIT_SLUGS,
  portraitUrl,
  type FanLandscapeSlug,
  type LandscapeSlug,
  type PortraitSlug,
} from './asset-manifest';
import type { Point2D } from './hex-geometry';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

// ---------- Blank tile natural sizes (from IconArt.NaturalSize) ----------

export const BLANK_TILE_SIZES = Object.freeze({
  Round: Object.freeze({ width: 312, height: 164 }),
  Pass: Object.freeze({ width: 120, height: 375 }),
  KeyToken: Object.freeze({ width: 150, height: 172 }),
  PowerAction: Object.freeze({ width: 247, height: 127 }),
  Favor: Object.freeze({ width: 220, height: 112 }),
});

export type BlankTileKind = keyof typeof BLANK_TILE_SIZES;

// ---------- Cult track metrics (from CultArt.cs) ----------

const TRACK_WIDTH = 120;
const TRACK_COLUMN_WIDTH = 112;
const TRACK_PITCH = 36;
const TRACK_MARGIN = 4;
const TRACK_LINE = 3;
const TRACK_POWER_LINE = 5;
const TRACK_TOP_WIDTH = 0.6;
const TRACK_TOP_HEIGHT = 1.05;

export const CULT_TRACK_POWER_THRESHOLDS: Readonly<Record<number, number>> = Object.freeze({
  3: 1,
  5: 2,
  7: 2,
  10: 3,
});

function cultTrackStepRect(step: number): Rect {
  const x = (TRACK_WIDTH - TRACK_COLUMN_WIDTH) / 2;
  const y = TRACK_MARGIN + (10 - step) * TRACK_PITCH;
  if (step < 10) {
    return { x, y, width: TRACK_COLUMN_WIDTH, height: TRACK_PITCH };
  }
  const w = TRACK_COLUMN_WIDTH * TRACK_TOP_WIDTH;
  const h = TRACK_PITCH * TRACK_TOP_HEIGHT;
  return {
    x: TRACK_WIDTH / 2 - w / 2,
    y: TRACK_MARGIN + TRACK_PITCH / 2 - h / 2,
    width: w,
    height: h,
  };
}

const STEP_9 = cultTrackStepRect(9);
const STEP_10 = cultTrackStepRect(10);

export const CULT_TRACK_METRICS = Object.freeze({
  width: TRACK_WIDTH,
  height: 11 * TRACK_PITCH + 2 * TRACK_MARGIN, // 404
  columnWidth: TRACK_COLUMN_WIDTH,
  PITCH: TRACK_PITCH,
  margin: TRACK_MARGIN,
  stepRadius: 8,
  lineWidth: TRACK_LINE,
  separatorWidth: 4,
  powerLineWidth: TRACK_POWER_LINE,
  trackerRadius: 11,
  trackerDiameter: 22,
  POWER_THRESHOLDS: CULT_TRACK_POWER_THRESHOLDS,
  stepRect: cultTrackStepRect,
  padlockCenter: Object.freeze<Point2D>({
    x: TRACK_WIDTH / 2,
    y: (STEP_9.y + (STEP_10.y + STEP_10.height)) / 2,
  }),
  powerBandRect: Object.freeze<Rect>({
    x: (TRACK_WIDTH - TRACK_COLUMN_WIDTH) / 2,
    y: STEP_9.y + TRACK_LINE / 2 - (TRACK_POWER_LINE * 3) / 2,
    width: TRACK_COLUMN_WIDTH,
    height: TRACK_POWER_LINE * 3,
  }),
});

// ---------- Priest zone metrics (from CultArt.cs) ----------

const ZONE_PAD = 12;
const SLOT_SIZE = 92;
const SLOT_GAP = 6;
const SMALL_SLOT = 72;
const SMALL_GAP = -4;
const PRIEST_ZONE_WIDTH = 2 * ZONE_PAD + 2 * SLOT_SIZE + SLOT_GAP; // 214
const PRIEST_ZONE_HEIGHT = 2 * ZONE_PAD + 2 * SLOT_SIZE + SLOT_GAP + SMALL_GAP + SMALL_SLOT; // 282

function priestSlotRect(slot: number): Rect {
  if (slot < 4) {
    return {
      x: ZONE_PAD + (slot % 2) * (SLOT_SIZE + SLOT_GAP),
      y: ZONE_PAD + Math.floor(slot / 2) * (SLOT_SIZE + SLOT_GAP),
      width: SLOT_SIZE,
      height: SLOT_SIZE,
    };
  }
  return {
    x: PRIEST_ZONE_WIDTH / 2 - SMALL_SLOT / 2,
    y: ZONE_PAD + 2 * SLOT_SIZE + SLOT_GAP + SMALL_GAP,
    width: SMALL_SLOT,
    height: SMALL_SLOT,
  };
}

export const PRIEST_ZONE_METRICS = Object.freeze({
  width: PRIEST_ZONE_WIDTH,
  height: PRIEST_ZONE_HEIGHT,
  zonePad: ZONE_PAD,
  slotSize: SLOT_SIZE,
  slotGap: SLOT_GAP,
  smallSlot: SMALL_SLOT,
  smallGap: SMALL_GAP,
  zoneRadius: 22,
  zoneLine: 6,
  slotLine: 3,
  numberSizeRatio: 0.67,
  slotValues: [3, 2, 2, 2, 1] as const,
  slotRect: priestSlotRect,
  slots: Object.freeze([0, 1, 2, 3, 4].map(priestSlotRect)),
});

// ---------- Power bowls metrics (from FactionBoardArt.cs) ----------

const BOWL_SIDE = 152;
const BOWL_GAP = 2;

export const POWER_BOWLS_METRICS = Object.freeze({
  width: 3 * BOWL_SIDE + 2 * BOWL_GAP, // 460
  height: BOWL_SIDE, // 152
  bowlSide: BOWL_SIDE,
  bowlGap: BOWL_GAP,
  bowlRadius: 26,
  bowlLine: 6,
  bowlRect: (bowl: 1 | 2 | 3): Rect => ({
    x: (bowl - 1) * (BOWL_SIDE + BOWL_GAP),
    y: 0,
    width: BOWL_SIDE,
    height: BOWL_SIDE,
  }),
});

// ---------- 1920x1080 board layout proportions (from tm-calc/scenes/main.tscn) ----------
// In main.tscn, `Board` is scaled by 0.5, so board-local coordinates divide by 2 for 1920x1080 viewport space.

export const BOARD_LAYOUT = Object.freeze({
  viewport: Object.freeze({ width: 1920, height: 1080 }),
  topPanel: Object.freeze<Rect>({ x: 935, y: 2, width: 832, height: 81.4 }),
  playerPanels: Object.freeze({
    x: 3,
    startY: 3,
    width: 926.4,
    expandedHeight: 360,
    compactHeight: 180,
    gap: 0,
  }),
  map: Object.freeze({ x: 967, y: 127, scale: 0.5 }),
  powerActions: Object.freeze({ x: 1001, y: 638, stepX: 140 }),
  tracks: Object.freeze({ x: 989, y: 789, scale: 0.6, stepX: 78 }),
  priestZones: Object.freeze({ x: 743, y: 968, scale: 0.6, smallScale: 0.35, stepX: 180 }),
  favorBank: Object.freeze({ x: 1485, y: 780, stepX: 120, stepY: 70 }),
  roundTiles: Object.freeze({ x: 1848, y: 167, scale: 0.7, stepY: -73.5 }),
  keyBank: Object.freeze({ x: 1810, y: 613, stepX: 70, stepY: 80 }),
  passTileBank: Object.freeze({ x: 1347, y: 984, stepX: 60 }),
});

// ---------- Portrait & landscape URL resolvers ----------

const PORTRAIT_SLUG_SET: ReadonlySet<string> = new Set(PORTRAIT_SLUGS);
const LANDSCAPE_SLUG_SET: ReadonlySet<string> = new Set(LANDSCAPE_SLUGS);
const FAN_LANDSCAPE_SLUG_SET: ReadonlySet<string> = new Set(FAN_LANDSCAPE_SLUGS);

export function factionPortraitUrl(faction: Faction): string {
  const slug = faction.toLowerCase();
  if (!PORTRAIT_SLUG_SET.has(slug)) {
    throw new RangeError(`No portrait asset for faction "${faction}".`);
  }
  return portraitUrl(slug as PortraitSlug);
}

export function factionLandscapeUrl(
  faction: Faction,
  idea?: number,
  side?: LandscapeSide,
): string | null {
  const slug = faction.toLowerCase();
  if (LANDSCAPE_SLUG_SET.has(slug)) {
    return landscapeUrl(slug as LandscapeSlug);
  }
  if (idea === undefined || idea < 1) {
    return null;
  }
  // Treasurers' 4th idea combines the 2nd and 3rd illustrations on sides A and B.
  if (faction === 'Treasurers' && idea === 4) {
    const key: FanLandscapeSlug = side === 'B' ? 'treasurers-3' : 'treasurers-2';
    return fanLandscapeUrl(key);
  }
  const sideSuffix = side === 'B' ? 'b' : 'a';
  const twoSidedKey = `${slug}-${idea}${sideSuffix}`;
  if (FAN_LANDSCAPE_SLUG_SET.has(twoSidedKey)) {
    return fanLandscapeUrl(twoSidedKey as FanLandscapeSlug);
  }
  const singleKey = `${slug}-${idea}`;
  if (FAN_LANDSCAPE_SLUG_SET.has(singleKey)) {
    return fanLandscapeUrl(singleKey as FanLandscapeSlug);
  }
  return null;
}

/**
 * Returns every shared portrait, official landscape, and fan-faction landscape SVG URL
 * derived from the generated `asset-manifest.ts` for polite offline PWA cache warm-up.
 */
export function allSharedArtUrls(): readonly string[] {
  return [
    ...PORTRAIT_SLUGS.map((slug) => portraitUrl(slug)),
    ...LANDSCAPE_SLUGS.map((slug) => landscapeUrl(slug)),
    ...FAN_LANDSCAPE_SLUGS.map((slug) => fanLandscapeUrl(slug)),
  ];
}
