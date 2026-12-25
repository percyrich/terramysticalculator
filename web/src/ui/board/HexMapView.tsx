import { useMemo } from 'react';
import {
  buildRiverBankShapes,
  HEX_RADIUS,
  hexCenter,
  landNeighborEdges,
  layoutSvgBounds,
} from '@art/index';
import {
  ALL_BUILDINGS,
  applyMove,
  hasOffer,
  isInGame,
  landscapeHex,
  LandscapeOffer,
  layoutHexCount,
  layoutNeighbors,
  neutralsOf,
  playerNextBuilding,
  playerOf,
  Rules,
  wyrmTokenHexes,
} from '@core/index';
import { useHistoryStore, useInteractionStore } from '@store/index';
import { animAnchorMapArea } from '@ui/anim-anchors';
import {
  activePlayerOf,
  computeBridgeSpotList,
  computeHighlightedHexes,
  computeLandscapeCostLabel,
  moveBridgeTargets,
} from './hex-map-helpers';
import {
  UPGRADE_TARGETS,
  type HexMapViewProps,
  type SetupReplaceData,
  type UpgradeMenuData,
} from './hex-map-types';
import { HexMapBridgeLayer } from './HexMapBridgeLayer';
import { HexMapBuildingsLayer } from './HexMapBuildingsLayer';
import { HexMapMenus } from './HexMapMenus';
import { HexMapOverlaysLayer } from './HexMapOverlaysLayer';
import { HexMapTerrainLayer } from './HexMapTerrainLayer';
import { useHexMapInteraction } from './useHexMapInteraction';

export type { HexMapViewProps } from './hex-map-types';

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

  const highlightedHexes = useMemo(
    () =>
      computeHighlightedHexes({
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
      }),
    [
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
    ],
  );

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
  const bridgeSpotList = useMemo(
    () =>
      computeBridgeSpotList({
        state,
        active,
        activeTarget,
        selection,
        architectsBridgeMoving,
        emberFlow,
        inSetup,
      }),
    [state, active, activeTarget, selection, architectsBridgeMoving, emberFlow, inSetup],
  );

  const {
    hoveredHex,
    handleHexPointerEnter,
    handleHexPointerLeave,
    finishEmberFlow,
    handleBridgeSpotClick,
    handleHexActivate,
    handleHexContextMenu,
  } = useHexMapInteraction({
    state,
    active,
    inSetup,
    selection,
    drag,
    activeTarget,
    witchesTownStepsChosen,
    emberFlow,
    wyrmRiverFirst,
    architectsBridgeMoving,
    highlightedHexes,
    portalHexes,
    altarVolcanoHexes,
  });

  const neutrals = neutralsOf(displayState);
  const wyrmHexes = wyrmTokenHexes(displayState);
  const activePowerOffer = state.powerOffers[0] ?? null;
  const canTakeCoinInstead =
    activePowerOffer !== null &&
    applyMove(state, { $type: 'TakeCoinInstead', player: activePowerOffer.player }).accepted;

  // Upgrade menu options when pendingHexMenu.kind === 'upgrade'
  const upgradeMenuData = useMemo((): UpgradeMenuData | null => {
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
  const setupReplaceData = useMemo((): SetupReplaceData | null => {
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

  return (
    <div
      data-anim-anchor={animAnchorMapArea()}
      className={`relative flex h-full w-full items-center justify-center ${className}`}
    >
      <svg
        viewBox={bounds.viewBox}
        className="h-full max-h-full w-full select-none"
        role="region"
        aria-label="Terra Mystica hex map"
      >
        <HexMapTerrainLayer
          displayState={displayState}
          hexCount={hexCount}
          centers={centers}
          riverBanks={riverBanks}
          highlightedHexes={highlightedHexes}
          neutralHexes={neutrals.hexes}
          landscapeCostLabels={landscapeCostLabels}
          onHexActivate={handleHexActivate}
          onHexContextMenu={handleHexContextMenu}
          onHexPointerEnter={handleHexPointerEnter}
          onHexPointerLeave={handleHexPointerLeave}
        />

        <HexMapBridgeLayer
          state={state}
          displayState={displayState}
          active={active}
          inSetup={inSetup}
          selection={selection}
          emberFlow={emberFlow}
          neutralBridges={neutrals.bridges}
          architectsMovableBridges={architectsMovableBridges}
          architectsBridgeMoving={architectsBridgeMoving}
          bridgeSpotList={bridgeSpotList}
          onBridgeSpotClick={handleBridgeSpotClick}
        />

        <HexMapBuildingsLayer
          displayState={displayState}
          hexCount={hexCount}
          centers={centers}
          wyrmHexes={wyrmHexes}
          wyrmRiverFirst={wyrmRiverFirst}
          selection={selection}
          neutralHexes={neutrals.hexes}
          hoveredHex={hoveredHex}
        />

        <HexMapOverlaysLayer
          state={state}
          active={active}
          centers={centers}
          witchesBonusHex={witchesBonusHex}
          witchesTownStepsChosen={witchesTownStepsChosen}
          activePowerOffer={activePowerOffer}
          canTakeCoinInstead={canTakeCoinInstead}
        />
      </svg>

      <HexMapMenus
        state={state}
        active={active}
        inSetup={inSetup}
        selection={selection}
        pendingHexMenu={pendingHexMenu}
        emberFlow={emberFlow}
        wyrmRiverFirst={wyrmRiverFirst}
        activePowerOffer={activePowerOffer}
        canTakeCoinInstead={canTakeCoinInstead}
        upgradeMenuData={upgradeMenuData}
        setupReplaceData={setupReplaceData}
        onFinishEmberFlow={finishEmberFlow}
      />
    </div>
  );
}
