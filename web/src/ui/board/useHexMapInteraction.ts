import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import {
  applyMove,
  isPlanning,
  lavaAt,
  neutralsOf,
  playerNextBuilding,
  Rules,
  spadesPending,
  type Bridge,
  type Faction,
  type GameState,
  type Move,
  type PlayerState,
} from '@core/index';
import { defaultHistoryStore, defaultInteractionStore } from '@store/index';
import type { DragSession, EmberFlowState, SelectionTarget } from '@ui/contracts';
import {
  dispatchMapMove,
  dispatchUpgradeOrChooseReturn,
  emberFlowBridges,
  emberFlowNext,
} from './hex-map-helpers';
import { UPGRADE_TARGETS } from './hex-map-types';

export interface UseHexMapInteractionParams {
  readonly state: GameState;
  readonly active: PlayerState | null;
  readonly inSetup: boolean;
  readonly selection: SelectionTarget | null;
  readonly drag: DragSession | null;
  readonly activeTarget: SelectionTarget | null;
  readonly witchesTownStepsChosen: boolean;
  readonly emberFlow: EmberFlowState | null;
  readonly wyrmRiverFirst: number | null;
  readonly architectsBridgeMoving: Bridge | null;
  readonly highlightedHexes: ReadonlySet<number>;
  readonly portalHexes: ReadonlySet<number>;
  readonly altarVolcanoHexes: ReadonlySet<number>;
}

export interface HexMapInteractionHandlers {
  readonly hoveredHex: number | null;
  readonly handleHexPointerEnter: (hex: number, pointerType: string) => void;
  readonly handleHexPointerLeave: (hex: number) => void;
  readonly finishEmberFlow: (from: number, path: readonly number[]) => void;
  readonly handleBridgeSpotClick: (hexA: number, hexB: number) => void;
  readonly handleHexActivate: (hex: number) => void;
  readonly handleHexContextMenu: (
    hex: number,
    event: MouseEvent<SVGGElement>,
    isNeutralHex: boolean,
  ) => void;
}

function findDropElement(elements: readonly Element[], selector: string): Element | null {
  for (const el of elements) {
    const match = el.closest(selector);
    if (match) return match;
  }
  return null;
}

export function useHexMapInteraction({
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
}: UseHexMapInteractionParams): HexMapInteractionHandlers {
  const [hoveredHex, setHoveredHex] = useState<number | null>(null);

  const handleHexPointerEnter = useCallback((hex: number, pointerType: string) => {
    if (pointerType === 'mouse') {
      setHoveredHex(hex);
    }
  }, []);

  const handleHexPointerLeave = useCallback((hex: number) => {
    setHoveredHex((prev) => (prev === hex ? null : prev));
  }, []);

  // Ember flow finish helper
  const finishEmberFlow = useCallback(
    (from: number, path: readonly number[]) => {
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
      dispatchMapMove(state, {
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from,
        path,
      });
    },
    [state],
  );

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
          const slotEl = findDropElement(elements, '[data-drop-priest-track]');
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
                  dispatchMapMove(state, { $type: 'PlaceNeutralPriest', track, slot });
                }
              } else {
                dispatchMapMove(state, { $type: 'PlaceNeutralPriest', track, slot });
              }
            }
          }
          return;
        }
        if (target.piece === 'Bridge') {
          const bridgeEl = findDropElement(elements, '[data-drop-bridge]');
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
              dispatchMapMove(state, { $type: 'PlaceNeutralBridge', hexA, hexB });
            }
          }
          return;
        }
        if (target.piece === 'Dwelling') {
          const hexEl = findDropElement(elements, '[data-drop-hex]');
          if (hexEl) {
            const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
            if (!Number.isNaN(hex) && hex !== target.fromHex) {
              if (target.fromHex !== undefined) {
                defaultHistoryStore.dispatch({
                  $type: 'RemoveNeutralDwelling',
                  hex: target.fromHex,
                });
              }
              dispatchMapMove(state, { $type: 'PlaceNeutralDwelling', hex });
            }
          }
          return;
        }
      }

      // Power token drop onto river hex (Setup Wyrm)
      if (target.kind === 'powerToken' && inSetup) {
        const hexEl = findDropElement(elements, '[data-drop-hex]');
        if (hexEl) {
          const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
          if (!Number.isNaN(hex) && state.hexTerrain[hex] === 'River') {
            dispatchMapMove(state, {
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
          const slotEl = findDropElement(elements, '[data-drop-priest-track]');
          if (slotEl) {
            const track = slotEl.getAttribute('data-drop-priest-track');
            const slotStr = slotEl.getAttribute('data-drop-priest-slot');
            if (track && slotStr !== null) {
              const slot = Number.parseInt(slotStr, 10);
              if (inSetup) {
                dispatchMapMove(state, {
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
                dispatchMapMove(state, move);
              }
            }
          }
          return;
        }
        const hexEl = findDropElement(elements, '[data-drop-hex]');
        if (hexEl) {
          const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
          if (!Number.isNaN(hex)) {
            if (inSetup) {
              if (target.piece.kind === 'Landscape') {
                dispatchMapMove(state, {
                  $type: 'EditLandscape',
                  player: target.piece.owner,
                  hex,
                });
              } else {
                dispatchMapMove(state, {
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
              dispatchMapMove(state, {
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
              dispatchMapMove(state, move);
            }
          }
        }
        return;
      }

      if (target.kind === 'townKey' && active !== null) {
        const hexEl = findDropElement(elements, '[data-drop-hex]');
        if (hexEl) {
          const hex = Number.parseInt(hexEl.getAttribute('data-drop-hex') ?? '', 10);
          if (!Number.isNaN(hex)) {
            if (inSetup) {
              dispatchMapMove(state, {
                $type: 'EditPlaceKey',
                player: active.faction,
                token: target.tileId,
                hex,
              });
            } else {
              dispatchMapMove(state, {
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
        const bridgeEl = findDropElement(elements, '[data-drop-bridge]');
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
              dispatchMapMove(state, {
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
              dispatchMapMove(state, {
                $type: 'EditBridge',
                player: target.faction,
                hexA,
                hexB,
                place: true,
              });
              return;
            }
            dispatchMapMove(state, {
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

  const handleBridgeSpotClick = useCallback(
    (hexA: number, hexB: number) => {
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
        dispatchMapMove(state, {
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
        dispatchMapMove(state, { $type: 'PlaceNeutralBridge', hexA, hexB });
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
        dispatchMapMove(state, {
          $type: 'EditBridge',
          player: bridgeOwner,
          hexA,
          hexB,
          place: true,
        });
        return;
      }
      dispatchMapMove(state, { $type: 'PlaceBridge', player: bridgeOwner, hexA, hexB });
    },
    [state, active, activeTarget, selection, architectsBridgeMoving, emberFlow, inSetup],
  );

  const handleHexActivate = useCallback(
    (hex: number) => {
      // Power offers: clicking anywhere else on the map declines the current power offer
      if (state.powerOffers.length > 0) {
        const offer = state.powerOffers[0]!;
        dispatchMapMove(state, { $type: 'DeclinePower', player: offer.player });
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
            defaultHistoryStore.dispatch({
              $type: 'RemoveNeutralDwelling',
              hex: selection.fromHex,
            });
          }
          dispatchMapMove(state, { $type: 'PlaceNeutralDwelling', hex });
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
            dispatchMapMove(state, {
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
            if (dispatchMapMove(state, move)) return;
            defaultInteractionStore.clearSelection();
            return;
          }
          const move = Rules.moveTo(state, selection.piece, { kind: 'Hex', hex });
          if (move.$type === 'UpgradeBuilding') {
            if (dispatchUpgradeOrChooseReturn(state, move.building, move.hex)) return;
          } else if (dispatchMapMove(state, move)) {
            return;
          }
        } else if (selection.kind === 'townKey' && active !== null) {
          const move: Move = inSetup
            ? { $type: 'EditPlaceKey', player: active.faction, token: selection.tileId, hex }
            : { $type: 'FormTown', player: active.faction, token: selection.tileId, hex };
          if (dispatchMapMove(state, move)) return;
        } else if (selection.kind === 'bonus') {
          if (selection.bonus.action === 'RiverTokens') {
            if (wyrmRiverFirst === hex) {
              defaultInteractionStore.setWyrmRiverFirst(null);
              return;
            }
            if (highlightedHexes.has(hex)) {
              if (wyrmRiverFirst !== null) {
                dispatchMapMove(state, {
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
              dispatchMapMove(state, {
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
          if (dispatchMapMove(state, move)) return;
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
          dispatchMapMove(state, { $type: 'PlaceStartingDwelling', dwelling: piece, hex });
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
        dispatchMapMove(state, { $type: 'AltarVolcano', player: 'Acolytes', hex });
        return;
      }

      // 8. Kingdom of Ember PlaceLava
      if (
        (state.phase === 'Playing' || state.phase === 'RoundEndSpades') &&
        active.lavaOwed + active.lavaOwedAny > 0 &&
        highlightedHexes.has(hex)
      ) {
        dispatchMapMove(state, { $type: 'PlaceLava', player: active.faction, hex });
        return;
      }

      // 9. Chaos Magicians Portal
      if (portalHexes.has(hex)) {
        dispatchMapMove(state, { $type: 'PlaceLandscape', player: active.faction, hex });
        return;
      }

      // 10. Spades pending
      if (spadesPending(state)) {
        if (active.spadesOwed > 0) {
          const choices = Rules.transformChoices(state, active.faction, hex);
          if (choices.length === 1) {
            dispatchMapMove(state, choices[0]!.move);
          } else if (choices.length > 1) {
            defaultInteractionStore.openHexMenu(hex, 'transform');
          }
          return;
        }
        const dwelling = playerNextBuilding(active, 'Dwelling');
        if (dwelling && Rules.spadedBuildTargets(state, active.faction).includes(hex)) {
          dispatchMapMove(state, { $type: 'BuildOnSpadedHex', dwelling, hex });
        }
        return;
      }

      // 11. Free dwelling owed (Wisps / Snow Shamans)
      if (active.lakeDwellingOwed || (active.iceMassesOwed && active.iceMassesOwed.length > 0)) {
        const dwelling = playerNextBuilding(active, 'Dwelling');
        if (dwelling && highlightedHexes.has(hex)) {
          dispatchMapMove(state, { $type: 'PlaceFreeDwelling', dwelling, hex });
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
            dispatchMapMove(state, { $type: 'BuildDwelling', dwelling, hex });
            return;
          }
          const choices = Rules.transformChoices(state, active.faction, hex);
          if (choices.length === 1) {
            dispatchMapMove(state, choices[0]!.move);
          } else if (choices.length > 1) {
            defaultInteractionStore.openHexMenu(hex, 'transform');
          }
        }
      }
    },
    [
      state,
      active,
      inSetup,
      selection,
      witchesTownStepsChosen,
      emberFlow,
      wyrmRiverFirst,
      highlightedHexes,
      portalHexes,
      altarVolcanoHexes,
      finishEmberFlow,
    ],
  );

  const handleHexContextMenu = useCallback(
    (hex: number, e: MouseEvent<SVGGElement>, isNeutralHex: boolean) => {
      if (isNeutralHex) {
        e.preventDefault();
        dispatchMapMove(state, { $type: 'RemoveNeutralDwelling', hex });
      } else if (inSetup && active !== null) {
        const p = state.map[hex];
        if (p && p.owner === active.faction) {
          e.preventDefault();
          if (p.kind === 'Landscape') {
            dispatchMapMove(state, { $type: 'EditLandscape', player: p.owner, hex: null });
          } else {
            dispatchMapMove(state, { $type: 'EditBuilding', building: p, hex: null });
          }
        } else if (state.placedKeys.some((pk) => pk.hex === hex)) {
          e.preventDefault();
          dispatchMapMove(state, { $type: 'EditRemoveKey', hex });
        }
      }
    },
    [state, inSetup, active],
  );

  return {
    hoveredHex,
    handleHexPointerEnter,
    handleHexPointerLeave,
    finishEmberFlow,
    handleBridgeSpotClick,
    handleHexActivate,
    handleHexContextMenu,
  };
}
