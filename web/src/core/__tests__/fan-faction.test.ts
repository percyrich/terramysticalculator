import { describe, expect, it } from 'vitest';

import {
  CONFIG,
  DEFAULT_GAME_OPTIONS,
  EMPTY_NEUTRAL_BOARD,
  EndGame,
  FAVORS,
  GameLog,
  History,
  POWER_ACTIONS,
  ROUND_TILES,
  Rules,
  TRACK_INDEX,
  addCost,
  addIncome,
  createCost,
  createIncome,
  createPiece,
  createPower,
  factionBuildingCost,
  formatIncome,
  incomeTrackVictoryPoints,
  neutralsOf,
  playerIncome,
  playerNextBuilding,
  playerOf,
  playerSpadeCost,
  withPlayer,
  type Faction,
  type GameEvent,
  type GameOptions,
  type GameState,
  type Move,
  type PieceKind,
} from '..';
import {
  G,
  TEST_ROUND_TILES,
  W,
  build,
  charged,
  choosing,
  concat,
  end,
  getPriest,
  passAndEnd,
  passKeeping,
  picks,
  placing,
  play,
  playFrom,
  solo,
  startAt,
  upgradeTo,
} from './test-helpers';

// Fan faction tests without Fire & Ice (rules/fan-factions; those with it are in
// fan-faction-fire-and-ice.test.ts). Most tests start one faction alone (solo, Calculator, Free
// play) on the base map with the fan factions chosen instead of the special landscapes.
// Home hexes: Wasteland 5 and 112; Desert 4 and 88; Plains 16 and 107; Swamp 17 and 101; Lake 3
// and 89; Forest 9 and 60; Mountain 1 and 108. Next to 3: 2 Forest, 4 Desert, 16 Plains. Next to
// 9: 10 Lake. Next to 16: 4 Desert.
describe('FanFactionTests', () => {
  const Ar: Faction = 'Architects';
  const Tr: Faction = 'Treasurers';
  const Dj: Faction = 'Djinni';
  const Av: Faction = 'Archivists';
  const TT: Faction = 'TimeTravellers';
  const Pr: Faction = 'Prospectors';
  const Gb: Faction = 'Goblins';
  const Wi: Faction = 'Wisps';
  const CD: Faction = 'ChashDallah';
  const En: Faction = 'Enlightened';
  const Co: Faction = 'Conspirators';
  const Dy: Faction = 'DynionGeifr';

  const FAN_OPTIONS: GameOptions = {
    ...DEFAULT_GAME_OPTIONS,
    calculator: true,
    landscapes: false,
    fanFactions: true,
  };

  // Same setup as TradingPostTests.Setup
  const TRADING_POST_SETUP: readonly Move[] = concat(
    placing(W, G),
    [startAt(W, 0, 31), startAt(G, 0, 43), startAt(G, 1, 5), startAt(W, 1, 9)],
    picks(W, G),
    passAndEnd(W),
  );

  // solo (test-helpers) with the fan factions in the game.
  const fanSolo = (f: Faction, ...hexes: number[]): Move[] => {
    const moves = solo(f, ...hexes);
    moves[0] = { $type: 'ChooseGame', game: 'TerraMystica', options: FAN_OPTIONS };
    return moves;
  };

  // The Djinni alone on 4 and 88, their starting steps on Water.
  const djinniStart = (): GameState => {
    const moves = fanSolo(Dj, 4, 88);
    moves.splice(moves.length - 1, 0, {
      $type: 'TakeStartingSteps',
      player: Dj,
      track: 'Water',
    }); // before the pass tile is picked
    return play(...moves);
  };

  let nextNumber = 50; // piece numbers for buildings put down by the tests (only IDs)

  const put = (
    s: GameState,
    f: Faction,
    ...buildings: readonly (readonly [number, PieceKind])[]
  ): GameState => {
    const map = s.map.slice();
    for (const [hex, kind] of buildings) {
      map[hex] = createPiece(f, kind, nextNumber++);
    }
    return { ...s, map };
  };

  const withTradingPost = (s: GameState, f: Faction, hex: number): GameState => {
    const tpBank = playerOf(s, f).tradingPostBank.slice();
    tpBank[0] = null;
    const map = s.map.slice();
    map[hex] = createPiece(f, 'TradingPost', 0);
    return { ...withPlayer(s, { ...playerOf(s, f), tradingPostBank: tpBank }), map };
  };

  const withStronghold = (s: GameState, f: Faction): GameState =>
    withPlayer(s, {
      ...playerOf(s, f),
      strongholdBank: Array.from({ length: CONFIG.strongholdsPerPlayer }, () => null),
    });

  const rich = (s: GameState, f: Faction): GameState =>
    withPlayer(s, { ...playerOf(s, f), coins: 30, workers: 30 });

  const refusal = (s: GameState, move: Move): string => {
    const result = Rules.apply(s, move);
    expect(result.issues).toHaveLength(1);
    return result.issues[0]!.message;
  };

  // ---------- Joining ----------

  it('fan factions join only with their option and once playable', () => {
    expect(
      refusal(choosing({ ...DEFAULT_GAME_OPTIONS, calculator: true }), {
        $type: 'AddPlayer',
        faction: Dj,
      }),
    ).toBe('The Djinni are a fan faction, and the fan factions are not in this game.');
    const fan = choosing(FAN_OPTIONS);
    expect(Rules.apply(fan, { $type: 'AddPlayer', faction: 'Selkies' }).accepted).toBe(true);
    expect(
      refusal(choosing({ ...FAN_OPTIONS, fireAndIce: false }), {
        $type: 'AddPlayer',
        faction: 'Selkies',
      }),
    ).toBe('The Selkies are from Fire & Ice, which is not in this game.');
    expect(Rules.apply(fan, { $type: 'AddPlayer', faction: Dj }).accepted).toBe(true);
  });

  it('the Archivists add a pass tile to the game', () => {
    const s = playFrom(
      choosing({ ...FAN_OPTIONS, calculator: false }, 2),
      { $type: 'AddPlayer', faction: Av },
      { $type: 'AddPassTile', tile: 8 },
      { $type: 'AddPlayer', faction: G },
    );
    expect(s.passTileBank).toHaveLength(2 + CONFIG.extraPassTiles + 1);
    expect(s.factionCount).toBe(2);
  });

  // ---------- Djinni ----------

  it('Djinni take their starting steps after their dwellings before the pass tiles', () => {
    const moves = fanSolo(Dj, 4, 88);
    const placed = play(...moves.slice(0, -1));
    expect(placed.phase).toBe('PlacingDwellings'); // their turn among the last placements
    expect(Rules.isStartingStepsTurn(placed)).toBe(true);
    expect(
      refusal(placed, {
        $type: 'PlaceStartingDwelling',
        dwelling: createPiece(Dj, 'Dwelling', 2),
        hex: 16,
      }),
    ).toBe('The Djinni choose the track for their starting steps now.');
    const before = playerOf(placed, Dj).trackSteps[TRACK_INDEX.Water]!;
    const started = playFrom(
      placed,
      { $type: 'TakeStartingSteps', player: Dj, track: 'Water' },
      moves[moves.length - 1]!,
    );
    expect(playerOf(started, Dj).trackSteps[TRACK_INDEX.Water]).toBe(
      before + CONFIG.djinniStartingSteps,
    );
    expect(playerOf(started, Dj).startingStepsOwed).toBe(0);
  });

  it('Djinni swap two trackers for a lamp', () => {
    const s = djinniStart();
    const water = playerOf(s, Dj).trackSteps[TRACK_INDEX.Water]!;
    const fire = playerOf(s, Dj).trackSteps[TRACK_INDEX.Fire]!;
    const move: Move = { $type: 'SwapTracks', player: Dj, a: 'Water', b: 'Fire' };
    const result = Rules.apply(s, move);
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, Dj).trackSteps[TRACK_INDEX.Water]).toBe(fire);
    expect(playerOf(result.state, Dj).trackSteps[TRACK_INDEX.Fire]).toBe(water);
    expect(playerOf(result.state, Dj).lamps).toBe(CONFIG.djinniLamps - 1);
    expect(GameLog.describeMove(s, move, result.events, result.state)).toBe(
      'Djinni swap their Water and Fire steps (book action)',
    );

    expect(refusal(withPlayer(s, { ...playerOf(s, Dj), lamps: 0 }), move)).toBe(
      'The Djinni have no magic lamp left.',
    );
  });

  // ---------- Time Travellers ----------

  it('Time Travellers score the previous and next round tiles', () => {
    const s = play(...fanSolo(TT, 16, 107)); // round 1: round 6's tile and round 2's
    expect(Rules.scoringTiles(s, TT)).toEqual([
      ROUND_TILES[TEST_ROUND_TILES[5]!]!,
      ROUND_TILES[TEST_ROUND_TILES[1]!]!,
    ]);
    expect(Rules.scoringTiles(s, Pr)).toEqual([ROUND_TILES[TEST_ROUND_TILES[0]!]!]);
  });

  // ---------- Prospectors ----------

  it('Prospectors pay coins for spades and gain a point and power for each', () => {
    let s = play(...fanSolo(Pr, 16, 107));
    s = withPlayer(s, { ...playerOf(s, Pr), coins: 20, power: createPower(5, 7, 0) });
    const after = playFrom(s, { $type: 'TransformTerrain', player: Pr, hex: 4, to: 'Plains' }); // Desert to Plains: 1 spade
    expect(playerOf(after, Pr).coins).toBe(20 - CONFIG.prospectorsSpadeCoins);
    expect(playerOf(after, Pr).workers).toBe(playerOf(s, Pr).workers);
    expect(playerOf(after, Pr).victoryPoints).toBe(
      playerOf(s, Pr).victoryPoints + CONFIG.prospectorsVictoryPointsPerSpade,
    );
    expect(playerOf(after, Pr).power).toEqual(createPower(4, 8, 0));
  });

  it('Prospectors golden spades do not score the spade round tile', () => {
    let s = play(...fanSolo(Pr, 16, 107));
    s = {
      ...withPlayer(s, { ...playerOf(s, Pr), coins: 20 }),
      chosenRoundTiles: [4, 0, 1, 2, 3, 6], // round 1: 2 VP a spade
    };
    const after = playFrom(s, { $type: 'TransformTerrain', player: Pr, hex: 4, to: 'Plains' }); // Desert to Plains: 1 spade
    expect(playerOf(after, Pr).victoryPoints).toBe(
      playerOf(s, Pr).victoryPoints + CONFIG.prospectorsVictoryPointsPerSpade,
    ); // as on BGA (table 932291383)
  });

  it('Prospectors take a priest for every spade they are given', () => {
    const s = charged(play(...fanSolo(Pr, 16, 107)));
    const after = playFrom(s, { $type: 'TakePowerAction', player: Pr, action: 5 }); // 2 spades
    expect(playerOf(after, Pr).priests).toHaveLength(playerOf(s, Pr).priests.length + 2);
    expect(playerOf(after, Pr).spadesOwed).toBe(0);
  });

  it('Prospectors spades given as priests still score the spade round tile', () => {
    // As on BGA (table 433470452 #110: 2 spades from the power action, 2 priests, +4 VP on a 2-VP-a-spade tile).
    const s: GameState = {
      ...charged(play(...fanSolo(Pr, 16, 107))),
      chosenRoundTiles: [4, 0, 1, 2, 3, 6],
    };
    const after = playFrom(s, { $type: 'TakePowerAction', player: Pr, action: 5 }); // 2 spades
    expect(playerOf(after, Pr).victoryPoints).toBe(playerOf(s, Pr).victoryPoints + 4);
  });

  // ---------- Goblins ----------

  it('Goblins spend a treasure for power by their dwellings', () => {
    let s = play(...fanSolo(Gb, 17, 101));
    s = withPlayer(s, { ...playerOf(s, Gb), power: createPower(5, 7, 0) });
    const after = playFrom(s, { $type: 'SpendTreasure', player: Gb, kind: 'Dwelling' });
    expect(playerOf(after, Gb).power).toEqual(createPower(3, 9, 0)); // 2 dwellings
    expect(playerOf(after, Gb).treasures).toBe(CONFIG.goblinsStartingTreasures - 1);
    expect(
      refusal(withPlayer(s, { ...playerOf(s, Gb), treasures: 0 }), {
        $type: 'SpendTreasure',
        player: Gb,
        kind: 'Dwelling',
      }),
    ).toBe('The Goblins have no treasure left.');
    expect(refusal(s, { $type: 'SpendTreasure', player: Gb, kind: 'Temple' })).toBe(
      'The Goblins have no temple on the map.',
    );
  });

  it.each([
    ['Dwelling', 'Dwelling', 'dwellings (2pw)'],
    ['TradingPost', 'TradingPost', 'trading posts (4c)'],
    ['Temple', 'Temple', 'temples (2w)'],
    ['Stronghold', 'Stronghold', 'stronghold/sanctuary (2 cult steps)'],
    ['Stronghold', 'Sanctuary', 'stronghold/sanctuary (4 cult steps)'],
  ] as const)(
    'the log says what the Goblins treasure brought (%s / %s -> %s)',
    (row, builtKind, said) => {
      let s = put(play(...fanSolo(Gb, 17, 101)), Gb, [17, builtKind], [101, builtKind]);
      s = withPlayer(s, { ...playerOf(s, Gb), power: createPower(5, 7, 0) });
      const move: Move = { $type: 'SpendTreasure', player: Gb, kind: row };
      const result = Rules.apply(s, move);
      expect(result.accepted).toBe(true);
      const described = GameLog.describeMove(s, move, result.events, result.state);
      expect(described.split(GameLog.separator)[0]).toBe(
        `Goblins spend a treasure on their ${said}`,
      );
      expect(described).not.toContain('may take a cult step');
    },
  );

  it('Goblins find a treasure with every temple', () => {
    const s = rich(withTradingPost(play(...fanSolo(Gb, 17, 101)), Gb, 17), Gb);
    const after = playFrom(s, upgradeTo(Gb, 'Temple', 0, 17));
    expect(playerOf(after, Gb).treasures).toBe(playerOf(s, Gb).treasures + 1);
  });

  // ---------- Wisps ----------

  it('Wisps get a spade next to every new trading post', () => {
    const s = playFrom(rich(play(...fanSolo(Wi, 3, 89)), Wi), upgradeTo(Wi, 'TradingPost', 0, 3));
    expect(s.spadeAnchorHex).toBe(3);
    expect(playerOf(s, Wi).spadesOwed).toBe(1);
    expect(refusal(s, { $type: 'SpendSpades', player: Wi, hex: 90, to: 'Swamp' })).toBe(
      "The Wisps' free spade goes on a hex next to their new trading post.",
    );
    expect(refusal(s, { $type: 'SpendSpades', player: Wi, hex: 4, to: 'Lake' })).toBe(
      "The Wisps' free spade can't be topped up: choose a terrain 1 spade away.",
    ); // Desert to Lake: 3 spades

    const spent = playFrom(s, { $type: 'SpendSpades', player: Wi, hex: 16, to: 'Swamp' }); // Plains to Swamp: 1 spade
    expect(spent.hexTerrain[16]).toBe('Swamp');
    expect(spent.spadeAnchorHex).toBeNull();
    expect(playerOf(spent, Wi).spadesOwed).toBe(0);
    expect(spent.map[16]).toBeNull(); // nothing built there
  });

  it('the Wisps spade may go across their bridge', () => {
    // 89 and 64 are joined by a bridge across rivers 76 and 77 (BGA table 932291383: the spade went that way).
    let s: GameState = {
      ...rich(play(...fanSolo(Wi, 3, 89)), Wi),
      bridges: [{ owner: Wi, hexA: 64, hexB: 89 }],
    };
    s = playFrom(s, upgradeTo(Wi, 'TradingPost', 0, 89));
    expect(playerOf(s, Wi).spadesOwed).toBe(1);

    const spent = playFrom(s, { $type: 'SpendSpades', player: Wi, hex: 64, to: 'Lake' }); // Forest to Lake: 1 spade
    expect(spent.hexTerrain[64]).toBe('Lake');
    expect(playerOf(spent, Wi).spadesOwed).toBe(0);
  });

  // ---------- Architects ----------

  it('Architects build bridges for a priest', () => {
    const s = put(playFrom(charged(play(...fanSolo(Ar, 5, 112))), getPriest(Ar)), Ar, [
      17,
      'Dwelling',
    ]);
    const after = playFrom(s, { $type: 'BuildBridge', player: Ar });
    expect(playerOf(after, Ar).bridgesOwed).toBe(1);
    expect(playerOf(after, Ar).priests).toHaveLength(playerOf(s, Ar).priests.length - 1);
    expect(playerOf(after, Ar).workers).toBe(playerOf(s, Ar).workers);
  });

  it('Architects save a spade building across their own bridge', () => {
    let s = rich(put(play(...fanSolo(Ar, 5, 112)), Ar, [17, 'Dwelling']), Ar);
    s = { ...s, bridges: [...s.bridges, { owner: Ar, hexA: 17, hexB: 31 }] };
    const after = playFrom(s, build(Ar, 2, 31)); // Forest to Wasteland: 2 spades, 1 saved
    const dwelling = factionBuildingCost(Ar, 'Dwelling');
    expect(playerOf(after, Ar).workers).toBe(
      playerOf(s, Ar).workers - playerSpadeCost(playerOf(s, Ar)).workers - dwelling.workers,
    );
    expect(after.hexTerrain[31]).toBe('Wasteland');
  });

  // As on BGA (649833286 #342): free spades in the main phase take the bridge's discount too, and the
  // dwelling must then go there.
  it('Architects free spades take the bridge discount and the dwelling must follow', () => {
    let s = rich(put(charged(play(...fanSolo(Ar, 5, 112))), Ar, [17, 'Dwelling']), Ar);
    s = { ...s, bridges: [...s.bridges, { owner: Ar, hexA: 17, hexB: 31 }] };
    const spade = playFrom(s, { $type: 'TakePowerAction', player: Ar, action: 4 }); // 1 spade
    const spent = playFrom(spade, { $type: 'SpendSpades', player: Ar, hex: 31, to: 'Wasteland' }); // Forest to Wasteland: 2 spades, 1 saved
    expect(playerOf(spent, Ar).workers).toBe(playerOf(spade, Ar).workers); // nothing paid
    expect(spent.hexTerrain[31]).toBe('Wasteland');
    expect(playerOf(spent, Ar).architectsBuildHex).toBe(31);
    expect(refusal(spent, { $type: 'FinishSpades', player: Ar })).toMatch(
      /^The Architects' bridge saved spades/,
    );
    const built = playFrom(spent, {
      $type: 'BuildOnSpadedHex',
      dwelling: playerNextBuilding(playerOf(spent, Ar), 'Dwelling')!,
      hex: 31,
    });
    expect(built.map[31]!.owner).toBe(Ar);
    expect(playerOf(built, Ar).architectsBuildHex).toBeNull();
  });

  // As on BGA (608085870 #326, the builder's own bridge) and Snellman (MtLHiScoreEng1 row 395, the opponent's): an
  // opponent across a bridge, whoever's, makes a trading post cheap.
  it("an opponent across a bridge makes a trading post cheap whoever's bridge it is", () => {
    let s = put(play(...fanSolo(Ar, 5, 112)), Ar, [17, 'Dwelling']);
    s = { ...s, neutral: { hexes: [31], bridges: [], priests: [] } };
    const cost = factionBuildingCost(Ar, 'TradingPost');
    expect(Rules.upgradeCost(s, 'TradingPost', Ar, 17)).toEqual(
      addCost(cost, createCost(cost.coins, 0)),
    ); // 31 doesn't touch 17
    const bridged: GameState = { ...s, bridges: [...s.bridges, { owner: Ar, hexA: 17, hexB: 31 }] };
    expect(Rules.upgradeCost(bridged, 'TradingPost', Ar, 17)).toEqual(cost);
    const neutral: GameState = {
      ...s,
      neutral: { ...neutralsOf(s), bridges: [{ hexA: 17, hexB: 31 }] },
    };
    expect(Rules.upgradeCost(neutral, 'TradingPost', Ar, 17)).toEqual(cost);

    // Witches on 31, Giants on 17: the Witches' bridge serves the Giants as well as their own.
    const two = put(play(...TRADING_POST_SETUP), G, [17, 'Dwelling']);
    const lonely = Rules.upgradeCost(two, 'TradingPost', G, 17);
    for (const owner of [W, G]) {
      expect(
        Rules.upgradeCost(
          { ...two, bridges: [{ owner, hexA: 17, hexB: 31 }] },
          'TradingPost',
          G,
          17,
        ).coins,
      ).toBe(Math.trunc(lonely.coins / 2));
    }
  });

  // A neutral bridge with no neutral dwelling at an end joins nothing (no reach across it).
  it('a neutral bridge joins its hexes only with a neutral dwelling at an end', () => {
    let s = put(play(...fanSolo(Ar, 5, 112)), Ar, [17, 'Dwelling']);
    s = { ...s, neutral: { ...EMPTY_NEUTRAL_BOARD, bridges: [{ hexA: 17, hexB: 31 }] } };
    expect(Rules.adjacentHexes(s, Ar, 17)).not.toContain(31);
    s = { ...s, neutral: { ...neutralsOf(s), hexes: [31] } };
    expect(Rules.adjacentHexes(s, Ar, 17)).toContain(31);
  });

  // As on BGA (661421495 #394, 738842993 #370): moving a bridge out of a town leaves the part holding
  // its key a town; the rest leaves it.
  it("Architects moving a bridge out of a town leave only the key's part in it", () => {
    let s = withStronghold(
      put(
        play(...fanSolo(Ar, 5, 112)),
        Ar,
        [16, 'TradingPost'],
        [17, 'Dwelling'],
        [31, 'TradingPost'],
      ),
      Ar,
    );
    s = {
      ...withPlayer(s, { ...playerOf(s, Ar), townHexes: [16, 17, 31] }),
      bridges: [...s.bridges, { owner: Ar, hexA: 17, hexB: 31 }],
      placedKeys: [...s.placedKeys, { tile: s.keyBank[0]![0]!, owner: Ar, hex: 16 }],
    };
    const moved = playFrom(s, {
      $type: 'BonusMoveBridge',
      player: Ar,
      source: 'Stronghold',
      fromA: 17,
      fromB: 31,
      toA: 16,
      toB: 27,
    }); // across 15 now
    expect(playerOf(moved, Ar).townHexes).toEqual([16, 17]); // 31, cut off from the key, leaves
  });

  // ---------- Treasurers ----------

  it('Treasurers put some income in their Safe and it comes back doubled', () => {
    const s = play(...fanSolo(Tr, 5, 112));
    expect(s.treasuryOffer).not.toBeNull();
    const offer = s.treasuryOffer!;
    expect(offer.workers).toBeGreaterThan(0);
    expect(
      refusal(s, {
        $type: 'StoreInTreasury',
        player: Tr,
        coins: 0,
        workers: offer.workers + 1,
        priests: 0,
      }),
    ).toBe(`Only what was just received can go in: ${formatIncome(offer)}.`);

    expect(refusal(s, passKeeping(Tr))).toBe(
      'Waiting for the Treasurers to choose what goes into their Safe.',
    );

    const stored = playFrom(s, {
      $type: 'StoreInTreasury',
      player: Tr,
      coins: 0,
      workers: 1,
      priests: 0,
    });
    expect(playerOf(stored, Tr).safeWorkers).toBe(1);
    expect(playerOf(stored, Tr).workers).toBe(playerOf(s, Tr).workers - 1);
    expect(stored.treasuryOffer).toBeNull(); // settled: the rest stays out

    const passed = playFrom(stored, passKeeping(Tr));
    expect(passed.treasuryOffer).toBeNull();
    const round2 = Rules.apply(passed, end(Tr));
    expect(round2.events).toContainEqual({
      kind: 'SafeOpened',
      faction: Tr,
      coins: 0,
      workers: 2,
      priests: 0,
    });
    expect(playerOf(round2.state, Tr).safeWorkers).toBe(0);
  });

  it('Treasurers with their stronghold put a cult reward in the Safe before it opens', () => {
    // Round 1's tile: 1 worker for every 2 Fire steps (the Treasurers start with 2).
    const s = withStronghold(
      playFrom(play(...fanSolo(Tr, 5, 112)), {
        $type: 'StoreInTreasury',
        player: Tr,
        coins: 0,
        workers: 0,
        priests: 0,
      }),
      Tr,
    );
    const ended = Rules.apply(playFrom(s, passKeeping(Tr)), end(Tr));
    expect(ended.accepted).toBe(true);
    expect(ended.state.safeOpeningHeld).toBe(true);
    expect(ended.state.treasuryOffer).toEqual(createIncome(0, 1, 0, 0));
    expect(ended.state.round).toBe(1); // waiting for the choice
    expect(ended.events.some((e) => e.kind === 'RoundStarted')).toBe(false);

    const next = Rules.apply(ended.state, {
      $type: 'StoreInTreasury',
      player: Tr,
      coins: 0,
      workers: 1,
      priests: 0,
    });
    expect(next.accepted).toBe(true);
    expect(next.state.round).toBe(2);
    expect(next.state.safeOpeningHeld).toBe(false);
    expect(next.events).toContainEqual({
      kind: 'SafeOpened',
      faction: Tr,
      coins: 0,
      workers: 2,
      priests: 0,
    }); // the worker, doubled at once
  });

  it('Treasurers may keep everything out of their Safe', () => {
    const s = play(...fanSolo(Tr, 5, 112));
    const declined = playFrom(s, {
      $type: 'StoreInTreasury',
      player: Tr,
      coins: 0,
      workers: 0,
      priests: 0,
    });
    expect(declined.treasuryOffer).toBeNull();
    expect(playerOf(declined, Tr).safeWorkers).toBe(0);
    expect(playerOf(declined, Tr).workers).toBe(playerOf(s, Tr).workers);
  });

  it('Treasurers with their stronghold convert before settling and the gains join the offer', () => {
    let s = playFrom(play(...fanSolo(Tr, 5, 112)), {
      $type: 'StoreInTreasury',
      player: Tr,
      coins: 0,
      workers: 0,
      priests: 0,
    });
    s = withStronghold(rich(s, Tr), Tr);
    s = withPlayer(s, { ...playerOf(s, Tr), power: createPower(0, 0, 12) });

    const one = playFrom(s, { $type: 'ConvertPowerToCoin', player: Tr });
    expect(one.treasuryOffer).toEqual(createIncome(1, 0, 0, 0));
    const two = playFrom(one, { $type: 'ConvertPowerToWorker', player: Tr }); // allowed while the offer waits
    expect(two.treasuryOffer).toEqual(createIncome(1, 1, 0, 0));
    const three = playFrom(two, { $type: 'ConvertWorkerToCoin', player: Tr });
    expect(three.treasuryOffer).toEqual(createIncome(2, 1, 0, 0));

    expect(refusal(three, passKeeping(Tr))).toBe(
      'Waiting for the Treasurers to choose what goes into their Safe.',
    );
    const stored = playFrom(three, {
      $type: 'StoreInTreasury',
      player: Tr,
      coins: 2,
      workers: 1,
      priests: 0,
    });
    expect(playerOf(stored, Tr).safeCoins).toBe(2);
    expect(playerOf(stored, Tr).safeWorkers).toBe(1);
    expect(stored.treasuryOffer).toBeNull();
  });

  it('the Treasurers choice for their Safe is a move logged and undone with the settling', () => {
    let s = playFrom(play(...fanSolo(Tr, 5, 112)), {
      $type: 'StoreInTreasury',
      player: Tr,
      coins: 0,
      workers: 0,
      priests: 0,
    });
    s = withStronghold(rich(s, Tr), Tr);
    s = withPlayer(s, { ...playerOf(s, Tr), power: createPower(0, 0, 12) });
    const history = new History(s);
    for (let i = 0; i < 3; i++) {
      expect(history.apply({ $type: 'ConvertPowerToCoin', player: Tr }).accepted).toBe(true);
    }
    expect(history.current.treasuryOffer).toEqual(createIncome(3, 0, 0, 0));
    expect(
      refusal(history.current, {
        $type: 'ChooseForSafe',
        player: Tr,
        coins: 4,
        workers: 0,
        priests: 0,
      }),
    ).toBe(
      `Only what was just received can go in: ${formatIncome(history.current.treasuryOffer!)}.`,
    );

    expect(
      history.apply({ $type: 'ChooseForSafe', player: Tr, coins: 1, workers: 0, priests: 0 })
        .accepted,
    ).toBe(true);
    expect(
      history.apply({ $type: 'ChooseForSafe', player: Tr, coins: 3, workers: 0, priests: 0 })
        .accepted,
    ).toBe(true); // merges with the one before
    expect(history.current.treasuryChosen).toEqual(createIncome(3, 0, 0, 0));
    const logAfterChoose = history.log();
    expect(GameLog.describe(logAfterChoose[logAfterChoose.length - 1]!)).toMatch(
      /^Treasurers choose 3c for their Safe/,
    );
    expect(
      history.apply({ $type: 'StoreInTreasury', player: Tr, coins: 3, workers: 0, priests: 0 })
        .accepted,
    ).toBe(true); // and so does the settling
    const logAfterStore = history.log();
    expect(logAfterStore).toHaveLength(5); // Session start, three conversions, the Safe
    expect(GameLog.describe(logAfterStore[logAfterStore.length - 1]!)).toMatch(
      /^Treasurers put 3c in their Safe/,
    );
    expect(history.current.treasuryChosen).toBeNull();

    // Undone back before the conversions and converted again: nothing is chosen for the Safe yet.
    for (let i = 0; i < 4; i++) {
      history.undo();
    }
    expect(history.current.treasuryOffer).toBeNull();
    expect(history.apply({ $type: 'ConvertPowerToCoin', player: Tr }).accepted).toBe(true);
    expect(history.current.treasuryOffer).toEqual(createIncome(1, 0, 0, 0));
    expect(history.current.treasuryChosen).toBeNull();

    // A conversion while a choice waits: the choice kept as far as the offer goes.
    const chosen = playFrom(history.current, {
      $type: 'ChooseForSafe',
      player: Tr,
      coins: 1,
      workers: 0,
      priests: 0,
    });
    const more = playFrom(chosen, { $type: 'ConvertPowerToWorker', player: Tr });
    expect(more.treasuryOffer).toEqual(createIncome(1, 1, 0, 0));
    expect(more.treasuryChosen).toEqual(createIncome(1, 0, 0, 0));
  });

  // ---------- Chash Dallah ----------

  it('Chash Dallah advance their income track', () => {
    const s = rich(play(...fanSolo(CD, 9, 60)), CD);
    const after = playFrom(s, { $type: 'AdvanceIncomeTrack', player: CD });
    expect(playerOf(after, CD).incomeTrack).toBe(2);
    expect(playerOf(after, CD).coins).toBe(
      playerOf(s, CD).coins - CONFIG.chashDallahIncomeStepCost.coins,
    );
    expect(playerOf(after, CD).workers).toBe(
      playerOf(s, CD).workers - CONFIG.chashDallahIncomeStepCost.workers,
    );
    expect(playerOf(after, CD).victoryPoints).toBe(
      playerOf(s, CD).victoryPoints + incomeTrackVictoryPoints(2),
    );
    expect(playerIncome(playerOf(after, CD))).toEqual(
      addIncome(playerIncome(playerOf(s, CD)), createIncome(0, 1, 0, 0)),
    ); // step 2 adds a worker
  });

  it('Chash Dallah with their stronghold pay power actions in coins', () => {
    let s = rich(play(...fanSolo(CD, 9, 60)), CD);
    expect(
      refusal(s, { $type: 'TakePowerAction', player: CD, action: 1, payWithCoins: true }),
    ).toBe('Only Chash Dallah, with their stronghold, pay for power actions with coins.');
    s = withStronghold(s, CD);
    const after = playFrom(s, {
      $type: 'TakePowerAction',
      player: CD,
      action: 1,
      payWithCoins: true,
    });
    expect(playerOf(after, CD).power).toEqual(playerOf(s, CD).power);
    expect(playerOf(after, CD).coins).toBe(playerOf(s, CD).coins - POWER_ACTIONS[1]!.cost);
    expect(playerOf(after, CD).priests).toHaveLength(playerOf(s, CD).priests.length + 1);
  });

  // ---------- Enlightened ----------

  it('Enlightened pay power for spades', () => {
    const s = charged(play(...fanSolo(En, 9, 60)));
    const after = playFrom(s, { $type: 'TransformTerrain', player: En, hex: 10, to: 'Forest' }); // Lake to Forest: 1 spade
    expect(playerOf(after, En).power).toEqual(
      createPower(CONFIG.enlightenedSpadePower, 0, 12 - CONFIG.enlightenedSpadePower),
    );
    expect(playerOf(after, En).workers).toBe(playerOf(s, En).workers);
    expect(
      refusal(withPlayer(s, { ...playerOf(s, En), power: createPower(12, 0, 0) }), {
        $type: 'TransformTerrain',
        player: En,
        hex: 10,
        to: 'Forest',
      }),
    ).toBe('The Enlightened need 3 power in bowl 3 (burning included) for 1 spade.');
  });

  it('Enlightened buy power tokens and convert double with their stronghold', () => {
    const s = charged(play(...fanSolo(En, 9, 60)));
    const bought = playFrom(s, { $type: 'BuyPowerToken', player: En });
    expect(playerOf(bought, En).coins).toBe(playerOf(s, En).coins - CONFIG.enlightenedTokenCoins);
    expect(playerOf(bought, En).power).toEqual(createPower(1, 0, 12));

    expect(playerOf(playFrom(s, { $type: 'ConvertPowerToCoin', player: En }), En).coins).toBe(
      playerOf(s, En).coins + 1,
    );
    const strong = withStronghold(s, En);
    expect(playerOf(playFrom(strong, { $type: 'ConvertPowerToCoin', player: En }), En).coins).toBe(
      playerOf(s, En).coins + 2,
    );
    expect(playerOf(playFrom(strong, getPriest(En)), En).priests).toHaveLength(
      playerOf(s, En).priests.length + 2,
    );
  });

  // As BGA (893445224): the final conversions too.
  it('Enlightened with their stronghold convert power double in final scoring', () => {
    let s = withStronghold(charged(play(...fanSolo(En, 9, 60))), En);
    s = withPlayer(s, {
      ...playerOf(s, En),
      coins: 0,
      workers: 0,
      priests: [],
      power: createPower(9, 0, 3),
    });
    const events: GameEvent[] = [];
    const scores = EndGame.finish(s, events).finalScores;
    expect(scores).toHaveLength(1);
    expect(scores[0]!.coinPoints).toBe(2); // 6 coins
  });

  // ---------- Conspirators ----------

  it('Conspirators take two coins with every favor', () => {
    const s = playFrom(
      rich(withTradingPost(play(...fanSolo(Co, 1, 108)), Co, 1), Co),
      upgradeTo(Co, 'Temple', 0, 1),
    );
    expect(playerOf(s, Co).favorsOwed).toBe(1);
    const after = playFrom(s, { $type: 'TakeFavor', player: Co, favor: 0 });
    expect(playerOf(after, Co).coins).toBe(
      playerOf(s, Co).coins + CONFIG.conspiratorsCoinsPerFavor,
    );
  });

  // ---------- Dynion Geifr ----------

  it('Dynion Geifr start with the Fire favor and trade priests for more', () => {
    const s = charged(play(...fanSolo(Dy, 1, 108)));
    expect(playerOf(s, Dy).favorTiles).toHaveLength(1);
    const favor = playerOf(s, Dy).favorTiles[0]!;
    expect(FAVORS[favor.id]!.track).toBe('Fire');
    expect(FAVORS[favor.id]!.townPowerReduction).toBeGreaterThan(0);

    const priest = playFrom(s, getPriest(Dy));
    const after = playFrom(priest, { $type: 'ConvertPriestToWorker', player: Dy });
    expect(playerOf(after, Dy).workers).toBe(
      playerOf(priest, Dy).workers + CONFIG.dynionGeifrPriestWorkers,
    );
    expect(playerOf(after, Dy).coins).toBe(
      playerOf(priest, Dy).coins + CONFIG.dynionGeifrPriestCoins,
    );
  });

  // The final conversions too, 2 workers and 2 coins a priest (4 coins).
  it('Dynion Geifr priests are worth four coins in final scoring', () => {
    let s = charged(play(...fanSolo(Dy, 1, 108)));
    const supply = playerOf(s, Dy).priestSupply;
    s = withPlayer(s, {
      ...playerOf(s, Dy),
      coins: 0,
      workers: 0,
      power: createPower(12, 0, 0),
      priests: supply.slice(0, 3),
      priestSupply: supply.slice(3),
    });
    const events: GameEvent[] = [];
    const scores = EndGame.finish(s, events).finalScores;
    expect(scores).toHaveLength(1);
    expect(scores[0]!.coinPoints).toBe(4); // 12 coins
  });
});
