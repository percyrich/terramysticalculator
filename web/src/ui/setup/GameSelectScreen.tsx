import { UI_STONE_DARK, UI_STONE_LIGHT, type IconId } from '@art/index';
import { FINAL_SCORING_TILES, IKM_NAME, NAFGHAR_NAME, type FinalScoringTile } from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  draftToGameOptions,
  useHistoryStore,
  useInteractionStore,
} from '@store/index';
import { animAnchorSetupScreen } from '@ui/anim-anchors';
import { runViewTransition } from '@ui/animations';
import { IconSvg } from '@ui/primitives';

export interface GameSelectScreenProps {
  readonly className?: string;
}

const FINAL_SCORING_META: Readonly<
  Record<FinalScoringTile, { readonly icon: IconId; readonly label: string }>
> = {
  StrongholdSanctuary: { icon: 'scoringStrongholdSanctuary', label: 'SH / SA' },
  Distance: { icon: 'scoringDistance', label: 'Distance' },
  Clusters: { icon: 'scoringClusters', label: 'Clusters' },
  Edges: { icon: 'scoringEdge', label: 'Edges' },
};

export function GameSelectScreen({ className = '' }: GameSelectScreenProps) {
  const { state } = useHistoryStore();
  const { setupDraft: draft } = useInteractionStore();

  const update = (patch: Partial<typeof draft>) => {
    defaultInteractionStore.updateSetupDraft(patch);
  };

  const handleConfirm = () => {
    if (!draft.gameSelected) return;
    runViewTransition(() => {
      defaultHistoryStore.dispatch({
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: draftToGameOptions(draft),
      });
      defaultInteractionStore.clearTransient();
    });
  };

  return (
    <div
      data-anim-anchor={animAnchorSetupScreen(state.phase)}
      className={`mx-auto flex w-full max-w-xl flex-col items-center gap-5 px-4 py-6 ${className}`}
    >
      {/* Centered Terra Mystica emblem toggle */}
      <button
        type="button"
        onClick={() => update({ gameSelected: !draft.gameSelected })}
        aria-pressed={draft.gameSelected}
        aria-label="Select Terra Mystica"
        className={`flex h-36 w-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-3 transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 ${
          draft.gameSelected
            ? 'border-white bg-slate-800/90 shadow-[0_0_24px_rgba(255,255,255,0.35)] ring-2 ring-amber-400/70'
            : 'border-slate-700 bg-slate-900/70 opacity-65 hover:opacity-90'
        }`}
      >
        <IconSvg id="terraMystica" size={88} />
        <span className="text-xs font-extrabold tracking-wide text-slate-100 uppercase">
          Terra Mystica
        </span>
      </button>

      {/* Framed stone Options card */}
      <section
        aria-label="Game options"
        className="w-full rounded-xl border-2 border-slate-500/60 p-4 shadow-xl"
        style={{
          background: `linear-gradient(180deg, ${UI_STONE_LIGHT} 0%, ${UI_STONE_DARK} 100%)`,
        }}
      >
        <h2 className="mb-3 border-b border-white/15 pb-2 text-sm font-extrabold tracking-wider text-slate-100 uppercase">
          Game Options
        </h2>

        <div className="flex flex-col gap-2.5 text-sm text-slate-100">
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={draft.variableTurnOrder}
              onChange={(e) => update({ variableTurnOrder: e.target.checked })}
              className="h-4 w-4 accent-amber-400"
            />
            <span className="font-semibold">Variable turn order</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={draft.miniExpansion}
              onChange={(e) => update({ miniExpansion: e.target.checked })}
              className="h-4 w-4 accent-amber-400"
            />
            <span className="font-semibold">Mini-expansions</span>
          </label>

          {/* Landscapes with expandable sub-rows */}
          <div className="flex flex-col gap-1.5">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={draft.landscapes}
                onChange={(e) => update({ landscapes: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
              <span className="font-semibold">Landscapes</span>
            </label>

            {draft.landscapes && (
              <div className="ml-6 flex flex-wrap items-center gap-3 rounded-lg bg-slate-950/35 px-3 py-2 text-xs">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="landscapeSet"
                    checked={draft.landscapeSet === 'Official'}
                    onChange={() => update({ landscapeSet: 'Official' })}
                    className="accent-amber-400"
                  />
                  <span>Official</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="landscapeSet"
                    checked={draft.landscapeSet === 'Ikm'}
                    onChange={() => update({ landscapeSet: 'Ikm' })}
                    className="accent-amber-400"
                  />
                  <span>{IKM_NAME}</span>
                </label>
                {draft.fanFactions && (
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={draft.nafgharLandscapes}
                      onChange={(e) => update({ nafgharLandscapes: e.target.checked })}
                      className="h-3.5 w-3.5 accent-amber-400"
                    />
                    <span>{NAFGHAR_NAME} (FF)</span>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Fire & Ice + 4 clickable Final Scoring tile squares */}
          <div className="flex flex-col gap-1.5">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={draft.fireAndIce}
                onChange={(e) =>
                  update({
                    fireAndIce: e.target.checked,
                    finalScoring: e.target.checked ? draft.finalScoring : null,
                  })
                }
                className="h-4 w-4 accent-amber-400"
              />
              <span className="font-semibold">Fire &amp; Ice</span>
            </label>

            {draft.fireAndIce && (
              <div className="ml-6 flex flex-col gap-1.5 rounded-lg bg-slate-950/35 px-3 py-2">
                <span className="text-[11px] font-semibold text-slate-300">
                  Final Scoring Tile (optional)
                </span>
                <div className="flex flex-wrap gap-2">
                  {FINAL_SCORING_TILES.map((tile) => {
                    const meta = FINAL_SCORING_META[tile];
                    const selected = draft.finalScoring === tile;
                    return (
                      <button
                        key={tile}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => update({ finalScoring: selected ? null : tile })}
                        className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 px-2.5 py-1.5 transition ${
                          selected
                            ? 'border-amber-400 bg-amber-400/20 text-amber-200 ring-1 ring-amber-400'
                            : 'border-slate-600 bg-slate-900/60 text-slate-200 hover:border-slate-400'
                        }`}
                      >
                        <IconSvg id={meta.icon} size={30} />
                        <span className="text-[10px] font-bold">{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={draft.fanFactions}
              onChange={(e) => update({ fanFactions: e.target.checked })}
              className="h-4 w-4 accent-amber-400"
            />
            <span className="font-semibold">Fan factions</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={draft.setUpInProgress}
              onChange={(e) => update({ setUpInProgress: e.target.checked })}
              className="h-4 w-4 accent-amber-400"
            />
            <span className="font-semibold">Set up a game in progress</span>
          </label>

          {/* Calculator + Strict */}
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={draft.calculator}
                onChange={(e) =>
                  update({
                    calculator: e.target.checked,
                    calculatorStrict: e.target.checked ? draft.calculatorStrict : false,
                  })
                }
                className="h-4 w-4 accent-amber-400"
              />
              <span className="font-semibold">Calculator</span>
            </label>

            {draft.calculator && (
              <label className="flex cursor-pointer items-center gap-1.5 rounded bg-slate-950/35 px-2.5 py-1 text-xs">
                <input
                  type="checkbox"
                  checked={draft.calculatorStrict}
                  onChange={(e) => update({ calculatorStrict: e.target.checked })}
                  className="h-3.5 w-3.5 accent-amber-400"
                />
                <span className="font-semibold">Strict</span>
              </label>
            )}
          </div>
        </div>
      </section>

      {/* Prominent Start / Confirm button */}
      <button
        type="button"
        disabled={!draft.gameSelected}
        onClick={handleConfirm}
        className={`w-full max-w-xs rounded-xl border-2 px-6 py-3 text-base font-extrabold tracking-wide transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
          draft.gameSelected
            ? 'cursor-pointer border-amber-300 bg-amber-500 text-slate-950 shadow-lg hover:bg-amber-400'
            : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500'
        }`}
      >
        Start / Confirm
      </button>
    </div>
  );
}
