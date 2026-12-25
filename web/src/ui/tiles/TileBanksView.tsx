import type React from 'react';
import { PARCHMENT_BOTTOM, PARCHMENT_EDGE, PARCHMENT_TOP, type IconId } from '@art/index';
import {
  applyMove,
  CONFIG,
  FAVOR_COUNT,
  gameOptionsOf,
  hasOffer,
  isInGame,
  isPlanning,
  KEY_TILE_COUNT,
  LandscapeOffer,
  playerOf,
  playerStrongholdBuilt,
  POWER_ACTION_COUNT,
  Rules,
  type FinalScoringTile,
  type GameState,
  type Move,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
} from '@store/index';
import { animAnchorFinalTile } from '@ui/anim-anchors';
import { IconSvg } from '@ui/primitives';
import { FavorTileCard } from './FavorTileCard';
import { KeyTileCard } from './KeyTileCard';
import { PassTileCard } from './PassTileCard';
import { PowerActionCard } from './PowerActionCard';
import { RoundTileCard } from './RoundTileCard';

function finalScoringIcon(tile: FinalScoringTile): { icon: IconId; label: string } {
  switch (tile) {
    case 'StrongholdSanctuary':
      return { icon: 'scoringStrongholdSanctuary', label: 'Stronghold & Sanctuary Distance' };
    case 'Distance':
      return { icon: 'scoringDistance', label: 'Greatest Distance' };
    case 'Clusters':
      return { icon: 'scoringClusters', label: 'Connected Clusters' };
    case 'Edges':
      return { icon: 'scoringEdge', label: 'Buildings on Map Edge' };
  }
}

function dispatchMove(move: Move): void {
  const result = defaultHistoryStore.dispatch(move);
  if (result.accepted) {
    defaultInteractionStore.clearTransient();
  }
}

function activePlayerOf(state: GameState) {
  return state.activePlayer !== null && isInGame(state, state.activePlayer)
    ? playerOf(state, state.activePlayer)
    : null;
}

// ---------- Round Tiles Column (R6 top -> R1 bottom + Final Scoring) ----------

export interface RoundTilesColumnProps {
  readonly compact?: boolean;
  readonly className?: string;
}

export function RoundTilesColumn({ compact = false, className = '' }: RoundTilesColumnProps) {
  const { state } = useHistoryStore();
  const options = gameOptionsOf(state);
  const scoring = options.finalScoring;
  const inSetup = state.phase === 'SettingUp';

  // Render R6 at top down to R1 at bottom (matching Godot main.tscn)
  const rounds = Array.from({ length: CONFIG.rounds }, (_, i) => CONFIG.rounds - i);

  return (
    <div className={`flex flex-col items-center gap-1.5 ${className}`} aria-label="Round tiles">
      {scoring !== null && (
        <div
          data-anim-anchor={animAnchorFinalTile()}
          className={`flex items-center justify-center gap-1.5 rounded-md border-2 px-2 py-1 ${
            compact ? 'h-10 w-36' : 'h-12 w-44'
          }`}
          style={{
            background: `linear-gradient(180deg, ${PARCHMENT_TOP} 0%, ${PARCHMENT_BOTTOM} 100%)`,
            borderColor: PARCHMENT_EDGE,
          }}
          title={`Final Scoring: ${finalScoringIcon(scoring).label}`}
        >
          <IconSvg id={finalScoringIcon(scoring).icon} size={compact ? 24 : 30} />
          <span className="text-[11px] leading-tight font-bold text-amber-950">
            {finalScoringIcon(scoring).label}
          </span>
        </div>
      )}

      {rounds.map((roundNumber) => {
        const tileId = state.chosenRoundTiles[roundNumber - 1] ?? null;
        const isCurrent = state.round === roundNumber && state.phase !== 'Finished';
        const isPast = state.round > roundNumber || state.phase === 'Finished';

        return (
          <RoundTileCard
            key={roundNumber}
            tileId={tileId}
            roundNumber={roundNumber}
            isCurrent={isCurrent}
            selected={inSetup && isCurrent}
            isPast={isPast}
            compact={compact}
            onClick={
              inSetup ? () => dispatchMove({ $type: 'SetRound', round: roundNumber }) : undefined
            }
          />
        );
      })}
    </div>
  );
}

// ---------- Power Actions Row ----------

export interface PowerActionsRowProps {
  readonly compact?: boolean;
  readonly className?: string;
}

export function PowerActionsRow({ compact = false, className = '' }: PowerActionsRowProps) {
  const { state } = useHistoryStore();
  const interaction = useInteractionStore();
  const active = activePlayerOf(state);
  const inSetup = state.phase === 'SettingUp';
  const isChashStronghold =
    active !== null &&
    state.phase === 'Playing' &&
    active.faction === 'ChashDallah' &&
    playerStrongholdBuilt(active);

  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-1.5 ${className}`}
      aria-label="Power actions"
    >
      {Array.from({ length: POWER_ACTION_COUNT }, (_, actionId) => {
        const taken = state.powerActionsTaken.includes(actionId);
        const cost = active ? Rules.powerActionCost(state, active.faction, actionId) : undefined;
        const open =
          active !== null &&
          state.phase === 'Playing' &&
          Rules.powerActionOpen(state, active.faction, actionId);

        const canPayPower =
          open &&
          active !== null &&
          applyMove(state, {
            $type: 'TakePowerAction',
            player: active.faction,
            action: actionId,
            payWithCoins: false,
          }).accepted;

        const canPayCoins =
          open &&
          isChashStronghold &&
          active !== null &&
          applyMove(state, {
            $type: 'TakePowerAction',
            player: active.faction,
            action: actionId,
            payWithCoins: true,
          }).accepted;

        const canTake = canPayPower || canPayCoins;
        const bothAccepted = canPayPower && canPayCoins;
        const chashOpen = interaction.chashPowerAction === actionId && bothAccepted;

        const handleClick = () => {
          if (inSetup) {
            dispatchMove({ $type: 'TogglePowerAction', action: actionId });
            return;
          }
          if (active === null || !canTake) return;
          if (bothAccepted) {
            defaultInteractionStore.setChashPowerAction(chashOpen ? null : actionId);
            return;
          }
          dispatchMove({
            $type: 'TakePowerAction',
            player: active.faction,
            action: actionId,
            payWithCoins: canPayCoins && !canPayPower,
          });
        };

        const powerCost =
          active !== null ? Rules.powerActionCost(state, active.faction, actionId) : 0;
        const coinCost =
          active !== null ? Rules.coinPowerActionCost(state, active.faction, actionId) : 0;

        return (
          <div key={actionId} className="relative flex flex-col items-center">
            <PowerActionCard
              actionId={actionId}
              cost={cost}
              taken={taken}
              highlighted={canTake}
              selected={chashOpen}
              disabled={!inSetup && !canTake}
              compact={compact}
              onClick={handleClick}
            />

            {chashOpen && active !== null && (
              <div
                role="group"
                aria-label="Choose power action payment"
                className="tm-stone-frame absolute top-full left-1/2 z-30 mt-1 flex -translate-x-1/2 items-center gap-1 p-1 whitespace-nowrap"
              >
                <button
                  type="button"
                  onClick={() => {
                    defaultInteractionStore.setChashPowerAction(null);
                    dispatchMove({
                      $type: 'TakePowerAction',
                      player: active.faction,
                      action: actionId,
                      payWithCoins: false,
                    });
                  }}
                  className="tm-stone-key tm-glow-yellow px-2 py-1 text-xs"
                  aria-label={`Pay ${powerCost} Power`}
                >
                  <IconSvg id="powerSpend" size={16} count={powerCost} />
                  <span>Pay {powerCost} Power</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    defaultInteractionStore.setChashPowerAction(null);
                    dispatchMove({
                      $type: 'TakePowerAction',
                      player: active.faction,
                      action: actionId,
                      payWithCoins: true,
                    });
                  }}
                  className="tm-stone-key tm-glow-yellow px-2 py-1 text-xs"
                  aria-label={`Pay ${coinCost} Coins`}
                >
                  <IconSvg id="coin" size={16} count={coinCost} />
                  <span>Pay {coinCost} Coins</span>
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Favor Bank Grid (4 cols x 3 rows) ----------

export interface FavorBankGridProps {
  readonly compact?: boolean;
  readonly className?: string;
}

export function FavorBankGrid({ compact = false, className = '' }: FavorBankGridProps) {
  const { state } = useHistoryStore();
  const interaction = useInteractionStore();
  const active = activePlayerOf(state);
  const inSetup = state.phase === 'SettingUp';
  const freeMode = isPlanning(state);

  // Someone who owes a favor (could be Ice Maidens during ChoosingFactions or active player during Playing)
  const favorChooser = state.players.find((p) => p.favorsOwed > 0) ?? null;

  // Conspirators Stronghold: swapping a held favor for one from the bank
  const conspiratorsSwap =
    interaction.selection?.kind === 'bonus' &&
    interaction.selection.bonus.action === 'SwapFavor' &&
    interaction.conspiratorsSwapReturn !== null
      ? {
          player: interaction.selection.faction,
          source: interaction.selection.bonus.source,
          returnFavor: interaction.conspiratorsSwapReturn,
        }
      : null;

  // Nafghar Conspirators Hall of the Covenant: 3-step favor of a cult at 0 (once power offers are answered)
  const covenantFavors =
    state.phase === 'Playing' &&
    state.powerOffers.length === 0 &&
    active !== null &&
    hasOffer(active.landscapeOffers, LandscapeOffer.CovenantFavor)
      ? Rules.covenantFavors(state, active.faction)
      : null;

  // Match Godot: 4 columns by track (Fire=0..2, Water=3..5, Earth=6..8, Air=9..11), 3 rows (1-step, 2-step, 3-step)
  const rows = [0, 1, 2];
  const cols = [0, 1, 2, 3];

  return (
    <div
      className={`grid grid-cols-4 gap-1 ${className}`}
      role="group"
      aria-label="Favor tiles bank"
    >
      {rows.map((stepOffset) =>
        cols.map((trackIndex) => {
          const favorId = trackIndex * 3 + stepOffset;
          if (favorId >= FAVOR_COUNT) return null;
          const stack = state.favorBank[favorId] ?? [];
          const count = stack.length;

          const canSwapTake =
            conspiratorsSwap !== null &&
            applyMove(state, {
              $type: 'BonusSwapFavor',
              player: conspiratorsSwap.player,
              source: conspiratorsSwap.source,
              returnFavor: conspiratorsSwap.returnFavor,
              takeFavor: favorId,
            }).accepted;

          const canTakeOwed =
            favorChooser !== null &&
            Rules.canTakeFavor(state, favorChooser.faction, favorId) &&
            applyMove(state, {
              $type: 'TakeFavor',
              player: favorChooser.faction,
              favor: favorId,
            }).accepted;

          const canTakeCovenant =
            covenantFavors !== null &&
            active !== null &&
            covenantFavors.includes(favorId) &&
            applyMove(state, {
              $type: 'TakeFavor',
              player: active.faction,
              favor: favorId,
            }).accepted;

          const canTakeNow = canTakeOwed || canTakeCovenant;

          const canEdit =
            (inSetup || freeMode) &&
            active !== null &&
            applyMove(state, {
              $type: 'EditFavor',
              player: active.faction,
              favor: favorId,
              take: true,
            }).accepted;

          const handleClick = () => {
            if (canSwapTake && conspiratorsSwap !== null) {
              dispatchMove({
                $type: 'BonusSwapFavor',
                player: conspiratorsSwap.player,
                source: conspiratorsSwap.source,
                returnFavor: conspiratorsSwap.returnFavor,
                takeFavor: favorId,
              });
              return;
            }
            if (canTakeOwed && favorChooser !== null) {
              dispatchMove({
                $type: 'TakeFavor',
                player: favorChooser.faction,
                favor: favorId,
              });
              return;
            }
            if (canTakeCovenant && active !== null) {
              dispatchMove({
                $type: 'TakeFavor',
                player: active.faction,
                favor: favorId,
              });
              return;
            }
            if (canEdit && active !== null) {
              dispatchMove({
                $type: 'EditFavor',
                player: active.faction,
                favor: favorId,
                take: true,
              });
            }
          };

          return (
            <FavorTileCard
              key={favorId}
              favorId={favorId}
              count={count}
              highlighted={canSwapTake || canTakeNow}
              disabled={!canSwapTake && !canTakeNow && !canEdit}
              compact={compact}
              onClick={handleClick}
            />
          );
        }),
      )}
    </div>
  );
}

// ---------- Key Bank Grid (2 cols x 4 rows) ----------

export interface KeyBankGridProps {
  readonly compact?: boolean;
  readonly className?: string;
}

export function KeyBankGrid({ compact = false, className = '' }: KeyBankGridProps) {
  const { state } = useHistoryStore();
  const { selection } = useInteractionStore();
  const active = activePlayerOf(state);
  const inSetup = state.phase === 'SettingUp';

  const townNeeded =
    active !== null &&
    state.phase === 'Playing' &&
    (Rules.formableTowns(state, active.faction).length > 0 ||
      Rules.riverTowns(state, active.faction).length > 0);

  const atlanteansStartingTown =
    isInGame(state, 'Atlanteans') && playerOf(state, 'Atlanteans').startingTownOwed;

  const canPickKey = townNeeded || atlanteansStartingTown || inSetup;

  return (
    <div
      className={`grid grid-cols-2 gap-1 ${className}`}
      role="group"
      aria-label="Town key tiles bank"
    >
      {Array.from({ length: KEY_TILE_COUNT }, (_, tileId) => {
        const stack = state.keyBank[tileId] ?? [];
        const count = stack.length;
        const isSelected = selection?.kind === 'townKey' && selection.tileId === tileId;

        const handleClick = () => {
          if (count <= 0) return;
          if (atlanteansStartingTown) {
            // Atlanteans starting town: stronghold hex
            const shHex = Rules.strongholdHex(state, 'Atlanteans');
            if (shHex !== null) {
              dispatchMove({
                $type: 'FormTown',
                player: 'Atlanteans',
                token: tileId,
                hex: shHex,
              });
              return;
            }
          }
          if (!canPickKey) return;
          if (isSelected) {
            defaultInteractionStore.clearSelection();
          } else {
            defaultInteractionStore.select({ kind: 'townKey', tileId });
          }
        };

        const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
          if (!canPickKey || atlanteansStartingTown || count <= 0 || event.button !== 0) return;
          defaultInteractionStore.startDrag({
            target: { kind: 'townKey', tileId },
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            x: event.clientX,
            y: event.clientY,
            isDragging: false,
          });
        };

        return (
          <KeyTileCard
            key={tileId}
            tileId={tileId}
            count={count}
            highlighted={canPickKey && count > 0}
            selected={isSelected}
            disabled={!canPickKey || count <= 0}
            compact={compact}
            onClick={handleClick}
            onPointerDown={handlePointerDown}
          />
        );
      })}
    </div>
  );
}

// ---------- Pass Tile Bank Row ----------

export interface PassTileBankRowProps {
  readonly compact?: boolean;
  readonly className?: string;
}

export function PassTileBankRow({ compact = false, className = '' }: PassTileBankRowProps) {
  const { state } = useHistoryStore();
  const active = activePlayerOf(state);
  const options = gameOptionsOf(state);
  const inSetup = state.phase === 'SettingUp';

  const availableTiles = state.passTileBank.filter((id): id is number => id !== null);
  if (availableTiles.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-start justify-center gap-1.5 ${className}`}
      role="group"
      aria-label="Pass tiles bank"
    >
      {availableTiles.map((tileId) => {
        const coins = state.passTileCoins[tileId] ?? 0;

        const canPickSetup =
          state.phase === 'PickingPassTiles' &&
          active !== null &&
          applyMove(state, { $type: 'PickPassTile', player: active.faction, tile: tileId })
            .accepted;

        const canPassWithTile =
          state.phase === 'Playing' &&
          active !== null &&
          applyMove(state, { $type: 'Pass', player: active.faction, passTile: tileId }).accepted;

        const canEditTile =
          inSetup &&
          active !== null &&
          applyMove(state, { $type: 'EditPassTile', player: active.faction, tile: tileId })
            .accepted;

        const canTakeCoin =
          options.calculator &&
          coins > 0 &&
          applyMove(state, { $type: 'TakePassTileCoin', tile: tileId }).accepted;

        const canDecrementCoin =
          inSetup &&
          applyMove(state, { $type: 'EditPassTileCoins', tile: tileId, delta: -1 }).accepted;

        const canIncrementCoin =
          inSetup &&
          applyMove(state, { $type: 'EditPassTileCoins', tile: tileId, delta: 1 }).accepted;

        const cardInteractive = canPickSetup || canPassWithTile || canEditTile;

        const handleClick = () => {
          if (canPickSetup && active !== null) {
            dispatchMove({ $type: 'PickPassTile', player: active.faction, tile: tileId });
            return;
          }
          if (canPassWithTile && active !== null) {
            dispatchMove({ $type: 'Pass', player: active.faction, passTile: tileId });
            return;
          }
          if (canEditTile && active !== null) {
            dispatchMove({ $type: 'EditPassTile', player: active.faction, tile: tileId });
          }
        };

        const handleContextMenu = (event: React.MouseEvent<HTMLElement>) => {
          if (inSetup) {
            event.preventDefault();
            dispatchMove({
              $type: 'EditPassTileCoins',
              tile: tileId,
              delta: event.shiftKey ? -1 : 1,
            });
            return;
          }
          if (options.calculator && coins > 0) {
            event.preventDefault();
            dispatchMove({ $type: 'TakePassTileCoin', tile: tileId });
          }
        };

        return (
          <div key={tileId} className="flex flex-col items-center gap-1">
            <PassTileCard
              tileId={tileId}
              coins={coins}
              highlighted={canPickSetup || (active?.passTileOwed ?? false)}
              disabled={!cardInteractive}
              compact={compact}
              onClick={handleClick}
              onContextMenu={inSetup || options.calculator ? handleContextMenu : undefined}
            />

            {/* Calculator mode: touch-friendly -1c coin take pill */}
            {canTakeCoin && (
              <button
                type="button"
                onClick={() => dispatchMove({ $type: 'TakePassTileCoin', tile: tileId })}
                className="tm-stone-key rounded-full px-2 py-0.5 text-[11px] font-bold text-amber-300"
                title="Take 1 coin off this pass tile"
                aria-label={`Take 1 coin from pass tile ${tileId + 1}`}
              >
                -1c
              </button>
            )}

            {/* Edit Position (SettingUp): touch-friendly -c / +c coin steppers */}
            {inSetup && (
              <div
                className="flex items-center gap-0.5"
                role="group"
                aria-label={`Coins on pass tile ${tileId + 1}`}
              >
                <button
                  type="button"
                  disabled={!canDecrementCoin}
                  onClick={() =>
                    dispatchMove({ $type: 'EditPassTileCoins', tile: tileId, delta: -1 })
                  }
                  className="tm-stone-key px-1.5 py-0.5 text-[10px] font-bold"
                  title="Remove 1 coin from this pass tile"
                  aria-label={`Remove 1 coin from pass tile ${tileId + 1}`}
                >
                  -c
                </button>
                <button
                  type="button"
                  disabled={!canIncrementCoin}
                  onClick={() =>
                    dispatchMove({ $type: 'EditPassTileCoins', tile: tileId, delta: 1 })
                  }
                  className="tm-stone-key px-1.5 py-0.5 text-[10px] font-bold"
                  title="Add 1 coin to this pass tile"
                  aria-label={`Add 1 coin to pass tile ${tileId + 1}`}
                >
                  +c
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
