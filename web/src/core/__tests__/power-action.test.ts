import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  Rules,
  bridgesLeft,
  createPiece,
  createPower,
  playerOf,
  withPlayer,
  type Faction,
  type GameState,
  type Move,
} from '../index';
import {
  G,
  SOLO_START,
  TWO_PLAYER_START,
  W,
  build,
  charged,
  concat,
  end,
  passAndEnd,
  passKeeping,
  picks,
  placing,
  play,
  playFrom,
  startAt,
} from './test-helpers';

// Power actions: 0 bridge (3), 1 priest (3), 2 seven coins (4), 3 two workers (4), 4 one spade (4), 5 two spades (6).
// Solo Giants start round 1 with 15 coins, 6 workers, power 2/10/0 (charged: 0/0/12). They need 2 spades for any transform.
describe('PowerActionTests', () => {
  const TRADING_POST_SETUP: readonly Move[] = concat(
    placing(W, G),
    [startAt(W, 0, 31), startAt(G, 0, 43), startAt(G, 1, 5), startAt(W, 1, 9)],
    picks(W, G),
    passAndEnd(W),
  );

  function take(f: Faction, action: number): Move {
    return { $type: 'TakePowerAction', player: f, action };
  }

  function withDwelling(s: GameState, f: Faction, hex: number): GameState {
    const map = [...s.map];
    map[hex] = createPiece(f, 'Dwelling', 60 + hex);
    return { ...s, map };
  }

  it('A_power_action_spends_power_and_is_the_action', () => {
    const result = Rules.apply(charged(play(...SOLO_START)), take(G, 2));

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(playerOf(s, G).coins).toBe(22);
    expect(playerOf(s, G).power).toEqual(createPower(4, 0, 8));
    expect(s.actionTaken).toBe(true);
    expect(s.powerActionsTaken).toEqual([2]);
  });

  it('Each_power_action_is_taken_by_one_player_per_round', () => {
    const s = playFrom(charged(play(...TWO_PLAYER_START)), take(W, 3), end(W));
    const dup = Rules.apply(s, take(G, 3));
    expect(dup.issues).toHaveLength(1);
    expect(dup.issues[0]!.message).toBe('That power action has already been taken this round.');
    expect(Rules.apply(s, take(G, 2)).accepted).toBe(true);
  });

  it('Power_actions_are_available_again_next_round', () => {
    const s = playFrom(charged(play(...SOLO_START)), take(G, 2), end(G), passKeeping(G), end(G));
    expect(s.round).toBe(2);
    expect(s.powerActionsTaken).toEqual([]);
    expect(Rules.apply(s, take(G, 2)).accepted).toBe(true);
  });

  it('Power_is_burned_as_needed', () => {
    // 2/10/0: three burns make 2/4/3; spending 3 leaves 5/4/0.
    const result = Rules.apply(play(...SOLO_START), take(G, 1));

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).power).toEqual(createPower(5, 4, 0));
    expect(result.events.filter((e) => e.kind === 'PowerBurned').length).toBe(3);
    expect(playerOf(result.state, G).priests).toHaveLength(1);
  });

  it('Without_enough_power_even_after_burning_it_is_refused', () => {
    let s = play(...SOLO_START);
    s = withPlayer(s, { ...playerOf(s, G), power: createPower(12, 0, 0) });
    expect(Rules.apply(s, take(G, 1)).accepted).toBe(false);
  });

  it('The_spade_actions_give_free_spades_to_spend_at_once_and_allow_a_build', () => {
    let s = playFrom(charged(play(...SOLO_START)), take(G, 5));
    expect(playerOf(s, G).spadesOwed).toBe(2);

    s = playFrom(s, { $type: 'SpendSpades', player: G, hex: 4, to: 'Wasteland' }); // both spades: the Giants always need 2
    expect(playerOf(s, G).spadesOwed).toBe(0);
    expect(
      Rules.apply(s, {
        $type: 'BuildOnSpadedHex',
        dwelling: createPiece(G, 'Dwelling', 2),
        hex: 4,
      }).accepted,
    ).toBe(true);
  });

  it('The_Giants_top_up_a_single_free_spade_in_the_main_phase', () => {
    const result = Rules.apply(playFrom(charged(play(...SOLO_START)), take(G, 4)), {
      $type: 'SpendSpades',
      player: G,
      hex: 4,
      to: 'Wasteland',
    });

    expect(result.accepted).toBe(true);
    expect(result.events).toContainEqual({
      kind: 'SpadesSpent',
      faction: G,
      hex: 4,
      from: 'Desert',
      to: 'Wasteland',
      freeSpades: 1,
      paidSpades: 1,
    });
    expect(playerOf(result.state, G).workers).toBe(3); // the paid spade: 3 workers
  });

  // ---------- Bridges ----------
  // Hexes 17 and 31 face each other across the edge between rivers 18 and 30.

  it('The_bridge_action_gives_a_bridge_to_place_at_once', () => {
    let s = playFrom(withDwelling(charged(play(...SOLO_START)), G, 17), take(G, 0));
    expect(playerOf(s, G).bridgesOwed).toBe(1);
    expect(Rules.bridgeSpots(s, G)).toContainEqual({ hexA: 17, hexB: 31 });
    const endRes = Rules.apply(s, end(G));
    expect(endRes.issues).toHaveLength(1);
    expect(endRes.issues[0]!.message).toBe('The Giants must place their bridge first.');
    expect(Rules.isInRange(s, G, 31)).toBe(false);

    s = playFrom(s, { $type: 'PlaceBridge', player: G, hexA: 31, hexB: 17 });
    expect(s.bridges).toEqual([{ owner: G, hexA: 17, hexB: 31 }]);
    expect(playerOf(s, G).bridgesOwed).toBe(0);
    expect(bridgesLeft(s, G)).toBe(CONFIG.bridgesPerPlayer - 1);
    expect(Rules.isInRange(s, G, 31)).toBe(true); // across the bridge counts as touching
  });

  it('A_bridge_needs_a_bridge_edge_and_a_building_at_one_end', () => {
    const s = playFrom(withDwelling(charged(play(...SOLO_START)), G, 17), take(G, 0));
    const badEdge = Rules.apply(s, { $type: 'PlaceBridge', player: G, hexA: 4, hexB: 6 });
    expect(badEdge.issues).toHaveLength(1);
    expect(badEdge.issues[0]!.message).toBe(
      'A bridge must join two land hexes across the edge between two river hexes.',
    );

    const noBuilding = Rules.apply(s, { $type: 'PlaceBridge', player: G, hexA: 6, hexB: 31 });
    expect(noBuilding.issues).toHaveLength(1);
    expect(noBuilding.issues[0]!.message).toBe(
      'The Giants need a building at one end of the bridge.',
    );
  });

  it('With_nowhere_for_a_bridge_the_action_is_wasted', () => {
    const result = Rules.apply(charged(play(...SOLO_START)), take(G, 0)); // no building next to a bridge edge

    expect(result.accepted).toBe(true);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.severity).toBe('Note');
    expect(playerOf(result.state, G).bridgesOwed).toBe(0);
    expect(result.state.powerActionsTaken).toEqual([0]);
  });

  it('Each_player_has_three_bridges', () => {
    let s = withDwelling(charged(play(...SOLO_START)), G, 17);
    s = {
      ...s,
      bridges: [
        { owner: G, hexA: 2, hexB: 27 },
        { owner: G, hexA: 13, hexB: 27 },
        { owner: G, hexA: 16, hexB: 27 },
      ],
    };
    expect(bridgesLeft(s, G)).toBe(0);
    expect(playerOf(Rules.apply(s, take(G, 0)).state, G).bridgesOwed).toBe(0); // wasted
  });

  it('A_bridge_joins_buildings_into_a_town', () => {
    let s = play(...SOLO_START);
    const map = [...s.map];
    map[5] = createPiece(G, 'TradingPost', 70);
    map[4] = createPiece(G, 'TradingPost', 71);
    map[17] = createPiece(G, 'Dwelling', 72);
    map[31] = createPiece(G, 'TradingPost', 73);
    s = { ...s, map };
    expect(Rules.formableTowns(s, G)).toEqual([]); // 31 is across the river: only 5 power touching

    s = { ...s, bridges: [{ owner: G, hexA: 17, hexB: 31 }] };
    const towns = Rules.formableTowns(s, G);
    expect(towns).toHaveLength(1);
    expect(towns[0]).toEqual([4, 5, 17, 31]);
  });

  it('A_bridge_brings_power_from_opponents_building_at_the_other_end', () => {
    // TRADING_POST_SETUP: Witches on 31 (and 9), Giants on 43 and 5, the Giants to act.
    const s = play(...TRADING_POST_SETUP);
    const witchesOffered = (state: GameState): boolean =>
      Rules.apply(state, build(G, 2, 17)).events.some(
        (e) => e.kind === 'PowerOffered' && e.faction === W && e.power === 1,
      );

    expect(witchesOffered(s)).toBe(false); // 17 does not touch 31

    const bridged = { ...s, bridges: [{ owner: W, hexA: 17, hexB: 31 }] };
    expect(witchesOffered(bridged)).toBe(true);

    // The builder's bridge counts the same (as on BGA: 608085870 #326).
    const giantsBridge = { ...s, bridges: [{ owner: G, hexA: 17, hexB: 31 }] };
    expect(witchesOffered(giantsBridge)).toBe(true);
  });
});
