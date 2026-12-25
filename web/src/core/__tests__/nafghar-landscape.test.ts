import { describe, expect, it } from 'vitest';

import {
  CONFIG,
  DEFAULT_GAME_OPTIONS,
  FAVORS,
  LandscapeOffer,
  ROUND_TILES,
  ROUND_TILE_COUNT,
  Rules,
  TRACK_INDEX,
  ZERO_INCOME,
  createCost,
  createIncome,
  createPiece,
  createPower,
  factionBuildingCost,
  factionKind,
  factionMaxShipping,
  factionMaxSpadeUpgrades,
  isHexOccupied,
  landscapeHex,
  layoutHexCount,
  layoutNeighbors,
  multiplyCost,
  multiplyIncome,
  playerBuildTerrain,
  playerHoldsFavor,
  playerOf,
  playerSpadeCost,
  powerTotal,
  withPlayer,
  type Faction,
  type GameOptions,
  type GameState,
  type Income,
  type LandscapeSide,
  type Move,
  type PieceKind,
  type Power,
  type Terrain,
} from '..';
import {
  accept,
  build,
  charged,
  end,
  getPriest,
  passKeeping,
  play,
  playFrom,
  ruled,
  solo,
  startWith,
  tilesChosen,
  upgradeTo,
} from './test-helpers';

// Nafghar's landscapes for the fan factions (rules/landscapes-nafghar). Each starts one fan faction
// alone (Calculator, Free play, base map) with Nafghar's landscapes in, joining with the idea
// given; the landscape is put straight onto a hex unless placing it is the point. Each effect is
// compared with the same faction's other idea.
// Home hexes: Wisps on Lake 3 and 89; Goblins on Swamp 17 and 101; Prospectors on Plains 16 and
// 107; Chash Dallah on Forest 9 and 60 (the Enlightened too); Dynion Geifr on Mountain 1 and 108
// (2 Forest next to 1); Djinni on Desert 4 and 88; Conspirators on Mountain 1 and 108; Time
// Travellers on 16 and 107; Treasurers on 5 and 112 (their round 1 income waiting for the Safe);
// Chash Dallah's 9 has Lake 10 beside it. Power actions: 2 is 7 coins, 5 the 2 spades.
describe('NafgharLandscapeTests', () => {
  const Wi: Faction = 'Wisps';
  const Gb: Faction = 'Goblins';
  const Pr: Faction = 'Prospectors';
  const CD: Faction = 'ChashDallah';
  const Dy: Faction = 'DynionGeifr';
  const Dj: Faction = 'Djinni';
  const En: Faction = 'Enlightened';
  const Co: Faction = 'Conspirators';
  const TT: Faction = 'TimeTravellers';
  const Tr: Faction = 'Treasurers';
  const Ar: Faction = 'Architects';
  const At: Faction = 'Atlanteans';
  const Wy: Faction = 'ChildrenOfTheWyrm';
  const Av: Faction = 'Archivists';
  const Se: Faction = 'Selkies';
  const Sn: Faction = 'SnowShamans';

  const NAFGHAR: GameOptions = {
    ...DEFAULT_GAME_OPTIONS,
    calculator: true,
    fanFactions: true,
    fanFactionLandscapes: true,
  };

  // solo (test-helpers) with Nafghar's landscapes, the faction joining with this idea (the Djinni
  // taking their starting steps on Water before the pass tile).
  const start = (f: Faction, idea: number, ...hexes: number[]): GameState => {
    const moves = solo(f, ...hexes);
    moves[0] = { $type: 'ChooseGame', game: 'TerraMystica', options: NAFGHAR };
    const joinIdx = moves.findIndex((move) => move.$type === 'AddPlayer');
    moves[joinIdx] = { $type: 'AddPlayer', faction: f, landscapeIdea: idea };
    if (f === Dj) {
      moves.splice(moves.length - 1, 0, {
        $type: 'TakeStartingSteps',
        player: Dj,
        track: 'Water',
      });
    }
    return play(...moves);
  };

  const rich = (s: GameState, f: Faction): GameState =>
    withPlayer(s, { ...playerOf(s, f), coins: 30, workers: 30 });

  // A Fire & Ice fan faction alone (as fan-faction-fire-and-ice.test.ts start), joining with this
  // idea: its starting terrain if it chooses one, its starting dwellings (the Atlanteans'
  // stronghold) on these hexes, the moves before the pass tile, then pass tile 9.
  const iceStart = (
    f: Faction,
    idea: number,
    terrain: Terrain | null,
    hexes: readonly number[],
    ...beforePick: readonly Move[]
  ): GameState => {
    const moves: Move[] = [
      ...tilesChosen({ $type: 'ChooseGame', game: 'TerraMystica', options: NAFGHAR }),
      { $type: 'AddPlayer', faction: f, landscapeIdea: idea },
    ];
    const kind = factionKind(f);
    if (kind === 'Ice' || kind === 'Variable') {
      moves.push({ $type: 'ChooseStartingTerrain', player: f, terrain: terrain! });
    }
    moves.push({ $type: 'ConfirmFactions' });
    const pieceKind: PieceKind = f === 'Atlanteans' ? 'Stronghold' : 'Dwelling';
    for (let i = 0; i < hexes.length; i++) {
      moves.push({
        $type: 'PlaceStartingDwelling',
        dwelling: createPiece(f, pieceKind, i),
        hex: hexes[i]!,
      });
    }
    moves.push(...beforePick);
    moves.push({ $type: 'PickPassTile', player: f, tile: 9 });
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

  const withStronghold = (s: GameState, f: Faction): GameState =>
    withPlayer(s, {
      ...playerOf(s, f),
      strongholdBank: Array.from({ length: CONFIG.strongholdsPerPlayer }, () => null),
    });

  // Every chosen round tile made this one (the Time Travellers score other rounds' tiles).
  const allRoundTiles = (s: GameState, tile: number): GameState => ({
    ...s,
    chosenRoundTiles: s.chosenRoundTiles.map(() => tile),
  });

  const landscape = (s: GameState, f: Faction, hex: number): GameState => {
    const map = s.map.slice();
    map[hex] = createPiece(f, 'Landscape', 0);
    return { ...s, map };
  };

  it('the Lantern Market makes every trading house 2 workers and 3 coins', () => {
    expect(Rules.upgradeCost(landscape(start(Wi, 2, 3, 89), Wi, 2), 'TradingPost', Wi, 3)).toEqual(
      createCost(3, 2),
    );
    expect(Rules.upgradeCost(start(Wi, 1, 3, 89), 'TradingPost', Wi, 3)).not.toEqual(
      createCost(3, 2),
    ); // alone: doubled
    // (Not with the Glimmering Pool next to the dwelling: it too saves the doubling.)
  });

  it('the Sprawling Market adds 2 coins income while the Goblins hold no treasures', () => {
    const s = landscape(start(Gb, 1, 17, 101), Gb, 4);
    expect(Rules.landscapeIncome(withPlayer(s, { ...playerOf(s, Gb), treasures: 0 }), Gb)).toEqual(
      createIncome(2, 0, 0, 0),
    );
    expect(Rules.landscapeIncome(withPlayer(s, { ...playerOf(s, Gb), treasures: 1 }), Gb)).toEqual(
      ZERO_INCOME,
    );
  });

  it('the Gold Seam brings 2 coins with spades', () => {
    const coins = (idea: number): number => {
      const s = charged(landscape(start(Pr, idea, 16, 107), Pr, 4));
      return (
        playerOf(playFrom(s, { $type: 'TakePowerAction', player: Pr, action: 4 }), Pr).coins -
        playerOf(s, Pr).coins
      ); // a spade: a priest for the Prospectors
    };
    expect(coins(2)).toBe(coins(1) + 2);
  });

  it('the Grand Eyrie adds 2 VP to each income track step', () => {
    const points = (idea: number): number => {
      const s = rich(landscape(start(CD, idea, 9, 60), CD, 4), CD);
      return (
        playerOf(playFrom(s, { $type: 'AdvanceIncomeTrack', player: CD }), CD).victoryPoints -
        playerOf(s, CD).victoryPoints
      );
    };
    expect(points(1)).toBe(points(3) + 2);
  });

  it('the Shepherds Fold scores a VP per structure without a scoring favor', () => {
    const points = (idea: number): number => {
      const s = rich(start(Dy, idea, 1, 108), Dy);
      return (
        playerOf(playFrom(s, { $type: 'PlaceLandscape', player: Dy, hex: 2 }), Dy).victoryPoints -
        playerOf(s, Dy).victoryPoints
      ); // Forest next to their 1
    };
    expect(points(2)).toBe(points(1) + 3); // their 1 and 108, and the Fold itself
  });

  it('the Esoteric Bazaar turns a priest beyond the supply into 2 workers', () => {
    const workers = (idea: number): number => {
      let s = charged(landscape(start(Dj, idea, 4, 88), Dj, 3));
      s = withPlayer(s, { ...playerOf(s, Dj), priestSupply: [] });
      return playerOf(playFrom(s, getPriest(Dj)), Dj).workers - playerOf(s, Dj).workers;
    };
    expect(workers(1)).toBe(workers(2) + 2);
  });

  it('the Temple of Insight doubles power actions for 1 more power and closes the 2 spades', () => {
    const without = charged(start(En, 0, 9, 60));
    const temple = landscape(without, En, 4);
    expect(Rules.powerActionCost(temple, En, 2)).toBe(Rules.powerActionCost(without, En, 2) + 1);
    const coins = (s: GameState): number =>
      playerOf(playFrom(s, { $type: 'TakePowerAction', player: En, action: 2 }), En).coins -
      playerOf(s, En).coins;
    expect(coins(temple)).toBe(2 * coins(without));
    expect(Rules.apply(temple, { $type: 'TakePowerAction', player: En, action: 5 }).accepted).toBe(
      false,
    );
    expect(Rules.apply(without, { $type: 'TakePowerAction', player: En, action: 5 }).accepted).toBe(
      true,
    );
  });

  it('the Flocking Office offers income steps without the coins', () => {
    const s = rich(start(CD, 2, 9, 60), CD);
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: CD, hex: 10 }); // Lake to Forest, next to their 9
    expect(playerOf(placed, CD).landscapeOffers).toBe(LandscapeOffer.IncomeSteps);
    expect(playerOf(placed, CD).flockingStepsLeft).toBeGreaterThan(0);
    const stepped = playFrom(placed, { $type: 'AdvanceIncomeTrack', player: CD });
    expect(playerOf(stepped, CD).incomeTrack).toBe(playerOf(placed, CD).incomeTrack + 1);
    expect(playerOf(stepped, CD).coins).toBe(playerOf(placed, CD).coins);
    expect(playerOf(stepped, CD).workers).toBeLessThan(playerOf(placed, CD).workers);
    expect(playerOf(stepped, CD).flockingStepsLeft).toBe(
      playerOf(placed, CD).flockingStepsLeft - 1,
    );
  });

  it('the Hall of the Covenant offers a 3-step favor of a cult at 0', () => {
    const s = rich(start(Co, 0, 1, 108), Co); // the Conspirators start on 0 everywhere
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: Co, hex: 2 }); // Forest to Mountain, next to their 1
    expect(playerOf(placed, Co).landscapeOffers).toBe(LandscapeOffer.CovenantFavor);
    const favor = Rules.covenantFavors(placed, Co)[0]!;
    expect(FAVORS[favor]!.steps).toBe(3);
    const taken = playFrom(placed, { $type: 'TakeFavor', player: Co, favor });
    expect(playerHoldsFavor(playerOf(taken, Co), favor)).toBe(true);
    expect(playerOf(taken, Co).landscapeOffers).toBe(LandscapeOffer.None);
  });

  it('the Treasure Shrine turns a treasure into a priest per 4 steps', () => {
    let s = landscape(start(Gb, 2, 17, 101), Gb, 4);
    s = withPlayer(s, { ...playerOf(s, Gb), treasures: 1, trackSteps: [8, 0, 0, 0] });
    const spent = playFrom(s, { $type: 'SpendTreasureAtShrine', player: Gb, track: 'Fire' });
    expect(playerOf(spent, Gb).priests).toHaveLength(playerOf(s, Gb).priests.length + 2);
    expect(playerOf(spent, Gb).treasures).toBe(0);
    expect(
      Rules.apply(s, { $type: 'SpendTreasureAtShrine', player: Gb, track: 'Water' }).accepted,
    ).toBe(false); // 0 steps there
  });

  it('the Mirage Gallery takes a priest back from the cult board when the supply is empty', () => {
    let s = charged(landscape(start(Dj, 2, 4, 88), Dj, 3));
    const priest = playerOf(s, Dj).priestSupply[0]!;
    const zones = s.priestZones.map((zone) => zone.slice());
    zones[TRACK_INDEX.Fire]![0] = priest;
    s = { ...withPlayer(s, { ...playerOf(s, Dj), priestSupply: [] }), priestZones: zones };
    const owed = playFrom(s, getPriest(Dj));
    expect(playerOf(owed, Dj).mirageRecallsOwed).toBe(1);
    expect(Rules.apply(owed, { $type: 'TakePowerAction', player: Dj, action: 2 }).accepted).toBe(
      false,
    ); // everyone waits
    const back = playFrom(owed, { $type: 'RecallPriest', player: Dj, track: 'Fire', slot: 0 });
    expect(playerOf(back, Dj).priests).toHaveLength(playerOf(owed, Dj).priests.length + 1);
    expect(back.priestZones[TRACK_INDEX.Fire]![0]).toBeNull();
    expect(playerOf(back, Dj).trackSteps).toEqual(playerOf(owed, Dj).trackSteps); // the marker stays
    expect(playerOf(back, Dj).mirageRecallsOwed).toBe(0);
    expect(
      playerOf(playFrom(owed, { $type: 'RecallPriest', player: Dj }), Dj).mirageRecallsOwed,
    ).toBe(0); // given up
  });

  it('the Glimmering Pool goes free on a Lake hex in reach and cheapens trading houses next to it', () => {
    // No Lake is in reach of 3 or 89 (none next to them, none one river hex away): a dwelling of theirs on Plains 90
    // brings Lake 103 next to them.
    const reaching = (idea: number): GameState => {
      const s0 = rich(start(Wi, idea, 3, 89), Wi);
      const map = s0.map.slice();
      map[90] = createPiece(Wi, 'Dwelling', 7);
      return { ...s0, map };
    };
    const s = reaching(1);
    const lake = 103;
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: Wi, hex: lake });
    expect(landscapeHex(placed, Wi)).toBe(lake);
    expect([playerOf(placed, Wi).coins, playerOf(placed, Wi).workers]).toEqual([
      playerOf(s, Wi).coins,
      playerOf(s, Wi).workers,
    ]);
    expect(
      Rules.apply(reaching(2), { $type: 'PlaceLandscape', player: Wi, hex: lake }).accepted,
    ).toBe(false); // the Lantern Market: not so

    const next = layoutNeighbors(s.layout, 3).find(
      (hex) => !isHexOccupied(s, hex) && s.hexTerrain[hex] !== 'River',
    )!;
    expect(Rules.upgradeCost(landscape(s, Wi, next), 'TradingPost', Wi, 3)).toEqual(
      factionBuildingCost(Wi, 'TradingPost'),
    );
    expect(Rules.upgradeCost(s, 'TradingPost', Wi, 3)).not.toEqual(
      factionBuildingCost(Wi, 'TradingPost'),
    ); // alone: doubled
  });

  it('the Perpetual Hourglass gives a power when the round tile scores', () => {
    const spadeTile = Array.from({ length: ROUND_TILE_COUNT }, (_, i) => i).find(
      (i) => ROUND_TILES[i]!.victoryPointsPerSpade > 0,
    )!;
    const after = (idea: number): Power => {
      let s = rich(landscape(start(TT, idea, 16, 107), TT, 4), TT);
      // The Time Travellers score other rounds' tiles (scoringTiles): every tile made the spade one.
      s = { ...s, chosenRoundTiles: s.chosenRoundTiles.map(() => spadeTile) };
      const home = playerBuildTerrain(playerOf(s, TT))!;
      const target = Array.from({ length: layoutHexCount(s.layout) }, (_, hex) => hex).find(
        (hex) => Rules.apply(s, { $type: 'TransformTerrain', player: TT, hex, to: home }).accepted,
      )!;
      return playerOf(
        playFrom(s, { $type: 'TransformTerrain', player: TT, hex: target, to: home }),
        TT,
      ).power;
    };
    expect(after(1)).not.toEqual(after(2));
  });

  it('the Stock Exchange adds a worker to the Safe for every 3 kept out', () => {
    const stored = (idea: number): GameState => {
      const s: GameState = {
        ...rich(landscape(start(Tr, idea, 5, 112), Tr, 4), Tr),
        treasuryOffer: createIncome(6, 3, 0, 0),
      };
      expect(s.treasuryIncome).toBe(true);
      return playFrom(s, {
        $type: 'StoreInTreasury',
        player: Tr,
        coins: 0,
        workers: 0,
        priests: 0,
      });
    };
    const s1 = stored(1);
    const s2 = stored(2);
    expect([playerOf(s1, Tr).safeCoins, playerOf(s1, Tr).safeWorkers]).toEqual([
      playerOf(s2, Tr).safeCoins + 2,
      playerOf(s2, Tr).safeWorkers + 1,
    ]);
  });

  it('the Mint takes up to 2 and 2 out of the Safe after the income doubled', () => {
    const s: GameState = {
      ...rich(landscape(start(Tr, 3, 5, 112), Tr, 4), Tr),
      treasuryOffer: createIncome(3, 3, 0, 0),
    };
    const stored = playFrom(s, {
      $type: 'StoreInTreasury',
      player: Tr,
      coins: 3,
      workers: 3,
      priests: 0,
    });
    expect(stored.safeTakeOut).toEqual(createIncome(2, 2, 0, 0));
    expect(Rules.apply(stored, passKeeping(Tr)).accepted).toBe(false); // everything waits
    expect(
      Rules.apply(stored, { $type: 'TakeFromSafe', player: Tr, coins: 3, workers: 0 }).accepted,
    ).toBe(false);
    const taken = playFrom(stored, { $type: 'TakeFromSafe', player: Tr, coins: 2, workers: 1 });
    expect(taken.safeTakeOut).toBeNull();
    expect([playerOf(taken, Tr).safeCoins, playerOf(taken, Tr).safeWorkers]).toEqual([
      playerOf(stored, Tr).safeCoins - 2,
      playerOf(stored, Tr).safeWorkers - 1,
    ]);
    expect([playerOf(taken, Tr).coins, playerOf(taken, Tr).workers]).toEqual([
      playerOf(stored, Tr).coins + 4,
      playerOf(stored, Tr).workers + 2,
    ]);
    expect(taken.treasuryOffer).toBeNull(); // not received
  });

  it('the Emergency Department offers up to 3 coins and 2 workers out of the Safe on placing', () => {
    let s = playFrom(start(Tr, 2, 5, 112), {
      $type: 'StoreInTreasury',
      player: Tr,
      coins: 0,
      workers: 0,
      priests: 0,
    });
    s = rich(s, Tr);
    s = withPlayer(s, { ...playerOf(s, Tr), safeCoins: 5, safeWorkers: 1 });
    const hex = Array.from({ length: layoutHexCount(s.layout) }, (_, h) => h).find(
      (h) => Rules.apply(s, { $type: 'PlaceLandscape', player: Tr, hex: h }).accepted,
    )!;
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: Tr, hex });
    expect(placed.safeTakeOut).toEqual(createIncome(3, 1, 0, 0));
    expect(
      playFrom(placed, { $type: 'TakeFromSafe', player: Tr, coins: 0, workers: 0 }).safeTakeOut,
    ).toBeNull(); // given up
  });

  // ---------- Costs, automatic effects, cult bonuses and towns ----------

  it('the Bridgehead saves 2 spades across a bridge from it', () => {
    const workers = (idea: number): number => {
      let s = rich(landscape(start(Ar, idea, 5, 112), Ar, 17), Ar);
      s = { ...s, bridges: [...s.bridges, { owner: Ar, hexA: 17, hexB: 31 }] };
      return Rules.buildCost(s, Ar, 31).workers; // Forest to Wasteland: 2 spades
    };
    const spade = playerSpadeCost(playerOf(start(Ar, 1, 5, 112), Ar)).workers;
    expect(workers(1)).toBe(workers(2) - spade); // 1 saved by any bridge of theirs, 2 from the Bridgehead
    let bridged = rich(landscape(start(Ar, 1, 5, 112), Ar, 17), Ar);
    bridged = { ...bridged, bridges: [...bridged.bridges, { owner: Ar, hexA: 17, hexB: 31 }] };
    expect(Rules.buildTransformCost(bridged, Ar, 31, 'Wasteland')).toEqual(createCost(0, 0)); // the hover cost: both spades saved
    expect(Rules.transformCost(bridged, Ar, 31, 'Wasteland')).toEqual(
      multiplyCost(playerSpadeCost(playerOf(bridged, Ar)), 2),
    ); // terraforming alone: no saving
  });

  it('the Abyssal Quarry makes the Atlanteans bridge 1 worker', () => {
    const workers = (idea: number): number => {
      // Their stronghold on 3 has no bridge spot; a dwelling on 17 has one (17 to 31, as in the Architects' tests).
      let s = rich(
        landscape(
          iceStart(At, idea, null, [3], { $type: 'FormTown', player: At, token: 4, hex: 3 }),
          At,
          100,
        ),
        At,
      );
      s = put(s, At, [17, 'Dwelling']);
      return (
        playerOf(s, At).workers -
        playerOf(playFrom(s, { $type: 'BuildBridge', player: At }), At).workers
      );
    };
    expect(workers(2)).toBe(1);
    expect(workers(1)).toBe(CONFIG.engineersBridgeWorkers);
  });

  it('the Roost takes a coin off a power action paid in coins', () => {
    expect(Rules.coinPowerActionCost(landscape(start(CD, 3, 9, 60), CD, 4), CD, 1)).toBe(
      Rules.coinPowerActionCost(landscape(start(CD, 1, 9, 60), CD, 4), CD, 1) - 1,
    );
  });

  it('the Brood Pit makes power from a build next to it 2 VP cheaper', () => {
    // An opponent's build on Plains 16, next to the Wyrm's 17 and to the landscape on 4: 3 power offered.
    const paid = (idea: number): number => {
      let s = landscape(start(Wy, idea, 17, 101), Wy, 4);
      s = {
        ...withPlayer(s, { ...playerOf(s, Wy), power: createPower(5, 7, 0), victoryPoints: 20 }),
        powerOffers: [{ player: Wy, power: 3, hex: 16, builder: 'Giants' }],
      };
      return playerOf(s, Wy).victoryPoints - playerOf(playFrom(s, accept(Wy)), Wy).victoryPoints;
    };
    expect(paid(2)).toBe(1); // 3 power: 2 VP, 1 less for the Wyrm
    expect(paid(1)).toBe(0);
  });

  it('the Subterranean Siphon brings a token when an opponent takes power from a Wyrm build', () => {
    // The Wyrm on Swamp 21 (next to the Witches' 9) and 101; the Witches on 9 and 60. The Wyrm act first.
    const after = (idea: number): Power => {
      const moves = startWith([Wy, 'Witches'], 21, 9, 60, 101);
      moves[0] = {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: {
          ...DEFAULT_GAME_OPTIONS,
          calculator: false,
          fanFactions: true,
          fanFactionLandscapes: true,
        },
      };
      const idx = moves.findIndex(
        (move) => move.$type === 'AddPlayer' && move.faction === 'ChildrenOfTheWyrm',
      );
      moves[idx] = { $type: 'AddPlayer', faction: Wy, landscapeIdea: idea };
      const s = rich(landscape(play(...moves), Wy, 0), Wy);
      let built = playFrom(s, upgradeTo(Wy, 'TradingPost', 0, 21));
      if (built.powerOffers.length > 0) {
        built = playFrom(built, accept('Witches'));
      }
      return playerOf(built, Wy).power;
    };
    const p1 = after(1);
    const p2 = after(2);
    expect(powerTotal(p2)).toBe(powerTotal(p1) + 1);
    expect(p2.bowl1).toBe(p1.bowl1 + 1);
  });

  it("the Independent District counts the Prospectors' own trading houses", () => {
    const coins = (idea: number): number => {
      let s = landscape(start(Pr, idea, 16, 107), Pr, 4);
      const map = s.map.slice();
      map[16] = createPiece(Pr, 'TradingPost', 50);
      s = withStronghold({ ...s, map }, Pr);
      return (
        playerOf(
          playFrom(s, { $type: 'BonusCoinsForTradingPosts', player: Pr, source: 'Stronghold' }),
          Pr,
        ).coins - playerOf(s, Pr).coins
      );
    };
    expect(coins(1)).toBe(coins(2) + 1);
  });

  it('the Glacial Warden saves the extra worker of a river dwelling with a bridge on its edge', () => {
    // River 15 between the Selkies' 2 and 27 (apart); a bridge of theirs from 16 to 27, both next to 15.
    const workers = (idea: number): number => {
      let s = rich(landscape(iceStart(Se, idea, 'Lake', [3, 89]), Se, 4), Se);
      s = {
        ...put(s, Se, [2, 'Dwelling'], [27, 'Dwelling']),
        bridges: [...s.bridges, { owner: Se, hexA: 16, hexB: 27 }],
      };
      return playerOf(s, Se).workers - playerOf(playFrom(s, build(Se, 2, 15)), Se).workers;
    };
    expect(workers(1)).toBe(workers(2) - 1);
  });

  it('Drift Ice reaches one river further when placed', () => {
    const selkies = (idea: number): GameState => rich(iceStart(Se, idea, 'Lake', [3, 89]), Se);
    const drift = selkies(2);
    const bridge = selkies(1);
    const further = Array.from({ length: layoutHexCount(drift.layout) }, (_, hex) => hex).find(
      (hex) =>
        Rules.apply(drift, { $type: 'PlaceLandscape', player: Se, hex }).accepted &&
        !Rules.apply(bridge, { $type: 'PlaceLandscape', player: Se, hex }).accepted,
    )!;
    expect(
      playFrom(drift, { $type: 'PlaceLandscape', player: Se, hex: further }).driftIceBoost,
    ).toBe(false); // only for that placing
  });

  it('the Frozen Totem scores a VP for each advance not made on passing', () => {
    const s = iceStart(Sn, 0, 'Lake', [3, 89]);
    const left =
      factionMaxShipping(Sn) -
      playerOf(s, Sn).shipping +
      factionMaxSpadeUpgrades(Sn) -
      playerOf(s, Sn).spadeUpgrades;
    expect(left).toBeGreaterThan(0);
    const gain = (g: GameState): number =>
      playerOf(playFrom(g, passKeeping(Sn)), Sn).victoryPoints - playerOf(g, Sn).victoryPoints;
    expect(gain(landscape(s, Sn, 4))).toBe(gain(s) + left);
  });

  it('the Esoteric Vault owes a cult step for each coin on the pass tile taken', () => {
    const passed = (s: GameState): GameState => {
      const tile = s.passTileBank.find((t): t is number => t !== null)!;
      const passTileCoins = s.passTileCoins.slice();
      passTileCoins[tile] = 2;
      return playFrom({ ...s, passTileCoins }, { $type: 'Pass', player: Av, passTile: tile });
    };
    const without = start(Av, 0, 4, 88);
    expect(playerOf(passed(landscape(without, Av, 5)), Av).cultStepsOwed).toBe(
      playerOf(passed(without), Av).cultStepsOwed + 2,
    );
  });

  it("the Time Rift adds the other round's cult bonus at double its requirement", () => {
    const id = Array.from({ length: ROUND_TILE_COUNT }, (_, i) => i).find(
      (i) =>
        ROUND_TILES[i]!.track !== null &&
        ROUND_TILES[i]!.spadesPerReward === 0 &&
        ROUND_TILES[i]!.reward !== ZERO_INCOME &&
        ROUND_TILES[i]!.coinsPerPriestOnTracks === 0,
    )!;
    const tile = ROUND_TILES[id]!;
    const rift = (idea: number, side: LandscapeSide): Income => {
      let s = allRoundTiles(landscape(start(TT, idea, 16, 107), TT, 4), id);
      s = withPlayer(s, {
        ...playerOf(s, TT),
        trackSteps: [10, 10, 10, 10],
        landscapeSide: side,
      });
      return Rules.timeRiftIncome(s, TT);
    };
    const expected = multiplyIncome(tile.reward, Math.trunc(10 / (2 * tile.stepsPerReward)));
    expect(rift(2, 'A')).toEqual(expected); // the next round's
    expect(rift(2, 'B')).toEqual(expected); // the previous round's (round 1: round 5's)
    expect(rift(1, 'A')).toEqual(ZERO_INCOME);
  });

  it("the Tidal Forum lowers its town's power by 1", () => {
    // 89 (the landscape, 1), 100 (dwelling, 1), 101 and 102 (trading houses, 2 each): 6 power, 4 structures.
    const formable = (idea: number): boolean => {
      let s = iceStart(At, idea, null, [3], { $type: 'FormTown', player: At, token: 4, hex: 3 });
      s = put(
        landscape(s, At, 89),
        At,
        [100, 'Dwelling'],
        [101, 'TradingPost'],
        [102, 'TradingPost'],
      );
      return Rules.formableTowns(s, At).some((town) => town.includes(89));
    };
    expect(formable(1)).toBe(true);
    expect(formable(2)).toBe(false);
  });

  it('the High Pasture scores 10 VP when it makes the fifth town', () => {
    // Every Dynion Geifr structure is 2 power: 1, 0 and 13 make 6 with three; the landscape on 2 makes the town.
    // Four keys of theirs are already on the map.
    const townPoints = (idea: number): number => {
      let s = rich(start(Dy, idea, 1, 108), Dy);
      s = {
        ...put(s, Dy, [0, 'Dwelling'], [13, 'Dwelling']),
        placedKeys: Array.from({ length: 4 }, (_, i) => ({
          tile: { id: 0, copy: i },
          owner: Dy,
          hex: 109 + i,
        })),
      };
      const placed = playFrom(s, { $type: 'PlaceLandscape', player: Dy, hex: 2 });
      return (
        playerOf(playFrom(placed, { $type: 'FormTown', player: Dy, token: 4, hex: 1 }), Dy)
          .victoryPoints - playerOf(placed, Dy).victoryPoints
      );
    };
    expect(townPoints(1)).toBe(townPoints(2) + 10);
  });

  it('the Planning Office scores 5 VP for a town of one building kind after passing in round 6', () => {
    const gain = (idea: number): number => {
      let s = put(
        landscape(start(Ar, idea, 5, 112), Ar, 100),
        Ar,
        [4, 'Dwelling'],
        [6, 'Dwelling'],
      );
      s = { ...withPlayer(s, { ...playerOf(s, Ar), townHexes: [4, 5, 6] }), round: CONFIG.rounds };
      return (
        playerOf(playFrom(s, passKeeping(Ar)), Ar).victoryPoints - playerOf(s, Ar).victoryPoints
      );
    };
    expect(gain(2)).toBe(gain(1) + 5);
  });

  it('the Perpetual Hourglass side B gives a power for an upgrade scoring nothing', () => {
    const quiet = Array.from({ length: ROUND_TILE_COUNT }, (_, i) => i).find(
      (i) => !ROUND_TILES[i]!.scoredBuildings.includes('TradingPost'),
    )!;
    const after = (idea: number): Power => {
      let s = rich(allRoundTiles(landscape(start(TT, idea, 16, 107), TT, 4), quiet), TT);
      s = withPlayer(s, { ...playerOf(s, TT), landscapeSide: 'B' });
      return playerOf(playFrom(s, upgradeTo(TT, 'TradingPost', 0, 16)), TT).power;
    };
    expect(after(1)).not.toEqual(after(2));
  });

  it('the Perpetual Hourglass rests in the turn it is placed', () => {
    const spadeTile = Array.from({ length: ROUND_TILE_COUNT }, (_, i) => i).find(
      (i) => ROUND_TILES[i]!.victoryPointsPerSpade > 0,
    )!;
    const s = ruled(rich(allRoundTiles(start(TT, 1, 16, 107), spadeTile), TT));
    const hex = Array.from({ length: layoutHexCount(s.layout) }, (_, h) => h).find(
      (h) => Rules.apply(s, { $type: 'PlaceLandscape', player: TT, hex: h }).accepted,
    )!;
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: TT, hex });
    expect(playerOf(placed, TT).hourglassResting).toBe(true);
    expect(playerOf(playFrom(placed, end(TT)), TT).hourglassResting).toBe(false);

    // Resting, a scoring tile gives no power.
    const home = playerBuildTerrain(playerOf(s, TT))!;
    const after = (g: GameState): Power => {
      const target = Array.from({ length: layoutHexCount(g.layout) }, (_, h) => h).find(
        (h) => Rules.apply(g, { $type: 'TransformTerrain', player: TT, hex: h, to: home }).accepted,
      )!;
      return playerOf(
        playFrom(g, { $type: 'TransformTerrain', player: TT, hex: target, to: home }),
        TT,
      ).power;
    };
    const awake = landscape(rich(allRoundTiles(start(TT, 1, 16, 107), spadeTile), TT), TT, 4);
    const resting = withPlayer(awake, { ...playerOf(awake, TT), hourglassResting: true });
    const without = landscape(rich(allRoundTiles(start(TT, 2, 16, 107), spadeTile), TT), TT, 4);
    expect(after(resting)).toEqual(after(without));
    expect(after(awake)).not.toEqual(after(without));
  });
});
