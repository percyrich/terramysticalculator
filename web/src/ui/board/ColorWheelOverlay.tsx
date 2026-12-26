import { useEffect } from 'react';
import { TERRAIN_COLORS, UI_STONE_DARK, UI_STONE_LIGHT } from '@art/index';
import {
  applyMove,
  hasOffer,
  isInGame,
  LandscapeOffer,
  playerOf,
  Rules,
  TERRAIN_WHEEL,
  type Faction,
  type Move,
  type Terrain,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
} from '@store/index';
import { animAnchorWheelTerrain } from '@ui/anim-anchors';
import { IconSvg } from '@ui/primitives';

export type ColorWheelMode =
  | 'transform'
  | 'startingTerrain'
  | 'shapeshift'
  | 'riverwalkersUnlock'
  | 'editTerrain'
  | 'changelingBC'
  | 'geologistsRock';

export interface ColorWheelOverlayProps {
  readonly mode: ColorWheelMode;
  readonly faction: Faction;
  readonly hex?: number;
  readonly title?: string;
  readonly onClose: () => void;
  readonly className?: string;
}

const ALL_EDIT_TERRAINS: readonly Terrain[] = [...TERRAIN_WHEEL, 'Ice', 'Volcano', 'River'];

function dispatchMove(move: Move, onClose?: () => void): boolean {
  const result = defaultHistoryStore.dispatch(move);
  if (result.accepted) {
    defaultInteractionStore.clearTransient();
    onClose?.();
  }
  return result.accepted;
}

export function ColorWheelOverlay({
  mode,
  faction,
  hex,
  title,
  onClose,
  className = '',
}: ColorWheelOverlayProps) {
  const { state } = useHistoryStore();
  const { selection, shapeshiftTarget, changelingB } = useInteractionStore();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const inSetup = state.phase === 'SettingUp';
  const player = isInGame(state, faction) ? playerOf(state, faction) : null;

  const choices =
    mode === 'transform' && hex !== undefined ? Rules.transformChoices(state, faction, hex) : [];
  const choiceByTerrain = new Map(choices.map((c) => [c.to, c]));

  const isPolestarShift =
    mode === 'shapeshift' &&
    player !== null &&
    hasOffer(player.landscapeOffers, LandscapeOffer.Shapeshift);

  const shapeshiftSource =
    selection?.kind === 'bonus' && selection.bonus.action === 'Shapeshift'
      ? selection.bonus.source
      : 'Stronghold';

  const shapeshiftLegal =
    mode !== 'shapeshift'
      ? new Set<Terrain>()
      : inSetup
        ? new Set(
            TERRAIN_WHEEL.filter(
              (t) => applyMove(state, { $type: 'EditHome', player: faction, terrain: t }).accepted,
            ),
          )
        : isPolestarShift
          ? new Set(Rules.landscapeShapeshiftTargets(state, faction))
          : new Set(Rules.shapeshiftTargets(state, faction));

  const wheelPriestTerrains = new Set(player?.wheelPriests.map((wp) => wp.terrain) ?? []);
  const geologistRocks = new Set(player?.rocks ?? []);

  const radius = 84;
  const center = 120;

  const isChangelingTerrainLegal = (terrain: Terrain): boolean => {
    if (changelingB === terrain) return true;
    if (changelingB !== null) {
      return applyMove(state, {
        $type: 'ChooseChangelingTerrains',
        player: 'Changelings',
        b: changelingB,
        c: terrain,
      }).accepted;
    }
    return TERRAIN_WHEEL.some(
      (other) =>
        other !== terrain &&
        applyMove(state, {
          $type: 'ChooseChangelingTerrains',
          player: 'Changelings',
          b: terrain,
          c: other,
        }).accepted,
    );
  };

  const isTerrainLegal = (terrain: Terrain): boolean => {
    switch (mode) {
      case 'transform':
        return choiceByTerrain.has(terrain);
      case 'startingTerrain':
        return applyMove(state, { $type: 'ChooseStartingTerrain', player: faction, terrain })
          .accepted;
      case 'changelingBC':
        return isChangelingTerrainLegal(terrain);
      case 'geologistsRock':
        return (
          player !== null &&
          (Rules.rockCanCover(player, terrain) || Rules.rockCanLift(player, terrain))
        );
      case 'shapeshift':
        return shapeshiftLegal.has(terrain);
      case 'riverwalkersUnlock':
        if (inSetup) {
          return wheelPriestTerrains.has(terrain);
        }
        return applyMove(state, { $type: 'ChoosePriest', player: faction, unlock: terrain })
          .accepted;
      case 'editTerrain':
        return (
          hex !== undefined && applyMove(state, { $type: 'EditTerrain', hex, to: terrain }).accepted
        );
    }
  };

  const handleTerrainClick = (terrain: Terrain) => {
    switch (mode) {
      case 'transform': {
        const choice = choiceByTerrain.get(terrain);
        if (choice) dispatchMove(choice.move, onClose);
        return;
      }
      case 'startingTerrain':
        dispatchMove({ $type: 'ChooseStartingTerrain', player: faction, terrain }, onClose);
        return;
      case 'changelingBC': {
        if (changelingB === terrain) {
          defaultInteractionStore.setChangelingB(null);
        } else if (changelingB !== null) {
          const accepted = dispatchMove(
            {
              $type: 'ChooseChangelingTerrains',
              player: 'Changelings',
              b: changelingB,
              c: terrain,
            },
            onClose,
          );
          if (accepted) {
            defaultInteractionStore.setChangelingB(null);
          }
        } else {
          defaultInteractionStore.setChangelingB(terrain);
        }
        return;
      }
      case 'geologistsRock': {
        if (inSetup) {
          // Stay open for multiple rock edits during Setup
          defaultHistoryStore.dispatch({ $type: 'EditRock', player: faction, terrain });
        } else if (selection?.kind === 'bonus' && selection.bonus.action === 'MoveRock') {
          dispatchMove(
            { $type: 'BonusMoveRock', player: faction, source: selection.bonus.source, terrain },
            onClose,
          );
        } else {
          dispatchMove({ $type: 'MoveRock', player: faction, terrain }, onClose);
        }
        return;
      }
      case 'shapeshift': {
        if (inSetup) {
          dispatchMove({ $type: 'EditHome', player: faction, terrain }, onClose);
          return;
        }
        if (isPolestarShift) {
          dispatchMove({ $type: 'LandscapeShapeshift', player: faction, to: terrain }, onClose);
          return;
        }
        // Stronghold BonusShapeshift: select target so payment buttons appear
        defaultInteractionStore.setShapeshiftTarget(shapeshiftTarget === terrain ? null : terrain);
        return;
      }
      case 'riverwalkersUnlock':
        if (inSetup) {
          // Return wheel priest to supply; keep wheel open in Setup
          defaultHistoryStore.dispatch({ $type: 'EditWheel', player: faction, terrain });
          return;
        }
        dispatchMove({ $type: 'ChoosePriest', player: faction, unlock: terrain }, onClose);
        return;
      case 'editTerrain':
        if (hex !== undefined) {
          dispatchMove({ $type: 'EditTerrain', hex, to: terrain }, onClose);
        }
        return;
    }
  };

  const iceChoice = choiceByTerrain.get('Ice');
  const volcanoChoice = choiceByTerrain.get('Volcano');

  // Shapeshift payment options when paying via stronghold bonus
  const showShapeshiftPay =
    mode === 'shapeshift' && !inSetup && !isPolestarShift && shapeshiftTarget !== null;
  const canPayPower =
    showShapeshiftPay &&
    applyMove(state, {
      $type: 'BonusShapeshift',
      player: faction,
      source: shapeshiftSource,
      to: shapeshiftTarget,
      payWithTokens: false,
    }).accepted;
  const canPayTokens =
    showShapeshiftPay &&
    applyMove(state, {
      $type: 'BonusShapeshift',
      player: faction,
      source: shapeshiftSource,
      to: shapeshiftTarget,
      payWithTokens: true,
    }).accepted;

  const ringClassFor = (terrain: Terrain, legal: boolean): string => {
    if (!legal) return 'cursor-not-allowed border-slate-700 opacity-30';
    if (mode === 'changelingBC' && changelingB === terrain) {
      return 'cursor-pointer border-white ring-3 ring-amber-300 scale-110';
    }
    if (mode === 'geologistsRock' && player !== null) {
      const canCover = Rules.rockCanCover(player, terrain);
      const canLift = Rules.rockCanLift(player, terrain);
      if (canLift && !canCover) {
        return 'cursor-pointer border-purple-300 ring-2 ring-purple-500 hover:scale-110';
      }
      return 'cursor-pointer border-white ring-2 ring-white/80 hover:scale-110';
    }
    if (mode === 'shapeshift' && !inSetup && !isPolestarShift) {
      if (shapeshiftTarget === terrain) {
        return 'cursor-pointer border-white ring-3 ring-white/90 scale-110';
      }
      return 'cursor-pointer border-purple-300 ring-2 ring-purple-500/80 hover:scale-110';
    }
    if (mode === 'riverwalkersUnlock' && !inSetup) {
      const unlockCoins = Rules.unlockCost(state, faction, terrain);
      if (unlockCoins > 1) {
        return 'cursor-pointer border-purple-300 ring-2 ring-purple-500/80 hover:scale-110';
      }
      return 'cursor-pointer border-white ring-2 ring-amber-300/75 hover:scale-110';
    }
    return 'cursor-pointer border-amber-300 ring-2 ring-amber-400/60 hover:scale-110';
  };

  return (
    <div
      className={`fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px] ${className}`}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Choose terrain'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative flex flex-col items-center gap-2.5 rounded-2xl border-2 border-amber-400/70 p-4 shadow-2xl"
        style={{
          background: `radial-gradient(circle at 50% 35%, ${UI_STONE_LIGHT} 0%, ${UI_STONE_DARK} 100%)`,
        }}
      >
        <div className="flex w-full items-center justify-between gap-4">
          <span className="text-sm font-bold text-slate-100">
            {title ??
              (mode === 'startingTerrain'
                ? 'Choose starting terrain'
                : mode === 'changelingBC'
                  ? changelingB === null
                    ? 'Choose Changelings B terrain'
                    : 'Choose Changelings C terrain'
                  : mode === 'geologistsRock'
                    ? inSetup
                      ? 'Edit Geologists rocks'
                      : 'Place (white) or lift (purple) a rock'
                    : mode === 'transform'
                      ? 'Transform terrain'
                      : mode === 'riverwalkersUnlock'
                        ? inSetup
                          ? 'Click a wheel priest to return to supply'
                          : 'Unlock terrain or take priest'
                        : mode === 'shapeshift'
                          ? 'Choose new home terrain'
                          : 'Set hex terrain')}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close terrain wheel"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-500 bg-slate-800/90 text-sm font-bold text-slate-200 hover:bg-slate-700"
          >
            ✕
          </button>
        </div>

        {/* Circular 7-terrain wheel */}
        <div className="relative h-60 w-60">
          {/* Subtle connecting ring */}
          <svg
            viewBox="0 0 240 240"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="3"
              strokeDasharray="6 4"
            />
          </svg>

          {TERRAIN_WHEEL.map((terrain, index) => {
            const angle = -Math.PI / 2 + (index * 2 * Math.PI) / TERRAIN_WHEEL.length;
            const x = center + Math.cos(angle) * radius;
            const y = center + Math.sin(angle) * radius;
            const legal = isTerrainLegal(terrain);
            const choice = choiceByTerrain.get(terrain);
            const hasRock = mode === 'geologistsRock' && geologistRocks.has(terrain);
            const hasWheelPriest =
              mode === 'riverwalkersUnlock' && wheelPriestTerrains.has(terrain);
            const unlockCoins =
              mode === 'riverwalkersUnlock' && !inSetup && hasWheelPriest
                ? Rules.unlockCost(state, faction, terrain)
                : null;

            return (
              <button
                key={terrain}
                type="button"
                data-anim-anchor={animAnchorWheelTerrain(faction, terrain)}
                disabled={!legal}
                onClick={() => handleTerrainClick(terrain)}
                aria-label={
                  choice
                    ? `${terrain} (${choice.spades} spade${choice.spades === 1 ? '' : 's'})`
                    : unlockCoins !== null
                      ? `Unlock ${terrain} (${unlockCoins} coin${unlockCoins === 1 ? '' : 's'})`
                      : hasRock
                        ? `${terrain} (rock present)`
                        : terrain
                }
                title={
                  choice
                    ? `${terrain}: ${choice.spades} spade${choice.spades === 1 ? '' : 's'}${
                        choice.cost.workers > 0 ? `, ${choice.cost.workers}w` : ''
                      }${choice.cost.priests > 0 ? `, ${choice.cost.priests}p` : ''}`
                    : unlockCoins !== null
                      ? `Unlock ${terrain}: ${unlockCoins} coin(s)`
                      : terrain
                }
                style={{
                  left: `${x}px`,
                  top: `${y}px`,
                  backgroundColor: TERRAIN_COLORS[terrain],
                }}
                className={`absolute flex h-13 w-13 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 shadow-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${ringClassFor(terrain, legal)}`}
              >
                {choice ? (
                  <div className="flex items-center gap-0.5">
                    <IconSvg id="spade" size={18} count={choice.spades} />
                  </div>
                ) : mode === 'changelingBC' && changelingB === terrain ? (
                  <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-xs font-black text-slate-950 shadow">
                    B
                  </span>
                ) : hasRock ? (
                  <IconSvg id="rock" size={24} />
                ) : mode === 'riverwalkersUnlock' && inSetup && hasWheelPriest ? (
                  <IconSvg id="priest" size={22} />
                ) : unlockCoins !== null ? (
                  <div className="flex flex-col items-center leading-none">
                    <IconSvg id="coin" size={22} count={unlockCoins} />
                  </div>
                ) : (
                  <span className="text-[10px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                    {terrain.slice(0, 3)}
                  </span>
                )}
              </button>
            );
          })}

          {/* Center button: Ice / Volcano transform, or Riverwalkers take priest */}
          {iceChoice && (
            <button
              type="button"
              onClick={() => dispatchMove(iceChoice.move, onClose)}
              aria-label={`Transform to Ice (${iceChoice.spades} spades)`}
              style={{ backgroundColor: TERRAIN_COLORS.Ice }}
              className="absolute top-1/2 left-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-amber-300 shadow-lg ring-2 ring-amber-400/60 hover:scale-110"
            >
              <IconSvg id="spade" size={20} count={iceChoice.spades} />
              <span className="text-[9px] font-extrabold text-slate-900">Ice</span>
            </button>
          )}

          {volcanoChoice && (
            <button
              type="button"
              onClick={() => dispatchMove(volcanoChoice.move, onClose)}
              aria-label={`Transform to Volcano (cost ${volcanoChoice.volcanoPrice})`}
              style={{ backgroundColor: TERRAIN_COLORS.Volcano }}
              className="absolute top-1/2 left-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-amber-300 shadow-lg ring-2 ring-amber-400/60 hover:scale-110"
            >
              <span className="text-xs font-extrabold text-white drop-shadow">
                Vol {volcanoChoice.volcanoPrice}
              </span>
            </button>
          )}

          {mode === 'riverwalkersUnlock' && !inSetup && player !== null && (
            <button
              type="button"
              onClick={() =>
                dispatchMove({ $type: 'ChoosePriest', player: faction, unlock: null }, onClose)
              }
              aria-label="Take priest instead of unlocking terrain"
              className="absolute top-1/2 left-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-amber-300 bg-slate-800 shadow-lg hover:bg-slate-700"
            >
              <IconSvg id="priest" size={24} />
              <span className="text-[9px] font-bold text-slate-100">Priest</span>
            </button>
          )}
        </div>

        {/* Shapeshifters stronghold payment choice buttons */}
        {showShapeshiftPay && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              disabled={!canPayPower}
              onClick={() =>
                dispatchMove(
                  {
                    $type: 'BonusShapeshift',
                    player: faction,
                    source: shapeshiftSource,
                    to: shapeshiftTarget,
                    payWithTokens: false,
                  },
                  onClose,
                )
              }
              className={`flex min-h-[var(--target-size,36px)] items-center gap-1.5 rounded-lg border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                canPayPower
                  ? 'cursor-pointer border-amber-300 bg-purple-800 text-white hover:bg-purple-700'
                  : 'cursor-not-allowed border-slate-700 bg-slate-900/70 text-slate-500 opacity-55'
              }`}
            >
              <IconSvg id="powerSpend" size={18} />
              Spend 5 Power
            </button>
            <button
              type="button"
              disabled={!canPayTokens}
              onClick={() =>
                dispatchMove(
                  {
                    $type: 'BonusShapeshift',
                    player: faction,
                    source: shapeshiftSource,
                    to: shapeshiftTarget,
                    payWithTokens: true,
                  },
                  onClose,
                )
              }
              className={`flex min-h-[var(--target-size,36px)] items-center gap-1.5 rounded-lg border-2 px-3 py-1.5 text-xs font-extrabold transition ${
                canPayTokens
                  ? 'cursor-pointer border-amber-300 bg-purple-800 text-white hover:bg-purple-700'
                  : 'cursor-not-allowed border-slate-700 bg-slate-900/70 text-slate-500 opacity-55'
              }`}
            >
              <IconSvg id="powerToken" size={18} />
              Remove 5 Tokens
            </button>
          </div>
        )}

        {/* Extra terrains row for Free/Edit mode */}
        {mode === 'editTerrain' && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            {ALL_EDIT_TERRAINS.slice(7).map((terrain) => (
              <button
                key={terrain}
                type="button"
                onClick={() => handleTerrainClick(terrain)}
                style={{ backgroundColor: TERRAIN_COLORS[terrain] }}
                className="min-h-[var(--target-size,32px)] cursor-pointer rounded-md border border-slate-900 px-2.5 py-1 text-xs font-bold text-slate-950 shadow hover:brightness-110"
              >
                {terrain}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
