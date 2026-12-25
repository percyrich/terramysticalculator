import { useCallback, useEffect } from 'react';
import {
  BOOKMARK_GOLD,
  frameEdgeColor,
  LOG_NOBODY_COLOR,
  LOG_PLAYER_COLORS,
  POWER_PURPLE,
  shadeColor,
  TOP_PANEL_LOG_COLOR,
  TOP_PANEL_MESSAGE_COLOR,
} from '@art/index';
import {
  applyMove,
  customShapeOf,
  gameOptionsOf,
  hasPassed,
  isInGame,
  LOG_SEPARATOR,
  PLAY_MODES,
  playerColor,
  playerOf,
  Rules,
  setupIssues,
  type GameState,
  type LogPart,
  type Move,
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

  const customMapActive = state.phase === 'ChoosingMap' && interaction.customMapEditor.open;
  const customMapCanUndo = customMapActive && interaction.customMapEditor.undoStack.length > 0;
  const customMapCanRedo = customMapActive && interaction.customMapEditor.redoStack.length > 0;
  const canUndo = history.canUndo || customMapCanUndo;
  const canRedo = history.canRedo || customMapCanRedo;

  const emberFlowActive =
    interaction.emberFlow !== null &&
    state.phase === 'Playing' &&
    state.activePlayer === 'KingdomOfEmber';

  const setupIssuesList = state.phase === 'SettingUp' ? setupIssues(state) : [];
  const inSetupWithIssues = state.phase === 'SettingUp' && setupIssuesList.length > 0;

  const baseStepMode = getTopStepButtonMode(
    state,
    interaction.setupDraft,
    interaction.activeOverlay === 'endgame',
    interaction,
  );
  const stepMode = emberFlowActive ? 'confirm' : baseStepMode;
  const stepAction = getTopStepAction(state, interaction.setupDraft, interaction);

  const instructionText =
    note ?? prompt ?? getInstruction(state, interaction.setupDraft, interaction);
  const isItalicMessage = note !== null || prompt !== null;

  const isCalculator =
    state.phase === 'ChoosingGame'
      ? interaction.setupDraft.calculator
      : gameOptionsOf(state).calculator;
  const activePlayMode: PlayMode =
    state.phase === 'ChoosingGame' ? interaction.setupDraft.startingMode : state.mode;

  const handleUndo = useCallback(() => {
    const curInteraction = interactionStore.getSnapshot();
    const curState = historyStore.getSnapshot().state;
    if (curState.phase === 'ChoosingMap' && curInteraction.customMapEditor.open) {
      if (interactionStore.undoCustomMap()) {
        return;
      }
    }
    const before = historyStore.getSnapshot().state;
    if (historyStore.undo()) {
      interactionStore.clearTransient();
      const after = historyStore.getSnapshot().state;
      if (
        before.chosenMap === 'Custom' &&
        after.phase === 'ChoosingMap' &&
        after.chosenMap === null
      ) {
        interactionStore.replaceCustomMap(
          customShapeOf(before.layout) ?? 'ThirteenTop',
          before.hexTerrain,
          { open: true },
        );
      }
    }
  }, [historyStore, interactionStore]);

  const handleRedo = useCallback(() => {
    const curInteraction = interactionStore.getSnapshot();
    const curState = historyStore.getSnapshot().state;
    if (curState.phase === 'ChoosingMap' && curInteraction.customMapEditor.open) {
      if (interactionStore.redoCustomMap()) {
        return;
      }
    }
    if (historyStore.redo()) {
      interactionStore.clearTransient();
    }
  }, [historyStore, interactionStore]);

  const handleStepClick = () => {
    // SettingUp with failing checks: cycle through setup issues (MainModes.OnSetupDone)
    if (state.phase === 'SettingUp') {
      const issues = setupIssues(state);
      if (issues.length > 0) {
        const idx = interactionStore.advanceSetupIssueIndex(issues.length);
        historyStore.showNote(`${issues[idx]} (${idx + 1} of ${issues.length})`);
        return;
      }
    }

    // Kingdom of Ember lava flow completion (MainFanFactionsEmberGeologistsChangelings.OnFlowTick)
    if (emberFlowActive && interaction.emberFlow !== null) {
      const flow = interaction.emberFlow;
      if (flow.path.length === 0) {
        interactionStore.setEmberFlow(null);
        historyStore.showPrompt(null);
        return;
      }
      const baseMove: Move = {
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from: flow.from,
        path: flow.path,
      };
      const baseCheck = applyMove(state, baseMove);
      if (!baseCheck.accepted) {
        if (baseCheck.issues.length > 0) {
          historyStore.showNote(baseCheck.issues.map((issue) => issue.message).join('\n'));
        }
        return;
      }
      if (!flow.bridging) {
        const hasFlowBridge = Rules.bridgeEdges(state).some(
          (edge) =>
            applyMove(state, {
              $type: 'LetLavaFlow',
              player: 'KingdomOfEmber',
              from: flow.from,
              path: flow.path,
              bridgeA: edge.hexA,
              bridgeB: edge.hexB,
            }).accepted,
        );
        if (hasFlowBridge) {
          interactionStore.setEmberFlow({ ...flow, bridging: true });
          historyStore.showPrompt('Click a lit spot for a free bridge (or not), then confirm.');
          return;
        }
      }
      const finalMove: Move = {
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from: flow.from,
        path: flow.path,
        bridgeA: flow.bridge ? flow.bridge[0] : null,
        bridgeB: flow.bridge ? flow.bridge[1] : null,
      };
      interactionStore.setEmberFlow(null);
      historyStore.showPrompt(null);
      historyStore.dispatch(finalMove);
      interactionStore.clearTransient();
      return;
    }

    if (stepAction === null) return;
    if (stepAction === 'openEndgame') {
      interactionStore.setEndgameDismissed(false);
      interactionStore.setOverlay('endgame');
      return;
    }

    // Landscape decline + auto EndTurn when legal (MainLandscapes.DeclineLandscapeOffers)
    if (stepAction.$type === 'DeclineLandscapeBonus') {
      const player = stepAction.player;
      const res = historyStore.dispatch(stepAction);
      interactionStore.clearTransient();
      if (res.accepted) {
        const after = historyStore.getSnapshot().state;
        if (
          (!gameOptionsOf(after).calculator || hasPassed(after, player)) &&
          applyMove(after, { $type: 'EndTurn', player }).accepted
        ) {
          historyStore.dispatch({ $type: 'EndTurn', player });
          interactionStore.clearTransient();
        }
      }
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
        handleUndo();
        return;
      }
      if ((mod && key === 'y') || (mod && event.shiftKey && key === 'z')) {
        event.preventDefault();
        handleRedo();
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
  }, [handleRedo, handleUndo, historyStore, interactionStore]);

  const purpleEdge = frameEdgeColor(POWER_PURPLE);
  const purpleTop = shadeColor(POWER_PURPLE, 0.22);
  const purpleBottom = shadeColor(POWER_PURPLE, -0.22);

  return (
    <header
      className={`tm-stone-frame flex flex-wrap items-center gap-1.5 px-2 py-1.5 sm:gap-2 sm:px-2.5 ${className}`}
    >
      {/* Left circular sunken socket with purple PlayerButton */}
      <div className="tm-sunken flex h-12 w-12 shrink-0 items-center justify-center rounded-full p-1">
        {inSetupWithIssues ? (
          <button
            type="button"
            onClick={handleStepClick}
            aria-label={`Check setup issues (${setupIssuesList.length} remaining)`}
            title={`Show next setup issue (${setupIssuesList.length} remaining)`}
            className="tm-subtle-pulse relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border-0 p-0 select-none"
            style={{
              width: 40,
              height: 40,
              minWidth: 40,
              minHeight: 40,
              background: `linear-gradient(180deg, ${purpleTop} 0%, ${POWER_PURPLE} 50%, ${purpleBottom} 100%)`,
              boxShadow: `inset 0 1px 0 rgba(255,255,255,0.35), 0 0 0 1.5px ${purpleEdge}, 0 2px 6px rgba(0,0,0,0.55)`,
            }}
          >
            <span
              className="flex items-center justify-center rounded-full"
              style={{
                width: 27,
                height: 27,
                background: 'radial-gradient(circle at 35% 30%, #1d2834 0%, #0f161f 100%)',
                boxShadow: `inset 0 2px 4px rgba(0,0,0,0.7), 0 0 0 1px ${purpleEdge}`,
              }}
            >
              <span className="flex items-center gap-[3px]" aria-hidden="true">
                <span
                  className="tm-waiting-dot block h-1.5 w-1.5 rounded-full bg-[#d8e3ee]"
                  style={{ animationDelay: '0ms' }}
                />
                <span
                  className="tm-waiting-dot block h-1.5 w-1.5 rounded-full bg-[#d8e3ee]"
                  style={{ animationDelay: '200ms' }}
                />
                <span
                  className="tm-waiting-dot block h-1.5 w-1.5 rounded-full bg-[#d8e3ee]"
                  style={{ animationDelay: '400ms' }}
                />
              </span>
            </span>
          </button>
        ) : (
          <PlayerButton
            mode={stepMode}
            ringColor={POWER_PURPLE}
            size={40}
            label={
              stepAction === 'openEndgame'
                ? 'Open endgame scoreboard'
                : emberFlowActive
                  ? 'Confirm lava flow'
                  : 'Confirm current step'
            }
            onClick={stepAction !== null || emberFlowActive ? handleStepClick : undefined}
          />
        )}
      </div>

      {/* Sunken 2-line display (Instruction + Latest Log Line) + Log Button */}
      <div className="tm-sunken flex min-w-[180px] flex-1 items-center gap-1.5 px-2 py-1 sm:gap-2 sm:px-2.5">
        <div className="min-w-0 flex-1">
          <div
            aria-live="polite"
            className={`line-clamp-2 text-xs leading-snug font-semibold sm:truncate sm:text-sm ${
              isItalicMessage ? 'text-[#f0d27a] italic' : ''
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
      <div className="tm-sunken flex shrink-0 flex-wrap items-center gap-1 p-1">
        <button
          type="button"
          onClick={handleUndo}
          disabled={!canUndo}
          className="tm-stone-key px-2 py-1"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
        >
          <IconSvg id="undo" size={18} />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={!canRedo}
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
