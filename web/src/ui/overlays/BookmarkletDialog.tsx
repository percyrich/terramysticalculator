import { useState } from 'react';
import { BGA_BOOKMARKLET, SNELLMAN_BOOKMARKLET } from '@convert/bookmarklets';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { ModalDialog } from './ModalDialog';

export interface BookmarkletDialogProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

/**
 * Native `<dialog>` showing the BGA or Snellman export bookmarklet code,
 * a one-click Copy button, and brief usage instructions.
 */
export function BookmarkletDialog({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: BookmarkletDialogProps) {
  const interaction = useInteractionStore(interactionStore);
  const [copied, setCopied] = useState(false);

  const open = interaction.activeOverlay === 'bookmarklet';
  const kind = interaction.bookmarkletKind;
  const isBga = kind === 'bga';
  const code = isBga ? BGA_BOOKMARKLET : SNELLMAN_BOOKMARKLET;
  const siteName = isBga ? 'Board Game Arena (BGA)' : 'Snellman (terra.snellman.net)';

  const close = () => interactionStore.setOverlay('none');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      historyStore.showNote('Could not copy bookmarklet to clipboard.');
    }
  };

  return (
    <ModalDialog
      open={open}
      title={`${isBga ? 'BGA' : 'Snellman'} Export Bookmarklet`}
      onClose={close}
      widthClass="w-[min(94vw,44rem)]"
      headerExtra={
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => interactionStore.openBookmarklet('bga')}
            className={`tm-stone-key px-2 py-0.5 text-xs ${isBga ? 'tm-glow-yellow' : 'opacity-70'}`}
          >
            BGA
          </button>
          <button
            type="button"
            onClick={() => interactionStore.openBookmarklet('snellman')}
            className={`tm-stone-key px-2 py-0.5 text-xs ${!isBga ? 'tm-glow-yellow' : 'opacity-70'}`}
          >
            Snellman
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-xs text-[#d5e0ec]">
        <ol className="m-0 list-decimal space-y-1 pl-5 leading-relaxed">
          <li>Copy the bookmarklet code below.</li>
          <li>
            Create a new bookmark in your browser and paste the code as its <strong>URL</strong>.
          </li>
          <li>
            Open any Terra Mystica game on <strong>{siteName}</strong> and click your bookmark to
            download the JSON export.
          </li>
          <li>
            Open <strong>Import Game</strong> (<code>Ctrl+O</code>) here and load that JSON file.
          </li>
        </ol>

        <textarea
          readOnly
          value={code}
          rows={6}
          aria-label={`${siteName} bookmarklet code`}
          className="tm-sunken w-full resize-none p-2 font-mono text-[11px] text-[#f0d27a]"
          onFocus={(e) => e.currentTarget.select()}
        />

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => interactionStore.setOverlay('import')}
            className="tm-stone-key px-3 py-1.5 text-xs"
          >
            Go to Import
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="tm-stone-key px-3.5 py-1.5 text-xs text-[#f0d27a]"
          >
            {copied ? 'Copied!' : 'Copy Bookmarklet'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
