import {
  applyMove,
  CONFIG,
  FEWEST_PASS_TILES,
  gameOptionsOf,
  MOST_PASS_TILES,
  PASS_TILES,
} from '@core/index';
import { defaultHistoryStore, defaultInteractionStore, useHistoryStore } from '@store/index';
import { animAnchorSetupPassChoice, animAnchorSetupScreen } from '@ui/anim-anchors';
import { PassTileCard } from '@ui/tiles';

export interface PassTileSelectScreenProps {
  readonly className?: string;
}

export function PassTileSelectScreen({ className = '' }: PassTileSelectScreenProps) {
  const { state } = useHistoryStore();
  const options = gameOptionsOf(state);
  const chosen = state.passTileBank.filter((id): id is number => id !== null);
  const canConfirm = applyMove(state, { $type: 'ConfirmPassTiles' }).accepted;

  const availableIds = PASS_TILES.map((tile, id) => ({ tile, id })).filter(
    ({ tile }) => !tile.miniExpansion || options.miniExpansion,
  );

  const factionCount =
    chosen.length >= FEWEST_PASS_TILES ? chosen.length - CONFIG.extraPassTiles : null;

  const handlePick = (tileId: number) => {
    if (chosen.includes(tileId) || chosen.length >= MOST_PASS_TILES) return;
    defaultHistoryStore.dispatch({ $type: 'AddPassTile', tile: tileId });
  };

  const handleConfirm = () => {
    const res = defaultHistoryStore.dispatch({ $type: 'ConfirmPassTiles' });
    if (res.accepted) {
      defaultInteractionStore.clearTransient();
    }
  };

  return (
    <div
      data-anim-anchor={animAnchorSetupScreen(state.phase)}
      className={`mx-auto flex w-full max-w-4xl flex-col items-center gap-5 px-4 py-6 ${className}`}
    >
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="text-base font-extrabold text-slate-100">
          Choose Pass Tiles ({chosen.length} chosen)
        </h2>
        <p className="text-xs text-slate-300">
          {factionCount !== null
            ? `${factionCount} factions (${chosen.length} pass tiles)`
            : `Pick at least ${FEWEST_PASS_TILES} pass tiles (${CONFIG.extraPassTiles} more than the number of factions)`}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {availableIds.map(({ id }) => {
          const orderIdx = chosen.indexOf(id);
          const isChosen = orderIdx >= 0;
          return (
            <PassTileCard
              key={id}
              tileId={id}
              selected={isChosen}
              orderBadge={isChosen ? orderIdx + 1 : undefined}
              disabled={isChosen || chosen.length >= MOST_PASS_TILES}
              animAnchor={animAnchorSetupPassChoice(id)}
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
        Confirm Pass Tiles{factionCount !== null ? ` (${factionCount} Factions)` : ''}
      </button>
    </div>
  );
}
