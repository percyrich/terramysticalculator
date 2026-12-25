import type { PointerEvent } from 'react';
import { EMPTY_NEUTRAL_BOARD, gameOptionsOf, type GameState } from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import type { NeutralPieceKind, SelectionTarget } from '@ui/contracts';
import { IconSvg, PieceSvg } from '@ui/primitives';

export interface NeutralBankPanelProps {
  readonly state: GameState;
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

const NEUTRAL_PURPLE = '#8a3b8f';
const NEUTRAL_BORDER = '#c478cc';

const NEUTRAL_ITEMS: readonly {
  readonly piece: NeutralPieceKind;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    piece: 'Dwelling',
    label: 'Dwelling',
    hint: 'Click or drag onto any empty land hex',
  },
  {
    piece: 'Bridge',
    label: 'Bridge',
    hint: 'Click or drag onto any free bridge spot',
  },
  {
    piece: 'Priest',
    label: 'Priest',
    hint: 'Click or drag onto any free cult priest slot',
  },
];

/**
 * Calculator mode Neutral Opponent bank (`MainNeutral.cs` parity).
 * Displays draggable & tap-to-select purple Dwelling, Bridge, and Priest pieces,
 * placed piece counts, and touch-friendly remove / clear-all controls.
 */
export function NeutralBankPanel({
  state,
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: NeutralBankPanelProps) {
  const interaction = useInteractionStore(interactionStore);
  const options = gameOptionsOf(state);

  const boardsShown =
    state.phase === 'PlacingDwellings' ||
    state.phase === 'PickingPassTiles' ||
    state.phase === 'Playing' ||
    state.phase === 'RoundEndSpades' ||
    state.phase === 'OrderingTurns' ||
    state.phase === 'SettingUp';

  if (!options.calculator || !boardsShown) {
    return null;
  }

  const neutral = state.neutral ?? EMPTY_NEUTRAL_BOARD;
  const totalPlaced = neutral.hexes.length + neutral.bridges.length + neutral.priests.length;

  const isSelected = (piece: NeutralPieceKind): boolean =>
    interaction.selection?.kind === 'neutral' &&
    interaction.selection.piece === piece &&
    interaction.selection.fromHex === undefined &&
    interaction.selection.fromEdge === undefined &&
    interaction.selection.fromPriestSlot === undefined;

  const toggleNeutral = (piece: NeutralPieceKind) => {
    const target: SelectionTarget = { kind: 'neutral', piece };
    if (isSelected(piece)) {
      interactionStore.clearSelection();
    } else {
      interactionStore.select(target);
      if (piece === 'Priest') {
        interactionStore.setPriestZonesExpanded(true);
      }
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>, piece: NeutralPieceKind) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const target: SelectionTarget = { kind: 'neutral', piece };
    if (piece === 'Priest') {
      interactionStore.setPriestZonesExpanded(true);
    }
    interactionStore.startDrag({
      target,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      isDragging: false,
    });
  };

  const handleClearAll = () => {
    for (const hex of neutral.hexes) {
      historyStore.dispatch({ $type: 'RemoveNeutralDwelling', hex });
    }
    for (const bridge of neutral.bridges) {
      historyStore.dispatch({
        $type: 'RemoveNeutralBridge',
        hexA: bridge.hexA,
        hexB: bridge.hexB,
      });
    }
    for (const priest of neutral.priests) {
      historyStore.dispatch({
        $type: 'RemoveNeutralPriest',
        track: priest.track,
        slot: priest.slot,
      });
    }
    interactionStore.clearSelection();
  };

  const placedCount = (piece: NeutralPieceKind): number => {
    switch (piece) {
      case 'Dwelling':
        return neutral.hexes.length;
      case 'Bridge':
        return neutral.bridges.length;
      case 'Priest':
        return neutral.priests.length;
    }
  };

  return (
    <section
      aria-label="Neutral opponent bank"
      className="rounded-[10px] p-[3px]"
      style={{
        background: `linear-gradient(180deg, #a655ab 0%, ${NEUTRAL_PURPLE} 55%, #5b2260 100%)`,
        boxShadow: `0 0 0 1.5px ${NEUTRAL_BORDER}, 0 4px 12px rgba(0,0,0,0.5)`,
      }}
    >
      <div className="flex flex-col gap-2 rounded-[7px] bg-[#1a1624] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: NEUTRAL_PURPLE,
                boxShadow: `0 0 0 1.5px ${NEUTRAL_BORDER}`,
              }}
              aria-hidden="true"
            />
            <h2 className="m-0 text-xs font-extrabold tracking-wide text-[#ead4ee] uppercase">
              Neutral Opponent
            </h2>
          </div>

          {totalPlaced > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="tm-stone-key px-2 py-0.5 text-[11px] text-[#f0d27a]"
              title="Remove all neutral pieces from the board"
            >
              Clear all ({totalPlaced})
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {NEUTRAL_ITEMS.map((item) => {
            const selected = isSelected(item.piece);
            const count = placedCount(item.piece);
            return (
              <button
                key={item.piece}
                type="button"
                onClick={() => toggleNeutral(item.piece)}
                onPointerDown={(e) => handlePointerDown(e, item.piece)}
                aria-pressed={selected}
                aria-label={`Neutral ${item.label} (${count} placed)`}
                title={item.hint}
                className={`tm-drag-handle flex flex-col items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold text-[#f2f6f9] transition ${
                  selected ? 'tm-glow-yellow bg-[#3b2144]' : 'bg-[#261a2e] hover:bg-[#31203b]'
                }`}
                style={{ borderColor: selected ? '#fbba25' : '#693c73' }}
              >
                {item.piece === 'Bridge' ? (
                  <IconSvg id="bridgeIcon" size={24} />
                ) : (
                  <PieceSvg
                    kind={item.piece}
                    fillHex={NEUTRAL_PURPLE}
                    outlineHex="#1a0d1e"
                    size={26}
                  />
                )}
                <span className="text-[11px] leading-tight">{item.label}</span>
                <span className="text-[10px] text-[#d6a3e3]">{count} on board</span>
              </button>
            );
          })}
        </div>

        {/* Touch-friendly individual remove chips for placed neutral pieces */}
        {totalPlaced > 0 && (
          <div className="tm-sunken flex flex-wrap items-center gap-1 p-1.5 text-[10px]">
            {neutral.hexes.map((hex) => (
              <button
                key={`nd-${hex}`}
                type="button"
                onClick={() => historyStore.dispatch({ $type: 'RemoveNeutralDwelling', hex })}
                className="inline-flex items-center gap-1 rounded bg-[#361e3d] px-1.5 py-0.5 font-semibold text-[#ead4ee] hover:bg-[#4b2955]"
                style={{ minHeight: '26px', minWidth: '26px' }}
                title={`Remove neutral dwelling at hex ${hex}`}
              >
                <span>D #{hex}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
            {neutral.bridges.map((b) => (
              <button
                key={`nb-${b.hexA}-${b.hexB}`}
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'RemoveNeutralBridge',
                    hexA: b.hexA,
                    hexB: b.hexB,
                  })
                }
                className="inline-flex items-center gap-1 rounded bg-[#361e3d] px-1.5 py-0.5 font-semibold text-[#ead4ee] hover:bg-[#4b2955]"
                style={{ minHeight: '26px', minWidth: '26px' }}
                title={`Remove neutral bridge ${b.hexA}-${b.hexB}`}
              >
                <span>
                  B {b.hexA}-{b.hexB}
                </span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
            {neutral.priests.map((p) => (
              <button
                key={`np-${p.track}-${p.slot}`}
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'RemoveNeutralPriest',
                    track: p.track,
                    slot: p.slot,
                  })
                }
                className="inline-flex items-center gap-1 rounded bg-[#361e3d] px-1.5 py-0.5 font-semibold text-[#ead4ee] hover:bg-[#4b2955]"
                style={{ minHeight: '26px', minWidth: '26px' }}
                title={`Remove neutral priest on ${p.track} slot ${p.slot + 1}`}
              >
                <span>
                  P {p.track[0]}
                  {p.slot + 1}
                </span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
