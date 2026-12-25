import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  Rules,
  createPower,
  playerOf,
  turnQueue,
  withPlayer,
  type GameState,
} from '../index';
import {
  G,
  M,
  SOLO_START,
  THREE_PLAYERS_CONFIRMED,
  THREE_PLAYER_START,
  TWO_PLAYER_START,
  W,
  build,
  concat,
  end,
  passAndEnd,
  play,
  playFrom,
  ruled,
} from './test-helpers';

describe('RoundTests', () => {
  it('End_turn_needs_an_action_first', () => {
    const result = Rules.apply(ruled(play(...SOLO_START)), end(G));
    expect(result.accepted).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toContain('must take an action');
  });

  it('End_turn_hands_over_to_the_next_player', () => {
    const s = play(...concat(TWO_PLAYER_START, [build(W, 2, 8), end(W)]));
    expect(s.activePlayer).toBe(G);
    expect(s.actionTaken).toBe(false);
  });

  it('Passing_is_the_action_but_the_turn_lasts_until_end_turn', () => {
    let s = play(...concat(TWO_PLAYER_START, [{ $type: 'Pass', player: W, passTile: 0 }]));
    expect(s.activePlayer).toBe(W);
    expect(s.actionTaken).toBe(true);
    expect(s.passOrder).toEqual([W]);

    s = playFrom(s, { $type: 'BurnPower', player: W }, end(W)); // a conversion after passing, then end
    expect(s.activePlayer).toBe(G);
  });

  it('Passed_players_are_skipped_and_pass_order_sets_next_turn_order', () => {
    // Order Witches, Giants, Mermaids.
    let s = play(...concat(THREE_PLAYER_START, passAndEnd(W), [build(G, 2, 4), end(G)])); // 4 touches the Mermaids' 3 (1 free power)
    expect(s.activePlayer).toBe(M);

    s = playFrom(s, ...passAndEnd(M));
    expect(s.activePlayer).toBe(G); // Witches have passed, so skipped

    s = playFrom(s, ...passAndEnd(G)); // everyone has now passed
    expect(s.round).toBe(2);
    expect(s.turnOrder).toEqual([W, M, G]);
    expect(s.passOrder).toEqual([]);
    expect(s.activePlayer).toBe(W);
  });

  it('A_passed_player_cannot_act_again_this_round', () => {
    const s = play(...concat(TWO_PLAYER_START, passAndEnd(W)));
    expect(s.activePlayer).toBe(G);
    expect(Rules.apply(s, { $type: 'Pass', player: W }).accepted).toBe(false);
  });

  it('The_last_player_still_in_keeps_the_turn', () => {
    const s = play(...concat(TWO_PLAYER_START, passAndEnd(W), [build(G, 2, 4), end(G)]));
    expect(s.activePlayer).toBe(G);
  });

  it('Turn_queue_starts_with_the_active_player_and_rotates_at_end_of_turn', () => {
    let s = play(...THREE_PLAYER_START); // Witches, Giants, Mermaids
    expect(turnQueue(s)).toEqual([W, G, M]);

    s = playFrom(s, build(W, 2, 8)); // acted, but turn not over
    expect(turnQueue(s)).toEqual([W, G, M]);

    s = playFrom(s, end(W)); // now the Witches go to the bottom
    expect(turnQueue(s)).toEqual([G, M, W]);
  });

  it('A_passing_player_stays_on_top_until_their_turn_ends', () => {
    let s = play(...concat(THREE_PLAYER_START, [{ $type: 'Pass', player: W, passTile: 1 }]));
    expect(turnQueue(s)).toEqual([W, G, M]); // still the Witches' turn
    expect(s.passOrder).toEqual([W]);

    s = playFrom(s, end(W));
    expect(turnQueue(s)).toEqual([G, M]);
  });

  it('Turn_queue_is_empty_when_nobody_is_acting', () => {
    expect(turnQueue(play(...THREE_PLAYERS_CONFIRMED))).toEqual([]);
  });

  it('The_game_ends_when_everyone_passes_in_round_six', () => {
    const round6 = play(...concat(SOLO_START, passAndEnd(G, G, G, G, G)));
    expect(round6.round).toBe(6);

    const result = Rules.apply(playFrom(round6, { $type: 'Pass', player: G }), end(G));
    const s = result.state;
    expect(s.phase).toBe('Finished');
    expect(s.round).toBe(6);
    expect(s.activePlayer).toBeNull();
    expect(result.events.some((e) => e.kind === 'GameEnded')).toBe(true);
    expect(Rules.apply(s, { $type: 'Pass', player: G }).accepted).toBe(false);
  });

  // Round 6 with the Witches to pass first, every resource cleared, both on 50 VP and 2 steps on a track of
  // their own (Air, Earth): final scoring then gives both the same (no coins; 8 for their track; a largest
  // group of 1 each: (18 + 12) / 2 = 15).
  function evenRoundSix(): GameState {
    const fiveRounds = Array.from({ length: CONFIG.rounds - 1 }, () => passAndEnd(W, G)).flat();
    let s = play(...concat(TWO_PLAYER_START, fiveRounds));
    for (const f of [W, G]) {
      s = withPlayer(s, {
        ...playerOf(s, f),
        coins: 0,
        workers: 0,
        power: createPower(12, 0, 0),
        victoryPoints: 50,
        trackSteps: f === W ? [0, 0, 0, 2] : [0, 0, 2, 0],
      });
    }
    return s;
  }

  it('Most_victory_points_wins', () => {
    let s = evenRoundSix();
    s = withPlayer(s, { ...playerOf(s, W), victoryPoints: 51 });
    s = playFrom(s, ...passAndEnd(W, G));

    expect(s.phase).toBe('Finished');
    expect(playerOf(s, W).victoryPoints).toBe(74);
    expect(playerOf(s, G).victoryPoints).toBe(73);
    expect(s.winners).toEqual([W]);
  });

  it('Tied_players_all_win', () => {
    const s = playFrom(evenRoundSix(), ...passAndEnd(W, G));

    expect(s.winners.length).toBe(2);
    expect(s.winners).toContain(W);
    expect(s.winners).toContain(G);
  });
});
