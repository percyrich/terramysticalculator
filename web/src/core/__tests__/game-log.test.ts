import { describe, expect, it } from 'vitest';

import {
  GameLog,
  History,
  INITIAL_GAME_STATE,
  Rules,
  createPiece,
  playerOf,
  type Faction,
  type GameEvent,
  type GameState,
  type LogEntry,
} from '..';
import {
  G,
  GIANTS_START_A,
  SOLO_START,
  TWO_PLAYER_START,
  W,
  concat,
  play,
  toFactions,
  upgradeTo,
} from './test-helpers';

// The game log's text (GameLog). Base map rows A (0-12, no river) and B (13-24: D R R P S R R D S R R D),
// then C from 25 (R R S R M ...).
describe('GameLogTests', () => {
  it.each([
    [0, 'A1'],
    [12, 'A13'],
    [13, 'B1'],
    [14, 'r0'],
    [15, 'r1'],
    [16, 'B2'],
    [25, 'r6'],
    [27, 'C1'],
    [29, 'C2'],
  ] as const)('hex %i is named %s as on the board', (hex, name) => {
    expect(GameLog.hexName(play(...SOLO_START), hex)).toBe(name);
  });

  it('each record says what was done', () => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of concat(toFactions(2), [
      { $type: 'AddPlayer', faction: W },
      { $type: 'AddPlayer', faction: G },
    ])) {
      expect(history.apply(move).accepted).toBe(true);
    }
    const log = history.log();

    expect(GameLog.describe(log[0]!)).toBe(History.SESSION_START);
    expect(GameLog.describe(log[1]!)).toBe(
      'Terra Mystica: Lenient mode, variable turn order, mini-expansions, Fire & Ice, special landscapes',
    );
    expect(GameLog.describe(log[log.length - 3]!)).toBe(
      'Pass tiles confirmed: 5 pass tiles, 2 factions',
    );
    expect(GameLog.describe(log[log.length - 2]!)).toBe('Witches join the game, in place 1');
    expect(GameLog.describe(log[log.length - 1]!)).toBe('Giants join the game, in place 2');

    expect(history.apply({ $type: 'ConfirmFactions' }).accepted).toBe(true);
    const updatedLog = history.log();
    expect(GameLog.describe(updatedLog[updatedLog.length - 1]!)).toBe(
      'Turn order: Witches, Giants',
    );
  });

  it('a run of conversions is one line rewritten as it grows', () => {
    const s0 = play(...SOLO_START);
    const r1 = Rules.apply(s0, { $type: 'BurnPower', player: G });
    const r2 = Rules.apply(r1.state, { $type: 'BurnPower', player: G });
    const r3 = Rules.apply(r2.state, { $type: 'ConvertPowerToCoin', player: G });
    const entries: LogEntry[] = [
      {
        position: 1,
        move: { $type: 'BurnPower', player: G },
        before: s0,
        after: r1.state,
        events: r1.events,
        bookmark: null,
        onGameLine: false,
      },
      {
        position: 2,
        move: { $type: 'BurnPower', player: G },
        before: r1.state,
        after: r2.state,
        events: r2.events,
        bookmark: null,
        onGameLine: false,
      },
      {
        position: 3,
        move: { $type: 'ConvertPowerToCoin', player: G },
        before: r2.state,
        after: r3.state,
        events: r3.events,
        bookmark: null,
        onGameLine: false,
      },
    ];
    const allLines = GameLog.lines(entries, 3, GameLog.parts);
    expect(allLines).toHaveLength(1);
    const all = allLines[0]!;
    expect([all.index, all.text]).toEqual([2, 'Giants burn 2pw. Giants do conversions: 1pw → 1c']);
    expect(all.parts).toHaveLength(1);
    expect(all.parts[0]!.faction).toBe(G);

    const undoneLines = GameLog.lines(entries, 2, GameLog.parts); // the last one undone
    expect(undoneLines).toHaveLength(2);
    expect([undoneLines[0]!.index, undoneLines[0]!.text]).toEqual([1, 'Giants burn 2pw']);
  });

  it('a build and the answers to its power offers are one line once answered', () => {
    const En: Faction = 'Engineers';
    const s = play(...TWO_PLAYER_START);
    // Distinct states (as positions have), so the records follow one another.
    const a: GameState = s;
    const b: GameState = { ...s };
    const c: GameState = { ...s };
    const d: GameState = { ...s };
    const entries: LogEntry[] = [
      {
        position: 1,
        move: { $type: 'BuildDwelling', dwelling: createPiece(G, 'Dwelling', 0), hex: 5 },
        before: a,
        after: b,
        events: [
          { kind: 'PowerOffered', faction: W, power: 2 },
          { kind: 'PowerOffered', faction: En, power: 1 },
        ],
        bookmark: null,
        onGameLine: false,
      },
      {
        position: 2,
        move: { $type: 'AcceptPower', player: W },
        before: b,
        after: c,
        events: [
          {
            kind: 'PowerGained',
            faction: W,
            source: 'NeighboringBuild',
            amount: 2,
            before: playerOf(s, W).power,
            after: playerOf(s, W).power,
          },
          {
            kind: 'VictoryPointsGained',
            faction: W,
            amount: -1,
            newTotal: 19,
            source: { kind: 'OnHex', hex: 5 },
          },
          {
            kind: 'PowerOfferAnswered',
            faction: W,
            accepted: true,
            gained: 2,
            victoryPointsPaid: 1,
          },
        ],
        bookmark: null,
        onGameLine: false,
      },
      {
        position: 3,
        move: { $type: 'DeclinePower', player: En },
        before: c,
        after: d,
        events: [
          {
            kind: 'PowerOfferAnswered',
            faction: En,
            accepted: false,
            gained: 0,
            victoryPointsPaid: 0,
          },
        ],
        bookmark: null,
        onGameLine: false,
      },
    ];

    const built = GameLog.lines(entries, 1, GameLog.parts); // only the build played: answers to redo
    expect(built).toHaveLength(3);
    expect(built[0]!.text.endsWith(' · Witches offered 2pw · Engineers offered 1pw')).toBe(true);

    const accepted = GameLog.lines(entries, 2, GameLog.parts)[0]!;
    expect(accepted.index).toBe(1);
    expect(accepted.text.startsWith('Giants build a dwelling at ')).toBe(true);
    expect(
      accepted.text.endsWith(' · Witches offered 2pw (yes, −1 VP) · Engineers offered 1pw'),
    ).toBe(true); // the -1 VP not again

    const allLines = GameLog.lines(entries, 3, GameLog.parts);
    expect(allLines).toHaveLength(1);
    const all = allLines[0]!;
    expect(all.index).toBe(2);
    expect(
      all.text.endsWith(' · Witches offered 2pw (yes, −1 VP) · Engineers offered 1pw (no)'),
    ).toBe(true);
    expect(all.parts.map((part) => part.faction)).toEqual([G, W, En]); // each part's faction
  });

  it('an action says what it cost', () => {
    const s = play(...SOLO_START);
    const move = upgradeTo(G, 'TradingPost', 0, GIANTS_START_A);
    const result = Rules.apply(s, move);
    expect(GameLog.describeMove(s, move, result.events, result.state).split(' · ')[0]).toMatch(
      /\(2w \d+c\)$/,
    );
  });

  it('points scored follow the action', () => {
    const events: GameEvent[] = [
      { kind: 'VictoryPointsGained', faction: G, amount: 2, newTotal: 22 },
      { kind: 'VictoryPointsGained', faction: G, amount: 3, newTotal: 25 },
      { kind: 'VictoryPointsGained', faction: W, amount: 1, newTotal: 21 },
      { kind: 'RoundEnded', round: 1 },
    ];
    const s = play(...SOLO_START);
    const text = GameLog.describeMove(s, { $type: 'EndTurn', player: G }, events, s);
    expect(text).toBe('Giants end their turn · +5 VP · Witches +1 VP · round 1 ends');
  });

  it('results say where points came from and what else was gained', () => {
    const s = play(...SOLO_START);
    const events: GameEvent[] = [
      {
        kind: 'PriestPlaced',
        priest: createPiece(G, 'Priest', 0),
        track: 'Air',
        slot: 0,
        stepsBefore: 3,
        stepsAfter: 6,
      },
      { kind: 'TrackAdvanced', faction: G, track: 'Air', stepsBefore: 3, stepsAfter: 6 }, // the action itself: not repeated
      {
        kind: 'PowerGained',
        faction: W,
        source: 'Track',
        amount: 1,
        before: playerOf(s, G).power,
        after: playerOf(s, G).power,
      },
      {
        kind: 'VictoryPointsGained',
        faction: G,
        amount: 2,
        newTotal: 22,
        source: { kind: 'RoundTile' },
      },
      {
        kind: 'VictoryPointsGained',
        faction: G,
        amount: 3,
        newTotal: 25,
        source: { kind: 'Favor', id: 5 },
      },
      {
        kind: 'VictoryPointsGained',
        faction: G,
        amount: 1,
        newTotal: 26,
        source: { kind: 'RoundTile' },
      }, // added to the first round bonus
    ];
    const text = GameLog.describeMove(
      s,
      { $type: 'PlacePriest', priest: createPiece(G, 'Priest', 0), track: 'Air', slot: 0 },
      events,
      s,
    );
    expect(text).toBe(
      'Giants send a priest to Air (+3) · Witches gain 1pw · +3 VP (round bonus) · +3 VP (favour)',
    );
  });

  it('resource amounts are written short as in conversions', () => {
    expect(
      GameLog.abbreviated(
        'Giants pick a pass tile (Income: 2 workers; Pass: +4 VP per stronghold) · Giants income: 5 workers · Selkies income: 3 workers, 1 priest',
      ),
    ).toBe(
      'Giants pick a pass tile (Income: 2w; Pass: +4 VP per stronghold) · Giants income: 5w · Selkies income: 3w 1p',
    );
    expect(
      GameLog.abbreviated(
        'Nomads income: 3 coins, 1 worker, 2 power, 1 VP · Witches remove 2 power tokens · Witches gain 1 power',
      ),
    ).toBe('Nomads income: 3c 1w 2pw, 1 VP · Witches remove 2 power tokens · Witches gain 1pw');
  });
});
