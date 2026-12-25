import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  Rules,
  TRACK_INDEX,
  createPiece,
  createPower,
  playerBonusActions,
  playerOf,
  spadesPending,
  withPlayer,
  type BonusActionId,
  type Faction,
  type GameState,
  type Move,
  type Track,
} from '../index';
import {
  G,
  TWO_PLAYER_START,
  W,
  WITCHES_START_A,
  WITCHES_START_B,
  charged,
  concat,
  end,
  passAndEnd,
  picks,
  placing,
  play,
  playFrom,
  startAt,
  startWith,
  upgradeTo,
} from './test-helpers';

describe('BonusActionTests', () => {
  const FAVOR_CULT_STEP: BonusActionId = { source: 'Favor', action: 'CultStep' };
  const GIANTS_SPADES: BonusActionId = { source: 'Stronghold', action: 'TwoSpades' };
  const SWARMLINGS_TRADING_POST: BonusActionId = {
    source: 'Stronghold',
    action: 'FreeTradingPost',
  };

  const TRADING_POST_SETUP: readonly Move[] = concat(
    placing(W, G),
    [startAt(W, 0, 31), startAt(G, 0, 43), startAt(G, 1, 5), startAt(W, 1, 9)],
    picks(W, G),
    passAndEnd(W),
  );
  const TRADING_POST_BUILT: readonly Move[] = concat(TRADING_POST_SETUP, [
    upgradeTo(G, 'TradingPost', 0, 43),
    end(G),
  ]);

  // Giants with favor 4 (Water +2, unlocks CultStep), their next turn. Witches have passed. Power 2/10/0.
  // The Giants start with Fire 1, Air 1.
  const CULT_STEP_UNLOCKED: readonly Move[] = concat(TRADING_POST_BUILT, [
    upgradeTo(G, 'Temple', 0, 43),
    { $type: 'TakeFavor', player: G, favor: 4 },
    end(G),
  ]);

  // Giants with their stronghold on 43, their next turn: 6 coins, 0 workers. Hex 4 (Desert) is next to 5.
  const GIANTS_STRONGHOLD: readonly Move[] = concat(TRADING_POST_BUILT, [
    upgradeTo(G, 'Stronghold', 0, 43),
    end(G),
  ]);

  // Gives a faction its stronghold's bonus action by emptying its stronghold bank (as if built).
  function withStronghold(s: GameState, f: Faction): GameState {
    return withPlayer(s, {
      ...playerOf(s, f),
      strongholdBank: Array.from({ length: CONFIG.strongholdsPerPlayer }, () => null),
    });
  }

  function setStep(steps: readonly number[], track: Track, value: number): number[] {
    const next = [...steps];
    next[TRACK_INDEX[track]] = value;
    return next;
  }

  // ----- Unlocking -----

  it('Favour_four_and_strongholds_unlock_bonus_actions', () => {
    expect(playerBonusActions(playerOf(play(...CULT_STEP_UNLOCKED), G))).toEqual([FAVOR_CULT_STEP]);
    expect(playerBonusActions(playerOf(play(...GIANTS_STRONGHOLD), G))).toEqual([GIANTS_SPADES]);
    expect(playerBonusActions(playerOf(play(...TRADING_POST_BUILT), G))).toEqual([]);
  });

  it('A_locked_bonus_action_is_refused', () => {
    const result = Rules.apply(play(...TRADING_POST_BUILT), {
      $type: 'BonusCultStep',
      player: G,
      source: 'Favor',
      track: 'Fire',
    });
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe('The Giants have not unlocked that bonus action.');
  });

  // ----- Cult step -----

  it('Cult_step_moves_one_step_up_the_chosen_track_as_the_action', () => {
    const result = Rules.apply(play(...CULT_STEP_UNLOCKED), {
      $type: 'BonusCultStep',
      player: G,
      source: 'Favor',
      track: 'Earth',
    });

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).trackSteps[TRACK_INDEX.Earth]).toBe(1);
    expect(result.state.actionTaken).toBe(true);
    expect(playerOf(result.state, G).bonusActionsUsed).toEqual([FAVOR_CULT_STEP]);
  });

  it('Cult_step_earns_track_rewards', () => {
    let s = play(...CULT_STEP_UNLOCKED);
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', 2),
    });
    const result = Rules.apply(s, {
      $type: 'BonusCultStep',
      player: G,
      source: 'Favor',
      track: 'Fire',
    });
    expect(playerOf(result.state, G).power).toEqual(createPower(1, 11, 0));
  });

  it('Cult_step_at_the_top_is_allowed_but_lost', () => {
    let s = play(...CULT_STEP_UNLOCKED);
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', CONFIG.trackMax),
    });
    const result = Rules.apply(s, {
      $type: 'BonusCultStep',
      player: G,
      source: 'Favor',
      track: 'Fire',
    });

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).trackSteps[TRACK_INDEX.Fire]).toBe(CONFIG.trackMax);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.severity).toBe('Note');
  });

  it('A_bonus_action_is_the_turns_action', () => {
    // The temple was this turn's action, so the newly unlocked bonus action must wait.
    const s = play(
      ...concat(TRADING_POST_BUILT, [
        upgradeTo(G, 'Temple', 0, 43),
        { $type: 'TakeFavor', player: G, favor: 4 },
      ]),
    );
    const res = Rules.apply(s, {
      $type: 'BonusCultStep',
      player: G,
      source: 'Favor',
      track: 'Fire',
    });
    expect(res.issues).toHaveLength(1);
    expect(res.issues[0]!.message).toBe(
      'The Giants have already taken their action this turn. Press End turn.',
    );
  });

  it('A_bonus_action_is_used_once_per_round', () => {
    const used = play(
      ...concat(CULT_STEP_UNLOCKED, [
        { $type: 'BonusCultStep', player: G, source: 'Favor', track: 'Fire' },
        end(G),
      ]),
    );
    const dup = Rules.apply(used, {
      $type: 'BonusCultStep',
      player: G,
      source: 'Favor',
      track: 'Air',
    });
    expect(dup.issues).toHaveLength(1);
    expect(dup.issues[0]!.message).toBe(
      'The Giants have already used that bonus action this round.',
    );

    // Round 2: the Giants pass to end round 1; the Witches act first and pass.
    const nextRound = playFrom(used, ...concat(passAndEnd(G), passAndEnd(W)));
    expect(nextRound.round).toBe(2);
    expect(playerOf(nextRound, G).bonusActionsUsed).toEqual([]);
    expect(
      Rules.apply(nextRound, {
        $type: 'BonusCultStep',
        player: G,
        source: 'Favor',
        track: 'Air',
      }).accepted,
    ).toBe(true);
  });

  it('Unlocking_another_bonus_action_does_not_reset_a_used_one', () => {
    // All in round 1 (the Witches have passed): the Giants use their stronghold's action (both spades on 4,
    // not built on), then build a trading post and a temple on 5 and take favor 4.
    const s = play(
      ...concat(GIANTS_STRONGHOLD, [
        { $type: 'BonusSpades', player: G, source: 'Stronghold' },
        { $type: 'SpendSpades', player: G, hex: 4, to: 'Wasteland' },
        { $type: 'FinishSpades', player: G },
        end(G),
        upgradeTo(G, 'TradingPost', 0, 5),
        end(G),
        upgradeTo(G, 'Temple', 0, 5),
        { $type: 'TakeFavor', player: G, favor: 4 },
        end(G),
      ]),
    );

    expect(s.round).toBe(1);
    expect(playerBonusActions(playerOf(s, G))).toEqual([GIANTS_SPADES, FAVOR_CULT_STEP]);
    expect(playerOf(s, G).bonusActionsUsed).toEqual([GIANTS_SPADES]);
    const reuse = Rules.apply(s, { $type: 'BonusSpades', player: G, source: 'Stronghold' });
    expect(reuse.issues).toHaveLength(1);
    expect(reuse.issues[0]!.message).toBe(
      'The Giants have already used that bonus action this round.',
    );
    expect(
      Rules.apply(s, { $type: 'BonusCultStep', player: G, source: 'Favor', track: 'Fire' })
        .accepted,
    ).toBe(true);
  });

  it('Cult_step_can_target_any_track', () => {
    const options = Rules.bonusOptions(play(...CULT_STEP_UNLOCKED), G, FAVOR_CULT_STEP);
    expect(options.destinations.length).toBe(4);
    expect(options.destinations).toContainEqual({ kind: 'Track', track: 'Air' });
  });

  // ----- Giants: two free spades -----
  // GIANTS_STRONGHOLD: buildings on 43 and 5; next to 5: 4 Desert, 6 Plains, 17 Swamp. 6 coins, 0 workers.

  it('Free_spades_say_which_octagon_gave_them_for_the_view', () => {
    const result = Rules.apply(play(...GIANTS_STRONGHOLD), {
      $type: 'BonusSpades',
      player: G,
      source: 'Stronghold',
    });

    const octagon = { kind: 'Octagon' as const, bonus: GIANTS_SPADES };
    expect(result.events).toContainEqual({
      kind: 'SpadesGained',
      faction: G,
      count: 2,
      source: octagon,
      trigger: octagon,
      held: true,
    }); // held, to spend
  });

  it('The_Giants_stronghold_gives_two_free_spades_as_the_action', () => {
    const s = playFrom(play(...GIANTS_STRONGHOLD), {
      $type: 'BonusSpades',
      player: G,
      source: 'Stronghold',
    });

    expect(playerOf(s, G).spadesOwed).toBe(2);
    expect(s.actionTaken).toBe(true);
    expect(spadesPending(s)).toBe(true);
    expect(playerOf(s, G).bonusActionsUsed).toEqual([GIANTS_SPADES]);
  });

  it('The_Giants_two_spades_make_one_hex_home_terrain', () => {
    const s = playFrom(
      play(...GIANTS_STRONGHOLD),
      { $type: 'BonusSpades', player: G, source: 'Stronghold' },
      { $type: 'SpendSpades', player: G, hex: 4, to: 'Wasteland' },
    ); // 2 spades, as always for the Giants
    expect(playerOf(s, G).spadesOwed).toBe(0);
    expect(spadesPending(s)).toBe(true); // the dwelling may still be built

    const built = Rules.apply(s, {
      $type: 'BuildOnSpadedHex',
      dwelling: createPiece(G, 'Dwelling', 0),
      hex: 4,
    });
    expect(built.accepted).toBe(true);
    expect(playerOf(built.state, G).coins).toBe(4); // the dwelling is paid as normal
    expect(playerOf(built.state, G).workers).toBe(-1);
    expect(spadesPending(built.state)).toBe(false);
  });

  it('Spending_ends_by_itself_when_nothing_can_be_built', () => {
    const s = playFrom(
      play(...GIANTS_STRONGHOLD),
      { $type: 'BonusSpades', player: G, source: 'Stronghold' },
      { $type: 'SpendSpades', player: G, hex: 4, to: 'Plains' },
    ); // not Wasteland
    expect(spadesPending(s)).toBe(false);
    expect(Rules.apply(s, end(G)).accepted).toBe(true);
  });

  // ----- Free spades in general: the Witches with the 2-spade power action -----
  // TWO_PLAYER_START, charged: the Witches act first (15 coins, 7 workers). Next to their 9: 10 Lake (1 spade to
  // Forest), 21 Swamp (2), 8 Plains (3).

  function witchesWithTwoSpades(): GameState {
    return playFrom(charged(play(...TWO_PLAYER_START)), {
      $type: 'TakePowerAction',
      player: W,
      action: 5,
    });
  }

  it('A_leftover_spade_goes_on_another_hex_then_one_hex_is_built_on', () => {
    const s = playFrom(witchesWithTwoSpades(), {
      $type: 'SpendSpades',
      player: W,
      hex: 10,
      to: 'Forest',
    }); // 1 spade, 1 left
    expect(playerOf(s, W).spadesOwed).toBe(1);

    // Swamp to Forest needs 2: the free one plus one paid (3 workers), allowed in the main phase.
    const topped = Rules.apply(s, { $type: 'SpendSpades', player: W, hex: 21, to: 'Forest' });
    expect(topped.events).toContainEqual({
      kind: 'SpadesSpent',
      faction: W,
      hex: 21,
      from: 'Swamp',
      to: 'Forest',
      freeSpades: 1,
      paidSpades: 1,
    });
    expect(playerOf(topped.state, W).workers).toBe(4);

    const built = Rules.apply(topped.state, {
      $type: 'BuildOnSpadedHex',
      dwelling: createPiece(W, 'Dwelling', 2),
      hex: 10,
    });
    expect(built.accepted).toBe(true);
    expect(built.state.map[10]).toEqual(createPiece(W, 'Dwelling', 2));
    expect(playerOf(built.state, W).coins).toBe(13); // the dwelling is paid as normal
    expect(playerOf(built.state, W).workers).toBe(3);
    expect(spadesPending(built.state)).toBe(false);
    expect(
      Rules.apply(built.state, {
        $type: 'BuildOnSpadedHex',
        dwelling: createPiece(W, 'Dwelling', 3),
        hex: 21,
      }).accepted,
    ).toBe(false); // only one
  });

  it('Free_spades_must_be_finished_before_the_turn_ends', () => {
    const s = playFrom(witchesWithTwoSpades(), {
      $type: 'SpendSpades',
      player: W,
      hex: 10,
      to: 'Forest',
    });
    const endRes = Rules.apply(s, end(W));
    expect(endRes.issues).toHaveLength(1);
    expect(endRes.issues[0]!.message.startsWith('The Witches must finish spending')).toBe(true);

    // Hex 10 is now Forest: Done gives up the spade left, but the dwelling may still be built...
    const done = Rules.apply(s, { $type: 'FinishSpades', player: W });
    expect(done.events).toContainEqual({ kind: 'SpadesForfeited', faction: W, count: 1 });
    expect(playerOf(done.state, W).spadesOwed).toBe(0);
    expect(spadesPending(done.state)).toBe(true);
    expect(Rules.apply(done.state, end(W)).accepted).toBe(false);

    // ...and a second Done gives that up too.
    const doneAgain = Rules.apply(done.state, { $type: 'FinishSpades', player: W });
    expect(Rules.apply(doneAgain.state, end(W)).accepted).toBe(true);
  });

  it('A_dwelling_waits_until_every_free_spade_is_spent', () => {
    let s = playFrom(witchesWithTwoSpades(), {
      $type: 'SpendSpades',
      player: W,
      hex: 10,
      to: 'Forest',
    }); // 1 spade, 1 left
    const early = Rules.apply(s, {
      $type: 'BuildOnSpadedHex',
      dwelling: createPiece(W, 'Dwelling', 2),
      hex: 10,
    });
    expect(early.accepted).toBe(false);
    expect(early.issues).toHaveLength(1);
    expect(early.issues[0]!.message.startsWith('The Witches have free spades left')).toBe(true);

    // The leftover spade goes on another hex; then the dwelling goes on hex 10.
    s = playFrom(s, { $type: 'SpendSpades', player: W, hex: 8, to: 'Desert' }); // Plains to Desert: 1 spade
    expect(playerOf(s, W).spadesOwed).toBe(0);
    expect(
      Rules.apply(s, {
        $type: 'BuildOnSpadedHex',
        dwelling: createPiece(W, 'Dwelling', 2),
        hex: 10,
      }).accepted,
    ).toBe(true);
  });

  it('Free_spades_follow_the_hex_rules_and_go_on_each_hex_once', () => {
    let s = witchesWithTwoSpades();
    const outOfRange = Rules.apply(s, {
      $type: 'SpendSpades',
      player: W,
      hex: 100,
      to: 'Desert',
    });
    expect(outOfRange.issues).toHaveLength(1);
    expect(outOfRange.issues[0]!.message).toBe(
      "That hex is out of range of the Witches' buildings.",
    );

    s = playFrom(s, { $type: 'SpendSpades', player: W, hex: 10, to: 'Swamp' }); // 1 spade, not Forest
    const sameHex = Rules.apply(s, { $type: 'SpendSpades', player: W, hex: 10, to: 'Forest' });
    expect(sameHex.issues).toHaveLength(1);
    expect(sameHex.issues[0]!.message).toBe('Free spades have already been spent on that hex.');

    s = playFrom(s, { $type: 'SpendSpades', player: W, hex: 21, to: 'Forest' }); // 1 free + 1 paid: Forest, so building is open
    const wrongHex = Rules.apply(s, {
      $type: 'BuildOnSpadedHex',
      dwelling: createPiece(W, 'Dwelling', 2),
      hex: 8,
    });
    expect(wrongHex.issues).toHaveLength(1);
    expect(wrongHex.issues[0]!.message).toBe(
      'Only a hex just transformed with free spades can be built on now.',
    );
  });

  // ----- Witches: a free dwelling on any Forest -----

  it('Witches_build_free_on_any_forest_even_out_of_range', () => {
    const before = withStronghold(play(...TWO_PLAYER_START), W); // Witches on 9 and 60; hex 2 is Forest, far from both
    const result = Rules.apply(before, {
      $type: 'BonusBuild',
      player: W,
      source: 'Stronghold',
      hex: 2,
    });

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(s.map[2]).toEqual(createPiece(W, 'Dwelling', 2));
    expect(playerOf(s, W).coins).toBe(playerOf(before, W).coins);
    expect(playerOf(s, W).workers).toBe(playerOf(before, W).workers);
  });

  it('Witches_bonus_build_needs_an_empty_forest', () => {
    const s = withStronghold(play(...TWO_PLAYER_START), W);
    const notForest = Rules.apply(s, {
      $type: 'BonusBuild',
      player: W,
      source: 'Stronghold',
      hex: 0,
    });
    expect(notForest.issues).toHaveLength(1);
    expect(notForest.issues[0]!.message).toBe('This bonus action builds only on Forest.');

    const occupied = Rules.apply(s, {
      $type: 'BonusBuild',
      player: W,
      source: 'Stronghold',
      hex: WITCHES_START_A,
    });
    expect(occupied.issues).toHaveLength(1);
    expect(occupied.issues[0]!.message).toBe('That hex is already occupied.');
  });

  // ----- Swarmlings: a free trading post -----
  // Witches (on 9 and 60) then Swarmlings (on the Lakes 3 and 89); the Witches pass, so the Swarmlings act.

  const SW: Faction = 'Swarmlings';

  function swarmlingsToAct(): GameState {
    return withStronghold(
      playFrom(
        play(...startWith([W, SW], WITCHES_START_A, 3, 89, WITCHES_START_B)),
        ...passAndEnd(W),
      ),
      SW,
    );
  }

  it('Swarmlings_upgrade_a_dwelling_for_free', () => {
    const before = swarmlingsToAct();
    const result = Rules.apply(before, {
      $type: 'BonusTradingPost',
      player: SW,
      source: 'Stronghold',
      hex: 3,
    });

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(s.map[3]).toEqual(createPiece(SW, 'TradingPost', 0));
    expect(playerOf(s, SW).coins).toBe(playerOf(before, SW).coins);
    expect(playerOf(s, SW).workers).toBe(playerOf(before, SW).workers);
    expect(playerOf(s, SW).bonusActionsUsed).toEqual([SWARMLINGS_TRADING_POST]);
  });

  it('Swarmlings_free_trading_post_is_offered_exactly_their_dwellings', () => {
    const options = Rules.bonusOptions(swarmlingsToAct(), SW, SWARMLINGS_TRADING_POST);

    expect(options.destinations.length).toBe(2);
    expect(options.destinations).toContainEqual({ kind: 'Hex', hex: 3 });
    expect(options.destinations).toContainEqual({ kind: 'Hex', hex: 89 });
  });
});
