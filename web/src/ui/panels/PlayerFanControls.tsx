import { applyMove, type GameState, type PlayerState } from '@core/index';
import type { HistoryStore, InteractionSnapshot, InteractionStore } from '@store/index';
import { GOBLIN_TREASURE_ROWS } from './player-panel-helpers';

export interface ChangelingReturnBannerProps {
  readonly player: PlayerState;
  readonly interaction: InteractionSnapshot;
  readonly historyStore: HistoryStore;
  readonly interactionStore: InteractionStore;
}

export function ChangelingReturnBanner({
  player,
  interaction,
  historyStore,
  interactionStore,
}: ChangelingReturnBannerProps) {
  if (player.faction !== 'Changelings' || interaction.changelingReturnChoice === null) {
    return null;
  }

  return (
    <div className="tm-sunken tm-glow-yellow flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 text-xs">
      <span className="font-bold text-[#f0d27a]">Return dwelling to:</span>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            const choice = interaction.changelingReturnChoice;
            if (!choice) return;
            historyStore.dispatch({
              $type: 'UpgradeBuilding',
              building: choice.building,
              hex: choice.hex,
              returnBesideStronghold: false,
            });
            interactionStore.setChangelingReturnChoice(null);
          }}
          className="tm-stone-key tm-glow-yellow px-2 py-1 text-[11px] text-[#f0d27a]"
        >
          Return to Dwelling row
        </button>
        <button
          type="button"
          onClick={() => {
            const choice = interaction.changelingReturnChoice;
            if (!choice) return;
            historyStore.dispatch({
              $type: 'UpgradeBuilding',
              building: choice.building,
              hex: choice.hex,
              returnBesideStronghold: true,
            });
            interactionStore.setChangelingReturnChoice(null);
          }}
          className="tm-stone-key tm-glow-yellow px-2 py-1 text-[11px] text-[#f0d27a]"
        >
          Return beside Stronghold
        </button>
        <button
          type="button"
          onClick={() => interactionStore.setChangelingReturnChoice(null)}
          className="tm-stone-key px-2 py-1 text-[11px]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export interface PlayerFanBannersProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly isGoblinsTreasureRowMode: boolean;
  readonly interaction: InteractionSnapshot;
  readonly historyStore: HistoryStore;
  readonly interactionStore: InteractionStore;
}

export function PlayerFanBanners({
  player,
  state,
  isGoblinsTreasureRowMode,
  interaction,
  historyStore,
  interactionStore,
}: PlayerFanBannersProps) {
  return (
    <>
      {/* Goblins quick treasure row bar when choosing */}
      {isGoblinsTreasureRowMode && (
        <div className="tm-sunken flex flex-wrap items-center gap-1 p-1.5 text-[11px]">
          <span className="font-semibold text-[#f0d27a]">Spend Treasure on:</span>
          {GOBLIN_TREASURE_ROWS.map((row) => {
            const ok = applyMove(state, {
              $type: 'SpendTreasure',
              player: player.faction,
              kind: row.kind,
            }).accepted;
            return (
              <button
                key={row.kind}
                type="button"
                disabled={!ok}
                onClick={() => {
                  historyStore.dispatch({
                    $type: 'SpendTreasure',
                    player: player.faction,
                    kind: row.kind,
                  });
                  interactionStore.setGoblinsChoosing(false);
                }}
                className="tm-stone-key px-2 py-0.5 text-[11px]"
              >
                {row.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => interactionStore.setGoblinsChoosing(false)}
            className="tm-stone-key px-2 py-0.5 text-[11px]"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Djinni swap status banner */}
      {player.faction === 'Djinni' && interaction.djinniSwap.active && (
        <div className="tm-sunken tm-glow-yellow flex items-center justify-between gap-2 px-2 py-1 text-[11px]">
          <span className="text-[#f0d27a]">
            {interaction.djinniSwap.firstTrack
              ? `Click a second cult track to swap with ${interaction.djinniSwap.firstTrack}.`
              : 'Click two cult tracks to swap markers.'}
          </span>
          <button
            type="button"
            onClick={() => interactionStore.setDjinniSwap(false)}
            className="tm-stone-key px-2 py-0.5 text-[10px]"
          >
            Cancel
          </button>
        </div>
      )}
    </>
  );
}
