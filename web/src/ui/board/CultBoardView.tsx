import {
  CULT_TRACK_METRICS,
  PLAYER_COLORS,
  PRIEST_ZONE_METRICS,
  SECTION_DARK,
  TRACK_COLORS,
  TRACK_POWER_EDGE,
} from '@art/index';
import {
  applyMove,
  factionsOnStep,
  isInGame,
  isPlanning,
  isStartingStepsTurn,
  neutralsOf,
  playerColor,
  playerOf,
  playerTopPriest,
  Rules,
  TRACK_INDEX,
  TRACKS,
  type GameState,
  type Move,
  type Track,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
} from '@store/index';
import { PieceSvg } from '@ui/primitives';

export interface CultBoardViewProps {
  readonly compact?: boolean;
  readonly className?: string;
}

function dispatchMove(move: Move): boolean {
  const result = defaultHistoryStore.dispatch(move);
  if (result.accepted) {
    defaultInteractionStore.clearTransient();
  }
  return result.accepted;
}

function activePlayerOf(state: GameState) {
  return state.activePlayer !== null && isInGame(state, state.activePlayer)
    ? playerOf(state, state.activePlayer)
    : null;
}

export function CultBoardView({ compact = false, className = '' }: CultBoardViewProps) {
  const { state } = useHistoryStore();
  const { selection, drag, priestZonesExpanded } = useInteractionStore();
  const active = activePlayerOf(state);
  const inSetup = state.phase === 'SettingUp';
  const freeMode = isPlanning(state);

  const priestSelected =
    (selection?.kind === 'piece' && selection.piece.kind === 'Priest') ||
    (drag?.isDragging && drag.target.kind === 'piece' && drag.target.piece.kind === 'Priest');

  const zonesOpen = priestZonesExpanded || priestSelected;

  const cultTrackMoveFor = (track: Track): Move | null => {
    if (active === null) return null;

    if (
      selection?.kind === 'bonus' &&
      (selection.bonus.action === 'CultStep' || selection.bonus.action === 'TwoCultSteps')
    ) {
      const m = Rules.bonusMove(selection.faction, selection.bonus, { kind: 'Track', track });
      return applyMove(state, m).accepted ? m : null;
    }

    if (isStartingStepsTurn(state)) {
      const m: Move = { $type: 'TakeStartingSteps', player: active.faction, track };
      return applyMove(state, m).accepted ? m : null;
    }

    if (active.cultStepsToPay > 0) {
      const m: Move = { $type: 'PayCultSteps', player: active.faction, track };
      return applyMove(state, m).accepted ? m : null;
    }

    if (active.cultStepsOwed > 0) {
      const m: Move = { $type: 'TakeCultStep', player: active.faction, track };
      return applyMove(state, m).accepted ? m : null;
    }

    // Any other player who owes a cult step (e.g. Cultists reaction)
    const stepper = state.players.find((p) => p.cultStepsOwed > 0);
    if (stepper) {
      const m: Move = { $type: 'TakeCultStep', player: stepper.faction, track };
      return applyMove(state, m).accepted ? m : null;
    }

    if (active.topStepChoiceOwed) {
      const m: Move = { $type: 'TakeTopStep', player: active.faction, track };
      return applyMove(state, m).accepted ? m : null;
    }

    if (inSetup || freeMode) {
      const m: Move = { $type: 'EditTrack', player: active.faction, track, delta: 1 };
      return applyMove(state, m).accepted ? m : null;
    }

    return null;
  };

  const handlePriestSlotClick = (track: Track, slot: number) => {
    if (!zonesOpen) {
      defaultInteractionStore.setPriestZonesExpanded(true);
      return;
    }
    if (active === null) return;

    const priest =
      selection?.kind === 'piece' && selection.piece.kind === 'Priest'
        ? selection.piece
        : playerTopPriest(active);

    if (!priest) return;

    if (inSetup) {
      dispatchMove({ $type: 'EditPlacePriest', priest, track, slot });
    } else {
      dispatchMove({ $type: 'PlacePriest', priest, track, slot });
    }
  };

  const neutrals = neutralsOf(state);
  const trackW = CULT_TRACK_METRICS.width;
  const trackH = CULT_TRACK_METRICS.height;

  return (
    <div
      className={`flex flex-col items-center gap-2 ${className}`}
      aria-label="Cult tracks and priest zones"
    >
      {/* 4 Cult Tracks */}
      <div className="grid grid-cols-4 gap-1.5">
        {TRACKS.map((track) => {
          const trackColor = TRACK_COLORS[track];
          const clickMove = cultTrackMoveFor(track);
          const highlighted = clickMove !== null && !inSetup && !freeMode;
          const topClaimed = factionsOnStep(state, track, 10).length > 0;

          return (
            <button
              key={track}
              type="button"
              onClick={() => {
                if (clickMove) dispatchMove(clickMove);
              }}
              disabled={clickMove === null}
              aria-label={`${track} cult track${highlighted ? ' (click to advance)' : ''}`}
              className={`relative block rounded-lg p-0.5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                highlighted
                  ? 'cursor-pointer ring-2 ring-amber-400 shadow-[0_0_12px_rgba(251,186,37,0.45)]'
                  : clickMove !== null
                    ? 'cursor-pointer hover:brightness-110'
                    : 'cursor-default'
              }`}
              style={{ width: compact ? 54 : 68 }}
            >
              <svg viewBox={`0 0 ${trackW} ${trackH}`} className="h-auto w-full">
                {/* Track backing */}
                <rect
                  x={2}
                  y={2}
                  width={trackW - 4}
                  height={trackH - 4}
                  rx={12}
                  fill={SECTION_DARK}
                  stroke={trackColor}
                  strokeWidth={4}
                />

                {/* Steps 0..10 */}
                {Array.from({ length: 11 }, (_, step) => {
                  const r = CULT_TRACK_METRICS.stepRect(step);
                  const powerGain = CULT_TRACK_METRICS.POWER_THRESHOLDS[step];
                  const occupants = factionsOnStep(state, track, step);

                  return (
                    <g key={step}>
                      {/* Step well */}
                      <rect
                        x={r.x + 2}
                        y={r.y + 2}
                        width={r.width - 4}
                        height={r.height - 4}
                        rx={6}
                        fill={step === 10 ? trackColor : `${trackColor}44`}
                        stroke={step === 10 ? '#fbba25' : 'rgba(0,0,0,0.45)'}
                        strokeWidth={step === 10 ? 2.5 : 1.5}
                      />

                      {/* Power threshold band at bottom of step 3, 5, 7, 10 */}
                      {powerGain !== undefined && (
                        <>
                          <line
                            x1={r.x + 4}
                            y1={r.y + r.height}
                            x2={r.x + r.width - 4}
                            y2={r.y + r.height}
                            stroke={TRACK_POWER_EDGE}
                            strokeWidth={CULT_TRACK_METRICS.powerLineWidth}
                          />
                          <circle
                            cx={r.x + r.width - 14}
                            cy={r.y + r.height - 10}
                            r={9}
                            fill={TRACK_POWER_EDGE}
                          />
                          <text
                            x={r.x + r.width - 14}
                            y={r.y + r.height - 10}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={12}
                            fontWeight={800}
                            fill="#ffffff"
                          >
                            {powerGain}
                          </text>
                        </>
                      )}

                      {/* Step number */}
                      <text
                        x={r.x + 13}
                        y={r.y + r.height / 2}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={14}
                        fontWeight={800}
                        fill="rgba(255,255,255,0.72)"
                      >
                        {step}
                      </text>

                      {/* Gold padlock at step 10 when unclaimed */}
                      {step === 10 && !topClaimed && (
                        <text
                          x={r.x + r.width / 2 + 6}
                          y={r.y + r.height / 2}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={16}
                        >
                          🔒
                        </text>
                      )}

                      {/* Faction tracker discs */}
                      {occupants.map((faction, idx) => {
                        const p = playerOf(state, faction);
                        const fill = PLAYER_COLORS[playerColor(p)];
                        const spacing = Math.min(
                          20,
                          (r.width - 36) / Math.max(1, occupants.length),
                        );
                        const cx = r.x + r.width / 2 + (idx - (occupants.length - 1) / 2) * spacing;
                        const cy = r.y + r.height / 2;
                        return (
                          <circle
                            key={faction}
                            cx={cx}
                            cy={cy}
                            r={CULT_TRACK_METRICS.trackerRadius}
                            fill={fill}
                            stroke="#141414"
                            strokeWidth={2.5}
                          />
                        );
                      })}
                    </g>
                  );
                })}
              </svg>
            </button>
          );
        })}
      </div>

      {/* 4 Priest Zones (zoomable) */}
      <div className="flex flex-col items-center gap-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => defaultInteractionStore.setPriestZonesExpanded(!zonesOpen)}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800/90 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
          >
            {zonesOpen ? 'Shrink Priest Zones' : 'Expand Priest Zones'}
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {TRACKS.map((track) => {
            const trackIdx = TRACK_INDEX[track];
            const trackColor = TRACK_COLORS[track];
            const zoneSlots = state.priestZones[trackIdx] ?? [];
            const zoneW = zonesOpen ? (compact ? 74 : 96) : compact ? 54 : 68;

            return (
              <div
                key={track}
                className="relative rounded-lg border-2 p-1 transition-all"
                style={{
                  width: zoneW,
                  backgroundColor: SECTION_DARK,
                  borderColor: trackColor,
                }}
                aria-label={`${track} priest zone`}
              >
                <div className="grid grid-cols-2 gap-1">
                  {PRIEST_ZONE_METRICS.slotValues.map((value, slot) => {
                    const occupant = zoneSlots[slot] ?? null;
                    const neutralPriest = neutrals.priests.some(
                      (np) => np.track === track && np.slot === slot,
                    );
                    const taken = occupant !== null || neutralPriest;
                    const canPlace =
                      !taken &&
                      active !== null &&
                      zonesOpen &&
                      playerTopPriest(active) !== null &&
                      (inSetup ||
                        applyMove(state, {
                          $type: 'PlacePriest',
                          priest: playerTopPriest(active)!,
                          track,
                          slot,
                        }).accepted);

                    return (
                      <button
                        key={slot}
                        type="button"
                        data-drop-priest-track={track}
                        data-drop-priest-slot={slot}
                        onClick={() => handlePriestSlotClick(track, slot)}
                        aria-label={`${track} priest slot ${slot + 1} (+${value} steps)${
                          occupant ? `, occupied by ${occupant.owner}` : ''
                        }`}
                        className={`relative flex items-center justify-center rounded border transition ${
                          slot === 4 ? 'col-span-2 mx-auto w-2/3' : ''
                        } ${zonesOpen ? 'h-9' : 'h-6'} ${
                          canPlace
                            ? 'cursor-pointer border-amber-400 bg-amber-400/20 ring-1 ring-amber-400'
                            : 'cursor-pointer border-slate-700 bg-slate-900/65 hover:border-slate-500'
                        }`}
                      >
                        {occupant !== null && isInGame(state, occupant.owner) ? (
                          <PieceSvg
                            kind="Priest"
                            color={playerColor(playerOf(state, occupant.owner))}
                            size={zonesOpen ? 26 : 18}
                          />
                        ) : neutralPriest ? (
                          <PieceSvg kind="Priest" fillHex="#9ca3af" size={zonesOpen ? 26 : 18} />
                        ) : (
                          <span
                            className={`font-extrabold text-slate-300/80 ${
                              zonesOpen ? 'text-xs' : 'text-[10px]'
                            }`}
                          >
                            {value}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
