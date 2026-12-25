import { describe, expect, it } from 'vitest';
import {
  KEY_TILE_COUNT,
  Rules,
  TRACK_INDEX,
  createPiece,
  createPower,
  gainPower,
  playerOf,
  townMakersOf,
  withPlayer,
  type GameState,
  type PieceKind,
  type Track,
} from '../index';
import {
  G,
  GIANTS_START_A,
  GIANTS_START_B,
  SOLO_START,
  TWO_PLAYER_START,
  W,
  build,
  charged,
  concat,
  end,
  getPriest,
  place,
  placingWith,
  play,
  playFrom,
  startAt,
} from './test-helpers';

// Solo Giants (round 1, 15 coins, 6 workers, 20 VP). Around hex 5: 4, 6, 17 all touch 5; 4 and 17 touch too.
// Buildings are put on the map directly; their power values: dwelling 1, trading post / temple 2,
// stronghold / sanctuary 3.
describe('TownTests', () => {
  let nextNumber = 50; // piece numbers for buildings put down by the tests (only IDs)

  function withBuildings(
    s: GameState,
    ...buildings: readonly (readonly [number, PieceKind])[]
  ): GameState {
    const map = [...s.map];
    for (const [hex, kind] of buildings) {
      map[hex] = createPiece(G, kind, nextNumber++);
    }
    return { ...s, map };
  }

  function setStep(steps: readonly number[], track: Track, value: number): number[] {
    const next = [...steps];
    next[TRACK_INDEX[track]] = value;
    return next;
  }

  // 2 + 2 + 1 + 2 = 7 power in four buildings: a town.
  function sevenPower(): GameState {
    return withBuildings(
      play(...SOLO_START),
      [5, 'TradingPost'],
      [4, 'TradingPost'],
      [6, 'Dwelling'],
      [17, 'TradingPost'],
    );
  }

  it('Four_touching_buildings_with_seven_power_form_a_town', () => {
    const towns = Rules.formableTowns(sevenPower(), G);
    expect(towns).toHaveLength(1);
    expect(towns[0]).toEqual([4, 5, 6, 17]);
  });

  it('Six_power_is_not_enough_without_the_favour', () => {
    const six = withBuildings(
      play(...SOLO_START),
      [5, 'TradingPost'],
      [4, 'Dwelling'],
      [6, 'Dwelling'],
      [17, 'TradingPost'],
    );
    expect(Rules.formableTowns(six, G)).toEqual([]);

    const withFavor = withPlayer(six, {
      ...playerOf(six, G),
      favorTiles: [{ id: 1, copy: 0 }],
    }); // Fire +2
    expect(Rules.formableTowns(withFavor, G)).toHaveLength(1);
  });

  it('Three_buildings_are_enough_with_the_sanctuary', () => {
    const sanctuary = withBuildings(
      play(...SOLO_START),
      [5, 'Sanctuary'],
      [4, 'TradingPost'],
      [6, 'TradingPost'],
    );
    expect(Rules.formableTowns(sanctuary, G)).toHaveLength(1);

    const stronghold = withBuildings(
      play(...SOLO_START),
      [5, 'Stronghold'],
      [4, 'TradingPost'],
      [6, 'TradingPost'],
    );
    expect(Rules.formableTowns(stronghold, G)).toEqual([]);
  });

  it('Forming_a_town_places_the_key_token_and_gives_its_rewards', () => {
    const result = Rules.apply(sevenPower(), { $type: 'FormTown', player: G, token: 0, hex: 5 }); // 9 VP, 1 priest, 1 key

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(playerOf(s, G).victoryPoints).toBe(29);
    expect(playerOf(s, G).keys).toBe(1);
    expect(playerOf(s, G).priests).toHaveLength(1);
    expect(playerOf(s, G).townHexes).toEqual([4, 5, 6, 17]);
    expect(s.placedKeys).toEqual([{ tile: { id: 0, copy: 1 }, owner: G, hex: 5 }]); // the top copy
    expect(s.keyBank[0]).toHaveLength(1);
    expect(Rules.formableTowns(s, G)).toEqual([]);
  });

  it('Buildings_already_in_a_town_cannot_form_another', () => {
    let s = playFrom(sevenPower(), { $type: 'FormTown', player: G, token: 0, hex: 5 });
    s = withBuildings(
      s,
      [16, 'TradingPost'],
      [3, 'TradingPost'],
      [15, 'TradingPost'],
      [28, 'TradingPost'],
    );
    expect(Rules.formableTowns(s, G)).toEqual([]); // joined to the town through 16 and 4
  });

  it('The_key_token_must_go_on_a_hex_of_the_town', () => {
    const result = Rules.apply(sevenPower(), {
      $type: 'FormTown',
      player: G,
      token: 0,
      hex: GIANTS_START_B,
    });
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe(
      'That hex is not part of a town that can be formed now.',
    );
  });

  it('The_turn_cannot_end_while_a_town_can_be_formed', () => {
    const s = playFrom(sevenPower(), { $type: 'Pass', player: G, passTile: 0 });
    const endRes = Rules.apply(s, end(G));
    expect(endRes.issues).toHaveLength(1);
    expect(endRes.issues[0]!.message).toBe(
      'The Giants must form their town first (place a key token on it).',
    );
    expect(
      Rules.apply(playFrom(s, { $type: 'FormTown', player: G, token: 6, hex: 5 }), end(G)).accepted,
    ).toBe(true);
  });

  // As on BGA (931629591 #359): conversions while the town is still to be formed.
  it('Free_actions_are_allowed_while_a_town_is_still_to_be_formed', () => {
    let s = withBuildings(
      play(...SOLO_START),
      [5, 'TradingPost'],
      [4, 'TradingPost'],
      [6, 'TradingPost'],
    );
    s = playFrom(
      withPlayer(s, { ...playerOf(s, G), power: createPower(0, 0, 5) }),
      build(G, 2, 17),
    );
    expect(Rules.formableTowns(s, G)).toHaveLength(1);
    const converted = playFrom(s, { $type: 'ConvertPowerToCoin', player: G });
    expect(playerOf(converted, G).coins).toBe(playerOf(s, G).coins + 1);
    const endRes = Rules.apply(converted, end(G));
    expect(endRes.issues).toHaveLength(1);
    expect(endRes.issues[0]!.message).toBe(
      'The Giants must form their town first (place a key token on it).',
    );
  });

  it('Building_can_complete_a_town', () => {
    let s = withBuildings(
      play(...SOLO_START),
      [5, 'TradingPost'],
      [4, 'TradingPost'],
      [6, 'TradingPost'],
    );
    expect(Rules.formableTowns(s, G)).toEqual([]);

    s = playFrom(s, build(G, 2, 17));
    const towns = Rules.formableTowns(s, G);
    expect(towns).toHaveLength(1);
    expect(towns[0]).toEqual([4, 5, 6, 17]);
  });

  it('A_town_s_points_are_set_off_by_the_building_that_made_it_formable', () => {
    let s = withBuildings(
      play(...SOLO_START),
      [5, 'TradingPost'],
      [4, 'TradingPost'],
      [6, 'TradingPost'],
    );
    s = playFrom(s, build(G, 2, 17));
    const result = Rules.apply(s, { $type: 'FormTown', player: G, token: 0, hex: 5 });

    const vpEvents = result.events.filter((e) => e.kind === 'VictoryPointsGained');
    expect(vpEvents).toHaveLength(1);
    const key = vpEvents[0]!;
    expect(key.source).toEqual({ kind: 'KeyOn', hex: 5 });
    expect(key.trigger).toEqual({ kind: 'OnHex', hex: 17 });
    expect(townMakersOf(result.state)).toEqual([]); // forgotten once formed
  });

  it('A_town_made_formable_otherwise_sets_off_its_points_from_the_key', () => {
    const result = Rules.apply(sevenPower(), { $type: 'FormTown', player: G, token: 0, hex: 5 }); // buildings put down directly: no maker
    const vpEvents = result.events.filter((e) => e.kind === 'VictoryPointsGained');
    expect(vpEvents).toHaveLength(1);
    const key = vpEvents[0]!;
    expect(key.source).toEqual({ kind: 'KeyOn', hex: 5 });
    expect(key.trigger).toEqual({ kind: 'KeyOn', hex: 5 });
  });

  it('With_no_key_token_left_no_town_forms', () => {
    let s = sevenPower();
    s = { ...s, keyBank: Array.from({ length: KEY_TILE_COUNT }, () => []) };
    expect(Rules.formableTowns(s, G)).toEqual([]);
  });

  it('A_town_round_tile_scores_five_more', () => {
    const setup = concat(
      placingWith([G], [5, 0, 1, 2, 3, 4]),
      [startAt(G, 0, GIANTS_START_A), startAt(G, 1, GIANTS_START_B)],
      [{ $type: 'PickPassTile', player: G, tile: 9 }],
    );
    const s = withBuildings(
      play(...setup),
      [5, 'TradingPost'],
      [4, 'TradingPost'],
      [6, 'Dwelling'],
      [17, 'TradingPost'],
    );

    expect(
      playerOf(Rules.apply(s, { $type: 'FormTown', player: G, token: 6, hex: 5 }).state, G)
        .victoryPoints,
    ).toBe(36); // 20 + 11 + 5
  });

  it('Some_tokens_give_steps_and_two_keys', () => {
    const s = Rules.apply(sevenPower(), { $type: 'FormTown', player: G, token: 7, hex: 5 }).state; // 2 VP, 2 keys, +2 on every track
    expect(playerOf(s, G).keys).toBe(2);
    expect(playerOf(s, G).victoryPoints).toBe(22);
    expect(playerOf(s, G).trackSteps).toEqual([3, 2, 2, 3]); // the Giants started with Fire 1 and Air 1
  });

  it('The_new_key_can_take_the_player_to_the_top_at_once', () => {
    let s = sevenPower();
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', 9),
    });
    const after = Rules.apply(s, { $type: 'FormTown', player: G, token: 1, hex: 5 }).state; // 1 key, +1 on every track

    expect(playerOf(after, G).trackSteps[TRACK_INDEX.Fire]).toBe(10);
    expect(playerOf(after, G).keys).toBe(0);
  });

  // As on BGA (927967865 #357): one key, and the town's step takes Fire, Water and Air to 10: the player chooses.
  it('With_fewer_keys_than_tracks_reaching_the_top_the_player_chooses_where_the_key_goes', () => {
    let s = playFrom(sevenPower(), { $type: 'Pass', player: G, passTile: 0 });
    let steps = setStep(playerOf(s, G).trackSteps, 'Fire', 9);
    steps = setStep(steps, 'Water', 9);
    steps = setStep(steps, 'Air', 9);
    s = withPlayer(s, { ...playerOf(s, G), trackSteps: steps });
    const town = playFrom(s, { $type: 'FormTown', player: G, token: 1, hex: 5 }); // 1 key, +1 on every track

    expect(playerOf(town, G).topStepChoiceOwed).toBe(true);
    expect(playerOf(town, G).keys).toBe(1);
    expect(playerOf(town, G).trackSteps).toEqual([9, 9, 1, 9]);

    const endRes = Rules.apply(town, end(G));
    expect(endRes.issues).toHaveLength(1);
    expect(endRes.issues[0]!.message).toBe(
      'The Giants must choose which track their key takes to the top first.',
    );

    const earthRes = Rules.apply(town, { $type: 'TakeTopStep', player: G, track: 'Earth' });
    expect(earthRes.issues).toHaveLength(1);
    expect(earthRes.issues[0]!.message).toBe(
      'The Giants cannot take their key to the top of Earth: choose Fire or Water or Air.',
    );

    const chosen = playFrom(town, { $type: 'TakeTopStep', player: G, track: 'Air' });
    expect(playerOf(chosen, G).trackSteps).toEqual([9, 9, 1, 10]);
    expect(playerOf(chosen, G).keys).toBe(0);
    expect(playerOf(chosen, G).topStepChoiceOwed).toBe(false);
    expect(playerOf(chosen, G).power).toEqual(gainPower(playerOf(town, G).power, 3)); // the top step's reward
    expect(Rules.apply(chosen, end(G)).accepted).toBe(true);
  });

  it('A_key_for_every_track_reaching_the_top_needs_no_choice', () => {
    let s = sevenPower();
    let steps = setStep(playerOf(s, G).trackSteps, 'Fire', 9);
    steps = setStep(steps, 'Water', 9);
    s = withPlayer(s, { ...playerOf(s, G), trackSteps: steps, keys: 1 });
    const town = Rules.apply(s, { $type: 'FormTown', player: G, token: 1, hex: 5 }).state; // a second key

    expect(playerOf(town, G).topStepChoiceOwed).toBe(false);
    expect(playerOf(town, G).trackSteps[TRACK_INDEX.Fire]).toBe(10);
    expect(playerOf(town, G).trackSteps[TRACK_INDEX.Water]).toBe(10);
    expect(playerOf(town, G).keys).toBe(0);
  });

  it('A_favours_step_onto_10_uses_the_key_of_the_town_it_makes_at_once', () => {
    // Fire 8, no key; the temple's favor is Fire +2 (towns need 6), which makes the town;
    // its key is used at once, with the top step's power, before the token is taken.
    let six = withBuildings(
      play(...SOLO_START),
      [5, 'TradingPost'],
      [4, 'Dwelling'],
      [6, 'Dwelling'],
      [17, 'TradingPost'],
    );
    six = {
      ...withPlayer(six, {
        ...playerOf(six, G),
        trackSteps: setStep(playerOf(six, G).trackSteps, 'Fire', 8),
        favorsOwed: 1,
      }),
      actionTaken: true,
    };
    expect(Rules.formableTowns(six, G)).toEqual([]);

    const favored = playFrom(six, { $type: 'TakeFavor', player: G, favor: 1 }); // Fire +2
    expect(playerOf(favored, G).trackSteps[TRACK_INDEX.Fire]).toBe(10);
    expect(playerOf(favored, G).keys).toBe(0);
    expect(playerOf(favored, G).keysBorrowed).toBe(1);
    expect(playerOf(favored, G).topStepsHeld).toBeNull();
    expect(playerOf(favored, G).power).toEqual(gainPower(playerOf(six, G).power, 3)); // the top step's reward, now

    const converted = playFrom(favored, { $type: 'ConvertWorkerToCoin', player: G }); // a free action between the favor and the town
    const town = playFrom(converted, { $type: 'FormTown', player: G, token: 0, hex: 5 }); // 1 key, already used
    expect(playerOf(town, G).keys).toBe(0);
    expect(playerOf(town, G).keysBorrowed).toBe(0);
  });

  it('A_key_is_used_at_once_only_for_a_town_still_to_form', () => {
    // Fire 9, no key, no town to form: the step onto 10 waits (topStepsHeld) for a town later in the action.
    let s = withBuildings(play(...SOLO_START), [5, 'TradingPost'], [4, 'Dwelling']);
    s = {
      ...withPlayer(s, {
        ...playerOf(s, G),
        trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', 8),
        favorsOwed: 1,
      }),
      actionTaken: true,
    };
    const favored = playFrom(s, { $type: 'TakeFavor', player: G, favor: 1 }); // Fire +2
    expect(playerOf(favored, G).trackSteps[TRACK_INDEX.Fire]).toBe(9);
    expect(playerOf(favored, G).keysBorrowed).toBe(0);
    expect(playerOf(favored, G).topStepsHeld).toEqual(['Fire']);
  });

  it('The_shipping_token_upgrades_shipping_and_scores_the_upgrade_too', () => {
    const s = Rules.apply(sevenPower(), { $type: 'FormTown', player: G, token: 5, hex: 5 }).state; // 4 VP and a free shipping upgrade (2 VP)
    expect(playerOf(s, G).shipping).toBe(1);
    expect(playerOf(s, G).victoryPoints).toBe(26);
  });

  it('Only_one_player_can_reach_the_top_of_a_track', () => {
    let s = charged(play(...TWO_PLAYER_START)); // Witches to act
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', 10),
    });
    s = withPlayer(s, {
      ...playerOf(s, W),
      trackSteps: setStep(playerOf(s, W).trackSteps, 'Fire', 9),
      keys: 1,
    });

    const after = playFrom(s, getPriest(W), place(W, 0, 'Fire', 1));
    expect(playerOf(after, W).trackSteps[TRACK_INDEX.Fire]).toBe(9);
    expect(playerOf(after, W).keys).toBe(1); // not spent
  });
});
