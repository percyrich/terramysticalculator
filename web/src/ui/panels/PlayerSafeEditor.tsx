import { safePriestList, type GameState, type PlayerState } from '@core/index';
import type { HistoryStore, InteractionSnapshot, InteractionStore } from '@store/index';
import { IconSvg } from '@ui/primitives';
import { clamp } from './player-panel-helpers';

export interface PlayerSafeEditorProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly isSettingUp: boolean;
  readonly interaction: InteractionSnapshot;
  readonly historyStore: HistoryStore;
  readonly interactionStore: InteractionStore;
}

export function PlayerSafeEditor({
  player,
  state,
  isSettingUp,
  interaction,
  historyStore,
  interactionStore,
}: PlayerSafeEditorProps) {
  if (player.faction !== 'Treasurers') return null;

  const treasuryOffer = state.treasuryOffer;
  const treasuryChosen = state.treasuryChosen ?? { coins: 0, workers: 0, priests: 0, power: 0 };
  const treasuryLeft = treasuryOffer
    ? {
        coins: treasuryOffer.coins - treasuryChosen.coins,
        workers: treasuryOffer.workers - treasuryChosen.workers,
        priests: treasuryOffer.priests - treasuryChosen.priests,
      }
    : null;

  const safeTakeOutMost = state.safeTakeOut;
  const safeTakeOutChosen = safeTakeOutMost
    ? {
        coins: clamp(
          interaction.safeTakeOut?.coins ?? safeTakeOutMost.coins,
          0,
          safeTakeOutMost.coins,
        ),
        workers: clamp(
          interaction.safeTakeOut?.workers ?? safeTakeOutMost.workers,
          0,
          safeTakeOutMost.workers,
        ),
      }
    : null;

  const safePriestsCount = safePriestList(player).length;
  const showSetupEditor = isSettingUp && interaction.safeEditorOpen;

  if (treasuryOffer === null && safeTakeOutMost === null && !showSetupEditor) {
    return null;
  }

  return (
    <>
      {/* Treasurers Safe Offer Tray (when treasuryOffer is active) */}
      {treasuryOffer !== null && treasuryLeft !== null && (
        <div className="tm-sunken tm-glow-yellow flex flex-col gap-1.5 p-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#f0d27a]">Safe Offer (click to store)</span>
            <button
              type="button"
              disabled={
                treasuryLeft.coins <= 0 && treasuryLeft.workers <= 0 && treasuryLeft.priests <= 0
              }
              onClick={() =>
                historyStore.dispatch({
                  $type: 'ChooseForSafe',
                  player: 'Treasurers',
                  coins: treasuryOffer.coins,
                  workers: treasuryOffer.workers,
                  priests: treasuryOffer.priests,
                })
              }
              className="tm-stone-key px-2 py-0.5 text-[11px] text-[#f0d27a]"
            >
              All
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {treasuryLeft.coins > 0 && (
              <button
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'ChooseForSafe',
                    player: 'Treasurers',
                    coins: treasuryChosen.coins + 1,
                    workers: treasuryChosen.workers,
                    priests: treasuryChosen.priests,
                  })
                }
                className="tm-stone-key px-2 py-0.5 text-xs"
              >
                <IconSvg id="coin" size={16} /> +{treasuryLeft.coins}
              </button>
            )}
            {treasuryLeft.workers > 0 && (
              <button
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'ChooseForSafe',
                    player: 'Treasurers',
                    coins: treasuryChosen.coins,
                    workers: treasuryChosen.workers + 1,
                    priests: treasuryChosen.priests,
                  })
                }
                className="tm-stone-key px-2 py-0.5 text-xs"
              >
                <IconSvg id="worker" size={16} /> +{treasuryLeft.workers}
              </button>
            )}
            {treasuryLeft.priests > 0 && (
              <button
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'ChooseForSafe',
                    player: 'Treasurers',
                    coins: treasuryChosen.coins,
                    workers: treasuryChosen.workers,
                    priests: treasuryChosen.priests + 1,
                  })
                }
                className="tm-stone-key px-2 py-0.5 text-xs"
              >
                <IconSvg id="priest" size={16} /> +{treasuryLeft.priests}
              </button>
            )}
            {treasuryLeft.coins === 0 &&
              treasuryLeft.workers === 0 &&
              treasuryLeft.priests === 0 && (
                <span className="text-[11px] text-[#a9b9c8]">All stored — click confirm.</span>
              )}
          </div>

          {(treasuryChosen.coins > 0 ||
            treasuryChosen.workers > 0 ||
            treasuryChosen.priests > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[#3f5567]/60 pt-1">
              <span className="text-[11px] text-[#a9b9c8]">Going in (click to take back):</span>
              {treasuryChosen.coins > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'ChooseForSafe',
                      player: 'Treasurers',
                      coins: treasuryChosen.coins - 1,
                      workers: treasuryChosen.workers,
                      priests: treasuryChosen.priests,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  <IconSvg id="coin" size={16} /> {treasuryChosen.coins} (-1)
                </button>
              )}
              {treasuryChosen.workers > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'ChooseForSafe',
                      player: 'Treasurers',
                      coins: treasuryChosen.coins,
                      workers: treasuryChosen.workers - 1,
                      priests: treasuryChosen.priests,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  <IconSvg id="worker" size={16} /> {treasuryChosen.workers} (-1)
                </button>
              )}
              {treasuryChosen.priests > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'ChooseForSafe',
                      player: 'Treasurers',
                      coins: treasuryChosen.coins,
                      workers: treasuryChosen.workers,
                      priests: treasuryChosen.priests - 1,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  <IconSvg id="priest" size={16} /> {treasuryChosen.priests} (-1)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Treasurers Safe Take Out Controls (Nafghar Emergency Department / Mint) */}
      {safeTakeOutMost !== null && safeTakeOutChosen !== null && (
        <div className="tm-sunken tm-glow-yellow flex flex-wrap items-center justify-between gap-2 p-2 text-xs">
          <span className="font-bold text-[#f0d27a]">Take from Safe (doubled):</span>
          <div className="flex flex-wrap items-center gap-2">
            {safeTakeOutMost.coins > 0 && (
              <div className="flex items-center gap-1">
                <IconSvg id="coin" size={16} />
                <button
                  type="button"
                  disabled={safeTakeOutChosen.coins <= 0}
                  onClick={() =>
                    interactionStore.setSafeTakeOut({
                      coins: clamp(safeTakeOutChosen.coins - 1, 0, safeTakeOutMost.coins),
                      workers: safeTakeOutChosen.workers,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  -
                </button>
                <span className="min-w-[2.2rem] text-center font-bold">
                  {safeTakeOutChosen.coins}/{safeTakeOutMost.coins}
                </span>
                <button
                  type="button"
                  disabled={safeTakeOutChosen.coins >= safeTakeOutMost.coins}
                  onClick={() =>
                    interactionStore.setSafeTakeOut({
                      coins: clamp(safeTakeOutChosen.coins + 1, 0, safeTakeOutMost.coins),
                      workers: safeTakeOutChosen.workers,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  +
                </button>
              </div>
            )}
            {safeTakeOutMost.workers > 0 && (
              <div className="flex items-center gap-1">
                <IconSvg id="worker" size={16} />
                <button
                  type="button"
                  disabled={safeTakeOutChosen.workers <= 0}
                  onClick={() =>
                    interactionStore.setSafeTakeOut({
                      coins: safeTakeOutChosen.coins,
                      workers: clamp(safeTakeOutChosen.workers - 1, 0, safeTakeOutMost.workers),
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  -
                </button>
                <span className="min-w-[2.2rem] text-center font-bold">
                  {safeTakeOutChosen.workers}/{safeTakeOutMost.workers}
                </span>
                <button
                  type="button"
                  disabled={safeTakeOutChosen.workers >= safeTakeOutMost.workers}
                  onClick={() =>
                    interactionStore.setSafeTakeOut({
                      coins: safeTakeOutChosen.coins,
                      workers: clamp(safeTakeOutChosen.workers + 1, 0, safeTakeOutMost.workers),
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  +
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Treasurers Setup Safe Editor (single-column + flex-wrap for iPad safety) */}
      {showSetupEditor && (
        <div className="tm-sunken flex flex-col gap-1.5 border border-[#fbba25]/45 p-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="font-bold text-[#f0d27a]">Edit Safe</span>
            <span className="text-[#c7d4e2]">
              {player.safeCoins}c · {player.safeWorkers}w · {safePriestsCount}p
            </span>
          </div>
          {(
            [
              { label: 'Coins', key: 'coins' },
              { label: 'Workers', key: 'workers' },
              { label: 'Priests', key: 'priests' },
            ] as const
          ).map((row) => (
            <div key={row.key} className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[#c7d4e2]">{row.label}</span>
              <div className="flex flex-wrap items-center gap-1">
                {([-10, -1, 1, 10] as const).map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'EditSafe',
                        player: 'Treasurers',
                        coins: row.key === 'coins' ? delta : 0,
                        workers: row.key === 'workers' ? delta : 0,
                        priests: row.key === 'priests' ? delta : 0,
                      })
                    }
                    className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                  >
                    {delta > 0 ? `+${delta}` : String(delta)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
