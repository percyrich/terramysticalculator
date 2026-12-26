import { describe, expect, it } from 'vitest';
import {
  EndGame,
  Rules,
  createPiece,
  createPower,
  playerOf,
  withPlayer,
  type Faction,
  type FinalScore,
  type GameState,
  type PlayerState,
} from '../index';
import {
  G,
  M,
  SOLO_START,
  THREE_PLAYER_START,
  TWO_PLAYER_START,
  W,
  concat,
  end,
  getPriest,
  passAndEnd,
  play,
  playCharged,
  playFrom,
} from './test-helpers';

describe('EndGameTests', () => {
  const TRACK = [8, 4, 2];

  function edit(s: GameState, f: Faction, change: (p: PlayerState) => PlayerState): GameState {
    return withPlayer(s, change(playerOf(s, f)));
  }

  function scoreOf(finished: GameState, f: Faction): FinalScore {
    return finished.finalScores.find((score) => score.faction === f)!;
  }

  function finish(s: GameState): GameState {
    return EndGame.finish(s, []);
  }

  // ---------- Sharing places ----------

  it.each<[readonly number[], readonly number[]]>([
    [
      [5, 3, 1],
      [8, 4, 2],
    ],
    [
      [5, 5, 1],
      [6, 6, 2],
    ], // two tied for first
    [
      [5, 5, 5],
      [4, 4, 4],
    ], // all three tied
    [
      [5, 3, 3],
      [8, 3, 3],
    ], // tied for second: (4 + 2) / 2
    [
      [5, 3, 0],
      [8, 4, 0],
    ], // no steps: nothing
    [
      [5, 3],
      [8, 4],
    ], // two players: no third place
    [
      [5, 5],
      [6, 6],
    ],
    [
      [9, 5, 5, 5, 5],
      [8, 1, 1, 1, 1],
    ], // four tied for second: (4 + 2 + 0 + 0) / 4
  ])('Tied_players_share_the_places_they_cover (%j -> %j)', (values, expected) => {
    expect(EndGame.rankPoints(values, TRACK)).toEqual(expected);
  });

  // ---------- Coins ----------

  it('Priests_workers_and_power_become_coins_then_one_point_per_three', () => {
    let s = playCharged(SOLO_START, getPriest(G)); // 1 priest ready
    s = edit(s, G, (p) => ({ ...p, coins: 4, workers: 2, power: createPower(5, 5, 2) }));
    const score = scoreOf(finish(s), G);

    // 4 coins + 3 workers (1 from the priest) + 4 power (2 in bowl 3, 2 more by burning 4) = 11.
    expect(score.coins).toBe(11);
    expect(score.coinPoints).toBe(3);
  });

  it('Debt_scores_nothing_for_coins', () => {
    const s = edit(play(...SOLO_START), G, (p) => ({
      ...p,
      coins: -9,
      workers: 0,
      power: createPower(12, 0, 0),
    }));
    expect(scoreOf(finish(s), G).coinPoints).toBe(0);
  });

  // ---------- Tracks ----------

  it('Each_track_rewards_the_highest_players', () => {
    let s = play(...THREE_PLAYER_START);
    s = edit(s, W, (p) => ({ ...p, trackSteps: [5, 0, 2, 0] }));
    s = edit(s, G, (p) => ({ ...p, trackSteps: [5, 1, 0, 0] }));
    s = edit(s, M, (p) => ({ ...p, trackSteps: [1, 0, 0, 0] }));
    const finished = finish(s);

    expect(scoreOf(finished, W).trackPoints).toEqual([6, 0, 8, 0]);
    expect(scoreOf(finished, G).trackPoints).toEqual([6, 8, 0, 0]);
    expect(scoreOf(finished, M).trackPoints).toEqual([2, 0, 0, 0]);
  });

  // ---------- Largest network ----------

  it('The_largest_group_counts_and_shipping_joins_groups', () => {
    let s = play(...SOLO_START); // Giants on 5 and 112
    const map = [...s.map];
    map[4] = createPiece(G, 'Dwelling', 2);
    map[31] = createPiece(G, 'Dwelling', 3);
    s = { ...s, map };
    expect(EndGame.largestNetwork(s, G)).toBe(2); // 4 and 5; 31 is across river 18

    s = edit(s, G, (p) => ({ ...p, shipping: 1 }));
    expect(EndGame.largestNetwork(s, G)).toBe(3);
  });

  it('A_piece_on_a_river_joins_the_buildings_on_either_side', () => {
    // BGA table 242946108: the Riverwalkers' landscape on a river joined their groups. Here: the Giants (no
    // shipping) on 1 and 27, a piece of theirs on river 14 between them; whichever building the count starts from.
    let s = play(...SOLO_START);
    const map = [...s.map];
    map[1] = createPiece(G, 'Dwelling', 2);
    map[27] = createPiece(G, 'Dwelling', 3);
    map[14] = createPiece(G, 'Landscape', 0);
    s = { ...s, map };
    expect(
      EndGame.networks(s, G).some(
        (network) => network.length === 3 && network.includes(1) && network.includes(27),
      ),
    ).toBe(true);
  });

  it('The_largest_networks_score_eighteen_and_twelve_in_a_two_player_game', () => {
    let s = play(...TWO_PLAYER_START); // each faction's two starting dwellings are apart: 1 each
    const map = [...s.map];
    map[4] = createPiece(G, 'Dwelling', 2); // Giants: 4 and 5
    s = { ...s, map };
    const finished = finish(s);

    expect(scoreOf(finished, G).network).toBe(2);
    expect(scoreOf(finished, G).networkPoints).toBe(18);
    expect(scoreOf(finished, W).networkPoints).toBe(12);
  });

  // ---------- The whole game ----------

  it('After_round_six_the_game_ends_with_final_scores', () => {
    const round6 = play(...concat(SOLO_START, passAndEnd(G, G, G, G, G)));
    const result = Rules.apply(playFrom(round6, { $type: 'Pass', player: G }), end(G));
    const s = result.state;

    expect(s.phase).toBe('Finished');
    expect(s.finalScores).toHaveLength(1);
    const score = s.finalScores[0]!;
    expect(playerOf(s, G).victoryPoints).toBe(score.total);
    const trackSum = score.trackPoints.reduce((a, b) => a + b, 0);
    expect(score.total).toBe(
      score.victoryPointsBefore + score.coinPoints + trackSum + score.networkPoints,
    );
    expect(score.networkPoints).toBe(18); // alone: the largest network
    expect(s.winners).toEqual([G]);
    expect(result.events.some((e) => e.kind === 'GameEnded')).toBe(true);
  });

  it('Final_scoring_comes_as_events_for_the_view_adding_up_to_the_total', () => {
    const round6 = play(...concat(SOLO_START, passAndEnd(G, G, G, G, G)));
    const result = Rules.apply(playFrom(round6, { $type: 'Pass', player: G }), end(G));
    expect(result.state.finalScores).toHaveLength(1);
    const score = result.state.finalScores[0]!;
    const scored = result.events.filter((e) => e.kind === 'FinalPointsScored');

    expect(scored.reduce((sum, e) => sum + e.amount, 0)).toBe(
      score.total - score.victoryPointsBefore,
    );
    expect(
      scored.some(
        (e) => e.amount === 18 && e.source.kind === 'Network' && e.source.hexes.length > 0,
      ),
    ).toBe(true);
    // Not as VictoryPointsGained: the log and the statistics take final scoring from FinalScores.
    expect(
      result.events.some(
        (e) =>
          e.kind === 'VictoryPointsGained' &&
          (e.source?.kind === 'Coins' || e.source?.kind === 'Network'),
      ),
    ).toBe(false);
  });
});
