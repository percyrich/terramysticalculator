import type { MouseEvent, PointerEvent } from 'react';
import { TERRAIN_COLORS } from '@art/index';
import {
  factionHasShipping,
  factionMaxSpadeUpgrades,
  factionName,
  isPlanning,
  playerWorkersPerSpade,
  rockList,
  TERRAIN_WHEEL,
  type GameState,
  type Income,
  type Piece,
  type PlayerState,
  type Terrain,
} from '@core/index';
import type { HistoryStore, InteractionSnapshot, InteractionStore } from '@store/index';
import {
  animAnchorHolding,
  animAnchorShipping,
  animAnchorSpades,
  animAnchorWheelTerrain,
} from '@ui/anim-anchors';
import type { SelectionTarget } from '@ui/contracts';
import { IconSvg } from '@ui/primitives';
import { isSamePieceTarget } from './player-panel-helpers';

/**
 * Compact 7-terrain wheel rendered on the panel for Geologists, Riverwalkers, and Shapeshifters.
 * Clicking opens the interactive `ColorWheelOverlay` via `interactionStore.setLookWheelFaction`.
 */
function MiniTerrainWheel({
  player,
  highlighted,
  onClick,
}: {
  readonly player: PlayerState;
  readonly highlighted: boolean;
  readonly onClick: () => void;
}) {
  const rocks = rockList(player);
  const lockedTerrains = new Set(player.wheelPriests.map((wp) => wp.terrain));
  const home = player.shapeshifterHome ?? player.startingTerrain;

  const cx = 36;
  const cy = 36;
  const ringR = 24;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Open ${factionName(player.faction)} terrain wheel`}
      title="Click to open terrain wheel"
      className={`tm-sunken flex shrink-0 flex-col items-center justify-center p-1 hover:brightness-110 ${
        highlighted ? 'tm-glow-yellow' : ''
      }`}
    >
      <svg viewBox="0 0 72 72" width={54} height={54} aria-hidden="true">
        <circle cx={cx} cy={cy} r={ringR} fill="none" stroke="#566f86" strokeWidth={1.5} />
        {TERRAIN_WHEEL.map((terrain: Terrain, idx: number) => {
          const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / TERRAIN_WHEEL.length;
          const x = cx + Math.cos(angle) * ringR;
          const y = cy + Math.sin(angle) * ringR;
          const hasRock = rocks.includes(terrain);
          const hasPriest = lockedTerrains.has(terrain);
          const isHome = player.faction === 'Shapeshifters' && home === terrain;

          return (
            <g key={terrain} data-anim-anchor={animAnchorWheelTerrain(player.faction, terrain)}>
              <circle
                cx={x}
                cy={y}
                r={7.5}
                fill={TERRAIN_COLORS[terrain]}
                stroke={isHome ? '#fbba25' : '#141414'}
                strokeWidth={isHome ? 2.4 : 1.2}
              />
              {hasRock && (
                <circle cx={x} cy={y} r={3.8} fill="#d6a3e3" stroke="#1b1b1b" strokeWidth={1} />
              )}
              {hasPriest && (
                <circle cx={x} cy={y} r={3.2} fill="#f1f5f8" stroke="#141414" strokeWidth={1} />
              )}
            </g>
          );
        })}
      </svg>
      <span className="text-[9px] font-bold tracking-wide text-[#c7d4e2] uppercase">Wheel</span>
    </button>
  );
}

export interface PlayerResourcesRowProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly income: Income;
  readonly isSettingUp: boolean;
  readonly shownCoins: number;
  readonly shownWorkers: number;
  readonly shownSpadesOwed: number;
  readonly topPriest: Piece | null;
  readonly bridgesAvailable: number;
  readonly canUpgradeShipping: boolean;
  readonly canUpgradeSpades: boolean;
  readonly highlightShipping: boolean;
  readonly highlightSpades: boolean;
  readonly hasMiniWheel: boolean;
  readonly wheelHighlighted: boolean;
  readonly interaction: InteractionSnapshot;
  readonly historyStore: HistoryStore;
  readonly interactionStore: InteractionStore;
  readonly onToggleSelect: (target: SelectionTarget) => void;
  readonly onStartPiecePointerDown: (
    event: PointerEvent<HTMLElement>,
    target: SelectionTarget,
  ) => void;
}

export function PlayerResourcesRow({
  player,
  state,
  income,
  isSettingUp,
  shownCoins,
  shownWorkers,
  shownSpadesOwed,
  topPriest,
  bridgesAvailable,
  canUpgradeShipping,
  canUpgradeSpades,
  highlightShipping,
  highlightSpades,
  hasMiniWheel,
  wheelHighlighted,
  interaction,
  historyStore,
  interactionStore,
  onToggleSelect,
  onStartPiecePointerDown,
}: PlayerResourcesRowProps) {
  const hasShipping = factionHasShipping(player.faction);
  const canEditSpades = factionMaxSpadeUpgrades(player.faction) > 0;

  const handleEditResourceClick = (
    event: MouseEvent<HTMLElement>,
    resource: 'Coins' | 'Workers',
  ) => {
    const delta = event.shiftKey ? 10 : 1;
    historyStore.dispatch({
      $type: 'EditResource',
      player: player.faction,
      resource,
      delta,
    });
  };

  const handleEditResourceContextMenu = (
    event: MouseEvent<HTMLElement>,
    resource: 'Coins' | 'Workers',
  ) => {
    if (!isSettingUp) return;
    event.preventDefault();
    const delta = event.shiftKey ? -10 : -1;
    historyStore.dispatch({
      $type: 'EditResource',
      player: player.faction,
      resource,
      delta,
    });
  };

  const shippingIconId =
    player.faction === 'Fakirs'
      ? 'carpetFlight'
      : player.faction === 'Dwarves'
        ? 'tunnel'
        : 'shipping';

  return (
    <>
      <div className="flex items-stretch gap-2">
        <div className="tm-sunken grid flex-1 grid-cols-2 gap-2 p-2 sm:grid-cols-3">
          {/* Coins */}
          {isSettingUp ? (
            <button
              type="button"
              data-anim-anchor={animAnchorHolding(player.faction, 'coin')}
              onClick={(e) => handleEditResourceClick(e, 'Coins')}
              onContextMenu={(e) => handleEditResourceContextMenu(e, 'Coins')}
              className="flex items-center gap-1.5 rounded border-0 bg-transparent p-0 text-left hover:brightness-110"
              title={`Coins (+${income.coins} income). Click +1, Shift+Click +10, Right-click -1, Shift+Right-click -10.`}
            >
              <IconSvg
                id="coin"
                size={24}
                count={shownCoins}
                countColor={shownCoins < 0 ? '#ff6b6b' : '#ffffff'}
              />
              <span className="text-[11px] text-[#a9b9c8]">+{income.coins}</span>
            </button>
          ) : (
            <div
              data-anim-anchor={animAnchorHolding(player.faction, 'coin')}
              className="flex items-center gap-1.5"
              title={`Coins (+${income.coins} income)`}
            >
              <IconSvg
                id="coin"
                size={24}
                count={shownCoins}
                countColor={shownCoins < 0 ? '#ff6b6b' : '#ffffff'}
              />
              <span className="text-[11px] text-[#a9b9c8]">+{income.coins}</span>
            </div>
          )}

          {/* Workers (click when priest selected to convert priest -> worker; SettingUp: +/-) */}
          <button
            type="button"
            data-anim-anchor={animAnchorHolding(player.faction, 'worker')}
            onClick={(e) => {
              if (isSettingUp) {
                handleEditResourceClick(e, 'Workers');
                return;
              }
              if (
                interaction.selection?.kind === 'piece' &&
                interaction.selection.piece.kind === 'Priest' &&
                interaction.selection.piece.owner === player.faction
              ) {
                historyStore.dispatch({
                  $type: 'ConvertPriestToWorker',
                  player: player.faction,
                });
                interactionStore.clearSelection();
              }
            }}
            onContextMenu={(e) => handleEditResourceContextMenu(e, 'Workers')}
            className="flex items-center gap-1.5 rounded border-0 bg-transparent p-0 text-left hover:brightness-110"
            title={
              isSettingUp
                ? `Workers (+${income.workers} income). Click +1, Shift+Click +10, Right-click -1, Shift+Right-click -10.`
                : `Workers (+${income.workers} income). Click with a priest selected to convert 1p → 1w.`
            }
          >
            <IconSvg
              id="worker"
              size={24}
              count={shownWorkers}
              countColor={shownWorkers < 0 ? '#ff6b6b' : '#ffffff'}
            />
            <span className="text-[11px] text-[#a9b9c8]">+{income.workers}</span>
          </button>

          {/* Priests in hand + supply + Priest Debt */}
          <div
            data-anim-anchor={animAnchorHolding(player.faction, 'priest')}
            onContextMenu={(e) => {
              if (isSettingUp && topPriest) {
                e.preventDefault();
                historyStore.dispatch({ $type: 'EditReturnPriest', priest: topPriest });
              }
            }}
            className="flex flex-wrap items-center gap-1.5"
          >
            {topPriest ? (
              <button
                type="button"
                onClick={() => onToggleSelect({ kind: 'piece', piece: topPriest })}
                onPointerDown={(e) =>
                  onStartPiecePointerDown(e, { kind: 'piece', piece: topPriest })
                }
                className={`tm-drag-handle flex items-center gap-1 rounded border-0 bg-transparent p-0 ${
                  isSamePieceTarget(interaction.selection, topPriest) ? 'tm-glow-yellow' : ''
                }`}
                title={
                  isSettingUp
                    ? `Priests in hand (${player.priests.length}). Click/drag to place on Cult Track; Right-click to return 1 priest.`
                    : `Priests in hand (${player.priests.length}). Click or drag to Cult Track or Workers.`
                }
              >
                <IconSvg id="priest" size={24} count={player.priests.length} />
              </button>
            ) : isSettingUp ? (
              <button
                type="button"
                onClick={() =>
                  historyStore.dispatch({ $type: 'EditGainPriest', player: player.faction })
                }
                disabled={player.priestSupply.length === 0}
                className="flex items-center rounded border-0 bg-transparent p-0 hover:brightness-110 disabled:opacity-45"
                title="Click to gain 1 priest from supply"
              >
                <IconSvg id="priest" size={24} count={0} />
              </button>
            ) : (
              <IconSvg id="priest" size={24} count={0} />
            )}

            {isSettingUp ? (
              <button
                type="button"
                onClick={() =>
                  historyStore.dispatch({ $type: 'EditGainPriest', player: player.faction })
                }
                onContextMenu={(e) => {
                  if (topPriest) {
                    e.preventDefault();
                    historyStore.dispatch({ $type: 'EditReturnPriest', priest: topPriest });
                  }
                }}
                disabled={player.priestSupply.length === 0}
                className="rounded border-0 bg-transparent px-0.5 text-[10px] text-[#9eb1c4] hover:text-[#f2f6f9] disabled:opacity-45"
                style={{ minHeight: '20px', minWidth: '20px' }}
                title="Priests remaining in supply (click +1 priest, right-click -1)"
              >
                sup:{player.priestSupply.length}
              </button>
            ) : (
              <span className="text-[10px] text-[#9eb1c4]" title="Priests remaining in supply">
                sup:{player.priestSupply.length}
              </span>
            )}

            {player.priestDebt > 0 &&
              (isSettingUp || isPlanning(state) ? (
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({ $type: 'CancelPriestDebt', player: player.faction })
                  }
                  className="rounded bg-red-900/80 px-1.5 py-0.5 text-[10px] font-extrabold text-red-200 hover:bg-red-800"
                  style={{ minHeight: '22px', minWidth: '22px' }}
                  title="Priest debt — click to cancel 1 priest debt"
                >
                  -{player.priestDebt}p
                </button>
              ) : (
                <span
                  className="rounded bg-red-900/80 px-1.5 py-0.5 text-[10px] font-extrabold text-red-200"
                  title={`Priest debt: ${player.priestDebt}`}
                >
                  -{player.priestDebt}p
                </span>
              ))}
          </div>

          {/* Keys & Bridges */}
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-0.5" title={`Keys: ${player.keys}`}>
              <IconSvg id="key" size={20} />
              <span className="text-xs font-bold">{player.keys}</span>
            </span>
            <button
              type="button"
              data-anim-anchor={animAnchorHolding(player.faction, 'bridge')}
              onClick={() => onToggleSelect({ kind: 'bridge', faction: player.faction })}
              onPointerDown={(e) =>
                onStartPiecePointerDown(e, { kind: 'bridge', faction: player.faction })
              }
              disabled={bridgesAvailable <= 0}
              className={`tm-drag-handle inline-flex items-center gap-0.5 rounded border-0 bg-transparent p-0 text-xs font-bold text-[#f2f6f9] disabled:opacity-40 ${
                player.bridgesOwed > 0 ||
                (interaction.selection?.kind === 'bridge' &&
                  interaction.selection.faction === player.faction)
                  ? 'tm-glow-yellow'
                  : ''
              }`}
              title={`Bridges in supply: ${bridgesAvailable}${player.bridgesOwed > 0 ? ` (${player.bridgesOwed} owed!)` : ''}`}
            >
              <IconSvg id="bridgeIcon" size={20} />
              <span>{bridgesAvailable}</span>
            </button>
          </div>

          {/* Shipping / Carpet / Tunnel (high-contrast backing pill for boat icon readability) */}
          <button
            type="button"
            data-anim-anchor={animAnchorShipping(player.faction)}
            onClick={() => {
              if (isSettingUp) {
                historyStore.dispatch({
                  $type: 'EditLevel',
                  player: player.faction,
                  level: 'Shipping',
                  delta: 1,
                });
                return;
              }
              historyStore.dispatch({ $type: 'UpgradeShipping', player: player.faction });
            }}
            onContextMenu={(e) => {
              if (isSettingUp && hasShipping) {
                e.preventDefault();
                historyStore.dispatch({
                  $type: 'EditLevel',
                  player: player.faction,
                  level: 'Shipping',
                  delta: -1,
                });
              }
            }}
            disabled={isSettingUp ? !hasShipping : !canUpgradeShipping}
            className={`tm-stone-key justify-between px-1.5 py-0.5 text-[11px] disabled:opacity-85 ${
              highlightShipping ? 'tm-glow-yellow' : ''
            }`}
            title={
              isSettingUp && hasShipping
                ? `Shipping level ${player.shipping} — click +1, right-click -1`
                : `Shipping level ${player.shipping}${canUpgradeShipping ? ' — click to upgrade' : ''}`
            }
          >
            <span className="inline-flex items-center justify-center rounded-sm bg-[#ebe2ca] px-1 py-0.5 shadow-xs ring-1 ring-[#3d2e14]/40">
              <IconSvg id={shippingIconId} size={18} />
            </span>
            <span className="font-bold text-[#f2f6f9]">Lv.{player.shipping}</span>
          </button>

          {/* Spades */}
          <button
            type="button"
            data-anim-anchor={animAnchorSpades(player.faction)}
            onClick={() => {
              if (isSettingUp) {
                historyStore.dispatch({
                  $type: 'EditLevel',
                  player: player.faction,
                  level: 'Spades',
                  delta: 1,
                });
                return;
              }
              historyStore.dispatch({ $type: 'UpgradeSpades', player: player.faction });
            }}
            onContextMenu={(e) => {
              if (isSettingUp && canEditSpades) {
                e.preventDefault();
                historyStore.dispatch({
                  $type: 'EditLevel',
                  player: player.faction,
                  level: 'Spades',
                  delta: -1,
                });
              }
            }}
            disabled={isSettingUp ? !canEditSpades : !canUpgradeSpades}
            className={`tm-stone-key justify-between px-1.5 py-0.5 text-[11px] disabled:opacity-80 ${
              highlightSpades ? 'tm-glow-yellow' : ''
            }`}
            title={
              isSettingUp && canEditSpades
                ? `Workers per spade: ${playerWorkersPerSpade(player)} — click +1, right-click -1`
                : player.faction === 'Darklings'
                  ? 'Spade cost: 1 priest'
                  : player.faction === 'Prospectors'
                    ? 'Spade cost: 4 coins'
                    : `Workers per spade: ${playerWorkersPerSpade(player)}${canUpgradeSpades ? ' — click to upgrade' : ''}`
            }
          >
            <IconSvg id="spade" size={18} />
            <span>
              {player.faction === 'Darklings'
                ? '1p'
                : player.faction === 'Prospectors'
                  ? '4c'
                  : `${playerWorkersPerSpade(player)}w`}
            </span>
          </button>
        </div>

        {hasMiniWheel && (
          <MiniTerrainWheel
            player={player}
            highlighted={wheelHighlighted}
            onClick={() =>
              interactionStore.setLookWheelFaction(
                interaction.lookWheelFaction === player.faction ? null : player.faction,
              )
            }
          />
        )}
      </div>

      {/* Spades Owed Row */}
      {shownSpadesOwed > 0 && (
        <div
          data-anim-anchor={animAnchorHolding(player.faction, 'spade')}
          className="tm-sunken tm-glow-yellow flex items-center gap-1.5 px-2 py-1 text-xs font-bold text-[#f0d27a]"
        >
          <span>Spades owed:</span>
          {Array.from({ length: shownSpadesOwed }, (_, idx) => (
            <IconSvg key={idx} id="spade" size={18} />
          ))}
        </div>
      )}
    </>
  );
}
