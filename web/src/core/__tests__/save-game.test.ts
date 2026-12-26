import { describe, expect, it } from 'vitest';

import {
  DEFAULT_GAME_OPTIONS,
  GameLog,
  History,
  INITIAL_GAME_STATE,
  SaveGame,
  TERRAIN_WHEEL,
  TS_TO_WIRE_PLAYER_COLOR,
  WIRE_TO_TS_PLAYER_COLOR,
  customLayoutFromTwelveTop,
  gameOptionsToWire,
  layoutHexCount,
  layoutIndexOf,
  mapRows,
  moveFromWire,
  moveToWire,
  playerOf,
  type Faction,
  type Move,
  type Terrain,
} from '..';
import {
  CHOOSE_TM,
  G,
  GIANTS_START_A,
  GIANTS_START_B,
  SOLO_START,
  TEST_ROUND_TILES,
  TWO_PLAYER_START,
  W,
  WITCHES_START_A,
  WITCHES_START_B,
  build,
  concat,
  confirmed,
  picks,
  play,
  startAt,
  tilesChosen,
} from './test-helpers';

// Saving and loading (SaveGame), and the game line (History.markGameLine).
describe('SaveGameTests', () => {
  const customRows = (twelveTop: boolean, perTerrain = 3): string => {
    const layout = customLayoutFromTwelveTop(twelveTop);
    const terrain: Terrain[] = Array.from({ length: layoutHexCount(layout) }, () => 'River');
    for (let t = 0; t < TERRAIN_WHEEL.length; t++) {
      for (let i = 0; i < perTerrain; i++) {
        terrain[layoutIndexOf(layout, t + 1, i)] = TERRAIN_WHEEL[t]!;
      }
    }
    return mapRows(layout, terrain);
  };

  const played = (...moves: readonly Move[]): History => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of moves) {
      expect(history.apply(move).accepted, JSON.stringify(move)).toBe(true);
    }
    return history;
  };

  const roundTrip = (history: History): History => {
    const loaded = SaveGame.fromJson(SaveGame.toJson(history));
    expect(loaded.error).toBeNull();
    expect(loaded.problem).toBeNull();
    return loaded.history!;
  };

  it('a saved game loads back to the same positions, bookmarks and place', () => {
    const history = played(...TWO_PLAYER_START);
    history.apply({ $type: 'ConvertWorkerToCoin', player: W });
    history.addBookmark();
    history.apply({ $type: 'ConvertWorkerToCoin', player: W });
    history.undo();
    history.apply({ $type: 'BurnPower', player: W }); // a second line from the bookmark
    history.undo();

    const loaded = roundTrip(history);
    expect(loaded.current).toEqual(history.current);
    expect(loaded.map()).toEqual(history.map());
    expect(loaded.log().map((e) => e.position)).toEqual(history.log().map((e) => e.position));
    expect(loaded.canRedo).toBe(history.canRedo);
    expect(loaded.redo()).toBe(true);
    expect(history.redo()).toBe(true);
    expect(loaded.current).toEqual(history.current);
  });

  it('a custom map is saved with the game', () => {
    const history = played(CHOOSE_TM, { $type: 'ChooseCustomMap', rows: customRows(true) });
    const loaded = roundTrip(history);
    expect(loaded.current.chosenMap).toBe('Custom');
    expect(loaded.current.hexTerrain).toEqual(history.current.hexTerrain);
  });

  it('merged setup edits replay every move', () => {
    const history = played(
      ...concat(
        tilesChosen({
          $type: 'ChooseGame',
          game: 'TerraMystica',
          options: { ...DEFAULT_GAME_OPTIONS, setUpInProgress: true, calculator: true },
        }),
        [{ $type: 'AddPlayer', faction: G }, { $type: 'ConfirmFactions' }],
      ),
    );
    for (let i = 0; i < 7; i++) {
      history.apply({ $type: 'EditResource', player: G, resource: 'Coins', delta: 1 });
    }
    expect(playerOf(history.current, G).coins).toBe(22);

    expect(playerOf(roundTrip(history).current, G).coins).toBe(22);
  });

  it('a move the rules now refuse stops the load there and is reported', () => {
    const exported = played(...TWO_PLAYER_START).export();
    const positions = exported.positions.slice();
    const last = positions[positions.length - 1]!;
    positions[positions.length - 1] = {
      ...last,
      moves: [{ $type: 'PickPassTile', player: W, tile: 8 }], // not in the bank
    };
    const { history: loaded, problem } = History.import(
      { ...exported, positions },
      INITIAL_GAME_STATE,
    );
    expect(problem).not.toBeNull();
    expect(problem!.reason).toBe('That pass tile is not in the bank.');
    expect(loaded.current.phase).toBe('PickingPassTiles'); // as far as it could go
  });

  it('other files are refused', () => {
    expect(SaveGame.fromJson('{ "Format": "something else" }').error).not.toBeNull();
    expect(SaveGame.fromJson('not json').error).not.toBeNull();
  });

  it('playing the game line by hand stays on it and leaving it shows', () => {
    const history = played(...TWO_PLAYER_START);
    history.apply({ $type: 'ConvertWorkerToCoin', player: W });
    history.apply(build(W, 2, 10));
    expect(history.activeLineIsGameLine).toBe(false);
    history.markGameLine();
    expect(history.activeLineIsGameLine).toBe(true);
    for (let i = 0; i < 2; i++) {
      history.undo();
    }
    expect(history.activeLineIsGameLine).toBe(true); // back along it, its end still ahead
    expect(history.gameLineStatus).toEqual({
      onLine: true,
      moves: 0,
      leftFrom: history.log()[history.logIndex]!.position,
    });

    history.apply({ $type: 'ConvertWorkerToCoin', player: W }); // the game's own move: still on the line, nothing new
    expect(history.gameLineStatus!.onLine).toBe(true);
    expect(history.canRedo).toBe(true);

    history.apply({ $type: 'BurnPower', player: W }); // off the line
    expect(history.gameLineStatus!.moves).toBe(1);
    expect(history.activeLineIsGameLine).toBe(false);
    expect(history.returnToGameLine()).toBe(true);
    expect(history.gameLineStatus!.onLine).toBe(true);
    expect(history.redo()).toBe(true); // along the game line, not the side line just made
    expect(history.current.map[10]!.kind).toBe('Dwelling');

    const loaded = roundTrip(history);
    expect(loaded.hasGameLine).toBe(true);
    expect(loaded.gameLineStatus!.onLine).toBe(true);
  });

  it('leaving the game line bookmarks where it was left', () => {
    const history = played(...TWO_PLAYER_START);
    history.apply({ $type: 'ConvertWorkerToCoin', player: W });
    history.apply(build(W, 2, 10));
    history.markGameLine();
    history.undo();
    const left = history.log()[history.logIndex]!.position;
    expect(history.log()[history.logIndex]!.bookmark).toBeNull();

    history.apply({ $type: 'BurnPower', player: W }); // off the line
    expect(history.gameLineStatus!.leftFrom).toBe(left);
    const leftEntry = history.log().find((entry) => entry.position === left);
    expect(leftEntry?.bookmark).not.toBeNull();

    // Back on the line and off it the same way again: the bookmark stays as it is (one per position).
    expect(history.returnToGameLine()).toBe(true);
    const first = history.log()[history.logIndex]!.bookmark!;
    history.apply({ $type: 'BurnPower', player: W });
    expect(history.log().find((entry) => entry.position === left)!.bookmark).toEqual(first);
  });

  // ---------- Saves of format version 1 (the old setup order) ----------

  type WireMove = Record<string, unknown>;
  type V1PositionSpec = readonly [
    moves: readonly WireMove[],
    bookmark: string | null,
    parent: number | null,
  ];

  const old = (type: string, ...fields: readonly (readonly [string, unknown])[]): WireMove => {
    const move: WireMove = { $type: type };
    for (const [field, value] of fields) {
      move[field] = value;
    }
    return move;
  };

  const oldStartAt = (f: Faction, number: number, hex: number): WireMove =>
    old(
      'PlaceStartingDwelling',
      ['Dwelling', { Owner: f, Kind: 'Dwelling', Number: number }],
      ['Hex', hex],
    );

  // A version 1 save: one position a group of moves, each the child of the main line's position
  // before it, or of Parent (a side line, left at once); the main line's last current.
  const version1 = (...positions: readonly V1PositionSpec[]): string => {
    const root: Record<string, unknown> = {
      Id: 0,
      Parent: null,
      Moves: [],
      Bookmark: History.SESSION_START,
    };
    const saved: Record<string, unknown>[] = [root];
    const mainLine: Record<string, unknown>[] = [root];
    for (let i = 0; i < positions.length; i++) {
      const [moves, bookmark, parent] = positions[i]!;
      const position: Record<string, unknown> = {
        Id: i + 1,
        Parent: parent ?? (mainLine[mainLine.length - 1]!.Id as number),
        Moves: moves.map((m) => structuredClone(m)),
        Bookmark: bookmark,
      };
      saved.push(position);
      if (parent !== null) continue;
      mainLine[mainLine.length - 1]!.Next = i + 1;
      mainLine.push(position);
    }
    for (const position of saved) {
      if (!('Next' in position)) {
        position.Next = null;
      }
    }
    return JSON.stringify({
      Format: SaveGame.format,
      Version: 1,
      History: {
        Positions: saved,
        Current: mainLine[mainLine.length - 1]!.Id,
        GameEnd: null,
        Used: { Setup: 1, [History.GAME_START]: 1, R1_start: 1 },
      },
    });
  };

  const at = (...moves: readonly WireMove[]): V1PositionSpec => [moves, null, null];

  const bookmarkNames = (history: History): string[] =>
    history
      .map()
      .vertices.map((v) => v.bookmark?.name)
      .filter((name): name is string => name !== undefined);

  it("a version 1 save has its setup set out again in today's order", () => {
    const json = version1(
      at(old('ChooseGame', ['Game', 'TerraMystica'], ['Options', null])),
      at(old('AddPlayer', ['Faction', 'Mermaids'])),
      at(old('RemovePlayer', ['Faction', 'Mermaids'])),
      at(old('AddPlayer', ['Faction', 'Witches'])),
      [[old('AddPlayer', ['Faction', 'Darklings'])], 'Setup_1', 4], // a side line: dropped
      at(old('AddPlayer', ['Faction', 'Giants'])),
      at(old('ConfirmFactions')),
      at(old('ChooseTurnOrder', ['Faction', 'Witches'])), // the Giants last at once
      at(old('ConfirmTurnOrder')),
      at(
        old('AdjustStartingVictoryPoints', ['Player', 'Giants'], ['Delta', 5]),
        old('AdjustStartingVictoryPoints', ['Player', 'Giants'], ['Delta', -2]),
      ),
      at(old('ChooseMap', ['Map', 'Original'])),
      at(old('ChooseRoundTile', ['Tile', 0])),
      at(old('ChooseRoundTile', ['Tile', 1])),
      at(old('ChooseRoundTile', ['Tile', 3])),
      at(old('UnchooseRoundTile', ['Tile', 3])),
      at(old('ChooseRoundTile', ['Tile', 2])),
      at(old('ChooseRoundTile', ['Tile', 4])),
      at(old('ChooseRoundTile', ['Tile', 6])),
      at(old('ChooseRoundTile', ['Tile', 8])),
      at(old('ConfirmRoundTiles')),
      at(old('AddPassTile', ['Tile', 3])),
      at(old('AddPassTile', ['Tile', 9])),
      at(old('AddPassTile', ['Tile', 7])),
      at(old('RemovePassTile', ['Tile', 7])),
      at(old('AddPassTile', ['Tile', 0])),
      at(old('AddPassTile', ['Tile', 1])),
      at(old('AddPassTile', ['Tile', 5])),
      [[old('StartGame')], History.GAME_START, null],
      at(oldStartAt(W, 0, WITCHES_START_A)),
      at(oldStartAt(G, 0, GIANTS_START_A)),
      at(oldStartAt(G, 1, GIANTS_START_B)),
      at(oldStartAt(W, 1, WITCHES_START_B)),
      at(old('PickPassTile', ['Player', 'Giants'], ['Tile', 9])),
      [[old('PickPassTile', ['Player', 'Witches'], ['Tile', 3])], 'R1_start', null],
    );

    const loaded = SaveGame.fromJson(json);
    expect(loaded.error).toBeNull();
    expect(loaded.problem).toBeNull();
    const history = loaded.history!;

    const expected = play(
      ...concat(
        confirmed(W, G),
        [
          { $type: 'AdjustStartingVictoryPoints', player: G, delta: 5 },
          { $type: 'AdjustStartingVictoryPoints', player: G, delta: -2 },
          { $type: 'StartGame' },
          startAt(W, 0, WITCHES_START_A),
          startAt(G, 0, GIANTS_START_A),
          startAt(G, 1, GIANTS_START_B),
          startAt(W, 1, WITCHES_START_B),
        ],
        picks(W, G),
      ),
    );
    expect(history.current).toEqual(expected);
    expect(playerOf(history.current, G).victoryPoints).toBe(23);
    expect(bookmarkNames(history)).toEqual([
      History.SESSION_START,
      History.STARTING_VICTORY_POINTS,
      History.GAME_START,
      'R1_start',
    ]);
    expect(history.log().map((entry) => GameLog.describe(entry))).toContain(
      'Giants: Starting VP 20 → 23',
    ); // one record
    expect(SaveGame.toJson(history)).toContain('"Version": 2');
    expect(roundTrip(history).current).toEqual(history.current); // saved again as version 2
  });

  it('a version 1 Calculator save starts its dwellings straight after the faction', () => {
    const options = gameOptionsToWire({ ...DEFAULT_GAME_OPTIONS, calculator: true });
    const json = version1(
      at(old('ChooseGame', ['Game', 'TerraMystica'], ['Options', options])),
      at(old('AddPlayer', ['Faction', 'Giants'])),
      at(old('ConfirmFactions')),
      at(old('ChooseMap', ['Map', 'Original'])),
      at(...TEST_ROUND_TILES.map((tile) => old('ChooseRoundTile', ['Tile', tile]))),
      at(old('ConfirmRoundTiles')),
      [[old('StartGame')], History.GAME_START, null],
      at(oldStartAt(G, 0, GIANTS_START_A)),
      at(oldStartAt(G, 1, GIANTS_START_B)),
      [[old('PickPassTile', ['Player', 'Giants'], ['Tile', 9])], 'R1_start', null],
    );

    const loaded = SaveGame.fromJson(json);
    expect(loaded.error).toBeNull();
    expect(loaded.problem).toBeNull();
    expect(loaded.history!.current).toEqual(play(...SOLO_START));
    expect(bookmarkNames(loaded.history!)).toEqual([
      History.SESSION_START,
      History.GAME_START,
      'R1_start',
    ]);
  });

  // ---------- British wire-name compatibility at the .tmcalc JSON boundary ----------

  it('round-trips British wire names for favor moves, bonus sources, and Grey color', () => {
    const takeWire = moveToWire({ $type: 'TakeFavor', player: 'IceMaidens', favor: 5 });
    expect(takeWire).toEqual({ $type: 'TakeFavour', Player: 'IceMaidens', Favour: 5 });
    expect(moveFromWire(takeWire)).toEqual({ $type: 'TakeFavor', player: 'IceMaidens', favor: 5 });

    const editWire = moveToWire({ $type: 'EditFavor', player: G, favor: 0, take: true });
    expect(editWire).toEqual({ $type: 'EditFavour', Player: 'Giants', Favour: 0, Take: true });
    expect(moveFromWire(editWire)).toEqual({ $type: 'EditFavor', player: G, favor: 0, take: true });

    const swapWire = moveToWire({
      $type: 'BonusSwapFavor',
      player: 'Conspirators',
      source: 'Stronghold',
      returnFavor: 0,
      takeFavor: 3,
    });
    expect(swapWire).toEqual({
      $type: 'BonusSwapFavour',
      Player: 'Conspirators',
      Source: 'Stronghold',
      Return: 0,
      Take: 3,
    });
    expect(moveFromWire(swapWire)).toEqual({
      $type: 'BonusSwapFavor',
      player: 'Conspirators',
      source: 'Stronghold',
      returnFavor: 0,
      takeFavor: 3,
    });

    const favorSourceWire = moveToWire({
      $type: 'BonusCultStep',
      player: W,
      source: 'Favor',
      track: 'Fire',
    });
    expect(favorSourceWire).toEqual({
      $type: 'BonusCultStep',
      Player: 'Witches',
      Source: 'Favour',
      Track: 'Fire',
    });
    expect(moveFromWire(favorSourceWire)).toEqual({
      $type: 'BonusCultStep',
      player: W,
      source: 'Favor',
      track: 'Fire',
    });

    expect(TS_TO_WIRE_PLAYER_COLOR.Gray).toBe('Grey');
    expect(WIRE_TO_TS_PLAYER_COLOR.Grey).toBe('Gray');

    // Full SaveGame JSON round-trip containing TakeFavour wire type (Ice Maidens setup favor)
    const history = played(
      ...tilesChosen(CHOOSE_TM, [9, 3, 0, 1, 5]),
      { $type: 'AddPlayer', faction: 'IceMaidens' },
      { $type: 'ChooseStartingTerrain', player: 'IceMaidens', terrain: 'Swamp' },
      { $type: 'TakeFavor', player: 'IceMaidens', favor: 5 },
    );
    const json = SaveGame.toJson(history);
    expect(json).toContain('"$type": "TakeFavour"');
    expect(json).toContain('"Favour": 5');
    expect(roundTrip(history).current).toEqual(history.current);
  });
});
