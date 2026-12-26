import { defaultHistoryStore, useHistoryStore, type HistoryStore } from '@store/index';

export interface SharedGameBannerProps {
  readonly historyStore?: HistoryStore;
}

/**
 * Subtle status banner shown when a game was loaded from a `#g=...` share link.
 * Reassures the user that their previous IndexedDB autosave remains intact
 * until they make a move.
 */
export function SharedGameBanner({ historyStore = defaultHistoryStore }: SharedGameBannerProps) {
  const history = useHistoryStore(historyStore);

  if (!history.sharedGameLoaded) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-between gap-3 rounded-lg border border-[#d4af37]/45 bg-[#1b2936]/95 px-3 py-1.5 text-xs text-[#e6eef6] shadow-xs"
    >
      <p className="m-0 min-w-0 leading-snug">
        <span className="font-semibold text-[#f0d27a]">Shared game loaded from link</span>
        {' — your previous local autosave is preserved until you make a move.'}
      </p>
      <button
        type="button"
        onClick={() => historyStore.dismissSharedBanner()}
        className="tm-stone-key shrink-0 px-2.5 py-1 text-xs"
      >
        Dismiss
      </button>
    </div>
  );
}
