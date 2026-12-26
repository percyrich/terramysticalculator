import { describe, expect, it } from 'vitest';
import { Rules, playerOf, withPlayer, type GameState } from '../index';
import { G, SOLO_START, play } from './test-helpers';

// Solo Giants with dwellings on hexes 5 and 112. Around hex 5:
//   4 Desert, 6 Plains, 17 Swamp: land next to it.  18: a river next to it.
//   31 Forest: across river 18.  7 Swamp: across rivers 18 and 19.  0 Plains: nowhere near.
describe('RangeTests', () => {
  function withShipping(shipping: number): GameState {
    const s = play(...SOLO_START);
    return withPlayer(s, { ...playerOf(s, G), shipping });
  }

  it.each([4, 6, 17])('Land_next_to_a_building_is_in_range (%i)', (hex) => {
    expect(Rules.isInRange(withShipping(0), G, hex)).toBe(true);
  });

  it('Distant_land_is_out_of_range', () => {
    const s = withShipping(0);
    expect(Rules.isInRange(s, G, 0)).toBe(false);
    expect(Rules.isInRange(s, G, 31)).toBe(false); // across a river, with no shipping
  });

  it('Rivers_are_never_in_range', () => {
    expect(Rules.isInRange(withShipping(3), G, 18)).toBe(false);
  });

  it('Shipping_one_crosses_one_river', () => {
    const s = withShipping(1);
    expect(Rules.isInRange(s, G, 31)).toBe(true);
    expect(Rules.isInRange(s, G, 7)).toBe(false); // needs two rivers
    expect(Rules.isInRange(s, G, 0)).toBe(false); // shipping never helps across land
  });

  it('Shipping_two_crosses_two_rivers', () => {
    expect(Rules.isInRange(withShipping(2), G, 7)).toBe(true);
  });
});
