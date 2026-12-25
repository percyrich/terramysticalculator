import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createGameOptions,
  createInitialState,
  playerOf,
  type GameState,
  type Move,
} from '@core/index';
import { clearAutosaveJson, loadAutosaveJson, saveAutosaveJson } from '@storage/autosave';
import { DEFAULT_GAME_SETUP_DRAFT } from '@ui/contracts';
import {
  draftToGameOptions,
  getInstruction,
  getOpenFaction,
  getPanelStackOrder,
  getPlayerButtonMode,
  getTopStepAction,
  getTopStepButtonMode,
  HistoryStore,
  InteractionStore,
} from '../index';

function setupToPlaying(store: HistoryStore): void {
  const options = createGameOptions({
    variableTurnOrder: true,
    miniExpansion: false,
    fireAndIce: false,
    landscapes: false,
    fanFactions: false,
  });
  const moves: Move[] = [
    { $type: 'ChooseGame', game: 'TerraMystica', options },
    { $type: 'ChooseMap', map: 'Original' },
    { $type: 'ChooseRoundTile', tile: 0 },
    { $type: 'ChooseRoundTile', tile: 1 },
    { $type: 'ChooseRoundTile', tile: 2 },
    { $type: 'ChooseRoundTile', tile: 3 },
    { $type: 'ChooseRoundTile', tile: 4 },
    { $type: 'ChooseRoundTile', tile: 5 },
    { $type: 'ConfirmRoundTiles' },
    { $type: 'AddPassTile', tile: 0 },
    { $type: 'AddPassTile', tile: 1 },
    { $type: 'AddPassTile', tile: 2 },
    { $type: 'AddPassTile', tile: 3 },
    { $type: 'AddPassTile', tile: 4 },
    { $type: 'ConfirmPassTiles' },
    { $type: 'AddPlayer', faction: 'Halflings' },
    { $type: 'AddPlayer', faction: 'Witches' },
    { $type: 'ConfirmFactions' },
    { $type: 'StartGame' },
  ];
  for (const move of moves) {
    const res = store.dispatch(move);
    expect(res.accepted, `Failed setup move ${move.$type}`).toBe(true);
  }

  // Place starting dwellings for Halflings (Plains) and Witches (Forest)
  while (store.getSnapshot().state.phase === 'PlacingDwellings') {
    const state = store.getSnapshot().state;
    const active = state.activePlayer!;
    const home = active === 'Halflings' ? 'Plains' : 'Forest';
    const dwelling = playerOf(state, active).dwellingBank.find((p) => p !== null)!;
    const hex = state.hexTerrain.findIndex((t, i) => t === home && state.map[i] === null);
    expect(hex).toBeGreaterThanOrEqual(0);
    const res = store.dispatch({ $type: 'PlaceStartingDwelling', dwelling, hex });
    expect(res.accepted).toBe(true);
  }

  // Pick initial pass tiles
  while (store.getSnapshot().state.phase === 'PickingPassTiles') {
    const state = store.getSnapshot().state;
    const active = state.activePlayer!;
    const tile = state.passTileBank.find((t): t is number => t !== null)!;
    const res = store.dispatch({ $type: 'PickPassTile', player: active, tile });
    expect(res.accepted).toBe(true);
  }

  expect(store.getSnapshot().state.phase).toBe('Playing');
}

describe('autosave storage fallback', () => {
  it('falls back gracefully when indexedDB is unavailable', async () => {
    await expect(saveAutosaveJson('{"Format":"tmcalc"}')).resolves.toBeUndefined();
    await expect(loadAutosaveJson()).resolves.toBeNull();
    await expect(clearAutosaveJson()).resolves.toBeUndefined();
  });
});

describe('HistoryStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('wraps Core History for dispatch, undo, redo, side lines, and bookmarks', () => {
    const store = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
    });

    const initial = store.getSnapshot();
    expect(initial.state.phase).toBe('ChoosingGame');
    expect(initial.canUndo).toBe(false);
    expect(initial.canRedo).toBe(false);
    expect(initial.canBookmark).toBe(false); // Session start is already bookmarked
    expect(initial.logEntries).toHaveLength(1);
    expect(initial.logIndex).toBe(0);

    // Refused move records issues and note without advancing timeline
    const refused = store.dispatch({ $type: 'ConfirmRoundTiles' });
    expect(refused.accepted).toBe(false);
    expect(store.getSnapshot().lastIssues.length).toBeGreaterThan(0);
    expect(store.getSnapshot().note).not.toBeNull();
    expect(store.getSnapshot().canUndo).toBe(false);

    // Accepted move advances timeline
    const accepted = store.dispatch({ $type: 'ChooseGame', game: 'TerraMystica' });
    expect(accepted.accepted).toBe(true);
    expect(store.getSnapshot().state.phase).toBe('ChoosingMap');
    expect(store.getSnapshot().canUndo).toBe(true);
    expect(store.getSnapshot().canBookmark).toBe(true);

    // Choose Original map, then undo and branch to Lakes map (side line)
    expect(store.dispatch({ $type: 'ChooseMap', map: 'Original' }).accepted).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().canRedo).toBe(true);
    expect(store.dispatch({ $type: 'ChooseMap', map: 'Lakes' }).accepted).toBe(true);

    // Old branch was auto-bookmarked on the history map
    const mapVertices = store.getSnapshot().historyMap.vertices;
    expect(mapVertices.length).toBeGreaterThanOrEqual(3);

    // Add, rename, jump, and delete bookmark
    const added = store.addBookmark();
    expect(added).not.toBeNull();
    const renamed = store.renameBookmark(added!, 'Lakes choice');
    expect(renamed?.name).toBe('Lakes choice');

    expect(store.undo()).toBe(true);
    expect(store.getSnapshot().state.chosenMap).toBeNull();
    expect(store.jumpToBookmark(renamed!)).toBe(true);
    expect(store.getSnapshot().state.chosenMap).toBe('Lakes');

    expect(store.deleteBookmark(renamed!)).toBe(true);
    expect(store.getSnapshot().canBookmark).toBe(true);

    // Toggle bookmark on current position
    const pos = store.getSnapshot().logEntries[store.getSnapshot().logIndex]!.position;
    expect(store.toggleBookmark(pos)).toBe(true);
    expect(store.getSnapshot().canBookmark).toBe(false);
    expect(store.toggleBookmark(pos)).toBe(true);
    expect(store.getSnapshot().canBookmark).toBe(true);

    store.dispose();
  });

  it('tracks game line divergence and returnToGameLine', () => {
    const store = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
    });

    store.dispatch({ $type: 'ChooseGame', game: 'TerraMystica' });
    store.dispatch({ $type: 'ChooseMap', map: 'Original' });
    store.markGameLine();

    expect(store.getSnapshot().hasGameLine).toBe(true);
    expect(store.getSnapshot().activeLineIsGameLine).toBe(true);
    expect(store.getSnapshot().gameLineStatus?.onLine).toBe(true);

    // Undo and diverge onto a side line
    expect(store.undo()).toBe(true);
    expect(store.dispatch({ $type: 'ChooseMap', map: 'Lakes' }).accepted).toBe(true);
    expect(store.getSnapshot().gameLineStatus?.onLine).toBe(false);
    expect(store.getSnapshot().gameLineStatus?.moves).toBe(1);

    // Return to game line
    expect(store.returnToGameLine()).toBe(true);
    expect(store.getSnapshot().gameLineStatus?.onLine).toBe(true);
    expect(store.getSnapshot().state.phase).toBe('ChoosingMap');

    store.dispose();
  });

  it('debounces autosave by 2 seconds and supports flushAutosave + restoreAutosave', async () => {
    const saveMock = vi.fn<(json: string) => Promise<void>>().mockResolvedValue(undefined);
    let storedJson: string | null = null;
    saveMock.mockImplementation(async (json) => {
      storedJson = json;
    });

    const store = new HistoryStore(createInitialState(), {
      autosaveDelayMs: 2000,
      saveAutosave: saveMock,
      loadAutosave: async () => storedJson,
    });

    store.dispatch({ $type: 'ChooseGame', game: 'TerraMystica' });
    expect(store.getSnapshot().autosaveState).toBe('pending');
    expect(saveMock).not.toHaveBeenCalled();

    // Advance 1s, make another move — timer resets
    vi.advanceTimersByTime(1000);
    store.dispatch({ $type: 'ChooseMap', map: 'Original' });
    vi.advanceTimersByTime(1500);
    expect(saveMock).not.toHaveBeenCalled();

    // Remaining 500ms triggers a single debounced write
    await vi.advanceTimersByTimeAsync(500);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().autosaveState).toBe('saved');
    expect(storedJson).not.toBeNull();

    // Restore into a fresh store
    const restoredStore = new HistoryStore(createInitialState(), {
      saveAutosave: saveMock,
      loadAutosave: async () => storedJson,
    });
    const ok = await restoredStore.restoreAutosave();
    expect(ok).toBe(true);
    expect(restoredStore.getSnapshot().state.chosenMap).toBe('Original');
    expect(restoredStore.getSnapshot().autosaveState).toBe('saved');

    // Error state on failed write
    const failingStore = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockRejectedValue(new Error('QuotaExceededError')),
    });
    failingStore.dispatch({ $type: 'ChooseGame', game: 'TerraMystica' });
    await failingStore.flushAutosave();
    expect(failingStore.getSnapshot().autosaveState).toBe('error');

    store.dispose();
    restoredStore.dispose();
    failingStore.dispose();
  });

  it('auto-clears notes after 5 seconds and supports showPrompt / clearNote', () => {
    const store = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
    });

    store.showNote('Temporary message');
    expect(store.getSnapshot().note).toBe('Temporary message');

    vi.advanceTimersByTime(4999);
    expect(store.getSnapshot().note).toBe('Temporary message');

    vi.advanceTimersByTime(1);
    expect(store.getSnapshot().note).toBeNull();

    store.showPrompt('Click a track');
    expect(store.getSnapshot().prompt).toBe('Click a track');
    store.showPrompt(null);
    expect(store.getSnapshot().prompt).toBeNull();

    store.showNote('Manual clear');
    store.clearNote();
    expect(store.getSnapshot().note).toBeNull();

    store.dispose();
  });

  it('exports and loads .tmcalc saves, custom maps, and imports JSON', async () => {
    const store = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
    });
    setupToPlaying(store);

    const saveJson = store.exportSaveJson();
    const other = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
    });

    const loadRes = other.loadSaveJson(saveJson);
    expect(loadRes.ok).toBe(true);
    expect(loadRes.error).toBeNull();
    expect(other.getSnapshot().state.phase).toBe('Playing');
    expect(other.getSnapshot().state.players).toHaveLength(2);

    // importGameJson recognizes .tmcalc saves directly
    const importSaveRes = await other.importGameJson(saveJson);
    expect(importSaveRes.ok).toBe(true);
    expect(importSaveRes.outcome).toBeNull();

    // importGameJson rejects non-game JSON cleanly
    const badImport = await other.importGameJson('{"hello":"world"}');
    expect(badImport.ok).toBe(false);
    expect(badImport.error).not.toBeNull();

    // importGameJson converts a Snellman export JSON and marks the game line
    const minimalSnellman = JSON.stringify({
      format: 'tm-snellman-export',
      version: 1,
      game: 'test-game',
      ledger: [
        {
          faction: 'halflings',
          comment: 'setup',
          commands: 'setup halflings',
        },
      ],
      factions: { halflings: { player: 'Alice' } },
      options: {},
    });
    const snellmanImport = await other.importGameJson(minimalSnellman);
    expect(snellmanImport.outcome).not.toBeNull();
    if (snellmanImport.ok) {
      expect(other.getSnapshot().hasGameLine).toBe(true);
    }

    // Active file handle tracking resets on reset()
    const fakeHandle = {
      name: 'match.tmcalc',
      getFile: vi.fn(),
      createWritable: vi.fn(),
    };
    other.setActiveFileHandle(fakeHandle);
    expect(other.getSnapshot().hasFileHandle).toBe(true);
    expect(other.getSnapshot().activeFileName).toBe('match.tmcalc');
    expect(other.getActiveFileHandle()).toBe(fakeHandle);
    other.reset();
    expect(other.getSnapshot().hasFileHandle).toBe(false);
    expect(other.getSnapshot().activeFileName).toBeNull();

    // Custom map export/load round-trip
    const mapJson = store.exportCustomMapJson('MyMap');
    const mapLoaded = store.loadCustomMapJson(mapJson);
    expect(mapLoaded.error).toBeNull();
    expect(mapLoaded.map).not.toBeNull();

    // Game stats computation
    const stats = store.computeGameStats();
    expect(stats.factions).toEqual(['Halflings', 'Witches']);
    expect(stats.victoryPoints.rows.length).toBeGreaterThan(0);

    store.dispose();
    other.dispose();
  });
});

describe('instructions and button modes', () => {
  it('produces exact instructions and step actions across setup, play, and endgame', () => {
    const store = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
    });

    // ChoosingGame
    const s0 = store.getSnapshot().state;
    expect(getInstruction(s0, DEFAULT_GAME_SETUP_DRAFT)).toBe(
      'Click confirm to start with these options',
    );
    expect(getInstruction(s0, { ...DEFAULT_GAME_SETUP_DRAFT, gameSelected: false })).toBe(
      'Choose a game',
    );
    expect(getTopStepButtonMode(s0, DEFAULT_GAME_SETUP_DRAFT, false)).toBe('confirm');
    expect(getTopStepAction(s0, DEFAULT_GAME_SETUP_DRAFT)).toEqual({
      $type: 'ChooseGame',
      game: 'TerraMystica',
      options: draftToGameOptions(DEFAULT_GAME_SETUP_DRAFT),
    });

    // Advance to Playing
    setupToPlaying(store);
    const playing = store.getSnapshot().state;
    expect(getInstruction(playing)).toBe('Round 1 of 6: Take an action (or click pass tile)');
    expect(getOpenFaction(playing)).toBe('Halflings');
    expect(getPanelStackOrder(playing)).toEqual(['Halflings', 'Witches']);
    expect(getPlayerButtonMode(playing, 'Halflings', false)).toBe('blank');
    expect(getPlayerButtonMode(playing, 'Halflings', true)).toBe('waiting');
    expect(getPlayerButtonMode(playing, 'Witches', false)).toBe('hidden');
    expect(getTopStepButtonMode(playing, DEFAULT_GAME_SETUP_DRAFT, false)).toBe('blank');
    expect(getTopStepAction(playing, DEFAULT_GAME_SETUP_DRAFT)).toBeNull();

    // Pass as Halflings -> EndTurn becomes available
    const passTile = playing.passTileBank.find((t): t is number => t !== null)!;
    expect(store.dispatch({ $type: 'Pass', player: 'Halflings', passTile }).accepted).toBe(true);
    const afterPass = store.getSnapshot().state;
    expect(getInstruction(afterPass)).toBe('Click confirm to end turn');
    expect(getPlayerButtonMode(afterPass, 'Halflings', false)).toBe('confirm');
    expect(getTopStepButtonMode(afterPass, DEFAULT_GAME_SETUP_DRAFT, false)).toBe('confirm');
    expect(getTopStepAction(afterPass, DEFAULT_GAME_SETUP_DRAFT)).toEqual({
      $type: 'EndTurn',
      player: 'Halflings',
    });

    // Finished state instructions (single winner & tie)
    const finishedSingle: GameState = {
      ...playing,
      phase: 'Finished',
      activePlayer: null,
      winners: ['Halflings'],
    };
    expect(getInstruction(finishedSingle)).toBe('Game over. The Halflings win!');
    expect(getTopStepButtonMode(finishedSingle, DEFAULT_GAME_SETUP_DRAFT, false)).toBe('confirm');
    expect(getTopStepButtonMode(finishedSingle, DEFAULT_GAME_SETUP_DRAFT, true)).toBe('waiting');
    expect(getTopStepAction(finishedSingle, DEFAULT_GAME_SETUP_DRAFT)).toBe('openEndgame');

    const finishedTie: GameState = {
      ...finishedSingle,
      winners: ['Halflings', 'Witches'],
    };
    expect(getInstruction(finishedTie)).toBe(
      'Game over. Tie between the Halflings and the Witches.',
    );

    store.dispose();
  });
});

describe('InteractionStore', () => {
  it('manages selection, pointer drag threshold, hex menus, overlays, and clearTransient', () => {
    const store = new InteractionStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.select({ kind: 'bridge', faction: 'Engineers' });
    expect(store.getSnapshot().selection).toEqual({ kind: 'bridge', faction: 'Engineers' });

    store.startDrag({
      target: { kind: 'worker', faction: 'Halflings' },
      pointerId: 1,
      startX: 100,
      startY: 100,
      x: 100,
      y: 100,
      isDragging: false,
    });
    store.moveDrag(103, 102);
    expect(store.getSnapshot().drag?.isDragging).toBe(false);

    store.moveDrag(110, 100);
    expect(store.getSnapshot().drag?.isDragging).toBe(true);

    store.openHexMenu(14, 'transform');
    expect(store.getSnapshot().pendingHexMenu).toEqual({ hex: 14, kind: 'transform' });

    store.inspectFaction('Witches');
    store.setPriestZonesExpanded(true);
    store.openBookmarklet('snellman');
    expect(store.getSnapshot().activeOverlay).toBe('bookmarklet');
    expect(store.getSnapshot().bookmarkletKind).toBe('snellman');

    store.updateSetupDraft({ fireAndIce: true, landscapes: true });
    expect(store.getSnapshot().setupDraft.fireAndIce).toBe(true);
    expect(store.getSnapshot().setupDraft.landscapes).toBe(true);

    store.setMobileTab('players');
    store.setEndgameDismissed(true);

    // clearTransient clears selection, drag, and hex menu while keeping overlays/draft/tab
    store.clearTransient();
    expect(store.getSnapshot().selection).toBeNull();
    expect(store.getSnapshot().drag).toBeNull();
    expect(store.getSnapshot().pendingHexMenu).toBeNull();
    expect(store.getSnapshot().inspectedFaction).toBe('Witches');
    expect(store.getSnapshot().mobileTab).toBe('players');

    store.reset();
    expect(store.getSnapshot().activeOverlay).toBe('none');
    expect(store.getSnapshot().mobileTab).toBe('board');
    expect(listener).toHaveBeenCalled();

    unsubscribe();
  });
});
