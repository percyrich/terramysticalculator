import { HEX_RADIUS, type Point2D } from './hex-geometry';
import { faceColor, mixColor, PIECE_OUTLINE } from './palette';

export type BoardPieceKind =
  'Dwelling' | 'TradingPost' | 'Temple' | 'Sanctuary' | 'Stronghold' | 'Priest';

export type PropPieceKind = 'Worker' | 'PowerToken' | 'Plate' | 'Bridge';

export type RenderablePieceKind = BoardPieceKind | PropPieceKind;

export interface PieceBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PieceFaceData {
  readonly points: string;
  readonly fill: string;
  readonly hardEdges: readonly (readonly [number, number, number, number])[];
}

export interface PieceRenderData {
  readonly width: number;
  readonly height: number;
  readonly viewBox: string;
  readonly bounds: PieceBounds;
  readonly shadowPoints: string | null;
  readonly faces: readonly PieceFaceData[];
  readonly outlineWidth: number;
  readonly edgeWidth: number;
  readonly outlineColor: string;
  readonly edgeColor: string;
}

export interface PiecePicture {
  readonly width: number;
  readonly height: number;
  readonly bounds: PieceBounds;
  readonly base: readonly Point2D[];
  readonly shadow: readonly Point2D[] | null;
  readonly faces: readonly {
    readonly points: readonly Point2D[];
    readonly lit: number;
    readonly hard: readonly boolean[];
  }[];
}

// ---------- Projection & shading constants (from PieceArt.cs) ----------

const ELEVATION = (30 * Math.PI) / 180;
const TURN = (-45 * Math.PI) / 180;
const BRIDGE_TURN = (80 * Math.PI) / 180;

export const PIECE_UNIT = 0.64 * HEX_RADIUS;
export const PRIEST_HEIGHT = 0.9 * PIECE_UNIT;
export const PIECE_OUTLINE_WIDTH = 3.3;
export const PIECE_EDGE_WIDTH = 1.2;

const SHADOW_OFFSET: Point2D = { x: 0.07 * PIECE_UNIT, y: 0.05 * PIECE_UNIT };

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function v3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len > 1e-8 ? { x: v.x / len, y: v.y / len, z: v.z / len } : { x: 0, y: 0, z: 0 };
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize2(p: Point2D): Point2D {
  const len = Math.hypot(p.x, p.y);
  return len > 1e-8 ? { x: p.x / len, y: p.y / len } : { x: 0, y: 0 };
}

function dot2(a: Point2D, b: Point2D): number {
  return a.x * b.x + a.y * b.y;
}

function cross2(a: Point2D, b: Point2D): number {
  return a.x * b.y - a.y * b.x;
}

function angleTo2(a: Point2D, b: Point2D): number {
  return Math.atan2(cross2(a, b), dot2(a, b));
}

function fromAngle(angle: number, length = 1): Point2D {
  return { x: Math.cos(angle) * length, y: Math.sin(angle) * length };
}

function rotate2(p: Point2D, angle: number): Point2D {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

function wrapAngle(angle: number): number {
  let a = (angle + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

const LIGHT = normalize3(v3(0.45, -0.55, 0.75));

function shadeStrength(kind: RenderablePieceKind): number {
  if (
    kind === 'Dwelling' ||
    kind === 'TradingPost' ||
    kind === 'Priest' ||
    kind === 'Worker' ||
    kind === 'Plate' ||
    kind === 'Bridge'
  ) {
    return 0.5;
  }
  return 1;
}

// ---------- Solids ----------

interface Face3D {
  readonly corners: readonly Vec3[];
  readonly hard: readonly boolean[];
  readonly normal: Vec3;
  readonly center: Vec3;
}

interface Solid {
  readonly faces: readonly Face3D[];
  readonly footprint: readonly Point2D[];
  readonly isWalls: boolean;
}

function normalOf(corners: readonly Vec3[]): Vec3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const n = corners.length;
  for (let i = 0; i < n; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % n]!;
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  return normalize3(v3(nx, ny, nz));
}

function makeFace(corners: readonly Vec3[], hard?: readonly boolean[]): Face3D {
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const c of corners) {
    cx += c.x;
    cy += c.y;
    cz += c.z;
  }
  const n = corners.length;
  return {
    corners,
    hard: hard ?? corners.map(() => true),
    normal: normalOf(corners),
    center: v3(cx / n, cy / n, cz / n),
  };
}

function fromFaces(
  faces: readonly (readonly [readonly Vec3[], Vec3])[],
  footprint: readonly Point2D[],
): Solid {
  return {
    faces: faces.map(([corners, outward]) =>
      makeFace(dot3(normalOf(corners), outward) < 0 ? [...corners].reverse() : corners),
    ),
    footprint,
    isWalls: false,
  };
}

function walls(footprint: readonly Point2D[], h: number): Solid {
  const n = footprint.length;
  const sharp: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const prev = footprint[(i - 1 + n) % n]!;
    const curr = footprint[i]!;
    const next = footprint[(i + 1) % n]!;
    const before: Point2D = { x: curr.x - prev.x, y: curr.y - prev.y };
    const after: Point2D = { x: next.x - curr.x, y: next.y - curr.y };
    sharp.push(Math.abs(angleTo2(before, after)) > (25 * Math.PI) / 180);
  }
  const faces: Face3D[] = [makeFace(footprint.map((p) => v3(p.x, p.y, h)))];
  for (let i = 0; i < n; i++) {
    const a = footprint[i]!;
    const b = footprint[(i + 1) % n]!;
    faces.push(
      makeFace(
        [v3(a.x, a.y, 0), v3(b.x, b.y, 0), v3(b.x, b.y, h), v3(a.x, a.y, h)],
        [false, sharp[(i + 1) % n]!, true, sharp[i]!],
      ),
    );
  }
  return { faces, footprint, isWalls: true };
}

function rectangle(x0: number, x1: number, halfWidth: number): readonly Point2D[] {
  return [
    { x: x0, y: -halfWidth },
    { x: x1, y: -halfWidth },
    { x: x1, y: halfWidth },
    { x: x0, y: halfWidth },
  ];
}

function circle(radius: number, steps = 48): readonly Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < steps; i++) {
    pts.push(fromAngle((i * 2 * Math.PI) / steps, radius));
  }
  return pts;
}

function hexagon(radius: number): readonly Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < 6; i++) {
    pts.push(fromAngle(Math.PI / 6 + (i * Math.PI) / 3, radius));
  }
  return pts;
}

function stadium(length: number, radius: number, stepsPerEnd = 24): readonly Point2D[] {
  const center = length / 2 - radius;
  const pts: Point2D[] = [];
  for (let i = 0; i <= stepsPerEnd; i++) {
    const off = fromAngle(-Math.PI / 2 + (i * Math.PI) / stepsPerEnd, radius);
    pts.push({ x: center + off.x, y: off.y });
  }
  for (let i = 0; i <= stepsPerEnd; i++) {
    const off = fromAngle(Math.PI / 2 + (i * Math.PI) / stepsPerEnd, radius);
    pts.push({ x: -center + off.x, y: off.y });
  }
  return pts;
}

function lobed(
  tipRadius: number,
  reach: number,
  waist: number,
  phase: number,
  stepsPerTip = 14,
  stepsPerSide = 22,
): readonly Point2D[] {
  const d = reach - tipRadius;
  const k = waist - tipRadius;
  const far = (k * k - d * d) / (2 * k - Math.SQRT2 * d);
  const sideRadius = far - waist;

  const tip = (i: number): Point2D => fromAngle(phase + (i * Math.PI) / 2, d);
  const side = (i: number): Point2D => fromAngle(phase + (i * Math.PI) / 2 + Math.PI / 4, far);
  const touch = (t: Point2D, s: Point2D): Point2D => {
    const dir = normalize2({ x: t.x - s.x, y: t.y - s.y });
    return { x: s.x + dir.x * sideRadius, y: s.y + dir.y * sideRadius };
  };

  const pts: Point2D[] = [];
  const arc = (
    center: Point2D,
    radius: number,
    from: Point2D,
    to: Point2D,
    steps: number,
  ): void => {
    const start = Math.atan2(from.y - center.y, from.x - center.x);
    const end = Math.atan2(to.y - center.y, to.x - center.x);
    const sweep = wrapAngle(end - start);
    for (let j = 0; j < steps; j++) {
      const off = fromAngle(start + (sweep * j) / steps, radius);
      pts.push({ x: center.x + off.x, y: center.y + off.y });
    }
  };

  for (let i = 0; i < 4; i++) {
    const t = tip(i);
    const sPrev = side(i - 1);
    const sCurr = side(i);
    const tNext = tip(i + 1);
    arc(t, tipRadius, touch(t, sPrev), touch(t, sCurr), stepsPerTip);
    arc(sCurr, sideRadius, touch(t, sCurr), touch(tNext, sCurr), stepsPerSide);
  }
  return pts;
}

function dwellingSolid(): Solid {
  const x0 = -0.5;
  const x1 = 0.5;
  const w = 0.3;
  const wall = 0.42;
  const ridge = 0.68;
  const gable = (x: number): readonly Vec3[] => [
    v3(x, -w, 0),
    v3(x, w, 0),
    v3(x, w, wall),
    v3(x, 0, ridge),
    v3(x, -w, wall),
  ];
  const side = (y: number): readonly Vec3[] => [
    v3(x0, y, 0),
    v3(x1, y, 0),
    v3(x1, y, wall),
    v3(x0, y, wall),
  ];
  const slope = (y: number): readonly Vec3[] => [
    v3(x0, y, wall),
    v3(x1, y, wall),
    v3(x1, 0, ridge),
    v3(x0, 0, ridge),
  ];
  return fromFaces(
    [
      [side(-w), v3(0, -1, 0)],
      [side(w), v3(0, 1, 0)],
      [slope(-w), v3(0, -1, 1)],
      [slope(w), v3(0, 1, 1)],
      [gable(x0), v3(-1, 0, 0)],
      [gable(x1), v3(1, 0, 0)],
    ],
    rectangle(x0, x1, w),
  );
}

function tradingPostSolid(): Solid {
  const x0 = -0.62;
  const xm = 0;
  const x1 = 0.62;
  const w = 0.32;
  const low = 0.42;
  const wall = 0.72;
  const ridge = 1;
  const xr = (x0 + xm) / 2;
  const side = (y: number): readonly Vec3[] => [
    v3(x0, y, 0),
    v3(x1, y, 0),
    v3(x1, y, low),
    v3(xm, y, low),
    v3(xm, y, wall),
    v3(xr, y, ridge),
    v3(x0, y, wall),
  ];
  return fromFaces(
    [
      [side(-w), v3(0, -1, 0)],
      [side(w), v3(0, 1, 0)],
      [[v3(x0, -w, wall), v3(xr, -w, ridge), v3(xr, w, ridge), v3(x0, w, wall)], v3(-1, 0, 1)],
      [[v3(xr, -w, ridge), v3(xm, -w, wall), v3(xm, w, wall), v3(xr, w, ridge)], v3(1, 0, 1)],
      [[v3(x0, -w, 0), v3(x0, w, 0), v3(x0, w, wall), v3(x0, -w, wall)], v3(-1, 0, 0)],
      [[v3(xm, -w, low), v3(xm, w, low), v3(xm, w, wall), v3(xm, -w, wall)], v3(1, 0, 0)],
      [[v3(xm, -w, low), v3(x1, -w, low), v3(x1, w, low), v3(xm, w, low)], v3(0, 0, 1)],
      [[v3(x1, -w, 0), v3(x1, w, 0), v3(x1, w, low), v3(x1, -w, low)], v3(1, 0, 0)],
    ],
    rectangle(x0, x1, w),
  );
}

function solidFor(kind: Exclude<RenderablePieceKind, 'Priest'>): Solid {
  switch (kind) {
    case 'Dwelling':
      return dwellingSolid();
    case 'TradingPost':
      return tradingPostSolid();
    case 'Temple':
      return walls(circle(0.665), 0.5);
    case 'Sanctuary':
      return walls(stadium(1.5, 0.5), 1.15);
    case 'Stronghold':
      return walls(lobed(0.22, 0.86, 0.55, Math.PI / 4), 1.15);
    case 'Worker':
      return walls(rectangle(-0.5, 0.5, 0.5), 1);
    case 'PowerToken':
      return walls(circle(0.5, 40), 0.36);
    case 'Plate':
      return walls(hexagon(0.5), 0.06);
    case 'Bridge':
      return walls(
        rectangle(-0.9, 0.9, 0.13).map((p) => rotate2(p, BRIDGE_TURN)),
        0.2,
      );
  }
}

// ---------- Priest outline (exact 48 points from PieceArt.cs) ----------

const PRIEST_OUTLINE: readonly Point2D[] = [
  { x: -0.2996, y: -0.0358 },
  { x: -0.3023, y: -0.0701 },
  { x: -0.2979, y: -0.0993 },
  { x: -0.2864, y: -0.1265 },
  { x: -0.2686, y: -0.1501 },
  { x: -0.2443, y: -0.1709 },
  { x: -0.2122, y: -0.1892 },
  { x: -0.1729, y: -0.204 },
  { x: -0.132, y: -0.213 },
  { x: -0.1318, y: -0.2867 },
  { x: -0.1234, y: -0.3528 },
  { x: -0.1075, y: -0.4071 },
  { x: -0.0839, y: -0.4503 },
  { x: -0.0581, y: -0.4767 },
  { x: -0.0278, y: -0.493 },
  { x: 0.0084, y: -0.5 },
  { x: 0.0424, y: -0.496 },
  { x: 0.0599, y: -0.4869 },
  { x: 0.0742, y: -0.4734 },
  { x: 0.0849, y: -0.4568 },
  { x: 0.094, y: -0.434 },
  { x: 0.1031, y: -0.3781 },
  { x: 0.1008, y: -0.3075 },
  { x: 0.157, y: -0.343 },
  { x: 0.1822, y: -0.3532 },
  { x: 0.2039, y: -0.3578 },
  { x: 0.2211, y: -0.3572 },
  { x: 0.2371, y: -0.3511 },
  { x: 0.2494, y: -0.3392 },
  { x: 0.2573, y: -0.3239 },
  { x: 0.2657, y: -0.293 },
  { x: 0.2675, y: -0.2635 },
  { x: 0.2633, y: -0.2317 },
  { x: 0.2536, y: -0.2012 },
  { x: 0.2372, y: -0.1681 },
  { x: 0.2151, y: -0.1354 },
  { x: 0.1877, y: -0.1037 },
  { x: 0.1571, y: -0.0751 },
  { x: 0.3023, y: 0.1763 },
  { x: -0.2555, y: 0.5 },
  { x: -0.1321, y: 0.0663 },
  { x: -0.1639, y: 0.0697 },
  { x: -0.1935, y: 0.0681 },
  { x: -0.2199, y: 0.0621 },
  { x: -0.2446, y: 0.051 },
  { x: -0.2641, y: 0.036 },
  { x: -0.2797, y: 0.0169 },
  { x: -0.2918, y: -0.0073 },
];

// ---------- Depth ordering & picture composition ----------

function farToNear(spans: readonly (readonly [Point2D, Point2D])[]): number[] {
  const distanceAt = (span: readonly [Point2D, Point2D], x: number): number => {
    const [left, right] = span;
    return left.y + ((right.y - left.y) * (x - left.x)) / Math.max(right.x - left.x, 1e-6);
  };

  const m = spans.length;
  const drawnAfter: number[][] = Array.from({ length: m }, () => []);
  const waitingFor: number[] = Array.from({ length: m }, () => 0);

  for (let i = 0; i < m; i++) {
    const si = spans[i]!;
    for (let j = i + 1; j < m; j++) {
      const sj = spans[j]!;
      const left = Math.max(si[0].x, sj[0].x);
      const right = Math.min(si[1].x, sj[1].x);
      if (right - left < 1e-6) continue;
      const x = (left + right) / 2;
      const [far, near] = distanceAt(si, x) > distanceAt(sj, x) ? [i, j] : [j, i];
      drawnAfter[far]!.push(near);
      waitingFor[near] = waitingFor[near]! + 1;
    }
  }

  const ready: number[] = [];
  for (let i = 0; i < m; i++) {
    if (waitingFor[i] === 0) ready.push(i);
  }
  const result: number[] = [];
  let head = 0;
  while (head < ready.length) {
    const i = ready[head++]!;
    result.push(i);
    for (const j of drawnAfter[i]!) {
      waitingFor[j] = waitingFor[j]! - 1;
      if (waitingFor[j] === 0) ready.push(j);
    }
  }
  if (result.length < m) {
    const seen = new Set(result);
    for (let i = 0; i < m; i++) {
      if (!seen.has(i)) result.push(i);
    }
  }
  return result;
}

function isFillable(points: readonly Point2D[]): boolean {
  if (points.length < 3) return false;
  let area2 = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    area2 += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area2) > 0.05;
}

function composePicture(
  outline: readonly Point2D[],
  ground: readonly Point2D[],
  faces: readonly {
    readonly points: readonly Point2D[];
    readonly lit: number;
    readonly hard: readonly boolean[];
  }[],
): PiecePicture {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of outline) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const shadow = ground.map((p) => ({ x: p.x + SHADOW_OFFSET.x, y: p.y + SHADOW_OFFSET.y }));

  let halfX = 0;
  let halfY = 0;
  for (const p of outline) {
    halfX = Math.max(halfX, Math.abs(p.x - midX));
    halfY = Math.max(halfY, Math.abs(p.y - midY));
  }
  for (const p of shadow) {
    halfX = Math.max(halfX, Math.abs(p.x - midX));
    halfY = Math.max(halfY, Math.abs(p.y - midY));
  }
  halfX += PIECE_OUTLINE_WIDTH + 2;
  halfY += PIECE_OUTLINE_WIDTH + 2;

  const width = Math.ceil(halfX * 2);
  const height = Math.ceil(halfY * 2);
  const shiftX = width / 2 - midX;
  const shiftY = height / 2 - midY;
  const place = (pts: readonly Point2D[]): Point2D[] =>
    pts.map((p) => ({ x: p.x + shiftX, y: p.y + shiftY }));

  const placedShadow = place(shadow);
  const placedFaces: {
    readonly points: readonly Point2D[];
    readonly lit: number;
    readonly hard: readonly boolean[];
  }[] = [];

  for (const face of faces) {
    const pts = place(face.points);
    if (isFillable(pts)) {
      placedFaces.push({ points: pts, lit: face.lit, hard: face.hard });
    }
  }

  return {
    width,
    height,
    bounds: {
      x: minX + shiftX,
      y: minY + shiftY,
      width: maxX - minX,
      height: maxY - minY,
    },
    base: place(ground),
    shadow: isFillable(placedShadow) ? placedShadow : null,
    faces: placedFaces,
  };
}

function buildPriestPicture(): PiecePicture {
  const h = PRIEST_HEIGHT;
  const back: Point2D = { x: -0.21 * h, y: -0.12 * h };
  const direction = normalize2(back);
  const front: Point2D[] = PRIEST_OUTLINE.map((p) => ({
    x: p.x * h - back.x / 2,
    y: p.y * h - back.y / 2,
  }));
  const n = front.length;
  const corner = (i: number): Point2D => front[((i % n) + n) % n]!;

  let area = 0;
  for (let i = 0; i < n; i++) {
    area += cross2(corner(i), corner(i + 1));
  }
  const turn = Math.sign(area);

  const outward = (i: number): Point2D => {
    const a = corner(i);
    const b = corner(i + 1);
    const along = normalize2({ x: b.x - a.x, y: b.y - a.y });
    return { x: along.y * turn, y: -along.x * turn };
  };

  const sharp = (i: number): boolean => {
    const prev = corner(i - 1);
    const curr = corner(i);
    const next = corner(i + 1);
    const before: Point2D = { x: curr.x - prev.x, y: curr.y - prev.y };
    const after: Point2D = { x: next.x - curr.x, y: next.y - curr.y };
    return (
      cross2(before, after) * turn > 0 && Math.abs(angleTo2(before, after)) > (25 * Math.PI) / 180
    );
  };

  const sides: { points: Point2D[]; lit: number; hard: boolean[] }[] = [];
  for (let i = 0; i < n; i++) {
    const out = outward(i);
    if (dot2(out, direction) <= 0.02) continue;
    const a = corner(i);
    const b = corner(i + 1);
    const lit = 0.35 + 0.45 * Math.max(0, out.x * 0.55 - out.y * 0.8);
    sides.push({
      points: [a, b, { x: b.x + back.x, y: b.y + back.y }, { x: a.x + back.x, y: a.y + back.y }],
      lit,
      hard: [false, sharp(i + 1), true, sharp(i)],
    });
  }

  const flat = (p: Point2D): Point2D => ({
    x: cross2(direction, p),
    y: -dot2(direction, p),
  });
  const spans = sides.map((s): readonly [Point2D, Point2D] => {
    const a = flat(s.points[0]!);
    const b = flat(s.points[1]!);
    return a.x < b.x ? [a, b] : [b, a];
  });

  const strength = shadeStrength('Priest');
  const orderedFaces = [
    ...farToNear(spans).map((i) => sides[i]!),
    { points: front, lit: 0.95, hard: front.map(() => true) },
  ].map((f) => ({
    points: f.points,
    lit: 1 - (1 - f.lit) * strength,
    hard: f.hard,
  }));

  const sortedByY = [...front].sort((a, b) => b.y - a.y);
  const low0 = sortedByY[0]!;
  const low1 = sortedByY[1]!;
  const ground: Point2D[] = [
    low0,
    low1,
    { x: low1.x + back.x, y: low1.y + back.y },
    { x: low0.x + back.x, y: low0.y + back.y },
  ];
  const outline: Point2D[] = [
    ...front,
    ...front.map((p) => ({ x: p.x + back.x, y: p.y + back.y })),
  ];
  return composePicture(outline, ground, orderedFaces);
}

function buildSolidPicture(solid: Solid, strength: number): PiecePicture {
  const ct = Math.cos(TURN);
  const st = Math.sin(TURN);
  const ce = Math.cos(ELEVATION);
  const se = Math.sin(ELEVATION);

  const turned = (v: Vec3): Vec3 => v3(v.x * ct - v.y * st, v.x * st + v.y * ct, v.z);
  const project = (v: Vec3): Point2D => {
    const t = turned(v);
    return { x: t.x * PIECE_UNIT, y: -(v.z * ce + t.y * se) * PIECE_UNIT };
  };
  const depth = (v: Vec3): number => turned(v).y * ce - v.z * se;
  const facing = (f: Face3D): boolean => {
    const n = turned(f.normal);
    return -n.y * ce + n.z * se > 0.02;
  };

  let ordered: Face3D[];
  if (solid.isWalls) {
    const wallFaces = solid.faces.slice(1).filter(facing);
    const flat = (v: Vec3): Point2D => ({ x: v.x * ct - v.y * st, y: v.x * st + v.y * ct });
    const spans = wallFaces.map((f): readonly [Point2D, Point2D] => {
      const a = flat(f.corners[0]!);
      const b = flat(f.corners[1]!);
      return a.x < b.x ? [a, b] : [b, a];
    });
    ordered = [...farToNear(spans).map((i) => wallFaces[i]!), solid.faces[0]!];
  } else {
    ordered = solid.faces.filter(facing).sort((a, b) => depth(b.center) - depth(a.center));
  }

  const outline: Point2D[] = [];
  for (const f of solid.faces) {
    for (const c of f.corners) {
      outline.push(project(c));
    }
  }
  const ground = solid.footprint.map((p) => project(v3(p.x, p.y, 0)));
  const faces = ordered.map((f) => {
    const lit = 0.15 + 0.85 * Math.max(0, dot3(turned(f.normal), LIGHT));
    return {
      points: f.corners.map(project),
      lit: 1 - (1 - lit) * strength,
      hard: f.hard,
    };
  });
  return composePicture(outline, ground, faces);
}

// ---------- Memoized public API ----------

const pictureCache = new Map<RenderablePieceKind, PiecePicture>();
const renderDataCache = new Map<string, PieceRenderData>();

export function getPiecePicture(kind: RenderablePieceKind): PiecePicture {
  const cached = pictureCache.get(kind);
  if (cached) return cached;
  const picture =
    kind === 'Priest'
      ? buildPriestPicture()
      : buildSolidPicture(solidFor(kind), shadeStrength(kind));
  pictureCache.set(kind, picture);
  return picture;
}

function formatPoints(points: readonly Point2D[]): string {
  return points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
}

export function getPieceRenderData(
  kind: RenderablePieceKind,
  fillColor: string,
  outlineColor: string = PIECE_OUTLINE,
): PieceRenderData {
  const key = `${kind}|${fillColor}|${outlineColor}`;
  const cached = renderDataCache.get(key);
  if (cached) return cached;

  const picture = getPiecePicture(kind);
  const edgeColor = mixColor(outlineColor, fillColor, 0.7);

  const faces: PieceFaceData[] = picture.faces.map((face) => {
    const hardEdges: [number, number, number, number][] = [];
    const n = face.points.length;
    for (let i = 0; i < n; i++) {
      if (face.hard[i]) {
        const a = face.points[i]!;
        const b = face.points[(i + 1) % n]!;
        hardEdges.push([
          Number(a.x.toFixed(2)),
          Number(a.y.toFixed(2)),
          Number(b.x.toFixed(2)),
          Number(b.y.toFixed(2)),
        ]);
      }
    }
    return {
      points: formatPoints(face.points),
      fill: faceColor(fillColor, face.lit),
      hardEdges,
    };
  });

  const data: PieceRenderData = {
    width: picture.width,
    height: picture.height,
    viewBox: `0 0 ${picture.width} ${picture.height}`,
    bounds: picture.bounds,
    shadowPoints: picture.shadow ? formatPoints(picture.shadow) : null,
    faces,
    outlineWidth: PIECE_OUTLINE_WIDTH,
    edgeWidth: PIECE_EDGE_WIDTH,
    outlineColor,
    edgeColor,
  };
  renderDataCache.set(key, data);
  return data;
}
