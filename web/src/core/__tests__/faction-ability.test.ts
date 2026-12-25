import { describe, expect, it } from 'vitest';

import {
  CONFIG,
  EndGame,
  Rules,
  TRACK_INDEX,
  carpetRange,
  createCost,
  createPiece,
  createPower,
  gainPower,
  hasPassed,
  playerBonusActions,
  playerOf,
  spadesPending,
  withPlayer,
  type Faction,
  type GameEvent,
  type GameState,
  type PieceKind,
} from '..';
import {
  G,
  M,
  SOLO_START,
  W,
  WITCHES_START_A,
  WITCHES_START_B,
  accept,
  build,
  charged,
  concat,
  decline,
  end,
  getPriest,
  passAndEnd,
  passKeeping,
  placingWith,
  play,
  playCharged,
  playFrom,
  ruled,
  solo,
  startAt,
  startWith,
  upgradeTo,
} from './test-helpers';

// What makes each faction different, beyond the numbers on its board. Most tests start one faction
// alone (solo): pass tile 9 (3 power, so 2/10/0 from the usual 5/7/0), 15 coins and 6 workers
// unless said otherwise, round 1 with tile 0 (5 VP per stronghold or sanctuary), 20 VP.
describe('FactionAbilityTests', () => {
  const Au: Faction = 'Auren';
  const CM: Faction = 'ChaosMagicians';
  const N: Faction = 'Nomads';
  const F: Faction = 'Fakirs';
  const H: Faction = 'Halflings';
  const Cu: Faction = 'Cultists';
  const Al: Faction = 'Alchemists';
  const Dk: Faction = 'Darklings';
  const Sw: Faction = 'Swarmlings';
  const Dw: Faction = 'Dwarves';
  const E: Faction = 'Engineers';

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

  // The faction's first trading post on this hex (out of its bank), ready to be upgraded.
  const withTradingPost = (s: GameState, f: Faction, hex: number): GameState => {
    const tpBank = playerOf(s, f).tradingPostBank.slice();
    tpBank[0] = null;
    const map = s.map.slice();
    map[hex] = createPiece(f, 'TradingPost', 0);
    return { ...withPlayer(s, { ...playerOf(s, f), tradingPostBank: tpBank }), map };
  };

  // As if the stronghold had been built: its bank emptied (its lasting effects and bonus action follow from that).
  const withStronghold = (s: GameState, f: Faction): GameState =>
    withPlayer(s, {
      ...playerOf(s, f),
      strongholdBank: Array.from({ length: CONFIG.strongholdsPerPlayer }, () => null),
    });

  // ---------- Auren ----------

  it('the Auren stronghold gives a favor and two cult steps a round', () => {
    const s = withTradingPost(play(...solo(Au, 9, 60)), Au, 9);
    expect(Rules.upgradeCost(s, 'Sanctuary', Au, 9)).toEqual(createCost(8, 4));

    const built = playFrom(s, upgradeTo(Au, 'Stronghold', 0, 9));
    expect(playerOf(built, Au).favorsOwed).toBe(1);
    expect(playerBonusActions(playerOf(built, Au))).toEqual([
      { source: 'Stronghold', action: 'TwoCultSteps' },
    ]);

    const stepped = playFrom(built, { $type: 'TakeFavor', player: Au, favor: 0 }, end(Au), {
      $type: 'BonusCultStep',
      player: Au,
      source: 'Stronghold',
      track: 'Earth',
    });
    expect(playerOf(stepped, Au).trackSteps[TRACK_INDEX.Earth]).toBe(2);
    expect(stepped.actionTaken).toBe(true);
  });

  // ---------- Witches ----------

  it('the Witches score five more for a town', () => {
    const s = put(
      play(...solo(W, 9, 60)),
      W,
      [9, 'TradingPost'],
      [8, 'TradingPost'],
      [10, 'Dwelling'],
      [21, 'TradingPost'],
    );
    const result = Rules.apply(s, { $type: 'FormTown', player: W, token: 0, hex: 9 }); // 9 VP, 1 priest, 1 key
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, W).victoryPoints).toBe(34);
  });

  // ---------- Chaos Magicians ----------
  // Solo, their one dwelling on 5 (Wasteland). Next to 5: 4 Desert, 6 Plains, 17 Swamp. Their next dwelling is number 1.

  const chaosReadyToDouble = (): GameState => ruled(withStronghold(play(...solo(CM, 5)), CM)); // the double action outside Free

  it('Chaos Magicians earn two favors for a temple and pay less for their stronghold', () => {
    const s = withTradingPost(play(...solo(CM, 5)), CM, 5);
    expect(playerOf(playFrom(s, upgradeTo(CM, 'Temple', 0, 5)), CM).favorsOwed).toBe(2);
    expect(Rules.upgradeCost(s, 'Stronghold', CM, 5)).toEqual(createCost(4, 4));
    expect(Rules.upgradeCost(s, 'Sanctuary', CM, 5)).toEqual(createCost(8, 4));
  });

  it('the double action gives two actions in one turn', () => {
    let s = playFrom(chaosReadyToDouble(), {
      $type: 'BonusDoubleAction',
      player: CM,
      source: 'Stronghold',
    });
    expect(s.actionsOwed).toBe(2);
    expect(s.actionTaken).toBe(false);

    s = playFrom(s, build(CM, 1, 4)); // the first: a dwelling on 4
    expect(s.actionsOwed).toBe(1);
    expect(s.actionTaken).toBe(false);

    s = playFrom(
      s,
      { $type: 'TransformTerrain', player: CM, hex: 6, to: 'Wasteland' },
      { $type: 'FinishSpades', player: CM },
    ); // the second (no dwelling)
    expect(s.actionsOwed).toBe(0);
    expect(s.actionTaken).toBe(true);
    expect(
      Rules.apply(s, { $type: 'TransformTerrain', player: CM, hex: 17, to: 'Wasteland' }).accepted,
    ).toBe(false); // no third
    expect(Rules.apply(s, end(CM)).accepted).toBe(true);
  });

  it('passing can be the second action but not the first', () => {
    let s = playFrom(chaosReadyToDouble(), {
      $type: 'BonusDoubleAction',
      player: CM,
      source: 'Stronghold',
    });
    const refused = Rules.apply(s, passKeeping(CM));
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe(
      'The Chaos Magicians take their first action before passing (passing can be the second).',
    );

    s = playFrom(s, build(CM, 1, 4), passKeeping(CM));
    expect(hasPassed(s, CM)).toBe(true);
    expect(s.actionTaken).toBe(true);
  });

  it('the turn may end after the first action giving up the second', () => {
    const s = playFrom(chaosReadyToDouble(), {
      $type: 'BonusDoubleAction',
      player: CM,
      source: 'Stronghold',
    });
    expect(Rules.apply(s, end(CM)).accepted).toBe(false); // not even one action yet

    const result = Rules.apply(playFrom(s, build(CM, 1, 4)), end(CM));
    expect(result.accepted).toBe(true);
    expect(
      result.issues.some(
        (issue) =>
          issue.message ===
          'The Chaos Magicians end their turn without taking their second action.',
      ),
    ).toBe(true);
    expect(result.state.actionsOwed).toBe(0);
  });

  it('free spades from the first action are spent before the second', () => {
    let s = playFrom(
      charged(chaosReadyToDouble()),
      { $type: 'BonusDoubleAction', player: CM, source: 'Stronghold' },
      { $type: 'TakePowerAction', player: CM, action: 4 },
    ); // 1 spade
    const refused = Rules.apply(s, build(CM, 1, 6));
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe(
      'The Chaos Magicians must finish spending their free spades first (or press Done).',
    );

    s = playFrom(
      s,
      { $type: 'SpendSpades', player: CM, hex: 4, to: 'Wasteland' },
      { $type: 'BuildOnSpadedHex', dwelling: createPiece(CM, 'Dwelling', 1), hex: 4 },
    );
    expect(s.actionsOwed).toBe(1);
    expect(s.actionTaken).toBe(false);
    expect(
      Rules.apply(s, { $type: 'TransformTerrain', player: CM, hex: 6, to: 'Wasteland' }).accepted,
    ).toBe(true);
  });

  // ---------- Nomads ----------
  // Solo on 4, 88 and 106 (Desert), round 1 with tile 4 (2 VP per spade). Next to 4: 3 Lake, 5 Wasteland, 16 Plains, 17 Swamp.

  const nomadsWithStronghold = (): GameState =>
    withStronghold(
      play(
        ...concat(
          placingWith([N], [4, 0, 1, 2, 3, 6]),
          [startAt(N, 0, 4), startAt(N, 1, 88), startAt(N, 2, 106)],
          [{ $type: 'PickPassTile', player: N, tile: 9 }],
        ),
      ),
      N,
    );

  it('the sandstorm turns a neighboring hex into desert without spades', () => {
    const s = nomadsWithStronghold();
    const result = Rules.apply(s, {
      $type: 'BonusSandstorm',
      player: N,
      source: 'Stronghold',
      hex: 5,
    });

    expect(result.accepted).toBe(true);
    expect(result.state.hexTerrain[5]).toBe('Desert');
    expect(playerOf(result.state, N).workers).toBe(playerOf(s, N).workers);
    expect(playerOf(result.state, N).victoryPoints).toBe(20); // no spades, so nothing for the spade tile
    expect(spadesPending(result.state)).toBe(true); // a dwelling may follow

    const built = playFrom(result.state, {
      $type: 'BuildOnSpadedHex',
      dwelling: createPiece(N, 'Dwelling', 3),
      hex: 5,
    });
    expect(built.map[5]).toEqual(createPiece(N, 'Dwelling', 3));
    expect(playerOf(built, N).coins).toBe(13);
    expect(playerOf(built, N).workers).toBe(5);
  });

  it('the sandstorm reaches only neighboring hexes and the dwelling is optional', () => {
    const s = nomadsWithStronghold();
    const refused = Rules.apply(s, {
      $type: 'BonusSandstorm',
      player: N,
      source: 'Stronghold',
      hex: 6,
    });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe(
      "The sandstorm only reaches hexes next to the Nomads' buildings.",
    );

    const stormed = playFrom(
      s,
      { $type: 'BonusSandstorm', player: N, source: 'Stronghold', hex: 16 },
      { $type: 'FinishSpades', player: N },
    );
    expect(spadesPending(stormed)).toBe(false);
    expect(stormed.map[16]).toBeNull();
    expect(Rules.apply(stormed, end(N)).accepted).toBe(true);
    expect(Rules.upgradeCost(s, 'Stronghold', N, 4)).toEqual(createCost(8, 4));
  });

  // ---------- Fakirs ----------
  // Solo on 4 and 106 (Desert). Next to 4: 3, 5, 16, 17. Two hexes from 4: 2 Forest, 6 Plains, 29 Mountain.
  // Three hexes from 4: 40 Desert.

  it('a carpet flight skips a hex for a priest and scores four', () => {
    const s = playCharged(solo(F, 4, 106), getPriest(F));
    expect(Rules.reachOf(s, F, 6, true)).toBe('Carpet');

    const result = Rules.apply(s, build(F, 2, 6)); // Plains: 1 spade to Desert
    expect(result.accepted).toBe(true);
    const after = playerOf(result.state, F);
    expect(after.victoryPoints).toBe(24);
    expect(after.priests).toHaveLength(0);
    expect(after.priestSupply).toHaveLength(CONFIG.priestsPerPlayer);
    expect(after.coins).toBe(13);
    expect(after.workers).toBe(2); // 6 - 3 for the spade - 1
  });

  it('the carpet is not needed next door and reaches further with the stronghold', () => {
    const s = play(...solo(F, 4, 106));
    expect(Rules.reachOf(s, F, 16, true)).toBe('Adjacent');
    expect(
      playerOf(
        Rules.apply(s, { $type: 'TransformTerrain', player: F, hex: 16, to: 'Desert' }).state,
        F,
      ).victoryPoints,
    ).toBe(20); // no carpet: no VP

    expect(carpetRange(s, F)).toBe(1);
    expect(Rules.reachOf(s, F, 40, true)).toBe('None');
    expect(carpetRange(withStronghold(s, F), F)).toBe(2);
    expect(Rules.reachOf(withStronghold(s, F), F, 40, true)).toBe('Carpet');
    expect(Rules.reachOf(s, F, 6, false)).toBe('None'); // e.g. spades between rounds
  });

  it('the carpet reaches only one hex per action even with two free spades', () => {
    // The 2-spade power action; 6 (Plains) and 2 (Forest) are both two hexes from 4, so only reached by carpet.
    const s = playCharged(solo(F, 4, 106), { $type: 'TakePowerAction', player: F, action: 5 });
    expect(playerOf(s, F).spadesOwed).toBe(2);
    const flown = playFrom(s, { $type: 'SpendSpades', player: F, hex: 6, to: 'Desert' });
    expect(flown.skipUsed).toBe(true);
    const refused = Rules.apply(flown, { $type: 'SpendSpades', player: F, hex: 2, to: 'Mountain' });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe(
      'The Fakirs have already used their carpet flight in this action: only one hex per action can be reached that way.',
    );

    // The next action may fly again (solo: the Fakirs' turn again). Done gives up the spade, then the dwelling.
    const later = playFrom(
      flown,
      { $type: 'FinishSpades', player: F },
      { $type: 'FinishSpades', player: F },
      end(F),
    );
    expect(later.activePlayer).toBe(F);
    const again = Rules.apply(later, {
      $type: 'TransformTerrain',
      player: F,
      hex: 2,
      to: 'Mountain',
    });
    expect(again.accepted).toBe(true);
  });

  it('without a priest the carpet still flies and the priest is owed', () => {
    const result = Rules.apply(play(...solo(F, 4, 106)), {
      $type: 'TransformTerrain',
      player: F,
      hex: 6,
      to: 'Desert',
    });
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, F).priestDebt).toBe(1);
    expect(
      result.issues.some(
        (issue) => issue.severity === 'Warning' && issue.message.includes('1 priest'),
      ),
    ).toBe(true);
    expect(result.events).toContainEqual({ kind: 'PriestDebtIncurred', faction: F, debt: 1 });
  });

  it('Fakirs upgrade spades only once and the shipping key lengthens the carpet', () => {
    const s = play(...solo(F, 4, 106));
    const refused = Rules.apply(withPlayer(s, { ...playerOf(s, F), spadeUpgrades: 1 }), {
      $type: 'UpgradeSpades',
      player: F,
    });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe('The Fakirs cannot upgrade their spades any further.');

    const town = put(
      s,
      F,
      [4, 'TradingPost'],
      [3, 'TradingPost'],
      [16, 'TradingPost'],
      [17, 'Dwelling'],
    );
    const result = Rules.apply(town, { $type: 'FormTown', player: F, token: 5, hex: 4 }); // 4 VP and, for the Fakirs, +1 carpet range
    expect(result.accepted).toBe(true);
    expect(carpetRange(result.state, F)).toBe(2);
    expect(playerOf(result.state, F).shipping).toBe(0);
    expect(playerOf(result.state, F).victoryPoints).toBe(24);
    expect(result.events).toContainEqual({ kind: 'CarpetRangeIncreased', faction: F, range: 2 });
  });

  // ---------- Dwarves ----------
  // Solo on 1 and 108 (Mountain). Two hexes from 1: 3 Lake, 27 Swamp. Three hexes from 1: 16 Plains.

  it('tunneling skips one hex for two workers and scores four', () => {
    const s = play(...solo(Dw, 1, 108));
    expect(Rules.reachOf(s, Dw, 3, true)).toBe('Tunnel');
    expect(Rules.reachOf(s, Dw, 16, true)).toBe('None');
    expect(Rules.buildCost(s, Dw, 3)).toEqual(createCost(2, 9)); // dwelling, 2 spades (Lake to Mountain), tunnel

    const result = Rules.apply(s, { $type: 'TransformTerrain', player: Dw, hex: 3, to: 'Forest' }); // 1 spade
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, Dw).workers).toBe(1); // 6 - 3 - 2
    expect(playerOf(result.state, Dw).victoryPoints).toBe(24);

    const cheaper = Rules.apply(withStronghold(s, Dw), {
      $type: 'TransformTerrain',
      player: Dw,
      hex: 3,
      to: 'Forest',
    });
    expect(playerOf(cheaper.state, Dw).workers).toBe(2); // the stronghold: 1 worker to tunnel
  });

  it('the shipping key gives the Dwarves nothing', () => {
    const town = put(
      play(...solo(Dw, 1, 108)),
      Dw,
      [1, 'TradingPost'],
      [0, 'TradingPost'],
      [2, 'TradingPost'],
      [13, 'Dwelling'],
    );
    const result = Rules.apply(town, { $type: 'FormTown', player: Dw, token: 5, hex: 1 });
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, Dw).victoryPoints).toBe(24);
    expect(
      result.issues.some(
        (issue) =>
          issue.message === 'The Dwarves have no shipping, so the free shipping upgrade is lost.',
      ),
    ).toBe(true);
  });

  it('carpets and tunnels join networks instead of shipping', () => {
    expect(EndGame.largestNetwork(put(play(...solo(F, 4, 106)), F, [6, 'Dwelling']), F)).toBe(2);
    expect(EndGame.largestNetwork(put(play(...solo(Dw, 1, 108)), Dw, [3, 'Dwelling']), Dw)).toBe(2);
    expect(EndGame.largestNetwork(put(play(...SOLO_START), G, [3, 'Dwelling']), G)).toBe(1); // two hexes from 5
  });

  // ---------- Halflings ----------
  // Solo on 16 and 107 (Plains), power 0/12/0. Next to 16: 3 Lake (2 spades to Plains), 4 Desert (1), 17 Swamp (1).

  it('Halflings score a point per spade', () => {
    const s = play(...solo(H, 16, 107));
    expect(
      playerOf(
        Rules.apply(s, { $type: 'TransformTerrain', player: H, hex: 4, to: 'Plains' }).state,
        H,
      ).victoryPoints,
    ).toBe(21);
    expect(
      playerOf(
        Rules.apply(s, { $type: 'TransformTerrain', player: H, hex: 3, to: 'Plains' }).state,
        H,
      ).victoryPoints,
    ).toBe(22);
  });

  it('the Halflings stronghold gives three spades at once', () => {
    const built = playFrom(
      withTradingPost(play(...solo(H, 16, 107)), H, 16),
      upgradeTo(H, 'Stronghold', 0, 16),
    );
    expect(playerOf(built, H).spadesOwed).toBe(3);
    expect(spadesPending(built)).toBe(true);
    expect(playerOf(built, H).coins).toBe(7); // 15 - 8

    // 4 (1 spade) and 3 (2) become Plains: a VP per spade, after 5 for the stronghold.
    const spent = playFrom(
      built,
      { $type: 'SpendSpades', player: H, hex: 4, to: 'Plains' },
      { $type: 'SpendSpades', player: H, hex: 3, to: 'Plains' },
    );
    expect(playerOf(spent, H).victoryPoints).toBe(28);
    expect(
      Rules.apply(spent, {
        $type: 'BuildOnSpadedHex',
        dwelling: createPiece(H, 'Dwelling', 2),
        hex: 4,
      }).accepted,
    ).toBe(true);
  });

  // The stronghold's spades are a reward after the action, so conversions may come between them.
  it('the Halflings may convert between their stronghold spades', () => {
    let built = playFrom(
      withTradingPost(play(...solo(H, 16, 107)), H, 16),
      upgradeTo(H, 'Stronghold', 0, 16),
    );
    built = withPlayer(built, { ...playerOf(built, H), workers: 3 });
    const spent = playFrom(built, { $type: 'SpendSpades', player: H, hex: 4, to: 'Plains' });
    const converted = playFrom(spent, { $type: 'ConvertWorkerToCoin', player: H });
    expect(playerOf(converted, H).coins).toBe(playerOf(spent, H).coins + 1);
    expect(
      Rules.apply(playFrom(converted, { $type: 'SpendSpades', player: H, hex: 3, to: 'Plains' }), {
        $type: 'ConvertWorkerToCoin',
        player: H,
      }).accepted,
    ).toBe(true);
  });

  it('Halflings upgrade spades for two workers a coin and a priest', () => {
    const after = playerOf(
      Rules.apply(playCharged(solo(H, 16, 107), getPriest(H)), {
        $type: 'UpgradeSpades',
        player: H,
      }).state,
      H,
    );
    expect(after.coins).toBe(14);
    expect(after.workers).toBe(4);
    expect(after.victoryPoints).toBe(26);
    expect(after.priests).toHaveLength(0);
  });

  // ---------- Cultists ----------
  // Witches on 9 and 60, Cultists on 49 and 0 (Plains); the Witches pass, then the Cultists build
  // on 61 (Swamp), next to their 49 and the Witches' 60.

  const cultistsBuiltNextToWitches = (): GameState =>
    playFrom(
      play(...startWith([W, Cu], WITCHES_START_A, 49, 0, WITCHES_START_B)),
      ...concat(passAndEnd(W), [build(Cu, 2, 61)]),
    );

  it('opponents are asked even about one free power', () => {
    expect(cultistsBuiltNextToWitches().powerOffers).toEqual([
      { player: W, power: 1, hex: 61, builder: Cu },
    ]);
  });

  it('when an opponent accepts the Cultists take a cult step', () => {
    const result = Rules.apply(cultistsBuiltNextToWitches(), accept(W));
    let s = result.state;
    expect(playerOf(s, Cu).cultStepsOwed).toBe(1);
    expect(result.events).toContainEqual({ kind: 'CultStepOwed', faction: Cu });
    const refused = Rules.apply(s, end(Cu));
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe(
      'The Cultists must choose a track for their cult step first.',
    );

    s = playFrom(s, { $type: 'TakeCultStep', player: Cu, track: 'Water' });
    expect(playerOf(s, Cu).trackSteps[TRACK_INDEX.Water]).toBe(1);
    expect(playerOf(s, Cu).cultStepsOwed).toBe(0);
    expect(Rules.apply(s, end(Cu)).accepted).toBe(true);
  });

  // As on BGA (854471936 #316): "declines advancing on a Cult track (Cultists Ability)".
  it('the Cultists may give up their cult step', () => {
    let s = playFrom(cultistsBuiltNextToWitches(), accept(W));
    const steps = playerOf(s, Cu).trackSteps;
    const refused = Rules.apply(s, { $type: 'DeclineCultStep', player: W });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe('Only the Cultists may give up their cult step.');

    s = playFrom(s, { $type: 'DeclineCultStep', player: Cu });
    expect(playerOf(s, Cu).cultStepsOwed).toBe(0);
    expect(playerOf(s, Cu).trackSteps).toEqual(steps);
    expect(Rules.apply(s, end(Cu)).accepted).toBe(true);
    expect(Rules.apply(s, { $type: 'DeclineCultStep', player: Cu }).accepted).toBe(false);
  });

  it('when every opponent declines the Cultists gain one power', () => {
    const before = cultistsBuiltNextToWitches();
    const s = playFrom(before, decline(W));
    expect(playerOf(s, Cu).power).toEqual(gainPower(playerOf(before, Cu).power, 1));
    expect(playerOf(s, Cu).cultStepsOwed).toBe(0);
    expect(s.pendingCultistReaction).toBeNull();
  });

  it('the Cultists stronghold scores seven', () => {
    const s = playFrom(
      withTradingPost(play(...solo(Cu, 6, 0)), Cu, 6),
      upgradeTo(Cu, 'Stronghold', 0, 6),
    );
    expect(playerOf(s, Cu).victoryPoints).toBe(32); // 5 for round 1's tile, 7 for the Cultists
    expect(playerOf(s, Cu).coins).toBe(7); // 15 - 8
  });

  // ---------- Alchemists ----------
  // Solo on 7 and 101 (Swamp). Next to 7: 6 Plains (1 spade to Swamp), 8 Wasteland, 20 Desert.

  it('Alchemists trade victory points and coins', () => {
    const s = play(...solo(Al, 7, 101));
    const sold = playFrom(s, { $type: 'ConvertVictoryPointToCoin', player: Al });
    expect(playerOf(sold, Al).victoryPoints).toBe(19);
    expect(playerOf(sold, Al).coins).toBe(16);
    expect(sold.actionTaken).toBe(false);

    const bought = playFrom(s, { $type: 'ConvertCoinsToVictoryPoint', player: Al });
    expect(playerOf(bought, Al).victoryPoints).toBe(21);
    expect(playerOf(bought, Al).coins).toBe(13);

    expect(
      Rules.apply(withPlayer(s, { ...playerOf(s, Al), coins: 1 }), {
        $type: 'ConvertCoinsToVictoryPoint',
        player: Al,
      }).accepted,
    ).toBe(false);
    const refused = Rules.apply(play(...SOLO_START), {
      $type: 'ConvertVictoryPointToCoin',
      player: G,
    });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe(
      'Only the Alchemists can turn victory points into coins.',
    );
  });

  it('the Alchemists stronghold gives twelve power then two per spade', () => {
    const s = withTradingPost(play(...solo(Al, 7, 101)), Al, 7);
    expect(
      playerOf(playFrom(s, { $type: 'TransformTerrain', player: Al, hex: 6, to: 'Swamp' }), Al)
        .power,
    ).toEqual(playerOf(s, Al).power); // no stronghold: no power

    const built = playFrom(s, upgradeTo(Al, 'Stronghold', 0, 7), end(Al));
    expect(playerOf(built, Al).power).toEqual(createPower(0, 2, 10)); // 2/10/0 + 12
    expect(
      playerOf(playFrom(built, { $type: 'TransformTerrain', player: Al, hex: 6, to: 'Swamp' }), Al)
        .power,
    ).toEqual(createPower(0, 0, 12)); // 1 spade: 2
  });

  it('the Alchemists stronghold power is taken after the power offers', () => {
    // Witches on 9 and 60, with a trading post put on 8, next to the Alchemists' trading post on 7: offered 2 power.
    let s = withTradingPost(play(...startWith([Al, W], 7, 9, 60, 101)), Al, 7);
    const map = s.map.slice();
    map[8] = createPiece(W, 'TradingPost', 0);
    s = { ...s, map };
    const built = playFrom(s, upgradeTo(Al, 'Stronghold', 0, 7));
    expect(built.powerOffers.some((offer) => offer.player === W && offer.builder === Al)).toBe(
      true,
    );
    expect(playerOf(built, Al).power).toEqual(playerOf(s, Al).power); // not yet: held for the end of the action
    expect(playerOf(built, Al).powerHeld).toBe(CONFIG.alchemistsStrongholdPower);

    const refused = Rules.apply(built, { $type: 'TakeHeldPower', player: Al });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe('Waiting for the Witches to accept or decline power.');

    // A reward after the action, taken when the Alchemists choose (241070597: after a conversion).
    const answered = playFrom(built, decline(W));
    expect(playerOf(answered, Al).power).toEqual(playerOf(s, Al).power);
    expect(playerOf(answered, Al).powerHeld).toBe(CONFIG.alchemistsStrongholdPower);
    const taken = playFrom(answered, { $type: 'TakeHeldPower', player: Al });
    expect(playerOf(taken, Al).power).not.toEqual(playerOf(s, Al).power);
    expect(playerOf(taken, Al).powerHeld).toBe(0);
    expect(playerOf(playFrom(taken, end(Al)), Al).power).toEqual(playerOf(taken, Al).power); // gained once only
    expect(playerOf(playFrom(answered, end(Al)), Al).power).toEqual(playerOf(taken, Al).power); // not taken: at End turn
  });

  // The power offers are part of the action; its rewards (a favor, a town, the held power) wait.
  it('rewards after the action wait for its power offers', () => {
    let s = withTradingPost(play(...startWith([Al, W], 7, 9, 60, 101)), Al, 7);
    const map = s.map.slice();
    map[8] = createPiece(W, 'TradingPost', 0);
    s = { ...s, map };
    const built = playFrom(s, upgradeTo(Al, 'Stronghold', 0, 7));
    const owing = withPlayer(built, { ...playerOf(built, Al), favorsOwed: 1 });
    const refused = Rules.apply(owing, { $type: 'TakeFavor', player: Al, favor: 0 });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe('Waiting for the Witches to accept or decline power.');
    expect(Rules.apply(owing, { $type: 'ConvertWorkerToCoin', player: Al }).accepted).toBe(false);
    expect(
      Rules.apply(playFrom(owing, decline(W)), { $type: 'TakeFavor', player: Al, favor: 0 })
        .accepted,
    ).toBe(true);
  });

  it('Alchemists score a point per two coins at the end', () => {
    let s = play(...solo(Al, 7, 101));
    s = withPlayer(s, {
      ...playerOf(s, Al),
      coins: 7,
      workers: 0,
      power: createPower(12, 0, 0),
    });
    const events: GameEvent[] = [];
    const scores = EndGame.finish(s, events).finalScores;
    expect(scores).toHaveLength(1);
    expect(scores[0]!.coinPoints).toBe(3);
  });

  // ---------- Darklings ----------
  // Solo on 17 and 101 (Swamp): 4 workers, 1 priest. Next to 17: 4 Desert (2 spades to Swamp), 16 Plains (1).

  it('Darklings pay a priest per spade and score two for it', () => {
    const s = play(...solo(Dk, 17, 101));
    expect(Rules.transformCost(s, Dk, 16, 'Swamp')).toEqual(createCost(0, 0, 1));

    const result = Rules.apply(s, { $type: 'TransformTerrain', player: Dk, hex: 16, to: 'Swamp' });
    expect(result.accepted).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(playerOf(result.state, Dk).priests).toHaveLength(0);
    expect(playerOf(result.state, Dk).workers).toBe(4);
    expect(playerOf(result.state, Dk).victoryPoints).toBe(22);

    // With no priest ready the spades are still made, the priests owed (with a warning) and scored as paid.
    const unpaid = Rules.apply(
      playFrom(result.state, { $type: 'FinishSpades', player: Dk }, end(Dk)),
      { $type: 'TransformTerrain', player: Dk, hex: 4, to: 'Swamp' },
    );
    expect(unpaid.accepted).toBe(true);
    expect(playerOf(unpaid.state, Dk).priestDebt).toBeGreaterThan(0);
    expect(
      unpaid.issues.some(
        (issue) => issue.severity === 'Warning' && issue.message.includes('priest'),
      ),
    ).toBe(true);
    expect(playerOf(unpaid.state, Dk).victoryPoints).toBe(
      22 + CONFIG.darklingsVictoryPointsPerPriestSpade * playerOf(unpaid.state, Dk).priestDebt,
    );

    const refused = Rules.apply(s, { $type: 'UpgradeSpades', player: Dk });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe('The Darklings cannot upgrade their spades.');
  });

  it('the Darklings stronghold exchanges up to three workers for priests', () => {
    let s = withTradingPost(play(...solo(Dk, 17, 101)), Dk, 17);
    s = withPlayer(s, { ...playerOf(s, Dk), workers: 10 });
    expect(Rules.upgradeCost(s, 'Sanctuary', Dk, 17)).toEqual(createCost(10, 4));

    const built = playFrom(s, upgradeTo(Dk, 'Stronghold', 0, 17)); // 6 workers left
    expect(playerOf(built, Dk).priestExchangesLeft).toBe(3);
    expect(
      Rules.apply(built, { $type: 'ExchangeWorkersForPriests', player: Dk, workers: 4 }).accepted,
    ).toBe(false);

    const exchanged = playFrom(
      built,
      { $type: 'ExchangeWorkersForPriests', player: Dk, workers: 1 },
      { $type: 'ExchangeWorkersForPriests', player: Dk, workers: 1 },
    ); // one at a time
    expect(playerOf(exchanged, Dk).workers).toBe(4);
    expect(playerOf(exchanged, Dk).priests).toHaveLength(3); // the one they started with, and two more
    expect(playerOf(exchanged, Dk).priestExchangesLeft).toBe(1);
    expect(
      Rules.apply(exchanged, { $type: 'ExchangeWorkersForPriests', player: Dk, workers: 2 })
        .accepted,
    ).toBe(false);

    // The one not made is lost with the turn.
    const ended = playFrom(exchanged, end(Dk));
    expect(playerOf(ended, Dk).priestExchangesLeft).toBe(0);
    expect(
      Rules.apply(ended, { $type: 'ExchangeWorkersForPriests', player: Dk, workers: 1 }).accepted,
    ).toBe(false);

    // Or given up before the end of the turn (the step button's tick): no more exchanges, nothing else changes.
    const finished = Rules.apply(exchanged, { $type: 'FinishPriestExchange', player: Dk });
    expect(finished.accepted).toBe(true);
    expect(playerOf(finished.state, Dk).priestExchangesLeft).toBe(0);
    expect(playerOf(finished.state, Dk).workers).toBe(4);
    expect(
      Rules.apply(finished.state, { $type: 'ExchangeWorkersForPriests', player: Dk, workers: 1 })
        .accepted,
    ).toBe(false);
    expect(
      Rules.apply(finished.state, { $type: 'FinishPriestExchange', player: Dk }).accepted,
    ).toBe(false);
  });

  // ---------- Mermaids ----------
  // Solo on 3 and 89 (Lake), pass tile 0. Rivers 14 and 15 both touch 2 and 3 on one side and 27 on the other.

  const mermaidsByTheRiver = (): GameState =>
    put(
      play(...solo(M, 3, 89)),
      M,
      [3, 'TradingPost'],
      [2, 'TradingPost'],
      [27, 'TradingPost'],
      [39, 'Dwelling'],
    );

  it('the Mermaids stronghold upgrades shipping at once', () => {
    const s = withTradingPost(play(...solo(M, 3, 89)), M, 3);
    expect(Rules.upgradeCost(s, 'Sanctuary', M, 3)).toEqual(createCost(8, 4));

    const result = Rules.apply(s, upgradeTo(M, 'Stronghold', 0, 3));
    expect(playerOf(result.state, M).shipping).toBe(2);
    expect(playerOf(result.state, M).victoryPoints).toBe(27); // 5 for round 1's tile, 2 for the upgrade
    expect(result.events).toContainEqual({ kind: 'ShippingUpgraded', faction: M, level: 2 });
    expect(playerBonusActions(playerOf(result.state, M))).toHaveLength(0);
  });

  it('a key on a river hex joins two groups into a town', () => {
    const s = mermaidsByTheRiver();
    expect(Rules.formableTowns(s, M)).toHaveLength(0); // each group alone is too small
    const rivers = Rules.riverTowns(s, M);
    expect(rivers.map((river) => river.riverHex)).toEqual([14, 15]);
    for (const river of rivers) {
      expect(river.hexes).toEqual([2, 3, 27, 39]);
    }

    const result = Rules.apply(s, { $type: 'FormTown', player: M, token: 0, hex: 15 }); // 9 VP, 1 priest, 1 key
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, M).townHexes).toEqual([2, 3, 27, 39]);
    expect(result.state.placedKeys).toHaveLength(1);
    expect(result.state.placedKeys[0]!.hex).toBe(15);
    expect(playerOf(result.state, M).victoryPoints).toBe(29);
    expect(Rules.riverTowns(result.state, M)).toHaveLength(0);
  });

  it('a river town is optional and only for the Mermaids', () => {
    const s = mermaidsByTheRiver();
    expect(Rules.apply(playFrom(s, passKeeping(M)), end(M)).accepted).toBe(true);
    const refused = Rules.apply(s, { $type: 'FormTown', player: M, token: 0, hex: 26 }); // touches only 27 and 39
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe(
      'That river hex does not join buildings into a town that can be formed now.',
    );
  });

  it('a town through the Coral Reef is a choice with its key on the Reef', () => {
    // The Reef on river 14 joins {2, 3} and {27, 39}; river 15 joins them too, but through the Reef's town only.
    const base = mermaidsByTheRiver();
    const map = base.map.slice();
    map[14] = createPiece(M, 'Landscape', 0);
    const s: GameState = { ...base, map };
    expect(Rules.formableTowns(s, M)).toHaveLength(0); // never forced
    const rivers = Rules.riverTowns(s, M);
    expect(rivers).toHaveLength(1);
    const river = rivers[0]!;
    expect(river.riverHex).toBe(14);
    expect(river.hexes).toEqual([2, 3, 14, 27, 39]);
    const ref15 = Rules.apply(s, { $type: 'FormTown', player: M, token: 0, hex: 15 });
    expect(ref15.issues).toHaveLength(1);
    expect(ref15.issues[0]!.message).toBe(
      'That river hex does not join buildings into a town that can be formed now.',
    );
    const ref2 = Rules.apply(s, { $type: 'FormTown', player: M, token: 0, hex: 2 });
    expect(ref2.issues).toHaveLength(1);
    expect(ref2.issues[0]!.message).toBe('That hex is not part of a town that can be formed now.');

    const result = Rules.apply(s, { $type: 'FormTown', player: M, token: 0, hex: 14 });
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, M).townHexes).toEqual([2, 3, 14, 27, 39]);
    expect(result.state.placedKeys).toHaveLength(1);
    expect(result.state.placedKeys[0]!.hex).toBe(14);
  });

  // ---------- Swarmlings ----------
  // Solo on 3 and 89 (Lake): 20 coins, 12 workers.

  it('Swarmlings pay more for buildings', () => {
    const s = play(...solo(Sw, 3, 89));
    expect(playerOf(s, Sw).coins).toBe(20);
    expect(playerOf(s, Sw).workers).toBe(12); // 8 starting, 2 base income, 2 under the emptied slots
    expect(Rules.buildCost(s, Sw, 4)).toEqual(createCost(3, 11)); // dwelling and 3 spades (Desert to Lake)
    expect(Rules.upgradeCost(s, 'TradingPost', Sw, 3)).toEqual(createCost(8, 3)); // no opponent nearby: coins doubled
    expect(Rules.upgradeCost(s, 'Temple', Sw, 3)).toEqual(createCost(6, 3));
    expect(Rules.upgradeCost(s, 'Stronghold', Sw, 3)).toEqual(createCost(8, 5));
    expect(Rules.upgradeCost(s, 'Sanctuary', Sw, 3)).toEqual(createCost(8, 5));
  });

  it('Swarmlings gain three workers for a town', () => {
    const s = put(
      play(...solo(Sw, 3, 89)),
      Sw,
      [3, 'TradingPost'],
      [2, 'TradingPost'],
      [16, 'TradingPost'],
      [4, 'Dwelling'],
    );
    const result = Rules.apply(s, { $type: 'FormTown', player: Sw, token: 0, hex: 3 }); // 9 VP, 1 priest, 1 key
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, Sw).workers).toBe(playerOf(s, Sw).workers + 3);
    expect(playerOf(result.state, Sw).priests).toHaveLength(1);
  });

  // ---------- Engineers ----------
  // Solo on 1 and 108 (Mountain): 10 coins, 5 workers; a dwelling put on 17 (bridge edge 17-31 across rivers 18
  // and 30). 108 is at one end of the bridge edge 97-108.

  const engineersAtTheBridge = (): GameState => put(play(...solo(E, 1, 108)), E, [17, 'Dwelling']);

  it('the Engineers bridge comes from their book for the view', () => {
    const result = Rules.apply(engineersAtTheBridge(), { $type: 'BuildBridge', player: E });
    expect(result.events).toContainEqual({
      kind: 'BridgesGained',
      faction: E,
      count: 1,
      source: { kind: 'BookAction' },
    });
  });

  it('Engineers build a bridge for two workers as their action', () => {
    const result = Rules.apply(engineersAtTheBridge(), { $type: 'BuildBridge', player: E });
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, E).bridgesOwed).toBe(1);
    expect(playerOf(result.state, E).workers).toBe(2); // 2 at the start, 2 income (no base worker), 2 spent
    expect(result.state.actionTaken).toBe(true);

    const again = playFrom(
      result.state,
      { $type: 'PlaceBridge', player: E, hexA: 17, hexB: 31 },
      end(E),
      { $type: 'BuildBridge', player: E },
    ); // any number of times
    expect(again.bridges).toHaveLength(1);
    expect(playerOf(again, E).bridgesOwed).toBe(1);
    expect(playerOf(again, E).workers).toBe(0);

    const refused = Rules.apply(play(...SOLO_START), { $type: 'BuildBridge', player: G });
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]!.message).toBe('Only the Engineers can build a bridge as an action.');
  });

  it('with their stronghold the Engineers score their bridges between their buildings when passing', () => {
    const joined: GameState = {
      ...put(engineersAtTheBridge(), E, [31, 'Dwelling']),
      bridges: [{ owner: E, hexA: 17, hexB: 31 }],
    };
    expect(playerOf(playFrom(joined, passKeeping(E)), E).victoryPoints).toBe(20); // no stronghold yet
    expect(playerOf(playFrom(withStronghold(joined, E), passKeeping(E)), E).victoryPoints).toBe(23);

    const oneEnd: GameState = {
      ...engineersAtTheBridge(),
      bridges: [{ owner: E, hexA: 17, hexB: 31 }],
    };
    expect(playerOf(playFrom(withStronghold(oneEnd, E), passKeeping(E)), E).victoryPoints).toBe(20);
  });

  it('Engineers build cheaply', () => {
    const s = engineersAtTheBridge();
    expect(Rules.buildCost(s, E, 2)).toEqual(createCost(1, 4)); // dwelling 1/1 and 1 spade (Forest)
    expect(Rules.upgradeCost(s, 'TradingPost', E, 1)).toEqual(createCost(4, 1)); // 2/4 coins
    expect(Rules.upgradeCost(s, 'Temple', E, 1)).toEqual(createCost(4, 1));
    expect(Rules.upgradeCost(s, 'Stronghold', E, 1)).toEqual(createCost(6, 3));
    expect(Rules.upgradeCost(s, 'Sanctuary', E, 1)).toEqual(createCost(6, 3));
  });
});
