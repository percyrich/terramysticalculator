import type { MouseEvent } from 'react';
import {
  HEX_OUTLINE,
  HEX_RADIUS,
  hexPointsString,
  TERRAIN_COLORS,
  type RiverBankShape,
} from '@art/index';
import { factionName, hexName, type GameState } from '@core/index';
import { animAnchorHex } from '@ui/anim-anchors';
import { NEUTRAL_PURPLE, type HexCenter } from './hex-map-types';

export interface HexMapTerrainLayerProps {
  readonly displayState: GameState;
  readonly hexCount: number;
  readonly centers: readonly HexCenter[];
  readonly riverBanks: ReadonlyMap<number, readonly RiverBankShape[]>;
  readonly highlightedHexes: ReadonlySet<number>;
  readonly neutralHexes: readonly number[];
  readonly landscapeCostLabels: ReadonlyMap<number, string>;
  readonly onHexActivate: (hex: number) => void;
  readonly onHexContextMenu: (
    hex: number,
    event: MouseEvent<SVGGElement>,
    isNeutralHex: boolean,
  ) => void;
  readonly onHexPointerEnter: (hex: number, pointerType: string) => void;
  readonly onHexPointerLeave: (hex: number) => void;
}

export function HexMapTerrainLayer({
  displayState,
  hexCount,
  centers,
  riverBanks,
  highlightedHexes,
  neutralHexes,
  landscapeCostLabels,
  onHexActivate,
  onHexContextMenu,
  onHexPointerEnter,
  onHexPointerLeave,
}: HexMapTerrainLayerProps) {
  return (
    <>
      {Array.from({ length: hexCount }, (_, hex) => {
        const terrain = displayState.hexTerrain[hex]!;
        const c = centers[hex]!;
        const points = hexPointsString(c.x, c.y, HEX_RADIUS);
        const isHighlighted = highlightedHexes.has(hex);
        const isNeutralHex = neutralHexes.includes(hex);
        const isRiver = terrain === 'River';
        const coord = hexName(displayState, hex);
        const piece = displayState.map[hex];
        const costLabel = landscapeCostLabels.get(hex) ?? null;
        const ariaLabel = `${coord} ${terrain}${
          piece
            ? `, ${factionName(piece.owner)} ${piece.kind}`
            : isNeutralHex
              ? ', Neutral Dwelling'
              : ''
        }${isHighlighted ? ' (legal target)' : ''}`;

        return (
          <g
            key={hex}
            data-drop-hex={hex}
            data-anim-anchor={animAnchorHex(hex)}
            role="button"
            tabIndex={0}
            aria-label={ariaLabel}
            onClick={() => onHexActivate(hex)}
            onContextMenu={(e) => onHexContextMenu(hex, e, isNeutralHex)}
            onPointerEnter={(e) => onHexPointerEnter(hex, e.pointerType)}
            onPointerLeave={() => onHexPointerLeave(hex)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onHexActivate(hex);
              }
            }}
            className="cursor-pointer outline-none focus-visible:brightness-125"
          >
            <polygon
              points={points}
              fill={TERRAIN_COLORS[terrain]}
              stroke={isRiver ? TERRAIN_COLORS.River : HEX_OUTLINE}
              strokeWidth={isRiver ? 1.5 : 5}
              strokeLinejoin="round"
            />

            {/* River sand banks */}
            {isRiver &&
              riverBanks
                .get(hex)
                ?.map((shape, i) => (
                  <polygon key={i} points={shape.points} fill={shape.fill} pointerEvents="none" />
                ))}

            {/* Neutral dwelling purple hex tint */}
            {isNeutralHex && (
              <polygon
                points={hexPointsString(c.x, c.y, HEX_RADIUS - 3)}
                fill="rgba(138, 59, 143, 0.34)"
                stroke={NEUTRAL_PURPLE}
                strokeWidth={4}
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {/* Subtle hex coordinate */}
            {!isRiver && (
              <text
                x={c.x}
                y={c.y + HEX_RADIUS * 0.62}
                textAnchor="middle"
                fontSize={16}
                fontWeight={700}
                fill="rgba(255,255,255,0.45)"
                stroke="rgba(0,0,0,0.55)"
                strokeWidth={2.5}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {coord}
              </text>
            )}

            {/* Highlight ring for legal targets */}
            {isHighlighted && (
              <polygon
                points={hexPointsString(c.x, c.y, HEX_RADIUS - 5)}
                fill="rgba(251, 186, 37, 0.24)"
                stroke="#fbba25"
                strokeWidth={6}
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}

            {/* Landscape placement cost pill badge */}
            {costLabel !== null && (
              <g transform={`translate(${c.x}, ${c.y - HEX_RADIUS * 0.38})`} pointerEvents="none">
                <rect
                  x={-Math.max(24, costLabel.length * 6.5 + 10)}
                  y={-13}
                  width={Math.max(48, costLabel.length * 13 + 20)}
                  height={26}
                  rx={13}
                  fill="rgba(15, 23, 42, 0.92)"
                  stroke="#fbba25"
                  strokeWidth={2.5}
                />
                <text
                  x={0}
                  y={1}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={16}
                  fontWeight={800}
                  fill="#fde68a"
                >
                  {costLabel}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </>
  );
}
