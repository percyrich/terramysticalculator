import type { PlayerColor, Terrain, Track } from '@core/data/enums';

// ---------- Color math helpers ----------

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function parseHex(hex: string): readonly [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  const n = Number.parseInt(full.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function toHex(r: number, g: number, b: number): string {
  const ch = (v: number): string =>
    Math.round(clamp01(v) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

// Linearly mixes hexA towards hexB by t in [0, 1] (matches Godot Color.Lerp).
export function mixColor(hexA: string, hexB: string, t: number): string {
  const k = clamp01(t);
  const [ar, ag, ab] = parseHex(hexA);
  const [br, bg, bb] = parseHex(hexB);
  return toHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

// Moves a color towards white (amount > 0) or black (amount < 0) by |amount| (matches IconArt.Shade).
export function shadeColor(hex: string, amount: number): string {
  return amount < 0 ? mixColor(hex, '#000000', -amount) : mixColor(hex, '#ffffff', amount);
}

// Relative sRGB luminance in [0, 1] (matches Godot Color.Luminance).
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Shaded piece face color (matches PieceArt.FaceColour):
// darkened towards 55% in full shade, lifted 16% towards white in full light.
export function faceColor(pieceHex: string, lit: number): string {
  const k = clamp01(lit);
  const [r, g, b] = parseHex(pieceHex);
  const channel = (c: number): number => c * 0.55 + (c + (1 - c) * 0.16 - c * 0.55) * k;
  return toHex(channel(r), channel(g), channel(b));
}

// Dark frames (e.g. Swamp / Black) get light edges so they remain visible.
export function frameEdgeColor(frameHex: string): string {
  return luminance(frameHex) < 0.25 ? '#d6d0c8' : '#1b1b1b';
}

// ---------- Terrain & faction colors ----------

export const TERRAIN_COLORS: Readonly<Record<Terrain, string>> = Object.freeze({
  Plains: '#7d5230',
  Swamp: '#33302e',
  Lake: '#2f72b8',
  Forest: '#2f7d3b',
  Mountain: '#8c8f93',
  Wasteland: '#b8382f',
  Desert: '#e2bf47',
  Ice: '#e4edf2',
  Volcano: '#e2702c',
  River: '#9ccbe6',
});

export const FRAME_COLORS: Readonly<Record<Terrain, string>> = Object.freeze({
  Wasteland: '#d23c30',
  Desert: '#ecc840',
  Plains: '#8c5c30',
  Swamp: '#2b2827',
  Lake: '#2f7ad0',
  Forest: '#3fa04d',
  Mountain: '#a0a3a8',
  Ice: '#f1f5f8',
  Volcano: '#ee7a2c',
  River: '#a0a3a8',
});

export const PLAYER_COLORS: Readonly<Record<PlayerColor, string>> = Object.freeze({
  Red: FRAME_COLORS.Wasteland,
  Yellow: FRAME_COLORS.Desert,
  Brown: FRAME_COLORS.Plains,
  Black: FRAME_COLORS.Swamp,
  Blue: FRAME_COLORS.Lake,
  Green: FRAME_COLORS.Forest,
  Gray: FRAME_COLORS.Mountain,
  White: FRAME_COLORS.Ice,
  Orange: FRAME_COLORS.Volcano,
});

// ---------- Piece, hex & river bank colors ----------

export const PIECE_OUTLINE = '#141414';
export const ICON_OUTLINE = '#1b1b1b';
export const HEX_OUTLINE = '#161a18';
export const ICON_WHITE = '#f1f5f8';

export const RIVER_BANK_COLORS = Object.freeze({
  sandHaze: '#aecacd',
  sand: '#e2cc92',
  shore: '#7a8950',
});

// ---------- Cult track & power bowl colors ----------

export const TRACK_COLORS: Readonly<Record<Track, string>> = Object.freeze({
  Fire: '#d65a24',
  Water: '#2f74c0',
  Earth: '#7b5532',
  Air: '#8d9cad',
});

export const TRACK_NEUTRAL_COLOR = '#8c9298';
export const TRACK_POWER_EDGE = '#a8329a';

export const BOWL_EDGES = ['#5b3a6d', '#83417b', '#b0308f'] as const;
export const BOWL_FILLS = [
  mixColor(BOWL_EDGES[0], '#ffffff', 0.85),
  mixColor(BOWL_EDGES[1], '#ffffff', 0.85),
  mixColor(BOWL_EDGES[2], '#ffffff', 0.85),
] as const;

// ---------- Faction board, stone & UI chrome colors ----------

export const PARCHMENT_TOP = '#f4e9c3';
export const PARCHMENT_BOTTOM = '#e2cf96';
export const PARCHMENT_EDGE = '#7d683a';
export const WELL_FILL = '#d8c38a';
export const WELL_EDGE = '#6e5528';
export const POWER_WELL_FILL = '#d9c6dc';
export const POWER_WELL_EDGE = '#693c73';

export const UI_STONE_LIGHT = '#566f86'; // IconArt.ToneLight
export const UI_STONE_DARK = '#3f5567'; // IconArt.ToneDark
export const SECTION_DARK = UI_STONE_DARK; // FactionBoardArt.SectionColour / CultArt.Base
export const STONE_TOP = '#6f8aa4';
export const STONE_BOTTOM = '#4c647d';
export const STONE_EDGE = '#22303b';

export const POWER_PURPLE = '#8f3d9a';
export const BACKGROUND_COLOR = '#01080b';

export const TOP_PANEL_MESSAGE_COLOR = '#f2f6f9';
export const TOP_PANEL_LOG_COLOR = '#a9b9c8';
export const BOOKMARK_GOLD = '#f0d27a';

// ---------- Game log colors ----------

export const LOG_PLAYER_COLORS: Readonly<Record<PlayerColor, string>> = Object.freeze({
  Red: '#ff5a4a',
  Yellow: PLAYER_COLORS.Yellow,
  Brown: '#a17a56',
  Black: '#7d7d7d',
  Blue: '#6aa0dd',
  Green: PLAYER_COLORS.Green,
  Gray: PLAYER_COLORS.Gray,
  White: PLAYER_COLORS.White,
  Orange: PLAYER_COLORS.Orange,
});

export const LOG_NOBODY_COLOR = '#bc8ac2';
