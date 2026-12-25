import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  Rules,
  createCost,
  createIncome,
  createPiece,
  createPower,
  playerIncome,
  playerLeftmostDwellingSlot,
  playerOf,
  withPlayer,
  type Faction,
  type Move,
} from '../index';
import {
  G,
  W,
  concat,
  end,
  passAndEnd,
  picks,
  placing,
  play,
  startAt,
  upgradeTo,
} from './test-helpers';

// Witches start on 31 and 9, Giants on 43 and 5 (Giants' dwelling slots 0 and 1 are empty).
// Hex 43 touches the Witches' 31; hex 5 touches no Witches' building.
// After the Witches pass, it is the Giants' turn with 15 coins and 6 workers.
describe('TradingPostTests', () => {
  const SETUP: readonly Move[] = concat(
    placing(W, G),
    [startAt(W, 0, 31), startAt(G, 0, 43), startAt(G, 1, 5), startAt(W, 1, 9)],
    picks(W, G),
    passAndEnd(W),
  );

  function upgrade(f: Faction, number: number, hex: number): Move {
    return upgradeTo(f, 'TradingPost', number, hex);
  }

  it('Upgrading_replaces_the_dwelling_with_the_leftmost_trading_post', () => {
    const result = Rules.apply(play(...SETUP), upgrade(G, 0, 43));

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(s.map[43]).toEqual(createPiece(G, 'TradingPost', 0));
    expect(playerOf(s, G).tradingPostBank[0]).toBeNull();
    expect(s.actionTaken).toBe(true);
  });

  it('The_dwelling_returns_to_the_rightmost_empty_slot', () => {
    const result = Rules.apply(play(...SETUP), upgrade(G, 0, 43));
    const s = result.state;

    // Slots 0 and 1 were empty: the dwelling from hex 43 goes back into slot 1.
    expect(playerOf(s, G).dwellingBank[0]).toBeNull();
    expect(playerOf(s, G).dwellingBank[1]).toEqual(createPiece(G, 'Dwelling', 0));
    expect(playerLeftmostDwellingSlot(playerOf(s, G))).toBe(1); // and it is the next one built
    expect(result.events).toContainEqual({
      kind: 'BuildingReturned',
      building: createPiece(G, 'Dwelling', 0),
      fromHex: 43,
      toSlot: 1,
    });
  });

  it('Next_to_an_opponent_it_costs_three_coins_and_two_workers', () => {
    const s = Rules.apply(play(...SETUP), upgrade(G, 0, 43)).state;
    expect(playerOf(s, G).coins).toBe(12);
    expect(playerOf(s, G).workers).toBe(4);
  });

  it('Away_from_opponents_it_costs_three_coins_more', () => {
    const s = Rules.apply(play(...SETUP), upgrade(G, 0, 5)).state;
    expect(playerOf(s, G).coins).toBe(9);
    expect(playerOf(s, G).workers).toBe(4);
  });

  it('Upgrade_cost_query_matches', () => {
    const s = play(...SETUP);
    expect(Rules.upgradeCost(s, 'TradingPost', G, 43)).toEqual(createCost(3, 2));
    expect(Rules.upgradeCost(s, 'TradingPost', G, 5)).toEqual(createCost(6, 2));
  });

  it('Income_changes_both_ways', () => {
    // Before: base 1 worker, 2 workers (slots 0, 1), 3 power (pass tile). After: trading post slot 0 adds
    // 2 coins and 1 power, and the returned dwelling covers slot 1 again, so 2 workers.
    const s = Rules.apply(play(...SETUP), upgrade(G, 0, 43)).state;
    expect(playerIncome(playerOf(s, G))).toEqual(createIncome(2, 2, 0, 4));
  });

  it('Neighbours_gain_power_when_a_dwelling_is_upgraded', () => {
    const result = Rules.apply(play(...SETUP), upgrade(G, 0, 43));
    expect(result.events).toContainEqual({ kind: 'PowerOffered', faction: W, power: 1 }); // the Witches' dwelling on 31

    // 1 power costs nothing, so it is taken without asking.
    expect(result.state.powerOffers).toEqual([]);
    expect(playerOf(result.state, W).power).toEqual(createPower(1, 11, 0)); // 2/10/0 after round 1's income
    expect(playerOf(result.state, W).victoryPoints).toBe(20);
  });

  it('Only_your_own_dwellings_can_be_upgraded', () => {
    const s = play(...SETUP);
    const other = Rules.apply(s, upgrade(G, 0, 31));
    expect(other.issues).toHaveLength(1);
    expect(other.issues[0]!.message).toBe('That building belongs to the Witches.');

    const empty = Rules.apply(s, upgrade(G, 0, 4));
    expect(empty.issues).toHaveLength(1);
    expect(empty.issues[0]!.message).toBe('There is no dwelling there to upgrade.');
  });

  it('A_trading_post_cannot_be_upgraded_again', () => {
    const s = play(...concat(SETUP, [upgrade(G, 0, 43), end(G)]));
    expect(Rules.apply(s, upgrade(G, 1, 43)).accepted).toBe(false);
  });

  it('Only_the_leftmost_trading_post_and_only_one_action', () => {
    const s = play(...SETUP);
    expect(Rules.apply(s, upgrade(G, 1, 43)).accepted).toBe(false);

    const acted = play(...concat(SETUP, [upgrade(G, 0, 43)]));
    expect(Rules.apply(acted, upgrade(G, 1, 5)).accepted).toBe(false);
  });

  it('With_no_trading_posts_left_nothing_can_be_upgraded', () => {
    let s = play(...SETUP);
    s = withPlayer(s, {
      ...playerOf(s, G),
      tradingPostBank: Array.from({ length: CONFIG.tradingPostsPerPlayer }, () => null),
    });
    expect(Rules.apply(s, upgrade(G, 0, 43)).accepted).toBe(false);
  });

  it('A_trading_post_is_offered_exactly_your_dwellings', () => {
    const s = play(...SETUP);
    const options = Rules.legalDestinations(s, createPiece(G, 'TradingPost', 0));

    expect(options.destinations.length).toBe(2);
    expect(options.destinations).toContainEqual({ kind: 'Hex', hex: 43 });
    expect(options.destinations).toContainEqual({ kind: 'Hex', hex: 5 });
    expect(Rules.moveTo(s, createPiece(G, 'TradingPost', 0), { kind: 'Hex', hex: 43 })).toEqual(
      upgrade(G, 0, 43),
    );
  });
});
