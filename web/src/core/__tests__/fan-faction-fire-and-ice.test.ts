import { describe, expect, it } from 'vitest';

import {
  CONFIG,
  DEFAULT_GAME_OPTIONS,
  FACTIONS,
  PASS_TILES,
  PASS_TILE_COUNT,
  ROUND_TILES,
  Rules,
  TERRAIN_WHEEL,
  createCost,
  createPiece,
  createPower,
  factionKind,
  factionStartingCoins,
  isBridged,
  lavaAt,
  layoutHexCount,
  layoutNeighbors,
  playerOf,
  playerStrongholdBuilt,
  powerTotal,
  rockList,
  withPlayer,
  wyrmTokenHexes,
  type Faction,
  type GameOptions,
  type GameState,
  type Move,
  type PieceKind,
  type Terrain,
} from '..';
import {
  GIANTS_START_A,
  W,
  WITCHES_START_A,
  WITCHES_START_B,
  build,
  charged,
  choosing,
  passKeeping,
  play,
  playFrom,
  ruled,
  startAt,
  tilesChosen,
  toFactions,
  upgradeTo,
} from './test-helpers';

// Fan faction tests with Fire & Ice in play (rules/fan-factions; the rest are in
// fan-faction.test.ts). One faction alone (Calculator, Free play) on the base map, fan factions
// and Fire & Ice in. Hexes: Lake 3 and 89; Desert 4 and 88; Plains 16 and 107; Swamp 17 and 101;
// Forest 9 and 60. Next to 3: 2 Forest, 4 Desert, river 15, 16 Plains. River 15 touches 2, 3, 16
// and 27 (Swamp). Next to 4: 3, 5, 16, 17. Next to 17: 16, river 18, 4, 5, 29, river 30; river 18
// touches 5, 6, 31 (Forest), 30; river 30 touches 29, 31, 42, 43 (Wasteland). Next to 9: 8 Plains,
// 10 Lake, 21 Swamp.
describe('FanFactionFireAndIceTests', () => {
  const Wy: Faction = 'ChildrenOfTheWyrm';
  const At: Faction = 'Atlanteans';
  const Se: Faction = 'Selkies';
  const Sn: Faction = 'SnowShamans';
  const Fw: Faction = 'Firewalkers';
  const Em: Faction = 'KingdomOfEmber';
  const Ge: Faction = 'Geologists';
  const Ch: Faction = 'Changelings';

  const FAN_OPTIONS: GameOptions = {
    ...DEFAULT_GAME_OPTIONS,
    calculator: true,
    landscapes: false,
    fanFactions: true,
  };

  // The faction alone (Calculator): the map, round tiles and every pass tile, then the faction
  // chosen (with its starting terrain, if it has one to choose), confirmed, the special terrain
  // moves (a volcano faction's terrain, then special), then its starting dwellings (the
  // Atlanteans' stronghold) on these hexes, the moves before the pass tile, and the pick: round 1
  // has begun.
  const start = (
    f: Faction,
    terrain: Terrain | null,
    hexes: readonly number[],
    special: readonly Move[] = [],
    beforePick: readonly Move[] = [],
  ): Move[] => {
    const moves: Move[] = [
      ...tilesChosen({ $type: 'ChooseGame', game: 'TerraMystica', options: FAN_OPTIONS }),
      { $type: 'AddPlayer', faction: f },
    ];
    const kind = factionKind(f);
    if (kind === 'Ice' || kind === 'Variable') {
      moves.push({ $type: 'ChooseStartingTerrain', player: f, terrain: terrain! });
    }
    moves.push({ $type: 'ConfirmFactions' });
    if (kind === 'Volcano') {
      moves.push({ $type: 'ChooseStartingTerrain', player: f, terrain: terrain! });
    }
    moves.push(...special);
    const kindPlaced: PieceKind = f === 'Atlanteans' ? 'Stronghold' : 'Dwelling';
    for (let i = 0; i < hexes.length; i++) {
      moves.push({
        $type: 'PlaceStartingDwelling',
        dwelling: createPiece(f, kindPlaced, i),
        hex: hexes[i]!,
      });
    }
    moves.push(...beforePick);
    moves.push({ $type: 'PickPassTile', player: f, tile: 9 });
    return moves;
  };

  let nextNumber = 50;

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

  const rich = (s: GameState, f: Faction): GameState =>
    withPlayer(s, { ...playerOf(s, f), coins: 30, workers: 30 });

  const refusal = (s: GameState, move: Move): string => {
    const result = Rules.apply(s, move);
    expect(result.issues).toHaveLength(1);
    return result.issues[0]!.message;
  };

  const withLava = (s: GameState, hex: number, lava: number): GameState => {
    const arr = Array.from({ length: layoutHexCount(s.layout) }, () => 0);
    arr[hex] = lava;
    return { ...s, lava: arr };
  };

  // ---------- Children of the Wyrm ----------

  it('Wyrm structures cost double coins with no opponent next to them', () => {
    const s = play(...start(Wy, null, [17, 101]));
    expect(Rules.dwellingCost(s, Wy, 16)).toEqual(createCost(2, 1));
    const neighbor: GameState = { ...s, neutral: { hexes: [4], bridges: [], priests: [] } };
    expect(Rules.dwellingCost(neighbor, Wy, 16)).toEqual(createCost(1, 1));
  });

  it('Wyrm burning moves two tokens on', () => {
    let s = play(...start(Wy, null, [17, 101]));
    s = withPlayer(s, { ...playerOf(s, Wy), power: createPower(0, 5, 0) });
    expect(playerOf(playFrom(s, { $type: 'BurnPower', player: Wy }), Wy).power).toEqual(
      createPower(0, 2, 2),
    );
  });

  it('Wyrm stronghold brings back tokens and puts tokens on rivers', () => {
    let s = rich(withTradingPost(play(...start(Wy, null, [17, 101])), Wy, 17), Wy);
    s = withPlayer(s, { ...playerOf(s, Wy), power: createPower(2, 3, 1) });
    const built = playFrom(s, upgradeTo(Wy, 'Stronghold', 0, 17), {
      $type: 'TakeHeldPower',
      player: Wy,
    }); // the tokens: a reward taken
    expect(powerTotal(playerOf(built, Wy).power)).toBe(CONFIG.powerTokens);
    expect(playerOf(built, Wy).power.bowl1).toBe(8);

    expect(
      refusal(built, {
        $type: 'BonusRiverTokens',
        player: Wy,
        source: 'Stronghold',
        hexA: 16,
      }),
    ).toBe('Power tokens go on river hexes.');
    const placed = playFrom(built, {
      $type: 'BonusRiverTokens',
      player: Wy,
      source: 'Stronghold',
      hexA: 18,
      hexB: 30,
    });
    expect(wyrmTokenHexes(placed)).toEqual([18, 30]);
    expect(playerOf(placed, Wy).power.bowl1).toBe(6); // bowl 1 first
    const adjacent = Rules.adjacentHexes(placed, Wy, 17);
    expect(adjacent).toContain(31); // across the chain
    expect(adjacent).toContain(43);
    expect(Rules.adjacentHexes(placed, 'Giants', 17)).not.toContain(31);

    const nothing = playFrom(built, {
      $type: 'BonusRiverTokens',
      player: Wy,
      source: 'Stronghold',
      hexA: null,
    }); // the action, used for nothing
    expect(wyrmTokenHexes(nothing)).toHaveLength(0);
    expect(playerOf(nothing, Wy).bonusActionsUsed).toContainEqual({
      source: 'Stronghold',
      action: 'RiverTokens',
    });
  });

  it('Wyrm stronghold tokens are a reward that may come before a town still to form', () => {
    // 3 (trading post), 4, 16 and 17 (stronghold) touch: a town once the stronghold stands, still to form. The
    // tokens are a reward after the action, taken when the Wyrm choose: here before the town (as BGA, 717052298).
    let s = rich(withTradingPost(play(...start(Wy, null, [17, 101])), Wy, 17), Wy);
    s = put(s, Wy, [3, 'TradingPost'], [4, 'Dwelling'], [16, 'Dwelling']);
    s = withPlayer(s, { ...playerOf(s, Wy), power: createPower(2, 3, 1) });
    const built = playFrom(s, upgradeTo(Wy, 'Stronghold', 0, 17));
    expect(Rules.formableTowns(built, Wy).length).toBeGreaterThan(0);
    expect(playerOf(built, Wy).tokensHeld).toBe(6);
    const taken = playFrom(built, { $type: 'TakeHeldPower', player: Wy });
    expect(powerTotal(playerOf(taken, Wy).power)).toBe(CONFIG.powerTokens);
    expect(playerOf(taken, Wy).power.bowl1).toBe(8); // 2 + the 6 back
    expect(playerOf(taken, Wy).tokensHeld).toBe(0);
    expect(Rules.formableTowns(taken, Wy).length).toBeGreaterThan(0);
  });

  // ---------- Atlanteans ----------

  it('Atlanteans start with their stronghold and its town', () => {
    const moves = start(At, null, [3]);
    const placed = play(...moves.slice(0, -1));
    expect(playerOf(placed, At).startingTownOwed).toBe(true);
    expect(playerStrongholdBuilt(playerOf(placed, At))).toBe(true);
    expect(refusal(placed, moves[moves.length - 1]!)).toBe(
      'The Atlanteans take the key token for their starting town first.',
    );
    expect(refusal(placed, { $type: 'FormTown', player: At, token: 4, hex: 2 })).toBe(
      "The Atlanteans' starting key token goes on their stronghold.",
    );

    const town = playFrom(placed, { $type: 'FormTown', player: At, token: 4, hex: 3 }); // 5 VP, 6 coins
    expect(playerOf(town, At).townHexes).toContain(3);
    expect(playerOf(town, At).coins).toBe(playerOf(placed, At).coins + 6);
    expect(playerOf(town, At).startingTownOwed).toBe(false);
    playFrom(town, moves[moves.length - 1]!);
  });

  // Turn order Atlanteans, Witches, Chaos Magicians: the stronghold is down, the Chaos Magicians' dwelling is next.
  const atlanteansFounding = (): GameState => {
    const options: GameOptions = { ...DEFAULT_GAME_OPTIONS, landscapes: false, fanFactions: true };
    return playFrom(
      play(...toFactions(options, 3)),
      { $type: 'AddPlayer', faction: At },
      { $type: 'AddPlayer', faction: W },
      { $type: 'AddPlayer', faction: 'ChaosMagicians' },
      { $type: 'ConfirmFactions' },
      { $type: 'StartGame' },
      startAt(W, 0, WITCHES_START_A),
      startAt(W, 1, WITCHES_START_B),
      { $type: 'PlaceStartingDwelling', dwelling: createPiece(At, 'Stronghold', 0), hex: 3 },
    );
  };

  it('Atlanteans keep the turn until they take their starting key', () => {
    const founding = atlanteansFounding();
    expect(founding.activePlayer).toBe(At);
    const town = playFrom(founding, { $type: 'FormTown', player: At, token: 4, hex: 3 });
    expect(town.phase).toBe('PlacingDwellings');
    expect(town.activePlayer).toBe('ChaosMagicians');
    const placed = playFrom(town, startAt('ChaosMagicians', 0, GIANTS_START_A));
    expect(placed.phase).toBe('PickingPassTiles');
    expect(placed.activePlayer).toBe('ChaosMagicians');
  });

  it("older saves with the Atlanteans' starting key after the last dwelling still play", () => {
    const placed = playFrom(atlanteansFounding(), startAt('ChaosMagicians', 0, GIANTS_START_A));
    expect(placed.phase).toBe('PickingPassTiles');
    expect(placed.activePlayer).toBe(At); // the key first, then the pass tiles in reverse turn order
    expect(playFrom(placed, { $type: 'FormTown', player: At, token: 4, hex: 3 }).activePlayer).toBe(
      'ChaosMagicians',
    );
  });

  it('Atlanteans town pays out as its power grows', () => {
    let s = play(
      ...start(At, null, [3], [], [{ $type: 'FormTown', player: At, token: 4, hex: 3 }]),
    );
    s = put(s, At, [2, 'TradingPost'], [4, 'TradingPost']); // 3 + 2 + 2
    const after = playFrom(s, { $type: 'ConvertWorkerToCoin', player: At });
    expect(playerOf(after, At).atlanteansRewards).toBe(1);
    expect(playerOf(after, At).shipping).toBe(playerOf(s, At).shipping + 1);
  });

  // ---------- Selkies ----------

  it('Selkies stronghold builds with a free spade', () => {
    const s = rich(withTradingPost(play(...start(Se, 'Lake', [3, 89])), Se, 89), Se);
    const built = playFrom(s, upgradeTo(Se, 'Stronghold', 0, 89));
    const paid = playFrom(built, build(Se, 2, 16));
    const bonus = playFrom(built, {
      $type: 'BonusSelkiesBuild',
      dwelling: createPiece(Se, 'Dwelling', 2),
      source: 'Stronghold',
      hex: 16,
    });
    expect(playerOf(bonus, Se).workers).toBe(
      playerOf(paid, Se).workers + (CONFIG.workersPerSpade - playerOf(built, Se).spadeUpgrades),
    );
    expect(playerOf(bonus, Se).bonusActionsUsed).toContainEqual({
      source: 'Stronghold',
      action: 'SelkiesSpade',
    });
    expect(bonus.shippingBoost).toBe(false);
  });

  it('Selkies build on a river between two structures apart', () => {
    let s = rich(play(...start(Se, 'Lake', [3, 89])), Se);
    s = put(s, Se, [2, 'Dwelling']);
    expect(refusal(s, build(Se, 2, 15))).toBe(
      "The Selkies build on a river hex only next to two of their structures that don't touch each other.",
    ); // 2 and 3 touch
    s = put(s, Se, [27, 'Dwelling']);
    const built = playFrom(s, build(Se, 2, 15));
    expect(built.hexTerrain[15]).toBe('River');
    expect(built.map[15]!.kind).toBe('Dwelling');
    expect(playerOf(built, Se).workers).toBe(playerOf(s, Se).workers - 2);
    expect(playerOf(built, Se).victoryPoints).toBe(
      playerOf(s, Se).victoryPoints + CONFIG.selkiesRiverDwellingVictoryPoints,
    );
    expect(refusal(built, upgradeTo(Se, 'TradingPost', 0, 15))).toBe(
      "The Selkies' dwellings on rivers can't be upgraded.",
    );
  });

  // A bridge makes the two structures directly adjacent for everything but this: the river hexes on either side of it
  // still take a dwelling.
  it('a bridge between the two structures does not stop a Selkies river dwelling', () => {
    const s = put(
      rich(play(...start(Se, 'Lake', [3, 89])), Se),
      Se,
      [16, 'Dwelling'],
      [27, 'Dwelling'],
    );
    const bridge: GameState = { ...s, bridges: [{ owner: Se, hexA: 16, hexB: 27 }] };
    expect(Rules.adjacentHexes(bridge, Se, 16)).toContain(27);
    const n16 = layoutNeighbors(s.layout, 16);
    const n27 = new Set(layoutNeighbors(s.layout, 27));
    const sides = n16.filter((h) => n27.has(h));
    expect(sides).toHaveLength(2);
    for (const river of sides) {
      expect(Rules.apply(bridge, build(Se, 2, river)).accepted).toBe(true);
    }
  });

  it('a Selkies town never takes its key on their river dwelling', () => {
    const s = put(
      play(...start(Se, 'Lake', [3, 89])),
      Se,
      [2, 'TradingPost'],
      [3, 'TradingPost'],
      [27, 'TradingPost'],
      [15, 'Dwelling'],
    );
    expect(Rules.formableTowns(s, Se).some((town) => town.includes(15))).toBe(true);
    expect(refusal(s, { $type: 'FormTown', player: Se, token: 0, hex: 15 })).toBe(
      "A key can't go on a river hex.",
    );
    expect(Rules.apply(s, { $type: 'FormTown', player: Se, token: 0, hex: 2 }).accepted).toBe(true);
  });

  it.each(['IceMaidens', 'Yetis', 'Selkies', 'SnowShamans'] as const)(
    "every Ice faction's 8th dwelling gives a worker (%s)",
    (ice) => {
      expect(FACTIONS[ice].dwellingIncome[7]!.workers).toBe(1);
    },
  );

  // ---------- Snow Shamans ----------

  it('Snow Shamans step up for free when passing and never pay', () => {
    const s = play(...start(Sn, 'Lake', [3, 89]));
    expect(refusal(s, { $type: 'UpgradeShipping', player: Sn })).toBe(
      "The Snow Shamans don't pay to advance: they take one free step each time they pass.",
    );
    const passed = playFrom(s, passKeeping(Sn));
    expect(playerOf(passed, Sn).freeUpgradeOwed).toBe(true);
    expect(refusal(passed, { $type: 'EndTurn', player: Sn })).toBe(
      'The Snow Shamans must take their free shipping or spade step first.',
    );
    const stepped = playFrom(passed, { $type: 'UpgradeSpades', player: Sn });
    expect(playerOf(stepped, Sn).spadeUpgrades).toBe(1);
    expect(playerOf(stepped, Sn).victoryPoints).toBe(playerOf(passed, Sn).victoryPoints);
    expect(playerOf(stepped, Sn).freeUpgradeOwed).toBe(false);
  });

  // As on BGA (819403314 #65): the free step first, then the pass scores, so a shipping pass tile
  // counts the new level.
  it('Snow Shamans pass scores after their free step', () => {
    const shippingTile = Array.from({ length: PASS_TILE_COUNT }, (_, i) => i).find(
      (i) => PASS_TILES[i]!.passVictoryPointsPerShipping > 0,
    )!;
    let s = play(...start(Sn, 'Lake', [3, 89]));
    s = withPlayer(s, { ...playerOf(s, Sn), passTile: shippingTile });
    const passed = playFrom(s, passKeeping(Sn));
    expect(playerOf(passed, Sn).victoryPoints).toBe(playerOf(s, Sn).victoryPoints); // nothing scored yet
    const shipped = playFrom(passed, { $type: 'UpgradeShipping', player: Sn });
    expect(playerOf(shipped, Sn).shipping).toBe(playerOf(s, Sn).shipping + 1);
    expect(playerOf(shipped, Sn).victoryPoints).toBe(
      playerOf(s, Sn).victoryPoints +
        (playerOf(s, Sn).shipping + 1) * PASS_TILES[shippingTile]!.passVictoryPointsPerShipping,
    );
    expect(playerOf(shipped, Sn).passScoringHeld).toBeNull();
  });

  it('Snow Shamans stronghold puts a dwelling on each mass of ice', () => {
    let s = play(...start(Sn, 'Lake', [3, 89]));
    const hexTerrain = s.hexTerrain.slice();
    hexTerrain[2] = 'Ice';
    hexTerrain[4] = 'Ice';
    s = rich(withTradingPost({ ...s, hexTerrain }, Sn, 3), Sn);
    const built = playFrom(s, upgradeTo(Sn, 'Stronghold', 0, 3));
    expect(playerOf(built, Sn).iceMassesOwed).toHaveLength(1); // 2, 3, 4; 89 is full
    const placed = playFrom(built, {
      $type: 'PlaceFreeDwelling',
      dwelling: createPiece(Sn, 'Dwelling', 2),
      hex: 4,
    });
    expect(playerOf(placed, Sn).iceMassesOwed).toBeNull();
    expect(placed.map[4]!.kind).toBe('Dwelling');

    const declined = playFrom(built, { $type: 'SkipFreeDwelling', player: Sn }); // Done: the dwellings declined
    expect(playerOf(declined, Sn).iceMassesOwed).toBeNull();
    expect(declined.map[4]).toBeNull();
  });

  // ---------- Firewalkers ----------

  it('Firewalkers pay points for volcano never past their pyro', () => {
    const s = play(...start(Fw, 'Desert', [4, 88]));
    expect(playerOf(s, Fw).pyro).toBe(playerOf(s, Fw).victoryPoints - CONFIG.firewalkersPyroBehind);
    const made = playFrom(s, { $type: 'TransformTerrain', player: Fw, hex: 16, to: 'Volcano' });
    expect(made.hexTerrain[16]).toBe('Volcano');
    expect(playerOf(made, Fw).victoryPoints).toBe(
      playerOf(s, Fw).victoryPoints - CONFIG.firewalkersVolcanoPoints,
    );

    let r = ruled(s);
    r = withPlayer(r, { ...playerOf(r, Fw), victoryPoints: playerOf(s, Fw).pyro + 2 });
    expect(refusal(r, { $type: 'TransformTerrain', player: Fw, hex: 16, to: 'Volcano' })).toBe(
      `The Firewalkers' VP (${playerOf(s, Fw).pyro - 2}) can't fall behind their pyro token (${playerOf(s, Fw).pyro}).`,
    );
  });

  it('Firewalkers move their pyro for power and back for spades', () => {
    const s = charged(play(...start(Fw, 'Desert', [4, 88])));
    const forward = playFrom(s, { $type: 'AdvancePyro', player: Fw });
    expect(playerOf(forward, Fw).pyro).toBe(playerOf(s, Fw).pyro + 1);
    expect(
      refusal(withPlayer(s, { ...playerOf(s, Fw), pyro: 20, victoryPoints: 20 }), {
        $type: 'AdvancePyro',
        player: Fw,
      }),
    ).toBe("The Firewalkers' pyro token can't pass their VP (20).");
    const spade = playFrom(s, { $type: 'TakePowerAction', player: Fw, action: 4 }); // 1 spade
    expect(playerOf(spade, Fw).pyro).toBe(playerOf(s, Fw).pyro - CONFIG.firewalkersPyroPerSpade);
  });

  // ---------- Kingdom of Ember ----------

  it('Ember spades become lava under a dwelling', () => {
    const s = charged(play(...start(Em, 'Desert', [4, 88])));
    expect(refusal(s, { $type: 'TransformTerrain', player: Em, hex: 16, to: 'Volcano' })).toBe(
      'The Kingdom of Ember make Volcano only by letting the lava flow.',
    );
    const spade = playFrom(s, { $type: 'TakePowerAction', player: Em, action: 4 });
    expect(playerOf(spade, Em).lavaOwed).toBe(1);
    const placed = playFrom(spade, { $type: 'PlaceLava', player: Em, hex: 4 });
    expect(lavaAt(placed, 4)).toBe(1);
    expect(playerOf(placed, Em).lavaOwed).toBe(0);
    expect(refusal(rich(placed, Em), upgradeTo(Em, 'TradingPost', 0, 4))).toBe(
      "A dwelling with lava under it (more than one volcano tile) can't be upgraded.",
    );
  });

  it('Ember lava flows and leaves volcano behind', () => {
    const s = play(...start(Em, 'Desert', [4, 88]));
    expect(refusal(s, { $type: 'LetLavaFlow', player: Em, from: 4, path: [16] })).toBe(
      'Only a structure with lava under it (more than one volcano tile) can flow.',
    );
    const flowed = playFrom(withLava(s, 4, 2), {
      $type: 'LetLavaFlow',
      player: Em,
      from: 4,
      path: [16],
    });
    expect(flowed.map[4]).toBeNull();
    expect(flowed.hexTerrain[4]).toBe('Volcano');
    expect(flowed.map[16]!.owner).toBe(Em);
    expect(flowed.hexTerrain[16]).toBe('Volcano');
    expect(lavaAt(flowed, 16)).toBe(1);
    expect(
      refusal(withLava(s, 4, 3), { $type: 'LetLavaFlow', player: Em, from: 4, path: [3, 15] }),
    ).toBe("Lava can't stop on a river hex.");
  });

  // The board shows the flow as it goes (Rules.lavaFlowSoFar), the structure over a river too.
  it('Ember lava so far is the flow stopped where the path ends', () => {
    const s = withLava(play(...start(Em, 'Desert', [4, 88])), 4, 3);
    expect(Rules.lavaFlowSoFar(s, Em, 4, [])).toBe(s);

    const one = Rules.lavaFlowSoFar(s, Em, 4, [16])!;
    const flowed = playFrom(s, { $type: 'LetLavaFlow', player: Em, from: 4, path: [16] }); // as the flow itself
    expect(one.map).toEqual(flowed.map);
    expect(one.hexTerrain).toEqual(flowed.hexTerrain);
    expect(one.lava).toEqual(flowed.lava);
    expect(lavaAt(one, 16)).toBe(2);

    const river = Rules.lavaFlowSoFar(s, Em, 4, [3, 15])!; // on over Lake 3, onto river 15
    expect(river.hexTerrain[3]).toBe('Volcano');
    expect(river.hexTerrain[15]).toBe('River');
    expect(river.map[15]!.owner).toBe(Em);
    expect(lavaAt(river, 15)).toBe(1); // 3: one left on 3, one taken by the river, one still under it
    expect(Rules.lavaFlowSoFar(s, Em, 4, [28])).toBeNull(); // not next to it
  });

  // As on BGA (585709876, 557813258): a structure flowing out of a town leaves the part of the rest
  // holding the town's key a town, whatever its power; the other parts are in no town and may form another.
  it("Ember lava leaves only the key's part of a town in it", () => {
    // 2-3-4-5-6 in a line, the key on 5: 4 flows out, leaving 2-3 and 5-6 (4 power each).
    let s = play(...start(Em, 'Desert', [4, 88]));
    s = put(s, Em, [2, 'TradingPost'], [3, 'TradingPost'], [5, 'TradingPost'], [6, 'TradingPost']);
    s = withLava(withPlayer(s, { ...playerOf(s, Em), townHexes: [2, 3, 4, 5, 6] }), 4, 2);
    s = { ...s, placedKeys: [...s.placedKeys, { tile: s.keyBank[0]![0]!, owner: Em, hex: 5 }] };
    const split = playFrom(s, { $type: 'LetLavaFlow', player: Em, from: 4, path: [16] });
    expect(playerOf(split, Em).townHexes).toEqual([5, 6]); // the key's part, below a town, stays one
  });

  // As on BGA (557813258 #239): the free bridge across a river the lava crossed needs no structure of
  // theirs at either end.
  it('Ember lava bridge needs no structure at its ends', () => {
    let s = play(...start(Em, 'Desert', [4, 88]));
    s = withLava(put(s, Em, [16, 'Dwelling']), 16, 5);
    const flowed = playFrom(s, {
      $type: 'LetLavaFlow',
      player: Em,
      from: 16,
      path: [15, 27, 39],
      bridgeA: 16,
      bridgeB: 27,
    }); // across 15, on to 39
    expect(isBridged(flowed, 16, 27)).toBe(true);
    expect(flowed.map[16]).toBeNull();
    expect(flowed.map[27]).toBeNull();
    expect(flowed.map[39]!.owner).toBe(Em);
  });

  it('Ember have no shipping', () => {
    let s = rich(play(...start(Em, 'Desert', [4, 88])), Em);
    const supply = playerOf(s, Em).priestSupply;
    s = withPlayer(s, {
      ...playerOf(s, Em),
      priests: [...playerOf(s, Em).priests, supply[0]!],
      priestSupply: supply.slice(1),
    });
    expect(playerOf(s, Em).shipping).toBe(0);
    expect(Rules.apply(s, { $type: 'UpgradeShipping', player: Em }).accepted).toBe(false);
  });

  // ---------- Geologists ----------

  it('Geologists build next to their rocks without transforming', () => {
    const s = rich(play(...start(Ge, 'Forest', [9, 60])), Ge);
    expect(rockList(playerOf(s, Ge))).toEqual(['Forest']);
    expect(refusal(s, build(Ge, 2, 8))).toMatch(/^The Geologists can't transform terrain/); // Plains: not next to Forest
    const built = playFrom(s, build(Ge, 2, 10)); // Lake: next to Forest on the wheel
    expect(built.hexTerrain[10]).toBe('Lake');
    expect(rockList(playerOf(built, Ge))).toContain('Lake');
  });

  it('Geologists spades move rocks and seven rocks all come off', () => {
    const s = charged(play(...start(Ge, 'Forest', [9, 60])));
    const spade = playFrom(s, { $type: 'TakePowerAction', player: Ge, action: 4 });
    expect(playerOf(spade, Ge).rockMovesOwed).toBe(1);
    expect(refusal(spade, { $type: 'MoveRock', player: Ge, terrain: 'Desert' })).toMatch(
      /^A rock goes onto/,
    );
    expect(
      rockList(
        playerOf(playFrom(spade, { $type: 'MoveRock', player: Ge, terrain: 'Mountain' }), Ge),
      ),
    ).toContain('Mountain');

    const six = withPlayer(spade, {
      ...playerOf(spade, Ge),
      rocks: TERRAIN_WHEEL.filter((t) => t !== 'Mountain'),
    });
    expect(
      rockList(playerOf(playFrom(six, { $type: 'MoveRock', player: Ge, terrain: 'Mountain' }), Ge)),
    ).toHaveLength(0);
  });

  // As on BGA (920031063 #129): a spade used on the rocks scores the round tile's spades.
  it("Geologists rock spades score the round tile's spades", () => {
    let s = charged(play(...start(Ge, 'Forest', [9, 60])));
    const spadeTile = ROUND_TILES.findIndex((tile) => tile.victoryPointsPerSpade > 0);
    const chosenRoundTiles = s.chosenRoundTiles.slice();
    chosenRoundTiles[s.round - 1] = spadeTile;
    s = { ...s, chosenRoundTiles };
    const spade = playFrom(s, { $type: 'TakePowerAction', player: Ge, action: 4 });
    const moved = playFrom(spade, { $type: 'MoveRock', player: Ge, terrain: 'Mountain' });
    expect(playerOf(moved, Ge).victoryPoints).toBe(
      playerOf(spade, Ge).victoryPoints + ROUND_TILES[spadeTile]!.victoryPointsPerSpade,
    );
  });

  // ---------- Changelings ----------

  it('Changelings choose B and C and build each dwelling on its own terrain', () => {
    const setUp: Move[] = [
      { $type: 'ChooseChangelingTerrains', player: Ch, b: 'Swamp', c: 'Desert' },
    ];
    const moves = start(Ch, 'Plains', [16, 17], setUp);
    const chooseIdx = moves.findIndex((move) => move.$type === 'ChooseChangelingTerrains');
    const confirmed = play(...moves.slice(0, chooseIdx));
    expect(confirmed.phase).toBe('ChoosingSpecialTerrain'); // after any volcano faction's terrain
    expect(Rules.lateTerrainChooser(confirmed)).toBe(Ch);
    expect(playerOf(confirmed, Ch).coins).toBe(0); // starting resources once B and C are chosen
    const chosen = playFrom(confirmed, setUp[0]!);
    expect(chosen.phase).toBe('PlacingDwellings'); // Calculator: the starting dwellings next
    expect(playerOf(chosen, Ch).coins).toBe(factionStartingCoins(Ch));

    const placeIdx = moves.findIndex((move) => move.$type === 'PlaceStartingDwelling');
    const placing = play(...moves.slice(0, placeIdx), startAt(Ch, 0, 16));
    expect(refusal(placing, startAt(Ch, 1, 107))).toBe(
      "The Changelings' starting dwellings must be placed on Swamp.",
    );

    const s = rich(play(...moves), Ch);
    const built = playFrom(s, build(Ch, 2, 4)); // the third dwelling is C: Desert
    expect(built.hexTerrain[4]).toBe('Desert');
    expect(refusal(s, upgradeTo(Ch, 'TradingPost', 0, 17))).toBe(
      "The Changelings' next trading post is Plains: it can only replace a dwelling of that colour.",
    );
    playFrom(s, upgradeTo(Ch, 'TradingPost', 0, 16));
  });

  it('the volcano faction chooses before the Changelings and a game set up in progress asks only them', () => {
    const both: GameOptions = { ...FAN_OPTIONS, calculator: false };
    let s = playFrom(
      choosing(both, 2),
      { $type: 'AddPlayer', faction: Ch },
      { $type: 'ChooseStartingTerrain', player: Ch, terrain: 'Plains' },
      { $type: 'AddPlayer', faction: Fw },
      { $type: 'ConfirmFactions' },
    );
    expect(s.phase).toBe('ChoosingSpecialTerrain');
    expect(Rules.lateTerrainChooser(s)).toBe(Fw);
    expect(
      refusal(s, { $type: 'ChooseChangelingTerrains', player: Ch, b: 'Swamp', c: 'Lake' }),
    ).toBe('The Firewalkers choose their starting terrain first.');
    s = playFrom(s, { $type: 'ChooseStartingTerrain', player: Fw, terrain: 'Desert' });
    expect(Rules.lateTerrainChooser(s)).toBe(Ch);
    expect(
      refusal(s, { $type: 'ChooseChangelingTerrains', player: Ch, b: 'Desert', c: 'Lake' }),
    ).toBe("Desert is another faction's home or starting terrain.");
    s = playFrom(s, { $type: 'ChooseChangelingTerrains', player: Ch, b: 'Swamp', c: 'Lake' });
    expect(s.phase).toBe('SettingStartingVictoryPoints');

    const setup = playFrom(
      choosing({ ...both, setUpInProgress: true }, 2),
      { $type: 'AddPlayer', faction: Ch },
      { $type: 'ChooseStartingTerrain', player: Ch, terrain: 'Plains' },
      { $type: 'AddPlayer', faction: Fw },
      { $type: 'ConfirmFactions' },
    );
    expect(Rules.lateTerrainChooser(setup)).toBe(Ch); // the volcano faction chooses nothing in a game set up in progress
    expect(
      playFrom(setup, { $type: 'ChooseChangelingTerrains', player: Ch, b: 'Swamp', c: 'Lake' })
        .phase,
    ).toBe('SettingUp');
  });
});
