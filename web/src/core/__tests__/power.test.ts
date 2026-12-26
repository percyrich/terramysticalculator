import { describe, expect, it } from 'vitest';
import {
  addPowerTokens,
  burnPowerOnce,
  canBurnPower,
  canSpendPower,
  createPlayerState,
  createPower,
  gainPower,
  gainPowerWithMoved,
  powerTokenBowls,
  powerTotal,
  spendPower,
} from '../index';

// The Power value on its own, with no game around it.
describe('PowerTests', () => {
  it('Gain_moves_tokens_out_of_bowl_1_first', () => {
    expect(gainPower(createPower(6, 6, 0), 3)).toEqual(createPower(3, 9, 0));
  });

  it('Once_bowl_1_is_empty_gain_moves_bowl_2_into_bowl_3', () => {
    // 2 points empty bowl 1; the other 3 move tokens from bowl 2 to bowl 3.
    expect(gainPower(createPower(2, 6, 0), 5)).toEqual(createPower(0, 5, 3));
  });

  it('Gain_beyond_what_can_move_is_lost', () => {
    const { power: after, moved } = gainPowerWithMoved(createPower(0, 2, 10), 5);
    expect(after).toEqual(createPower(0, 0, 12));
    expect(moved).toBe(2);
  });

  it('Spending_returns_tokens_from_bowl_3_to_bowl_1', () => {
    expect(spendPower(createPower(6, 6, 3), 3)).toEqual(createPower(9, 6, 0));
  });

  it('Spending_more_than_bowl_3_holds_is_impossible', () => {
    const power = createPower(6, 6, 2);
    expect(canSpendPower(power, 3)).toBe(false);
    expect(() => spendPower(power, 3)).toThrow();
  });

  it('Burning_removes_one_token_to_move_another_to_bowl_3', () => {
    const after = burnPowerOnce(createPower(0, 5, 0), false);
    expect(after).toEqual(createPower(0, 3, 1));
    expect(powerTotal(after)).toBe(4);
  });

  it('Burning_needs_two_tokens_in_bowl_2', () => {
    expect(canBurnPower(createPower(0, 2, 0), 1)).toBe(true);
    expect(canBurnPower(createPower(5, 1, 6), 1)).toBe(false);
    expect(() => burnPowerOnce(createPower(5, 1, 6), false)).toThrow();
  });

  it('Tokens_are_listed_most_valuable_first', () => {
    expect(powerTokenBowls(createPower(1, 2, 3))).toEqual([3, 3, 3, 2, 2, 1]);
  });

  it('New_tokens_can_be_added_to_any_bowl', () => {
    expect(addPowerTokens(createPower(6, 6, 0), 1, 2)).toEqual(createPower(8, 6, 0));
    expect(addPowerTokens(createPower(6, 6, 0), 3, 1)).toEqual(createPower(6, 6, 1));
  });

  it('Players_start_with_five_in_bowl_1_and_seven_in_bowl_2_unless_their_board_says_otherwise', () => {
    expect(createPlayerState('Giants').power).toEqual(createPower(5, 7, 0));
    expect(createPlayerState('Fakirs').power).toEqual(createPower(7, 5, 0));
    expect(createPlayerState('Engineers').power).toEqual(createPower(3, 9, 0));
  });
});
