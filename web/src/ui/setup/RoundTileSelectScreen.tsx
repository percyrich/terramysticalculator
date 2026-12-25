import { applyMove, CONFIG, gameOptionsOf, ROUND_TILES } from '@core/index';
import { defaultHistoryStore, defaultInteractionStore, useHistoryStore } from '@store/index';
import { animAnchorSetupRoundChoice, animAnchorSetupScreen } from '@ui/anim-anchors';
import { RoundTileCard } from '@ui/tiles';

export interface RoundTileSelectScreenProps {
  readonly className?: string;
}

export function RoundTileSelectScreen({ className = '' }: RoundTileSelectScreenProps) {
  const { state } = useHistoryStore();
  const options = gameOptionsOf(state);
  const chosen = state.chosenRoundTiles;
  const remaining = Math.max(0, CONFIG.rounds - chosen.length);
  const canConfirm = applyMove(state, { $type: 'ConfirmRoundTiles' }).accepted;

  const availableIds = ROUND_TILES.map((tile, id) => ({ tile, id })).filter(
    ({ tile }) => !tile.miniExpansion || options.miniExpansion,
  );

  const handlePick = (tileId: number) => {
    if (chosen.includes(tileId) || remaining <= 0) return;
    defaultHistoryStore.dispatch({ $type: 'ChooseRoundTile', tile: tileId });
  };

  const handleRandomizeRemaining = () => {
    const pool = availableIds.map((x) => x.id).filter((id) => !chosen.includes(id));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }
    for (const id of pool.slice(0, remaining)) {
      defaultHistoryStore.dispatch({ $type: 'ChooseRoundTile', tile: id });
    }
  };

  const handleConfirm = () => {
    const res = defaultHistoryStore.dispatch({ $type: 'ConfirmRoundTiles' });
    if (res.accepted) {
      defaultInteractionStore.clearTransient();
    }
  };

  return (
    <div
      data-anim-anchor={animAnchorSetupScreen(state.phase)}
      className={`mx-auto flex w-full max-w-2xl flex-col items-center gap-5 px-4 py-6 ${className}`}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-extrabold text-slate-100">
          Choose Round Tiles ({chosen.length} / {CONFIG.rounds})
        </h2>
        {remaining > 0 && (
          <button
            type="button"
            onClick={handleRandomizeRemaining}
            className="cursor-pointer rounded-lg border border-slate-500 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            Randomize Remaining ({remaining})
          </button>
        )}
      </div>

      {/* 3x3 Grid of Round Tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {availableIds.map(({ id }) => {
          const orderIdx = chosen.indexOf(id);
          const isChosen = orderIdx >= 0;
          return (
            <RoundTileCard
              key={id}
              tileId={id}
              selected={isChosen}
              isPast={isChosen}
              orderBadge={isChosen ? orderIdx + 1 : undefined}
              animAnchor={animAnchorSetupRoundChoice(id)}
              onClick={() => handlePick(id)}
            />
          );
        })}
      </div>

      <button
        type="button"
        disabled={!canConfirm}
        onClick={handleConfirm}
        className={`w-full max-w-xs rounded-xl border-2 px-6 py-2.5 text-sm font-extrabold transition ${
          canConfirm
            ? 'cursor-pointer border-amber-300 bg-amber-500 text-slate-950 shadow-lg hover:bg-amber-400'
            : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500'
        }`}
      >
        Confirm Round Tiles
      </button>
    </div>
  );
}
