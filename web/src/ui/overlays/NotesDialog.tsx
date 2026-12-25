import { useState } from 'react';
import { LOG_NOBODY_COLOR, LOG_PLAYER_COLORS } from '@art/index';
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
import { ModalDialog } from './ModalDialog';

export interface NotesDialogProps {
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
 * Native `<dialog>` displaying full branching game notes with indentation,
 * branch markers, click-to-jump, and one-click Copy Notes.
 */
export function NotesDialog({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: NotesDialogProps) {
  const history = useHistoryStore(historyStore);
  const interaction = useInteractionStore(interactionStore);
  const [copied, setCopied] = useState(false);

  const open = interaction.activeOverlay === 'notes';
  const close = () => interactionStore.setOverlay('none');

  const handleCopy = async () => {
    const plain = history.noteLines
      .map((line) => {
        const indent = '  '.repeat(line.depth);
        const prefix = line.opens ? '↳ ' : '';
        return `${indent}${prefix}${line.text}`;
      })
      .join('\n');
    try {
      await navigator.clipboard.writeText(plain);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      historyStore.showNote('Could not copy notes to clipboard.');
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Game Notes"
      onClose={close}
      widthClass="w-[min(94vw,54rem)]"
      headerExtra={
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="tm-stone-key px-2.5 py-1 text-xs"
        >
          {copied ? 'Copied!' : 'Copy Notes'}
        </button>
      }
    >
      <div className="tm-sunken divide-y divide-[#3f5567]/30 p-2 font-mono text-xs">
        {history.noteLines.length === 0 ? (
          <p className="p-3 text-center text-[#9eb1c4]">No notes yet.</p>
        ) : (
          history.noteLines.map((line) => {
            const noteEntry = history.notes[line.index];
            const position = noteEntry?.entry.position;
            const isActiveLine = noteEntry?.active ?? false;

            return (
              <div
                key={`${line.index}-${position ?? 0}`}
                className={`flex items-start gap-2 rounded px-2 py-1 hover:bg-[#1f2e3d] ${
                  isActiveLine ? '' : 'opacity-70'
                }`}
                style={{ paddingLeft: `${8 + line.depth * 18}px` }}
              >
                <span className="shrink-0 text-[#f0d27a]">{line.opens ? '↳' : '•'}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (position !== undefined) {
                      historyStore.jumpToPosition(position);
                      interactionStore.clearTransient();
                    }
                  }}
                  className="min-w-0 flex-1 border-0 bg-transparent p-0 text-left leading-relaxed"
                  title="Jump to this note position"
                >
                  {line.parts.map((part, idx) => (
                    <span key={idx}>
                      {idx > 0 && <span className="text-[#6f8aa4]">{LOG_SEPARATOR}</span>}
                      <span style={{ color: partColor(history.state, part) }}>{part.text}</span>
                    </span>
                  ))}
                </button>
              </div>
            );
          })
        )}
      </div>
    </ModalDialog>
  );
}
