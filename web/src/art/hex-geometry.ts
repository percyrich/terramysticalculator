import {
  layoutHexCount,
  layoutIsShifted,
  layoutNeighbors,
  layoutPosition,
  type MapLayout,
} from '@core/data/map-layout';
import { RIVER_BANK_COLORS } from './palette';

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface SvgBounds {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
  readonly viewBox: string;
}

export interface RiverBankShape {
  readonly points: string;
  readonly fill: string;
}

export interface BridgeTransform {
  readonly cx: number;
  readonly cy: number;
  readonly angleDeg: number;
  readonly length: number;
  readonly width: number;
  readonly outlineWidth: number;
}

// Hex radius in texture pixels (matches HexArt.Radius: 74 for 128 x 148 hex art).
export const HEX_RADIUS = 74;

const SQRT3 = Math.sqrt(3);
const COS30 = Math.cos(Math.PI / 6);
const TAN60 = Math.tan(Math.PI / 3);

export const BRIDGE_LENGTH_FACTOR = 0.76 * 0.8;
export const BRIDGE_WIDTH_FACTOR = 0.28 * 0.8 * 0.6;

export const BRIDGE_ICON_DIMENSIONS = Object.freeze({
  length: HEX_RADIUS * BRIDGE_LENGTH_FACTOR,
  width: HEX_RADIUS * BRIDGE_WIDTH_FACTOR,
  outlineWidth: Math.max(1.2, HEX_RADIUS * 0.032),
});

export function hexOutlineWidth(radius: number = HEX_RADIUS): number {
  return Math.max(2, radius * 0.09);
}

export function hexCenter(layout: MapLayout, hex: number, radius: number = HEX_RADIUS): Point2D {
  const { row, column } = layoutPosition(layout, hex);
  const shifted = layoutIsShifted(layout, row);
  return {
    x: (column + (shifted ? 0.5 : 0)) * SQRT3 * radius,
    y: row * 1.5 * radius,
  };
}

// Pointy-topped corners: corner i is at (60*i - 30) degrees (y down).
// Edge d runs from corner d to corner (d + 1) % 6, facing 0:E, 1:SE, 2:SW, 3:W, 4:NW, 5:NE.
export function hexCorners(
  cx: number,
  cy: number,
  radius: number = HEX_RADIUS,
): readonly Point2D[] {
  const corners: Point2D[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = ((60 * i - 30) * Math.PI) / 180;
    corners.push({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    });
  }
  return corners;
}

function formatPoints(points: readonly Point2D[]): string {
  return points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
}

export function hexPointsString(cx: number, cy: number, radius: number = HEX_RADIUS): string {
  return formatPoints(hexCorners(cx, cy, radius));
}

export function edgeTowards(dx: number, dy: number): number {
  return ((Math.round(Math.atan2(dy, dx) / (Math.PI / 3)) % 6) + 6) % 6;
}

// Computes the 6-element land-neighbor edge mask (0:E..5:NE) for a river hex.
export function landNeighborEdges(
  layout: MapLayout,
  hex: number,
  isLand: (neighborHex: number) => boolean,
): readonly boolean[] {
  const edges = [false, false, false, false, false, false];
  const origin = hexCenter(layout, hex, 1);
  for (const neighbor of layoutNeighbors(layout, hex)) {
    if (!isLand(neighbor)) continue;
    const other = hexCenter(layout, neighbor, 1);
    const edge = edgeTowards(other.x - origin.x, other.y - origin.y);
    edges[edge] = true;
  }
  return edges;
}

export function layoutSvgBounds(
  layout: MapLayout,
  radius: number = HEX_RADIUS,
  padding: number = hexOutlineWidth(radius) / 2 + 4,
): SvgBounds {
  const count = layoutHexCount(layout);
  if (count === 0) {
    return { minX: 0, minY: 0, width: 0, height: 0, viewBox: '0 0 0 0' };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const halfW = (SQRT3 / 2) * radius;
  for (let hex = 0; hex < count; hex++) {
    const c = hexCenter(layout, hex, radius);
    if (c.x - halfW < minX) minX = c.x - halfW;
    if (c.x + halfW > maxX) maxX = c.x + halfW;
    if (c.y - radius < minY) minY = c.y - radius;
    if (c.y + radius > maxY) maxY = c.y + radius;
  }
  const x = minX - padding;
  const y = minY - padding;
  const width = maxX - minX + 2 * padding;
  const height = maxY - minY + 2 * padding;
  return {
    minX: x,
    minY: y,
    width,
    height,
    viewBox: `${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)}`,
  };
}

// ---------- River bank geometry (ported from HexArt.cs) ----------

function normalize(dx: number, dy: number): Point2D {
  const len = Math.hypot(dx, dy);
  return len > 1e-8 ? { x: dx / len, y: dy / len } : { x: 0, y: 0 };
}

function wrapAngle(angle: number): number {
  let a = (angle + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

function bankRuns(land: readonly boolean[]): { runs: number[][]; closed: boolean } {
  const closed = land.length >= 6 && land.slice(0, 6).every(Boolean);
  if (closed) {
    return { runs: [[0, 1, 2, 3, 4, 5]], closed: true };
  }
  const runs: number[][] = [];
  const start = land.slice(0, 6).indexOf(false);
  if (start < 0) return { runs, closed: false };

  let current: number[] | null = null;
  for (let k = 1; k <= 6; k++) {
    const d = (start + k) % 6;
    if (!land[d]) {
      current = null;
      continue;
    }
    if (current === null) {
      current = [];
      runs.push(current);
    }
    current.push(d);
  }
  return { runs, closed: false };
}

export function buildRiverBankShapes(
  cx: number,
  cy: number,
  radius: number,
  landEdges: readonly boolean[],
): readonly RiverBankShape[] {
  const { runs, closed } = bankRuns(landEdges);
  if (runs.length === 0) return [];

  const p = hexCorners(cx, cy, radius);
  const shapes: RiverBankShape[] = [];
  const h = radius * 0.18;

  const inward = (d: number): Point2D => {
    const a = p[d]!;
    const b = p[(d + 1) % 6]!;
    return normalize(cx - (a.x + b.x) / 2, cy - (a.y + b.y) / 2);
  };

  const inset = (v: number, depth: number): Point2D => {
    const corner = p[v]!;
    const factor = (radius - depth / COS30) / radius;
    return {
      x: cx + (corner.x - cx) * factor,
      y: cy + (corner.y - cy) * factor,
    };
  };

  const addBands = (depth: number, fill: string): void => {
    for (const run of runs) {
      for (let i = 0; i < run.length; i++) {
        const d = run[i]!;
        const from = d;
        const to = (d + 1) % 6;
        const joinedBefore = closed || i > 0;
        const joinedAfter = closed || i < run.length - 1;
        const pFrom = p[from]!;
        const pTo = p[to]!;
        const inDir = inward(d);
        const fromInner = joinedBefore
          ? inset(from, depth)
          : { x: pFrom.x + inDir.x * depth, y: pFrom.y + inDir.y * depth };
        const toInner = joinedAfter
          ? inset(to, depth)
          : { x: pTo.x + inDir.x * depth, y: pTo.y + inDir.y * depth };
        shapes.push({
          points: formatPoints([pFrom, pTo, toInner, fromInner]),
          fill,
        });
      }
    }
  };

  addBands(radius * 0.28, RIVER_BANK_COLORS.sandHaze);
  addBands(h, RIVER_BANK_COLORS.sand);

  const addFillet = (v: number): void => {
    const at = p[v]!;
    const a = p[(v + 5) % 6]!;
    const b = p[(v + 1) % 6]!;
    const t1 = normalize(a.x - at.x, a.y - at.y);
    const t2 = normalize(b.x - at.x, b.y - at.y);
    const n1 = normalize(cx - (at.x + a.x) / 2, cy - (at.y + a.y) / 2);
    const n2 = normalize(cx - (at.x + b.x) / 2, cy - (at.y + b.y) / 2);
    const s0 = h / TAN60;
    const s1 = s0 + h * 1.4;
    const control: Point2D = {
      x: at.x + t1.x * s0 + n1.x * h,
      y: at.y + t1.y * s0 + n1.y * h,
    };
    const start: Point2D = {
      x: at.x + t1.x * s1 + n1.x * h,
      y: at.y + t1.y * s1 + n1.y * h,
    };
    const end: Point2D = {
      x: at.x + t2.x * s1 + n2.x * h,
      y: at.y + t2.y * s1 + n2.y * h,
    };
    const points: Point2D[] = [at, { x: at.x + t1.x * s1, y: at.y + t1.y * s1 }];
    const steps = 12;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      points.push({
        x: start.x * u * u + control.x * 2 * u * t + end.x * t * t,
        y: start.y * u * u + control.y * 2 * u * t + end.y * t * t,
      });
    }
    points.push({ x: at.x + t2.x * s1, y: at.y + t2.y * s1 });
    shapes.push({ points: formatPoints(points), fill: RIVER_BANK_COLORS.sand });
  };

  const addRoundedPoint = (v: number): void => {
    const at = p[v]!;
    const next = p[(v + 1) % 6]!;
    const prev = p[(v + 5) % 6]!;
    const from = Math.atan2(next.y - at.y, next.x - at.x);
    const to = Math.atan2(prev.y - at.y, prev.x - at.x);
    const sweep = wrapAngle(to - from);
    const points: Point2D[] = [at];
    const steps = 12;
    for (let k = 0; k <= steps; k++) {
      const a = from + (sweep * k) / steps;
      points.push({ x: at.x + Math.cos(a) * h, y: at.y + Math.sin(a) * h });
    }
    shapes.push({ points: formatPoints(points), fill: RIVER_BANK_COLORS.sand });
  };

  for (const run of runs) {
    const filletCount = run.length - (closed ? 0 : 1);
    for (let i = 0; i < filletCount; i++) {
      addFillet((run[i]! + 1) % 6);
    }
    if (!closed) {
      addRoundedPoint(run[0]!);
      addRoundedPoint((run[run.length - 1]! + 1) % 6);
    }
  }

  addBands(radius * 0.035, RIVER_BANK_COLORS.shore);
  return shapes;
}

// ---------- Bridge geometry ----------

export function bridgeTransform(
  layout: MapLayout,
  hexA: number,
  hexB: number,
  radius: number = HEX_RADIUS,
): BridgeTransform {
  const a = hexCenter(layout, hexA, radius);
  const b = hexCenter(layout, hexB, radius);
  return {
    cx: (a.x + b.x) / 2,
    cy: (a.y + b.y) / 2,
    angleDeg: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    length: radius * BRIDGE_LENGTH_FACTOR,
    width: radius * BRIDGE_WIDTH_FACTOR,
    outlineWidth: Math.max(1.2, radius * 0.032),
  };
}
