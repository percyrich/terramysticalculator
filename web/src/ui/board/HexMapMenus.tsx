import type { RenderablePieceKind } from '@art/index';
import {
  applyMove,
  factionName,
  hexName,
  isPlanning,
  playerColor,
  type GameState,
  type PlayerState,
  type PowerOffer,
} from '@core/index';
import { defaultHistoryStore, defaultInteractionStore } from '@store/index';
import type { EmberFlowState, PendingHexMenu, SelectionTarget } from '@ui/contracts';
import { IconSvg, PieceSvg } from '@ui/primitives';
import { ColorWheelOverlay } from './ColorWheelOverlay';
import { dispatchMapMove, dispatchUpgradeOrChooseReturn } from './hex-map-helpers';
import type { SetupReplaceData, UpgradeMenuData } from './hex-map-types';

export interface HexMapMenusProps {
  readonly state: GameState;
  readonly active: PlayerState | null;
  readonly inSetup: boolean;
  readonly selection: SelectionTarget | null;
  readonly pendingHexMenu: PendingHexMenu | null;
  readonly emberFlow: EmberFlowState | null;
  readonly wyrmRiverFirst: number | null;
  readonly activePowerOffer: PowerOffer | null;
  readonly canTakeCoinInstead: boolean;
  readonly upgradeMenuData: UpgradeMenuData | null;
  readonly setupReplaceData: SetupReplaceData | null;
  readonly onFinishEmberFlow: (from: number, path: readonly number[]) => void;
}

export function HexMapMenus({
  state,
  active,
  inSetup,
  selection,
  pendingHexMenu,
  emberFlow,
  wyrmRiverFirst,
  activePowerOffer,
  canTakeCoinInstead,
  upgradeMenuData,
  setupReplaceData,
  onFinishEmberFlow,
}: HexMapMenusProps) {
  const selectedNeutralOnMap =
    selection?.kind === 'neutral' &&
    (selection.fromHex !== undefined || selection.fromEdge !== undefined)
      ? selection
      : null;

  const selectedSetupBridge =
    inSetup && selection?.kind === 'bridge' && selection.fromEdge !== undefined ? selection : null;

  return (
    <>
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
              dispatchMapMove(state, { $type: 'AcceptPower', player: activePowerOffer.player })
            }
            className="cursor-pointer rounded-md bg-purple-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-purple-600"
          >
            Accept
          </button>
          {canTakeCoinInstead && (
            <button
              type="button"
              onClick={() =>
                dispatchMapMove(state, {
                  $type: 'TakeCoinInstead',
                  player: activePowerOffer.player,
                })
              }
              className="cursor-pointer rounded-md bg-amber-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-amber-500"
            >
              +1 Coin Instead
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              dispatchMapMove(state, { $type: 'DeclinePower', player: activePowerOffer.player })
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
                  dispatchMapMove(state, {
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
                onClick={() => onFinishEmberFlow(emberFlow.from, emberFlow.path)}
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
              dispatchMapMove(state, {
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
                dispatchMapMove(state, {
                  $type: 'RemoveNeutralDwelling',
                  hex: selectedNeutralOnMap.fromHex,
                });
              } else if (selectedNeutralOnMap.fromEdge !== undefined) {
                dispatchMapMove(state, {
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
              dispatchMapMove(state, {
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
                        dispatchMapMove(state, {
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
                    dispatchMapMove(state, { $type: 'EditRemoveKey', hex: setupReplaceData.hex });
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
                    dispatchMapMove(state, {
                      $type: 'EditLandscape',
                      player: setupReplaceData.existing.owner,
                      hex: null,
                    });
                  } else {
                    dispatchMapMove(state, {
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
    </>
  );
}
