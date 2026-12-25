import {
  getPieceRenderData,
  PIECE_OUTLINE,
  PLAYER_COLORS,
  type RenderablePieceKind,
} from '@art/index';
import type { PlayerColor } from '@core/index';

export interface PieceSvgProps {
  readonly kind: RenderablePieceKind;
  readonly color?: PlayerColor;
  readonly fillHex?: string;
  readonly outlineHex?: string;
  readonly size?: number;
  readonly label?: string;
  readonly className?: string;
  readonly opacity?: number;
}

export function PieceSvg({
  kind,
  color,
  fillHex,
  outlineHex = PIECE_OUTLINE,
  size = 40,
  label,
  className,
  opacity,
}: PieceSvgProps) {
  const fill = fillHex ?? (color ? PLAYER_COLORS[color] : '#f1f5f8');
  const data = getPieceRenderData(kind, fill, outlineHex);
  const aspect = data.width / Math.max(1, data.height);
  const w = aspect >= 1 ? size : size * aspect;
  const h = aspect >= 1 ? size / aspect : size;

  return (
    <svg
      viewBox={data.viewBox}
      width={w}
      height={h}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={{ display: 'block', flexShrink: 0, opacity }}
    >
      {data.shadowPoints && <polygon points={data.shadowPoints} fill="rgba(0,0,0,0.33)" />}
      {/* Thick outer silhouette pass */}
      {data.faces.map((face, i) => (
        <polygon
          key={`out-${i}`}
          points={face.points}
          fill={data.outlineColor}
          stroke={data.outlineColor}
          strokeWidth={data.outlineWidth * 2}
          strokeLinejoin="round"
        />
      ))}
      {/* Shaded isometric faces */}
      {data.faces.map((face, i) => (
        <g key={`face-${i}`}>
          <polygon
            points={face.points}
            fill={face.fill}
            stroke={face.fill}
            strokeWidth={0.8}
            strokeLinejoin="round"
          />
          {face.hardEdges.map(([x1, y1, x2, y2], j) => (
            <line
              key={j}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={data.edgeColor}
              strokeWidth={data.edgeWidth}
              strokeLinecap="round"
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
