import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  History,
  Rules,
  TRACK_INDEX,
  createPiece,
  createPower,
  gainPower,
  layoutNeighbors,
  playerOf,
  withPlayer,
  type Faction,
  type GameState,
  type Move,
  type Power,
  type Track,
} from '../index';
import {
  G,
  M,
  SOLO_START,
  THREE_PLAYER_START,
  TWO_PLAYER_START,
  W,
  accept,
  build,
  charged,
  concat,
  decline,
  end,
  getPriest,
  passAndEnd,
  passKeeping,
  picks,
  place,
  placing,
  play,
  playCharged,
  playFrom,
  startAt,
} from './test-helpers';

// Power inside the game: conversions, gains from tracks, and gains from neighbors building.
describe('PowerRuleTests', () => {
  function withPower(s: GameState, f: Faction, power: Power): GameState {
    return withPlayer(s, { ...playerOf(s, f), power });
  }

  function setStep(steps: readonly number[], track: Track, value: number): number[] {
    const next = [...steps];
    next[TRACK_INDEX[track]] = value;
    return next;
  }

  // ---------- Conversions (free actions) ----------

  it('One_power_from_bowl_3_buys_a_coin', () => {
    const s = charged(play(...SOLO_START)); // 15 coins, 0/0/12
    const result = Rules.apply(s, { $type: 'ConvertPowerToCoin', player: G });

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).coins).toBe(16);
    expect(playerOf(result.state, G).power).toEqual(createPower(1, 0, 11));
  });

  it('A_coin_needs_power_in_bowl_3', () => {
    const result = Rules.apply(play(...SOLO_START), { $type: 'ConvertPowerToCoin', player: G }); // 2/10/0
    expect(result.accepted).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toContain('power in bowl 3');
  });

  it('Five_power_from_bowl_3_buys_a_priest', () => {
    const result = Rules.apply(charged(play(...SOLO_START)), {
      $type: 'ConvertPowerToPriest',
      player: G,
    });

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).priests).toEqual([createPiece(G, 'Priest', 0)]);
    expect(playerOf(result.state, G).priestSupply.length).toBe(CONFIG.priestsPerPlayer - 1);
    expect(playerOf(result.state, G).power).toEqual(createPower(5, 0, 7));
  });

  it('A_priest_needs_five_in_bowl_3', () => {
    const s = withPower(play(...SOLO_START), G, createPower(0, 8, 4));
    expect(Rules.apply(s, { $type: 'ConvertPowerToPriest', player: G }).accepted).toBe(false);
  });

  it('Burning_first_burns_just_enough_for_the_conversion', () => {
    const s = withPower(play(...SOLO_START), G, createPower(0, 4, 1));
    expect(Rules.apply(s, { $type: 'ConvertPowerToWorker', player: G }).accepted).toBe(false);

    const result = Rules.apply(s, {
      $type: 'ConvertPowerToWorker',
      player: G,
      burnFirst: true,
    }); // burn twice: 0/0/3, spend 3
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).power).toEqual(createPower(3, 0, 0));
    expect(playerOf(result.state, G).workers).toBe(playerOf(s, G).workers + 1);
    expect(result.events.some((e) => e.kind === 'PowerBurned')).toBe(true);
  });

  it('Burning_first_burns_nothing_when_bowl_3_has_enough', () => {
    const result = Rules.apply(charged(play(...SOLO_START)), {
      $type: 'ConvertPowerToPriest',
      player: G,
      burnFirst: true,
    }); // 0/0/12
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).power).toEqual(createPower(5, 0, 7));
    expect(result.events.some((e) => e.kind === 'PowerBurned')).toBe(false);
  });

  it('Burning_first_still_needs_enough_in_bowl_2', () => {
    const s = withPower(play(...SOLO_START), G, createPower(0, 3, 1)); // a worker would need 2 burns: 4 in bowl 2
    const result = Rules.apply(s, {
      $type: 'ConvertPowerToWorker',
      player: G,
      burnFirst: true,
    });
    expect(result.accepted).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toContain('3 power in bowl 3, burning included,');
    expect(playerOf(result.state, G)).toEqual(playerOf(s, G));
  });

  it('Burning_moves_one_token_to_bowl_3_and_removes_another', () => {
    const result = Rules.apply(play(...SOLO_START), { $type: 'BurnPower', player: G }); // 2/10/0

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).power).toEqual(createPower(2, 8, 1));
  });

  it('Burning_needs_two_tokens_in_bowl_2', () => {
    const s = withPower(play(...SOLO_START), G, createPower(6, 1, 5));
    expect(Rules.apply(s, { $type: 'BurnPower', player: G }).accepted).toBe(false);
  });

  it('Conversions_do_not_use_the_action', () => {
    // 0/4/8: coin -> 1/4/7, burn -> 1/2/8, priest -> 6/2/3.
    const s = playFrom(
      withPower(play(...SOLO_START), G, createPower(0, 4, 8)),
      { $type: 'ConvertPowerToCoin', player: G },
      { $type: 'BurnPower', player: G },
      { $type: 'ConvertPowerToPriest', player: G },
    );
    expect(playerOf(s, G).power).toEqual(createPower(6, 2, 3));
    expect(s.actionTaken).toBe(false);
    expect(Rules.apply(s, build(G, 2, 4)).accepted).toBe(true);
  });

  it('Conversions_are_allowed_after_the_action_and_after_passing', () => {
    expect(
      Rules.apply(playCharged(SOLO_START, build(G, 2, 4)), {
        $type: 'ConvertPowerToCoin',
        player: G,
      }).accepted,
    ).toBe(true);
    expect(
      Rules.apply(playCharged(SOLO_START, passKeeping(G)), {
        $type: 'ConvertPowerToCoin',
        player: G,
      }).accepted,
    ).toBe(true);
  });

  it('Conversions_out_of_turn_or_before_round_one_are_refused', () => {
    expect(
      Rules.apply(charged(play(...TWO_PLAYER_START)), {
        $type: 'ConvertPowerToCoin',
        player: G,
      }).accepted,
    ).toBe(false); // Witches' turn

    const placingState = play(...placing(G));
    expect(Rules.apply(placingState, { $type: 'BurnPower', player: G }).accepted).toBe(false);
  });

  // ---------- Gains from tracks ----------
  // After getPriest from 0/0/12 the Giants hold 5/0/7.

  it('Reaching_step_3_gains_one_power', () => {
    const s = playCharged(SOLO_START, getPriest(G));
    const result = Rules.apply(s, place(G, 0, 'Fire', 0)); // 1 -> 4 (the Giants start with Fire 1)

    expect(playerOf(result.state, G).power).toEqual(createPower(4, 1, 7));
    expect(result.events).toContainEqual({
      kind: 'PowerGained',
      faction: G,
      source: 'Track',
      amount: 1,
      before: createPower(5, 0, 7),
      after: createPower(4, 1, 7),
    });
  });

  it('Passing_two_reward_steps_at_once_gains_both_in_order', () => {
    let s = playCharged(SOLO_START, getPriest(G));
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', 2),
    });

    const result = Rules.apply(s, place(G, 0, 'Fire', 0)); // 2 -> 5: steps 3 and 5

    expect(playerOf(result.state, G).power).toEqual(createPower(2, 3, 7));
    expect(result.events.filter((e) => e.kind === 'PowerGained').length).toBe(2);
  });

  it('Steps_already_passed_give_nothing_again', () => {
    let s = playCharged(SOLO_START, getPriest(G));
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', 3),
    });

    const result = Rules.apply(s, place(G, 0, 'Fire', 1)); // 3 -> 5: only step 5

    expect(playerOf(result.state, G).power).toEqual(createPower(3, 2, 7));
  });

  it('Step_10_needs_a_key_and_gains_three', () => {
    let s = playCharged(SOLO_START, getPriest(G));
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', 8),
    });

    const noKey = Rules.apply(s, place(G, 0, 'Fire', 1)).state; // 8 -> 9 only
    expect(playerOf(noKey, G).trackSteps[TRACK_INDEX.Fire]).toBe(9);
    expect(playerOf(noKey, G).power).toEqual(createPower(5, 0, 7));

    const withKey = Rules.apply(
      withPlayer(s, { ...playerOf(s, G), keys: 1 }),
      place(G, 0, 'Fire', 1),
    ).state; // 8 -> 10
    expect(playerOf(withKey, G).trackSteps[TRACK_INDEX.Fire]).toBe(10);
    expect(playerOf(withKey, G).keys).toBe(0);
    expect(playerOf(withKey, G).power).toEqual(createPower(2, 3, 7));
  });

  it('Undo_takes_back_the_power_gained', () => {
    const history = new History(playCharged(SOLO_START, getPriest(G)));
    const before = history.current;

    history.apply(place(G, 0, 'Fire', 0));
    expect(playerOf(history.current, G).power).not.toEqual(playerOf(before, G).power);

    history.undo();
    expect(history.current).toBe(before);
  });

  // ---------- Gains from neighbors building ----------
  // Witches start on 31 and 9, Giants on 43 and 5. Hexes 31 and 43 touch, and so do 44 and 31.
  // NEIGHBORS stops before the pass tile picks; NEIGHBORS_PLAYING goes on to round 1 (power 2/10/0 each).

  const NEIGHBORS: readonly Move[] = concat(placing(W, G), [
    startAt(W, 0, 31),
    startAt(G, 0, 43),
    startAt(G, 1, 5),
    startAt(W, 1, 9),
  ]);

  const NEIGHBORS_PLAYING: readonly Move[] = concat(NEIGHBORS, picks(W, G));

  it('Starting_dwellings_give_neighbours_no_power', () => {
    expect(playerOf(play(...NEIGHBORS), W).power).toEqual(CONFIG.startingPower);
  });

  it('One_power_from_a_neighbouring_build_is_free_and_taken_without_asking', () => {
    const s = play(...concat(NEIGHBORS_PLAYING, passAndEnd(W)));
    const result = Rules.apply(s, build(G, 2, 44)); // next to the Witches' dwelling on 31 (and the Giants' 43)

    expect(result.accepted).toBe(true);
    expect(result.events).toContainEqual({ kind: 'PowerOffered', faction: W, power: 1 }); // no offer for your own buildings
    expect(result.events).toContainEqual({
      kind: 'PowerOfferAnswered',
      faction: W,
      accepted: true,
      gained: 1,
      victoryPointsPaid: 0,
    });
    expect(
      result.events.some(
        (e) =>
          e.kind === 'PowerGained' &&
          e.faction === 'Witches' &&
          e.source === 'NeighboringBuild' &&
          e.amount === 1,
      ),
    ).toBe(true);
    expect(result.state.powerOffers).toEqual([]);
    expect(playerOf(result.state, W).power).toEqual(createPower(1, 11, 0));
    expect(playerOf(result.state, W).victoryPoints).toBe(20);
    expect(Rules.apply(result.state, end(G)).accepted).toBe(true); // nothing to wait for
  });

  it('Power_offered_is_the_power_value_of_the_buildings_and_costs_one_less_in_VP', () => {
    let s = play(...concat(NEIGHBORS_PLAYING, passAndEnd(W)));
    const map = [...s.map];
    map[31] = createPiece(W, 'Temple', 0); // a temple is worth 2
    s = { ...s, map };
    s = playFrom(s, build(G, 2, 44));
    expect(s.powerOffers).toEqual([{ player: W, power: 2, hex: 44, builder: G }]);
    expect(playerOf(s, W).power).toEqual(createPower(2, 10, 0)); // nothing until accepted

    const accepted = playFrom(s, accept(W));
    expect(playerOf(accepted, W).power).toEqual(createPower(0, 12, 0));
    expect(playerOf(accepted, W).victoryPoints).toBe(19);
  });

  it('No_more_power_is_taken_than_the_VP_pay_for', () => {
    // As on BGA (table 171020282 #186: the Witches at 0 VP take 1 of 3, for nothing).
    let s = play(...concat(NEIGHBORS_PLAYING, passAndEnd(W)));
    const map = [...s.map];
    map[31] = createPiece(W, 'Temple', 0); // 2 offered
    s = { ...s, map };
    s = withPlayer(s, { ...playerOf(s, W), victoryPoints: 0 });
    const built = playFrom(s, build(G, 2, 44));
    const after = built.powerOffers.length > 0 ? playFrom(built, accept(W)) : built;
    expect(playerOf(after, W).power).toEqual(createPower(1, 11, 0)); // 1 power, free
    expect(playerOf(after, W).victoryPoints).toBe(0);
  });

  it('When_only_one_power_fits_the_offer_is_free_and_taken_without_asking', () => {
    let s = play(...concat(NEIGHBORS_PLAYING, passAndEnd(W)));
    const map = [...s.map];
    map[31] = createPiece(W, 'Temple', 0); // 2 offered
    s = { ...s, map };
    s = withPower(s, W, createPower(0, 1, 11)); // room for 1 more
    const built = playFrom(s, build(G, 2, 44));

    expect(built.powerOffers).toEqual([]);
    expect(playerOf(built, W).power).toEqual(createPower(0, 0, 12));
    expect(playerOf(built, W).victoryPoints).toBe(20); // 1 power costs nothing
  });

  it('A_free_offer_waits_behind_an_earlier_offer_that_needs_an_answer', () => {
    // Order Witches, Giants, Mermaids: after the Giants build, the Mermaids are offered power first.
    let s = play(...concat(THREE_PLAYER_START, passAndEnd(W)));
    const witchesHex = layoutNeighbors(s.layout, 4).find(
      (n) => n !== 3 && s.map[n] === null && s.hexTerrain[n] !== 'River',
    )!;
    const map = [...s.map];
    map[3] = createPiece(M, 'Temple', 0); // 2 for the Mermaids: needs an answer
    map[witchesHex] = createPiece(W, 'Dwelling', 7); // 1 for the Witches: free
    s = { ...s, map };

    const built = playFrom(s, build(G, 2, 4));
    expect(built.powerOffers).toEqual([
      { player: M, power: 2, hex: 4, builder: G },
      { player: W, power: 1, hex: 4, builder: G },
    ]);
    expect(playerOf(built, W).power).toEqual(playerOf(s, W).power);

    const answered = Rules.apply(built, decline(M));
    expect(answered.state.powerOffers).toEqual([]);
    expect(playerOf(answered.state, W).power).toEqual(gainPower(playerOf(s, W).power, 1));
    expect(answered.events).toContainEqual({
      kind: 'PowerOfferAnswered',
      faction: W,
      accepted: true,
      gained: 1,
      victoryPointsPaid: 0,
    });
  });

  it('A_power_offer_can_be_declined_but_the_turn_waits_for_an_answer', () => {
    let s = play(...concat(NEIGHBORS_PLAYING, passAndEnd(W)));
    const map = [...s.map];
    map[31] = createPiece(W, 'Temple', 0); // 2 offered: not free
    s = { ...s, map };
    s = playFrom(s, build(G, 2, 44));
    const endRes = Rules.apply(s, end(G));
    expect(endRes.issues).toHaveLength(1);
    expect(endRes.issues[0]!.message).toBe('Waiting for the Witches to accept or decline power.');

    const declined = playFrom(s, decline(W));
    expect(playerOf(declined, W).power).toEqual(createPower(2, 10, 0));
    expect(Rules.apply(declined, end(G)).accepted).toBe(true);
  });

  it('Building_away_from_opponents_gives_no_power', () => {
    const s = play(...concat(NEIGHBORS_PLAYING, passAndEnd(W)));
    const result = Rules.apply(s, build(G, 2, 4)); // next to 5, far from the Witches

    expect(playerOf(result.state, W).power).toEqual(createPower(2, 10, 0));
  });
});
