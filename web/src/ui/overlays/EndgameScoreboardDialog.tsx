import { lazy, Suspense, useMemo, useState } from 'react';
import { factionPortraitUrl, PLAYER_COLORS, type IconId } from '@art/index';
import { factionName, isInGame, playerColor, playerOf, type StatTable } from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { IconSvg } from '@ui/primitives';
import { ModalDialog } from './ModalDialog';

const LazyAnalysisCharts = lazy(() => import('./AnalysisCharts'));

export interface EndgameScoreboardDialogProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

type ScoreTab = 'vps' | 'actions' | 'resources' | 'charts';

const TABS: readonly { readonly id: ScoreTab; readonly label: string; readonly icon: IconId }[] = [
  { id: 'vps', label: 'VPs', icon: 'points' },
  { id: 'actions', label: 'Actions', icon: 'actionOctagon' },
  { id: 'resources', label: 'Resources', icon: 'coin' },
  { id: 'charts', label: 'Charts', icon: 'points' },
];

function ordinal(place: number): string {
  const mod100 = place % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${place}th`;
  switch (place % 10) {
    case 1:
      return `${place}st`;
    case 2:
      return `${place}nd`;
    case 3:
      return `${place}rd`;
    default:
      return `${place}th`;
  }
}

function formatCell(value: number | null | undefined): string {
  if (value === null || value === undefined) return '\u2013'; // en-dash for non-applicable
  if (value < 0) return `\u2212${Math.abs(value)}`; // true minus sign
  return String(value);
}

/**
 * Native `<dialog>` Endgame Scoreboard matching Godot's `EndgameScores.cs`:
 * - 3 tabs (VPs, Actions, Resources) with `role="tablist"` / `role="tab"`
 * - Semantic data `<table>` with `<caption>`, `<th scope="col">`, `<th scope="row">`
 * - Faction header columns with final VP badge, ordinal place, and lazy-loaded portrait
 */
export function EndgameScoreboardDialog({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: EndgameScoreboardDialogProps) {
  const history = useHistoryStore(historyStore);
  const interaction = useInteractionStore(interactionStore);
  const [activeTab, setActiveTab] = useState<ScoreTab>('vps');

  const open = interaction.activeOverlay === 'endgame';

  const stats = useMemo(() => {
    if (!open) return null;
    return historyStore.computeGameStats();
    // Recompute whenever revision changes while open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, history.revision, historyStore]);

  const handleClose = () => {
    interactionStore.setEndgameDismissed(true);
    interactionStore.setOverlay('none');
  };

  const activeTable: StatTable | null =
    stats && activeTab !== 'charts'
      ? activeTab === 'vps'
        ? stats.victoryPoints
        : activeTab === 'actions'
          ? stats.actions
          : stats.resources
      : null;

  return (
    <ModalDialog
      open={open}
      title="Endgame Scoreboard"
      onClose={handleClose}
      widthClass="w-[min(96vw,64rem)]"
      headerExtra={
        <div
          role="tablist"
          aria-label="Scoreboard categories"
          className="flex flex-wrap items-center gap-1"
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`tm-stone-key px-2.5 py-1 text-xs ${
                  selected ? 'tm-glow-yellow' : 'opacity-75'
                }`}
              >
                <IconSvg id={tab.icon} size={16} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      }
    >
      {activeTab === 'charts' ? (
        <Suspense
          fallback={
            <div className="tm-sunken rounded p-4 text-sm text-[#a9b9c8]">Loading charts…</div>
          }
        >
          <LazyAnalysisCharts
            historyStore={historyStore}
            interactionStore={interactionStore}
            onJump={handleClose}
          />
        </Suspense>
      ) : stats && activeTable && stats.factions.length > 0 ? (
        <div className="tm-sunken overflow-x-auto p-2">
          <table className="w-full border-collapse text-xs">
            <caption className="mb-2 text-left text-xs font-semibold text-[#a9b9c8]">
              {activeTable.name} breakdown by faction
            </caption>
            <thead>
              <tr className="border-b border-[#3f5567]">
                <th
                  scope="col"
                  className="min-w-[150px] px-2.5 py-2 text-left font-bold text-[#a9b9c8]"
                >
                  Category
                </th>
                {stats.factions.map((faction, idx) => {
                  const total = stats.totals[idx] ?? 0;
                  const place = stats.places[idx] ?? idx + 1;
                  const isTied = stats.tied[idx] ?? false;
                  const ringColor = isInGame(history.state, faction)
                    ? PLAYER_COLORS[playerColor(playerOf(history.state, faction))]
                    : '#566f86';

                  return (
                    <th
                      key={faction}
                      scope="col"
                      className="min-w-[92px] px-2 py-2 text-center align-bottom"
                    >
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-[11px] font-bold text-[#f0d27a]">
                          {ordinal(place)}
                          {isTied ? ' (tie)' : ''}
                        </span>
                        <img
                          src={factionPortraitUrl(faction)}
                          alt={factionName(faction)}
                          loading="lazy"
                          width={40}
                          height={40}
                          className="h-10 w-10 rounded-full object-cover"
                          style={{ boxShadow: `0 0 0 2px ${ringColor}` }}
                        />
                        <span className="max-w-[96px] truncate text-[11px] font-bold text-[#f2f6f9]">
                          {factionName(faction)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-[#233140] px-1.5 py-0.5 text-xs font-extrabold text-[#f0d27a]">
                          <IconSvg id="points" size={14} />
                          {total}
                        </span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {activeTable.rows.map((row, rowIdx) => {
                if (row.isSection) {
                  return (
                    <tr
                      key={`sec-${rowIdx}-${row.label}`}
                      className="border-t border-[#3f5567]/70 bg-[#1f2c3a]"
                    >
                      <th
                        scope="row"
                        colSpan={stats.factions.length + 1}
                        className="px-2.5 py-1.5 text-left text-[11px] font-extrabold tracking-wider text-[#f0d27a] uppercase"
                      >
                        {row.label}
                      </th>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={`row-${rowIdx}-${row.label}`}
                    className={rowIdx % 2 === 0 ? 'bg-[#121b24]' : 'bg-[#17222e]'}
                  >
                    <th scope="row" className="px-2.5 py-1.5 text-left font-medium text-[#d5e0ec]">
                      {row.label}
                    </th>
                    {stats.factions.map((faction, colIdx) => {
                      const val = row.values?.[colIdx];
                      const isNegative = typeof val === 'number' && val < 0;
                      const isNull = val === null || val === undefined;

                      return (
                        <td
                          key={`${rowIdx}-${faction}`}
                          className={`px-2 py-1.5 text-center font-mono tabular-nums ${
                            isNull
                              ? 'text-[#5b7186]'
                              : isNegative
                                ? 'text-[#ff7a7a]'
                                : 'text-[#f2f6f9]'
                          }`}
                        >
                          {formatCell(val)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-[#a9b9c8]">No completed game statistics available yet.</p>
      )}
    </ModalDialog>
  );
}
