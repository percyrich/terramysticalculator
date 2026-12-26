import { useState } from 'react';
import { BOWL_EDGES, BOWL_FILLS } from '@art/index';
import { applyMove, type GameState, type Move, type PlayerState } from '@core/index';
import type { HistoryStore } from '@store/index';
import { animAnchorBowl1, animAnchorBowl2, animAnchorBowl3 } from '@ui/anim-anchors';

export interface PlayerPowerBowlsProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly isSettingUp: boolean;
  readonly canBurnPower: boolean;
  readonly historyStore: HistoryStore;
}

export function PlayerPowerBowls({
  player,
  state,
  isSettingUp,
  canBurnPower,
  historyStore,
}: PlayerPowerBowlsProps) {
  const [showConversions, setShowConversions] = useState(false);

  const bowls = [
    {
      label: 'I',
      bowlNum: 1 as const,
      count: player.power.bowl1,
      idx: 0,
      anchor: animAnchorBowl1(player.faction),
      onClick: isSettingUp
        ? () =>
            historyStore.dispatch({
              $type: 'EditPowerToken',
              player: player.faction,
              fromBowl: null,
              toBowl: 1,
            })
        : undefined,
      title: isSettingUp ? 'Power Bowl I — click +1, right-click -1' : 'Power Bowl I',
    },
    {
      label: 'II',
      bowlNum: 2 as const,
      count: player.power.bowl2,
      idx: 1,
      anchor: animAnchorBowl2(player.faction),
      onClick: isSettingUp
        ? () =>
            historyStore.dispatch({
              $type: 'EditPowerToken',
              player: player.faction,
              fromBowl: null,
              toBowl: 2,
            })
        : canBurnPower
          ? () => historyStore.dispatch({ $type: 'BurnPower', player: player.faction })
          : undefined,
      title: isSettingUp
        ? 'Power Bowl II — click +1, right-click -1'
        : canBurnPower
          ? 'Power Bowl II — click to burn 1 power'
          : 'Power Bowl II',
    },
    {
      label: 'III',
      bowlNum: 3 as const,
      count: player.power.bowl3,
      idx: 2,
      anchor: animAnchorBowl3(player.faction),
      onClick: isSettingUp
        ? () =>
            historyStore.dispatch({
              $type: 'EditPowerToken',
              player: player.faction,
              fromBowl: null,
              toBowl: 3,
            })
        : () => setShowConversions((prev) => !prev),
      title: isSettingUp
        ? 'Power Bowl III — click +1, right-click -1'
        : 'Power Bowl III — click to toggle power & resource conversions',
    },
  ] as const;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        {bowls.map((bowl) => {
          const isShapeshifterOffer = bowl.idx === 2 && player.tokenOfferOwed;
          return (
            <button
              key={bowl.label}
              type="button"
              data-anim-anchor={bowl.anchor}
              onClick={bowl.onClick}
              onContextMenu={(e) => {
                if (!isSettingUp) return;
                e.preventDefault();
                historyStore.dispatch({
                  $type: 'EditPowerToken',
                  player: player.faction,
                  fromBowl: bowl.bowlNum,
                  toBowl: null,
                });
              }}
              disabled={bowl.onClick === undefined}
              title={bowl.title}
              className={`flex flex-col items-center justify-center rounded-md px-1.5 py-1 text-[#24122a] transition-transform disabled:cursor-default ${
                isShapeshifterOffer ? 'tm-glow-yellow' : ''
              }`}
              style={{
                backgroundColor: BOWL_FILLS[bowl.idx],
                border: `2px solid ${BOWL_EDGES[bowl.idx]}`,
              }}
            >
              <div className="flex w-full items-center justify-between text-[10px] font-bold">
                <span>Bowl {bowl.label}</span>
                <span className="text-sm font-extrabold">{bowl.count}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap justify-center gap-0.5">
                {Array.from({ length: Math.min(bowl.count, 12) }, (_, i) => (
                  <span
                    key={i}
                    className="inline-block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: BOWL_EDGES[bowl.idx] }}
                  />
                ))}
                {bowl.count > 12 && (
                  <span className="text-[9px] font-bold">+{bowl.count - 12}</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Shapeshifters token offer */}
      {player.tokenOfferOwed && (
        <div className="tm-sunken tm-glow-yellow flex items-center justify-between gap-2 px-2 py-1 text-xs">
          <span>Pay 1 VP for Bowl III token?</span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() =>
                historyStore.dispatch({
                  $type: 'AnswerTokenOffer',
                  player: player.faction,
                  accept: true,
                })
              }
              className="tm-stone-key px-2 py-0.5 text-xs"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() =>
                historyStore.dispatch({
                  $type: 'AnswerTokenOffer',
                  player: player.faction,
                  accept: false,
                })
              }
              className="tm-stone-key px-2 py-0.5 text-xs"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Inline Conversions Strip */}
      {showConversions && (
        <div className="tm-sunken flex flex-wrap items-center gap-1 p-1.5 text-[11px]">
          {(
            [
              {
                label: '1pw→1c',
                move: { $type: 'ConvertPowerToCoin', player: player.faction } as Move,
              },
              {
                label: '3pw→1w',
                move: { $type: 'ConvertPowerToWorker', player: player.faction } as Move,
              },
              {
                label: '5pw→1p',
                move: { $type: 'ConvertPowerToPriest', player: player.faction } as Move,
              },
              {
                label: '1p→1w',
                move: { $type: 'ConvertPriestToWorker', player: player.faction } as Move,
              },
              {
                label: '1w→1c',
                move: { $type: 'ConvertWorkerToCoin', player: player.faction } as Move,
              },
            ] as const
          ).map((conv) => (
            <button
              key={conv.label}
              type="button"
              onClick={() => historyStore.dispatch(conv.move)}
              disabled={!applyMove(state, conv.move).accepted}
              className="tm-stone-key px-1.5 py-0.5 text-[11px]"
            >
              {conv.label}
            </button>
          ))}
          {player.faction === 'Enlightened' && (
            <button
              type="button"
              onClick={() =>
                historyStore.dispatch({ $type: 'BuyPowerToken', player: player.faction })
              }
              disabled={
                !applyMove(state, { $type: 'BuyPowerToken', player: player.faction }).accepted
              }
              className="tm-stone-key px-1.5 py-0.5 text-[11px] text-[#d6a3e3]"
              title="Pay 4 coins to add 1 power token to Bowl III"
            >
              4c→1tok(III)
            </button>
          )}
          {player.faction === 'Alchemists' && (
            <>
              <button
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'ConvertVictoryPointToCoin',
                    player: player.faction,
                  })
                }
                disabled={
                  !applyMove(state, {
                    $type: 'ConvertVictoryPointToCoin',
                    player: player.faction,
                  }).accepted
                }
                className="tm-stone-key px-1.5 py-0.5 text-[11px]"
              >
                1VP→1c
              </button>
              <button
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'ConvertCoinsToVictoryPoint',
                    player: player.faction,
                  })
                }
                disabled={
                  !applyMove(state, {
                    $type: 'ConvertCoinsToVictoryPoint',
                    player: player.faction,
                  }).accepted
                }
                className="tm-stone-key px-1.5 py-0.5 text-[11px]"
              >
                2c→1VP
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
