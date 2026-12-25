import { getIconSpec, type IconId, type IconOptions, type SvgShape } from '@art/index';

export interface IconSvgProps {
  readonly id: IconId;
  readonly size?: number;
  readonly width?: number;
  readonly height?: number;
  readonly options?: IconOptions;
  readonly label?: string;
  readonly count?: number | string | null;
  readonly countColor?: string;
  readonly className?: string;
}

function renderShape(shape: SvgShape, index: number) {
  switch (shape.kind) {
    case 'path':
      return (
        <path
          key={index}
          d={shape.d}
          fill={shape.fill ?? 'none'}
          stroke={shape.stroke}
          strokeWidth={shape.strokeWidth}
          strokeLinecap={shape.strokeLinecap}
          strokeLinejoin={shape.strokeLinejoin}
          strokeDasharray={shape.strokeDasharray}
          opacity={shape.opacity}
          fillRule={shape.fillRule}
        />
      );
    case 'circle':
      return (
        <circle
          key={index}
          cx={shape.cx}
          cy={shape.cy}
          r={shape.r}
          fill={shape.fill ?? 'none'}
          stroke={shape.stroke}
          strokeWidth={shape.strokeWidth}
          opacity={shape.opacity}
        />
      );
    case 'ellipse':
      return (
        <ellipse
          key={index}
          cx={shape.cx}
          cy={shape.cy}
          rx={shape.rx}
          ry={shape.ry}
          fill={shape.fill ?? 'none'}
          stroke={shape.stroke}
          strokeWidth={shape.strokeWidth}
          opacity={shape.opacity}
          transform={shape.transform}
        />
      );
    case 'rect':
      return (
        <rect
          key={index}
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          rx={shape.rx}
          ry={shape.ry}
          fill={shape.fill ?? 'none'}
          stroke={shape.stroke}
          strokeWidth={shape.strokeWidth}
          strokeDasharray={shape.strokeDasharray}
          opacity={shape.opacity}
          transform={shape.transform}
        />
      );
    case 'polygon':
      return (
        <polygon
          key={index}
          points={shape.points}
          fill={shape.fill ?? 'none'}
          stroke={shape.stroke}
          strokeWidth={shape.strokeWidth}
          strokeLinejoin={shape.strokeLinejoin}
          opacity={shape.opacity}
        />
      );
    case 'line':
      return (
        <line
          key={index}
          x1={shape.x1}
          y1={shape.y1}
          x2={shape.x2}
          y2={shape.y2}
          stroke={shape.stroke}
          strokeWidth={shape.strokeWidth}
          strokeLinecap={shape.strokeLinecap}
          opacity={shape.opacity}
        />
      );
    case 'text':
      return (
        <text
          key={index}
          x={shape.x}
          y={shape.y}
          fill={shape.fill ?? '#ffffff'}
          stroke={shape.stroke}
          strokeWidth={shape.strokeWidth}
          fontSize={shape.fontSize}
          fontWeight={shape.fontWeight}
          textAnchor={shape.textAnchor ?? 'middle'}
          dominantBaseline={shape.dominantBaseline ?? 'central'}
          paintOrder="stroke"
        >
          {shape.content}
        </text>
      );
  }
}

export function IconSvg({
  id,
  size = 24,
  width,
  height,
  options,
  label,
  count,
  countColor = '#ffffff',
  className,
}: IconSvgProps) {
  const spec = getIconSpec(id, options);
  const w = width ?? size;
  const h = height ?? size;
  const parts = spec.viewBox.split(/\s+/).map(Number);
  const vx = parts[0] ?? 0;
  const vy = parts[1] ?? 0;
  const vw = parts[2] ?? 100;
  const vh = parts[3] ?? 100;

  return (
    <svg
      viewBox={spec.viewBox}
      width={w}
      height={h}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={{ display: 'block', flexShrink: 0 }}
    >
      {spec.shapes.map(renderShape)}
      {count !== undefined && count !== null && (
        <text
          x={vx + vw / 2}
          y={vy + vh / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill={countColor}
          stroke="#141414"
          strokeWidth={Math.max(4, vw * 0.1)}
          strokeLinejoin="round"
          paintOrder="stroke"
          fontSize={vw * 0.46}
          fontWeight={800}
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          {String(count)}
        </text>
      )}
    </svg>
  );
}
