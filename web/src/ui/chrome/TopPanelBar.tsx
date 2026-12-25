import { useEffect } from 'react';
import {
  BOOKMARK_GOLD,
  LOG_NOBODY_COLOR,
  LOG_PLAYER_COLORS,
  POWER_PURPLE,
  TOP_PANEL_LOG_COLOR,
  TOP_PANEL_MESSAGE_COLOR,
} from '@art/index';
import {
  gameOptionsOf,
  isInGame,
  LOG_SEPARATOR,
  PLAY_MODES,
  playerColor,
  playerOf,
  type GameState,
  type LogPart,
  type PlayMode,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  getInstruction,
  getTopStepAction,
  getTopStepButtonMode,
  useHistoryStore,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { PlayerButton } from '@ui/panels';
import { IconSvg } from '@ui/primitives';

export interface TopPanelBarProps {
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
  readonly className?: string;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function partColor(state: GameState, part: LogPart): string {
  if (part.faction === null || !isInGame(state, part.faction)) {
    return LOG_NOBODY_COLOR;
  }
  return LOG_PLAYER_COLORS[playerColor(playerOf(state, part.faction))];
}

function triggerSaveDownload(historyStore: HistoryStore): void {
  const json = historyStore.exportSaveJson();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `terra-mystica-${new Date().toISOString().slice(0, 10)}.tmcalc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Godot-authentic framed slate-stone top panel bar:
 * - Left circular sunken socket with purple step/confirm `PlayerButton`
 * - Sunken 2-line display (instruction/note + latest faction-colored log line) & Log button (`L`)
 * - Sunken History keys (Undo, Redo, Bookmark, Map, Save/Import)
 * - Right 3-notch Rules slider (`Strict` / `Lenient` / `Free`)
 */
export function TopPanelBar({
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
  className = '',
}: TopPanelBarProps) {
  const history = useHistoryStore(historyStore);
  const interaction = useInteractionStore(interactionStore);
  const { state, logEntries, logLines, logIndex, note, prompt } = history;

  const currentEntry = logEntries[logIndex] ?? null;
  const isBookmarked = currentEntry?.bookmark !== null && currentEntry !== null;
  const latestLogLine = logLines[logIndex] ?? null;

  const stepMode = getTopStepButtonMode(
    state,
    interaction.setupDraft,
    interaction.activeOverlay === 'endgame',
  );
  const stepAction = getTopStepAction(state, interaction.setupDraft);

  const instructionText = note ?? prompt ?? getInstruction(state, interaction.setupDraft);
  const isItalicMessage = note !== null || prompt !== null;

  const isCalculator =
    state.phase === 'ChoosingGame'
      ? interaction.setupDraft.calculator
      : gameOptionsOf(state).calculator;
  const activePlayMode: PlayMode =
    state.phase === 'ChoosingGame' ? interaction.setupDraft.startingMode : state.mode;

  const handleStepClick = () => {
    if (stepAction === null) return;
    if (stepAction === 'openEndgame') {
      interactionStore.setEndgameDismissed(false);
      interactionStore.setOverlay('endgame');
      return;
    }
    historyStore.dispatch(stepAction);
    interactionStore.clearTransient();
  };

  const handleModeChange = (mode: PlayMode) => {
    if (state.phase === 'ChoosingGame') {
      interactionStore.updateSetupDraft({ startingMode: mode });
      return;
    }
    historyStore.dispatch({ $type: 'SetMode', mode });
  };

  const toggleOverlay = (target: 'log' | 'map') => {
    interactionStore.setOverlay(interaction.activeOverlay === target ? 'none' : target);
  };

  // Global keyboard shortcuts (safely ignoring editable inputs)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) return;

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        historyStore.undo();
        interactionStore.clearTransient();
        return;
      }
      if ((mod && key === 'y') || (mod && event.shiftKey && key === 'z')) {
        event.preventDefault();
        historyStore.redo();
        interactionStore.clearTransient();
        return;
      }
      if (mod && key === 's') {
        event.preventDefault();
        triggerSaveDownload(historyStore);
        return;
      }
      if (mod && key === 'o') {
        event.preventDefault();
        interactionStore.setOverlay('import');
        return;
      }
      if (mod || event.altKey) return;

      if (key === 'escape') {
        if (interactionStore.getSnapshot().activeOverlay !== 'none') {
          interactionStore.setOverlay('none');
        } else {
          interactionStore.clearTransient();
          interactionStore.inspectFaction(null);
        }
        return;
      }

      if (key === 'b') {
        const snap = historyStore.getSnapshot();
        const pos = snap.logEntries[snap.logIndex]?.position;
        if (pos !== undefined) {
          historyStore.toggleBookmark(pos);
        }
        return;
      }
      if (key === 'm') {
        const cur = interactionStore.getSnapshot().activeOverlay;
        interactionStore.setOverlay(cur === 'map' ? 'none' : 'map');
        return;
      }
      if (key === 'l') {
        const cur = interactionStore.getSnapshot().activeOverlay;
        interactionStore.setOverlay(cur === 'log' ? 'none' : 'log');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [historyStore, interactionStore]);

  return (
    <header
      className={`tm-stone-frame flex flex-wrap items-center gap-2 px-2.5 py-1.5 ${className}`}
    >
      {/* Left circular sunken socket with purple PlayerButton */}
      <div className="tm-sunken flex h-12 w-12 shrink-0 items-center justify-center rounded-full p-1">
        <PlayerButton
          mode={stepMode}
          ringColor={POWER_PURPLE}
          size={40}
          label={stepAction === 'openEndgame' ? 'Open endgame scoreboard' : 'Confirm current step'}
          onClick={stepAction !== null ? handleStepClick : undefined}
        />
      </div>

      {/* Sunken 2-line display (Instruction + Latest Log Line) + Log Button */}
      <div className="tm-sunken flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1">
        <div className="min-w-0 flex-1">
          <div
            aria-live="polite"
            className={`truncate text-sm font-semibold leading-snug ${
              isItalicMessage ? 'italic text-[#f0d27a]' : ''
            }`}
            style={{ color: isItalicMessage ? undefined : TOP_PANEL_MESSAGE_COLOR }}
            title={instructionText}
          >
            {instructionText || '\u00A0'}
          </div>
          <div className="my-0.5 h-px w-full bg-[#3f5567]/45" />
          <div
            className="truncate text-xs leading-snug"
            style={{ color: TOP_PANEL_LOG_COLOR }}
            title={latestLogLine?.text ?? ''}
          >
            {latestLogLine ? (
              latestLogLine.parts.map((part, idx) => (
                <span key={idx}>
                  {idx > 0 && <span className="text-[#6f8aa4]">{LOG_SEPARATOR}</span>}
                  <span style={{ color: partColor(state, part) }}>{part.text}</span>
                </span>
              ))
            ) : (
              <span>Session start</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => toggleOverlay('log')}
          aria-pressed={interaction.activeOverlay === 'log'}
          className={`tm-stone-key shrink-0 px-2 py-1 text-xs ${
            interaction.activeOverlay === 'log' ? 'tm-glow-yellow' : ''
          }`}
          title="Game Log (L)"
        >
          <IconSvg id="log" size={18} />
          <span className="hidden sm:inline">Log</span>
        </button>
      </div>

      {/* Sunken History Keys Section */}
      <div className="tm-sunken flex shrink-0 items-center gap-1 p-1">
        <button
          type="button"
          onClick={() => {
            historyStore.undo();
            interactionStore.clearTransient();
          }}
          disabled={!history.canUndo}
          className="tm-stone-key px-2 py-1"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
        >
          <IconSvg id="undo" size={18} />
        </button>

        <button
          type="button"
          onClick={() => {
            historyStore.redo();
            interactionStore.clearTransient();
          }}
          disabled={!history.canRedo}
          className="tm-stone-key px-2 py-1"
          aria-label="Redo"
          title="Redo (Ctrl+Y)"
        >
          <IconSvg id="redo" size={18} />
        </button>

        <button
          type="button"
          onClick={() => {
            if (currentEntry) {
              historyStore.toggleBookmark(currentEntry.position);
            }
          }}
          disabled={!history.canBookmark && !isBookmarked}
          className="tm-stone-key px-2 py-1"
          aria-label={isBookmarked ? 'Remove bookmark' : 'Add bookmark'}
          aria-pressed={isBookmarked}
          title={isBookmarked ? 'Remove bookmark (B)' : 'Bookmark position (B)'}
          style={isBookmarked ? { borderColor: BOOKMARK_GOLD } : undefined}
        >
          <IconSvg id={isBookmarked ? 'bookmarkFilled' : 'bookmark'} size={18} />
        </button>

        <button
          type="button"
          onClick={() => toggleOverlay('map')}
          aria-pressed={interaction.activeOverlay === 'map'}
          className={`tm-stone-key px-2 py-1 ${
            interaction.activeOverlay === 'map' ? 'tm-glow-yellow' : ''
          }`}
          aria-label="Bookmark Map"
          title="Bookmark Map & Save/Load (M)"
        >
          <IconSvg id="map" size={18} />
        </button>

        <button
          type="button"
          onClick={() => interactionStore.setOverlay('import')}
          className="tm-stone-key px-2 py-1 text-xs"
          aria-label="Import game or save"
          title="Import BGA/Snellman JSON or .tmcalc save (Ctrl+O)"
        >
          <span className="hidden md:inline">Import</span>
          <span className="md:hidden">IO</span>
        </button>
      </div>

      {/* Right Rules Tab (3-notch Strict / Lenient / Free segmented control) */}
      {!isCalculator && (
        <div
          role="group"
          aria-label="Rules strictness"
          className="tm-sunken flex shrink-0 items-center gap-0.5 p-1"
        >
          {PLAY_MODES.map((mode) => {
            const selected = activePlayMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => handleModeChange(mode)}
                aria-pressed={selected}
                className={`rounded px-2 py-1 text-xs font-bold transition-colors ${
                  selected
                    ? 'bg-[#566f86] text-[#f2f6f9] shadow-inner ring-1 ring-[#f0d27a]/70'
                    : 'bg-transparent text-[#9eb1c4] hover:text-[#f2f6f9]'
                }`}
              >
                {mode}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
