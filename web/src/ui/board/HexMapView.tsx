import { useEffect, useMemo } from 'react';
import {
  bridgeTransform,
  buildRiverBankShapes,
  factionLandscapeUrl,
  FRAME_COLORS,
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
  ALL_BUILDINGS,
  applyMove,
  factionName,
  factionSpadeCost,
  hasOffer,
  hexName,
  isBridged,
  isInGame,
  isPlanning,
  isTwoSidedLandscape,
  KEY_TILES,
  landBridgeEdges,
  landscapeHex,
  landscapeOnRiver,
  landscapeOnRiverForASpade,
  LandscapeOffer,
  lavaAt,
  layoutHexCount,
  layoutNeighbors,
  neutralsOf,
  playerBuildTerrain,
  playerColor,
  playerNextBuilding,
  playerOf,
  Rules,
  spadesPending,
  wyrmTokenHexes,
  type Bridge,
  type BonusSource,
  type Cost,
  type Faction,
  type GameState,
  type Move,
  type Piece,
  type PieceKind,
  type PlayerState,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
} from '@store/index';
import {
  animAnchorBridge,
  animAnchorHex,
  animAnchorKeyOn,
  animAnchorPiece,
} from '@ui/anim-anchors';
import { IconSvg, PieceSvg } from '@ui/primitives';
import { ColorWheelOverlay } from './ColorWheelOverlay';

export interface HexMapViewProps {
  readonly className?: string;
}

const NEUTRAL_PURPLE = '#8a3b8f';
const LAVA_LIFT_PER_DISC = 5;

const UPGRADE_TARGETS: Readonly<Partial<Record<PieceKind, readonly PieceKind[]>>> = {
  Dwelling: ['TradingPost'],
  TradingPost: ['Temple', 'Stronghold'],
  Temple: ['Sanctuary'],
};

function withLandscapeSide(state: GameState, move: Move): Move {
  if (move.$type === 'PlaceLandscape' && isTwoSidedLandscape(state, move.player)) {
    return { ...move, side: defaultInteractionStore.landscapeSideFor(move.player) };
  }
  if (
    move.$type === 'EditLandscape' &&
    move.hex !== null &&
    isTwoSidedLandscape(state, move.player)
  ) {
    return { ...move, side: defaultInteractionStore.landscapeSideFor(move.player) };
  }
  return move;
}

function dispatchMove(state: GameState, move: Move): boolean {
  const prepared = withLandscapeSide(state, move);
  const result = defaultHistoryStore.dispatch(prepared);
  if (result.accepted) {
    defaultInteractionStore.clearTransient();
  }
  return result.accepted;
}

/**
 * Intercepts Changelings Dwelling upgrades when Stronghold is built and both
 * `returnBesideStronghold: false` and `true` are accepted, opening the return-slot choice.
 */
function dispatchUpgradeOrChooseReturn(state: GameState, building: Piece, hex: number): boolean {
  if (building.owner === 'Changelings') {
    const rowMove: Move = {
      $type: 'UpgradeBuilding',
      building,
      hex,
      returnBesideStronghold: false,
    };
    const besideMove: Move = {
      $type: 'UpgradeBuilding',
      building,
      hex,
      returnBesideStronghold: true,
    };
    if (applyMove(state, rowMove).accepted && applyMove(state, besideMove).accepted) {
      defaultInteractionStore.clearSelection();
      defaultInteractionStore.closeHexMenu();
      defaultInteractionStore.setChangelingReturnChoice({ hex, building });
      return true;
    }
  }
  return dispatchMove(state, { $type: 'UpgradeBuilding', building, hex });
}

function activePlayerOf(state: GameState) {
  return state.activePlayer !== null && isInGame(state, state.activePlayer)
    ? playerOf(state, state.activePlayer)
    : null;
}

function formatCostLabel(parts: {
  coins?: number;
  workers?: number;
  priests?: number;
  steps?: number;
  tokens?: number;
  vp?: number;
}): string | null {
  const tokens: string[] = [];
  if (parts.workers && parts.workers > 0) tokens.push(`${parts.workers}w`);
  if (parts.coins && parts.coins > 0) tokens.push(`${parts.coins}c`);
  if (parts.priests && parts.priests > 0) tokens.push(`${parts.priests}p`);
  if (parts.steps && parts.steps > 0) tokens.push(`${parts.steps}st`);
  if (parts.tokens && parts.tokens > 0) tokens.push(`${parts.tokens}tok`);
  if (parts.vp && parts.vp !== 0) tokens.push(`${parts.vp}VP`);
  return tokens.length > 0 ? tokens.join(' ') : null;
}

function addCosts(a: Cost | null, b: Cost): { coins: number; workers: number; priests: number } {
  return {
    coins: (a?.coins ?? 0) + b.coins,
    workers: (a?.workers ?? 0) + b.workers,
    priests: (a?.priests ?? 0) + b.priests,
  };
}

function computeLandscapeCostLabel(
  state: GameState,
  player: PlayerState,
  hex: number,
): string | null {
  const faction = player.faction;
  if (state.spadedHexes.includes(hex) || hasOffer(player.landscapeOffers, LandscapeOffer.Portal)) {
    return null;
  }

  const reach = landscapeOnRiver(state, faction)
    ? { coins: 0, workers: 0, priests: 0 }
    : Rules.reachCost(state, faction, Rules.reachOf(state, faction, hex, true));

  if (faction === 'Acolytes') {
    return formatCostLabel({ ...reach, steps: 3 });
  }
  if (landscapeOnRiverForASpade(state, faction)) {
    const sc = factionSpadeCost(faction, player.spadeUpgrades);
    return formatCostLabel(addCosts(sc, reach));
  }
  if (faction === 'Riverwalkers') {
    return formatCostLabel({ ...reach, priests: reach.priests + 1 });
  }
  const buildTerrain = playerBuildTerrain(player);
  if (buildTerrain === null) return formatCostLabel(reach);

  if (buildTerrain === 'Volcano') {
    const price = Rules.volcanoPrice(state, faction, hex);
    if (price === null) return formatCostLabel(reach);
    if (faction === 'Firewalkers') {
      return formatCostLabel({ ...reach, vp: -price });
    }
    return formatCostLabel({ ...reach, tokens: price });
  }

  const tc = Rules.transformCost(state, faction, hex, buildTerrain);
  if (tc === null) return null;
  return formatCostLabel(addCosts(tc, reach));
}

function emberFlowNext(state: GameState, from: number, path: readonly number[]): number[] {
  const last = path.length > 0 ? path[path.length - 1]! : from;
  const result: number[] = [];
  const seen = new Set<number>();
  for (const n of layoutNeighbors(state.layout, last)) {
    if (seen.has(n) || n === from || path.includes(n)) continue;
    seen.add(n);
    const nextPath = [...path, n];
    if (
      applyMove(state, {
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from,
        path: nextPath,
      }).accepted
    ) {
      result.push(n);
      continue;
    }
    if (state.hexTerrain[n] === 'River') {
      const canCross = layoutNeighbors(state.layout, n).some(
        (m) =>
          m !== last &&
          m !== from &&
          !nextPath.includes(m) &&
          applyMove(state, {
            $type: 'LetLavaFlow',
            player: 'KingdomOfEmber',
            from,
            path: [...nextPath, m],
          }).accepted,
      );
      if (canCross) result.push(n);
    }
  }
  return result;
}

function emberFlowBridges(
  state: GameState,
  from: number,
  path: readonly number[],
): { readonly hexA: number; readonly hexB: number }[] {
  return Rules.bridgeEdges(state).filter(
    (edge) =>
      applyMove(state, {
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from,
        path,
        bridgeA: edge.hexA,
        bridgeB: edge.hexB,
      }).accepted,
  );
}

function moveBridgeTargets(
  state: GameState,
  faction: Faction,
  source: BonusSource,
  bridge: Bridge,
): { readonly hexA: number; readonly hexB: number }[] {
  const idx = state.bridges.findIndex(
    (b) => b.owner === bridge.owner && b.hexA === bridge.hexA && b.hexB === bridge.hexB,
  );
  if (idx < 0) return [];
  const lifted: GameState = {
    ...state,
    bridges: [...state.bridges.slice(0, idx), ...state.bridges.slice(idx + 1)],
  };
  return Rules.bridgeSpots(lifted, faction).filter(
    (edge) =>
      applyMove(state, {
        $type: 'BonusMoveBridge',
        player: faction,
        source,
        fromA: bridge.hexA,
        fromB: bridge.hexB,
        toA: edge.hexA,
        toB: edge.hexB,
      }).accepted,
  );
}

function renderInlinePiece(
  piece: Piece,
  cx: number,
  cy: number,
  state: GameState,
  lavaCount: number,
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

export function HexMapView({ className = '' }: HexMapViewProps) {
  const { state } = useHistoryStore();
  const {
    selection,
    drag,
    pendingHexMenu,
    witchesTownStepsChosen,
    emberFlow,
    wyrmRiverFirst,
    architectsBridgeMoving,
  } = useInteractionStore();

  // Live Ember Lava Flow preview state
  const displayState = useMemo(() => {
    if (
      emberFlow !== null &&
      state.phase === 'Playing' &&
      state.activePlayer === 'KingdomOfEmber'
    ) {
      return Rules.lavaFlowSoFar(state, 'KingdomOfEmber', emberFlow.from, emberFlow.path) ?? state;
    }
    return state;
  }, [state, emberFlow]);

  const active = activePlayerOf(state);
  const inSetup = state.phase === 'SettingUp';
  const hexCount = layoutHexCount(displayState.layout);
  const bounds = useMemo(
    () => layoutSvgBounds(displayState.layout, HEX_RADIUS),
    [displayState.layout],
  );

  const centers = useMemo(
    () =>
      Array.from({ length: hexCount }, (_, hex) => hexCenter(displayState.layout, hex, HEX_RADIUS)),
    [displayState.layout, hexCount],
  );

  // Precompute river bank shapes whenever layout or terrain changes
  const riverBanks = useMemo(() => {
    const map = new Map<number, ReturnType<typeof buildRiverBankShapes>>();
    for (let hex = 0; hex < hexCount; hex++) {
      if (displayState.hexTerrain[hex] !== 'River') continue;
      const c = centers[hex]!;
      const edges = landNeighborEdges(
        displayState.layout,
        hex,
        (n) => displayState.hexTerrain[n] !== 'River',
      );
      map.set(hex, buildRiverBankShapes(c.x, c.y, HEX_RADIUS, edges));
    }
    return map;
  }, [displayState.layout, displayState.hexTerrain, hexCount, centers]);

  // Active target (drag takes precedence over tap selection)
  const activeTarget = drag?.isDragging ? drag.target : selection;

  // Chaos Magicians Portal hexes
  const portalHexes = useMemo(() => {
    if (
      state.phase !== 'Playing' ||
      active === null ||
      !hasOffer(active.landscapeOffers, LandscapeOffer.Portal)
    ) {
      return new Set<number>();
    }
    const set = new Set<number>();
    for (let hex = 0; hex < hexCount; hex++) {
      if (applyMove(state, { $type: 'PlaceLandscape', player: active.faction, hex }).accepted) {
        set.add(hex);
      }
    }
    return set;
  }, [state, active, hexCount]);

  // 더 IKM Acolytes AltarVolcano hexes (RoundEndSpades)
  const altarVolcanoHexes = useMemo(() => {
    const set = new Set<number>();
    if (
      state.phase === 'RoundEndSpades' &&
      state.activePlayer === 'Acolytes' &&
      active !== null &&
      active.cultStepsOwed > 0
    ) {
      const altar = landscapeHex(state, 'Acolytes');
      if (altar !== null) {
        for (const n of layoutNeighbors(state.layout, altar)) {
          if (applyMove(state, { $type: 'AltarVolcano', player: 'Acolytes', hex: n }).accepted) {
            set.add(n);
          }
        }
      }
    }
    return set;
  }, [state, active]);

  // Compute highlighted hexes
  const highlightedHexes = useMemo(() => {
    const set = new Set<number>();

    // 1. Ember lava flow pathing
    if (
      emberFlow !== null &&
      state.phase === 'Playing' &&
      state.activePlayer === 'KingdomOfEmber'
    ) {
      if (!emberFlow.bridging) {
        for (const h of emberFlowNext(state, emberFlow.from, emberFlow.path)) {
          set.add(h);
        }
      }
      return set;
    }

    // 2. Neutral dwelling placement/move
    if (activeTarget?.kind === 'neutral' && activeTarget.piece === 'Dwelling') {
      for (let hex = 0; hex < hexCount; hex++) {
        if (
          hex !== activeTarget.fromHex &&
          applyMove(state, { $type: 'PlaceNeutralDwelling', hex }).accepted
        ) {
          set.add(hex);
        }
      }
      return set;
    }

    // 3. Setup Wyrm power token onto river
    if (
      inSetup &&
      activeTarget?.kind === 'powerToken' &&
      activeTarget.faction === 'ChildrenOfTheWyrm'
    ) {
      for (let hex = 0; hex < hexCount; hex++) {
        if (
          state.hexTerrain[hex] === 'River' &&
          applyMove(state, {
            $type: 'EditWyrmToken',
            player: activeTarget.faction,
            fromBowl: activeTarget.fromBowl,
            hex,
          }).accepted
        ) {
          set.add(hex);
        }
      }
      return set;
    }

    // 4. Bonus actions on map (Wyrm RiverTokens, SelkiesSpade, Sandstorm, Build, TradingPost)
    if (activeTarget?.kind === 'bonus') {
      if (activeTarget.bonus.action === 'RiverTokens') {
        for (let hex = 0; hex < hexCount; hex++) {
          if (state.hexTerrain[hex] !== 'River') continue;
          const trial: Move =
            wyrmRiverFirst !== null
              ? {
                  $type: 'BonusRiverTokens',
                  player: activeTarget.faction,
                  source: activeTarget.bonus.source,
                  hexA: wyrmRiverFirst,
                  hexB: hex,
                }
              : {
                  $type: 'BonusRiverTokens',
                  player: activeTarget.faction,
                  source: activeTarget.bonus.source,
                  hexA: hex,
                };
          if (applyMove(state, trial).accepted) set.add(hex);
        }
        return set;
      }
      if (activeTarget.bonus.action === 'SelkiesSpade' && active !== null) {
        const dwelling = playerNextBuilding(active, 'Dwelling');
        if (dwelling) {
          for (let hex = 0; hex < hexCount; hex++) {
            if (
              applyMove(state, {
                $type: 'BonusSelkiesBuild',
                dwelling,
                source: activeTarget.bonus.source,
                hex,
              }).accepted
            ) {
              set.add(hex);
            }
          }
        }
        return set;
      }
      const opts = Rules.bonusOptions(state, activeTarget.faction, activeTarget.bonus);
      for (const dest of opts.destinations) {
        if (dest.kind === 'Hex') set.add(dest.hex);
      }
      return set;
    }

    // 5. Piece selected/dragged (including Selkies dwelling while SelkiesSpade bonus is active)
    if (activeTarget?.kind === 'piece') {
      if (
        selection?.kind === 'bonus' &&
        selection.bonus.action === 'SelkiesSpade' &&
        activeTarget.piece.kind === 'Dwelling' &&
        activeTarget.piece.owner === selection.faction
      ) {
        for (let hex = 0; hex < hexCount; hex++) {
          if (
            applyMove(state, {
              $type: 'BonusSelkiesBuild',
              dwelling: activeTarget.piece,
              source: selection.bonus.source,
              hex,
            }).accepted
          ) {
            set.add(hex);
          }
        }
        return set;
      }
      if (inSetup) {
        for (let hex = 0; hex < hexCount; hex++) {
          const trial: Move =
            activeTarget.piece.kind === 'Landscape'
              ? withLandscapeSide(state, {
                  $type: 'EditLandscape',
                  player: activeTarget.piece.owner,
                  hex,
                })
              : { $type: 'EditBuilding', building: activeTarget.piece, hex };
          if (applyMove(state, trial).accepted) set.add(hex);
        }
        return set;
      }
      const opts = Rules.legalDestinations(state, activeTarget.piece);
      for (const dest of opts.destinations) {
        if (dest.kind === 'Hex') set.add(dest.hex);
      }
      return set;
    }

    // 6. Town key selected/dragged
    if (activeTarget?.kind === 'townKey' && active !== null) {
      if (inSetup) {
        for (let hex = 0; hex < hexCount; hex++) {
          if (
            applyMove(state, {
              $type: 'EditPlaceKey',
              player: active.faction,
              token: activeTarget.tileId,
              hex,
            }).accepted
          ) {
            set.add(hex);
          }
        }
        return set;
      }
      for (const town of Rules.formableTowns(state, active.faction)) {
        for (const h of town) {
          if (
            active.faction !== 'KingdomOfEmber' ||
            applyMove(state, {
              $type: 'FormTown',
              player: active.faction,
              token: activeTarget.tileId,
              hex: h,
            }).accepted
          ) {
            set.add(h);
          }
        }
      }
      for (const rt of Rules.riverTowns(state, active.faction)) {
        set.add(rt.riverHex);
      }
      return set;
    }

    // 7. Starting dwellings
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

    // 8. IKM Acolytes AltarVolcano
    if (altarVolcanoHexes.size > 0) {
      for (const h of altarVolcanoHexes) set.add(h);
      return set;
    }

    // 9. Kingdom of Ember lava owed (Playing or RoundEndSpades)
    if (
      (state.phase === 'Playing' || state.phase === 'RoundEndSpades') &&
      active !== null &&
      active.lavaOwed + active.lavaOwedAny > 0
    ) {
      for (let hex = 0; hex < hexCount; hex++) {
        if (applyMove(state, { $type: 'PlaceLava', player: active.faction, hex }).accepted) {
          set.add(hex);
        }
      }
      return set;
    }

    // 10. Chaos Magicians Portal
    if (portalHexes.size > 0) {
      for (const h of portalHexes) set.add(h);
      return set;
    }

    // 11. Spades pending
    if (spadesPending(state) && active !== null) {
      if (active.spadesOwed > 0) {
        for (const h of Rules.spadeTargets(state, active.faction)) set.add(h);
      } else {
        for (const h of Rules.spadedBuildTargets(state, active.faction)) set.add(h);
        for (const h of Rules.spadedLandscapeTargets(state, active.faction)) set.add(h);
      }
      return set;
    }

    // 12. Playing: free dwellings (Wisps / Snow Shamans) or formable towns
    if (state.phase === 'Playing' && active !== null) {
      if (active.lakeDwellingOwed) {
        const dwelling = playerNextBuilding(active, 'Dwelling');
        if (dwelling) {
          for (let hex = 0; hex < hexCount; hex++) {
            if (
              state.hexTerrain[hex] === 'Lake' &&
              applyMove(state, { $type: 'PlaceFreeDwelling', dwelling, hex }).accepted
            ) {
              set.add(hex);
            }
          }
        }
      } else if (active.iceMassesOwed && active.iceMassesOwed.length > 0) {
        const dwelling = playerNextBuilding(active, 'Dwelling');
        if (dwelling) {
          for (const mass of active.iceMassesOwed) {
            for (const hex of mass) {
              if (applyMove(state, { $type: 'PlaceFreeDwelling', dwelling, hex }).accepted) {
                set.add(hex);
              }
            }
          }
        }
      } else if (active.bridgesOwed === 0 && state.powerOffers.length === 0) {
        const firstKeyId = state.keyBank.findIndex((stack) => stack.length > 0);
        for (const town of Rules.formableTowns(state, active.faction)) {
          for (const h of town) {
            if (
              active.faction === 'KingdomOfEmber' &&
              firstKeyId >= 0 &&
              !applyMove(state, {
                $type: 'FormTown',
                player: 'KingdomOfEmber',
                token: firstKeyId,
                hex: h,
              }).accepted
            ) {
              continue;
            }
            set.add(h);
          }
        }
      }
    }

    return set;
  }, [
    state,
    active,
    activeTarget,
    selection,
    inSetup,
    hexCount,
    emberFlow,
    wyrmRiverFirst,
    portalHexes,
    altarVolcanoHexes,
  ]);

  // Landscape placement cost labels over legal hexes when a landscape token is selected/dragged
  const landscapeCostLabels = useMemo(() => {
    const map = new Map<number, string>();
    if (activeTarget?.kind !== 'piece' || activeTarget.piece.kind !== 'Landscape' || inSetup) {
      return map;
    }
    const owner = activeTarget.piece.owner;
    if (!isInGame(state, owner)) return map;
    const player = playerOf(state, owner);
    for (const hex of highlightedHexes) {
      const label = computeLandscapeCostLabel(state, player, hex);
      if (label !== null) map.set(hex, label);
    }
    return map;
  }, [state, activeTarget, highlightedHexes, inSetup]);

  // Architects movable own bridges (when MoveBridge bonus is active and no bridge picked yet)
  const architectsMovableBridges = useMemo(() => {
    if (
      selection?.kind !== 'bonus' ||
      selection.bonus.action !== 'MoveBridge' ||
      architectsBridgeMoving !== null
    ) {
      return [];
    }
    return state.bridges.filter(
      (b) =>
        b.owner === selection.faction &&
        moveBridgeTargets(state, selection.faction, selection.bonus.source, b).length > 0,
    );
  }, [state, selection, architectsBridgeMoving]);

  // Glowing bridge placement spots
  const bridgeSpotList = useMemo((): { readonly hexA: number; readonly hexB: number }[] => {
    // 1. Ember flow bridging
    if (emberFlow !== null && emberFlow.bridging) {
      return emberFlowBridges(state, emberFlow.from, emberFlow.path);
    }
    // 2. Architects MoveBridge destination spots
    if (
      selection?.kind === 'bonus' &&
      selection.bonus.action === 'MoveBridge' &&
      architectsBridgeMoving !== null
    ) {
      return moveBridgeTargets(
        state,
        selection.faction,
        selection.bonus.source,
        architectsBridgeMoving,
      );
    }
    // 3. Calculator neutral bridge spots
    if (activeTarget?.kind === 'neutral' && activeTarget.piece === 'Bridge') {
      return Rules.bridgeEdges(state).filter((edge) => !isBridged(state, edge.hexA, edge.hexB));
    }
    // 4. Player bridge selected/dragged (normal or Setup)
    if (activeTarget?.kind === 'bridge') {
      if (inSetup) {
        return Rules.bridgeSpots(state, activeTarget.faction);
      }
      return [
        ...Rules.bridgeSpots(state, activeTarget.faction),
        ...landBridgeEdges(state, activeTarget.faction),
      ];
    }
    // 5. Bridges owed
    if (active !== null && active.bridgesOwed > 0) {
      return [
        ...Rules.bridgeSpots(state, active.faction),
        ...landBridgeEdges(state, active.faction),
      ];
    }
    return [];
  }, [state, active, activeTarget, selection, architectsBridgeMoving, emberFlow, inSetup]);

  // Ember flow finish helper
  const finishEmberFlow = (from: number, path: readonly number[]) => {
    if (path.length === 0) {
      defaultInteractionStore.setEmberFlow(null);
      return;
    }
    if (
      !applyMove(state, {
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from,
        path,
      }).accepted
    ) {
      return;
    }
    const bridges = emberFlowBridges(state, from, path);
    if (bridges.length > 0) {
      defaultInteractionStore.setEmberFlow({ from, path, bridging: true, bridge: null });
      return;
    }
    defaultInteractionStore.setEmberFlow(null);
    dispatchMove(state, {
      $type: 'LetLavaFlow',
      player: 'KingdomOfEmber',
      from,
      path,
    });
  };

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

      // Neutral piece drops
      if (target.kind === 'neutral') {
        if (target.piece === 'Priest') {
          const slotEl = elements.find((el) => el.hasAttribute('data-drop-priest-track'));
          if (slotEl) {
            const track = slotEl.getAttribute('data-drop-priest-track') as
              'Fire' | 'Water' | 'Earth' | 'Air' | null;
            const slotStr = slotEl.getAttribute('data-drop-priest-slot');
            if (track && slotStr !== null) {
              const slot = Number.parseInt(slotStr, 10);
              if (target.fromPriestSlot) {
                const [oldTrack, oldSlot] = target.fromPriestSlot;
                if (oldTrack !== track || oldSlot !== slot) {
                  defaultHistoryStore.dispatch({
                    $type: 'RemoveNeutralPriest',
                    track: oldTrack,
                    slot: oldSlot,
                  });
                  dispatchMove(state, { $type: 'PlaceNeutralPriest', track, slot });
                }
              } else {
                dispatchMove(state, { $type: 'PlaceNeutralPriest', track, slot });
              }
            }
          }
          return;
        }
        if (target.piece === 'Bridge') {
          const bridgeEl = elements.find((el) => el.hasAttribute('data-drop-bridge'));
          if (bridgeEl) {
            const [aStr, bStr] = (bridgeEl.getAttribute('data-drop-bridge') ?? '').split('-');
            const hexA = Number.parseInt(aStr ?? '', 10);
            const hexB = Number.parseInt(bStr ?? '', 10);
            if (!Number.isNaN(hexA) && !Number.isNaN(hexB)) {
              if (target.fromEdge) {
                defaultHistoryStore.dispatch({
                  $type: 'RemoveNeutralBridge',
                  hexA: target.fromEdge[0],
                  hexB: target.fromEdge[1],
                });
              }
              dispatchMove(state, { $type: 'PlaceNeutralBridge', hexA, hexB });
            }
          }
          return;
        }
        if (target.piece === 'Dwelling') {
          const hexEl = elements.find((el) => el.hasAttribute('data-drop-hex'));
          if (hexEl) {
            const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
            if (!Number.isNaN(hex) && hex !== target.fromHex) {
              if (target.fromHex !== undefined) {
                defaultHistoryStore.dispatch({
                  $type: 'RemoveNeutralDwelling',
                  hex: target.fromHex,
                });
              }
              dispatchMove(state, { $type: 'PlaceNeutralDwelling', hex });
            }
          }
          return;
        }
      }

      // Power token drop onto river hex (Setup Wyrm)
      if (target.kind === 'powerToken' && inSetup) {
        const hexEl = elements.find((el) => el.hasAttribute('data-drop-hex'));
        if (hexEl) {
          const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
          if (!Number.isNaN(hex) && state.hexTerrain[hex] === 'River') {
            dispatchMove(state, {
              $type: 'EditWyrmToken',
              player: target.faction,
              fromBowl: target.fromBowl,
              hex,
            });
          }
        }
        return;
      }

      if (target.kind === 'piece') {
        if (target.piece.kind === 'Priest') {
          const slotEl = elements.find((el) => el.hasAttribute('data-drop-priest-track'));
          if (slotEl) {
            const track = slotEl.getAttribute('data-drop-priest-track');
            const slotStr = slotEl.getAttribute('data-drop-priest-slot');
            if (track && slotStr !== null) {
              const slot = Number.parseInt(slotStr, 10);
              if (inSetup) {
                dispatchMove(state, {
                  $type: 'EditPlacePriest',
                  priest: target.piece,
                  track: track as 'Fire' | 'Water' | 'Earth' | 'Air',
                  slot,
                });
              } else {
                const move = Rules.moveTo(state, target.piece, {
                  kind: 'PriestSlot',
                  track: track as 'Fire' | 'Water' | 'Earth' | 'Air',
                  slot,
                });
                dispatchMove(state, move);
              }
            }
          }
          return;
        }
        const hexEl = elements.find((el) => el.hasAttribute('data-drop-hex'));
        if (hexEl) {
          const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
          if (!Number.isNaN(hex)) {
            if (inSetup) {
              if (target.piece.kind === 'Landscape') {
                dispatchMove(state, {
                  $type: 'EditLandscape',
                  player: target.piece.owner,
                  hex,
                });
              } else {
                dispatchMove(state, {
                  $type: 'EditBuilding',
                  building: target.piece,
                  hex,
                });
              }
              return;
            }
            // Selkies stronghold build
            const curSel = defaultInteractionStore.getSnapshot().selection;
            if (
              curSel?.kind === 'bonus' &&
              curSel.bonus.action === 'SelkiesSpade' &&
              target.piece.kind === 'Dwelling' &&
              target.piece.owner === curSel.faction
            ) {
              dispatchMove(state, {
                $type: 'BonusSelkiesBuild',
                dwelling: target.piece,
                source: curSel.bonus.source,
                hex,
              });
              return;
            }
            const move = Rules.moveTo(state, target.piece, { kind: 'Hex', hex });
            if (move.$type === 'UpgradeBuilding') {
              dispatchUpgradeOrChooseReturn(state, move.building, move.hex);
            } else {
              dispatchMove(state, move);
            }
          }
        }
        return;
      }

      if (target.kind === 'townKey' && active !== null) {
        const hexEl = elements.find((el) => el.hasAttribute('data-drop-hex'));
        if (hexEl) {
          const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
          if (!Number.isNaN(hex)) {
            if (inSetup) {
              dispatchMove(state, {
                $type: 'EditPlaceKey',
                player: active.faction,
                token: target.tileId,
                hex,
              });
            } else {
              dispatchMove(state, {
                $type: 'FormTown',
                player: active.faction,
                token: target.tileId,
                hex,
              });
            }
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
            const curSel = defaultInteractionStore.getSnapshot().selection;
            const moving = defaultInteractionStore.getSnapshot().architectsBridgeMoving;
            if (
              curSel?.kind === 'bonus' &&
              curSel.bonus.action === 'MoveBridge' &&
              moving !== null
            ) {
              dispatchMove(state, {
                $type: 'BonusMoveBridge',
                player: curSel.faction,
                source: curSel.bonus.source,
                fromA: moving.hexA,
                fromB: moving.hexB,
                toA: hexA,
                toB: hexB,
              });
              return;
            }
            if (inSetup) {
              if (target.fromEdge) {
                defaultHistoryStore.dispatch({
                  $type: 'EditBridge',
                  player: target.faction,
                  hexA: target.fromEdge[0],
                  hexB: target.fromEdge[1],
                  place: false,
                });
              }
              dispatchMove(state, {
                $type: 'EditBridge',
                player: target.faction,
                hexA,
                hexB,
                place: true,
              });
              return;
            }
            dispatchMove(state, {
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
  }, [drag, state, active, inSetup]);

  const handleBridgeSpotClick = (hexA: number, hexB: number) => {
    // 1. Ember lava flow bridging toggle
    if (emberFlow !== null && emberFlow.bridging) {
      const same =
        emberFlow.bridge !== null && emberFlow.bridge[0] === hexA && emberFlow.bridge[1] === hexB;
      defaultInteractionStore.setEmberFlow({
        ...emberFlow,
        bridge: same ? null : [hexA, hexB],
      });
      return;
    }
    // 2. Architects MoveBridge
    if (
      selection?.kind === 'bonus' &&
      selection.bonus.action === 'MoveBridge' &&
      architectsBridgeMoving !== null
    ) {
      dispatchMove(state, {
        $type: 'BonusMoveBridge',
        player: selection.faction,
        source: selection.bonus.source,
        fromA: architectsBridgeMoving.hexA,
        fromB: architectsBridgeMoving.hexB,
        toA: hexA,
        toB: hexB,
      });
      return;
    }
    // 3. Neutral bridge
    if (activeTarget?.kind === 'neutral' && activeTarget.piece === 'Bridge') {
      if (activeTarget.fromEdge) {
        defaultHistoryStore.dispatch({
          $type: 'RemoveNeutralBridge',
          hexA: activeTarget.fromEdge[0],
          hexB: activeTarget.fromEdge[1],
        });
      }
      dispatchMove(state, { $type: 'PlaceNeutralBridge', hexA, hexB });
      return;
    }
    // 4. Setup EditBridge
    const bridgeOwner: Faction | null =
      activeTarget?.kind === 'bridge' ? activeTarget.faction : (active?.faction ?? null);
    if (!bridgeOwner) return;
    if (inSetup) {
      if (activeTarget?.kind === 'bridge' && activeTarget.fromEdge) {
        defaultHistoryStore.dispatch({
          $type: 'EditBridge',
          player: bridgeOwner,
          hexA: activeTarget.fromEdge[0],
          hexB: activeTarget.fromEdge[1],
          place: false,
        });
      }
      dispatchMove(state, { $type: 'EditBridge', player: bridgeOwner, hexA, hexB, place: true });
      return;
    }
    dispatchMove(state, { $type: 'PlaceBridge', player: bridgeOwner, hexA, hexB });
  };

  const handleHexActivate = (hex: number) => {
    // Power offers: clicking anywhere else on the map declines the current power offer
    if (state.powerOffers.length > 0) {
      const offer = state.powerOffers[0]!;
      dispatchMove(state, { $type: 'DeclinePower', player: offer.player });
      return;
    }

    // Witches town bonus: clicking map resets 3-steps track mode back to the two chips
    if (witchesTownStepsChosen) {
      defaultInteractionStore.setWitchesTownStepsChosen(false);
      return;
    }

    // 1. Ember Lava Flow active
    if (
      emberFlow !== null &&
      state.phase === 'Playing' &&
      state.activePlayer === 'KingdomOfEmber'
    ) {
      if (emberFlow.bridging) return;
      const { from, path } = emberFlow;
      if (path.length > 0 && hex === path[path.length - 1]) {
        defaultInteractionStore.setEmberFlow({
          from,
          path: path.slice(0, -1),
          bridging: false,
          bridge: null,
        });
        return;
      }
      if (path.length === 0 && hex === from) {
        defaultInteractionStore.setEmberFlow(null);
        return;
      }
      const next = emberFlowNext(state, from, path);
      if (next.includes(hex)) {
        const updatedPath = [...path, hex];
        if (emberFlowNext(state, from, updatedPath).length === 0) {
          finishEmberFlow(from, updatedPath);
        } else {
          defaultInteractionStore.setEmberFlow({
            from,
            path: updatedPath,
            bridging: false,
            bridge: null,
          });
        }
      }
      return;
    }

    // 2. Neutral dwelling selection / move / placement
    const neutralsNow = neutralsOf(state);
    if (selection?.kind === 'neutral' && selection.piece === 'Dwelling') {
      if (hex === selection.fromHex) {
        defaultInteractionStore.clearSelection();
        return;
      }
      if (applyMove(state, { $type: 'PlaceNeutralDwelling', hex }).accepted) {
        if (selection.fromHex !== undefined) {
          defaultHistoryStore.dispatch({ $type: 'RemoveNeutralDwelling', hex: selection.fromHex });
        }
        dispatchMove(state, { $type: 'PlaceNeutralDwelling', hex });
        return;
      }
      defaultInteractionStore.clearSelection();
      return;
    }
    if (selection === null && neutralsNow.hexes.includes(hex)) {
      defaultInteractionStore.select({ kind: 'neutral', piece: 'Dwelling', fromHex: hex });
      return;
    }

    // 3. Active selection target (tap-to-select + tap-destination)
    if (selection !== null) {
      if (selection.kind === 'powerToken' && inSetup) {
        if (state.hexTerrain[hex] === 'River') {
          dispatchMove(state, {
            $type: 'EditWyrmToken',
            player: selection.faction,
            fromBowl: selection.fromBowl,
            hex,
          });
        } else {
          defaultInteractionStore.clearSelection();
        }
        return;
      }

      if (selection.kind === 'piece') {
        if (inSetup) {
          const move: Move =
            selection.piece.kind === 'Landscape'
              ? { $type: 'EditLandscape', player: selection.piece.owner, hex }
              : { $type: 'EditBuilding', building: selection.piece, hex };
          if (dispatchMove(state, move)) return;
          defaultInteractionStore.clearSelection();
          return;
        }
        const move = Rules.moveTo(state, selection.piece, { kind: 'Hex', hex });
        if (move.$type === 'UpgradeBuilding') {
          if (dispatchUpgradeOrChooseReturn(state, move.building, move.hex)) return;
        } else if (dispatchMove(state, move)) {
          return;
        }
      } else if (selection.kind === 'townKey' && active !== null) {
        const move: Move = inSetup
          ? { $type: 'EditPlaceKey', player: active.faction, token: selection.tileId, hex }
          : { $type: 'FormTown', player: active.faction, token: selection.tileId, hex };
        if (dispatchMove(state, move)) return;
      } else if (selection.kind === 'bonus') {
        if (selection.bonus.action === 'RiverTokens') {
          if (wyrmRiverFirst === hex) {
            defaultInteractionStore.setWyrmRiverFirst(null);
            return;
          }
          if (highlightedHexes.has(hex)) {
            if (wyrmRiverFirst !== null) {
              dispatchMove(state, {
                $type: 'BonusRiverTokens',
                player: selection.faction,
                source: selection.bonus.source,
                hexA: wyrmRiverFirst,
                hexB: hex,
              });
            } else {
              defaultInteractionStore.setWyrmRiverFirst(hex);
            }
          }
          return;
        }
        if (selection.bonus.action === 'SelkiesSpade' && active !== null) {
          const dwelling = playerNextBuilding(active, 'Dwelling');
          if (
            dwelling &&
            dispatchMove(state, {
              $type: 'BonusSelkiesBuild',
              dwelling,
              source: selection.bonus.source,
              hex,
            })
          ) {
            return;
          }
          defaultInteractionStore.clearSelection();
          return;
        }
        const move = Rules.bonusMove(selection.faction, selection.bonus, { kind: 'Hex', hex });
        if (dispatchMove(state, move)) return;
      }
      defaultInteractionStore.clearSelection();
      return;
    }

    if (active === null) return;

    // 4. Starting dwelling placement
    if (state.phase === 'PlacingDwellings') {
      const piece =
        active.faction === 'Atlanteans'
          ? playerNextBuilding(active, 'Stronghold')
          : playerNextBuilding(active, 'Dwelling');
      if (piece) {
        dispatchMove(state, { $type: 'PlaceStartingDwelling', dwelling: piece, hex });
      }
      return;
    }

    // 5. Edit Position (SettingUp)
    if (inSetup) {
      const piece = state.map[hex];
      if (piece !== null && piece !== undefined && piece.owner === active.faction) {
        defaultInteractionStore.openHexMenu(hex, 'setupReplace');
        return;
      }
      if (!piece && state.hexTerrain[hex] !== 'River') {
        defaultInteractionStore.openHexMenu(hex, 'transform');
        return;
      }
      return;
    }

    // 6. Planning / Free mode terrain edit on empty hex
    if (isPlanning(state)) {
      const piece = state.map[hex];
      if (!piece && state.hexTerrain[hex] !== 'River') {
        defaultInteractionStore.openHexMenu(hex, 'transform');
        return;
      }
    }

    // 7. 더 IKM Acolytes AltarVolcano
    if (altarVolcanoHexes.has(hex)) {
      dispatchMove(state, { $type: 'AltarVolcano', player: 'Acolytes', hex });
      return;
    }

    // 8. Kingdom of Ember PlaceLava
    if (
      (state.phase === 'Playing' || state.phase === 'RoundEndSpades') &&
      active.lavaOwed + active.lavaOwedAny > 0 &&
      highlightedHexes.has(hex)
    ) {
      dispatchMove(state, { $type: 'PlaceLava', player: active.faction, hex });
      return;
    }

    // 9. Chaos Magicians Portal
    if (portalHexes.has(hex)) {
      dispatchMove(state, { $type: 'PlaceLandscape', player: active.faction, hex });
      return;
    }

    // 10. Spades pending
    if (spadesPending(state)) {
      if (active.spadesOwed > 0) {
        const choices = Rules.transformChoices(state, active.faction, hex);
        if (choices.length === 1) {
          dispatchMove(state, choices[0]!.move);
        } else if (choices.length > 1) {
          defaultInteractionStore.openHexMenu(hex, 'transform');
        }
        return;
      }
      const dwelling = playerNextBuilding(active, 'Dwelling');
      if (dwelling && Rules.spadedBuildTargets(state, active.faction).includes(hex)) {
        dispatchMove(state, { $type: 'BuildOnSpadedHex', dwelling, hex });
      }
      return;
    }

    // 11. Free dwelling owed (Wisps / Snow Shamans)
    if (active.lakeDwellingOwed || (active.iceMassesOwed && active.iceMassesOwed.length > 0)) {
      const dwelling = playerNextBuilding(active, 'Dwelling');
      if (dwelling && highlightedHexes.has(hex)) {
        dispatchMove(state, { $type: 'PlaceFreeDwelling', dwelling, hex });
      }
      return;
    }

    // 12. Playing: clicking own building starts Ember flow (if lava + flowable) or opens upgrade bar; empty land builds or opens wheel
    if (state.phase === 'Playing') {
      const existing = state.map[hex];
      if (existing !== null && existing !== undefined && existing.owner === active.faction) {
        if (
          active.faction === 'KingdomOfEmber' &&
          lavaAt(state, hex) > 0 &&
          emberFlowNext(state, hex, []).length > 0
        ) {
          defaultInteractionStore.setEmberFlow({
            from: hex,
            path: [],
            bridging: false,
            bridge: null,
          });
          return;
        }
        const targets = UPGRADE_TARGETS[existing.kind];
        if (targets && targets.length > 0) {
          defaultInteractionStore.openHexMenu(hex, 'upgrade');
        }
        return;
      }

      if (existing === null && state.hexTerrain[hex] !== 'River') {
        const dwelling = playerNextBuilding(active, 'Dwelling');
        if (
          dwelling !== null &&
          applyMove(state, { $type: 'BuildDwelling', dwelling, hex }).accepted
        ) {
          dispatchMove(state, { $type: 'BuildDwelling', dwelling, hex });
          return;
        }
        const choices = Rules.transformChoices(state, active.faction, hex);
        if (choices.length === 1) {
          dispatchMove(state, choices[0]!.move);
        } else if (choices.length > 1) {
          defaultInteractionStore.openHexMenu(hex, 'transform');
        }
      }
    }
  };

  const neutrals = neutralsOf(displayState);
  const wyrmHexes = wyrmTokenHexes(displayState);
  const activePowerOffer = state.powerOffers[0] ?? null;
  const canTakeCoinInstead =
    activePowerOffer !== null &&
    applyMove(state, { $type: 'TakeCoinInstead', player: activePowerOffer.player }).accepted;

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
        const accepted = applyMove(state, {
          $type: 'UpgradeBuilding',
          building: piece,
          hex,
        }).accepted;
        const cost = Rules.upgradeCost(state, kind, active.faction, hex);
        return { kind, piece, accepted, cost };
      })
      .filter((o): o is NonNullable<typeof o> => o !== null);
    return options.length > 0 ? { hex, options } : null;
  }, [pendingHexMenu, state, active]);

  // Setup Replace modal options when pendingHexMenu.kind === 'setupReplace'
  const setupReplaceData = useMemo(() => {
    if (pendingHexMenu?.kind !== 'setupReplace' || !inSetup || active === null) return null;
    const hex = pendingHexMenu.hex;
    const existing = state.map[hex];
    if (!existing || existing.owner !== active.faction) return null;
    const replacements =
      existing.kind === 'Landscape'
        ? []
        : ALL_BUILDINGS.filter((k) => k !== existing.kind)
            .map((kind) => {
              const piece = playerNextBuilding(active, kind);
              return piece ? { kind, piece } : null;
            })
            .filter((o): o is NonNullable<typeof o> => o !== null);
    const hasKey = state.placedKeys.some((pk) => pk.hex === hex);
    const canAddLava =
      existing.owner === 'KingdomOfEmber' &&
      existing.kind === 'Dwelling' &&
      applyMove(state, { $type: 'EditLava', hex }).accepted;
    return { hex, existing, replacements, hasKey, canAddLava };
  }, [pendingHexMenu, inSetup, state, active]);

  const witchesBonusHex =
    state.phase === 'Playing' && active !== null ? active.witchesTownBonusHex : null;

  const selectedNeutralOnMap =
    selection?.kind === 'neutral' &&
    (selection.fromHex !== undefined || selection.fromEdge !== undefined)
      ? selection
      : null;

  const selectedSetupBridge =
    inSetup && selection?.kind === 'bridge' && selection.fromEdge !== undefined ? selection : null;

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
          const terrain = displayState.hexTerrain[hex]!;
          const c = centers[hex]!;
          const points = hexPointsString(c.x, c.y, HEX_RADIUS);
          const isHighlighted = highlightedHexes.has(hex);
          const isNeutralHex = neutrals.hexes.includes(hex);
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
              onClick={() => handleHexActivate(hex)}
              onContextMenu={(e) => {
                if (isNeutralHex) {
                  e.preventDefault();
                  dispatchMove(state, { $type: 'RemoveNeutralDwelling', hex });
                } else if (inSetup && active !== null) {
                  const p = state.map[hex];
                  if (p && p.owner === active.faction) {
                    e.preventDefault();
                    if (p.kind === 'Landscape') {
                      dispatchMove(state, { $type: 'EditLandscape', player: p.owner, hex: null });
                    } else {
                      dispatchMove(state, { $type: 'EditBuilding', building: p, hex: null });
                    }
                  } else if (state.placedKeys.some((pk) => pk.hex === hex)) {
                    e.preventDefault();
                    dispatchMove(state, { $type: 'EditRemoveKey', hex });
                  }
                }
              }}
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

        {/* Layer 2: Placed bridges */}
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
                  dispatchMove(state, {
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
        {neutrals.bridges.map((bridge, i) => {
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
                dispatchMove(state, {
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
                handleBridgeSpotClick(hexA, hexB);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleBridgeSpotClick(hexA, hexB);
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
          const isNeutralHere = !piece && neutrals.hexes.includes(hex);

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
              {piece && renderInlinePiece(piece, c.x, c.y, displayState, lava)}

              {/* Neutral dwelling in NeutralBank.Purple */}
              {isNeutralHere &&
                (() => {
                  const neutralData = getPieceRenderData('Dwelling', NEUTRAL_PURPLE, PIECE_OUTLINE);
                  const scale = 0.84;
                  return (
                    <g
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

        {/* Layer 7: Witches Town Bonus chips (5 VP vs 3 Cult Steps) */}
        {witchesBonusHex !== null && active !== null && centers[witchesBonusHex] && (
          <g
            transform={`translate(${centers[witchesBonusHex]!.x}, ${centers[witchesBonusHex]!.y - 24})`}
          >
            {/* 5 VP chip */}
            <g
              role="button"
              tabIndex={0}
              aria-label="Choose 5 Victory Points"
              transform="translate(-44, 0)"
              opacity={witchesTownStepsChosen ? 0.5 : 1}
              onClick={(e) => {
                e.stopPropagation();
                defaultInteractionStore.setWitchesTownStepsChosen(false);
                dispatchMove(state, {
                  $type: 'ChooseTownBonus',
                  player: active.faction,
                  track: null,
                });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  defaultInteractionStore.setWitchesTownStepsChosen(false);
                  dispatchMove(state, {
                    $type: 'ChooseTownBonus',
                    player: active.faction,
                    track: null,
                  });
                }
              }}
              className="cursor-pointer"
            >
              <circle r={32} fill={PLAYER_COLORS.Green} stroke="#fbba25" strokeWidth={4} />
              <text
                x={0}
                y={-3}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={18}
                fontWeight={900}
                fill="#ffffff"
              >
                5 VP
              </text>
            </g>

            {/* 3 Cult Steps chip */}
            <g
              role="button"
              tabIndex={0}
              aria-label="Choose 3 Cult Steps"
              transform="translate(44, 0)"
              onClick={(e) => {
                e.stopPropagation();
                defaultInteractionStore.setWitchesTownStepsChosen(!witchesTownStepsChosen);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  defaultInteractionStore.setWitchesTownStepsChosen(!witchesTownStepsChosen);
                }
              }}
              className="cursor-pointer"
            >
              <circle
                r={32}
                fill={PLAYER_COLORS.Green}
                stroke={witchesTownStepsChosen ? '#ffffff' : '#fbba25'}
                strokeWidth={witchesTownStepsChosen ? 5 : 4}
              />
              <text
                x={0}
                y={-7}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={16}
                fontWeight={900}
                fill="#ffffff"
              >
                +3
              </text>
              <text
                x={0}
                y={12}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={12}
                fontWeight={800}
                fill="#fde68a"
              >
                Steps
              </text>
            </g>
          </g>
        )}

        {/* Layer 8: Power Offer chip (+ optional Nomads TakeCoinInstead chip) over triggering hex */}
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
                dispatchMove(state, { $type: 'AcceptPower', player: activePowerOffer.player });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  dispatchMove(state, { $type: 'AcceptPower', player: activePowerOffer.player });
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

            {canTakeCoinInstead && (
              <g
                role="button"
                tabIndex={0}
                aria-label={`${factionName(activePowerOffer.player)}: take 1 coin instead`}
                transform="translate(108, 0)"
                onClick={(e) => {
                  e.stopPropagation();
                  dispatchMove(state, {
                    $type: 'TakeCoinInstead',
                    player: activePowerOffer.player,
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    dispatchMove(state, {
                      $type: 'TakeCoinInstead',
                      player: activePowerOffer.player,
                    });
                  }
                }}
                className="cursor-pointer"
              >
                <circle r={30} fill="#b45309" stroke="#fbba25" strokeWidth={4} />
                <text
                  x={0}
                  y={1}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={18}
                  fontWeight={900}
                  fill="#fef3c7"
                >
                  +1c
                </text>
              </g>
            )}
          </g>
        )}
      </svg>

      {/* Power offer quick action bar (with Nomads +1 Coin option) */}
      {activePowerOffer && (
        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-full border border-amber-400/80 bg-slate-950/92 px-3 py-1.5 shadow-xl">
          <span className="text-xs font-semibold text-slate-200">
            {factionName(activePowerOffer.player)}: +{activePowerOffer.power} power
            {activePowerOffer.power > 1 ? ` (-${activePowerOffer.power - 1} VP)` : ''}
          </span>
          <button
            type="button"
            onClick={() =>
              dispatchMove(state, { $type: 'AcceptPower', player: activePowerOffer.player })
            }
            className="cursor-pointer rounded-md bg-purple-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-purple-600"
          >
            Accept
          </button>
          {canTakeCoinInstead && (
            <button
              type="button"
              onClick={() =>
                dispatchMove(state, { $type: 'TakeCoinInstead', player: activePowerOffer.player })
              }
              className="cursor-pointer rounded-md bg-amber-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-amber-500"
            >
              +1 Coin Instead
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              dispatchMove(state, { $type: 'DeclinePower', player: activePowerOffer.player })
            }
            className="cursor-pointer rounded-md bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-100 hover:bg-slate-600"
          >
            Decline
          </button>
        </div>
      )}

      {/* Ember Lava Flow control bar */}
      {emberFlow !== null &&
        state.phase === 'Playing' &&
        state.activePlayer === 'KingdomOfEmber' && (
          <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-full border border-orange-400/80 bg-slate-950/95 px-3.5 py-1.5 shadow-xl">
            <span className="text-xs font-semibold text-orange-200">
              {emberFlow.bridging
                ? emberFlow.bridge
                  ? 'Free bridge selected — confirm flow'
                  : 'Optional free bridge: click a lit spot or confirm'
                : `Lava Flow (${emberFlow.path.length} step${emberFlow.path.length === 1 ? '' : 's'})`}
            </span>
            {!emberFlow.bridging && emberFlow.path.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  defaultInteractionStore.setEmberFlow({
                    ...emberFlow,
                    path: emberFlow.path.slice(0, -1),
                  })
                }
                className="cursor-pointer rounded-md bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-100 hover:bg-slate-600"
              >
                Undo Step
              </button>
            )}
            {emberFlow.bridging ? (
              <button
                type="button"
                onClick={() => {
                  const { from, path, bridge } = emberFlow;
                  defaultInteractionStore.setEmberFlow(null);
                  dispatchMove(state, {
                    $type: 'LetLavaFlow',
                    player: 'KingdomOfEmber',
                    from,
                    path,
                    bridgeA: bridge ? bridge[0] : null,
                    bridgeB: bridge ? bridge[1] : null,
                  });
                }}
                className="cursor-pointer rounded-md bg-amber-500 px-3 py-1 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
              >
                Confirm Flow
              </button>
            ) : (
              <button
                type="button"
                disabled={
                  emberFlow.path.length === 0 ||
                  !applyMove(state, {
                    $type: 'LetLavaFlow',
                    player: 'KingdomOfEmber',
                    from: emberFlow.from,
                    path: emberFlow.path,
                  }).accepted
                }
                onClick={() => finishEmberFlow(emberFlow.from, emberFlow.path)}
                className="cursor-pointer rounded-md bg-amber-500 px-3 py-1 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                Done
              </button>
            )}
            <button
              type="button"
              onClick={() => defaultInteractionStore.setEmberFlow(null)}
              className="cursor-pointer rounded-md bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-600"
            >
              Cancel
            </button>
          </div>
        )}

      {/* Wyrm RiverTokens confirm/cancel bar */}
      {selection?.kind === 'bonus' && selection.bonus.action === 'RiverTokens' && (
        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-purple-400/80 bg-slate-950/95 px-3.5 py-1.5 shadow-xl">
          <span className="text-xs font-semibold text-purple-200">
            {wyrmRiverFirst !== null
              ? 'Click a second river hex, or Done for 1 token'
              : 'Click up to 2 river hexes'}
          </span>
          <button
            type="button"
            onClick={() =>
              dispatchMove(state, {
                $type: 'BonusRiverTokens',
                player: selection.faction,
                source: selection.bonus.source,
                hexA: wyrmRiverFirst,
              })
            }
            className="cursor-pointer rounded-md bg-amber-500 px-2.5 py-1 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
          >
            Done ({wyrmRiverFirst !== null ? '1' : '0'})
          </button>
          <button
            type="button"
            onClick={() => defaultInteractionStore.clearSelection()}
            className="cursor-pointer rounded-md bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-600"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Touch-friendly neutral piece move/remove bar */}
      {selectedNeutralOnMap && (
        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-purple-400/80 bg-slate-950/95 px-3.5 py-1.5 shadow-xl">
          <span className="text-xs font-semibold text-purple-200">
            Neutral {selectedNeutralOnMap.piece}: tap destination to move or
          </span>
          <button
            type="button"
            onClick={() => {
              if (selectedNeutralOnMap.fromHex !== undefined) {
                dispatchMove(state, {
                  $type: 'RemoveNeutralDwelling',
                  hex: selectedNeutralOnMap.fromHex,
                });
              } else if (selectedNeutralOnMap.fromEdge !== undefined) {
                dispatchMove(state, {
                  $type: 'RemoveNeutralBridge',
                  hexA: selectedNeutralOnMap.fromEdge[0],
                  hexB: selectedNeutralOnMap.fromEdge[1],
                });
              }
            }}
            className="cursor-pointer rounded-md bg-red-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-600"
          >
            Remove
          </button>
          <button
            type="button"
            onClick={() => defaultInteractionStore.clearSelection()}
            className="cursor-pointer rounded-md bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-600"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Touch-friendly Setup bridge move/remove bar */}
      {selectedSetupBridge && selectedSetupBridge.fromEdge && (
        <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/80 bg-slate-950/95 px-3.5 py-1.5 shadow-xl">
          <span className="text-xs font-semibold text-amber-200">
            Bridge selected: tap lit spot to move or
          </span>
          <button
            type="button"
            onClick={() =>
              dispatchMove(state, {
                $type: 'EditBridge',
                player: selectedSetupBridge.faction,
                hexA: selectedSetupBridge.fromEdge![0],
                hexB: selectedSetupBridge.fromEdge![1],
                place: false,
              })
            }
            className="cursor-pointer rounded-md bg-red-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-600"
          >
            Remove Bridge
          </button>
          <button
            type="button"
            onClick={() => defaultInteractionStore.clearSelection()}
            className="cursor-pointer rounded-md bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-600"
          >
            Cancel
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
              {upgradeMenuData.options.map(({ kind, piece, accepted, cost }) => (
                <button
                  key={kind}
                  type="button"
                  disabled={!accepted}
                  onClick={() => {
                    dispatchUpgradeOrChooseReturn(state, piece, upgradeMenuData.hex);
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

      {/* Setup Replace / Remove / Ember +1 Lava modal (touch-friendly Edit Position) */}
      {setupReplaceData && active && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit building on hex"
          onClick={(e) => {
            if (e.target === e.currentTarget) defaultInteractionStore.closeHexMenu();
          }}
        >
          <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl border-2 border-amber-400 bg-slate-900/95 p-4 shadow-2xl">
            <div className="flex w-full items-center justify-between gap-4">
              <span className="text-sm font-bold text-slate-100">
                Edit {setupReplaceData.existing.kind} on {hexName(state, setupReplaceData.hex)}
              </span>
              <button
                type="button"
                onClick={() => defaultInteractionStore.closeHexMenu()}
                aria-label="Close edit building menu"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                ✕
              </button>
            </div>

            {setupReplaceData.replacements.length > 0 && (
              <div className="flex w-full flex-col gap-1.5">
                <span className="text-[11px] font-semibold text-slate-300">Replace with:</span>
                <div className="flex flex-wrap items-center gap-2">
                  {setupReplaceData.replacements.map(({ kind, piece }) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        dispatchMove(state, {
                          $type: 'EditBuilding',
                          building: piece,
                          hex: setupReplaceData.hex,
                        });
                        defaultInteractionStore.closeHexMenu();
                      }}
                      className="flex min-h-[var(--target-size,40px)] cursor-pointer items-center gap-2 rounded-lg border border-amber-400/70 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-700"
                    >
                      <PieceSvg
                        kind={kind as RenderablePieceKind}
                        color={playerColor(active)}
                        size={28}
                      />
                      {kind}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex w-full flex-wrap items-center justify-end gap-2 border-t border-slate-700 pt-2">
              {setupReplaceData.canAddLava && (
                <button
                  type="button"
                  onClick={() => {
                    // Keep modal open so multiple lava tiles can be stacked easily
                    defaultHistoryStore.dispatch({
                      $type: 'EditLava',
                      hex: setupReplaceData.hex,
                    });
                  }}
                  className="flex min-h-[var(--target-size,40px)] cursor-pointer items-center gap-1.5 rounded-lg border border-orange-400 bg-orange-900/70 px-3 py-1.5 text-xs font-bold text-orange-100 hover:bg-orange-800"
                >
                  <IconSvg id="lava" size={18} />
                  +1 Lava
                </button>
              )}
              {setupReplaceData.hasKey && (
                <button
                  type="button"
                  onClick={() => {
                    dispatchMove(state, { $type: 'EditRemoveKey', hex: setupReplaceData.hex });
                    defaultInteractionStore.closeHexMenu();
                  }}
                  className="min-h-[var(--target-size,40px)] cursor-pointer rounded-lg border border-amber-300 bg-amber-900/60 px-3 py-1.5 text-xs font-bold text-amber-100 hover:bg-amber-800"
                >
                  Remove Town Key
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (setupReplaceData.existing.kind === 'Landscape') {
                    dispatchMove(state, {
                      $type: 'EditLandscape',
                      player: setupReplaceData.existing.owner,
                      hex: null,
                    });
                  } else {
                    dispatchMove(state, {
                      $type: 'EditBuilding',
                      building: setupReplaceData.existing,
                      hex: null,
                    });
                  }
                  defaultInteractionStore.closeHexMenu();
                }}
                className="min-h-[var(--target-size,40px)] cursor-pointer rounded-lg bg-red-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-600"
              >
                Remove to Board
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transform / Edit Terrain Color Wheel */}
      {pendingHexMenu?.kind === 'transform' && active !== null && (
        <ColorWheelOverlay
          mode={inSetup || isPlanning(state) ? 'editTerrain' : 'transform'}
          faction={active.faction}
          hex={pendingHexMenu.hex}
          title={`${inSetup || isPlanning(state) ? 'Edit' : 'Transform'} ${hexName(state, pendingHexMenu.hex)}`}
          onClose={() => defaultInteractionStore.closeHexMenu()}
        />
      )}
    </div>
  );
}
