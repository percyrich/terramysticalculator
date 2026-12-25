import {
  factionLandscapeUrl,
  FRAME_COLORS,
  getPieceRenderData,
  HEX_RADIUS,
  PIECE_OUTLINE,
  PLAYER_COLORS,
  type RenderablePieceKind,
} from '@art/index';
import {
  isInGame,
  KEY_TILES,
  lavaAt,
  playerColor,
  playerOf,
  Rules,
  type GameState,
  type Piece,
} from '@core/index';
import { animAnchorKeyOn, animAnchorPiece } from '@ui/anim-anchors';
import type { SelectionTarget } from '@ui/contracts';
import { LAVA_LIFT_PER_DISC, NEUTRAL_PURPLE, type HexCenter } from './hex-map-types';

export interface HexMapBuildingsLayerProps {
  readonly displayState: GameState;
  readonly hexCount: number;
  readonly centers: readonly HexCenter[];
  readonly wyrmHexes: readonly number[];
  readonly wyrmRiverFirst: number | null;
  readonly selection: SelectionTarget | null;
  readonly neutralHexes: readonly number[];
  readonly hoveredHex: number | null;
}

function renderInlinePiece(
  piece: Piece,
  cx: number,
  cy: number,
  state: GameState,
  lavaCount: number,
  isHexHovered: boolean,
) {
  const player = isInGame(state, piece.owner) ? playerOf(state, piece.owner) : null;
  const liftedCy = cy - lavaCount * LAVA_LIFT_PER_DISC;

  if (piece.kind === 'Landscape') {
    const fill = player ? PLAYER_COLORS[playerColor(player)] : '#f1f5f8';
    const url = factionLandscapeUrl(
      piece.owner,
      player?.landscapeIdea,
      player?.landscapeSide ?? 'A',
    );
    const r = HEX_RADIUS * 0.56;
    return (
      <g
        className="tm-map-building"
        data-hex-hovered={isHexHovered ? 'true' : undefined}
        data-anim-anchor={animAnchorPiece(piece.owner, piece.kind, piece.number)}
        transform={`translate(${cx}, ${liftedCy})`}
        pointerEvents="none"
      >
        <circle r={r + 3} fill={fill} stroke={PIECE_OUTLINE} strokeWidth={3.5} />
        {url ? (
          <image
            href={url}
            x={-r}
            y={-r}
            width={r * 2}
            height={r * 2}
            clipPath="inset(0 round 50%)"
          />
        ) : (
          <circle r={r} fill={fill} opacity={0.85} />
        )}
      </g>
    );
  }

  // Changelings: render in letter's (A/B/C) terrain color with a subtle A-terrain halo outline
  const isChangeling = piece.owner === 'Changelings' && player !== null;
  const aTerrain = player?.startingTerrain ?? 'Plains';
  const pieceTerrain = isChangeling ? (Rules.changelingTerrain(player, piece) ?? aTerrain) : null;
  const fill =
    isChangeling && pieceTerrain !== null
      ? FRAME_COLORS[pieceTerrain]
      : player
        ? PLAYER_COLORS[playerColor(player)]
        : '#f1f5f8';
  const haloColor = isChangeling ? FRAME_COLORS[aTerrain] : null;

  const kind = piece.kind as RenderablePieceKind;
  const data = getPieceRenderData(kind, fill, PIECE_OUTLINE);
  const scale = 0.88;
  const tx = cx - (data.width * scale) / 2;
  const ty = liftedCy - (data.height * scale) / 2 - 4;

  const haloScale = scale * 1.12;
  const haloTx = cx - (data.width * haloScale) / 2;
  const haloTy = liftedCy - (data.height * haloScale) / 2 - 4;

  return (
    <g
      className="tm-map-building"
      data-hex-hovered={isHexHovered ? 'true' : undefined}
      data-anim-anchor={animAnchorPiece(piece.owner, piece.kind, piece.number)}
      pointerEvents="none"
    >
      {/* Changelings A-terrain halo behind piece */}
      {haloColor !== null && (
        <g transform={`translate(${haloTx}, ${haloTy}) scale(${haloScale})`}>
          {data.faces.map((face, i) => (
            <polygon
              key={`h-${i}`}
              points={face.points}
              fill={haloColor}
              stroke={haloColor}
              strokeWidth={data.outlineWidth * 1.8}
              strokeLinejoin="round"
              opacity={0.9}
            />
          ))}
        </g>
      )}
      <g transform={`translate(${tx}, ${ty}) scale(${scale})`}>
        {data.shadowPoints && <polygon points={data.shadowPoints} fill="rgba(0,0,0,0.34)" />}
        {data.faces.map((face, i) => (
          <polygon
            key={`o-${i}`}
            points={face.points}
            fill={data.outlineColor}
            stroke={data.outlineColor}
            strokeWidth={data.outlineWidth * 2}
            strokeLinejoin="round"
          />
        ))}
        {data.faces.map((face, i) => (
          <g key={`f-${i}`}>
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
      </g>
    </g>
  );
}

export function HexMapBuildingsLayer({
  displayState,
  hexCount,
  centers,
  wyrmHexes,
  wyrmRiverFirst,
  selection,
  neutralHexes,
  hoveredHex,
}: HexMapBuildingsLayerProps) {
  return (
    <>
      {/* Layer 4: Wyrm river power tokens (+ preview for first river hex) */}
      {wyrmHexes.map((hex, i) => {
        const c = centers[hex];
        if (!c) return null;
        return (
          <g key={`wyrm-${i}`} transform={`translate(${c.x}, ${c.y})`} pointerEvents="none">
            <circle r={20} fill="#8f3d9a" stroke="#1b1b1b" strokeWidth={3.5} />
            <circle r={12} fill="none" stroke="#f0d27a" strokeWidth={2.5} opacity={0.85} />
          </g>
        );
      })}

      {wyrmRiverFirst !== null &&
        selection?.kind === 'bonus' &&
        selection.bonus.action === 'RiverTokens' &&
        centers[wyrmRiverFirst] && (
          <g
            transform={`translate(${centers[wyrmRiverFirst]!.x}, ${centers[wyrmRiverFirst]!.y})`}
            pointerEvents="none"
            opacity={0.78}
          >
            <circle
              r={21}
              fill="#8f3d9a"
              stroke="#ffffff"
              strokeWidth={3.5}
              strokeDasharray="6 3"
            />
          </g>
        )}

      {/* Layer 5: Stacked Lava discs under structures, Buildings, and Neutral dwellings */}
      {Array.from({ length: hexCount }, (_, hex) => {
        const piece = displayState.map[hex];
        const lava = lavaAt(displayState, hex);
        const c = centers[hex]!;
        const isNeutralHere = !piece && neutralHexes.includes(hex);
        const isHexHovered = hoveredHex === hex;

        if (!piece && !isNeutralHere && lava === 0) return null;

        return (
          <g key={`stack-${hex}`} pointerEvents="none">
            {/* Stacked lava discs underneath structure */}
            {lava > 0 &&
              Array.from({ length: lava }, (_, idx) => {
                const dy = -idx * LAVA_LIFT_PER_DISC;
                return (
                  <g key={`lava-${idx}`} transform={`translate(${c.x}, ${c.y + 8 + dy})`}>
                    <ellipse
                      cx={0}
                      cy={4}
                      rx={30}
                      ry={14}
                      fill="#8a2c0f"
                      stroke={PIECE_OUTLINE}
                      strokeWidth={2.5}
                    />
                    <ellipse
                      cx={0}
                      cy={0}
                      rx={30}
                      ry={14}
                      fill="#e2702c"
                      stroke={PIECE_OUTLINE}
                      strokeWidth={2.2}
                    />
                    <ellipse cx={0} cy={-1} rx={18} ry={7} fill="#f59e0b" opacity={0.65} />
                  </g>
                );
              })}

            {/* Structure (lifted by lava * 5) */}
            {piece && renderInlinePiece(piece, c.x, c.y, displayState, lava, isHexHovered)}

            {/* Neutral dwelling in NeutralBank.Purple */}
            {isNeutralHere &&
              (() => {
                const neutralData = getPieceRenderData('Dwelling', NEUTRAL_PURPLE, PIECE_OUTLINE);
                const scale = 0.84;
                return (
                  <g
                    className="tm-map-building"
                    data-hex-hovered={isHexHovered ? 'true' : undefined}
                    transform={`translate(${c.x - (neutralData.width * scale) / 2}, ${c.y - (neutralData.height * scale) / 2 - 4}) scale(${scale})`}
                  >
                    {neutralData.faces.map((face, i) => (
                      <polygon
                        key={i}
                        points={face.points}
                        fill={face.fill}
                        stroke={PIECE_OUTLINE}
                        strokeWidth={2.5}
                        strokeLinejoin="round"
                      />
                    ))}
                  </g>
                );
              })()}
          </g>
        );
      })}

      {/* Layer 6: Placed Town Keys */}
      {displayState.placedKeys.map((pk, i) => {
        const c = centers[pk.hex];
        const tile = KEY_TILES[pk.tile.id];
        if (!c || !tile) return null;
        return (
          <g
            key={`key-${i}`}
            data-anim-anchor={animAnchorKeyOn(pk.hex)}
            transform={`translate(${c.x + 26}, ${c.y - 26})`}
            pointerEvents="none"
          >
            <rect
              x={-20}
              y={-18}
              width={40}
              height={36}
              rx={7}
              fill="#f4e9c3"
              stroke="#7d683a"
              strokeWidth={3}
            />
            <text
              x={0}
              y={1}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={18}
              fontWeight={900}
              fill="#4a310e"
            >
              {tile.victoryPoints}
            </text>
          </g>
        );
      })}
    </>
  );
}
