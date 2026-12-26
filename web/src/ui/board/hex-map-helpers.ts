import {
  applyMove,
  factionSpadeCost,
  hasOffer,
  isBridged,
  isInGame,
  isTwoSidedLandscape,
  landBridgeEdges,
  landscapeOnRiver,
  landscapeOnRiverForASpade,
  LandscapeOffer,
  layoutNeighbors,
  playerBuildTerrain,
  playerNextBuilding,
  playerOf,
  Rules,
  spadesPending,
  type BonusSource,
  type Bridge,
  type Cost,
  type Faction,
  type GameState,
  type Move,
  type Piece,
  type PlayerState,
} from '@core/index';
import { defaultHistoryStore, defaultInteractionStore } from '@store/index';
import type { EmberFlowState, SelectionTarget } from '@ui/contracts';
import type { BridgeEdge } from './hex-map-types';

export function withLandscapeSide(state: GameState, move: Move): Move {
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

export function dispatchMapMove(state: GameState, move: Move): boolean {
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
export function dispatchUpgradeOrChooseReturn(
  state: GameState,
  building: Piece,
  hex: number,
): boolean {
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
  return dispatchMapMove(state, { $type: 'UpgradeBuilding', building, hex });
}

export function activePlayerOf(state: GameState): PlayerState | null {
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

export function computeLandscapeCostLabel(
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

export function emberFlowNext(state: GameState, from: number, path: readonly number[]): number[] {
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

export function emberFlowBridges(
  state: GameState,
  from: number,
  path: readonly number[],
): BridgeEdge[] {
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

export function moveBridgeTargets(
  state: GameState,
  faction: Faction,
  source: BonusSource,
  bridge: Bridge,
): BridgeEdge[] {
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

export interface HighlightParams {
  readonly state: GameState;
  readonly active: PlayerState | null;
  readonly activeTarget: SelectionTarget | null;
  readonly selection: SelectionTarget | null;
  readonly inSetup: boolean;
  readonly hexCount: number;
  readonly emberFlow: EmberFlowState | null;
  readonly wyrmRiverFirst: number | null;
  readonly portalHexes: ReadonlySet<number>;
  readonly altarVolcanoHexes: ReadonlySet<number>;
}

export function computeHighlightedHexes({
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
}: HighlightParams): Set<number> {
  const set = new Set<number>();

  // 1. Ember lava flow pathing
  if (emberFlow !== null && state.phase === 'Playing' && state.activePlayer === 'KingdomOfEmber') {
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
}

export interface BridgeSpotParams {
  readonly state: GameState;
  readonly active: PlayerState | null;
  readonly activeTarget: SelectionTarget | null;
  readonly selection: SelectionTarget | null;
  readonly architectsBridgeMoving: Bridge | null;
  readonly emberFlow: EmberFlowState | null;
  readonly inSetup: boolean;
}

export function computeBridgeSpotList({
  state,
  active,
  activeTarget,
  selection,
  architectsBridgeMoving,
  emberFlow,
  inSetup,
}: BridgeSpotParams): BridgeEdge[] {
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
    return [...Rules.bridgeSpots(state, active.faction), ...landBridgeEdges(state, active.faction)];
  }
  return [];
}
