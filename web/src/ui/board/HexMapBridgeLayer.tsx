import { bridgeTransform, HEX_RADIUS, PIECE_OUTLINE, PLAYER_COLORS } from '@art/index';
import {
  hexName,
  isInGame,
  playerColor,
  playerOf,
  type Bridge,
  type GameState,
  type PlayerState,
} from '@core/index';
import { defaultInteractionStore } from '@store/index';
import { animAnchorBridge } from '@ui/anim-anchors';
import type { EmberFlowState, SelectionTarget } from '@ui/contracts';
import { dispatchMapMove } from './hex-map-helpers';
import { NEUTRAL_PURPLE, type BridgeEdge } from './hex-map-types';

export interface HexMapBridgeLayerProps {
  readonly state: GameState;
  readonly displayState: GameState;
  readonly active: PlayerState | null;
  readonly inSetup: boolean;
  readonly selection: SelectionTarget | null;
  readonly emberFlow: EmberFlowState | null;
  readonly neutralBridges: readonly BridgeEdge[];
  readonly architectsMovableBridges: readonly Bridge[];
  readonly architectsBridgeMoving: Bridge | null;
  readonly bridgeSpotList: readonly BridgeEdge[];
  readonly onBridgeSpotClick: (hexA: number, hexB: number) => void;
}

export function HexMapBridgeLayer({
  state,
  displayState,
  active,
  inSetup,
  selection,
  emberFlow,
  neutralBridges,
  architectsMovableBridges,
  architectsBridgeMoving,
  bridgeSpotList,
  onBridgeSpotClick,
}: HexMapBridgeLayerProps) {
  return (
    <>
      {/* Layer 2: Placed player bridges */}
      {displayState.bridges.map((bridge, i) => {
        const t = bridgeTransform(displayState.layout, bridge.hexA, bridge.hexB, HEX_RADIUS);
        const ownerPlayer = isInGame(displayState, bridge.owner)
          ? playerOf(displayState, bridge.owner)
          : null;
        const fill = ownerPlayer ? PLAYER_COLORS[playerColor(ownerPlayer)] : '#f1f5f8';
        const isMovableArchitect = architectsMovableBridges.some(
          (b) => b.owner === bridge.owner && b.hexA === bridge.hexA && b.hexB === bridge.hexB,
        );
        const isChosenArchitect =
          architectsBridgeMoving !== null &&
          architectsBridgeMoving.owner === bridge.owner &&
          architectsBridgeMoving.hexA === bridge.hexA &&
          architectsBridgeMoving.hexB === bridge.hexB;
        const isInteractiveBridge =
          isMovableArchitect ||
          isChosenArchitect ||
          (inSetup && active !== null && bridge.owner === active.faction);

        return (
          <g
            key={`br-${i}`}
            data-anim-anchor={animAnchorBridge(bridge.hexA, bridge.hexB)}
            transform={`translate(${t.cx}, ${t.cy}) rotate(${t.angleDeg})`}
            pointerEvents={isInteractiveBridge ? 'auto' : 'none'}
            className={isInteractiveBridge ? 'cursor-pointer' : undefined}
            onClick={(e) => {
              if (!isInteractiveBridge) return;
              e.stopPropagation();
              if (isMovableArchitect) {
                defaultInteractionStore.setArchitectsBridgeMoving(bridge);
              } else if (isChosenArchitect) {
                defaultInteractionStore.setArchitectsBridgeMoving(null);
              } else if (inSetup && active !== null && bridge.owner === active.faction) {
                defaultInteractionStore.select({
                  kind: 'bridge',
                  faction: bridge.owner,
                  fromEdge: [bridge.hexA, bridge.hexB],
                });
              }
            }}
            onContextMenu={(e) => {
              if (inSetup && active !== null && bridge.owner === active.faction) {
                e.preventDefault();
                e.stopPropagation();
                dispatchMapMove(state, {
                  $type: 'EditBridge',
                  player: bridge.owner,
                  hexA: bridge.hexA,
                  hexB: bridge.hexB,
                  place: false,
                });
              }
            }}
          >
            {(isMovableArchitect || isChosenArchitect) && (
              <rect
                x={-t.length / 2 - 5}
                y={-t.width / 2 - 5}
                width={t.length + 10}
                height={t.width + 10}
                rx={6}
                fill="none"
                stroke={isChosenArchitect ? '#ffffff' : '#fbba25'}
                strokeWidth={5}
              />
            )}
            <rect
              x={-t.length / 2}
              y={-t.width / 2}
              width={t.length}
              height={t.width}
              rx={4}
              fill={fill}
              stroke={PIECE_OUTLINE}
              strokeWidth={t.outlineWidth * 1.4}
            />
          </g>
        );
      })}

      {/* Neutral bridges */}
      {neutralBridges.map((bridge, i) => {
        const t = bridgeTransform(displayState.layout, bridge.hexA, bridge.hexB, HEX_RADIUS);
        const isSelectedNeutral =
          selection?.kind === 'neutral' &&
          selection.piece === 'Bridge' &&
          selection.fromEdge?.[0] === bridge.hexA &&
          selection.fromEdge?.[1] === bridge.hexB;
        return (
          <g
            key={`nbr-${i}`}
            data-anim-anchor={animAnchorBridge(bridge.hexA, bridge.hexB)}
            transform={`translate(${t.cx}, ${t.cy}) rotate(${t.angleDeg})`}
            className="cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              if (isSelectedNeutral) {
                defaultInteractionStore.clearSelection();
              } else {
                defaultInteractionStore.select({
                  kind: 'neutral',
                  piece: 'Bridge',
                  fromEdge: [bridge.hexA, bridge.hexB],
                });
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dispatchMapMove(state, {
                $type: 'RemoveNeutralBridge',
                hexA: bridge.hexA,
                hexB: bridge.hexB,
              });
            }}
          >
            {isSelectedNeutral && (
              <rect
                x={-t.length / 2 - 5}
                y={-t.width / 2 - 5}
                width={t.length + 10}
                height={t.width + 10}
                rx={6}
                fill="none"
                stroke="#ffffff"
                strokeWidth={4}
              />
            )}
            <rect
              x={-t.length / 2}
              y={-t.width / 2}
              width={t.length}
              height={t.width}
              rx={4}
              fill={NEUTRAL_PURPLE}
              stroke={PIECE_OUTLINE}
              strokeWidth={t.outlineWidth * 1.4}
            />
          </g>
        );
      })}

      {/* Layer 3: Glowing bridge placement spots */}
      {bridgeSpotList.map(({ hexA, hexB }) => {
        const t = bridgeTransform(displayState.layout, hexA, hexB, HEX_RADIUS);
        const isEmberSelectedBridge =
          emberFlow?.bridging &&
          emberFlow.bridge !== null &&
          emberFlow.bridge[0] === hexA &&
          emberFlow.bridge[1] === hexB;
        return (
          <g
            key={`spot-${hexA}-${hexB}`}
            data-drop-bridge={`${hexA}-${hexB}`}
            role="button"
            tabIndex={0}
            aria-label={`Place bridge between ${hexName(displayState, hexA)} and ${hexName(displayState, hexB)}`}
            transform={`translate(${t.cx}, ${t.cy}) rotate(${t.angleDeg})`}
            onClick={(e) => {
              e.stopPropagation();
              onBridgeSpotClick(hexA, hexB);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onBridgeSpotClick(hexA, hexB);
              }
            }}
            className="cursor-pointer"
          >
            <rect
              x={-t.length / 2 - 4}
              y={-t.width / 2 - 4}
              width={t.length + 8}
              height={t.width + 8}
              rx={6}
              fill={isEmberSelectedBridge ? '#e2702c' : 'rgba(251, 186, 37, 0.35)'}
              stroke={isEmberSelectedBridge ? '#ffffff' : '#fbba25'}
              strokeWidth={4}
              strokeDasharray={isEmberSelectedBridge ? undefined : '8 4'}
            />
          </g>
        );
      })}
    </>
  );
}
