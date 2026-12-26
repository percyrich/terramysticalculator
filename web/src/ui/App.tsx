import { lazy, Suspense, useEffect, useRef } from 'react';
import { findPlayer, hasOffer, isInGame, LandscapeOffer, type Faction } from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  useHistoryStore,
  useInteractionStore,
} from '@store/index';
import { animAnchorMapArea } from '@ui/anim-anchors';
import {
  GatheringLightLayer,
  useBoardFeedback,
  usePieceSlides,
  useSetupChoreography,
} from '@ui/animations';
import {
  ColorWheelOverlay,
  CultBoardView,
  DragGhost,
  HexMapView,
  type ColorWheelMode,
} from '@ui/board';
import { GlobalFileDropHandler, PwaUpdateBanner, SharedGameBanner, TopPanelBar } from '@ui/chrome';
import { PlayerStackView } from '@ui/panels';
import { FactionSelectScreen } from '@ui/setup/FactionSelectScreen';
import { GameSelectScreen } from '@ui/setup/GameSelectScreen';
import { PassTileSelectScreen } from '@ui/setup/PassTileSelectScreen';
import { RoundTileSelectScreen } from '@ui/setup/RoundTileSelectScreen';
import {
  FavorBankGrid,
  KeyBankGrid,
  PassTileBankRow,
  PowerActionsRow,
  RoundTilesColumn,
} from '@ui/tiles';

const MapSelectScreen = lazy(() =>
  import('@ui/setup/MapSelectScreen').then((m) => ({ default: m.MapSelectScreen })),
);
const ImportJsonDialog = lazy(() =>
  import('@ui/overlays/ImportJsonDialog').then((m) => ({ default: m.ImportJsonDialog })),
);
const EndgameScoreboardDialog = lazy(() =>
  import('@ui/overlays/EndgameScoreboardDialog').then((m) => ({
    default: m.EndgameScoreboardDialog,
  })),
);
const BookmarkMapOverlay = lazy(() =>
  import('@ui/overlays/BookmarkMapOverlay').then((m) => ({ default: m.BookmarkMapOverlay })),
);
const LogOverlay = lazy(() =>
  import('@ui/overlays/LogOverlay').then((m) => ({ default: m.LogOverlay })),
);
const NotesDialog = lazy(() =>
  import('@ui/overlays/NotesDialog').then((m) => ({ default: m.NotesDialog })),
);
const BookmarkletDialog = lazy(() =>
  import('@ui/overlays/BookmarkletDialog').then((m) => ({ default: m.BookmarkletDialog })),
);
const ChartsOverlay = lazy(() =>
  import('@ui/overlays/ChartsOverlay').then((m) => ({ default: m.ChartsOverlay })),
);
const ShareLinkDialog = lazy(() =>
  import('@ui/overlays/ShareLinkDialog').then((m) => ({ default: m.ShareLinkDialog })),
);

export function App() {
  const history = useHistoryStore(defaultHistoryStore);
  const interaction = useInteractionStore(defaultInteractionStore);
  const { state } = history;
  const prevPhaseRef = useRef(state.phase);
  const prevRevisionRef = useRef(history.revision);
  const isDragging = interaction.drag?.isDragging === true;

  // Smooth FLIP slides for moved pieces and bridges, setup tile-flight & screen fades,
  // plus power bowl / cult track / town burst feedback and optional tabletop audio cues.
  usePieceSlides();
  useSetupChoreography();
  useBoardFeedback();

  // Restore shared `#g=...` hash link (takes precedence over IndexedDB autosave without
  // overwriting it until a new move is made), or restore IndexedDB autosave unless `?fresh=1`.
  useEffect(() => {
    let cancelled = false;

    const loadSharedHash = async (hash: string): Promise<boolean> => {
      if (!hash.startsWith('#g=')) return false;
      try {
        const { decodeShareHash } = await import('@storage/share-link');
        const decoded = await decodeShareHash(hash);
        if (cancelled) return true;
        if (!decoded.ok || decoded.historyData === null) {
          defaultHistoryStore.showNote(decoded.error ?? 'Could not decode shared game link.');
          return true;
        }
        const outcome = defaultHistoryStore.loadHistoryData(decoded.historyData, {
          skipAutosave: true,
          sharedGame: true,
        });
        defaultInteractionStore.clearTransient();
        if (!outcome.warning) {
          defaultHistoryStore.showNote('Loaded shared game from link.');
        }
        return true;
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          defaultHistoryStore.showNote(`Could not decode shared game link: ${msg}`);
        }
        return true;
      }
    };

    void (async () => {
      if (window.location.hash.startsWith('#g=')) {
        await loadSharedHash(window.location.hash);
        return;
      }
      const params = new URLSearchParams(window.location.search);
      if (params.get('fresh') === '1') return;
      await defaultHistoryStore.restoreAutosave();
    })();

    const onHashChange = () => {
      if (window.location.hash.startsWith('#g=')) {
        void loadSharedHash(window.location.hash);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // Prevent iOS Safari rubber-band scrolling ONLY while a piece drag is actively in progress.
  useEffect(() => {
    if (!isDragging) return;
    const rootEl = document.documentElement;
    rootEl.classList.add('tm-dragging-active');
    const preventTouchScroll = (event: TouchEvent) => {
      if (event.cancelable) {
        event.preventDefault();
      }
    };
    window.addEventListener('touchmove', preventTouchScroll, { passive: false });
    return () => {
      rootEl.classList.remove('tm-dragging-active');
      window.removeEventListener('touchmove', preventTouchScroll);
    };
  }, [isDragging]);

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

  // Panel terrain wheel overlay (Geologists rocks, Shapeshifters shift, Riverwalkers unlock)
  const panelWheel: { readonly faction: Faction; readonly mode: ColorWheelMode } | null = (() => {
    if (!showPlayerPanels || interaction.pendingHexMenu !== null) return null;

    if (interaction.lookWheelFaction !== null && isInGame(state, interaction.lookWheelFaction)) {
      const f = interaction.lookWheelFaction;
      const mode: ColorWheelMode =
        f === 'Geologists'
          ? 'geologistsRock'
          : f === 'Shapeshifters'
            ? 'shapeshift'
            : 'riverwalkersUnlock';
      return { faction: f, mode };
    }

    if (state.phase === 'Playing' || state.phase === 'RoundEndSpades') {
      const riverwalkers = findPlayer(state, 'Riverwalkers');
      if (riverwalkers && riverwalkers.priestChoicesOwed > 0 && state.treasuryOffer === null) {
        return { faction: 'Riverwalkers', mode: 'riverwalkersUnlock' };
      }

      const active = state.activePlayer ? findPlayer(state, state.activePlayer) : undefined;
      if (active) {
        if (
          active.faction === 'Geologists' &&
          (active.rockMovesOwed > 0 ||
            (interaction.selection?.kind === 'bonus' &&
              interaction.selection.faction === 'Geologists' &&
              interaction.selection.bonus.action === 'MoveRock'))
        ) {
          return { faction: 'Geologists', mode: 'geologistsRock' };
        }

        if (
          active.faction === 'Shapeshifters' &&
          (hasOffer(active.landscapeOffers, LandscapeOffer.Shapeshift) ||
            (interaction.selection?.kind === 'bonus' &&
              interaction.selection.faction === 'Shapeshifters' &&
              interaction.selection.bonus.action === 'Shapeshift'))
        ) {
          return { faction: 'Shapeshifters', mode: 'shapeshift' };
        }
      }
    }

    return null;
  })();

  const handleClosePanelWheel = () => {
    defaultInteractionStore.setLookWheelFaction(null);
    defaultInteractionStore.setShapeshiftTarget(null);
    if (
      interaction.selection?.kind === 'bonus' &&
      (interaction.selection.bonus.action === 'Shapeshift' ||
        interaction.selection.bonus.action === 'MoveRock')
    ) {
      defaultInteractionStore.clearSelection();
    }
  };

  return (
    <div
      className={`tm-safe-shell flex min-h-dvh flex-col bg-(--tm-bg) text-(--tm-text) ${
        isDragging ? 'tm-dragging-active' : ''
      }`}
    >
      {/* Full-screen setup phases (ChoosingGame / ChoosingMap): TopPanel centered over setup */}
      {isFullScreenSetup ? (
        <div className="mx-auto flex w-full max-w-[1920px] min-w-0 flex-1 flex-col gap-3">
          <SharedGameBanner />
          <header className="mx-auto w-full max-w-[1040px]">
            <TopPanelBar />
          </header>
          <main className="flex min-w-0 flex-1 flex-col items-center justify-center py-2">
            {state.phase === 'ChoosingGame' ? (
              <GameSelectScreen />
            ) : (
              <Suspense fallback={null}>
                <MapSelectScreen />
              </Suspense>
            )}
          </main>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-[1920px] min-w-0 flex-1 flex-col gap-2">
          <SharedGameBanner />
          {/* Sticky mobile switcher for narrow iPhone screens */}
          {showPlayerPanels && (
            <nav
              aria-label="Workspace view"
              className="tm-mobile-nav sticky top-0 z-20 flex items-center gap-1.5 bg-(--tm-bg)/95 py-1 backdrop-blur-xs min-[861px]:hidden"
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
          <main className="tm-workspace-grid min-w-0 flex-1">
            {/* LEFT COLUMN: Setup pickers or Player Panel stack */}
            <div
              className={
                showPlayerPanels && interaction.mobileTab === 'board'
                  ? 'hidden min-w-0 min-[861px]:block'
                  : 'block min-w-0'
              }
            >
              {renderLeftColumn()}
            </div>

            {/* RIGHT COLUMN: TopPanel over Map + Round Tiles + Power Actions + Cults + Banks */}
            <div
              className={
                showPlayerPanels && interaction.mobileTab === 'players'
                  ? 'hidden min-w-0 flex-col gap-2 min-[861px]:flex'
                  : 'flex min-w-0 flex-col gap-2'
              }
            >
              <header>
                <TopPanelBar />
              </header>

              {/* CSS Grid board layout: side-by-side map + vertical rounds in landscape;
                  full-width map + wrapped horizontal rounds below in portrait. */}
              <div className="tm-board-layout">
                <section
                  aria-label="Game map"
                  data-anim-anchor={animAnchorMapArea()}
                  className="tm-board-map"
                >
                  <HexMapView />
                </section>

                <aside aria-label="Round tiles" className="tm-board-rounds shrink-0">
                  <RoundTilesColumn />
                </aside>

                <section aria-label="Power actions" className="tm-board-power">
                  <PowerActionsRow />
                </section>

                {/* Lower shared board: Cult Tracks + Priest Zones | Favor Bank + Pass Tiles | Key Bank */}
                <div className="tm-board-banks grid grid-cols-1 gap-2 2xl:grid-cols-[auto_minmax(0,1fr)_auto] 2xl:items-start">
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
            </div>
          </main>
        </div>
      )}

      {/* Global file drag-and-drop, PWA update prompt, gathering light animations, terrain wheel, drag ghost & lazy overlays */}
      <GlobalFileDropHandler />
      <PwaUpdateBanner />
      <GatheringLightLayer />
      {panelWheel && (
        <ColorWheelOverlay
          mode={panelWheel.mode}
          faction={panelWheel.faction}
          onClose={handleClosePanelWheel}
        />
      )}
      <DragGhost />
      <Suspense fallback={null}>
        {interaction.activeOverlay === 'log' && <LogOverlay />}
        {interaction.activeOverlay === 'map' && <BookmarkMapOverlay />}
        {interaction.activeOverlay === 'notes' && <NotesDialog />}
        {interaction.activeOverlay === 'endgame' && <EndgameScoreboardDialog />}
        {interaction.activeOverlay === 'import' && <ImportJsonDialog />}
        {interaction.activeOverlay === 'bookmarklet' && <BookmarkletDialog />}
        {interaction.activeOverlay === 'charts' && <ChartsOverlay />}
        {interaction.activeOverlay === 'share' && <ShareLinkDialog />}
      </Suspense>
    </div>
  );
}
