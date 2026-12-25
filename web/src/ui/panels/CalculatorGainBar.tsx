import type { IconId } from '@art/index';
import {
  applyMove,
  factionName,
  gameOptionsOf,
  type Faction,
  type GainKind,
  type GameState,
} from '@core/index';
import { defaultHistoryStore, type HistoryStore } from '@store/index';
import { IconSvg } from '@ui/primitives';

export interface CalculatorGainBarProps {
  readonly state: GameState;
  readonly faction: Faction;
  readonly historyStore?: HistoryStore;
}

const GAIN_ITEMS: readonly {
  readonly kind: GainKind;
  readonly icon: IconId;
  readonly label: string;
}[] = [
  { kind: 'Coin', icon: 'coin', label: '+1 Coin' },
  { kind: 'Worker', icon: 'worker', label: '+1 Worker' },
  { kind: 'Priest', icon: 'priest', label: '+1 Priest' },
  { kind: 'Power', icon: 'powerGain', label: '+1 Power' },
];

/**
 * Calculator mode `+1` gain strip rendered directly above the active player's board
 * (`MainCalculatorGain.cs` parity). Strict Calculator mode exposes Power only.
 */
export function CalculatorGainBar({
  state,
  faction,
  historyStore = defaultHistoryStore,
}: CalculatorGainBarProps) {
  const options = gameOptionsOf(state);
  if (!options.calculator) return null;
  if (state.phase !== 'Playing' && state.phase !== 'RoundEndSpades') return null;

  const items = options.calculatorStrict
    ? GAIN_ITEMS.filter((item) => item.kind === 'Power')
    : GAIN_ITEMS;

  return (
    <div
      role="toolbar"
      aria-label={`Calculator +1 resources for ${factionName(faction)}`}
      className="tm-stone-frame flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5"
    >
      <span className="text-[11px] font-bold tracking-wide text-[#f0d27a] uppercase">
        Calculator +1
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {items.map((item) => {
          const move = { $type: 'CalculatorGain', player: faction, kind: item.kind } as const;
          const accepted = applyMove(state, move).accepted;
          return (
            <button
              key={item.kind}
              type="button"
              disabled={!accepted}
              onClick={() => historyStore.dispatch(move)}
              aria-label={`${item.label} for ${factionName(faction)}`}
              title={item.label}
              className={`tm-stone-key px-2.5 py-1 text-xs ${
                accepted ? 'hover:brightness-110' : ''
              }`}
            >
              <span className="font-extrabold text-[#f0d27a]">+1</span>
              <IconSvg id={item.icon} size={18} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
