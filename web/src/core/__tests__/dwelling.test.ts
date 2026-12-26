import { describe, expect, it } from 'vitest';
import { Rules, createPiece, layoutHexCount, playerOf, withPlayer } from '../index';
import {
  G,
  GIANTS_START_A,
  SOLO_START,
  TWO_PLAYER_START,
  W,
  build,
  concat,
  end,
  getPriest,
  play,
  playCharged,
  ruled,
} from './test-helpers';

// Mostly solo Giants (dwellings on 5 and 112, 15 coins, 6 workers, round 1). Hex 4 (Desert) is next to hex 5.
// The Giants need 2 spades (6 workers) for any transform.
describe('DwellingTests', () => {
  it('Building_on_other_terrain_transforms_it_and_costs_both', () => {
    // The Witches (7 workers) build on 10, a Lake next to their 9: 1 spade to Forest.
    const result = Rules.apply(play(...TWO_PLAYER_START), build(W, 2, 10));

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(s.hexTerrain[10]).toBe('Forest');
    expect(s.map[10]).toEqual(createPiece(W, 'Dwelling', 2));
    expect(playerOf(s, W).dwellingBank[2]).toBeNull();
    expect(playerOf(s, W).coins).toBe(13); // 15 - dwelling 2
    expect(playerOf(s, W).workers).toBe(3); // 7 - 1 spade (3 workers) - dwelling 1
    expect(result.events).toContainEqual({
      kind: 'TerrainTransformed',
      hex: 10,
      from: 'Lake',
      to: 'Forest',
    });
  });

  it('Building_does_not_end_the_turn', () => {
    const s = play(...concat(TWO_PLAYER_START, [build(W, 2, 8)])); // 8 is Wasteland, next to 9
    expect(s.activePlayer).toBe(W);
    expect(s.actionTaken).toBe(true);
  });

  it('Building_on_home_terrain_costs_only_the_dwelling', () => {
    // Round 1: transform hex 4 to Wasteland (2 spades: no workers left), give up building, end turn. Then build there.
    const s = play(
      ...concat(SOLO_START, [
        { $type: 'TransformTerrain', player: G, hex: 4, to: 'Wasteland' },
        { $type: 'FinishSpades', player: G },
        end(G),
      ]),
    );
    const result = Rules.apply(s, build(G, 2, 4));

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).coins).toBe(13); // 15 - dwelling 2
    expect(playerOf(result.state, G).workers).toBe(-1); // 0 - dwelling 1
    expect(result.events.some((e) => e.kind === 'TerrainTransformed')).toBe(false);
  });

  it('Only_one_action_per_turn', () => {
    const s = ruled(play(...concat(SOLO_START, [build(G, 2, 4)])));
    const result = Rules.apply(s, build(G, 3, 6));

    expect(result.accepted).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toContain('already taken their action');
  });

  it('Out_of_range_hexes_are_refused', () => {
    const result = Rules.apply(play(...SOLO_START), build(G, 2, 0));
    expect(result.accepted).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message.startsWith('That hex is out of range')).toBe(true);
  });

  it('Rivers_cannot_be_built_on', () => {
    expect(Rules.apply(play(...SOLO_START), build(G, 2, 18)).accepted).toBe(false);
  });

  it('Occupied_hexes_are_refused', () => {
    const result = Rules.apply(play(...SOLO_START), build(G, 2, GIANTS_START_A));
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe('That hex is already occupied.');
  });

  it('Only_the_leftmost_dwelling_can_be_built', () => {
    expect(Rules.apply(play(...SOLO_START), build(G, 3, 4)).accepted).toBe(false);
  });

  it('A_built_dwelling_cannot_be_built_again', () => {
    expect(Rules.apply(play(...SOLO_START), build(G, 0, 4)).accepted).toBe(false);
  });

  it('Building_out_of_turn_is_refused', () => {
    const start = play(...TWO_PLAYER_START);
    const result = Rules.apply(start, build(G, 2, 4));
    expect(result.accepted).toBe(false);
    expect(result.state).toBe(start);
  });

  it('Hexes_off_the_map_are_refused', () => {
    const s = play(...SOLO_START);
    expect(Rules.apply(s, build(G, 2, -1)).accepted).toBe(false);
    expect(Rules.apply(s, build(G, 2, layoutHexCount(s.layout))).accepted).toBe(false);
  });

  it('Building_without_enough_coins_is_allowed_with_a_debt_warning', () => {
    // 1 coin; a dwelling costs 2.
    const s = play(...SOLO_START);
    const result = Rules.apply(withPlayer(s, { ...playerOf(s, G), coins: 1 }), build(G, 2, 4));

    expect(result.accepted).toBe(true);
    expect(result.issues).toHaveLength(1);
    const warning = result.issues[0]!;
    expect(warning.severity).toBe('Warning');
    expect(warning.message).toBe('The Giants are in debt: -1 coins, -1 workers.'); // 6 - 2 spades - 1
  });

  it('A_priest_cannot_be_built_as_a_dwelling', () => {
    const s = playCharged(SOLO_START, getPriest(G));
    expect(
      Rules.apply(s, {
        $type: 'BuildDwelling',
        dwelling: createPiece(G, 'Priest', 0),
        hex: 4,
      }).accepted,
    ).toBe(false);
  });
});
