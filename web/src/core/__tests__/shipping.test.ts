import { describe, expect, it } from 'vitest';
import {
  Rules,
  createPlayerState,
  playerOf,
  shippingOf,
  withPlayer,
  type Faction,
  type GameState,
} from '../index';
import {
  G,
  GIANTS_START_A,
  GIANTS_START_B,
  M,
  SOLO_START,
  THREE_PLAYER_START,
  W,
  concat,
  getPriest,
  passAndEnd,
  placing,
  play,
  playCharged,
  playFrom,
  solo,
  startAt,
} from './test-helpers';

describe('ShippingTests', () => {
  function withShipping(s: GameState, f: Faction, shipping: number): GameState {
    return withPlayer(s, { ...playerOf(s, f), shipping });
  }

  it('Only_the_Mermaids_start_with_shipping', () => {
    expect(createPlayerState(M).shipping).toBe(1);
    expect(createPlayerState(G).shipping).toBe(0);
    expect(createPlayerState(W).shipping).toBe(0);
  });

  it('Upgrading_costs_a_priest_and_four_coins_and_scores_two', () => {
    const s = playCharged(SOLO_START, getPriest(G)); // 15 coins
    const result = Rules.apply(s, { $type: 'UpgradeShipping', player: G });

    expect(result.accepted).toBe(true);
    const after = playerOf(result.state, G);
    expect(after.shipping).toBe(1);
    expect(after.coins).toBe(11);
    expect(after.victoryPoints).toBe(22);
    expect(after.priests).toEqual([]);
    expect(result.state.actionTaken).toBe(true);
    expect(result.events).toContainEqual({ kind: 'ShippingUpgraded', faction: G, level: 1 });
  });

  it('The_Fakirs_and_Dwarves_have_no_shipping_at_all', () => {
    const fakirs = play(...solo('Fakirs', 4, 106));
    const fakirsRes = Rules.apply(fakirs, { $type: 'UpgradeShipping', player: 'Fakirs' });
    expect(fakirsRes.issues).toHaveLength(1);
    expect(fakirsRes.issues[0]!.message).toBe('The Fakirs have no shipping to upgrade.');

    const dwarves = play(...solo('Dwarves', 1, 108));
    expect(Rules.apply(dwarves, { $type: 'UpgradeShipping', player: 'Dwarves' }).accepted).toBe(
      false,
    );

    // Pass tile 5's extra shipping is ignored too.
    const withTile = withPlayer(fakirs, { ...playerOf(fakirs, 'Fakirs'), passTile: 5 });
    expect(shippingOf(withTile, 'Fakirs')).toBe(0);
  });

  it('Later_upgrades_score_more_up_to_shipping_three', () => {
    const two = withShipping(play(...SOLO_START), G, 2);
    const result = Rules.apply(two, { $type: 'UpgradeShipping', player: G }); // third upgrade: 4 VP
    expect(playerOf(result.state, G).shipping).toBe(3);
    expect(playerOf(result.state, G).victoryPoints).toBe(24);

    const three = withShipping(play(...SOLO_START), G, 3);
    const fourth = Rules.apply(three, { $type: 'UpgradeShipping', player: G });
    expect(fourth.issues).toHaveLength(1);
    expect(fourth.issues[0]!.message).toBe('The Giants are already at their highest shipping (3).');
  });

  it('The_Mermaids_can_reach_shipping_five_for_five_points', () => {
    const s = playFrom(play(...THREE_PLAYER_START), ...passAndEnd(W, G)); // Mermaids to act, 20 VP
    const result = Rules.apply(withShipping(s, M, 4), { $type: 'UpgradeShipping', player: M }); // their fourth upgrade

    expect(playerOf(result.state, M).shipping).toBe(5);
    expect(playerOf(result.state, M).victoryPoints).toBe(25);
    expect(
      Rules.apply(withShipping(s, M, 5), { $type: 'UpgradeShipping', player: M }).accepted,
    ).toBe(false);
  });

  it('Pass_tile_five_adds_one_shipping_in_the_main_phase', () => {
    const s = play(
      ...concat(
        placing(G),
        [startAt(G, 0, GIANTS_START_A), startAt(G, 1, GIANTS_START_B)],
        [{ $type: 'PickPassTile', player: G, tile: 5 }],
      ),
    );

    expect(playerOf(s, G).shipping).toBe(0);
    expect(shippingOf(s, G)).toBe(1);
    expect(Rules.isInRange(s, G, 31)).toBe(true); // across river 18 from hex 5
    expect(shippingOf({ ...s, phase: 'RoundEndSpades' }, G)).toBe(0);
  });

  it('Pass_tile_nine_scores_three_per_shipping_level_when_passing', () => {
    const s = withShipping(play(...SOLO_START), G, 2); // the Giants hold tile 9
    expect(
      playerOf(Rules.apply(s, { $type: 'Pass', player: G, passTile: 0 }).state, G).victoryPoints,
    ).toBe(26);
  });
});
