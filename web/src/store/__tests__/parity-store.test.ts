import { describe, expect, it, vi } from 'vitest';
import {
  createGameOptions,
  createInitialState,
  createPiece,
  customLayout,
  LandscapeOffer,
  layoutHexCount,
  mapById,
  playerOf,
  withPlayer,
  type GameState,
  type Move,
} from '@core/index';
import { inFlightKey } from '@ui/anim-anchors';
import { DEFAULT_GAME_SETUP_DRAFT } from '@ui/contracts';
import {
  getInstruction,
  getOpenFaction,
  getPlayerButtonMode,
  getTopStepAction,
  getTopStepButtonMode,
  HistoryStore,
  InteractionStore,
} from '../index';

function createBasePlayingState(
  factions: readonly (
    'Nomads' | 'Witches' | 'Treasurers' | 'KingdomOfEmber' | 'Changelings' | 'Halflings'
  )[],
  optionOverrides: Parameters<typeof createGameOptions>[0] = {},
): GameState {
  const store = new HistoryStore(createInitialState(), {
    saveAutosave: vi.fn().mockResolvedValue(undefined),
  });
  const options = createGameOptions({
    variableTurnOrder: true,
    ...optionOverrides,
  });

  const setupMoves: Move[] = [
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
    ...factions.map((faction): Move => ({
      $type: 'AddPlayer',
      faction,
      landscapeIdea:
        options.fanFactionLandscapes && (faction === 'Treasurers' || faction === 'KingdomOfEmber')
          ? 1
          : undefined,
    })),
    { $type: 'ConfirmFactions' },
  ];

  for (const move of setupMoves) {
    const res = store.dispatch(move);
    expect(res.accepted, `Setup move ${move.$type} failed`).toBe(true);
  }

  while (store.getSnapshot().state.phase === 'ChoosingSpecialTerrain') {
    const s = store.getSnapshot().state;
    if (s.players.some((p) => p.faction === 'Changelings' && p.terrainB === null)) {
      const res = store.dispatch({
        $type: 'ChooseChangelingTerrains',
        player: 'Changelings',
        b: 'Desert',
        c: 'Plains',
      });
      expect(res.accepted).toBe(true);
    } else {
      const volcano = s.players.find((p) => p.startingTerrain === null)!;
      const res = store.dispatch({
        $type: 'ChooseStartingTerrain',
        player: volcano.faction,
        terrain: 'Desert',
      });
      expect(res.accepted).toBe(true);
    }
  }

  if (store.getSnapshot().state.phase === 'SettingStartingVictoryPoints') {
    expect(store.dispatch({ $type: 'StartGame' }).accepted).toBe(true);
  }

  while (store.getSnapshot().state.phase === 'PlacingDwellings') {
    const s = store.getSnapshot().state;
    const active = s.activePlayer!;
    const player = playerOf(s, active);
    const dwelling = player.dwellingBank.find((p) => p !== null)!;
    const hex = s.hexTerrain.findIndex(
      (_, i) =>
        s.map[i] === null &&
        store.dispatch({ $type: 'PlaceStartingDwelling', dwelling, hex: i }).accepted,
    );
    expect(hex).toBeGreaterThanOrEqual(0);
  }

  while (store.getSnapshot().state.phase === 'PickingPassTiles') {
    const s = store.getSnapshot().state;
    const active = s.activePlayer!;
    const tile = s.passTileBank.find((t): t is number => t !== null)!;
    expect(store.dispatch({ $type: 'PickPassTile', player: active, tile }).accepted).toBe(true);
  }

  const finalState = store.getSnapshot().state;
  store.dispose();
  return finalState;
}

describe('HistoryStore.lastTransition', () => {
  it('records dispatch, undo, redo, jump, load, and reset transitions accurately', async () => {
    let savedJson: string | null = null;
    const store = new HistoryStore(createInitialState(), {
      saveAutosave: async (json) => {
        savedJson = json;
      },
      loadAutosave: async () => savedJson,
    });

    expect(store.getSnapshot().lastTransition).toBeNull();

    // Dispatch accepted move
    const move1: Move = { $type: 'ChooseGame', game: 'TerraMystica' };
    expect(store.dispatch(move1).accepted).toBe(true);
    const t1 = store.getSnapshot().lastTransition;
    expect(t1).not.toBeNull();
    expect(t1?.kind).toBe('dispatch');
    expect(t1?.before.phase).toBe('ChoosingGame');
    expect(t1?.after.phase).toBe('ChoosingMap');
    expect(t1?.move).toEqual(move1);
    expect(t1?.revision).toBe(store.getSnapshot().revision);

    // Rejected move does not overwrite lastTransition
    const refused = store.dispatch({ $type: 'ConfirmRoundTiles' });
    expect(refused.accepted).toBe(false);
    expect(store.getSnapshot().lastTransition).toBe(t1);

    // Dispatch second move & bookmark
    const move2: Move = { $type: 'ChooseMap', map: 'Original' };
    expect(store.dispatch(move2).accepted).toBe(true);
    const bookmark = store.addBookmark();
    expect(bookmark).not.toBeNull();
    store.markGameLine();

    // Undo records 'undo' with undone move
    expect(store.undo()).toBe(true);
    const tUndo = store.getSnapshot().lastTransition;
    expect(tUndo?.kind).toBe('undo');
    expect(tUndo?.before.chosenMap).toBe('Original');
    expect(tUndo?.after.chosenMap).toBeNull();
    expect(tUndo?.move).toEqual(move2);

    // Redo records 'redo' with redone move
    expect(store.redo()).toBe(true);
    const tRedo = store.getSnapshot().lastTransition;
    expect(tRedo?.kind).toBe('redo');
    expect(tRedo?.before.chosenMap).toBeNull();
    expect(tRedo?.after.chosenMap).toBe('Original');
    expect(tRedo?.move).toEqual(move2);

    // Jump via jumpToPosition & jumpToBookmark & returnToGameLine
    expect(store.jumpToPosition(0)).toBe(true);
    expect(store.getSnapshot().lastTransition?.kind).toBe('jump');
    expect(store.getSnapshot().lastTransition?.move).toBeNull();
    expect(store.getSnapshot().lastTransition?.events).toEqual([]);

    expect(store.jumpToBookmark(bookmark!)).toBe(true);
    expect(store.getSnapshot().lastTransition?.kind).toBe('jump');
    expect(store.getSnapshot().state.chosenMap).toBe('Original');

    // Diverge and returnToGameLine
    expect(store.undo()).toBe(true);
    expect(store.dispatch({ $type: 'ChooseMap', map: 'Lakes' }).accepted).toBe(true);
    expect(store.returnToGameLine()).toBe(true);
    expect(store.getSnapshot().lastTransition?.kind).toBe('jump');

    // Save & loadSaveJson + restoreAutosave record 'load'
    const exported = store.exportSaveJson();
    await store.flushAutosave();

    const other = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
      loadAutosave: async () => savedJson,
    });
    expect(other.loadSaveJson(exported).ok).toBe(true);
    expect(other.getSnapshot().lastTransition?.kind).toBe('load');

    other.reset();
    expect(other.getSnapshot().lastTransition?.kind).toBe('reset');
    expect(other.getSnapshot().state.phase).toBe('ChoosingGame');

    expect(await other.restoreAutosave()).toBe(true);
    expect(other.getSnapshot().lastTransition?.kind).toBe('load');

    store.dispose();
    other.dispose();
  });
});

describe('InteractionStore parity features', () => {
  it('supports custom map editor paint, shape, undo, redo, and replace', () => {
    const store = new InteractionStore();
    expect(store.getSnapshot().customMapEditor.open).toBe(false);

    store.openCustomMapEditor();
    expect(store.getSnapshot().customMapEditor.open).toBe(true);
    const initialHex0 = store.getSnapshot().customMapEditor.terrains[0]!;
    const initialHex1 = store.getSnapshot().customMapEditor.terrains[1]!;

    // Single brush stroke: first hex pushes undo, second hex does not
    const paint0 = initialHex0 === 'River' ? 'Desert' : 'River';
    const paint1 = initialHex1 === 'River' ? 'Forest' : 'River';
    store.paintCustomMapHex(0, paint0, true);
    store.paintCustomMapHex(1, paint1, false);
    expect(store.getSnapshot().customMapEditor.terrains[0]).toBe(paint0);
    expect(store.getSnapshot().customMapEditor.terrains[1]).toBe(paint1);
    expect(store.getSnapshot().customMapEditor.undoStack).toHaveLength(1);
    expect(store.getSnapshot().customMapEditor.redoStack).toHaveLength(0);

    // Undo reverts whole stroke
    expect(store.undoCustomMap()).toBe(true);
    expect(store.getSnapshot().customMapEditor.terrains[0]).toBe(initialHex0);
    expect(store.getSnapshot().customMapEditor.terrains[1]).toBe(initialHex1);
    expect(store.getSnapshot().customMapEditor.undoStack).toHaveLength(0);
    expect(store.getSnapshot().customMapEditor.redoStack).toHaveLength(1);

    // Redo restores stroke
    expect(store.redoCustomMap()).toBe(true);
    expect(store.getSnapshot().customMapEditor.terrains[0]).toBe(paint0);
    expect(store.getSnapshot().customMapEditor.terrains[1]).toBe(paint1);

    // Change shape to FourteenTop (135 hexes) and undo back
    store.setCustomMapShape('FourteenTop');
    expect(store.getSnapshot().customMapEditor.shape).toBe('FourteenTop');
    expect(store.getSnapshot().customMapEditor.terrains).toHaveLength(
      layoutHexCount(customLayout('FourteenTop')),
    );
    expect(store.undoCustomMap()).toBe(true);
    expect(store.getSnapshot().customMapEditor.shape).toBe('ThirteenTop');
    expect(store.getSnapshot().customMapEditor.terrains).toHaveLength(
      layoutHexCount(customLayout('ThirteenTop')),
    );

    // Replace custom map with fileName & pushUndo
    const originalTerrains = mapById('Original').hexTerrain;
    store.replaceCustomMap('TwelveTop', originalTerrains, {
      open: true,
      fileName: 'arena.tmmap',
      pushUndo: true,
    });
    expect(store.getSnapshot().customMapEditor.shape).toBe('TwelveTop');
    expect(store.getSnapshot().customMapEditor.fileName).toBe('arena.tmmap');
    expect(store.getSnapshot().customMapEditor.undoStack.length).toBeGreaterThanOrEqual(1);

    store.closeCustomMapEditor();
    expect(store.getSnapshot().customMapEditor.open).toBe(false);
    // Undo/redo return false while closed
    expect(store.undoCustomMap()).toBe(false);
    expect(store.redoCustomMap()).toBe(false);
  });

  it('tracks two-sided landscape flips, fan-faction multi-step states, clearTransient, and inFlightResources', () => {
    const store = new InteractionStore();

    // Two-sided landscape flip
    expect(store.landscapeSideFor('Witches')).toBe('A');
    expect(store.flipLandscapeSide('Witches')).toBe('B');
    expect(store.landscapeSideFor('Witches')).toBe('B');
    expect(store.flipLandscapeSide('Witches')).toBe('A');
    store.setLandscapeSide('Witches', 'B');
    expect(store.landscapeSideFor('Witches')).toBe('B');

    // Fan-faction multi-step states
    store.setLookWheelFaction('Geologists');
    store.setShapeshiftTarget('Desert');
    store.setChangelingB('Forest');
    store.setChangelingReturnChoice({
      hex: 12,
      building: createPiece('Changelings', 'TradingPost', 0),
    });
    store.setDjinniSwap(true, 'Fire');
    expect(store.getSnapshot().djinniSwap).toEqual({ active: true, firstTrack: 'Fire' });
    store.setGoblinsChoosing(true);
    expect(store.getSnapshot().goblinsChoosing).toBe(true);
    expect(store.getSnapshot().djinniSwap).toEqual({ active: false, firstTrack: null });
    store.setArchitectsBridgeMoving({ hexA: 1, hexB: 2, owner: 'Architects' });
    store.setConspiratorsSwapReturn(3);
    store.setWyrmRiverFirst(14);
    store.setChashPowerAction(2);
    store.setEmberFlow({ from: 5, path: [6, 7], bridging: false, bridge: null });
    store.setSafeEditorOpen(true);
    store.setSafeTakeOut({ coins: 2, workers: 1 });
    store.openLandscapePicker('KingdomOfEmber');
    store.setWitchesTownStepsChosen(true);

    // clearTransient resets ephemeral multi-step states while preserving persistent ones
    store.clearTransient();
    const afterClear = store.getSnapshot();
    expect(afterClear.shapeshiftTarget).toBeNull();
    expect(afterClear.changelingReturnChoice).toBeNull();
    expect(afterClear.djinniSwap).toEqual({ active: false, firstTrack: null });
    expect(afterClear.goblinsChoosing).toBe(false);
    expect(afterClear.architectsBridgeMoving).toBeNull();
    expect(afterClear.conspiratorsSwapReturn).toBeNull();
    expect(afterClear.wyrmRiverFirst).toBeNull();
    expect(afterClear.emberFlow).toBeNull();
    expect(afterClear.landscapePickerFaction).toBeNull();
    expect(afterClear.witchesTownStepsChosen).toBe(false);
    // Persistent across transient clears
    expect(afterClear.landscapeSidesShown.Witches).toBe('B');
    expect(afterClear.safeEditorOpen).toBe(true);
    expect(afterClear.changelingB).toBe('Forest');
    expect(afterClear.lookWheelFaction).toBe('Geologists');

    // inFlightResources adjust & clear
    const key = inFlightKey('Witches', 'coin');
    store.adjustInFlight('Witches', 'coin', 0);
    expect(store.getSnapshot().inFlightResources[key]).toBeUndefined();
    store.adjustInFlight('Witches', 'coin', 3);
    expect(store.getSnapshot().inFlightResources[key]).toBe(3);
    store.adjustInFlight('Witches', 'coin', -3);
    expect(store.getSnapshot().inFlightResources[key]).toBeUndefined();
    store.adjustInFlight('Witches', 'worker', 2);
    store.clearInFlight();
    expect(store.getSnapshot().inFlightResources).toEqual({});

    // advanceSetupIssueIndex cycles modulo total
    expect(store.advanceSetupIssueIndex(3)).toBe(0);
    expect(store.advanceSetupIssueIndex(3)).toBe(1);
    expect(store.advanceSetupIssueIndex(3)).toBe(2);
    expect(store.advanceSetupIssueIndex(3)).toBe(0);
    expect(store.advanceSetupIssueIndex(0)).toBe(0);
    expect(store.getSnapshot().setupIssueIndex).toBe(0);
  });
});

describe('instructions.ts parity for Custom Map, Fan Factions, Landscapes, Calculator, and Setup', () => {
  it('returns custom map editor instructions for ready and shortfall maps', () => {
    const store = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
    });
    store.dispatch({ $type: 'ChooseGame', game: 'TerraMystica' });
    const choosingMapState = store.getSnapshot().state;

    const interaction = new InteractionStore();
    interaction.openCustomMapEditor();
    expect(
      getInstruction(choosingMapState, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('ready: click Proceed');

    // Replace with all Rivers -> shortfall reported
    const allRiver = Array.from({ length: 113 }, () => 'River' as const);
    interaction.replaceCustomMap('ThirteenTop', allRiver, { open: true });
    expect(
      getInstruction(choosingMapState, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('still needed:');

    store.dispose();
  });

  it('returns Changelings B/C, Ember flow, Witches town steps, and SafeTakeOut instructions & button modes', () => {
    // 1. Changelings B/C in ChoosingSpecialTerrain
    const changelingsStore = new HistoryStore(createInitialState(), {
      saveAutosave: vi.fn().mockResolvedValue(undefined),
    });
    const fanFiOptions = createGameOptions({
      fireAndIce: true,
      fanFactions: true,
      landscapes: true,
      fanFactionLandscapes: true,
    });
    const preSpecialMoves: Move[] = [
      { $type: 'ChooseGame', game: 'TerraMystica', options: fanFiOptions },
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
      { $type: 'AddPlayer', faction: 'Changelings' },
      { $type: 'ChooseStartingTerrain', player: 'Changelings', terrain: 'Swamp' },
      { $type: 'AddPlayer', faction: 'Witches' },
      { $type: 'ConfirmFactions' },
    ];
    for (const m of preSpecialMoves) {
      const res = changelingsStore.dispatch(m);
      expect(
        res.accepted,
        `Move ${m.$type} failed: ${res.issues.map((i) => i.message).join('; ')}`,
      ).toBe(true);
    }
    const specialState = changelingsStore.getSnapshot().state;
    expect(specialState.phase).toBe('ChoosingSpecialTerrain');

    const interaction = new InteractionStore();
    expect(
      getInstruction(specialState, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('choose their B and C terrains: click B on the wheel');
    interaction.setChangelingB('Desert');
    expect(
      getInstruction(specialState, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('choose their C terrain: click it on the wheel (Desert again to unchoose)');
    changelingsStore.dispose();

    // 2. Ember flow instruction & button mode
    const emberPlaying = createBasePlayingState(['KingdomOfEmber', 'Witches'], {
      fanFactions: true,
    });
    interaction.reset();
    interaction.setEmberFlow({ from: 10, path: [11], bridging: false, bridge: null });
    expect(
      getInstruction(emberPlaying, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain("lava's path");
    expect(
      getPlayerButtonMode(emberPlaying, 'KingdomOfEmber', false, interaction.getSnapshot()),
    ).toBe('confirm');

    interaction.setEmberFlow({ from: 10, path: [11], bridging: true, bridge: null });
    expect(
      getInstruction(emberPlaying, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('free bridge');

    // 3. Witches town bonus instruction
    const witchesPlaying = createBasePlayingState(['Witches', 'Nomads'], {
      landscapes: true,
    });
    const witchesWithTown = withPlayer(witchesPlaying, {
      ...playerOf(witchesPlaying, 'Witches'),
      witchesTownBonusHex: 12,
    });
    interaction.reset();
    expect(
      getInstruction(witchesWithTown, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('choose their town bonus');
    interaction.setWitchesTownStepsChosen(true);
    expect(
      getInstruction(witchesWithTown, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('click a lit track for 3 steps');

    // 4. Treasurers SafeTakeOut instruction, open faction, button mode, and step action
    const treasurersPlaying = createBasePlayingState(['Treasurers', 'Witches'], {
      fanFactions: true,
      landscapes: true,
      fanFactionLandscapes: true,
    });
    const treasurersWithSafe: GameState = {
      ...withPlayer(treasurersPlaying, {
        ...playerOf(treasurersPlaying, 'Treasurers'),
        safeCoins: 3,
        safeWorkers: 2,
      }),
      treasuryOffer: null,
      safeTakeOut: { coins: 2, workers: 1, priests: 0, power: 0, victoryPoints: 0 },
    };
    interaction.reset();
    expect(getOpenFaction(treasurersWithSafe)).toBe('Treasurers');
    expect(
      getInstruction(treasurersWithSafe, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('taking 2 and 1');
    interaction.setSafeTakeOut({ coins: 1, workers: 1 });
    expect(
      getInstruction(treasurersWithSafe, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toContain('taking 1 and 1');
    expect(
      getPlayerButtonMode(treasurersWithSafe, 'Treasurers', false, interaction.getSnapshot()),
    ).toBe('confirm');
    expect(
      getPlayerButtonMode(treasurersWithSafe, 'Witches', false, interaction.getSnapshot()),
    ).toBe('hidden');
    expect(
      getTopStepAction(treasurersWithSafe, DEFAULT_GAME_SETUP_DRAFT, interaction.getSnapshot()),
    ).toEqual({
      $type: 'TakeFromSafe',
      player: 'Treasurers',
      coins: 1,
      workers: 1,
    });

    // 5. Landscape offer decline button mode & top step action
    const witchesOffer = withPlayer(witchesPlaying, {
      ...playerOf(witchesPlaying, 'Witches'),
      landscapeOffers: LandscapeOffer.Shipping,
    });
    expect(getPlayerButtonMode(witchesOffer, 'Witches', false)).toBe('confirm');
    expect(getTopStepAction(witchesOffer)).toEqual({
      $type: 'DeclineLandscapeBonus',
      player: 'Witches',
    });

    // 6. Calculator mode: active unpassed player gets 'blank' button mode (no EndTurn until passed)
    const calcPlaying = createBasePlayingState(['Nomads'], { calculator: true });
    expect(getPlayerButtonMode(calcPlaying, 'Nomads', false)).toBe('blank');
    expect(getTopStepAction(calcPlaying)).toBeNull();
    expect(getTopStepButtonMode(calcPlaying)).toBe('blank');
  });
});
