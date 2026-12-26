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
import {
  animAnchorCultPadlock,
  animAnchorCultTrack,
  animAnchorMarker,
  animAnchorPriestSlot,
} from '@ui/anim-anchors';
import { PieceSvg } from '@ui/primitives';

export interface CultBoardViewProps {
  readonly compact?: boolean;
  readonly className?: string;
}

const NEUTRAL_PURPLE = '#8a3b8f';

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
  const {
    selection,
    drag,
    priestZonesExpanded,
    djinniSwap,
    goblinsChoosing,
    witchesTownStepsChosen,
  } = useInteractionStore();
  const active = activePlayerOf(state);
  const inSetup = state.phase === 'SettingUp';
  const freeMode = isPlanning(state);

  const activeTarget = drag?.isDragging ? drag.target : selection;
  const priestSelected =
    (activeTarget?.kind === 'piece' && activeTarget.piece.kind === 'Priest') ||
    (activeTarget?.kind === 'neutral' && activeTarget.piece === 'Priest');

  // Mirage Gallery (Djinni): whoever's turn it is, if Djinni owes a recall, highlight recallable slots
  const mirageDjinni =
    state.phase === 'Playing' || state.phase === 'RoundEndSpades'
      ? (state.players.find((p) => p.mirageRecallsOwed > 0) ?? null)
      : null;
  const mirageSlots = mirageDjinni !== null ? Rules.miragePriests(state, mirageDjinni.faction) : [];
  const hasMirageRecall = mirageSlots.length > 0;

  const zonesOpen = priestZonesExpanded || priestSelected || hasMirageRecall;

  // Djinni swap helper: tracks that can legally swap with `first`
  const swapPartners = (first: Track): readonly Track[] => {
    if (active === null) return [];
    return TRACKS.filter(
      (other) =>
        other !== first &&
        applyMove(state, { $type: 'SwapTracks', player: active.faction, a: first, b: other })
          .accepted,
    );
  };

  const trackStateFor = (
    track: Track,
  ): {
    readonly move: Move | null;
    readonly highlighted: boolean;
    readonly selectedFirst: boolean;
    readonly onClick: (() => void) | null;
  } => {
    if (active !== null) {
      // 1. Witches 3-step town bonus
      if (witchesTownStepsChosen && active.witchesTownBonusHex !== null) {
        const m: Move = { $type: 'ChooseTownBonus', player: active.faction, track };
        if (applyMove(state, m).accepted) {
          return {
            move: m,
            highlighted: true,
            selectedFirst: false,
            onClick: () => {
              defaultInteractionStore.setWitchesTownStepsChosen(false);
              dispatchMove(m);
            },
          };
        }
        return { move: null, highlighted: false, selectedFirst: false, onClick: null };
      }

      // 2. Djinni lamp two-track swap
      if (djinniSwap.active) {
        if (djinniSwap.firstTrack === track) {
          return {
            move: null,
            highlighted: true,
            selectedFirst: true,
            onClick: () => defaultInteractionStore.setDjinniSwap(true, null),
          };
        }
        if (djinniSwap.firstTrack !== null) {
          const m: Move = {
            $type: 'SwapTracks',
            player: active.faction,
            a: djinniSwap.firstTrack,
            b: track,
          };
          if (applyMove(state, m).accepted) {
            return {
              move: m,
              highlighted: true,
              selectedFirst: false,
              onClick: () => dispatchMove(m),
            };
          }
          return { move: null, highlighted: false, selectedFirst: false, onClick: null };
        }
        if (swapPartners(track).length > 0) {
          return {
            move: null,
            highlighted: true,
            selectedFirst: false,
            onClick: () => defaultInteractionStore.setDjinniSwap(true, track),
          };
        }
        return { move: null, highlighted: false, selectedFirst: false, onClick: null };
      }

      // 3. Goblins Treasure Shrine
      if (goblinsChoosing) {
        const m: Move = { $type: 'SpendTreasureAtShrine', player: active.faction, track };
        if (applyMove(state, m).accepted) {
          return {
            move: m,
            highlighted: true,
            selectedFirst: false,
            onClick: () => dispatchMove(m),
          };
        }
      }

      // 4. Bonus cult step actions
      if (
        selection?.kind === 'bonus' &&
        (selection.bonus.action === 'CultStep' || selection.bonus.action === 'TwoCultSteps')
      ) {
        const m = Rules.bonusMove(selection.faction, selection.bonus, { kind: 'Track', track });
        if (applyMove(state, m).accepted) {
          return {
            move: m,
            highlighted: true,
            selectedFirst: false,
            onClick: () => dispatchMove(m),
          };
        }
      }

      // 5. Djinni starting steps
      if (isStartingStepsTurn(state)) {
        const m: Move = { $type: 'TakeStartingSteps', player: active.faction, track };
        if (applyMove(state, m).accepted) {
          return {
            move: m,
            highlighted: true,
            selectedFirst: false,
            onClick: () => dispatchMove(m),
          };
        }
      }

      // 6. Paying cult steps (Acolytes)
      if (active.cultStepsToPay > 0) {
        const m: Move = { $type: 'PayCultSteps', player: active.faction, track };
        if (applyMove(state, m).accepted) {
          return {
            move: m,
            highlighted: true,
            selectedFirst: false,
            onClick: () => dispatchMove(m),
          };
        }
      }

      // 7. Cult steps owed (active player)
      if (active.cultStepsOwed > 0) {
        const m: Move = { $type: 'TakeCultStep', player: active.faction, track };
        if (applyMove(state, m).accepted) {
          return {
            move: m,
            highlighted: true,
            selectedFirst: false,
            onClick: () => dispatchMove(m),
          };
        }
      }
    }

    // 8. Any other player who owes a cult step (e.g. Cultists reaction)
    const stepper = state.players.find((p) => p.cultStepsOwed > 0);
    if (stepper) {
      const m: Move = { $type: 'TakeCultStep', player: stepper.faction, track };
      if (applyMove(state, m).accepted) {
        return {
          move: m,
          highlighted: true,
          selectedFirst: false,
          onClick: () => dispatchMove(m),
        };
      }
    }

    if (active !== null && active.topStepChoiceOwed) {
      const m: Move = { $type: 'TakeTopStep', player: active.faction, track };
      if (applyMove(state, m).accepted) {
        return {
          move: m,
          highlighted: true,
          selectedFirst: false,
          onClick: () => dispatchMove(m),
        };
      }
    }

    if (active !== null && (inSetup || freeMode)) {
      const m: Move = { $type: 'EditTrack', player: active.faction, track, delta: 1 };
      if (applyMove(state, m).accepted) {
        return {
          move: m,
          highlighted: false,
          selectedFirst: false,
          onClick: () => dispatchMove(m),
        };
      }
    }

    return { move: null, highlighted: false, selectedFirst: false, onClick: null };
  };

  const neutrals = neutralsOf(state);

  const handlePriestSlotClick = (track: Track, slot: number) => {
    if (!zonesOpen) {
      defaultInteractionStore.setPriestZonesExpanded(true);
      return;
    }

    // 1. Mirage Gallery recall
    if (mirageDjinni !== null && mirageSlots.some((ms) => ms.track === track && ms.slot === slot)) {
      dispatchMove({ $type: 'RecallPriest', player: mirageDjinni.faction, track, slot });
      return;
    }

    const trackIdx = TRACK_INDEX[track];
    const occupant = state.priestZones[trackIdx]?.[slot] ?? null;
    const isNeutralHere = neutrals.priests.some((np) => np.track === track && np.slot === slot);

    // 2. Calculator neutral priest placement / move / select
    if (selection?.kind === 'neutral' && selection.piece === 'Priest') {
      if (!occupant && !isNeutralHere) {
        if (selection.fromPriestSlot) {
          const [oldTrack, oldSlot] = selection.fromPriestSlot;
          if (oldTrack !== track || oldSlot !== slot) {
            defaultHistoryStore.dispatch({
              $type: 'RemoveNeutralPriest',
              track: oldTrack,
              slot: oldSlot,
            });
            dispatchMove({ $type: 'PlaceNeutralPriest', track, slot });
          } else {
            defaultInteractionStore.clearSelection();
          }
        } else {
          dispatchMove({ $type: 'PlaceNeutralPriest', track, slot });
        }
        return;
      }
      if (isNeutralHere && selection.fromPriestSlot) {
        const [oldTrack, oldSlot] = selection.fromPriestSlot;
        if (oldTrack === track && oldSlot === slot) {
          defaultInteractionStore.clearSelection();
          return;
        }
      }
    }

    if (isNeutralHere) {
      defaultInteractionStore.select({
        kind: 'neutral',
        piece: 'Priest',
        fromPriestSlot: [track, slot],
      });
      return;
    }

    // 3. Edit Position (SettingUp): tap occupied slot returns priest; tap empty places top hand or supply priest
    if (inSetup) {
      if (occupant !== null) {
        dispatchMove({ $type: 'EditReturnPriest', priest: occupant });
        return;
      }
      if (active === null) return;
      const priest =
        selection?.kind === 'piece' && selection.piece.kind === 'Priest'
          ? selection.piece
          : (playerTopPriest(active) ?? active.priestSupply[0] ?? null);
      if (priest) {
        dispatchMove({ $type: 'EditPlacePriest', priest, track, slot });
      }
      return;
    }

    // 4. Normal play: place priest
    if (active === null || occupant !== null) return;
    const priest =
      selection?.kind === 'piece' && selection.piece.kind === 'Priest'
        ? selection.piece
        : playerTopPriest(active);
    if (!priest) return;
    dispatchMove({ $type: 'PlacePriest', priest, track, slot });
  };

  const trackW = CULT_TRACK_METRICS.width;
  const trackH = CULT_TRACK_METRICS.height;

  const selectedNeutralPriestSlot =
    selection?.kind === 'neutral' &&
    selection.piece === 'Priest' &&
    selection.fromPriestSlot !== undefined
      ? selection.fromPriestSlot
      : null;

  return (
    <div
      className={`flex flex-col items-center gap-2 ${className}`}
      aria-label="Cult tracks and priest zones"
    >
      {/* 4 Cult Tracks */}
      <div className="grid grid-cols-4 gap-1.5">
        {TRACKS.map((track) => {
          const trackColor = TRACK_COLORS[track];
          const ts = trackStateFor(track);
          const topClaimed = factionsOnStep(state, track, 10).length > 0;
          const canStepDown =
            active !== null &&
            (inSetup || freeMode) &&
            applyMove(state, { $type: 'EditTrack', player: active.faction, track, delta: -1 })
              .accepted;
          const canStepUp =
            active !== null &&
            (inSetup || freeMode) &&
            applyMove(state, { $type: 'EditTrack', player: active.faction, track, delta: 1 })
              .accepted;

          return (
            <div key={track} className="flex flex-col items-center gap-1">
              <button
                type="button"
                data-anim-anchor={animAnchorCultTrack(track)}
                onClick={() => ts.onClick?.()}
                onContextMenu={(e) => {
                  if ((inSetup || freeMode) && active !== null) {
                    e.preventDefault();
                    dispatchMove({
                      $type: 'EditTrack',
                      player: active.faction,
                      track,
                      delta: -1,
                    });
                  }
                }}
                disabled={ts.onClick === null}
                aria-label={`${track} cult track${ts.highlighted ? ' (click to select)' : ''}`}
                className={`relative block rounded-lg p-0.5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                  ts.selectedFirst
                    ? 'cursor-pointer ring-3 ring-white shadow-[0_0_14px_rgba(255,255,255,0.65)]'
                    : ts.highlighted
                      ? 'cursor-pointer ring-2 ring-amber-400 shadow-[0_0_12px_rgba(251,186,37,0.45)]'
                      : ts.onClick !== null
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
                      <g
                        key={step}
                        data-anim-anchor={step === 10 ? animAnchorCultPadlock(track) : undefined}
                      >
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
                          const cx =
                            r.x + r.width / 2 + (idx - (occupants.length - 1) / 2) * spacing;
                          const cy = r.y + r.height / 2;
                          return (
                            <circle
                              key={faction}
                              data-anim-anchor={animAnchorMarker(faction, track)}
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

              {/* Touch-friendly -1 / +1 track controls in Edit Position (SettingUp) */}
              {inSetup && active !== null && (
                <div className="flex w-full items-center justify-center gap-1">
                  <button
                    type="button"
                    disabled={!canStepDown}
                    onClick={() =>
                      dispatchMove({
                        $type: 'EditTrack',
                        player: active.faction,
                        track,
                        delta: -1,
                      })
                    }
                    aria-label={`Decrease ${track} track by 1`}
                    className={`flex min-h-7 flex-1 items-center justify-center rounded border text-xs font-extrabold ${
                      canStepDown
                        ? 'cursor-pointer border-slate-500 bg-slate-800 text-slate-100 hover:bg-slate-700'
                        : 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-600'
                    }`}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    disabled={!canStepUp}
                    onClick={() =>
                      dispatchMove({
                        $type: 'EditTrack',
                        player: active.faction,
                        track,
                        delta: 1,
                      })
                    }
                    aria-label={`Increase ${track} track by 1`}
                    className={`flex min-h-7 flex-1 items-center justify-center rounded border text-xs font-extrabold ${
                      canStepUp
                        ? 'cursor-pointer border-slate-500 bg-slate-800 text-slate-100 hover:bg-slate-700'
                        : 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-600'
                    }`}
                  >
                    +1
                  </button>
                </div>
              )}
            </div>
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

        <div
          className="grid w-full justify-center gap-1.5"
          style={{
            gridTemplateColumns: `repeat(4, minmax(0, ${zonesOpen ? (compact ? 74 : 96) : compact ? 54 : 68}px))`,
          }}
        >
          {TRACKS.map((track) => {
            const trackIdx = TRACK_INDEX[track];
            const trackColor = TRACK_COLORS[track];
            const zoneSlots = state.priestZones[trackIdx] ?? [];

            return (
              <div
                key={track}
                className="relative w-full min-w-0 rounded-lg border-2 p-1 transition-all"
                style={{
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
                    const isMirageLit = mirageSlots.some(
                      (ms) => ms.track === track && ms.slot === slot,
                    );
                    const isNeutralPriestTarget =
                      activeTarget?.kind === 'neutral' &&
                      activeTarget.piece === 'Priest' &&
                      !taken &&
                      applyMove(state, { $type: 'PlaceNeutralPriest', track, slot }).accepted;
                    const isSelectedNeutralHere =
                      selectedNeutralPriestSlot !== null &&
                      selectedNeutralPriestSlot[0] === track &&
                      selectedNeutralPriestSlot[1] === slot;
                    const canPlace =
                      !taken &&
                      active !== null &&
                      zonesOpen &&
                      (inSetup
                        ? (playerTopPriest(active) ?? active.priestSupply[0] ?? null) !== null
                        : playerTopPriest(active) !== null &&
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
                        data-anim-anchor={animAnchorPriestSlot(track, slot)}
                        onClick={() => handlePriestSlotClick(track, slot)}
                        onContextMenu={(e) => {
                          if (neutralPriest) {
                            e.preventDefault();
                            dispatchMove({ $type: 'RemoveNeutralPriest', track, slot });
                          } else if (inSetup && occupant !== null) {
                            e.preventDefault();
                            dispatchMove({ $type: 'EditReturnPriest', priest: occupant });
                          }
                        }}
                        aria-label={`${track} priest slot ${slot + 1} (+${value} steps)${
                          occupant
                            ? `, occupied by ${occupant.owner}`
                            : neutralPriest
                              ? ', occupied by neutral priest'
                              : ''
                        }${isMirageLit ? ' (click to recall)' : ''}`}
                        className={`tm-priest-slot relative flex items-center justify-center rounded border transition ${
                          slot === 4 ? 'col-span-2 mx-auto w-2/3' : 'w-full'
                        } ${zonesOpen ? 'h-9' : 'h-6'} ${
                          isSelectedNeutralHere
                            ? 'cursor-pointer border-white bg-purple-700/40 ring-2 ring-white'
                            : isMirageLit || isNeutralPriestTarget || canPlace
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
                          <PieceSvg
                            kind="Priest"
                            fillHex={NEUTRAL_PURPLE}
                            size={zonesOpen ? 26 : 18}
                          />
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

        {/* Touch-friendly neutral priest remove/cancel bar when an existing neutral priest is selected */}
        {selectedNeutralPriestSlot !== null && (
          <div className="flex items-center gap-2 rounded-lg border border-purple-400/70 bg-slate-900/95 px-2.5 py-1 text-xs shadow">
            <span className="font-semibold text-purple-200">
              Neutral Priest ({selectedNeutralPriestSlot[0]} #{selectedNeutralPriestSlot[1] + 1}):
              tap a free slot to move or
            </span>
            <button
              type="button"
              onClick={() =>
                dispatchMove({
                  $type: 'RemoveNeutralPriest',
                  track: selectedNeutralPriestSlot[0],
                  slot: selectedNeutralPriestSlot[1],
                })
              }
              className="cursor-pointer rounded bg-red-700 px-2 py-0.5 font-bold text-white hover:bg-red-600"
            >
              Remove
            </button>
            <button
              type="button"
              onClick={() => defaultInteractionStore.clearSelection()}
              className="cursor-pointer rounded bg-slate-700 px-2 py-0.5 font-bold text-slate-200 hover:bg-slate-600"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
