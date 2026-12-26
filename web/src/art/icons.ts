import type { Track } from '@core/data/enums';
import {
  BOOKMARK_GOLD,
  faceColor,
  ICON_OUTLINE,
  ICON_WHITE,
  mixColor,
  POWER_PURPLE,
  TERRAIN_COLORS,
} from './palette';
import { getPiecePicture, PIECE_UNIT, PRIEST_HEIGHT, type RenderablePieceKind } from './pieces';

export type SvgShape =
  | {
      readonly kind: 'path';
      readonly d: string;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly strokeLinecap?: 'butt' | 'round' | 'square';
      readonly strokeLinejoin?: 'miter' | 'round' | 'bevel';
      readonly strokeDasharray?: string;
      readonly opacity?: number;
      readonly fillRule?: 'nonzero' | 'evenodd';
    }
  | {
      readonly kind: 'circle';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly opacity?: number;
    }
  | {
      readonly kind: 'ellipse';
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly opacity?: number;
      readonly transform?: string;
    }
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly rx?: number;
      readonly ry?: number;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly strokeDasharray?: string;
      readonly opacity?: number;
      readonly transform?: string;
    }
  | {
      readonly kind: 'polygon';
      readonly points: string;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly strokeLinejoin?: 'miter' | 'round' | 'bevel';
      readonly opacity?: number;
    }
  | {
      readonly kind: 'line';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly stroke: string;
      readonly strokeWidth?: number;
      readonly strokeLinecap?: 'butt' | 'round' | 'square';
      readonly opacity?: number;
    }
  | {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly content: string;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly fontSize?: number;
      readonly fontWeight?: string | number;
      readonly textAnchor?: 'start' | 'middle' | 'end';
      readonly dominantBaseline?: 'auto' | 'middle' | 'central';
    };

export const ICON_IDS = [
  'coin',
  'worker',
  'priest',
  'powerToken',
  'powerGain',
  'powerSpend',
  'points',
  'spade',
  'shipping',
  'key',
  'town',
  'threeHexTown',
  'actionOctagon',
  'actionOctagonUsed',
  'bookAction',
  'wideBook',
  'safe',
  'fireStep',
  'waterStep',
  'earthStep',
  'airStep',
  'anyCultStep',
  'everyCultStep',
  'onPass',
  'triggerArrow',
  'incomeHand',
  'whenDwelling',
  'whenTradingPost',
  'whenTemple',
  'whenSanctuary',
  'whenStronghold',
  'whenBigBuilding',
  'terraMystica',
  'scoringStrongholdSanctuary',
  'scoringDistance',
  'scoringClusters',
  'scoringEdge',
  'padlock',
  'undo',
  'redo',
  'bookmark',
  'bookmarkFilled',
  'map',
  'log',
  'pencil',
  'bin',
  'carpetFlight',
  'tunnel',
  'doubleAction',
  'sandstorm',
  'freeTradingPost',
  'shapeshift',
  'bridgeIcon',
  'lamp',
  'treasure',
  'lava',
  'rock',
  'flame',
  'network',
  'cultScoring',
] as const;

export type IconId = (typeof ICON_IDS)[number];

export interface IconOptions {
  readonly pieceColor?: string;
  readonly outlineColor?: string;
}

export interface IconSpec {
  readonly viewBox: string;
  readonly shapes: readonly SvgShape[];
}

// ---------- Geometry & formatting helpers ----------

const TAU = Math.PI * 2;
const OUT = ICON_OUTLINE;
const WHITE = ICON_WHITE;
const MAP_GREY = '#a1a8ae';
const MAP_RIVER = TERRAIN_COLORS.River;
const MAP_DESERT = TERRAIN_COLORS.Desert;
const MAP_MOUNTAIN = TERRAIN_COLORS.Mountain;
const MAP_VOLCANO = TERRAIN_COLORS.Volcano;
const ARROW_BLACK = '#1d1d1d';
const ARROW_EDGE = '#f3efe4';
const TOP_ICON_FILL = '#eef3f8';
const TOP_KEY_OUTLINE = '#16202b';

const CULT_PALETTE: Readonly<Record<Track, { ring: string; core: string; detail: string }>> = {
  Fire: { ring: '#a83a1f', core: '#e8772a', detail: '#f0a050' },
  Water: { ring: '#1f5aa6', core: '#3d8ad6', detail: '#9fd0ff' },
  Earth: { ring: '#5e3f1d', core: '#8c6436', detail: '#33220f' },
  Air: { ring: '#8193a6', core: '#c8d5e1', detail: '#f4f8fb' },
};

function n(v: number): string {
  return Number(v.toFixed(2)).toString();
}

function pts(coords: readonly (readonly [number, number])[]): string {
  return coords.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
}

function polar(angle: number, r: number, cx = 0, cy = 0): [number, number] {
  return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
}

function regularPoly(
  sides: number,
  r: number,
  startAngle: number,
  cx = 0,
  cy = 0,
  stretchX = 0,
): string {
  const list: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const [x, y] = polar(startAngle + (i * TAU) / sides, r, cx, cy);
    list.push([x + Math.sign(x - cx) * stretchX, y]);
  }
  return pts(list);
}

function hexPoly(cx: number, cy: number, r: number): string {
  return regularPoly(6, r, -Math.PI / 2, cx, cy);
}

function octagonPoly(r: number, cx = 0, cy = 0, stretchX = 0): string {
  return regularPoly(8, r, Math.PI / 8, cx, cy, stretchX);
}

function pushPiece(
  shapes: SvgShape[],
  kind: RenderablePieceKind,
  cx: number,
  cy: number,
  size: number,
  color: string,
  opts?: { unit?: number; outlineScale?: number; shadow?: boolean; outlineColor?: string },
): void {
  const picture = getPiecePicture(kind);
  const longest = Math.max(picture.bounds.width, picture.bounds.height);
  const scale =
    opts?.unit !== undefined
      ? opts.unit / PIECE_UNIT
      : kind === 'Priest'
        ? size / PRIEST_HEIGHT
        : size / longest;
  const extent = longest * scale;
  const outlineW = Math.max(1.5, extent * 0.04) * (opts?.outlineScale ?? 1);
  const outColor = opts?.outlineColor ?? OUT;
  const midX = picture.bounds.x + picture.bounds.width / 2;
  const midY = picture.bounds.y + picture.bounds.height / 2;

  const mapPt = (x: number, y: number): [number, number] => [
    cx + (x - midX) * scale,
    cy + (y - midY) * scale,
  ];

  if (opts?.shadow !== false) {
    const sx = 0.04 * extent;
    const sy = 0.03 * extent;
    shapes.push({
      kind: 'polygon',
      points: pts(
        picture.base.map((p) => {
          const [px, py] = mapPt(p.x, p.y);
          return [px + sx, py + sy] as const;
        }),
      ),
      fill: '#000000',
      opacity: 0.3,
    });
  }

  for (const face of picture.faces) {
    const polyPts = pts(face.points.map((p) => mapPt(p.x, p.y)));
    shapes.push({
      kind: 'polygon',
      points: polyPts,
      fill: outColor,
      stroke: outColor,
      strokeWidth: outlineW * 2,
      strokeLinejoin: 'round',
    });
  }

  const edgeColor = mixColor(outColor, color, 0.7);
  const creaseW = Math.max(0.8, outlineW * 0.38);
  for (const face of picture.faces) {
    const mapped = face.points.map((p) => mapPt(p.x, p.y));
    const fill = faceColor(color, face.lit);
    shapes.push({
      kind: 'polygon',
      points: pts(mapped),
      fill,
      stroke: fill,
      strokeWidth: 0.8,
      strokeLinejoin: 'round',
    });
    for (let i = 0; i < mapped.length; i++) {
      if (!face.hard[i]) continue;
      const a = mapped[i]!;
      const b = mapped[(i + 1) % mapped.length]!;
      shapes.push({
        kind: 'line',
        x1: a[0],
        y1: a[1],
        x2: b[0],
        y2: b[1],
        stroke: edgeColor,
        strokeWidth: creaseW,
        strokeLinecap: 'round',
      });
    }
  }
}

function pushCultDisc(shapes: SvgShape[], cx: number, cy: number, s: number, track: Track): void {
  const { ring, core, detail } = CULT_PALETTE[track];
  const r = s * 0.47;
  const rc = r * 0.68;
  const mid = (r + rc) / 2;
  const ow = Math.max(1.8, s * 0.04);

  shapes.push({ kind: 'circle', cx, cy, r, fill: ring });

  if (track === 'Fire') {
    const d = r * 0.09;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rot = (x: number, y: number): [number, number] => [
        cx + x * ca - y * sa,
        cy + x * sa + y * ca,
      ];
      const p0 = rot(mid - d, -d * 1.1);
      const p1 = rot(mid + d * 0.6, 0);
      const p2 = rot(mid - d, d * 1.1);
      shapes.push({
        kind: 'path',
        d: `M${n(p0[0])} ${n(p0[1])} L${n(p1[0])} ${n(p1[1])} L${n(p2[0])} ${n(p2[1])}`,
        fill: 'none',
        stroke: detail,
        strokeWidth: Math.max(1.2, r * 0.07),
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      });
    }
  } else if (track === 'Water' || track === 'Air') {
    const count = track === 'Water' ? 10 : 12;
    for (let i = 0; i < count; i++) {
      const [px, py] = polar((i * TAU) / count, mid, cx, cy);
      shapes.push({ kind: 'circle', cx: px, cy: py, r: r * 0.065, fill: detail });
    }
  } else {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const deg = (a * 180) / Math.PI;
      const [px, py] = polar(a, mid, cx, cy);
      shapes.push({
        kind: 'rect',
        x: px - r * 0.1,
        y: py - r * 0.06,
        width: r * 0.2,
        height: r * 0.12,
        fill: detail,
        transform: `rotate(${n(deg)} ${n(px)} ${n(py)})`,
      });
    }
  }

  shapes.push({
    kind: 'circle',
    cx,
    cy,
    r: rc,
    fill: core,
    stroke: '#000000',
    strokeWidth: ow * 0.55,
  });
  shapes.push({
    kind: 'circle',
    cx: cx - rc * 0.22,
    cy: cy - rc * 0.24,
    r: rc * 0.32,
    fill: '#ffffff',
    opacity: 0.22,
  });
  shapes.push({
    kind: 'circle',
    cx,
    cy,
    r,
    fill: 'none',
    stroke: OUT,
    strokeWidth: ow,
  });
}

function pushOctagon(shapes: SvgShape[], cx: number, cy: number, s: number, used: boolean): void {
  const r = s * 0.48;
  const ow = Math.max(2, s * 0.04);
  shapes.push({
    kind: 'polygon',
    points: octagonPoly(r, cx, cy),
    fill: used ? '#d8b64c' : '#f2a14a',
    stroke: OUT,
    strokeWidth: ow,
    strokeLinejoin: 'round',
  });
  shapes.push({
    kind: 'polygon',
    points: octagonPoly(r * 0.86, cx, cy),
    fill: 'none',
    stroke: used ? '#a5862d' : '#b26f2a',
    strokeWidth: ow * 0.6,
    strokeLinejoin: 'round',
  });
  if (used) {
    const d = s * 0.17;
    shapes.push({
      kind: 'path',
      d: `M${n(cx - d)} ${n(cy - d)} L${n(cx + d)} ${n(cy + d)} M${n(cx + d)} ${n(cy - d)} L${n(cx - d)} ${n(cy + d)}`,
      fill: 'none',
      stroke: '#1d1d1d',
      strokeWidth: s * 0.055,
      strokeLinecap: 'round',
    });
  }
}

function pushArcArrow(
  shapes: SvgShape[],
  cx: number,
  cy: number,
  r: number,
  from: number,
  to: number,
  fill: string,
  stroke: string,
  scale = 1,
): void {
  const s = 86;
  const w = s * 0.13 * scale;
  const headLen = s * 0.24 * scale;
  const headHalf = s * 0.15 * scale;
  const dir = to > from ? 1 : -1;
  const end = to - (dir * headLen) / r;
  const ro = r + w / 2;
  const ri = r - w / 2;
  const p = (a: number, rad: number): [number, number] => [
    cx + Math.cos(a) * rad,
    cy + Math.sin(a) * rad,
  ];
  const p0 = p(from, ro);
  const p1 = p(end, ro);
  const p2 = p(end, r + headHalf);
  const p3 = p(to, r);
  const p4 = p(end, r - headHalf);
  const p5 = p(end, ri);
  const p6 = p(from, ri);
  const sweepOut = dir > 0 ? 1 : 0;
  const sweepIn = dir > 0 ? 0 : 1;
  const large = Math.abs(end - from) > Math.PI ? 1 : 0;
  const d = [
    `M${n(p0[0])} ${n(p0[1])}`,
    `A${n(ro)} ${n(ro)} 0 ${large} ${sweepOut} ${n(p1[0])} ${n(p1[1])}`,
    `L${n(p2[0])} ${n(p2[1])} L${n(p3[0])} ${n(p3[1])} L${n(p4[0])} ${n(p4[1])}`,
    `L${n(p5[0])} ${n(p5[1])}`,
    `A${n(ri)} ${n(ri)} 0 ${large} ${sweepIn} ${n(p6[0])} ${n(p6[1])} Z`,
  ].join(' ');
  shapes.push({
    kind: 'path',
    d,
    fill,
    stroke,
    strokeWidth: 3.4,
    strokeLinejoin: 'round',
  });
}

function pushCurveArrow(
  shapes: SvgShape[],
  p0: readonly [number, number],
  c: readonly [number, number],
  p1: readonly [number, number],
  w = 7,
  headLen = 11,
  headHalf = 8,
  fill = ARROW_BLACK,
  stroke = ARROW_EDGE,
): void {
  const at = (t: number): [number, number] => {
    const u = 1 - t;
    return [
      u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0],
      u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1],
    ];
  };
  const tangent = (t: number): [number, number] => {
    const dx = 2 * (1 - t) * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0]);
    const dy = 2 * (1 - t) * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1]);
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  };

  let length = 0;
  let prev = at(0);
  for (let i = 1; i <= 24; i++) {
    const curr = at(i / 24);
    length += Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    prev = curr;
  }
  const tEnd = Math.max(0.1, 1 - headLen / Math.max(length, 1));
  const steps = 12;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (tEnd * i) / steps;
    const pt = at(t);
    const [tx, ty] = tangent(t);
    const ax = -ty * (w / 2);
    const ay = tx * (w / 2);
    left.push([pt[0] + ax, pt[1] + ay]);
    right.push([pt[0] - ax, pt[1] - ay]);
  }
  const base = at(tEnd);
  const [ex, ey] = tangent(tEnd);
  const sx = -ey * headHalf;
  const sy = ex * headHalf;
  const poly: [number, number][] = [
    ...left,
    [base[0] + sx, base[1] + sy],
    [p1[0], p1[1]],
    [base[0] - sx, base[1] - sy],
    ...right.reverse(),
  ];
  shapes.push({
    kind: 'polygon',
    points: pts(poly),
    fill,
    stroke,
    strokeWidth: 1.8,
    strokeLinejoin: 'round',
  });
}

function pushKey(shapes: SvgShape[], s: number): void {
  const gold = '#cfae55';
  const w = s * 0.09;
  const y = w / 2;
  const bx = -s * 0.3;
  const ro = s * 0.13 + y;
  const ri = s * 0.13 - y;
  const cos = Math.cos(-Math.PI / 4);
  const sin = Math.sin(-Math.PI / 4);
  const rot = (px: number, py: number): [number, number] => [
    px * cos - py * sin,
    px * sin + py * cos,
  ];
  const [bcx, bcy] = rot(bx, 0);

  const rawBody: readonly (readonly [number, number])[] = [
    [-s * 0.16, -y],
    [s * 0.46, -y],
    [s * 0.46, y + s * 0.13],
    [s * 0.4, y + s * 0.13],
    [s * 0.4, y + s * 0.05],
    [s * 0.31, y + s * 0.05],
    [s * 0.31, y + s * 0.1],
    [s * 0.25, y + s * 0.1],
    [s * 0.25, y],
    [-s * 0.16, y],
  ];
  const bodyPts: [number, number][] = rawBody.map(([px, py]) => rot(px, py));

  const ringD = [
    `M${n(bcx + ro)} ${n(bcy)}`,
    `A${n(ro)} ${n(ro)} 0 1 0 ${n(bcx - ro)} ${n(bcy)}`,
    `A${n(ro)} ${n(ro)} 0 1 0 ${n(bcx + ro)} ${n(bcy)} Z`,
    `M${n(bcx + ri)} ${n(bcy)}`,
    `A${n(ri)} ${n(ri)} 0 1 1 ${n(bcx - ri)} ${n(bcy)}`,
    `A${n(ri)} ${n(ri)} 0 1 1 ${n(bcx + ri)} ${n(bcy)} Z`,
  ].join(' ');

  const ow = Math.max(2, s * 0.04) * 2;
  shapes.push({
    kind: 'path',
    d: ringD,
    fill: 'none',
    stroke: OUT,
    strokeWidth: ow,
    strokeLinejoin: 'miter',
  });
  shapes.push({
    kind: 'polygon',
    points: pts(bodyPts),
    fill: 'none',
    stroke: OUT,
    strokeWidth: ow,
    strokeLinejoin: 'miter',
  });
  shapes.push({ kind: 'path', d: ringD, fill: gold, fillRule: 'evenodd' });
  shapes.push({ kind: 'polygon', points: pts(bodyPts), fill: gold });
}

function pushBookAction(shapes: SvgShape[], extraWidth: number): void {
  const s = 86;
  const e = s * extraWidth;
  const l = -s * 0.46 - e;
  const r = s * 0.46 + e;
  const t = -s * 0.43;
  const b = s * 0.39;
  const ow = 3.2;

  shapes.push({
    kind: 'rect',
    x: l + s * 0.03,
    y: t + s * 0.06,
    width: r - l - s * 0.05,
    height: b - t + s * 0.03,
    rx: 2.5,
    fill: '#ece2c6',
    stroke: OUT,
    strokeWidth: ow * 0.8,
  });
  shapes.push({
    kind: 'rect',
    x: l,
    y: t,
    width: r - l,
    height: b - t,
    rx: 3.5,
    fill: '#5c3822',
    stroke: OUT,
    strokeWidth: ow,
  });
  shapes.push({
    kind: 'rect',
    x: l + 4,
    y: t + 4,
    width: r - l - 8,
    height: b - t - 8,
    rx: 2,
    fill: 'none',
    stroke: '#d6aa70',
    strokeWidth: 1.4,
    strokeDasharray: '3 2',
    opacity: 0.6,
  });

  const c = s * 0.12;
  const corners: readonly (readonly [number, number, number, number])[] = [
    [l, t, 1, 1],
    [r, t, -1, 1],
    [r, b, -1, -1],
    [l, b, 1, -1],
  ];
  for (const [x, y, dx, dy] of corners) {
    shapes.push({
      kind: 'polygon',
      points: pts([
        [x, y],
        [x + dx * c, y],
        [x, y + dy * c],
      ]),
      fill: '#d9b452',
      stroke: OUT,
      strokeWidth: ow * 0.6,
    });
  }

  shapes.push({
    kind: 'polygon',
    points: octagonPoly(s * 0.36, 0, 0, e),
    fill: '#d4a16e',
    stroke: '#2b190d',
    strokeWidth: ow * 0.8,
    strokeLinejoin: 'round',
  });
}

function pushWhenBuilt(
  shapes: SvgShape[],
  building: RenderablePieceKind | null,
  pieceColor?: string,
): void {
  const s = 86;
  const u = s * 0.3;
  pushPiece(shapes, 'Plate', s * 0.02, s * 0.34, 0, pieceColor ?? '#e3d3a5', {
    unit: s * 0.62,
    shadow: false,
  });
  pushCurveArrow(
    shapes,
    [-s * 0.04, -s * 0.06],
    [s * 0.04, s * 0.1],
    [s * 0.05, s * 0.3],
    9,
    14,
    10,
  );
  if (building === null) {
    pushPiece(shapes, 'Sanctuary', s * 0.08, -s * 0.2, 0, pieceColor ?? WHITE, {
      unit: u * 0.72,
      shadow: false,
    });
    pushPiece(shapes, 'Stronghold', -s * 0.12, -s * 0.08, 0, pieceColor ?? WHITE, {
      unit: u * 0.72,
      shadow: false,
    });
    return;
  }
  const yByKind: Partial<Record<RenderablePieceKind, number>> = {
    Dwelling: -0.11,
    TradingPost: -0.15,
    Temple: -0.1,
    Sanctuary: -0.2,
    Stronghold: -0.21,
  };
  pushPiece(shapes, building, -s * 0.06, (yByKind[building] ?? -0.14) * s, 0, pieceColor ?? WHITE, {
    unit: u,
    shadow: false,
  });
}

function pushHexGrid(
  shapes: SvgShape[],
  cells: readonly (readonly [number, number, string | null, RenderablePieceKind | null])[],
  scale = 0.94,
  buildingColor = WHITE,
): { place: (c: number, r: number) => [number, number]; radius: number } {
  const s = 86;
  const sqrt3 = Math.sqrt(3);
  const raw = (c: number, r: number): [number, number] => [sqrt3 * (c + 0.5 * (r & 1)), 1.5 * r];
  const ptsList = cells.map(([c, r]) => raw(c, r));
  const minX = Math.min(...ptsList.map((p) => p[0]));
  const maxX = Math.max(...ptsList.map((p) => p[0]));
  const minY = Math.min(...ptsList.map((p) => p[1]));
  const maxY = Math.max(...ptsList.map((p) => p[1]));
  const radius = (s * scale) / Math.max(maxX - minX + sqrt3, maxY - minY + 2);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const place = (c: number, r: number): [number, number] => {
    const [x, y] = raw(c, r);
    return [(x - midX) * radius, (y - midY) * radius];
  };
  const line = Math.max(1.4, radius * 0.09);

  for (const [c, r, fill] of cells) {
    if (fill === null) {
      const [x, y] = place(c, r);
      shapes.push({ kind: 'polygon', points: hexPoly(x, y, radius + 0.5), fill: MAP_RIVER });
    }
  }
  for (const [c, r, fill] of cells) {
    if (fill !== null) {
      const [x, y] = place(c, r);
      shapes.push({
        kind: 'polygon',
        points: hexPoly(x, y, radius * 0.97),
        fill,
        stroke: OUT,
        strokeWidth: line,
        strokeLinejoin: 'round',
      });
    }
  }
  for (const [c, r, , kind] of cells) {
    if (kind !== null) {
      const [x, y] = place(c, r);
      const big = kind === 'Stronghold' || kind === 'Sanctuary';
      pushPiece(shapes, kind, x, y, 0, buildingColor, {
        unit: radius * (big ? 0.58 : 0.68),
        shadow: false,
      });
    }
  }
  return { place, radius };
}

function pushTopKeyIcon(
  shapes: SvgShape[],
  kind: 'undo' | 'redo' | 'bookmark' | 'bookmarkFilled' | 'map' | 'log' | 'pencil' | 'bin',
): void {
  const s = 76;
  const lw = 5.5;
  if (kind === 'undo' || kind === 'redo') {
    const d = kind === 'undo' ? -1 : 1;
    const poly = pts([
      [d * 0.38 * s, 0],
      [-d * 0.28 * s, -0.4 * s],
      [-d * 0.28 * s, 0.4 * s],
    ]);
    shapes.push({
      kind: 'polygon',
      points: poly,
      fill: TOP_ICON_FILL,
      stroke: TOP_KEY_OUTLINE,
      strokeWidth: lw,
      strokeLinejoin: 'round',
    });
    return;
  }
  if (kind === 'bookmark' || kind === 'bookmarkFilled') {
    const poly = pts([
      [-0.28 * s, -0.45 * s],
      [0.28 * s, -0.45 * s],
      [0.28 * s, 0.45 * s],
      [0, 0.2 * s],
      [-0.28 * s, 0.45 * s],
    ]);
    shapes.push({
      kind: 'polygon',
      points: poly,
      fill: kind === 'bookmarkFilled' ? BOOKMARK_GOLD : 'none',
      stroke: kind === 'bookmarkFilled' ? TOP_KEY_OUTLINE : TOP_ICON_FILL,
      strokeWidth: lw,
      strokeLinejoin: 'round',
    });
    return;
  }
  if (kind === 'map') {
    const poly = pts([
      [-0.45 * s, -0.32 * s],
      [-0.15 * s, -0.42 * s],
      [0.15 * s, -0.32 * s],
      [0.45 * s, -0.42 * s],
      [0.45 * s, 0.32 * s],
      [0.15 * s, 0.42 * s],
      [-0.15 * s, 0.32 * s],
      [-0.45 * s, 0.42 * s],
    ]);
    shapes.push({
      kind: 'polygon',
      points: poly,
      fill: TOP_ICON_FILL,
      stroke: TOP_KEY_OUTLINE,
      strokeWidth: lw,
      strokeLinejoin: 'round',
    });
    shapes.push({
      kind: 'line',
      x1: -0.15 * s,
      y1: -0.42 * s,
      x2: -0.15 * s,
      y2: 0.32 * s,
      stroke: TOP_KEY_OUTLINE,
      strokeWidth: 4,
      strokeLinecap: 'round',
    });
    shapes.push({
      kind: 'line',
      x1: 0.15 * s,
      y1: -0.32 * s,
      x2: 0.15 * s,
      y2: 0.42 * s,
      stroke: TOP_KEY_OUTLINE,
      strokeWidth: 4,
      strokeLinecap: 'round',
    });
    return;
  }
  if (kind === 'log') {
    shapes.push({
      kind: 'rect',
      x: -0.34 * s,
      y: -0.44 * s,
      width: 0.68 * s,
      height: 0.88 * s,
      rx: 0.08 * s,
      fill: TOP_ICON_FILL,
      stroke: TOP_KEY_OUTLINE,
      strokeWidth: lw,
    });
    for (const v of [-0.24, -0.08, 0.08, 0.24]) {
      shapes.push({
        kind: 'line',
        x1: -0.2 * s,
        y1: v * s,
        x2: 0.2 * s,
        y2: v * s,
        stroke: TOP_KEY_OUTLINE,
        strokeWidth: 4.5,
        strokeLinecap: 'round',
      });
    }
    return;
  }
  if (kind === 'pencil') {
    const cos = Math.cos(-Math.PI / 4);
    const sin = Math.sin(-Math.PI / 4);
    const rot = (x: number, y: number): [number, number] => [x * cos - y * sin, x * sin + y * cos];
    const w = s * 0.13;
    const rawBody: readonly (readonly [number, number])[] = [
      [-s * 0.32, -w],
      [s * 0.22, -w],
      [s * 0.45, 0],
      [s * 0.22, w],
      [-s * 0.32, w],
    ];
    const body = pts(rawBody.map(([x, y]) => rot(x, y)));
    const rawTip: readonly (readonly [number, number])[] = [
      [s * 0.45, 0],
      [s * 0.34, -w * 0.45],
      [s * 0.34, w * 0.45],
    ];
    const tip = pts(rawTip.map(([x, y]) => rot(x, y)));
    shapes.push({
      kind: 'polygon',
      points: body,
      fill: TOP_ICON_FILL,
      stroke: TOP_KEY_OUTLINE,
      strokeWidth: lw,
      strokeLinejoin: 'round',
    });
    shapes.push({ kind: 'polygon', points: tip, fill: TOP_KEY_OUTLINE });
    return;
  }
  // bin
  shapes.push({
    kind: 'rect',
    x: -0.14 * s,
    y: -0.46 * s,
    width: 0.28 * s,
    height: 0.12 * s,
    rx: 3,
    fill: TOP_ICON_FILL,
    stroke: TOP_KEY_OUTLINE,
    strokeWidth: lw * 0.8,
  });
  shapes.push({
    kind: 'rect',
    x: -0.4 * s,
    y: -0.35 * s,
    width: 0.8 * s,
    height: 0.11 * s,
    rx: 3,
    fill: TOP_ICON_FILL,
    stroke: TOP_KEY_OUTLINE,
    strokeWidth: lw * 0.8,
  });
  shapes.push({
    kind: 'polygon',
    points: pts([
      [-0.3 * s, -0.22 * s],
      [0.3 * s, -0.22 * s],
      [0.24 * s, 0.42 * s],
      [-0.24 * s, 0.42 * s],
    ]),
    fill: TOP_ICON_FILL,
    stroke: TOP_KEY_OUTLINE,
    strokeWidth: lw * 0.9,
    strokeLinejoin: 'round',
  });
  shapes.push({
    kind: 'line',
    x1: -0.1 * s,
    y1: -0.1 * s,
    x2: -0.09 * s,
    y2: 0.3 * s,
    stroke: TOP_KEY_OUTLINE,
    strokeWidth: 4.5,
    strokeLinecap: 'round',
  });
  shapes.push({
    kind: 'line',
    x1: 0.1 * s,
    y1: -0.1 * s,
    x2: 0.09 * s,
    y2: 0.3 * s,
    stroke: TOP_KEY_OUTLINE,
    strokeWidth: 4.5,
    strokeLinecap: 'round',
  });
}

// ---------- Main icon spec factory ----------

const specCache = new Map<string, IconSpec>();

export function getIconSpec(id: IconId, options?: IconOptions): IconSpec {
  const key = `${id}|${options?.pieceColor ?? ''}|${options?.outlineColor ?? ''}`;
  const cached = specCache.get(key);
  if (cached) return cached;

  const spec = buildIconSpec(id, options);
  specCache.set(key, spec);
  return spec;
}

function buildIconSpec(id: IconId, options?: IconOptions): IconSpec {
  const shapes: SvgShape[] = [];
  const s = 86;
  const pieceColor = options?.pieceColor;
  const outColor = options?.outlineColor ?? OUT;

  switch (id) {
    case 'coin': {
      const r = s * 0.44;
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: 0,
        r,
        fill: '#b8852c',
        stroke: OUT,
        strokeWidth: 3.4,
      });
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: 0,
        r: r * 0.82,
        fill: '#ecc15e',
        stroke: '#8a5f1c',
        strokeWidth: 1.8,
      });
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        shapes.push({
          kind: 'polygon',
          points: pts([polar(a - 0.11, r * 0.42), polar(a, r * 0.72), polar(a + 0.11, r * 0.42)]),
          fill: '#c48b2c',
        });
      }
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: 0,
        r: r * 0.38,
        fill: '#f6d36a',
        stroke: '#8a5f1c',
        strokeWidth: 1.8,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'worker': {
      pushPiece(shapes, 'Worker', 0, 0, s * 0.82, pieceColor ?? '#f3f3f1', {
        outlineScale: 2,
        outlineColor: outColor,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'priest': {
      pushPiece(shapes, 'Priest', 0, 0, s * 0.82, pieceColor ?? WHITE, {
        outlineScale: 2,
        outlineColor: outColor,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'powerToken': {
      pushPiece(shapes, 'PowerToken', 0, 0, s * 0.9, POWER_PURPLE, { outlineColor: outColor });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'powerGain': {
      pushPiece(shapes, 'PowerToken', 0, 12, s * 0.72, POWER_PURPLE, { outlineColor: outColor });
      pushArcArrow(shapes, 0, -14, s * 0.4, Math.PI, Math.PI * 1.98, '#d9dedb', OUT, 1.1);
      return { viewBox: '-50 -65 100 130', shapes };
    }

    case 'powerSpend': {
      pushPiece(shapes, 'PowerToken', 0, 12, s * 0.72, POWER_PURPLE, { outlineColor: outColor });
      pushArcArrow(shapes, 0, -14, s * 0.4, Math.PI * 2, Math.PI * 1.02, '#27302f', '#e9ece9', 1.1);
      return { viewBox: '-50 -65 100 130', shapes };
    }

    case 'points': {
      const h = s * 0.44;
      shapes.push({
        kind: 'rect',
        x: -h,
        y: -h,
        width: 2 * h,
        height: 2 * h,
        rx: 4.5,
        fill: '#a86e34',
        stroke: OUT,
        strokeWidth: 3.4,
      });
      shapes.push({
        kind: 'rect',
        x: -h * 0.84,
        y: -h * 0.84,
        width: h * 1.68,
        height: h * 1.68,
        fill: 'none',
        stroke: '#ffe1b4',
        strokeWidth: 1.8,
        opacity: 0.4,
      });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        shapes.push({
          kind: 'polygon',
          points: pts([polar(a - 0.12, h * 0.18), polar(a, h * 0.56), polar(a + 0.12, h * 0.18)]),
          fill: '#f4cf6a',
        });
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const a = Math.PI / 2 + side * (0.42 + i * 0.36);
          const [lx, ly] = polar(a, h * 0.72);
          const deg = ((a + (side * Math.PI) / 2 - side * 0.5) * 180) / Math.PI;
          shapes.push({
            kind: 'ellipse',
            cx: lx,
            cy: ly,
            rx: h * 0.17,
            ry: h * 0.07,
            fill: '#4a5866',
            stroke: '#1e252c',
            strokeWidth: 1.2,
            transform: `rotate(${n(deg)} ${n(lx)} ${n(ly)})`,
          });
        }
      }
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'spade': {
      const cos = Math.cos(-Math.PI / 4);
      const sin = Math.sin(-Math.PI / 4);
      const rot = (x: number, y: number): [number, number] => [
        x * cos - (y + 5) * sin,
        x * sin + (y + 5) * cos,
      ];
      const g0 = rot(-8, -46);
      const g1 = rot(8, -46);
      const s0 = rot(0, -46);
      const s1 = rot(0, 2);
      shapes.push({
        kind: 'line',
        x1: g0[0],
        y1: g0[1],
        x2: g1[0],
        y2: g1[1],
        stroke: OUT,
        strokeWidth: 12,
        strokeLinecap: 'round',
      });
      shapes.push({
        kind: 'line',
        x1: g0[0],
        y1: g0[1],
        x2: g1[0],
        y2: g1[1],
        stroke: '#8b5a2b',
        strokeWidth: 6,
        strokeLinecap: 'round',
      });
      shapes.push({
        kind: 'line',
        x1: s0[0],
        y1: s0[1],
        x2: s1[0],
        y2: s1[1],
        stroke: OUT,
        strokeWidth: 12,
        strokeLinecap: 'butt',
      });
      shapes.push({
        kind: 'line',
        x1: s0[0],
        y1: s0[1],
        x2: s1[0],
        y2: s1[1],
        stroke: '#8b5a2b',
        strokeWidth: 6,
        strokeLinecap: 'butt',
      });
      const b0 = rot(-16, 2);
      const b1 = rot(16, 2);
      const b2 = rot(17, 21);
      const b3 = rot(10, 33);
      const b4 = rot(0, 41);
      const b5 = rot(-10, 33);
      const b6 = rot(-17, 21);
      shapes.push({
        kind: 'path',
        d: `M${n(b0[0])} ${n(b0[1])} L${n(b1[0])} ${n(b1[1])} C${n(b2[0])} ${n(b2[1])} ${n(b3[0])} ${n(b3[1])} ${n(b4[0])} ${n(b4[1])} C${n(b5[0])} ${n(b5[1])} ${n(b6[0])} ${n(b6[1])} ${n(b0[0])} ${n(b0[1])} Z`,
        fill: '#bfc7d0',
        stroke: OUT,
        strokeWidth: 3.4,
        strokeLinejoin: 'round',
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'shipping': {
      shapes.push({
        kind: 'line',
        x1: -2,
        y1: 18,
        x2: -2,
        y2: -40,
        stroke: OUT,
        strokeWidth: 9,
      });
      shapes.push({
        kind: 'line',
        x1: -2,
        y1: 18,
        x2: -2,
        y2: -40,
        stroke: '#5a3d24',
        strokeWidth: 3.5,
      });
      shapes.push({
        kind: 'path',
        d: 'M-22 -33 L19 -33 Q24 -10 19 7 L-22 7 Q-17 -13 -22 -33 Z',
        fill: '#ece6d6',
        stroke: OUT,
        strokeWidth: 3.2,
        strokeLinejoin: 'round',
      });
      shapes.push({
        kind: 'path',
        d: 'M-36 10 L26 10 Q36 7 40 -5 Q38 21 22 28 L-26 28 Q-34 21 -36 10 Z',
        fill: '#6e4a2c',
        stroke: OUT,
        strokeWidth: 3.2,
        strokeLinejoin: 'round',
      });
      shapes.push({
        kind: 'path',
        d: 'M-42 26 Q-36 21 -30 26 Q-24 31 -18 26 Q-12 21 -6 26 Q0 31 6 26 Q12 21 18 26 Q24 31 30 26 Q36 21 42 26 L42 38 L-42 38 Z',
        fill: '#6fb1dd',
        stroke: OUT,
        strokeWidth: 3.2,
        strokeLinejoin: 'round',
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'key': {
      pushKey(shapes, s * 0.8);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'town': {
      pushHexGrid(shapes, [
        [0, 0, MAP_GREY, 'Dwelling'],
        [1, 0, null, null],
        [0, 1, null, null],
        [1, 1, MAP_GREY, 'TradingPost'],
        [1, 2, MAP_GREY, 'TradingPost'],
        [1, 3, MAP_GREY, 'Dwelling'],
      ]);
      pushKey(shapes, s * 0.56);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'threeHexTown': {
      const r = 42;
      shapes.push({
        kind: 'polygon',
        points: hexPoly(0, 0, r),
        fill: '#d2ae54',
        stroke: '#4e3a12',
        strokeWidth: 2,
      });
      shapes.push({
        kind: 'polygon',
        points: hexPoly(0, 0, r * 0.76),
        fill: '#8e979e',
        stroke: '#4e3a12',
        strokeWidth: 1.8,
      });
      const step = 13.5;
      const tileR = 11.5;
      const centers: readonly (readonly [number, number])[] = [
        [0, -step],
        [(-step * Math.sqrt(3)) / 2, step / 2],
        [(step * Math.sqrt(3)) / 2, step / 2],
      ];
      for (const [hx, hy] of centers) {
        shapes.push({
          kind: 'polygon',
          points: hexPoly(hx, hy, tileR),
          fill: '#b89440',
          stroke: OUT,
          strokeWidth: 2,
        });
      }
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'actionOctagon': {
      pushOctagon(shapes, 0, 0, s, false);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'actionOctagonUsed': {
      pushOctagon(shapes, 0, 0, s, true);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'bookAction': {
      pushBookAction(shapes, 0);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'wideBook': {
      pushBookAction(shapes, 0.32);
      return { viewBox: '-80 -50 160 100', shapes };
    }

    case 'safe': {
      const l = -72;
      const r = 72;
      const t = -36;
      const b = 30;
      for (const fx of [-58, 52]) {
        shapes.push({
          kind: 'rect',
          x: fx,
          y: b - 2,
          width: 7,
          height: 7,
          rx: 1.5,
          fill: '#4a5056',
          stroke: OUT,
          strokeWidth: 2.2,
        });
      }
      shapes.push({
        kind: 'rect',
        x: l,
        y: t,
        width: r - l,
        height: b - t,
        rx: 4.5,
        fill: '#9aa3aa',
        stroke: OUT,
        strokeWidth: 3.4,
      });
      shapes.push({
        kind: 'rect',
        x: l + 7,
        y: t + 7,
        width: r - l - 14,
        height: b - t - 14,
        rx: 2.5,
        fill: 'none',
        stroke: '#4e555b',
        strokeWidth: 2,
      });
      shapes.push({
        kind: 'circle',
        cx: -3,
        cy: -3,
        r: 13,
        fill: '#c8d0d6',
        stroke: OUT,
        strokeWidth: 2.4,
        opacity: 0.25,
      });
      shapes.push({
        kind: 'line',
        x1: 19,
        y1: -11,
        x2: 19,
        y2: 4,
        stroke: '#d9b45a',
        strokeWidth: 4.5,
        strokeLinecap: 'round',
        opacity: 0.25,
      });
      return { viewBox: '-86 -50 172 100', shapes };
    }

    case 'fireStep':
      pushCultDisc(shapes, 0, 0, s, 'Fire');
      return { viewBox: '-50 -50 100 100', shapes };

    case 'waterStep':
      pushCultDisc(shapes, 0, 0, s, 'Water');
      return { viewBox: '-50 -50 100 100', shapes };

    case 'earthStep':
      pushCultDisc(shapes, 0, 0, s, 'Earth');
      return { viewBox: '-50 -50 100 100', shapes };

    case 'airStep':
      pushCultDisc(shapes, 0, 0, s, 'Air');
      return { viewBox: '-50 -50 100 100', shapes };

    case 'anyCultStep': {
      const r = s * 0.47;
      const quarters: readonly (readonly [Track, number, number])[] = [
        ['Fire', Math.PI, Math.PI * 1.5],
        ['Air', Math.PI * 1.5, TAU],
        ['Earth', 0, Math.PI * 0.5],
        ['Water', Math.PI * 0.5, Math.PI],
      ];
      for (const [track, a0, a1] of quarters) {
        const p0 = polar(a0, r);
        const p1 = polar(a1, r);
        shapes.push({
          kind: 'path',
          d: `M0 0 L${n(p0[0])} ${n(p0[1])} A${n(r)} ${n(r)} 0 0 1 ${n(p1[0])} ${n(p1[1])} Z`,
          fill: CULT_PALETTE[track].core,
        });
      }
      shapes.push({ kind: 'line', x1: -r, y1: 0, x2: r, y2: 0, stroke: OUT, strokeWidth: 2 });
      shapes.push({ kind: 'line', x1: 0, y1: -r, x2: 0, y2: r, stroke: OUT, strokeWidth: 2 });
      shapes.push({ kind: 'circle', cx: 0, cy: 0, r, fill: 'none', stroke: OUT, strokeWidth: 3.4 });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'everyCultStep': {
      const discs: readonly (readonly [Track, number, number])[] = [
        ['Air', 0, -0.2],
        ['Fire', -0.25, 0.02],
        ['Earth', 0.25, 0.02],
        ['Water', 0, 0.22],
      ];
      for (const [track, x, y] of discs) {
        pushCultDisc(shapes, x * s, y * s, s * 0.52, track);
      }
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'onPass': {
      for (const x of [-21, -7]) {
        shapes.push({
          kind: 'rect',
          x: x - 7,
          y: -26,
          width: 14,
          height: 54,
          rx: 4,
          fill: '#e3cf96',
          stroke: OUT,
          strokeWidth: 3.2,
        });
        shapes.push({
          kind: 'ellipse',
          cx: x,
          cy: -22,
          rx: 7,
          ry: 4,
          fill: '#f4e9c3',
          stroke: OUT,
          strokeWidth: 2.2,
        });
      }
      shapes.push({ kind: 'line', x1: -30, y1: 4, x2: 2, y2: 4, stroke: OUT, strokeWidth: 9 });
      shapes.push({
        kind: 'line',
        x1: -30,
        y1: 4,
        x2: 2,
        y2: 4,
        stroke: '#9b3b22',
        strokeWidth: 4.5,
      });
      shapes.push({
        kind: 'circle',
        cx: -14,
        cy: 4,
        r: 4,
        fill: '#e2b84a',
        stroke: OUT,
        strokeWidth: 2.2,
      });
      for (const y of [-9, 10]) {
        shapes.push({
          kind: 'circle',
          cx: 14,
          cy: y,
          r: 4.8,
          fill: '#2a2a2a',
          stroke: '#f3efe4',
          strokeWidth: 2,
        });
      }
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'triggerArrow': {
      shapes.push({
        kind: 'path',
        d: 'M-24 -22 Q-10 -7 -3 -7 L-3 -22 L24 0 L-3 22 L-3 7 Q-10 7 -24 22 Z',
        fill: '#8a8f8b',
        stroke: OUT,
        strokeWidth: 3.4,
        strokeLinejoin: 'round',
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'incomeHand': {
      shapes.push({
        kind: 'path',
        d: 'M-56 22 L-58 14 L-56 6 L-51 0 L-38 -3 L-18 -14 L-8 -15 L10 -13 L23 -14 L38 -24 L48 -28 L55 -27 L58 -22 L32 3 L10 22 Z',
        fill: '#e6c58a',
        stroke: OUT,
        strokeWidth: 3,
        strokeLinejoin: 'round',
      });
      shapes.push({
        kind: 'path',
        d: 'M-4 8 L22 1 L32 -4 L36 -11 L50 -23',
        fill: 'none',
        stroke: '#5f3e1e',
        strokeWidth: 2,
        strokeLinecap: 'round',
      });
      return { viewBox: '-68 -34 136 68', shapes };
    }

    case 'whenDwelling':
      pushWhenBuilt(shapes, 'Dwelling', pieceColor);
      return { viewBox: '-50 -50 100 100', shapes };

    case 'whenTradingPost':
      pushWhenBuilt(shapes, 'TradingPost', pieceColor);
      return { viewBox: '-50 -50 100 100', shapes };

    case 'whenTemple':
      pushWhenBuilt(shapes, 'Temple', pieceColor);
      return { viewBox: '-50 -50 100 100', shapes };

    case 'whenSanctuary':
      pushWhenBuilt(shapes, 'Sanctuary', pieceColor);
      return { viewBox: '-50 -50 100 100', shapes };

    case 'whenStronghold':
      pushWhenBuilt(shapes, 'Stronghold', pieceColor);
      return { viewBox: '-50 -50 100 100', shapes };

    case 'whenBigBuilding':
      pushWhenBuilt(shapes, null, pieceColor);
      return { viewBox: '-50 -50 100 100', shapes };

    case 'terraMystica': {
      const gold = '#d9b452';
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const reach = i % 4 === 2 ? 17.2 : 14.2;
        const p0 = polar(a, 10.7);
        const p1 = polar(a, reach);
        shapes.push({
          kind: 'line',
          x1: p0[0],
          y1: p0[1],
          x2: p1[0],
          y2: p1[1],
          stroke: OUT,
          strokeWidth: 4.2,
          strokeLinecap: 'round',
        });
        shapes.push({
          kind: 'line',
          x1: p0[0],
          y1: p0[1],
          x2: p1[0],
          y2: p1[1],
          stroke: gold,
          strokeWidth: 2.2,
          strokeLinecap: 'round',
        });
      }
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: 0,
        r: 7.5,
        fill: '#4c647d',
        stroke: gold,
        strokeWidth: 2.8,
      });
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: -18.5,
        r: 3.6,
        fill: gold,
        stroke: OUT,
        strokeWidth: 1.4,
      });
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: 17.6,
        r: 2.2,
        fill: 'none',
        stroke: gold,
        strokeWidth: 1.8,
      });
      shapes.push({
        kind: 'path',
        d: 'M-35 -12 A13 13 0 1 0 -35 12 A10.5 10.5 0 1 1 -35 -12 Z',
        fill: '#e3c063',
        stroke: OUT,
        strokeWidth: 1.4,
      });
      shapes.push({
        kind: 'path',
        d: 'M35 -12 A13 13 0 1 1 35 12 A10.5 10.5 0 1 0 35 -12 Z',
        fill: '#e3c063',
        stroke: OUT,
        strokeWidth: 1.4,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'scoringStrongholdSanctuary': {
      for (const [cx, cy, r] of [
        [10, -28, 12],
        [-3, -10, 9.5],
        [-13, 0, 9.5],
        [-3, 10, 9.5],
        [10, 28, 12],
      ] as const) {
        shapes.push({
          kind: 'polygon',
          points: hexPoly(cx, cy, r),
          fill: MAP_GREY,
          stroke: OUT,
          strokeWidth: 2,
        });
      }
      shapes.push({
        kind: 'path',
        d: 'M-22 0 Q-17 -5 -13 0 Q-9 5 -4 0',
        fill: 'none',
        stroke: OUT,
        strokeWidth: 2.6,
      });
      pushPiece(shapes, 'Sanctuary', 10, -28, 0, WHITE, { unit: 7.5, shadow: false });
      pushPiece(shapes, 'Stronghold', 10, 28, 0, WHITE, { unit: 7.5, shadow: false });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'scoringDistance': {
      for (const [cx, cy, r] of [
        [12, -27, 10],
        [-2, -10, 9],
        [-12, 0, 9],
        [-2, 10, 9],
        [12, 27, 10],
      ] as const) {
        shapes.push({
          kind: 'polygon',
          points: hexPoly(cx, cy, r),
          fill: MAP_GREY,
          stroke: OUT,
          strokeWidth: 2,
        });
      }
      shapes.push({
        kind: 'path',
        d: 'M-21 0 Q-16 -5 -12 0 Q-8 5 -3 0',
        fill: 'none',
        stroke: OUT,
        strokeWidth: 2.4,
      });
      pushPiece(shapes, 'Dwelling', 10, -27, 0, WHITE, { unit: 8, shadow: false });
      pushPiece(shapes, 'TradingPost', 10, 27, 0, WHITE, { unit: 8, shadow: false });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'scoringClusters': {
      const cells: readonly (readonly [number, number, RenderablePieceKind])[] = [
        [-4, -30, 'TradingPost'],
        [14, -30, 'Dwelling'],
        [-22, 0, 'Dwelling'],
        [15, -4, 'Stronghold'],
        [24, 12, 'TradingPost'],
        [15, 28, 'Temple'],
      ];
      for (const [cx, cy] of cells) {
        shapes.push({
          kind: 'polygon',
          points: hexPoly(cx, cy, 10.2),
          fill: MAP_GREY,
          stroke: OUT,
          strokeWidth: 2,
        });
      }
      for (const [cx, cy, kind] of cells) {
        pushPiece(shapes, kind, cx, cy, 0, WHITE, { unit: 6.5, shadow: false });
      }
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'scoringEdge': {
      const r = 5.6;
      const step = Math.sqrt(3) * r;
      for (let k = 0; k < 6; k++) {
        const x = 31 - step / 2 - k * step;
        shapes.push({
          kind: 'polygon',
          points: hexPoly(x, -33, r),
          fill: MAP_GREY,
          stroke: OUT,
          strokeWidth: 1.5,
        });
        shapes.push({
          kind: 'polygon',
          points: hexPoly(x, 33, r),
          fill: MAP_GREY,
          stroke: OUT,
          strokeWidth: 1.5,
        });
      }
      for (let row = 1; row <= 6; row++) {
        const y = -33 + row * 1.5 * r;
        const x = 31 - (row % 2 === 1 ? 0 : step / 2);
        shapes.push({
          kind: 'polygon',
          points: hexPoly(x, y, r),
          fill: MAP_GREY,
          stroke: OUT,
          strokeWidth: 1.5,
        });
      }
      pushPiece(shapes, 'Stronghold', 2, -8, 0, WHITE, { unit: 10, shadow: false });
      pushPiece(shapes, 'TradingPost', -6, 2, 0, WHITE, { unit: 10, shadow: false });
      pushPiece(shapes, 'Dwelling', -14, 12, 0, WHITE, { unit: 10, shadow: false });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'padlock': {
      shapes.push({
        kind: 'path',
        d: 'M-18 6 L-18 -14 A18 18 0 0 1 18 -14 L18 6',
        fill: 'none',
        stroke: OUT,
        strokeWidth: 16,
      });
      shapes.push({
        kind: 'path',
        d: 'M-18 6 L-18 -14 A18 18 0 0 1 18 -14 L18 6',
        fill: 'none',
        stroke: '#c3cad1',
        strokeWidth: 9,
      });
      shapes.push({
        kind: 'rect',
        x: -31,
        y: -4,
        width: 62,
        height: 44,
        rx: 7,
        fill: '#e3be60',
        stroke: OUT,
        strokeWidth: 5,
      });
      shapes.push({ kind: 'circle', cx: 0, cy: 14, r: 5.5, fill: '#3a2a10' });
      shapes.push({
        kind: 'polygon',
        points: pts([
          [-3, 16],
          [3, 16],
          [4.5, 31],
          [-4.5, 31],
        ]),
        fill: '#3a2a10',
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'undo':
    case 'redo':
    case 'bookmark':
    case 'bookmarkFilled':
    case 'map':
    case 'log':
    case 'pencil':
    case 'bin':
      pushTopKeyIcon(shapes, id);
      return { viewBox: '-50 -50 100 100', shapes };

    case 'carpetFlight': {
      shapes.push({
        kind: 'path',
        d: 'M-30 10 C-10 5 8 14 34 8 L40 23 C14 29 -5 21 -33 27 Z',
        fill: '#b8382f',
        stroke: OUT,
        strokeWidth: 3.2,
        strokeLinejoin: 'round',
      });
      shapes.push({
        kind: 'ellipse',
        cx: 2,
        cy: 10,
        rx: 20,
        ry: 6,
        fill: '#c9d0d6',
        stroke: OUT,
        strokeWidth: 2.6,
      });
      shapes.push({
        kind: 'polygon',
        points: pts([
          [-7, 10],
          [11, 10],
          [9, -10],
          [-5, -10],
        ]),
        fill: WHITE,
        stroke: OUT,
        strokeWidth: 2.8,
      });
      shapes.push({
        kind: 'circle',
        cx: 2,
        cy: -16,
        r: 6.5,
        fill: '#8c5a38',
        stroke: OUT,
        strokeWidth: 2.6,
      });
      shapes.push({
        kind: 'path',
        d: 'M-6 -19 A8 6.5 0 0 1 10 -19 Z',
        fill: '#f1ece0',
        stroke: OUT,
        strokeWidth: 2.4,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'tunnel': {
      const { place, radius } = pushHexGrid(
        shapes,
        [
          [0, 0, MAP_MOUNTAIN, 'Dwelling'],
          [1, 1, MAP_MOUNTAIN, 'Dwelling'],
        ],
        0.72,
        '#b4b9be',
      );
      const a = place(0, 0);
      const b = place(1, 1);
      pushCurveArrow(
        shapes,
        [a[0] + radius * 0.35, a[1] - radius * 0.35],
        [(a[0] + b[0]) / 2 + radius * 0.55, (a[1] + b[1]) / 2 - radius * 1.1],
        [b[0] + radius * 0.05, b[1] - radius * 0.42],
        6,
        10,
        7.5,
      );
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'doubleAction': {
      pushOctagon(shapes, 0, 0, s, false);
      pushOctagon(shapes, 7.5, -7.5, s * 0.56, false);
      pushOctagon(shapes, -7.5, 7.5, s * 0.56, false);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'sandstorm': {
      pushOctagon(shapes, 0, 0, s, false);
      const r = 17;
      const w = (r * Math.sqrt(3)) / 2;
      shapes.push({
        kind: 'polygon',
        points: hexPoly(-w, 0, r),
        fill: MAP_DESERT,
        stroke: OUT,
        strokeWidth: 2,
      });
      shapes.push({
        kind: 'polygon',
        points: hexPoly(w, 0, r),
        fill: MAP_GREY,
        stroke: OUT,
        strokeWidth: 2,
      });
      pushPiece(shapes, 'Dwelling', -w, 1, 0, WHITE, { unit: 10.5, shadow: false });
      shapes.push({
        kind: 'polygon',
        points: hexPoly(w, -7, r * 0.9),
        fill: MAP_DESERT,
        stroke: OUT,
        strokeWidth: 2,
      });
      pushCurveArrow(shapes, [-2, -24], [w + 2, -25], [w, -18], 6, 10, 7.5);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'freeTradingPost': {
      pushOctagon(shapes, 0, 0, s, false);
      pushPiece(shapes, 'Dwelling', -14, 13, 0, pieceColor ?? WHITE, { unit: 19, shadow: false });
      pushPiece(shapes, 'TradingPost', 14, -6, 0, pieceColor ?? WHITE, { unit: 19, shadow: false });
      pushCurveArrow(shapes, [-16, 0], [-14, -17], [-1, -18], 6.5, 10, 7.5);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'shapeshift': {
      pushOctagon(shapes, 0, 0, s, false);
      const colors = [
        TERRAIN_COLORS.Wasteland,
        TERRAIN_COLORS.Desert,
        TERRAIN_COLORS.Plains,
        TERRAIN_COLORS.Swamp,
        TERRAIN_COLORS.Lake,
        TERRAIN_COLORS.Forest,
        TERRAIN_COLORS.Mountain,
      ];
      for (let i = 0; i < colors.length; i++) {
        const [cx, cy] = polar((i * TAU) / colors.length - Math.PI / 2, 18);
        shapes.push({
          kind: 'circle',
          cx,
          cy,
          r: 6.5,
          fill: colors[i]!,
          stroke: OUT,
          strokeWidth: 2,
        });
      }
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: 0,
        r: 7,
        fill: '#272b3d',
        stroke: '#f3efe4',
        strokeWidth: 2,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'bridgeIcon': {
      shapes.push({
        kind: 'rect',
        x: -36,
        y: -10,
        width: 72,
        height: 20,
        fill: pieceColor ?? WHITE,
        stroke: outColor,
        strokeWidth: 4.5,
        transform: 'rotate(-45)',
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'lamp': {
      const brass = '#c99a3e';
      shapes.push({
        kind: 'path',
        d: 'M-12 0 Q-28 -2 -40 -11 L-38 -6 Q-28 9 -14 13 Z',
        fill: brass,
        stroke: OUT,
        strokeWidth: 3.2,
      });
      shapes.push({
        kind: 'polygon',
        points: pts([
          [-10, 16],
          [10, 16],
          [15, 23],
          [-15, 23],
        ]),
        fill: brass,
        stroke: OUT,
        strokeWidth: 3.2,
      });
      shapes.push({
        kind: 'ellipse',
        cx: 0,
        cy: 6,
        rx: 23,
        ry: 12,
        fill: '#dfb252',
        stroke: OUT,
        strokeWidth: 3.2,
      });
      shapes.push({
        kind: 'path',
        d: 'M-11 -4 A11 7 0 0 1 11 -4 Z',
        fill: '#f6dc8c',
        stroke: OUT,
        strokeWidth: 3,
      });
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: -14,
        r: 3,
        fill: '#f6dc8c',
        stroke: OUT,
        strokeWidth: 2.4,
      });
      shapes.push({
        kind: 'circle',
        cx: -35,
        cy: -23,
        r: 5.5,
        fill: '#eef1f4',
        stroke: OUT,
        strokeWidth: 2.6,
      });
      shapes.push({
        kind: 'circle',
        cx: -26,
        cy: -28,
        r: 6.5,
        fill: '#eef1f4',
        stroke: OUT,
        strokeWidth: 2.6,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'treasure': {
      const r = s * 0.47;
      const d = s * 0.17;
      shapes.push({
        kind: 'polygon',
        points: octagonPoly(r),
        fill: '#25211e',
        stroke: OUT,
        strokeWidth: 3.4,
      });
      shapes.push({
        kind: 'polygon',
        points: octagonPoly(r * 0.86),
        fill: 'none',
        stroke: '#4a423b',
        strokeWidth: 2,
      });
      const xPath = `M${n(-d)} ${n(-d)} L${n(d)} ${n(d)} M${n(d)} ${n(-d)} L${n(-d)} ${n(d)}`;
      shapes.push({
        kind: 'path',
        d: xPath,
        fill: 'none',
        stroke: '#ff8a1e',
        strokeWidth: 10,
        strokeLinecap: 'round',
        opacity: 0.35,
      });
      shapes.push({
        kind: 'path',
        d: xPath,
        fill: 'none',
        stroke: '#ff8a1e',
        strokeWidth: 6.5,
        strokeLinecap: 'round',
      });
      shapes.push({
        kind: 'path',
        d: xPath,
        fill: 'none',
        stroke: '#ffe0a0',
        strokeWidth: 3,
        strokeLinecap: 'round',
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'lava': {
      const rx = 36;
      const ry = 32.5;
      const lift = 7.5;
      shapes.push({
        kind: 'path',
        d: `M${n(-rx)} ${n(4 - lift)} L${n(-rx)} 4 A${n(rx)} ${n(ry)} 0 0 0 ${n(rx)} 4 L${n(rx)} ${n(4 - lift)} Z`,
        fill: '#93481c',
        stroke: OUT,
        strokeWidth: 3,
      });
      shapes.push({
        kind: 'ellipse',
        cx: 0,
        cy: 4 - lift,
        rx,
        ry,
        fill: MAP_VOLCANO,
        stroke: OUT,
        strokeWidth: 3,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'rock': {
      shapes.push({
        kind: 'polygon',
        points: hexPoly(0, 0, 41),
        fill: MAP_GREY,
        stroke: OUT,
        strokeWidth: 3.4,
      });
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: 0,
        r: 27,
        fill: '#9aa3ad',
        stroke: OUT,
        strokeWidth: 2.8,
      });
      shapes.push({
        kind: 'circle',
        cx: 0,
        cy: 0,
        r: 20,
        fill: '#e8701e',
        stroke: '#2a1a10',
        strokeWidth: 2,
      });
      shapes.push({
        kind: 'polygon',
        points: pts([
          [-18, -3],
          [-10, -16],
          [4, -18],
          [16, -9],
          [18, 4],
          [9, 16],
          [-6, 17],
          [-17, 9],
        ]),
        fill: '#ffb340',
        stroke: '#5a2410',
        strokeWidth: 2,
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'flame': {
      const rx = 16;
      const ry = 8;
      shapes.push({
        kind: 'path',
        d: `M${n(-rx)} 4 L${n(-rx)} 31 A${n(rx)} ${n(ry)} 0 0 0 ${n(rx)} 31 L${n(rx)} 4 Z`,
        fill: '#e9792e',
        stroke: OUT,
        strokeWidth: 3.2,
      });
      shapes.push({
        kind: 'path',
        d: `M-2 -36 C7 -24 ${n(rx * 1.15)} -10 ${n(rx)} 4 A${n(rx)} ${n(ry)} 0 0 1 ${n(-rx)} 4 C${n(-rx * 1.2)} -8 -9 -20 -2 -36 Z`,
        fill: '#ffd34d',
        stroke: OUT,
        strokeWidth: 3.2,
      });
      shapes.push({
        kind: 'path',
        d: 'M0 -13 C6 -5 8 3 0 8 C-8 3 -5 -5 0 -13 Z',
        fill: '#fffceb',
      });
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'network': {
      pushHexGrid(shapes, [
        [0, 0, MAP_GREY, 'Stronghold'],
        [1, 0, null, null],
        [0, 1, null, null],
        [1, 1, MAP_GREY, 'TradingPost'],
        [0, 2, null, null],
        [1, 2, MAP_GREY, 'Sanctuary'],
        [1, 3, MAP_GREY, 'Dwelling'],
      ]);
      return { viewBox: '-50 -50 100 100', shapes };
    }

    case 'cultScoring': {
      const discs: readonly (readonly [Track, number, number])[] = [
        ['Fire', -20, -20],
        ['Water', 20, -20],
        ['Earth', -20, 20],
        ['Air', 20, 20],
      ];
      for (const [track, cx, cy] of discs) {
        pushCultDisc(shapes, cx, cy, s * 0.46, track);
      }
      return { viewBox: '-50 -50 100 100', shapes };
    }
  }
}
