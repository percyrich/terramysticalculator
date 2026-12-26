import { describe, expect, it } from 'vitest';
import {
  Rules,
  TRACK_INDEX,
  createIncome,
  createPiece,
  currentRoundTile,
  playerOf,
  withPlayer,
  type Faction,
  type GameState,
  type Move,
  type Track,
} from '../index';
import {
  G,
  GIANTS_START_A,
  GIANTS_START_B,
  W,
  WITCHES_START_A,
  WITCHES_START_B,
  build,
  charged,
  concat,
  end,
  getPriest,
  passAndEnd,
  passKeeping,
  picks,
  place,
  placing,
  placingWith,
  play,
  playFrom,
  startAt,
  upgradeTo,
} from './test-helpers';

// Solo Giants on 5 and 112 with pass tile 9 (3 power), and the round tiles given. Round 1 has begun:
// 15 coins, 6 workers, 20 VP. Hex 4 (Desert) is next to 5. The Giants always need 2 spades.
// Solo Witches on 9 and 60 with pass tile 3 (1 worker, 3 power): 15 coins, 7 workers, 20 VP. Next to 9:
// 10 Lake (1 spade to Forest), 21 Swamp (2), 8 Plains (3).
describe('RoundTileTests', () => {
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

  function soloWith(...roundTiles: number[]): Move[] {
    return concat(
      placingWith([G], roundTiles),
      [startAt(G, 0, GIANTS_START_A), startAt(G, 1, GIANTS_START_B)],
      [{ $type: 'PickPassTile', player: G, tile: 9 }],
    );
  }

  function witchesWith(...roundTiles: number[]): Move[] {
    return concat(
      placingWith([W], roundTiles),
      [startAt(W, 0, WITCHES_START_A), startAt(W, 1, WITCHES_START_B)],
      [{ $type: 'PickPassTile', player: W, tile: 3 }],
    );
  }

  function withSteps(s: GameState, track: Track, steps: number, f: Faction = G): GameState {
    const next = [...playerOf(s, f).trackSteps];
    next[TRACK_INDEX[track]] = steps;
    return withPlayer(s, { ...playerOf(s, f), trackSteps: next });
  }

  // ---------- During the round ----------

  it('A_dwelling_tile_scores_each_dwelling_built', () => {
    const s = Rules.apply(play(...soloWith(1, 0, 2, 3, 4, 6)), build(G, 2, 4)).state;
    expect(playerOf(s, G).victoryPoints).toBe(22);

    const otherTile = Rules.apply(play(...soloWith(0, 1, 2, 3, 4, 6)), build(G, 2, 4)).state;
    expect(playerOf(otherTile, G).victoryPoints).toBe(20);
  });

  it('A_spade_tile_scores_every_spade', () => {
    const oneSpade = Rules.apply(play(...witchesWith(4, 0, 1, 2, 3, 6)), {
      $type: 'TransformTerrain',
      player: W,
      hex: 10,
      to: 'Forest',
    }).state;
    expect(playerOf(oneSpade, W).victoryPoints).toBe(22);

    const threeSpades = Rules.apply(play(...witchesWith(4, 0, 1, 2, 3, 6)), {
      $type: 'TransformTerrain',
      player: W,
      hex: 8,
      to: 'Forest',
    }).state; // Wasteland: 2 spades
    expect(playerOf(threeSpades, W).victoryPoints).toBe(24);

    const builtThere = Rules.apply(play(...witchesWith(4, 0, 1, 2, 3, 6)), build(W, 2, 10)).state; // Lake: 1 spade too
    expect(playerOf(builtThere, W).victoryPoints).toBe(22);
  });

  it('The_Giants_score_two_spades_for_every_transform', () => {
    const nextDoor = Rules.apply(play(...soloWith(4, 0, 1, 2, 3, 6)), {
      $type: 'TransformTerrain',
      player: G,
      hex: 4,
      to: 'Wasteland',
    }).state;
    expect(playerOf(nextDoor, G).victoryPoints).toBe(24);

    const farAway = Rules.apply(play(...soloWith(4, 0, 1, 2, 3, 6)), {
      $type: 'TransformTerrain',
      player: G,
      hex: 17,
      to: 'Wasteland',
    }).state; // Swamp
    expect(playerOf(farAway, G).victoryPoints).toBe(24);
  });

  it('A_stronghold_tile_scores_the_stronghold', () => {
    // TRADING_POST_SETUP uses TEST_ROUND_TILES: round 1 is tile 0 (5 VP per stronghold or sanctuary).
    const s = Rules.apply(play(...TRADING_POST_BUILT), upgradeTo(G, 'Stronghold', 0, 43)).state;
    expect(playerOf(s, G).victoryPoints).toBe(25);
  });

  // ---------- End of the round ----------

  it('Track_positions_are_rewarded_at_the_end_of_the_round', () => {
    // Tile 0: 1 worker for every 2 Fire. 5 Fire: 2 workers. Then round 2's income adds 3 more.
    const s = withSteps(play(...soloWith(0, 1, 2, 3, 4, 6)), 'Fire', 5);
    const result = Rules.apply(playFrom(s, passKeeping(G)), end(G));

    expect(result.events).toContainEqual({
      kind: 'RoundEndRewardReceived',
      faction: G,
      income: createIncome(0, 2, 0, 0),
      spades: 0,
    });
    expect(result.state.round).toBe(2);
    expect(playerOf(result.state, G).workers).toBe(11);
    expect(Rules.roundEndIncome(s, G)).toEqual(createIncome(0, 2, 0, 0)); // foreseen during the round (the panel's income)
  });

  it('Priests_on_the_tracks_earn_coins_on_tile_eight', () => {
    let s = charged(play(...soloWith(8, 0, 1, 2, 3, 4)));
    s = playFrom(s, getPriest(G), place(G, 0, 'Fire', 0), end(G), passKeeping(G));
    const result = Rules.apply(s, end(G));

    expect(result.events).toContainEqual({
      kind: 'RoundEndRewardReceived',
      faction: G,
      income: createIncome(2, 0, 0, 0),
      spades: 0,
    });
  });

  it('Round_end_spades_are_spent_before_the_next_round', () => {
    // Tile 3: 1 spade for every 4 Water. 8 Water: 2 spades.
    let s = withSteps(play(...witchesWith(3, 0, 1, 2, 4, 6)), 'Water', 8, W);
    s = playFrom(s, passKeeping(W), end(W));

    expect(s.phase).toBe('RoundEndSpades');
    expect(s.activePlayer).toBe(W);
    expect(playerOf(s, W).spadesOwed).toBe(2);
    expect(s.round).toBe(1);
    expect(Rules.apply(s, build(W, 2, 10)).accepted).toBe(false);

    s = playFrom(s, { $type: 'SpendSpades', player: W, hex: 10, to: 'Forest' });
    expect(s.hexTerrain[10]).toBe('Forest');
    expect(playerOf(s, W).spadesOwed).toBe(1);
    expect(s.phase).toBe('RoundEndSpades');
    expect(
      Rules.apply(s, {
        $type: 'BuildOnSpadedHex',
        dwelling: createPiece(W, 'Dwelling', 2),
        hex: 10,
      }).accepted,
    ).toBe(false); // no building

    s = playFrom(s, { $type: 'FinishSpades', player: W }); // the last spade is given up
    expect(s.phase).toBe('Playing');
    expect(s.round).toBe(2);
    expect(playerOf(s, W).spadesOwed).toBe(0);
  });

  it('Round_end_spades_are_free_cannot_be_topped_up_and_need_a_hex_in_range', () => {
    let s = withSteps(play(...witchesWith(3, 0, 1, 2, 4, 6)), 'Water', 4, W); // 1 spade
    s = playFrom(s, passKeeping(W), end(W));
    const coins = playerOf(s, W).coins;
    const workers = playerOf(s, W).workers;

    const outOfRange = Rules.apply(s, { $type: 'SpendSpades', player: W, hex: 0, to: 'Desert' });
    expect(outOfRange.issues).toHaveLength(1);
    expect(outOfRange.issues[0]!.message.startsWith('That hex is out of range')).toBe(true);

    const tooMany = Rules.apply(s, { $type: 'SpendSpades', player: W, hex: 8, to: 'Forest' });
    expect(tooMany.issues).toHaveLength(1);
    expect(tooMany.issues[0]!.message.startsWith('That needs 2 spades')).toBe(true);

    const result = Rules.apply(s, { $type: 'SpendSpades', player: W, hex: 10, to: 'Forest' });
    expect(result.state.round).toBe(2); // the only spade: round 2 begins
    expect(playerOf(result.state, W).coins).toBe(coins); // nothing paid, and no coin income
    expect(playerOf(result.state, W).workers).toBe(workers + 4); // round 2's income only (1 base, 2 slots, 1 from tile 3)
  });

  it('Round_end_spades_do_not_score_the_round_tile', () => {
    // Tile 3 gives a spade; round 1's tile is then swapped for tile 4 (2 VP per spade) to check
    // that "during the round" scoring is off between rounds. (No real tile does both.)
    let s = withSteps(play(...witchesWith(3, 0, 1, 2, 4, 6)), 'Water', 4, W);
    s = playFrom(s, passKeeping(W), end(W));
    const roundTiles = [...s.chosenRoundTiles];
    roundTiles[0] = 4;
    s = { ...s, chosenRoundTiles: roundTiles };

    expect(currentRoundTile(s)).toBeNull();
    const result = Rules.apply(s, { $type: 'SpendSpades', player: W, hex: 10, to: 'Forest' });
    expect(playerOf(result.state, W).victoryPoints).toBe(20);
  });

  it('The_Giants_lose_an_odd_round_end_spade_at_once', () => {
    const one = withSteps(play(...soloWith(3, 0, 1, 2, 4, 6)), 'Water', 4); // 1 spade: useless to the Giants
    const result = Rules.apply(playFrom(one, passKeeping(G)), end(G));
    expect(result.state.phase).toBe('Playing');
    expect(result.state.round).toBe(2);
    expect(
      result.issues.some(
        (issue) =>
          issue.message === 'The Giants need 2 spades for every transform, so 1 spade is lost.',
      ),
    ).toBe(true);
    expect(result.events).toContainEqual({ kind: 'SpadesForfeited', faction: G, count: 1 });

    const three = withSteps(play(...soloWith(3, 0, 1, 2, 4, 6)), 'Water', 9); // 2 spades (9 / 4): kept
    const kept = playFrom(three, passKeeping(G), end(G));
    expect(kept.phase).toBe('RoundEndSpades');
    expect(playerOf(kept, G).spadesOwed).toBe(2);
  });

  it('The_last_round_gives_no_reward', () => {
    const round6 = withSteps(
      play(...concat(soloWith(1, 2, 4, 6, 8, 0), passAndEnd(G, G, G, G, G))),
      'Fire',
      10,
    );
    const result = Rules.apply(playFrom(round6, { $type: 'Pass', player: G }), end(G));

    expect(result.state.phase).toBe('Finished');
    expect(result.events.some((e) => e.kind === 'RoundEndRewardReceived')).toBe(false);
  });
});
