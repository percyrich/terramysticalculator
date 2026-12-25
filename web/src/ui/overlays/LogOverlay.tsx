import { useEffect, useRef } from 'react';
import { BOOKMARK_GOLD, LOG_NOBODY_COLOR, LOG_PLAYER_COLORS } from '@art/index';
import {
  isInGame,
  LOG_SEPARATOR,
  playerColor,
  playerOf,
  type GameState,
  type LogPart,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { IconSvg } from '@ui/primitives';

export interface LogOverlayProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

function partColor(state: GameState, part: LogPart): string {
  if (part.faction === null || !isInGame(state, part.faction)) {
    return LOG_NOBODY_COLOR;
  }
  return LOG_PLAYER_COLORS[playerColor(playerOf(state, part.faction))];
}

/**
 * Dropdown Game Log overlay (`L`), newest-first with faction-colored parts,
 * per-row bookmark toggle, jump-to-position, current highlight, and dimmed future entries.
 */
export function LogOverlay({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: LogOverlayProps) {
  const history = useHistoryStore(historyStore);
  const interaction = useInteractionStore(interactionStore);
  const currentRowRef = useRef<HTMLDivElement | null>(null);
  const isOpen = interaction.activeOverlay === 'log';

  useEffect(() => {
    if (isOpen && currentRowRef.current) {
      currentRowRef.current.scrollIntoView({ block: 'center' });
    }
  }, [isOpen, history.logIndex]);

  if (!isOpen) return null;

  const { state, logEntries, logLines, logIndex } = history;
  const rows = [...logLines].reverse();

  const close = () => interactionStore.setOverlay('none');

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-black/45 p-3 pt-16 sm:pt-20"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        aria-label="Game Log"
        className="tm-stone-frame flex max-h-[78dvh] w-[min(96vw,56rem)] flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[#3f5567]/70 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <IconSvg id="log" size={20} />
            <h2 className="m-0 text-sm font-bold text-[#f2f6f9]">
              Game Log ({logLines.length} entries)
            </h2>
          </div>
          <button type="button" onClick={close} className="tm-stone-key px-2.5 py-1 text-xs">
            Close (Esc)
          </button>
        </div>

        <div className="tm-scroll-drawer flex-1 divide-y divide-[#3f5567]/35 p-2">
          {rows.map((line) => {
            const entry = logEntries[line.index];
            if (!entry) return null;
            const isCurrent = line.index === logIndex;
            const isFuture = line.index > logIndex;
            const isBookmarked = entry.bookmark !== null;

            return (
              <div
                key={entry.position}
                ref={isCurrent ? currentRowRef : undefined}
                className={`flex items-center gap-2 rounded px-2 py-1.5 text-xs ${
                  isCurrent ? 'bg-[#2b3f54] ring-1 ring-[#f0d27a]/80' : 'hover:bg-[#1f2c3a]'
                } ${isFuture ? 'opacity-45' : ''}`}
              >
                <span className="w-8 shrink-0 text-right font-mono text-[11px] text-[#7f96ab]">
                  {line.index}
                </span>

                <button
                  type="button"
                  onClick={() => historyStore.toggleBookmark(entry.position)}
                  className="tm-stone-key shrink-0 px-1.5 py-0.5"
                  aria-label={isBookmarked ? 'Remove bookmark' : 'Add bookmark'}
                  title={isBookmarked ? `Bookmarked: ${entry.bookmark?.name}` : 'Toggle bookmark'}
                  style={isBookmarked ? { borderColor: BOOKMARK_GOLD } : undefined}
                >
                  <IconSvg id={isBookmarked ? 'bookmarkFilled' : 'bookmark'} size={15} />
                </button>

                <div className="min-w-0 flex-1 leading-relaxed">
                  {entry.bookmark && (
                    <span className="mr-1.5 rounded bg-[#3b3118] px-1.5 py-0.5 text-[10px] font-bold text-[#f0d27a]">
                      {entry.bookmark.name}
                    </span>
                  )}
                  {line.parts.map((part, idx) => (
                    <span key={idx}>
                      {idx > 0 && <span className="text-[#6f8aa4]">{LOG_SEPARATOR}</span>}
                      <span style={{ color: partColor(state, part) }}>{part.text}</span>
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    historyStore.jumpToPosition(entry.position);
                    interactionStore.clearTransient();
                  }}
                  disabled={isCurrent}
                  className="tm-stone-key shrink-0 px-2 py-0.5 text-[11px]"
                  title="Jump to this position"
                >
                  {isCurrent ? 'Here' : 'Go →'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
