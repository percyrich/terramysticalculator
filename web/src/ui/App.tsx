import { useEffect, useRef } from 'react';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
} from '@store/index';
import { CultBoardView, DragGhost, HexMapView } from '@ui/board';
import { TopPanelBar } from '@ui/chrome';
import {
  BookmarkletDialog,
  BookmarkMapOverlay,
  EndgameScoreboardDialog,
  ImportJsonDialog,
  LogOverlay,
  NotesDialog,
} from '@ui/overlays';
import { PlayerStackView } from '@ui/panels';
import {
  FactionSelectScreen,
  GameSelectScreen,
  MapSelectScreen,
  PassTileSelectScreen,
  RoundTileSelectScreen,
} from '@ui/setup';
import {
  FavorBankGrid,
  KeyBankGrid,
  PassTileBankRow,
  PowerActionsRow,
  RoundTilesColumn,
} from '@ui/tiles';

export function App() {
  const history = useHistoryStore(defaultHistoryStore);
  const interaction = useInteractionStore(defaultInteractionStore);
  const { state } = history;
  const prevPhaseRef = useRef(state.phase);
  const prevRevisionRef = useRef(history.revision);

  // Restore IndexedDB autosave on first mount (unless ?fresh=1 is present).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('fresh') === '1') return;
    void defaultHistoryStore.restoreAutosave();
  }, []);

  // Clear transient drag/selection/menu state whenever game state revision advances.
  useEffect(() => {
    if (prevRevisionRef.current !== history.revision) {
      prevRevisionRef.current = history.revision;
      defaultInteractionStore.clearTransient();
    }
  }, [history.revision]);

  // Auto-open Endgame Scoreboard when transitioning into Finished phase.
  useEffect(() => {
    const wasFinished = prevPhaseRef.current === 'Finished';
    prevPhaseRef.current = state.phase;
    if (state.phase === 'Finished' && !wasFinished) {
      defaultInteractionStore.setEndgameDismissed(false);
      defaultInteractionStore.setOverlay('endgame');
    } else if (state.phase !== 'Finished' && interaction.activeOverlay === 'endgame') {
      defaultInteractionStore.setOverlay('none');
    }
  }, [state.phase, interaction.activeOverlay]);

  const isFullScreenSetup = state.phase === 'ChoosingGame' || state.phase === 'ChoosingMap';
  const showPlayerPanels =
    state.players.length > 0 &&
    state.phase !== 'ChoosingGame' &&
    state.phase !== 'ChoosingMap' &&
    state.phase !== 'ChoosingRoundTiles' &&
    state.phase !== 'ChoosingPassTiles' &&
    state.phase !== 'ChoosingFactions' &&
    state.phase !== 'ChoosingSpecialTerrain';

  const renderLeftColumn = () => {
    switch (state.phase) {
      case 'ChoosingRoundTiles':
        return <RoundTileSelectScreen />;
      case 'ChoosingPassTiles':
        return <PassTileSelectScreen />;
      case 'ChoosingFactions':
      case 'ChoosingSpecialTerrain':
        return <FactionSelectScreen />;
      default:
        return showPlayerPanels ? <PlayerStackView /> : null;
    }
  };

  return (
    <div className="tm-safe-shell flex min-h-dvh flex-col bg-(--tm-bg) text-(--tm-text)">
      {/* Full-screen setup phases (ChoosingGame / ChoosingMap): TopPanel centered over setup */}
      {isFullScreenSetup ? (
        <div className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col gap-3">
          <header className="mx-auto w-full max-w-[1040px]">
            <TopPanelBar />
          </header>
          <main className="flex flex-1 flex-col items-center justify-center py-2">
            {state.phase === 'ChoosingGame' ? <GameSelectScreen /> : <MapSelectScreen />}
          </main>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col gap-2">
          {/* Mobile switcher for narrow iPhone screens */}
          {showPlayerPanels && (
            <nav
              aria-label="Workspace view"
              className="flex items-center gap-1.5 min-[861px]:hidden"
            >
              <button
                type="button"
                aria-pressed={interaction.mobileTab === 'board'}
                onClick={() => defaultInteractionStore.setMobileTab('board')}
                className={`tm-stone-key flex-1 py-1.5 text-xs ${
                  interaction.mobileTab === 'board' ? 'tm-glow-yellow' : 'opacity-75'
                }`}
              >
                Board &amp; Map
              </button>
              <button
                type="button"
                aria-pressed={interaction.mobileTab === 'players'}
                onClick={() => defaultInteractionStore.setMobileTab('players')}
                className={`tm-stone-key flex-1 py-1.5 text-xs ${
                  interaction.mobileTab === 'players' ? 'tm-glow-yellow' : 'opacity-75'
                }`}
              >
                Players ({state.players.length})
              </button>
            </nav>
          )}

          {/* Godot 1920x1080 two-column layout: Left = Setup / Player Panels, Right = TopPanel + Board */}
          <main className="tm-workspace-grid flex-1">
            {/* LEFT COLUMN: Setup pickers or Player Panel stack */}
            <div
              className={
                showPlayerPanels && interaction.mobileTab === 'board'
                  ? 'hidden min-[861px]:block'
                  : 'block'
              }
            >
              {renderLeftColumn()}
            </div>

            {/* RIGHT COLUMN: TopPanel over Map + Round Tiles + Power Actions + Cults + Banks */}
            <div
              className={
                showPlayerPanels && interaction.mobileTab === 'players'
                  ? 'hidden flex-col gap-2 min-[861px]:flex'
                  : 'flex flex-col gap-2'
              }
            >
              <header>
                <TopPanelBar />
              </header>

              {/* Map + Vertical Round Tiles column */}
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <section aria-label="Game map" className="min-w-0">
                  <HexMapView />
                </section>
                <aside aria-label="Round tiles" className="shrink-0">
                  <RoundTilesColumn />
                </aside>
              </div>

              {/* Power Actions horizontal strip */}
              <section aria-label="Power actions">
                <PowerActionsRow />
              </section>

              {/* Lower shared board: Cult Tracks + Priest Zones | Favor Bank + Pass Tiles | Key Bank */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-start">
                <section aria-label="Cult tracks and priest zones">
                  <CultBoardView />
                </section>

                <div className="flex min-w-0 flex-col gap-2">
                  <section aria-label="Favor tile bank">
                    <FavorBankGrid />
                  </section>
                  <section aria-label="Pass tile bank">
                    <PassTileBankRow />
                  </section>
                </div>

                <aside aria-label="Town key bank" className="shrink-0">
                  <KeyBankGrid />
                </aside>
              </div>
            </div>
          </main>
        </div>
      )}

      {/* Drag ghost & global overlays / native dialogs */}
      <DragGhost />
      <LogOverlay />
      <BookmarkMapOverlay />
      <NotesDialog />
      <EndgameScoreboardDialog />
      <ImportJsonDialog />
      <BookmarkletDialog />
    </div>
  );
}
