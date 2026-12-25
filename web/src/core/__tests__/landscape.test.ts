import { describe, expect, it } from 'vitest';

import {
  CONFIG,
  DEFAULT_GAME_OPTIONS,
  EndGame,
  GameLog,
  LANDSCAPES_CONFIG,
  LandscapeOffer,
  PASS_TILES,
  PASS_TILE_COUNT,
  Rules,
  TRACK_INDEX,
  createPiece,
  factionShippingUpgradeCost,
  hexesBuiltOnBy,
  landscapeHex,
  passTileVictoryPoints,
  playerOf,
  playerSpadeCost,
  withPlayer,
  type Faction,
  type GameState,
  type Move,
  type PieceKind,
} from '..';
import {
  G,
  M,
  SOLO_START,
  W,
  charged,
  play,
  playFrom,
  solo,
  startWith,
  upgradeTo,
} from './test-helpers';

// The Special Landscapes expansion (landscapes, rules/landscapes). Most tests start one faction
// alone (solo, Calculator, Free play) on the base map, with landscapes and buildings put straight
// onto the map where the test isn't about placing them. Fire & Ice factions' landscapes:
// fire-and-ice.test.ts.
// Hexes (base map): Auren or Witches on Forest 9 and 60; next to 9: 8 Wasteland, 10 Lake, 21 Swamp;
// 11 Mountain touches only 10 of those; 33 Forest touches 21. Mermaids on Lake 3 and 89; river 15
// touches 3, river 77 touches 89.
describe('LandscapeTests', () => {
  const Au: Faction = 'Auren';
  const Al: Faction = 'Alchemists';
  const Dk: Faction = 'Darklings';
  const Cu: Faction = 'Cultists';
  const H: Faction = 'Halflings';
  const Dw: Faction = 'Dwarves';
  const E: Faction = 'Engineers';
  const Sw: Faction = 'Swarmlings';
  const CM: Faction = 'ChaosMagicians';
  const N: Faction = 'Nomads';
  const RW: Faction = 'Riverwalkers';

  let nextNumber = 50; // piece numbers for buildings put down by the tests (only IDs)

  // Buildings put straight onto the map (replacing whatever is there).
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

  // The faction's landscape put straight onto the hex.
  const landscape = (s: GameState, f: Faction, hex: number): GameState => {
    const map = s.map.slice();
    map[hex] = createPiece(f, 'Landscape', 0);
    return { ...s, map };
  };

  const rich = (s: GameState, f: Faction): GameState =>
    withPlayer(s, { ...playerOf(s, f), coins: 30, workers: 30 });

  const refusal = (s: GameState, move: Move): string => {
    const result = Rules.apply(s, move);
    expect(result.issues).toHaveLength(1);
    return result.issues[0]!.message;
  };

  // ---------- Placing ----------

  it('a landscape is laid instead of a terrain tile as the action', () => {
    const s = rich(play(...solo(Au, 9, 60)), Au);
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: Au, hex: 10 });
    expect(placed.map[10]).toEqual(createPiece(Au, 'Landscape', 0));
    expect(placed.hexTerrain[10]).toBe('Forest');
    expect(playerOf(placed, Au).workers).toBe(
      playerOf(s, Au).workers - playerSpadeCost(playerOf(s, Au)).workers,
    ); // Lake to Forest: 1 spade
    expect(placed.actionTaken).toBe(true);
    expect(landscapeHex(placed, Au)).toBe(10);
    expect(hexesBuiltOnBy(placed, Au)).toContain(10); // a structure

    expect(refusal(placed, { $type: 'PlaceLandscape', player: Au, hex: 21 })).toBe(
      'The Auren have already placed their Tree of Serenity.',
    );
    expect(
      refusal(
        {
          ...s,
          chosenOptions: { ...(s.chosenOptions ?? DEFAULT_GAME_OPTIONS), landscapes: false },
        },
        { $type: 'PlaceLandscape', player: Au, hex: 10 },
      ),
    ).toBe('The special landscapes are not in this game.');
  });

  it('a hex already of the home terrain cannot take a landscape', () => {
    const s = put(rich(play(...solo(Au, 9, 60)), Au), Au, [21, 'Dwelling']);
    expect(refusal(s, { $type: 'PlaceLandscape', player: Au, hex: 33 })).toBe(
      'The Tree of Serenity is laid instead of a terrain tile: only a hex being transformed into Forest can take it.',
    );
  });

  it('a hex just transformed takes the landscape instead of a dwelling', () => {
    const s = playFrom(rich(play(...solo(Au, 9, 60)), Au), {
      $type: 'TransformTerrain',
      player: Au,
      hex: 10,
      to: 'Forest',
    });
    expect(Rules.spadedLandscapeTargets(s, Au)).toContain(10);
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: Au, hex: 10 });
    expect(placed.map[10]!.kind).toBe('Landscape');
    expect(playerOf(placed, Au).workers).toBe(playerOf(s, Au).workers); // the transform was already paid
    expect(
      playerOf(placed, placed.activePlayer!).spadesOwed > 0 || placed.spadedHexes.length > 0,
    ).toBe(false);
  });

  it('free spades can lay it but the rest of the batch cannot reach through it', () => {
    let s = playFrom(charged(play(...solo(Au, 9, 60))), {
      $type: 'TakePowerAction',
      player: Au,
      action: 5,
    }); // 2 spades
    s = playFrom(s, { $type: 'PlaceLandscape', player: Au, hex: 10 }); // Lake to Forest: 1 spade
    expect(playerOf(s, Au).spadesOwed).toBe(1);
    expect(refusal(s, { $type: 'SpendSpades', player: Au, hex: 11, to: 'Forest' })).toBe(
      'That hex is in range only through the Tree of Serenity just placed with these spades.',
    );
    expect(
      Rules.apply(s, { $type: 'SpendSpades', player: Au, hex: 21, to: 'Forest' }).accepted,
    ).toBe(true); // next to their 9
  });

  it('the prerequisite must stand on the map as that very kind', () => {
    const s = rich(play(...solo(W, 9, 60)), W);
    expect(refusal(s, { $type: 'PlaceLandscape', player: W, hex: 10 })).toBe(
      "The Witches need 2 temples on the map before placing their Raven's Blunder.",
    );
    expect(
      refusal(put(s, W, [9, 'Temple'], [60, 'Sanctuary']), {
        $type: 'PlaceLandscape',
        player: W,
        hex: 10,
      }),
    ).toBe("The Witches need 2 temples on the map before placing their Raven's Blunder.");
    expect(
      Rules.apply(put(s, W, [9, 'Temple'], [60, 'Temple']), {
        $type: 'PlaceLandscape',
        player: W,
        hex: 10,
      }).accepted,
    ).toBe(true);
  });

  it('the log names the landscape', () => {
    const s = rich(play(...solo(Au, 9, 60)), Au);
    const move: Move = { $type: 'PlaceLandscape', player: Au, hex: 10 };
    const result = Rules.apply(s, move);
    expect(
      GameLog.describeMove(s, move, result.events, result.state).startsWith(
        'Auren place their Tree of Serenity at A11, turning Lake into Forest (',
      ),
    ).toBe(true); // then what it cost
  });

  // ---------- Rivers and keys ----------

  it('the Coral Reef goes on a river next to the Mermaids for a spade', () => {
    const s = rich(play(...solo(M, 3, 89)), M);
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: M, hex: 15 });
    expect(placed.map[15]).toEqual(createPiece(M, 'Landscape', 0));
    expect(placed.hexTerrain[15]).toBe('River');
    expect(playerOf(placed, M).workers).toBe(
      playerOf(s, M).workers - playerSpadeCost(playerOf(s, M)).workers,
    );
    expect(refusal(s, { $type: 'PlaceLandscape', player: M, hex: 22 })).toBe(
      "The Coral Reef must go next to one of the Mermaids' structures.",
    );
    expect(refusal(s, { $type: 'PlaceLandscape', player: M, hex: 4 })).toBe(
      "The Mermaids' Coral Reef goes on a river hex.",
    );
  });

  it("the Mermaids never place a key on another faction's landscape", () => {
    const s = landscape(play(...solo(M, 3, 89)), RW, 77);
    expect(refusal(s, { $type: 'FormTown', player: M, token: 0, hex: 77 })).toBe(
      "A key can't go on another faction's building or landscape.",
    );
    expect(Rules.riverTowns(s, M).some((town) => town.riverHex === 77)).toBe(false);
  });

  // ---------- Abilities ----------

  it('the Auren score 4 VP reaching the top of a track with their Tree', () => {
    let s = play(...solo(Au, 9, 60));
    const steps = playerOf(s, Au).trackSteps.slice();
    steps[TRACK_INDEX.Fire] = 9;
    s = withPlayer(s, { ...playerOf(s, Au), trackSteps: steps, keys: 1, cultStepsOwed: 1 });
    const without = playFrom(s, { $type: 'TakeCultStep', player: Au, track: 'Fire' });
    const landscaped = playFrom(landscape(s, Au, 10), {
      $type: 'TakeCultStep',
      player: Au,
      track: 'Fire',
    });
    expect(playerOf(landscaped, Au).trackSteps[TRACK_INDEX.Fire]).toBe(10);
    expect(playerOf(landscaped, Au).victoryPoints).toBe(
      playerOf(without, Au).victoryPoints + LANDSCAPES_CONFIG.aurenVictoryPoints,
    );
  });

  it('the Witches choose 3 steps or 5 VP for a town', () => {
    const s = put(
      play(...solo(W, 9, 60)),
      W,
      [8, 'TradingPost'],
      [9, 'TradingPost'],
      [10, 'TradingPost'],
      [21, 'Dwelling'],
    );
    const plain = playFrom(s, { $type: 'FormTown', player: W, token: 0, hex: 9 });
    expect(playerOf(plain, W).witchesTownBonusHex).toBeNull();

    const formed = playFrom(landscape(s, W, 60), {
      $type: 'FormTown',
      player: W,
      token: 0,
      hex: 9,
    });
    expect(playerOf(formed, W).witchesTownBonusHex).toBe(9);
    expect(playerOf(formed, W).victoryPoints).toBe(
      playerOf(plain, W).victoryPoints - CONFIG.witchesTownVictoryPoints,
    ); // not yet
    expect(Rules.isMidAction(formed, W)).toBe(true);

    const points = playFrom(formed, { $type: 'ChooseTownBonus', player: W, track: null });
    const steps = playFrom(formed, { $type: 'ChooseTownBonus', player: W, track: 'Fire' });
    expect(playerOf(points, W).victoryPoints).toBe(playerOf(plain, W).victoryPoints);
    expect(playerOf(steps, W).victoryPoints).toBe(playerOf(formed, W).victoryPoints);
    expect(playerOf(steps, W).trackSteps[TRACK_INDEX.Fire]).toBe(
      playerOf(formed, W).trackSteps[TRACK_INDEX.Fire]! + LANDSCAPES_CONFIG.witchesTownSteps,
    );
    expect(playerOf(steps, W).witchesTownBonusHex).toBeNull();
    expect(refusal(steps, { $type: 'ChooseTownBonus', player: W, track: null })).toBe(
      'The Witches have no town bonus to choose.',
    );
  });

  it('the Darklings Camp counts as a dwelling when passing', () => {
    const tile = Array.from({ length: PASS_TILE_COUNT }, (_, id) => id).find((id) =>
      PASS_TILES[id]!.passScoredBuildings.includes('Dwelling'),
    )!;
    const s = play(...solo(Dk, 7, 17));
    const camp = landscape(s, Dk, 4);
    expect(passTileVictoryPoints(camp, Dk, tile)).toBe(
      passTileVictoryPoints(s, Dk, tile) + PASS_TILES[tile]!.passVictoryPointsPerBuilding,
    );
    expect(passTileVictoryPoints(landscape(s, Au, 4), Dk, tile)).toBe(
      passTileVictoryPoints(s, Dk, tile),
    );
  });

  it('the Giants lower their spade rate for free with the Cave of Wisdom', () => {
    const s = put(play(...SOLO_START), G, [112, 'Temple']);
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: G, hex: 4 });
    expect(playerOf(placed, G).spadeUpgrades).toBe(playerOf(s, G).spadeUpgrades + 1);
    expect(playerOf(placed, G).victoryPoints).toBe(
      playerOf(s, G).victoryPoints + CONFIG.spadeUpgradeVictoryPoints,
    );
  });

  it('the Halflings need a spade fewer next to their Driller', () => {
    const s = landscape(play(...solo(H, 6, 0)), H, 21);
    expect(Rules.spadesFor(s, H, 33, 'Plains')).toBe(2); // Forest: 3, one fewer
    expect(Rules.spadesFor(s, H, 20, 'Plains')).toBe(1); // Desert: 1, never fewer
    expect(Rules.spadesFor(s, H, 2, 'Plains')).toBe(3); // Forest away from the Driller
  });

  it('the Alchemists may upgrade without a priest once the Workshop is placed', () => {
    let s = rich(put(play(...solo(Al, 7, 17)), Al, [17, 'Stronghold']), Al);
    s = playFrom(s, { $type: 'PlaceLandscape', player: Al, hex: 6 }); // Plains to Swamp
    expect(playerOf(s, Al).landscapeOffers).toBe(LandscapeOffer.Shipping | LandscapeOffer.Spades);
    expect(Rules.isMidAction(s, Al)).toBe(true);

    const shipped = playFrom(s, { $type: 'UpgradeShipping', player: Al });
    expect(playerOf(shipped, Al).shipping).toBe(playerOf(s, Al).shipping + 1);
    expect(playerOf(shipped, Al).priestDebt).toBe(0);
    expect(playerOf(shipped, Al).coins).toBe(
      playerOf(s, Al).coins - factionShippingUpgradeCost(Al).coins,
    );
    expect(playerOf(shipped, Al).landscapeOffers).toBe(LandscapeOffer.Spades);

    const declined = playFrom(shipped, { $type: 'DeclineLandscapeBonus', player: Al });
    expect(playerOf(declined, Al).landscapeOffers).toBe(LandscapeOffer.None);
    expect(Rules.isMidAction(declined, Al)).toBe(false);
  });

  it('the Chaos Portal goes on any free Wasteland as the stronghold is built', () => {
    let s = rich(play(...solo(CM, 5)), CM);
    expect(refusal(s, { $type: 'PlaceLandscape', player: CM, hex: 4 })).toBe(
      'The Chaos Magicians place their Chaos Portal only as their stronghold is built.',
    );
    const tpBank = playerOf(s, CM).tradingPostBank.slice();
    tpBank[0] = null;
    const map = s.map.slice();
    map[5] = createPiece(CM, 'TradingPost', 0);
    s = { ...withPlayer(s, { ...playerOf(s, CM), tradingPostBank: tpBank }), map };

    s = playFrom(s, upgradeTo(CM, 'Stronghold', 0, 5));
    expect(playerOf(s, CM).landscapeOffers).toBe(LandscapeOffer.Portal);
    expect(refusal(s, { $type: 'PlaceLandscape', player: CM, hex: 4 })).toBe(
      'The Chaos Portal goes on a Wasteland hex.',
    );
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: CM, hex: 112 }); // across the map
    expect(landscapeHex(placed, CM)).toBe(112);
    expect(playerOf(placed, CM).landscapeOffers).toBe(LandscapeOffer.None);
  });

  it('the Nomads may take a coin for a build next to their Trading Camp', () => {
    const s = landscape(play(...solo(N, 4, 13, 20)), N, 17);
    const offered: GameState = {
      ...s,
      powerOffers: [{ player: N, power: 1, hex: 16, builder: N }], // 16 touches 17
    };
    const coin = playFrom(offered, { $type: 'TakeCoinInstead', player: N });
    expect(playerOf(coin, N).coins).toBe(playerOf(s, N).coins + 1);
    expect(playerOf(coin, N).victoryPoints).toBe(playerOf(s, N).victoryPoints);
    expect(coin.powerOffers).toHaveLength(0);
    expect(
      refusal(
        { ...s, powerOffers: [{ player: N, power: 1, hex: 112, builder: N }] },
        { $type: 'TakeCoinInstead', player: N },
      ),
    ).toBe("Only a build next to the Nomads' Trading Camp can be answered with a coin.");
  });

  it('the Dwarves tunnel two hexes from their Great Tunnel', () => {
    const s = play(...solo(Dw, 1, 108));
    expect(Rules.reachOf(put(s, Dw, [35, 'Dwelling']), Dw, 12, true)).toBe('None');
    expect(Rules.reachOf(landscape(s, Dw, 35), Dw, 12, true)).toBe('Tunnel'); // 3 hexes from 35
  });

  it('the Engineers build land bridges from their Bridge Tower', () => {
    const s = play(...solo(E, 1, 108));
    const tower = landscape(s, E, 35);
    expect(Rules.landBridgeEdges(tower, E)).toHaveLength(6);
    expect(Rules.bridgeSpots(tower, E)).toContainEqual({ hexA: 35, hexB: 60 }); // across Wasteland 48 and river 47: no river bridge
    expect(
      Rules.apply(withPlayer(tower, { ...playerOf(tower, E), bridgesOwed: 1 }), {
        $type: 'PlaceBridge',
        player: E,
        hexA: 35,
        hexB: 60,
      }).accepted,
    ).toBe(true);

    const dwelling = put(s, E, [35, 'Dwelling']);
    expect(
      refusal(withPlayer(dwelling, { ...playerOf(dwelling, E), bridgesOwed: 1 }), {
        $type: 'PlaceBridge',
        player: E,
        hexA: 35,
        hexB: 60,
      }),
    ).toBe('A bridge must join two land hexes across the edge between two river hexes.');
  });

  it('the Swarmlings town holding the Breeding Ground takes more keys as it grows', () => {
    let s = play(...solo(Sw, 3, 10));
    // Row A, 0 to 7: four temples, two trading posts, the Breeding Ground and a dwelling: 14 power, one key on 0.
    s = put(
      s,
      Sw,
      [0, 'Temple'],
      [1, 'Temple'],
      [2, 'Temple'],
      [3, 'Temple'],
      [4, 'TradingPost'],
      [5, 'TradingPost'],
      [7, 'Dwelling'],
    );
    s = landscape(s, Sw, 6);
    const keyStack = s.keyBank[0]!;
    const key = keyStack[keyStack.length - 1]!;
    const keyBank = s.keyBank.slice();
    keyBank[0] = keyStack.slice(0, -1);
    s = {
      ...withPlayer(s, { ...playerOf(s, Sw), townHexes: [0, 1, 2, 3, 4, 5, 6, 7] }),
      placedKeys: [{ tile: key, owner: Sw, hex: 0 }],
      keyBank,
    };
    const formable = Rules.formableTowns(s, Sw);
    expect(formable).toHaveLength(1);
    expect(formable[0]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(refusal(s, { $type: 'FormTown', player: Sw, token: 1, hex: 0 })).toBe(
      'A key already lies on that hex.',
    );
    const city = playFrom(s, { $type: 'FormTown', player: Sw, token: 1, hex: 1 });
    expect(city.placedKeys).toHaveLength(2);
    expect(Rules.formableTowns(city, Sw)).toHaveLength(0); // a metropolis needs 21

    const noGround = put(s, Sw, [6, 'Dwelling']); // the same power without the Breeding Ground
    expect(Rules.formableTowns(noGround, Sw)).toHaveLength(0);
  });

  it('the Cultists Palace breaks ties on the tracks at the end', () => {
    let s = play(...startWith([Cu, W], 6, 9, 60, 0));
    s = withPlayer(s, { ...playerOf(s, Cu), trackSteps: [5, 0, 0, 0] });
    s = withPlayer(s, { ...playerOf(s, W), trackSteps: [5, 0, 0, 0] });
    const fire = (state: GameState, f: Faction): number =>
      EndGame.preview(state).find((p) => p.faction === f)!.trackPoints[TRACK_INDEX.Fire]!;
    expect(fire(s, Cu)).toBe(6);
    expect(fire(s, W)).toBe(6);
    const palace = landscape(s, Cu, 8);
    expect(fire(palace, Cu)).toBe(8);
    expect(fire(palace, W)).toBe(4);
  });
});
