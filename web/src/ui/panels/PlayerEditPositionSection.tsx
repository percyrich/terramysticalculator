import { factionHasShipping, type Piece, type PlayerState } from '@core/index';
import type { HistoryStore, InteractionSnapshot } from '@store/index';
import type { SelectionTarget } from '@ui/contracts';

export interface PlayerEditPositionSectionProps {
  readonly player: PlayerState;
  readonly passed: boolean;
  readonly topPriest: Piece | null;
  readonly interaction: InteractionSnapshot;
  readonly historyStore: HistoryStore;
  readonly onToggleSelect: (target: SelectionTarget) => void;
}

export function PlayerEditPositionSection({
  player,
  passed,
  topPriest,
  interaction,
  historyStore,
  onToggleSelect,
}: PlayerEditPositionSectionProps) {
  return (
    <section
      aria-label="Edit position controls"
      className="tm-sunken flex flex-col gap-1.5 border border-[#fbba25]/45 p-2 text-[11px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-extrabold tracking-wide text-[#f0d27a] uppercase">Edit Position</span>
        <button
          type="button"
          onClick={() =>
            historyStore.dispatch({
              $type: 'MarkPassed',
              player: player.faction,
              passed: !passed,
            })
          }
          className="tm-stone-key px-2 py-0.5 text-[11px]"
        >
          {passed ? 'Unmark Passed' : 'Mark Passed'}
        </button>
      </div>

      {/* Resource steppers: VP, Coins, Workers (single-column for iPad safety) */}
      <div className="grid grid-cols-1 gap-1">
        {(
          [
            { label: 'VP', resource: 'VictoryPoints' },
            { label: 'Coins', resource: 'Coins' },
            { label: 'Workers', resource: 'Workers' },
          ] as const
        ).map((row) => (
          <div key={row.resource} className="flex flex-wrap items-center justify-between gap-1">
            <span className="font-semibold text-[#c7d4e2]">{row.label}</span>
            <div className="flex flex-wrap items-center gap-1">
              {([-10, -1, 1, 10] as const).map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'EditResource',
                      player: player.faction,
                      resource: row.resource,
                      delta,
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

      {/* Shipping, Spades, Priests */}
      <div className="flex flex-wrap items-center gap-2">
        {factionHasShipping(player.faction) && (
          <div className="flex items-center gap-1">
            <span className="text-[#c7d4e2]">Ship:</span>
            {([-1, 1] as const).map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'EditLevel',
                    player: player.faction,
                    level: 'Shipping',
                    delta,
                  })
                }
                className="tm-stone-key px-1.5 py-0.5 text-[10px]"
              >
                {delta > 0 ? '+1' : '-1'}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1">
          <span className="text-[#c7d4e2]">Spade:</span>
          {([-1, 1] as const).map((delta) => (
            <button
              key={delta}
              type="button"
              onClick={() =>
                historyStore.dispatch({
                  $type: 'EditLevel',
                  player: player.faction,
                  level: 'Spades',
                  delta,
                })
              }
              className="tm-stone-key px-1.5 py-0.5 text-[10px]"
            >
              {delta > 0 ? '+1' : '-1'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <span className="text-[#c7d4e2]">Priests:</span>
          <button
            type="button"
            disabled={player.priestSupply.length === 0}
            onClick={() =>
              historyStore.dispatch({ $type: 'EditGainPriest', player: player.faction })
            }
            className="tm-stone-key px-1.5 py-0.5 text-[10px]"
          >
            Gain +1
          </button>
          <button
            type="button"
            disabled={topPriest === null}
            onClick={() => {
              if (topPriest) {
                historyStore.dispatch({ $type: 'EditReturnPriest', priest: topPriest });
              }
            }}
            className="tm-stone-key px-1.5 py-0.5 text-[10px]"
          >
            Return -1
          </button>
        </div>
      </div>

      {/* Power Bowls +1/-1 and transfers + Wyrm To River */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[#c7d4e2]">Bowls:</span>
        {([1, 2, 3] as const).map((bowl) => (
          <div key={bowl} className="inline-flex items-center gap-0.5">
            <span className="text-[10px] font-bold text-[#d6a3e3]">B{bowl}</span>
            <button
              type="button"
              onClick={() =>
                historyStore.dispatch({
                  $type: 'EditPowerToken',
                  player: player.faction,
                  fromBowl: bowl,
                  toBowl: null,
                })
              }
              className="tm-stone-key px-1.5 py-0.5 text-[10px]"
              title={`Remove 1 token from Bowl ${bowl}`}
            >
              -1
            </button>
            <button
              type="button"
              onClick={() =>
                historyStore.dispatch({
                  $type: 'EditPowerToken',
                  player: player.faction,
                  fromBowl: null,
                  toBowl: bowl,
                })
              }
              className="tm-stone-key px-1.5 py-0.5 text-[10px]"
              title={`Add 1 token to Bowl ${bowl}`}
            >
              +1
            </button>
          </div>
        ))}
        {(
          [
            { from: 1, to: 2, label: 'I→II' },
            { from: 2, to: 3, label: 'II→III' },
            { from: 3, to: 1, label: 'III→I' },
          ] as const
        ).map((x) => (
          <button
            key={x.label}
            type="button"
            onClick={() =>
              historyStore.dispatch({
                $type: 'EditPowerToken',
                player: player.faction,
                fromBowl: x.from,
                toBowl: x.to,
              })
            }
            className="tm-stone-key px-1.5 py-0.5 text-[10px]"
          >
            {x.label}
          </button>
        ))}
        {player.faction === 'ChildrenOfTheWyrm' &&
          ([1, 2, 3] as const).map((bowl) => {
            const selected =
              interaction.selection?.kind === 'powerToken' &&
              interaction.selection.faction === player.faction &&
              interaction.selection.fromBowl === bowl;
            return (
              <button
                key={`wyrm-${bowl}`}
                type="button"
                onClick={() =>
                  onToggleSelect({
                    kind: 'powerToken',
                    faction: player.faction,
                    fromBowl: bowl,
                  })
                }
                className={`tm-stone-key px-1.5 py-0.5 text-[10px] ${
                  selected ? 'tm-glow-yellow' : ''
                }`}
                title={`Select token from Bowl ${bowl} to place on a river hex`}
              >
                B{bowl}→River
              </button>
            );
          })}
      </div>
    </section>
  );
}
