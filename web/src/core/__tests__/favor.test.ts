import { describe, expect, it } from 'vitest';
import {
  FAVORS,
  FAVOR_COUNT,
  INITIAL_GAME_STATE,
  Rules,
  TRACK_INDEX,
  createIncome,
  createPower,
  describeFavor,
  favorPassVictoryPoints,
  playerIncome,
  playerOf,
  type Move,
} from '../index';
import {
  G,
  SOLO_START,
  W,
  build,
  concat,
  end,
  passAndEnd,
  picks,
  placing,
  play,
  playFrom,
  startAt,
  upgradeTo,
} from './test-helpers';

describe('FavourTests', () => {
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
  const TEMPLE_BUILT: readonly Move[] = concat(TRADING_POST_BUILT, [
    upgradeTo(G, 'Temple', 0, 43),
    { $type: 'TakeFavor', player: G, favor: 1 },
    end(G),
  ]);

  // The Giants have just upgraded 43 to a temple and owe a favor. Power 2/10/0, 20 victory points, Fire 1.
  // Giants' bank slots empty: dwelling 0 and temple 0 (the trading post is back in slot 0).
  const TEMPLE_JUST_BUILT: readonly Move[] = concat(TRADING_POST_BUILT, [
    upgradeTo(G, 'Temple', 0, 43),
  ]);

  function take(favor: number): Move {
    return { $type: 'TakeFavor', player: G, favor };
  }

  it('The_bank_starts_with_every_copy_of_every_favour', () => {
    const bank = INITIAL_GAME_STATE.favorBank;
    expect(bank.length).toBe(12);
    expect(bank.map((stack) => stack.length)).toEqual([3, 3, 1, 3, 3, 1, 3, 3, 1, 3, 3, 1]);
  });

  it('Building_a_temple_owes_a_favour', () => {
    const result = Rules.apply(play(...TRADING_POST_BUILT), upgradeTo(G, 'Temple', 0, 43));
    expect(playerOf(result.state, G).favorsOwed).toBe(1);
    expect(result.events).toContainEqual({ kind: 'FavorsEarned', faction: G, count: 1 });
  });

  it('The_turn_cannot_end_until_the_favour_is_taken', () => {
    const result = Rules.apply(play(...TEMPLE_JUST_BUILT), end(G));
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe(
      'The Giants must take their favour before ending their turn.',
    );
  });

  // The favor is a reward after the action, so conversions may come before it.
  it('A_favour_still_to_take_doesn_t_stop_conversions', () => {
    const s = play(...TEMPLE_JUST_BUILT);
    const converted = playFrom(s, { $type: 'ConvertWorkerToCoin', player: G });
    expect(playerOf(converted, G).coins).toBe(playerOf(s, G).coins + 1);
    const endRes = Rules.apply(converted, end(G));
    expect(endRes.issues).toHaveLength(1);
    expect(endRes.issues[0]!.message).toBe(
      'The Giants must take their favour before ending their turn.',
    );
  });

  it('Taking_a_favour_moves_the_top_tile_to_the_player', () => {
    const s = playFrom(play(...TEMPLE_JUST_BUILT), take(0));

    expect(s.favorBank[0]!.length).toBe(2);
    expect(playerOf(s, G).favorTiles).toEqual([{ id: 0, copy: 2 }]);
    expect(playerOf(s, G).favorsOwed).toBe(0);
    expect(Rules.apply(s, end(G)).accepted).toBe(true);
  });

  it('Favour_steps_move_up_the_track_with_its_rewards', () => {
    const result = Rules.apply(play(...TEMPLE_JUST_BUILT), take(2)); // Fire +3: 1 to 4, past the reward on step 3

    expect(playerOf(result.state, G).trackSteps[TRACK_INDEX.Fire]).toBe(4);
    expect(playerOf(result.state, G).power).toEqual(createPower(1, 11, 0));
  });

  it('A_favour_cannot_be_taken_unless_one_is_owed', () => {
    const result = Rules.apply(play(...TRADING_POST_BUILT), take(0));
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe('The Giants have no favour to take.');
  });

  it('Nobody_holds_two_of_the_same_favour', () => {
    const s = play(...concat(TEMPLE_BUILT, [upgradeTo(G, 'Sanctuary', 0, 43)])); // holds favor 1
    const dup = Rules.apply(s, take(1));
    expect(dup.issues).toHaveLength(1);
    expect(dup.issues[0]!.message).toBe('The Giants already have that favour.');
    expect(Rules.apply(s, take(4)).accepted).toBe(true);
  });

  it('A_favour_that_has_run_out_cannot_be_taken', () => {
    let s = play(...TEMPLE_JUST_BUILT);
    const bank = [...s.favorBank];
    bank[2] = [];
    s = { ...s, favorBank: bank };
    const res = Rules.apply(s, take(2));
    expect(res.issues).toHaveLength(1);
    expect(res.issues[0]!.message).toBe('That favour has run out.');
  });

  it('With_no_favour_left_to_take_none_is_owed', () => {
    let s = play(...TRADING_POST_BUILT);
    s = { ...s, favorBank: Array.from({ length: FAVOR_COUNT }, () => []) };

    const result = Rules.apply(s, upgradeTo(G, 'Temple', 0, 43));

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).favorsOwed).toBe(0);
    expect(
      result.issues.some(
        (issue) =>
          issue.severity === 'Note' &&
          issue.message.startsWith('There are not enough favours left'),
      ),
    ).toBe(true);
    expect(Rules.apply(result.state, end(G)).accepted).toBe(true);
  });

  it.each<[number, number, number, number, number]>([
    [0, 3, 2, 1, 3], // +3 coins
    [7, 0, 3, 1, 4], // +1 worker, +1 power
    [10, 0, 2, 1, 7], // +4 power
    [1, 0, 2, 1, 3], // steps only
  ])('Some_favours_add_income (favor %i)', (favor, coins, workers, priests, power) => {
    // Without a favor: base 1 worker, dwelling slot 0 gives 1 worker, temple slot 0 gives 1 priest,
    // the pass tile gives 3 power.
    const s = playFrom(play(...TEMPLE_JUST_BUILT), take(favor));
    expect(playerIncome(playerOf(s, G))).toEqual(createIncome(coins, workers, priests, power));
  });

  it('Victory_points_start_at_twenty', () => {
    expect(playerOf(play(...SOLO_START), G).victoryPoints).toBe(20);
  });

  it('Favour_six_scores_for_each_dwelling_built', () => {
    const s = playFrom(play(...TEMPLE_JUST_BUILT), take(6), end(G));
    const result = Rules.apply(s, build(G, 0, 4)); // dwelling 0 is back in slot 1, the leftmost

    expect(playerOf(result.state, G).victoryPoints).toBe(22);
    expect(result.events).toContainEqual({
      kind: 'VictoryPointsGained',
      faction: G,
      amount: 2,
      newTotal: 22,
      source: { kind: 'Favor', id: 6 },
      trigger: { kind: 'OnHex', hex: 4 },
    });
  });

  it('Favour_three_scores_for_each_trading_post_built', () => {
    const s = playFrom(play(...TEMPLE_JUST_BUILT), take(3), end(G));
    const result = Rules.apply(s, upgradeTo(G, 'TradingPost', 0, 5));
    expect(playerOf(result.state, G).victoryPoints).toBe(23);
  });

  it('Favour_nine_scores_for_trading_posts_when_passing', () => {
    const withoutTradingPosts = playFrom(play(...TEMPLE_JUST_BUILT), take(9), end(G));
    expect(
      playerOf(Rules.apply(withoutTradingPosts, { $type: 'Pass', player: G }).state, G)
        .victoryPoints,
    ).toBe(20);

    const withOne = playFrom(withoutTradingPosts, upgradeTo(G, 'TradingPost', 0, 5), end(G));
    expect(
      playerOf(Rules.apply(withOne, { $type: 'Pass', player: G }).state, G).victoryPoints,
    ).toBe(22); // 1 trading post: 2 VP
  });

  it.each<[number, number]>([
    [0, 0],
    [1, 2],
    [2, 3],
    [3, 3],
    [4, 4],
    [5, 4], // more than four score as four
  ])('Favour_nine_pass_table (%i trading posts -> %i VP)', (tradingPosts, points) => {
    expect(favorPassVictoryPoints(FAVORS[9]!, tradingPosts)).toBe(points);
  });

  it('A_tile_describes_its_favour', () => {
    expect(describeFavor(0)).toBe('Fire +1\nIncome: 3 coins');
    expect(describeFavor(7)).toBe('Earth +2\nIncome: 1 worker, 1 power');
  });
});
