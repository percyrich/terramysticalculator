import { describe, expect, it } from 'vitest';

import {
  CONFIG,
  DEFAULT_GAME_OPTIONS,
  GameLog,
  History,
  INITIAL_GAME_STATE,
  PASS_TILE_COUNT,
  Rules,
  TRACK_INDEX,
  createPiece,
  createPower,
  factionStartingCoins,
  gainPower,
  gameOptionsOf,
  isPlanning,
  playerNextBuilding,
  playerOf,
  withPlayer,
  type Faction,
  type GameState,
  type Move,
  type PieceKind,
} from '..';
import {
  CHOOSE_CALCULATOR,
  G,
  GIANTS_START_A,
  GIANTS_START_B,
  SOLO_START,
  TWO_PLAYER_START,
  W,
  build,
  choosing,
  concat,
  confirmed,
  end,
  getPriest,
  passTileChoice,
  play,
  playFrom,
  testPassTile,
  tilesChosen,
  toFactions,
  upgradeTo,
} from './test-helpers';

// Strict and Lenient, priest debt, setting up a game in progress, and Free play.
describe('ModeTests', () => {
  const refusal = (s: GameState, move: Move): string => {
    const result = Rules.apply(s, move);
    expect(result.issues).toHaveLength(1);
    return result.issues[0]!.message;
  };

  // A game in progress being set up with these factions (one alone: Calculator, with every pass
  // tile): every screen done, the factions confirmed, the first one selected.
  const setupStart = (...factions: readonly Faction[]): Move[] =>
    concat(
      tilesChosen(
        {
          $type: 'ChooseGame',
          game: 'TerraMystica',
          options: {
            ...DEFAULT_GAME_OPTIONS,
            setUpInProgress: true,
            calculator: factions.length === 1,
          },
        },
        factions.length > 1 ? passTileChoice(factions) : null,
      ),
      factions.map((faction): Move => ({ $type: 'AddPlayer', faction })),
      [{ $type: 'ConfirmFactions' }],
    );

  // The faction's leftmost building of that kind put on the hex.
  const putOne = (s: GameState, f: Faction, kind: PieceKind, hex: number): GameState =>
    playFrom(s, {
      $type: 'EditBuilding',
      building: playerNextBuilding(playerOf(s, f), kind)!,
      hex,
    });

  const putMany = (
    s: GameState,
    f: Faction,
    ...buildings: readonly (readonly [PieceKind, number])[]
  ): GameState => {
    let current = s;
    for (const [kind, hex] of buildings) {
      current = putOne(current, f, kind, hex);
    }
    return current;
  };

  // ---------- Strict and Lenient ----------

  it('Strict refuses a move into debt that Lenient allows with a warning', () => {
    let s = play(...SOLO_START);
    s = withPlayer(s, { ...playerOf(s, G), workers: 0 });

    const lenient = Rules.apply(s, { $type: 'ConvertWorkerToCoin', player: G });
    expect(lenient.accepted).toBe(true);
    expect(lenient.issues.some((issue) => issue.severity === 'Warning')).toBe(true);

    const strict = Rules.apply(
      { ...s, mode: 'Strict' },
      { $type: 'ConvertWorkerToCoin', player: G },
    );
    expect(strict.accepted).toBe(false);
    expect(strict.issues).toHaveLength(1);
    expect(strict.issues[0]!.message).toBe('Strict: the Giants would be in debt (-1 workers).');
  });

  it('Strict can be entered only while nobody is in debt', () => {
    const s = play(...TWO_PLAYER_START);
    const inDebt = withPlayer(s, { ...playerOf(s, G), workers: -1 });
    expect(refusal(inDebt, { $type: 'SetMode', mode: 'Strict' })).toBe(
      "Strict can't begin while the Giants are in debt (-1 workers).",
    );

    const strict = Rules.apply(s, { $type: 'SetMode', mode: 'Strict' });
    expect(strict.accepted).toBe(true);
    expect(strict.state.mode).toBe('Strict');
  });

  it('starting VP are set between the factions and Start', () => {
    const conf = play(...confirmed(W, G));
    expect(conf.phase).toBe('SettingStartingVictoryPoints');
    expect(playerOf(conf, G).victoryPoints).toBe(CONFIG.startingVictoryPoints); // with the other starting resources
    expect(playerOf(conf, G).coins).toBe(factionStartingCoins(G));
    expect(
      refusal(play(...toFactions(2)), {
        $type: 'AdjustStartingVictoryPoints',
        player: G,
        delta: 1,
      }),
    ).toBe('Starting VP are set once the factions are chosen, before the starting dwellings.');

    const s = playFrom(
      conf,
      { $type: 'AdjustStartingVictoryPoints', player: G, delta: 10 },
      { $type: 'AdjustStartingVictoryPoints', player: W, delta: -25 },
    );
    expect(playerOf(s, G).victoryPoints).toBe(30);
    expect(playerOf(s, W).victoryPoints).toBe(-5); // a high bid can take it below 0
    expect(refusal(s, { $type: 'AdjustStartingVictoryPoints', player: G, delta: 0 })).toBe(
      'Nothing to change.',
    );

    const started = playFrom(s, { $type: 'StartGame' });
    expect(started.phase).toBe('PlacingDwellings');
    expect(playerOf(started, G).victoryPoints).toBe(30);
    expect(playerOf(started, W).victoryPoints).toBe(-5);
    expect(
      Rules.apply(started, { $type: 'AdjustStartingVictoryPoints', player: G, delta: 1 }).accepted,
    ).toBe(false);
  });

  it('starting VP changes to one faction in a row are one record', () => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of confirmed(W, G)) {
      expect(history.apply(move).accepted).toBe(true);
    }
    const logAfterConfirm = history.log();
    expect(logAfterConfirm[logAfterConfirm.length - 1]!.bookmark?.name).toBe(
      History.STARTING_VICTORY_POINTS,
    );
    const adjustments: Move[] = [
      { $type: 'AdjustStartingVictoryPoints', player: G, delta: 10 },
      { $type: 'AdjustStartingVictoryPoints', player: G, delta: -1 },
      { $type: 'AdjustStartingVictoryPoints', player: W, delta: 5 },
      { $type: 'AdjustStartingVictoryPoints', player: G, delta: -3 },
    ];
    for (const move of adjustments) {
      expect(history.apply(move).accepted).toBe(true);
    }

    const log = history.log();
    expect(GameLog.describe(log[log.length - 3]!)).toBe('Giants: Starting VP 20 → 29');
    expect(GameLog.describe(log[log.length - 2]!)).toBe('Witches: Starting VP 20 → 25');
    expect(GameLog.describe(log[log.length - 1]!)).toBe('Giants: Starting VP 29 → 26');
    expect(history.undo()).toBe(true); // undoes the last record whole: one change here
    expect(history.undo()).toBe(true); // the Witches'
    expect(history.undo()).toBe(true); // both of the first two at once
    expect(playerOf(history.current, G).victoryPoints).toBe(CONFIG.startingVictoryPoints);
    expect(history.current.phase).toBe('SettingStartingVictoryPoints');
  });

  it('the Firewalkers pyro token follows their starting VP', () => {
    const fan = { ...DEFAULT_GAME_OPTIONS, landscapes: false, fanFactions: true };
    let s = playFrom(
      choosing(fan, 2),
      { $type: 'AddPlayer', faction: 'Firewalkers' },
      { $type: 'AddPlayer', faction: W },
      { $type: 'ConfirmFactions' },
    );
    expect(s.phase).toBe('ChoosingSpecialTerrain'); // the Firewalkers are a volcano faction
    s = playFrom(s, { $type: 'ChooseStartingTerrain', player: 'Firewalkers', terrain: 'Desert' });
    expect(playerOf(s, 'Firewalkers').pyro).toBe(
      CONFIG.startingVictoryPoints - CONFIG.firewalkersPyroBehind,
    );
    s = playFrom(s, {
      $type: 'AdjustStartingVictoryPoints',
      player: 'Firewalkers',
      delta: -10,
    });
    expect(playerOf(s, 'Firewalkers').pyro).toBe(10 - CONFIG.firewalkersPyroBehind);
    s = playFrom(s, {
      $type: 'AdjustStartingVictoryPoints',
      player: 'Firewalkers',
      delta: -15,
    }); // below 0: the token stays at 0
    expect(playerOf(s, 'Firewalkers').pyro).toBe(0);
  });

  it('in Strict an auction may start a faction below 20 VP', () => {
    // BGA table 144401189: the Chaos Magicians bid down to 12.
    const strict: Move = {
      $type: 'ChooseGame',
      game: 'TerraMystica',
      options: { ...DEFAULT_GAME_OPTIONS, startingMode: 'Strict' },
    };
    const moves = confirmed(W, G);
    moves[0] = strict;
    const result = Rules.apply(play(...moves), {
      $type: 'AdjustStartingVictoryPoints',
      player: G,
      delta: -8,
    });
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).victoryPoints).toBe(12);
    expect(playerOf(playFrom(result.state, { $type: 'StartGame' }), G).victoryPoints).toBe(12);

    // A bid past 20: below 0 VP, and Strict still plays on (only coins, workers and priests owed are refused).
    const below = Rules.apply(play(...moves), {
      $type: 'AdjustStartingVictoryPoints',
      player: G,
      delta: -23,
    });
    expect(below.accepted).toBe(true);
    const playing = playFrom(below.state, { $type: 'StartGame' });
    expect(playing.mode).toBe('Strict');
    expect(playerOf(playing, G).victoryPoints).toBe(-3);
    expect(Rules.apply(playing, { $type: 'SetMode', mode: 'Lenient' }).accepted).toBe(true);
    expect(
      Rules.apply({ ...playing, mode: 'Lenient' }, { $type: 'SetMode', mode: 'Strict' }).accepted,
    ).toBe(true);
  });

  it('back at session start a Calculator game can follow a normal one', () => {
    const history = new History(INITIAL_GAME_STATE);
    for (const move of TWO_PLAYER_START) {
      expect(history.apply(move).accepted).toBe(true);
    }
    const startBookmark = history
      .map()
      .vertices.map((v) => v.bookmark)
      .find((b) => b !== null && b.name === History.SESSION_START)!;
    expect(history.jumpTo(startBookmark)).toBe(true);

    expect(history.apply(CHOOSE_CALCULATOR).accepted).toBe(true);
    expect(gameOptionsOf(history.current).calculator).toBe(true);
    expect(history.current.mode).toBe('Free');
    for (const move of toFactions({ ...DEFAULT_GAME_OPTIONS, calculator: true }).slice(1)) {
      // the map, the tiles
      expect(history.apply(move).accepted).toBe(true);
    }
    expect(history.apply({ $type: 'AddPlayer', faction: G }).accepted).toBe(true);
    expect(history.apply({ $type: 'AddPlayer', faction: W }).accepted).toBe(false);
    expect(history.apply({ $type: 'ConfirmFactions' }).accepted).toBe(true);
    expect(history.current.phase).toBe('PlacingDwellings'); // Calculator: no starting VP step
  });

  // Calculator's pass tiles: none (all of them), or at least as many as a two-player game has.
  it("in Calculator the pass tiles are all or at least a two-player game's", () => {
    const s = play(
      CHOOSE_CALCULATOR,
      { $type: 'ChooseMap', map: 'Original' },
      { $type: 'ConfirmRoundTiles' },
    );
    expect(s.phase).toBe('ChoosingPassTiles');
    const four = playFrom(
      s,
      { $type: 'AddPassTile', tile: 0 },
      { $type: 'AddPassTile', tile: 1 },
      { $type: 'AddPassTile', tile: 2 },
      { $type: 'AddPassTile', tile: 3 },
    );
    expect(refusal(four, { $type: 'ConfirmPassTiles' })).toBe(
      `Choose at least ${2 + CONFIG.extraPassTiles} pass tiles, or none for all of them.`,
    );
    expect(
      Rules.apply(playFrom(four, { $type: 'AddPassTile', tile: 4 }), { $type: 'ConfirmPassTiles' })
        .accepted,
    ).toBe(true);
    const nine = playFrom(
      four,
      { $type: 'AddPassTile', tile: 4 },
      { $type: 'AddPassTile', tile: 5 },
      { $type: 'AddPassTile', tile: 6 },
      { $type: 'AddPassTile', tile: 7 },
      { $type: 'AddPassTile', tile: 8 },
      { $type: 'ConfirmPassTiles' },
    ); // no most
    expect(nine.passTileBank).toHaveLength(9);
    expect(nine.factionCount).toBe(1); // Calculator: one faction, however many pass tiles
    const all = playFrom(s, { $type: 'ConfirmPassTiles' }); // none: all of them, in tile order
    expect(all.passTileBank).toEqual(Array.from({ length: PASS_TILE_COUNT }, (_, t) => t));
  });

  it('in Calculator a new action ends the turn before it', () => {
    const s = playFrom(
      {
        ...play(...SOLO_START),
        players: play(...SOLO_START).players.map((p) => ({ ...p, power: createPower(0, 0, 12) })),
      },
      getPriest(G),
      { $type: 'PlacePriest', priest: createPiece(G, 'Priest', 0), track: 'Fire', slot: 4 }, // the slot whose priest returns
    );
    expect(s.priestZones[TRACK_INDEX.Fire]![4]).not.toBeNull();

    const next = Rules.apply(s, build(G, 2, 4)); // no End turn in between
    expect(next.accepted).toBe(true);
    expect(next.state.priestZones[TRACK_INDEX.Fire]![4]).toBeNull();
    expect(playerOf(next.state, G).priestSupply).toContainEqual(createPiece(G, 'Priest', 0));
  });

  it('in Calculator the plus-one panel gives a coin, worker, priest or power', () => {
    let s = play(...SOLO_START);
    const before = playerOf(s, G);
    s = playFrom(
      s,
      { $type: 'CalculatorGain', player: G, kind: 'Coin' },
      { $type: 'CalculatorGain', player: G, kind: 'Worker' },
      { $type: 'CalculatorGain', player: G, kind: 'Priest' },
      { $type: 'CalculatorGain', player: G, kind: 'Power' },
    );
    expect(playerOf(s, G).coins).toBe(before.coins + 1);
    expect(playerOf(s, G).workers).toBe(before.workers + 1);
    expect(playerOf(s, G).priests).toHaveLength(before.priests.length + 1);
    expect(playerOf(s, G).power).toEqual(gainPower(before.power, 1));
    expect(s.actionTaken).toBe(false); // not an action

    const full = withPlayer(s, { ...playerOf(s, G), power: createPower(0, 0, 12) });
    expect(Rules.apply(full, { $type: 'CalculatorGain', player: G, kind: 'Power' }).accepted).toBe(
      false,
    );
    expect(
      Rules.apply(play(...TWO_PLAYER_START), {
        $type: 'CalculatorGain',
        player: 'Giants',
        kind: 'Coin',
      }).accepted,
    ).toBe(false); // not Calculator
  });

  it('Calculator Strict refuses debt and gives only power', () => {
    const s = play(...SOLO_START);
    const strict: GameState = {
      ...s,
      chosenOptions: { ...gameOptionsOf(s), calculatorStrict: true },
    };
    expect(refusal(strict, { $type: 'CalculatorGain', player: G, kind: 'Coin' })).toBe(
      'Calculator Strict gives power only.',
    );
    playFrom(strict, { $type: 'CalculatorGain', player: G, kind: 'Power' });
    expect(
      refusal(withPlayer(strict, { ...playerOf(strict, G), workers: 0 }), {
        $type: 'ConvertWorkerToCoin',
        player: G,
      }),
    ).toMatch(/^Strict:/);
    playFrom(withPlayer(s, { ...playerOf(s, G), workers: 0 }), {
      $type: 'ConvertWorkerToCoin',
      player: G,
    }); // plain Calculator: debt allowed
  });

  it('in Calculator a coin can be taken off a pass tile in the bank', () => {
    const s = play(...SOLO_START);
    const tile = s.passTileBank.find(
      (t): t is number => t !== null && (s.passTileCoins[t] ?? 0) > 0,
    )!;
    const taken = playFrom(s, { $type: 'TakePassTileCoin', tile });
    expect(taken.passTileCoins[tile]).toBe(s.passTileCoins[tile]! - 1);
    const coins = s.passTileCoins.slice();
    coins[tile] = 0;
    const none: GameState = { ...s, passTileCoins: coins };
    expect(refusal(none, { $type: 'TakePassTileCoin', tile })).toBe(
      'There is no coin on that pass tile.',
    );
  });

  it('the starting mode is a game option', () => {
    const s = play({
      $type: 'ChooseGame',
      game: 'TerraMystica',
      options: { ...DEFAULT_GAME_OPTIONS, startingMode: 'Strict' },
    });
    expect(s.mode).toBe('Strict');
    expect(
      Rules.apply(INITIAL_GAME_STATE, {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: { ...DEFAULT_GAME_OPTIONS, startingMode: 'Free', setUpInProgress: true },
      }).accepted,
    ).toBe(false);
  });

  // ---------- Priest debt ----------

  it('a priest gained pays back a priest owed', () => {
    let owing = playFrom(play(...SOLO_START), { $type: 'UpgradeSpades', player: G });
    expect(playerOf(owing, G).priestDebt).toBe(1);
    owing = withPlayer(owing, { ...playerOf(owing, G), power: createPower(0, 0, 12) });

    const paid = Rules.apply(owing, getPriest(G));
    expect(paid.accepted).toBe(true);
    expect(playerOf(paid.state, G).priestDebt).toBe(0);
    expect(playerOf(paid.state, G).priests).toHaveLength(0);
    expect(playerOf(paid.state, G).priestSupply).toEqual(playerOf(owing, G).priestSupply);
    expect(paid.events).toContainEqual({ kind: 'PriestDebtPaid', faction: G, debt: 0 });
  });

  it('a priest owed is paid back even with the supply empty', () => {
    let s = play(...SOLO_START);
    s = withPlayer(s, {
      ...playerOf(s, G),
      priestDebt: 1,
      priestSupply: [],
      power: createPower(0, 0, 12),
    });

    const result = Rules.apply(s, getPriest(G));
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).priestDebt).toBe(0);
    expect(result.issues).toHaveLength(0);
  });

  it('Strict refuses a priest owed', () => {
    const s: GameState = { ...play(...SOLO_START), mode: 'Strict' };
    const result = Rules.apply(s, { $type: 'UpgradeSpades', player: G });
    expect(result.accepted).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toContain('1 priest');
  });

  // ---------- Setting up a game in progress ----------

  it('setting up fills and empties the Treasurers Safe', () => {
    const Tr: Faction = 'Treasurers';
    let s = play(
      ...concat(
        tilesChosen({
          $type: 'ChooseGame',
          game: 'TerraMystica',
          options: {
            ...DEFAULT_GAME_OPTIONS,
            setUpInProgress: true,
            calculator: true,
            landscapes: false,
            fanFactions: true,
          },
        }),
        [{ $type: 'AddPlayer', faction: Tr }, { $type: 'ConfirmFactions' }],
      ),
    );
    expect(s.phase).toBe('SettingUp');
    const supply = playerOf(s, Tr).priestSupply.length;
    s = playFrom(
      s,
      { $type: 'EditSafe', player: Tr, coins: 3, workers: 0, priests: 0 },
      { $type: 'EditSafe', player: Tr, coins: 0, workers: 2, priests: 0 },
      { $type: 'EditSafe', player: Tr, coins: 0, workers: 0, priests: 2 },
    );
    expect([
      playerOf(s, Tr).safeCoins,
      playerOf(s, Tr).safeWorkers,
      (playerOf(s, Tr).safePriests ?? []).length,
    ]).toEqual([3, 2, 2]);
    expect(playerOf(s, Tr).priestSupply).toHaveLength(supply - 2); // the priests came from the supply

    s = playFrom(s, { $type: 'EditSafe', player: Tr, coins: -10, workers: 0, priests: -1 }); // never below 0; a priest back to the supply
    expect([
      playerOf(s, Tr).safeCoins,
      playerOf(s, Tr).safeWorkers,
      (playerOf(s, Tr).safePriests ?? []).length,
    ]).toEqual([0, 2, 1]);
    expect(playerOf(s, Tr).priestSupply).toHaveLength(supply - 1);
    expect(
      Rules.apply(s, { $type: 'EditSafe', player: Tr, coins: -1, workers: 0, priests: 0 }).accepted,
    ).toBe(false); // no coins left in it
    expect(
      Rules.apply(play(...setupStart(G)), {
        $type: 'EditSafe',
        player: G,
        coins: 1,
        workers: 0,
        priests: 0,
      }).accepted,
    ).toBe(false); // only the Treasurers
  });

  it('setting up skips the turn order and the starting dwellings', () => {
    const s = play(...setupStart(G, W));
    expect(s.phase).toBe('SettingUp');
    expect(s.turnOrder).toEqual([G, W]);
    expect(s.activePlayer).toBe(G);
    expect(playerOf(s, G).coins).toBe(15);
    expect(playerOf(s, W).victoryPoints).toBe(20);
    expect(s.map.every((piece) => piece === null)).toBe(true);
    expect(Rules.apply(s, build(G, 0, GIANTS_START_A)).accepted).toBe(false);

    expect(playFrom(s, { $type: 'SelectFaction', faction: W }).activePlayer).toBe(W);
  });

  it('resources never go below zero except VP', () => {
    const s = playFrom(
      play(...setupStart(G)),
      { $type: 'EditResource', player: G, resource: 'Coins', delta: -20 },
      { $type: 'EditResource', player: G, resource: 'VictoryPoints', delta: -25 },
    );
    expect(playerOf(s, G).coins).toBe(0);
    expect(playerOf(s, G).victoryPoints).toBe(-5);
    expect(
      Rules.apply(s, { $type: 'EditResource', player: G, resource: 'Coins', delta: -1 }).accepted,
    ).toBe(false);
  });

  it('a building terraforms its hex and replaces whatever stood there', () => {
    let s = putOne(play(...setupStart(G, W)), G, 'Dwelling', 6);
    expect(s.hexTerrain[6]).toBe('Wasteland');
    expect(s.map[6]!.owner).toBe(G);

    s = putOne(s, W, 'Dwelling', 6);
    expect(s.map[6]!.owner).toBe(W);
    expect(s.hexTerrain[6]).toBe('Forest');
    expect(playerOf(s, G).dwellingBank.every((slot) => slot !== null)).toBe(true); // the Giants' dwelling went back to its board

    const back = playFrom(s, { $type: 'EditBuilding', building: s.map[6]!, hex: null });
    expect(back.map[6]).toBeNull();
    expect(back.hexTerrain[6]).toBe('Forest');
  });

  it('a priest in a zone carries its steps both ways', () => {
    const s = play(...setupStart(G));
    const priest = playerOf(s, G).priestSupply[0]!;
    const placed = playFrom(s, { $type: 'EditPlacePriest', priest, track: 'Water', slot: 0 });
    expect(playerOf(placed, G).trackSteps[TRACK_INDEX.Water]).toBe(3);
    expect(playerOf(placed, G).power).toEqual(playerOf(s, G).power); // no power for the steps

    const returned = playFrom(placed, { $type: 'EditReturnPriest', priest });
    expect(playerOf(returned, G).trackSteps[TRACK_INDEX.Water]).toBe(0);
    expect(playerOf(returned, G).priestSupply).toHaveLength(playerOf(s, G).priestSupply.length);
    expect(
      Rules.apply(s, { $type: 'EditPlacePriest', priest, track: 'Water', slot: 4 }).accepted,
    ).toBe(false); // a returning slot
  });

  it('favors follow the temples and sanctuary', () => {
    let s = play(...setupStart(G));
    expect(refusal(s, { $type: 'EditFavor', player: G, favor: 0, take: true })).toBe(
      'The Giants have no favour to take: their buildings give 0.',
    );

    s = putOne(s, G, 'Temple', 5);
    expect(Rules.favorsToClaim(s, G)).toBe(1);
    expect(playerOf(s, G).favorsOwed).toBe(1); // a blank favor on the board
    const taken = playFrom(s, { $type: 'EditFavor', player: G, favor: 0, take: true });
    expect(Rules.favorsToClaim(taken, G)).toBe(0);
    expect(playerOf(taken, G).favorsOwed).toBe(0);
    expect(
      Rules.apply(taken, { $type: 'EditFavor', player: G, favor: 1, take: true }).accepted,
    ).toBe(false);

    const templeGone = playFrom(taken, {
      $type: 'EditBuilding',
      building: taken.map[5]!,
      hex: null,
    });
    expect(Rules.favorsOver(templeGone, G)).toBe(1);
    expect(
      Rules.setupIssues(templeGone).some((issue) => issue.startsWith('Too many favours: Giants')),
    ).toBe(true);
  });

  it('a sanctuary counts the temple it was upgraded from', () => {
    let s = putOne(play(...setupStart(G)), G, 'Sanctuary', 5);
    expect(Rules.favorsDue(s, G)).toBe(2);
    expect(playerOf(s, G).favorsOwed).toBe(2);
    s = putOne(s, G, 'Temple', 6);
    expect(Rules.favorsToClaim(s, G)).toBe(3);

    const chaos = putOne(play(...setupStart('ChaosMagicians')), 'ChaosMagicians', 'Sanctuary', 5);
    expect(Rules.favorsDue(chaos, 'ChaosMagicians')).toBe(4); // two for each
  });

  it('a town needs a key and a group that stops being a town loses it', () => {
    const s = putMany(
      play(...setupStart(G)),
      G,
      ['TradingPost', 0],
      ['TradingPost', 1],
      ['TradingPost', 2],
      ['Dwelling', 3],
    );
    const pending = Rules.pendingTowns(s, G);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toEqual([0, 1, 2, 3]);
    expect(Rules.setupIssues(s)).toContain('Town without a key: Giants at A1');

    const keyed = playFrom(s, { $type: 'EditPlaceKey', player: G, token: 0, hex: 1 });
    expect(Rules.pendingTowns(keyed, G)).toHaveLength(0);
    expect(playerOf(keyed, G).keys).toBe(1);
    expect(playerOf(keyed, G).townHexes).toEqual([0, 1, 2, 3]);

    const broken = Rules.apply(keyed, {
      $type: 'EditBuilding',
      building: keyed.map[3]!,
      hex: null,
    });
    expect(broken.accepted).toBe(true);
    expect(broken.state.placedKeys).toHaveLength(0);
    expect(playerOf(broken.state, G).keys).toBe(0);
    expect(broken.events.some((e) => e.kind === 'KeyRemoved')).toBe(true);
  });

  it('a second key needs a group that splits into two towns', () => {
    // 14 power in 7 buildings: never two towns of 4.
    let one = putMany(
      play(...setupStart(G)),
      G,
      ['TradingPost', 0],
      ['TradingPost', 1],
      ['TradingPost', 2],
      ['TradingPost', 3],
      ['Temple', 4],
      ['Temple', 5],
      ['Temple', 6],
    );
    one = playFrom(one, { $type: 'EditPlaceKey', player: G, token: 0, hex: 0 });
    expect(Rules.apply(one, { $type: 'EditPlaceKey', player: G, token: 0, hex: 6 }).accepted).toBe(
      false,
    );

    // Two towns of 8 and 9 power joined by a dwelling at 4: taking it away splits them.
    let two = putMany(
      play(...setupStart(G)),
      G,
      ['TradingPost', 0],
      ['TradingPost', 1],
      ['TradingPost', 2],
      ['Temple', 3],
      ['Dwelling', 4],
      ['TradingPost', 5],
      ['Temple', 6],
      ['Temple', 7],
      ['Stronghold', 8],
    );
    two = playFrom(
      two,
      { $type: 'EditPlaceKey', player: G, token: 0, hex: 0 },
      { $type: 'EditPlaceKey', player: G, token: 0, hex: 8 },
    );
    expect(two.placedKeys).toHaveLength(2);
    expect(Rules.setupIssues(two).some((issue) => issue.startsWith('Too many keys'))).toBe(false);
  });

  it('Done lists what is missing then leads to the turn order step', () => {
    let s = play(...setupStart(G));
    const refused = Rules.apply(s, { $type: 'FinishSetup' });
    expect(refused.accepted).toBe(false);
    expect(s.round).toBe(1); // round 1 unless set
    expect(refused.issues.map((issue) => issue.message)).toEqual([
      'No pass tile: Giants',
      'Too few buildings: Giants (0 on the map, 2 to start with)',
    ]);

    s = playFrom(
      s,
      { $type: 'SetRound', round: 3 },
      { $type: 'EditPassTile', player: G, tile: testPassTile(G) },
    );
    s = putMany(s, G, ['Dwelling', GIANTS_START_A], ['Dwelling', GIANTS_START_B]);
    expect(Rules.setupIssues(s)).toHaveLength(0);

    const playing = playFrom(s, { $type: 'FinishSetup' }); // Calculator: no turn-order step, Free at once
    expect(playing.phase).toBe('Playing');
    expect(isPlanning(playing)).toBe(true);
    expect(playing.round).toBe(3);
    expect(playing.activePlayer).toBe(G);
    expect(playerOf(playing, G).coins).toBe(15); // no income: the round is under way
  });

  it('repeated edits of one value are one record and one undo', () => {
    const history = new History(play(...setupStart(G)));
    for (let i = 0; i < 7; i++) {
      expect(
        history.apply({ $type: 'EditResource', player: G, resource: 'Coins', delta: 1 }).accepted,
      ).toBe(true);
    }
    const log = history.log();
    expect(log).toHaveLength(2);
    expect(GameLog.describe(log[log.length - 1]!)).toBe('Giants coins 15 → 22');

    history.apply({ $type: 'EditResource', player: G, resource: 'Workers', delta: 1 });
    history.apply({ $type: 'EditResource', player: G, resource: 'Coins', delta: 1 });
    expect(history.log()).toHaveLength(4);

    history.undo();
    history.undo();
    history.undo();
    expect(playerOf(history.current, G).coins).toBe(15);
  });

  // ---------- Free play ----------

  it('Free play takes any number of actions and hands the turn back', () => {
    const history = new History(play(...TWO_PLAYER_START));
    expect(history.apply({ $type: 'BurnPower', player: W }).accepted).toBe(true);
    expect(history.apply({ $type: 'SetMode', mode: 'Free' }).accepted).toBe(true);
    expect(isPlanning(history.current)).toBe(true);
    const logAfterFree = history.log();
    expect(logAfterFree[logAfterFree.length - 2]!.bookmark).not.toBeNull(); // where Free began

    expect(history.apply({ $type: 'SelectFaction', faction: G }).accepted).toBe(true);
    expect(history.apply(upgradeTo(G, 'TradingPost', 0, GIANTS_START_A)).accepted).toBe(true);
    expect(history.apply(upgradeTo(G, 'TradingPost', 1, GIANTS_START_B)).accepted).toBe(true); // a second action at once
    expect(history.apply(end(G)).accepted).toBe(true);
    expect(history.current.activePlayer).toBe(G);
    const logAfterEnd = history.log();
    expect(
      GameLog.describe(logAfterEnd[logAfterEnd.length - 2]!)
        .split(' · ')[0]!
        .endsWith('(Free)'),
    ).toBe(true);

    expect(history.apply({ $type: 'SetMode', mode: 'Lenient' }).accepted).toBe(true);
    const s = history.current;
    expect(isPlanning(s)).toBe(false);
    expect(s.activePlayer).toBe(W);
    expect(s.actionTaken).toBe(false);
    expect(s.map[GIANTS_START_B]!.kind).toBe('TradingPost');
  });

  it('leaving Free for Strict runs the checks', () => {
    let s = play(...TWO_PLAYER_START);
    s = withPlayer(s, { ...playerOf(s, G), coins: 0 });
    s = playFrom(
      s,
      { $type: 'SetMode', mode: 'Free' },
      { $type: 'SelectFaction', faction: G },
      upgradeTo(G, 'TradingPost', 0, GIANTS_START_A),
    );
    expect(playerOf(s, G).coins).toBeLessThan(0);

    const strict = Rules.apply(s, { $type: 'SetMode', mode: 'Strict' });
    expect(strict.accepted).toBe(false);
    expect(strict.issues).toHaveLength(1);
    expect(strict.issues[0]!.message).toBe(
      "Strict can't begin while the Giants are in debt (-6 coins).",
    );
  });
});
