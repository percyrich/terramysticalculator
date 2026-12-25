import { describe, expect, it } from 'vitest';

import {
  DEFAULT_GAME_OPTIONS,
  History,
  INITIAL_GAME_STATE,
  createPower,
  isInGame,
  playerOf,
  withPlayer,
  type Bookmark,
  type Faction,
  type MapVertex,
  type Move,
} from '..';
import {
  G,
  M,
  SOLO_START,
  TWO_PLAYER_START,
  W,
  build,
  choosing,
  concat,
  end,
  getPriest,
  place,
  play,
  playCharged,
  toFactions,
} from './test-helpers';

describe('HistoryTests', () => {
  const N: Faction = 'Nomads';
  const Dk: Faction = 'Darklings';

  // The map's vertices by name, in list order; the unbookmarked end of the active line is "end".
  const names = (history: History): string[] =>
    history.map().vertices.map((v) => v.bookmark?.name ?? 'end');

  const vertex = (history: History, name: string): MapVertex => {
    const matches = history.map().vertices.filter((v) => (v.bookmark?.name ?? 'end') === name);
    expect(matches).toHaveLength(1);
    return matches[0]!;
  };

  const named = (history: History, name: string): Bookmark => vertex(history, name).bookmark!;

  // The pass tiles of a five-faction game chosen, not yet confirmed. Tests whose history begins
  // here begin with the confirmation (a move like any other), then add factions.
  const passTilesChosen = () => play(...toFactions(5).slice(0, -1));

  it('the log lists the active line with moves, events and bookmarks', () => {
    const history = new History(passTilesChosen());
    history.apply({ $type: 'ConfirmPassTiles' });
    history.apply({ $type: 'AddPlayer', faction: G });
    history.apply({ $type: 'AddPlayer', faction: W });
    history.undo();

    const log = history.log();
    expect(log).toHaveLength(4); // Session start, the game, the Giants, the Witches (can be redone)
    expect(history.logIndex).toBe(2);
    expect(log[0]!.move).toBeNull();
    expect(log[0]!.bookmark?.name).toBe(History.SESSION_START);
    expect(log[3]!.move).toEqual({ $type: 'AddPlayer', faction: W });
    expect(log[3]!.before).toBe(log[2]!.after);
  });

  it('bookmarks can be renamed but not Session start or to nothing', () => {
    const history = new History(passTilesChosen());
    history.apply({ $type: 'ConfirmPassTiles' });
    const first = history.addBookmark()!;
    history.apply({ $type: 'AddPlayer', faction: G });
    const second = history.addBookmark()!;

    const renamed = history.renameBookmark(first, '  Before the Giants ')!;
    expect(renamed.name).toBe('Before the Giants');
    expect(names(history)).toContain('Before the Giants');
    expect(history.renameBookmark(first, 'Again')).toBeNull(); // the old record no longer finds it
    expect(history.renameBookmark(second, 'Before the Giants')).not.toBeNull(); // names needn't be unique
    expect(names(history).filter((name) => name === 'Before the Giants')).toHaveLength(2);
    expect(history.renameBookmark(renamed, '   ')).toBeNull();
    expect(history.renameBookmark(named(history, History.SESSION_START), 'Start')).toBeNull();
    expect(history.jumpTo(renamed)).toBe(true); // the renamed bookmark works as any other
  });

  it('jumping along the log bookmarks the position left', () => {
    const history = new History(passTilesChosen());
    history.apply({ $type: 'ConfirmPassTiles' });
    history.apply({ $type: 'AddPlayer', faction: G });
    history.apply({ $type: 'AddPlayer', faction: W });
    const log = history.log();

    expect(history.jumpToPosition(log[1]!.position)).toBe(true);
    expect(history.current).toBe(log[1]!.after);
    expect(history.log()).toHaveLength(4); // nothing dropped: the rest can be redone
    expect(history.log()[3]!.bookmark).not.toBeNull(); // where the jump came from
    expect(history.redo()).toBe(true);
    expect(history.current).toBe(log[2]!.after);

    // From a bookmarked position nothing new is bookmarked (log[3] was bookmarked by the first jump).
    expect(history.jumpToPosition(log[3]!.position)).toBe(true);
    const bookmarks = history.log().filter((entry) => entry.bookmark !== null).length;
    expect(history.jumpToPosition(log[0]!.position)).toBe(true);
    expect(history.log().filter((entry) => entry.bookmark !== null)).toHaveLength(bookmarks);
  });

  it('the notes list the game line whole and open the side line being followed', () => {
    const history = new History(passTilesChosen());
    history.apply({ $type: 'ConfirmPassTiles' });
    history.apply({ $type: 'AddPlayer', faction: G });
    history.apply({ $type: 'AddPlayer', faction: W });
    history.markGameLine();
    history.undo();
    history.undo(); // just after choosing the game
    history.apply({ $type: 'AddPlayer', faction: Dk }); // a side line: the Darklings instead of the Giants
    history.apply({ $type: 'AddPlayer', faction: W });

    const rows = (h: History) =>
      h.notes().map((n) => [n.entry.move, n.depth, n.opens, n.active, n.number] as const);
    const choose = history.log()[1]!.move!;
    expect(rows(history)).toEqual([
      [null, 0, false, true, 0],
      [choose, 0, false, true, 1],
      [{ $type: 'AddPlayer', faction: Dk }, 1, true, true, 2], // the side line, whole, under where it parts from the game line
      [{ $type: 'AddPlayer', faction: W }, 1, false, true, 3],
      [{ $type: 'AddPlayer', faction: G }, 0, false, false, 2], // the game line carries on below it
      [{ $type: 'AddPlayer', faction: W }, 0, false, false, 3],
    ]);

    // Onto the game line from the notes: the side line is now only its first record (an Alternate).
    const giantsNotes = history
      .notes()
      .filter((n) => n.entry.move?.$type === 'AddPlayer' && n.entry.move.faction === G);
    expect(giantsNotes).toHaveLength(1);
    const giants = giantsNotes[0]!.entry.position;
    expect(history.jumpToPosition(giants)).toBe(true);
    expect(history.gameLineStatus!.onLine).toBe(true);
    expect(rows(history)).toEqual([
      [null, 0, false, true, 0],
      [choose, 0, false, true, 1],
      [{ $type: 'AddPlayer', faction: Dk }, 1, true, false, 2],
      [{ $type: 'AddPlayer', faction: G }, 0, false, true, 2],
      [{ $type: 'AddPlayer', faction: W }, 0, false, true, 3],
    ]);
    expect(history.map().vertices.filter((v) => !v.active)).toHaveLength(1); // the side line kept: its end bookmarked
  });

  it('a conversion burning first stays on a game line that burned one at a time', () => {
    const solo = play(...SOLO_START);
    const history = new History(
      withPlayer(solo, { ...playerOf(solo, G), power: createPower(0, 4, 1) }),
    );
    history.apply({ $type: 'BurnPower', player: G });
    history.apply({ $type: 'BurnPower', player: G });
    history.apply({ $type: 'ConvertPowerToWorker', player: G });
    history.markGameLine();
    expect(history.jumpToPosition(history.log()[0]!.position)).toBe(true);

    expect(
      history.apply({ $type: 'ConvertPowerToWorker', player: G, burnFirst: true }).accepted,
    ).toBe(true); // the two burns and the conversion at once
    expect(history.gameLineStatus!.onLine).toBe(true);
    expect(history.logIndex).toBe(3); // at the game line's conversion, its burns passed
    expect(history.log()).toHaveLength(4);
  });

  it('the log adds and removes bookmarks but never session start', () => {
    const history = new History(passTilesChosen());
    history.apply({ $type: 'ConfirmPassTiles' });
    history.apply({ $type: 'AddPlayer', faction: G });
    const log = history.log();

    expect(history.toggleBookmark(log[1]!.position)).toBe(true);
    expect(history.log()[1]!.bookmark).not.toBeNull();
    expect(history.toggleBookmark(log[1]!.position)).toBe(true);
    expect(history.log()[1]!.bookmark).toBeNull();
    expect(history.log()).toHaveLength(3); // the active line keeps its moves

    expect(history.toggleBookmark(log[0]!.position)).toBe(false);
    expect(history.log()[0]!.bookmark).not.toBeNull();
    expect(history.toggleBookmark(999)).toBe(false);
  });

  it('undo returns the exact previous state', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    const before = history.current;

    history.apply({ $type: 'AddPlayer', faction: W });
    expect(history.undo()).toBe(true);

    expect(history.current).toBe(before);
  });

  it('undo reaches the empty setup and then stops', () => {
    const history = new History(INITIAL_GAME_STATE);
    const moves = concat(toFactions({ ...DEFAULT_GAME_OPTIONS, calculator: true }), [
      { $type: 'AddPlayer', faction: G },
      { $type: 'ConfirmFactions' },
    ]);
    for (const move of moves) {
      expect(history.apply(move).accepted).toBe(true);
    }

    for (let i = 0; i < moves.length; i++) {
      expect(history.undo()).toBe(true);
    }
    expect(history.current).toBe(INITIAL_GAME_STATE);
    expect(history.canUndo).toBe(false);
    expect(history.undo()).toBe(false);
  });

  it('redo reapplies an undone move', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    const after = history.current;

    history.undo();
    expect(history.redo()).toBe(true);
    expect(history.current).toBe(after);
  });

  it('a new move after undo discards redo', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    history.undo();
    history.apply({ $type: 'AddPlayer', faction: W });

    expect(history.canRedo).toBe(false);
    expect(isInGame(history.current, W)).toBe(true);
    expect(isInGame(history.current, G)).toBe(false);
  });

  it('refused moves do not enter history', () => {
    const history = new History(INITIAL_GAME_STATE);
    const result = history.apply({ $type: 'ConfirmFactions' }); // refused: no factions yet

    expect(result.accepted).toBe(false);
    expect(history.canUndo).toBe(false);
  });

  it('identical positions reached separately are equal', () => {
    const moves: Move[] = [getPriest(W), place(W, 0, 'Fire', 0), end(W), build(G, 2, 4)];
    const a = playCharged(TWO_PLAYER_START, ...moves);
    const b = playCharged(TWO_PLAYER_START, ...moves);

    expect(a).not.toBe(b);
    expect(a).toEqual(b);
  });

  // ---------- Lines and bookmarks ----------

  it('the map lists each line in order with its branches under the bookmark they leave from', () => {
    // Session start -> Setup_1 -> Setup_3 -> end, with Setup_2 branching off Setup_1 and Setup_4 off Setup_3.
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    history.addBookmark(); // Setup_1
    history.apply({ $type: 'AddPlayer', faction: W });
    history.addBookmark(); // Setup_2
    history.undo();
    history.apply({ $type: 'AddPlayer', faction: M });
    history.addBookmark(); // Setup_3
    history.apply({ $type: 'AddPlayer', faction: N });
    history.addBookmark(); // Setup_4
    history.undo();
    history.apply({ $type: 'AddPlayer', faction: Dk }); // the end of the active line, not bookmarked

    const map = history.map();
    const at = map.vertices.map((v) => v.position);
    expect(names(history)).toEqual([
      'Session start',
      'Setup_1',
      'Setup_2',
      'Setup_3',
      'Setup_4',
      'end',
    ]);
    expect(map.vertices.map((v) => v.indent)).toEqual([0, 0, 1, 0, 1, 0]);
    expect(map.vertices.map((v) => v.active)).toEqual([true, true, false, true, false, true]);
    expect(map.vertices.map((v) => v.from)).toEqual([null, at[0], at[1], at[1], at[3], at[3]]);
    expect(map.at).toBe(at[5]); // on the end
    expect(map.towards).toBeNull();
  });

  it('between vertices the player is on the active edge', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    history.apply({ $type: 'AddPlayer', faction: W });
    history.apply({ $type: 'AddPlayer', faction: M });
    history.undo();

    let map = history.map();
    expect(names(history)).toEqual(['Session start', 'end']);
    expect(map.at).toBe(map.vertices[0]!.position);
    expect(map.towards).toBe(map.vertices[1]!.position);
    expect(history.canRedo).toBe(true);

    const here = history.addBookmark()!;
    expect(here.name).toBe('Setup_1');
    map = history.map();
    expect(map.at).toBe(here.position);
    expect(map.towards).toBeNull();
    expect(history.canBookmark).toBe(false);
    expect(history.addBookmark()).toBeNull(); // one per position
  });

  it('a new move keeps the old line whole with its end bookmarked', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    history.apply({ $type: 'AddPlayer', faction: W });
    history.addBookmark(); // Setup_1
    history.apply({ $type: 'AddPlayer', faction: M }); // past the line's last bookmark: kept, its end bookmarked when left
    history.undo();
    history.undo();
    history.undo(); // back at Session start
    history.apply({ $type: 'AddPlayer', faction: N });

    expect(history.canRedo).toBe(false);
    expect(names(history)).toContain('Setup_2');
    expect(vertex(history, 'Setup_2').active).toBe(false);
    expect(history.jumpTo(named(history, 'Setup_2'))).toBe(true);
    expect(isInGame(history.current, M)).toBe(true);
  });

  it('redo follows the line used most recently', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    history.addBookmark(); // Setup_1
    history.undo();
    history.apply({ $type: 'AddPlayer', faction: W });
    history.addBookmark(); // Setup_2
    history.undo();

    expect(history.redo()).toBe(true);
    expect(isInGame(history.current, W)).toBe(true);

    expect(history.jumpTo(named(history, 'Setup_1'))).toBe(true);
    history.undo();
    expect(history.redo()).toBe(true);
    expect(isInGame(history.current, G)).toBe(true);
    expect(names(history)).toEqual(['Session start', 'Setup_2', 'Setup_1']); // Setup_2 already marked its line's end
  });

  it('jumping along the active line adds no bookmark', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    history.addBookmark(); // Setup_1
    history.apply({ $type: 'AddPlayer', faction: W }); // the end, not bookmarked

    expect(history.jumpTo(named(history, 'Setup_1'))).toBe(true);
    expect(names(history)).toEqual(['Session start', 'Setup_1', 'end']);
    expect(history.canRedo).toBe(true);

    expect(history.jumpTo(named(history, 'Session start'))).toBe(true);
    expect(history.canUndo).toBe(false);
    expect(names(history)).toEqual(['Session start', 'Setup_1', 'end']);
  });

  it('deleting a bookmark collapses the map or drops the line that only led to it', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    history.addBookmark(); // Setup_1
    history.apply({ $type: 'AddPlayer', faction: W });
    history.addBookmark(); // Setup_2
    history.undo();
    history.undo();
    history.apply({ $type: 'AddPlayer', faction: M }); // the end

    const first = named(history, 'Setup_1');
    const second = named(history, 'Setup_2');
    expect(history.deleteBookmark(first)).toBe(true);
    expect(names(history)).toEqual(['Session start', 'Setup_2', 'end']);
    expect(vertex(history, 'Setup_2').from).toBe(vertex(history, 'Session start').position);

    expect(history.deleteBookmark(second)).toBe(true);
    expect(names(history)).toEqual(['Session start', 'end']);
    expect(history.jumpTo(second)).toBe(false); // its line is gone
    expect(history.deleteBookmark(named(history, 'Session start'))).toBe(false);
  });

  it('deleting a bookmark on the active line keeps its moves', () => {
    const history = new History(choosing(5));
    history.apply({ $type: 'AddPlayer', faction: G });
    history.apply({ $type: 'AddPlayer', faction: W });
    const ahead = history.addBookmark()!;
    history.undo();

    expect(history.deleteBookmark(ahead)).toBe(true);
    expect(history.redo()).toBe(true);
    expect(isInGame(history.current, W)).toBe(true);

    const here = history.addBookmark()!;
    expect(history.deleteBookmark(here)).toBe(true); // where the player is: they stay
    expect(history.canBookmark).toBe(true);
    expect(isInGame(history.current, W)).toBe(true);
  });

  it('game start and each round start are bookmarked and repeats numbered', () => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of TWO_PLAYER_START) {
      expect(history.apply(move).accepted).toBe(true);
    }

    expect(names(history)).toEqual(['Session start', 'Starting VP', 'Game start', 'R1_start']);
    expect(history.canBookmark).toBe(false); // the round's start already is

    const reached = history.current;
    history.undo(); // the last pass tile pick again: the same position, so the same line
    history.apply(TWO_PLAYER_START[TWO_PLAYER_START.length - 1]!);
    expect(history.current).toBe(reached);
    expect(names(history)).toEqual(['Session start', 'Starting VP', 'Game start', 'R1_start']);

    history.undo(); // another pick: a second line to round 1
    history.apply({ $type: 'PickPassTile', player: W, tile: 0 });
    expect(names(history)).toEqual([
      'Session start',
      'Starting VP',
      'Game start',
      'R1_start',
      'R1_start_2',
    ]);
    expect(vertex(history, 'R1_start').active).toBe(false);
    expect(vertex(history, 'R1_start_2').active).toBe(true);
  });

  it('bookmark names follow the game and are never reused', () => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of TWO_PLAYER_START) {
      history.apply(move);
    }
    history.apply({ $type: 'ConvertWorkerToCoin', player: W });
    expect(history.addBookmark()!.name).toBe('R1_1');
    history.apply({ $type: 'ConvertWorkerToCoin', player: W });
    const second = history.addBookmark()!;
    expect(second.name).toBe('R1_2');
    history.deleteBookmark(second);
    expect(history.addBookmark()!.name).toBe('R1_3');

    const setup = new History(choosing(5));
    setup.apply({ $type: 'AddPlayer', faction: G });
    expect(setup.addBookmark()!.name).toBe('Setup_1');
  });
});
