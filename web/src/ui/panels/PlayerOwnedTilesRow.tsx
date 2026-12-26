import {
  bonusActionIdsEqual,
  describeBonusAction,
  hasOffer,
  LandscapeOffer,
  PASS_TILES,
  playerBonusActions,
  safePriestList,
  type BonusActionId,
  type GameState,
  type PlayerState,
} from '@core/index';
import type { HistoryStore, InteractionSnapshot, InteractionStore } from '@store/index';
import {
  animAnchorBook,
  animAnchorFavor,
  animAnchorHolding,
  animAnchorOctagon,
} from '@ui/anim-anchors';
import { IconSvg } from '@ui/primitives';
import { FavorTileCard, PassTileCard } from '@ui/tiles';
import { PlayerFanBanners } from './PlayerFanControls';
import { bonusIconId } from './player-panel-helpers';

export interface PlayerOwnedTilesRowProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly isSettingUp: boolean;
  readonly shownTreasures: number;
  readonly isGoblinsTreasureRowMode: boolean;
  readonly interaction: InteractionSnapshot;
  readonly historyStore: HistoryStore;
  readonly interactionStore: InteractionStore;
  readonly onBonusClick: (bonus: BonusActionId) => void;
  readonly onBookActionClick: () => void;
}

export function PlayerOwnedTilesRow({
  player,
  state,
  isSettingUp,
  shownTreasures,
  isGoblinsTreasureRowMode,
  interaction,
  historyStore,
  interactionStore,
  onBonusClick,
  onBookActionClick,
}: PlayerOwnedTilesRowProps) {
  const bonusList = playerBonusActions(player);
  const safePriestsCount = safePriestList(player).length;

  const hasBookAction =
    player.faction === 'Engineers' ||
    player.faction === 'Architects' ||
    player.faction === 'Atlanteans' ||
    player.faction === 'ChashDallah' ||
    player.faction === 'Djinni' ||
    player.faction === 'Goblins' ||
    player.faction === 'Treasurers';

  const bookHighlighted =
    (player.faction === 'Djinni' && interaction.djinniSwap.active) ||
    (player.faction === 'Goblins' && interaction.goblinsChoosing) ||
    (player.faction === 'ChashDallah' &&
      hasOffer(player.landscapeOffers, LandscapeOffer.IncomeSteps)) ||
    (player.faction === 'Treasurers' && isSettingUp && interaction.safeEditorOpen);

  const isConspiratorsSwapping =
    interaction.selection?.kind === 'bonus' &&
    interaction.selection.faction === player.faction &&
    interaction.selection.bonus.action === 'SwapFavor';

  // Owned pass tile bonus action state (for clickable graphical PassTileCard)
  const ownedPassDef = player.passTile !== null ? PASS_TILES[player.passTile] : undefined;
  const passBonusId: BonusActionId | null =
    ownedPassDef && ownedPassDef.bonusAction !== null
      ? { source: 'PassTile', action: ownedPassDef.bonusAction }
      : null;
  const passBonusUsed =
    passBonusId !== null &&
    player.bonusActionsUsed.some((u) => bonusActionIdsEqual(u, passBonusId));
  const passBonusSelected =
    passBonusId !== null &&
    interaction.selection?.kind === 'bonus' &&
    interaction.selection.faction === player.faction &&
    bonusActionIdsEqual(interaction.selection.bonus, passBonusId);

  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_auto]">
      {/* Left: Bonus Actions + Fan Banners + Favors */}
      <div className="flex flex-col gap-1.5">
        {(bonusList.length > 0 || hasBookAction) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {bonusList.map((bonus) => {
              const used = player.bonusActionsUsed.some((u) => bonusActionIdsEqual(u, bonus));
              const selected =
                interaction.selection?.kind === 'bonus' &&
                interaction.selection.faction === player.faction &&
                bonusActionIdsEqual(interaction.selection.bonus, bonus);
              return (
                <button
                  key={`${bonus.source}-${bonus.action}`}
                  type="button"
                  data-anim-anchor={animAnchorOctagon(player.faction, bonus.source, bonus.action)}
                  onClick={() => onBonusClick(bonus)}
                  disabled={used && !isSettingUp}
                  className={`tm-stone-key relative px-2 py-1 text-[11px] ${
                    selected ? 'tm-glow-yellow' : ''
                  }`}
                  title={`${bonus.source}: ${describeBonusAction(bonus.action)}${
                    used ? (isSettingUp ? ' (used — click to toggle)' : ' (used)') : ''
                  }`}
                >
                  <IconSvg id={used ? 'actionOctagonUsed' : bonusIconId(bonus.action)} size={18} />
                  <span>{describeBonusAction(bonus.action)}</span>
                </button>
              );
            })}

            {hasBookAction && (
              <button
                type="button"
                data-anim-anchor={
                  player.faction === 'Goblins'
                    ? animAnchorHolding(player.faction, 'treasure')
                    : animAnchorBook(player.faction)
                }
                onClick={onBookActionClick}
                className={`tm-stone-key px-2 py-1 text-[11px] ${
                  bookHighlighted ? 'tm-glow-yellow' : ''
                }`}
                title={
                  player.faction === 'Djinni'
                    ? 'Toggle Djinni cult track swap'
                    : player.faction === 'Goblins'
                      ? 'Toggle Goblins treasure spending'
                      : player.faction === 'ChashDallah'
                        ? 'Advance Chash Dallah income track'
                        : player.faction === 'Treasurers'
                          ? isSettingUp
                            ? 'Toggle Treasurers Safe editor'
                            : 'Treasurers Safe'
                          : 'Build bridge'
                }
              >
                <IconSvg
                  id={
                    player.faction === 'Djinni'
                      ? 'lamp'
                      : player.faction === 'Goblins'
                        ? 'treasure'
                        : player.faction === 'Treasurers'
                          ? 'safe'
                          : 'bookAction'
                  }
                  size={18}
                />
                <span>
                  {player.faction === 'Djinni'
                    ? `Lamps: ${player.lamps}${interaction.djinniSwap.active ? ' (swapping)' : ''}`
                    : player.faction === 'Goblins'
                      ? `Treasures: ${shownTreasures}${interaction.goblinsChoosing ? ' (choose row)' : ''}`
                      : player.faction === 'ChashDallah'
                        ? `Track ${player.incomeTrack}${hasOffer(player.landscapeOffers, LandscapeOffer.IncomeSteps) ? ` (+${player.flockingStepsLeft})` : ''}`
                        : player.faction === 'Treasurers'
                          ? `Safe: ${player.safeCoins}c/${player.safeWorkers}w/${safePriestsCount}p${isSettingUp ? ' ✎' : ''}`
                          : 'Bridge'}
                </span>
              </button>
            )}
          </div>
        )}

        <PlayerFanBanners
          player={player}
          state={state}
          isGoblinsTreasureRowMode={isGoblinsTreasureRowMode}
          interaction={interaction}
          historyStore={historyStore}
          interactionStore={interactionStore}
        />

        {/* Favors & Blank Favor Placeholders */}
        {(player.favorTiles.length > 0 || player.favorsOwed > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {player.favorTiles.map((tile) => {
              const isReturnSelected =
                isConspiratorsSwapping && interaction.conspiratorsSwapReturn === tile.id;
              return (
                <div
                  key={`${tile.id}-${tile.copy}`}
                  data-anim-anchor={animAnchorFavor(player.faction, tile.id)}
                  onContextMenu={(e) => {
                    if (!isSettingUp) return;
                    e.preventDefault();
                    historyStore.dispatch({
                      $type: 'EditFavor',
                      player: player.faction,
                      favor: tile.id,
                      take: false,
                    });
                  }}
                  className="relative inline-flex"
                >
                  <FavorTileCard
                    favorId={tile.id}
                    compact
                    highlighted={isConspiratorsSwapping}
                    selected={isReturnSelected}
                    onClick={
                      isConspiratorsSwapping
                        ? () =>
                            interactionStore.setConspiratorsSwapReturn(
                              isReturnSelected ? null : tile.id,
                            )
                        : undefined
                    }
                  />
                  {isSettingUp && (
                    <button
                      type="button"
                      onClick={() =>
                        historyStore.dispatch({
                          $type: 'EditFavor',
                          player: player.faction,
                          favor: tile.id,
                          take: false,
                        })
                      }
                      aria-label={`Remove favor ${tile.id}`}
                      title="Remove favor tile (or right-click)"
                      className="absolute -top-1.5 -right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-red-300 bg-red-800 text-[11px] font-extrabold text-white hover:bg-red-700"
                      style={{ minHeight: '20px', minWidth: '20px' }}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}

            {Array.from({ length: player.favorsOwed }, (_, idx) => (
              <div
                key={`owed-favor-${idx}`}
                className="tm-glow-yellow flex h-11 w-20 items-center justify-center rounded-md border-2 border-dashed border-[#fbba25] bg-[#23303e]/80 text-[10px] font-bold text-[#f0d27a]"
                title="Favor tile owed — choose one from the Favor bank"
              >
                + Favor
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right: Graphical Owned Pass Tile */}
      {player.passTile !== null && (
        <div className="flex shrink-0 items-center justify-end sm:items-start">
          <PassTileCard
            tileId={player.passTile}
            compact
            highlighted={passBonusSelected}
            disabled={passBonusId !== null && passBonusUsed && !isSettingUp}
            onClick={
              passBonusId !== null && (!passBonusUsed || isSettingUp)
                ? () => onBonusClick(passBonusId)
                : undefined
            }
            onContextMenu={
              isSettingUp && passBonusId !== null
                ? (e) => {
                    e.preventDefault();
                    historyStore.dispatch({
                      $type: 'ToggleBonusAction',
                      player: player.faction,
                      bonus: passBonusId,
                    });
                  }
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
