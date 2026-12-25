import { useEffect } from 'react';
import { TERRAIN_COLORS, UI_STONE_DARK, UI_STONE_LIGHT } from '@art/index';
import {
  applyMove,
  isInGame,
  playerOf,
  Rules,
  TERRAIN_WHEEL,
  type Faction,
  type Move,
  type Terrain,
} from '@core/index';
import { defaultHistoryStore, defaultInteractionStore, useHistoryStore } from '@store/index';
import { IconSvg } from '@ui/primitives';

export type ColorWheelMode =
  'transform' | 'startingTerrain' | 'shapeshift' | 'riverwalkersUnlock' | 'editTerrain';

export interface ColorWheelOverlayProps {
  readonly mode: ColorWheelMode;
  readonly faction: Faction;
  readonly hex?: number;
  readonly title?: string;
  readonly onClose: () => void;
  readonly className?: string;
}

const ALL_EDIT_TERRAINS: readonly Terrain[] = [...TERRAIN_WHEEL, 'Ice', 'Volcano', 'River'];

function dispatchMove(move: Move, onClose: () => void): void {
  const result = defaultHistoryStore.dispatch(move);
  if (result.accepted) {
    defaultInteractionStore.clearTransient();
    onClose();
  }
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

  const choices =
    mode === 'transform' && hex !== undefined ? Rules.transformChoices(state, faction, hex) : [];
  const choiceByTerrain = new Map(choices.map((c) => [c.to, c]));

  const player = isInGame(state, faction) ? playerOf(state, faction) : null;
  const shapeshiftLegal =
    mode === 'shapeshift' ? new Set(Rules.shapeshiftTargets(state, faction)) : new Set<Terrain>();

  const radius = 84;
  const center = 120;

  const isTerrainLegal = (terrain: Terrain): boolean => {
    switch (mode) {
      case 'transform':
        return choiceByTerrain.has(terrain);
      case 'startingTerrain':
        return applyMove(state, { $type: 'ChooseStartingTerrain', player: faction, terrain })
          .accepted;
      case 'shapeshift':
        return shapeshiftLegal.has(terrain);
      case 'riverwalkersUnlock':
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
      case 'shapeshift': {
        const move: Move = {
          $type: 'BonusShapeshift',
          player: faction,
          source: 'Stronghold',
          to: terrain,
          payWithTokens: false,
        };
        if (applyMove(state, move).accepted) {
          dispatchMove(move, onClose);
        } else {
          dispatchMove({ $type: 'LandscapeShapeshift', player: faction, to: terrain }, onClose);
        }
        return;
      }
      case 'riverwalkersUnlock':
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
        className="relative flex flex-col items-center gap-2 rounded-2xl border-2 border-amber-400/70 p-4 shadow-2xl"
        style={{
          background: `radial-gradient(circle at 50% 35%, ${UI_STONE_LIGHT} 0%, ${UI_STONE_DARK} 100%)`,
        }}
      >
        <div className="flex w-full items-center justify-between gap-4">
          <span className="text-sm font-bold text-slate-100">
            {title ??
              (mode === 'startingTerrain'
                ? 'Choose starting terrain'
                : mode === 'transform'
                  ? 'Transform terrain'
                  : mode === 'riverwalkersUnlock'
                    ? 'Unlock terrain or take priest'
                    : mode === 'shapeshift'
                      ? 'Choose new home terrain'
                      : 'Set hex terrain')}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close terrain wheel"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-500 bg-slate-800/90 text-sm font-bold text-slate-200 hover:bg-slate-700"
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

            return (
              <button
                key={terrain}
                type="button"
                disabled={!legal}
                onClick={() => handleTerrainClick(terrain)}
                aria-label={
                  choice
                    ? `${terrain} (${choice.spades} spade${choice.spades === 1 ? '' : 's'})`
                    : terrain
                }
                title={
                  choice
                    ? `${terrain}: ${choice.spades} spade${choice.spades === 1 ? '' : 's'}${
                        choice.cost.workers > 0 ? `, ${choice.cost.workers}w` : ''
                      }${choice.cost.priests > 0 ? `, ${choice.cost.priests}p` : ''}`
                    : terrain
                }
                style={{
                  left: `${x}px`,
                  top: `${y}px`,
                  backgroundColor: TERRAIN_COLORS[terrain],
                }}
                className={`absolute flex h-13 w-13 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 shadow-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
                  legal
                    ? 'cursor-pointer border-amber-300 ring-2 ring-amber-400/60 hover:scale-110'
                    : 'cursor-not-allowed border-slate-700 opacity-30'
                }`}
              >
                {choice ? (
                  <div className="flex items-center gap-0.5">
                    <IconSvg id="spade" size={18} count={choice.spades} />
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

          {mode === 'riverwalkersUnlock' && player !== null && (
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

        {/* Extra terrains row for Free/Edit mode */}
        {mode === 'editTerrain' && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            {ALL_EDIT_TERRAINS.slice(7).map((terrain) => (
              <button
                key={terrain}
                type="button"
                onClick={() => handleTerrainClick(terrain)}
                style={{ backgroundColor: TERRAIN_COLORS[terrain] }}
                className="cursor-pointer rounded-md border border-slate-900 px-2.5 py-1 text-xs font-bold text-slate-950 shadow hover:brightness-110"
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
