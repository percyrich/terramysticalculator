import { useEffect, useMemo } from 'react';
import {
  bridgeTransform,
  buildRiverBankShapes,
  factionLandscapeUrl,
  getPieceRenderData,
  HEX_OUTLINE,
  HEX_RADIUS,
  hexCenter,
  hexPointsString,
  landNeighborEdges,
  layoutSvgBounds,
  PIECE_OUTLINE,
  PLAYER_COLORS,
  TERRAIN_COLORS,
  type RenderablePieceKind,
} from '@art/index';
import {
  applyMove,
  factionName,
  hexName,
  isInGame,
  isPlanning,
  KEY_TILES,
  landBridgeEdges,
  lavaAt,
  layoutHexCount,
  neutralsOf,
  playerColor,
  playerNextBuilding,
  playerOf,
  Rules,
  spadesPending,
  wyrmTokenHexes,
  type Faction,
  type GameState,
  type Move,
  type Piece,
  type PieceKind,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
} from '@store/index';
import { IconSvg, PieceSvg } from '@ui/primitives';
import { ColorWheelOverlay } from './ColorWheelOverlay';

export interface HexMapViewProps {
  readonly className?: string;
}

const UPGRADE_TARGETS: Readonly<Partial<Record<PieceKind, readonly PieceKind[]>>> = {
  Dwelling: ['TradingPost'],
  TradingPost: ['Temple', 'Stronghold'],
  Temple: ['Sanctuary'],
};

function dispatchMove(move: Move): boolean {
  const result = defaultHistoryStore.dispatch(move);
  if (result.accepted) {
    defaultInteractionStore.clearTransient();
  }
  return result.accepted;
}

function activePlayerOf(state: GameState) {
  return state.activePlayer !== null && isInGame(state, state.activePlayer)
    ? playerOf(state, state.activePlayer)
    : null;
}

function renderInlinePiece(piece: Piece, cx: number, cy: number, state: GameState) {
  const player = isInGame(state, piece.owner) ? playerOf(state, piece.owner) : null;
  const fill = player ? PLAYER_COLORS[playerColor(player)] : '#f1f5f8';

  if (piece.kind === 'Landscape') {
    const url = factionLandscapeUrl(
      piece.owner,
      player?.landscapeIdea,
      player?.landscapeSide ?? 'A',
    );
    const r = HEX_RADIUS * 0.56;
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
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

  const kind = piece.kind as RenderablePieceKind;
  const data = getPieceRenderData(kind, fill, PIECE_OUTLINE);
  const scale = 0.88;
  const tx = cx - (data.width * scale) / 2;
  const ty = cy - (data.height * scale) / 2 - 4;

  return (
    <g transform={`translate(${tx}, ${ty}) scale(${scale})`} pointerEvents="none">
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
  );
}

export function HexMapView({ className = '' }: HexMapViewProps) {
  const { state } = useHistoryStore();
  const { selection, drag, pendingHexMenu } = useInteractionStore();

  const active = activePlayerOf(state);
  const hexCount = layoutHexCount(state.layout);
  const bounds = useMemo(() => layoutSvgBounds(state.layout, HEX_RADIUS), [state.layout]);

  const centers = useMemo(
    () => Array.from({ length: hexCount }, (_, hex) => hexCenter(state.layout, hex, HEX_RADIUS)),
    [state.layout, hexCount],
  );

  // Precompute river bank shapes whenever layout or terrain changes
  const riverBanks = useMemo(() => {
    const map = new Map<number, ReturnType<typeof buildRiverBankShapes>>();
    for (let hex = 0; hex < hexCount; hex++) {
      if (state.hexTerrain[hex] !== 'River') continue;
      const c = centers[hex]!;
      const edges = landNeighborEdges(state.layout, hex, (n) => state.hexTerrain[n] !== 'River');
      map.set(hex, buildRiverBankShapes(c.x, c.y, HEX_RADIUS, edges));
    }
    return map;
  }, [state.layout, state.hexTerrain, hexCount, centers]);

  // Active target (drag takes precedence over tap selection)
  const activeTarget = drag?.isDragging ? drag.target : selection;

  // Compute highlighted hexes
  const highlightedHexes = useMemo(() => {
    const set = new Set<number>();

    if (activeTarget?.kind === 'piece') {
      const opts = Rules.legalDestinations(state, activeTarget.piece);
      for (const dest of opts.destinations) {
        if (dest.kind === 'Hex') set.add(dest.hex);
      }
      return set;
    }

    if (activeTarget?.kind === 'townKey' && active !== null) {
      for (const town of Rules.formableTowns(state, active.faction)) {
        for (const h of town) set.add(h);
      }
      for (const rt of Rules.riverTowns(state, active.faction)) {
        set.add(rt.riverHex);
      }
      return set;
    }

    if (activeTarget?.kind === 'bonus') {
      const opts = Rules.bonusOptions(state, activeTarget.faction, activeTarget.bonus);
      for (const dest of opts.destinations) {
        if (dest.kind === 'Hex') set.add(dest.hex);
      }
      return set;
    }

    if (state.phase === 'PlacingDwellings' && active !== null) {
      const piece =
        active.faction === 'Atlanteans'
          ? playerNextBuilding(active, 'Stronghold')
          : playerNextBuilding(active, 'Dwelling');
      if (piece) {
        const opts = Rules.legalDestinations(state, piece);
        for (const dest of opts.destinations) {
          if (dest.kind === 'Hex') set.add(dest.hex);
        }
      }
      return set;
    }

    if (spadesPending(state) && active !== null) {
      if (active.spadesOwed > 0) {
        for (const h of Rules.spadeTargets(state, active.faction)) set.add(h);
      } else {
        for (const h of Rules.spadedBuildTargets(state, active.faction)) set.add(h);
      }
      return set;
    }

    if (state.phase === 'Playing' && active !== null) {
      if (active.lakeDwellingOwed || (active.iceMassesOwed && active.iceMassesOwed.length > 0)) {
        const dwelling = playerNextBuilding(active, 'Dwelling');
        if (dwelling) {
          for (const dest of Rules.legalDestinations(state, dwelling).destinations) {
            if (dest.kind === 'Hex') set.add(dest.hex);
          }
        }
      } else if (active.bridgesOwed === 0 && state.powerOffers.length === 0) {
        for (const town of Rules.formableTowns(state, active.faction)) {
          for (const h of town) set.add(h);
        }
      }
    }

    return set;
  }, [state, active, activeTarget]);

  // Bridge spots when bridge is owed or selected/dragged
  const bridgeSpotList = useMemo(() => {
    if (activeTarget?.kind === 'bridge') {
      return [
        ...Rules.bridgeSpots(state, activeTarget.faction),
        ...landBridgeEdges(state, activeTarget.faction),
      ];
    }
    if (active !== null && active.bridgesOwed > 0) {
      return [
        ...Rules.bridgeSpots(state, active.faction),
        ...landBridgeEdges(state, active.faction),
      ];
    }
    return [];
  }, [state, active, activeTarget]);

  // Global pointermove / pointerup for drag-and-drop onto hexes, bridges, or priest slots
  useEffect(() => {
    if (drag === null) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerId !== drag.pointerId) return;
      defaultInteractionStore.moveDrag(e.clientX, e.clientY);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.pointerId !== drag.pointerId) return;
      const currentDrag = defaultInteractionStore.getSnapshot().drag;
      defaultInteractionStore.endDrag();
      if (!currentDrag || !currentDrag.isDragging) return;

      const elements = document.elementsFromPoint(e.clientX, e.clientY);
      const target = currentDrag.target;

      if (target.kind === 'piece') {
        if (target.piece.kind === 'Priest') {
          const slotEl = elements.find((el) => el.hasAttribute('data-drop-priest-track'));
          if (slotEl) {
            const track = slotEl.getAttribute('data-drop-priest-track');
            const slotStr = slotEl.getAttribute('data-drop-priest-slot');
            if (track && slotStr !== null) {
              const slot = Number.parseInt(slotStr, 10);
              const move = Rules.moveTo(state, target.piece, {
                kind: 'PriestSlot',
                track: track as 'Fire' | 'Water' | 'Earth' | 'Air',
                slot,
              });
              dispatchMove(move);
            }
          }
          return;
        }
        const hexEl = elements.find((el) => el.hasAttribute('data-drop-hex'));
        if (hexEl) {
          const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
          if (!Number.isNaN(hex)) {
            const move = Rules.moveTo(state, target.piece, { kind: 'Hex', hex });
            dispatchMove(move);
          }
        }
        return;
      }

      if (target.kind === 'townKey' && active !== null) {
        const hexEl = elements.find((el) => el.hasAttribute('data-drop-hex'));
        if (hexEl) {
          const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
          if (!Number.isNaN(hex)) {
            dispatchMove({
              $type: 'FormTown',
              player: active.faction,
              token: target.tileId,
              hex,
            });
          }
        }
        return;
      }

      if (target.kind === 'bridge') {
        const bridgeEl = elements.find((el) => el.hasAttribute('data-drop-bridge'));
        if (bridgeEl) {
          const raw = bridgeEl.getAttribute('data-drop-bridge') ?? '';
          const [aStr, bStr] = raw.split('-');
          const hexA = Number.parseInt(aStr ?? '', 10);
          const hexB = Number.parseInt(bStr ?? '', 10);
          if (!Number.isNaN(hexA) && !Number.isNaN(hexB)) {
            dispatchMove({
              $type: 'PlaceBridge',
              player: target.faction,
              hexA,
              hexB,
            });
          }
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [drag, state, active]);

  const handleHexActivate = (hex: number) => {
    // Power offers: clicking anywhere else on the map declines the current power offer
    if (state.powerOffers.length > 0) {
      const offer = state.powerOffers[0]!;
      dispatchMove({ $type: 'DeclinePower', player: offer.player });
      return;
    }

    // 1. Active selection target (tap-to-select + tap-destination)
    if (selection !== null) {
      if (selection.kind === 'piece') {
        const move = Rules.moveTo(state, selection.piece, { kind: 'Hex', hex });
        if (dispatchMove(move)) return;
      } else if (selection.kind === 'townKey' && active !== null) {
        if (
          dispatchMove({
            $type: 'FormTown',
            player: active.faction,
            token: selection.tileId,
            hex,
          })
        ) {
          return;
        }
      } else if (selection.kind === 'bonus') {
        const move = Rules.bonusMove(selection.faction, selection.bonus, { kind: 'Hex', hex });
        if (dispatchMove(move)) return;
      }
      defaultInteractionStore.clearSelection();
      return;
    }

    if (active === null) return;

    // 2. Starting dwelling placement
    if (state.phase === 'PlacingDwellings') {
      const piece =
        active.faction === 'Atlanteans'
          ? playerNextBuilding(active, 'Stronghold')
          : playerNextBuilding(active, 'Dwelling');
      if (piece) {
        dispatchMove({ $type: 'PlaceStartingDwelling', dwelling: piece, hex });
      }
      return;
    }

    // 3. Free / SettingUp terrain edit
    if (state.phase === 'SettingUp' || isPlanning(state)) {
      const piece = state.map[hex];
      if (!piece) {
        defaultInteractionStore.openHexMenu(hex, 'transform');
        return;
      }
    }

    // 4. Spades pending
    if (spadesPending(state)) {
      if (active.spadesOwed > 0) {
        const choices = Rules.transformChoices(state, active.faction, hex);
        if (choices.length === 1) {
          dispatchMove(choices[0]!.move);
        } else if (choices.length > 1) {
          defaultInteractionStore.openHexMenu(hex, 'transform');
        }
        return;
      }
      const dwelling = playerNextBuilding(active, 'Dwelling');
      if (dwelling && Rules.spadedBuildTargets(state, active.faction).includes(hex)) {
        dispatchMove({ $type: 'BuildOnSpadedHex', dwelling, hex });
      }
      return;
    }

    // 5. Free dwelling owed (Wisps / Snow Shamans)
    if (active.lakeDwellingOwed || (active.iceMassesOwed && active.iceMassesOwed.length > 0)) {
      const dwelling = playerNextBuilding(active, 'Dwelling');
      if (dwelling) {
        dispatchMove({ $type: 'PlaceFreeDwelling', dwelling, hex });
      }
      return;
    }

    // 6. Playing: clicking own building opens upgrade bar; clicking empty land hex builds or opens wheel
    if (state.phase === 'Playing') {
      const existing = state.map[hex];
      if (existing !== null && existing !== undefined && existing.owner === active.faction) {
        const targets = UPGRADE_TARGETS[existing.kind];
        if (targets && targets.length > 0) {
          defaultInteractionStore.openHexMenu(hex, 'upgrade');
        }
        return;
      }

      if (existing === null && state.hexTerrain[hex] !== 'River') {
        // Direct build if already legal on home terrain
        const dwelling = playerNextBuilding(active, 'Dwelling');
        if (
          dwelling !== null &&
          applyMove(state, { $type: 'BuildDwelling', dwelling, hex }).accepted
        ) {
          dispatchMove({ $type: 'BuildDwelling', dwelling, hex });
          return;
        }
        // Otherwise open color wheel if transform choices exist
        const choices = Rules.transformChoices(state, active.faction, hex);
        if (choices.length === 1) {
          dispatchMove(choices[0]!.move);
        } else if (choices.length > 1) {
          defaultInteractionStore.openHexMenu(hex, 'transform');
        }
      }
    }
  };

  const neutrals = neutralsOf(state);
  const wyrmHexes = wyrmTokenHexes(state);
  const activePowerOffer = state.powerOffers[0] ?? null;

  // Upgrade menu options when pendingHexMenu.kind === 'upgrade'
  const upgradeMenuData = useMemo(() => {
    if (pendingHexMenu?.kind !== 'upgrade' || active === null) return null;
    const hex = pendingHexMenu.hex;
    const existing = state.map[hex];
    if (!existing || existing.owner !== active.faction) return null;
    const kinds = UPGRADE_TARGETS[existing.kind] ?? [];
    const options = kinds
      .map((kind) => {
        const piece = playerNextBuilding(active, kind);
        if (!piece) return null;
        const move: Move = { $type: 'UpgradeBuilding', building: piece, hex };
        const accepted = applyMove(state, move).accepted;
        const cost = Rules.upgradeCost(state, kind, active.faction, hex);
        return { kind, piece, move, accepted, cost };
      })
      .filter((o): o is NonNullable<typeof o> => o !== null);
    return options.length > 0 ? { hex, options } : null;
  }, [pendingHexMenu, state, active]);

  return (
    <div className={`relative flex h-full w-full items-center justify-center ${className}`}>
      <svg
        viewBox={bounds.viewBox}
        className="h-full max-h-full w-full select-none"
        role="region"
        aria-label="Terra Mystica hex map"
      >
        {/* Layer 1: Hex tiles (river + land) */}
        {Array.from({ length: hexCount }, (_, hex) => {
          const terrain = state.hexTerrain[hex]!;
          const c = centers[hex]!;
          const points = hexPointsString(c.x, c.y, HEX_RADIUS);
          const isHighlighted = highlightedHexes.has(hex);
          const isRiver = terrain === 'River';
          const coord = hexName(state, hex);
          const piece = state.map[hex];
          const ariaLabel = `${coord} ${terrain}${
            piece ? `, ${factionName(piece.owner)} ${piece.kind}` : ''
          }${isHighlighted ? ' (legal target)' : ''}`;

          return (
            <g
              key={hex}
              data-drop-hex={hex}
              role="button"
              tabIndex={0}
              aria-label={ariaLabel}
              onClick={() => handleHexActivate(hex)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleHexActivate(hex);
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
            </g>
          );
        })}

        {/* Layer 2: Placed bridges */}
        {state.bridges.map((bridge, i) => {
          const t = bridgeTransform(state.layout, bridge.hexA, bridge.hexB, HEX_RADIUS);
          const ownerPlayer = isInGame(state, bridge.owner) ? playerOf(state, bridge.owner) : null;
          const fill = ownerPlayer ? PLAYER_COLORS[playerColor(ownerPlayer)] : '#f1f5f8';
          return (
            <g
              key={`br-${i}`}
              transform={`translate(${t.cx}, ${t.cy}) rotate(${t.angleDeg})`}
              pointerEvents="none"
            >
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
        {neutrals.bridges.map((bridge, i) => {
          const t = bridgeTransform(state.layout, bridge.hexA, bridge.hexB, HEX_RADIUS);
          return (
            <g
              key={`nbr-${i}`}
              transform={`translate(${t.cx}, ${t.cy}) rotate(${t.angleDeg})`}
              pointerEvents="none"
            >
              <rect
                x={-t.length / 2}
                y={-t.width / 2}
                width={t.length}
                height={t.width}
                rx={4}
                fill="#9ca3af"
                stroke={PIECE_OUTLINE}
                strokeWidth={t.outlineWidth * 1.4}
              />
            </g>
          );
        })}

        {/* Layer 3: Glowing bridge placement spots */}
        {bridgeSpotList.map(({ hexA, hexB }) => {
          const t = bridgeTransform(state.layout, hexA, hexB, HEX_RADIUS);
          const bridgeOwner: Faction | null =
            activeTarget?.kind === 'bridge' ? activeTarget.faction : (active?.faction ?? null);
          return (
            <g
              key={`spot-${hexA}-${hexB}`}
              data-drop-bridge={`${hexA}-${hexB}`}
              role="button"
              tabIndex={0}
              aria-label={`Place bridge between ${hexName(state, hexA)} and ${hexName(state, hexB)}`}
              transform={`translate(${t.cx}, ${t.cy}) rotate(${t.angleDeg})`}
              onClick={() => {
                if (bridgeOwner) {
                  dispatchMove({ $type: 'PlaceBridge', player: bridgeOwner, hexA, hexB });
                }
              }}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && bridgeOwner) {
                  e.preventDefault();
                  dispatchMove({ $type: 'PlaceBridge', player: bridgeOwner, hexA, hexB });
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
                fill="rgba(251, 186, 37, 0.35)"
                stroke="#fbba25"
                strokeWidth={4}
                strokeDasharray="8 4"
              />
            </g>
          );
        })}

        {/* Layer 4: Lava stacks & Wyrm tokens */}
        {Array.from({ length: hexCount }, (_, hex) => {
          const lava = lavaAt(state, hex);
          if (lava <= 0) return null;
          const c = centers[hex]!;
          return (
            <g
              key={`lava-${hex}`}
              transform={`translate(${c.x - 28}, ${c.y - 28})`}
              pointerEvents="none"
            >
              <circle r={16} fill="#e2702c" stroke="#1b1b1b" strokeWidth={3} />
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={16}
                fontWeight={800}
                fill="#ffffff"
              >
                {lava}
              </text>
            </g>
          );
        })}

        {wyrmHexes.map((hex, i) => {
          const c = centers[hex];
          if (!c) return null;
          return (
            <circle
              key={`wyrm-${i}`}
              cx={c.x}
              cy={c.y}
              r={18}
              fill="#8f3d9a"
              stroke="#1b1b1b"
              strokeWidth={3.5}
              pointerEvents="none"
            />
          );
        })}

        {/* Layer 5: Buildings & Neutral dwellings (sorted top-to-bottom by y for isometric depth) */}
        {Array.from({ length: hexCount }, (_, hex) => {
          const piece = state.map[hex];
          const c = centers[hex]!;
          if (piece) {
            return <g key={`p-${hex}`}>{renderInlinePiece(piece, c.x, c.y, state)}</g>;
          }
          if (neutrals.hexes.includes(hex)) {
            const neutralData = getPieceRenderData('Dwelling', '#9ca3af', PIECE_OUTLINE);
            const scale = 0.84;
            return (
              <g
                key={`np-${hex}`}
                transform={`translate(${c.x - (neutralData.width * scale) / 2}, ${c.y - (neutralData.height * scale) / 2 - 4}) scale(${scale})`}
                pointerEvents="none"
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
          }
          return null;
        })}

        {/* Layer 6: Placed Town Keys */}
        {state.placedKeys.map((pk, i) => {
          const c = centers[pk.hex];
          const tile = KEY_TILES[pk.tile.id];
          if (!c || !tile) return null;
          return (
            <g
              key={`key-${i}`}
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

        {/* Layer 7: Power Offer chip over the triggering hex */}
        {activePowerOffer && centers[activePowerOffer.hex] && (
          <g
            transform={`translate(${centers[activePowerOffer.hex]!.x}, ${centers[activePowerOffer.hex]!.y - 10})`}
          >
            <g
              role="button"
              tabIndex={0}
              aria-label={`${factionName(activePowerOffer.player)}: accept ${activePowerOffer.power} power${
                activePowerOffer.power > 1 ? ` for ${activePowerOffer.power - 1} VP` : ''
              }`}
              onClick={(e) => {
                e.stopPropagation();
                dispatchMove({ $type: 'AcceptPower', player: activePowerOffer.player });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  dispatchMove({ $type: 'AcceptPower', player: activePowerOffer.player });
                }
              }}
              className="cursor-pointer"
            >
              <rect
                x={-72}
                y={-32}
                width={144}
                height={64}
                rx={14}
                fill="#24132e"
                stroke="#fbba25"
                strokeWidth={4}
              />
              <text x={0} y={-6} textAnchor="middle" fontSize={20} fontWeight={800} fill="#f0d27a">
                +{activePowerOffer.power} pw
                {activePowerOffer.power > 1 ? ` / -${activePowerOffer.power - 1} VP` : ''}
              </text>
              <text x={0} y={18} textAnchor="middle" fontSize={14} fontWeight={700} fill="#e2e8f0">
                {factionName(activePowerOffer.player)}
              </text>
            </g>
          </g>
        )}
      </svg>

      {/* Power offer quick decline button for touch clarity */}
      {activePowerOffer && (
        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/80 bg-slate-950/92 px-3 py-1.5 shadow-xl">
          <span className="text-xs font-semibold text-slate-200">
            {factionName(activePowerOffer.player)}: +{activePowerOffer.power} power
            {activePowerOffer.power > 1 ? ` (-${activePowerOffer.power - 1} VP)` : ''}
          </span>
          <button
            type="button"
            onClick={() => dispatchMove({ $type: 'AcceptPower', player: activePowerOffer.player })}
            className="cursor-pointer rounded-md bg-purple-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-purple-600"
          >
            Accept
          </button>
          <button
            type="button"
            onClick={() => dispatchMove({ $type: 'DeclinePower', player: activePowerOffer.player })}
            className="cursor-pointer rounded-md bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-100 hover:bg-slate-600"
          >
            Decline
          </button>
        </div>
      )}

      {/* Upgrade choice bar */}
      {upgradeMenuData && active && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Upgrade building"
          onClick={(e) => {
            if (e.target === e.currentTarget) defaultInteractionStore.closeHexMenu();
          }}
        >
          <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-amber-400 bg-slate-900/95 p-4 shadow-2xl">
            <div className="flex w-full items-center justify-between gap-4">
              <span className="text-sm font-bold text-slate-100">
                Upgrade on {hexName(state, upgradeMenuData.hex)}
              </span>
              <button
                type="button"
                onClick={() => defaultInteractionStore.closeHexMenu()}
                aria-label="Close upgrade menu"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                ✕
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {upgradeMenuData.options.map(({ kind, move, accepted, cost }) => (
                <button
                  key={kind}
                  type="button"
                  disabled={!accepted}
                  onClick={() => {
                    dispatchMove(move);
                    defaultInteractionStore.closeHexMenu();
                  }}
                  className={`flex items-center gap-2 rounded-lg border-2 px-3 py-2 transition ${
                    accepted
                      ? 'cursor-pointer border-amber-400 bg-slate-800 hover:bg-slate-700'
                      : 'cursor-not-allowed border-slate-700 bg-slate-900 opacity-45'
                  }`}
                >
                  <PieceSvg
                    kind={kind as RenderablePieceKind}
                    color={playerColor(active)}
                    size={34}
                  />
                  <div className="flex flex-col items-start">
                    <span className="text-xs font-bold text-slate-100">{kind}</span>
                    <div className="flex items-center gap-1">
                      {cost.coins > 0 && <IconSvg id="coin" size={18} count={cost.coins} />}
                      {cost.workers > 0 && <IconSvg id="worker" size={18} count={cost.workers} />}
                      {cost.priests > 0 && <IconSvg id="priest" size={18} count={cost.priests} />}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Transform / Edit Terrain Color Wheel */}
      {pendingHexMenu?.kind === 'transform' && active !== null && (
        <ColorWheelOverlay
          mode={state.phase === 'SettingUp' || isPlanning(state) ? 'editTerrain' : 'transform'}
          faction={active.faction}
          hex={pendingHexMenu.hex}
          title={`${state.phase === 'SettingUp' || isPlanning(state) ? 'Edit' : 'Transform'} ${hexName(state, pendingHexMenu.hex)}`}
          onClose={() => defaultInteractionStore.closeHexMenu()}
        />
      )}
    </div>
  );
}
