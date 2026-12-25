import { describe, expect, it } from 'vitest';
import {
  EndGame,
  FinalScoring,
  INITIAL_GAME_STATE,
  MAPS,
  Rules,
  createGameOptions,
  createPiece,
  playerOf,
  scorePreviewCultPoints,
  withPlayer,
  type GameState,
  type PieceKind,
} from '../index';
import { G, SOLO_START, TWO_PLAYER_START, W, play } from './test-helpers';

// Fire & Ice's final scoring tiles (FinalScoring), on the base map with the solo Giants (shipping 0: only touching
// buildings are connected). Base map rows: 0–12, 13–24 (shifted), 25–37, 38–49 (shifted), 50–62, ...
// Row 4 starts S P W L (50–53); 27 and 29 are land with river 28 between them; 0 and 1 are on the top edge.
describe('FinalScoringTests', () => {
  let pieceNumber = 60; // piece numbers for buildings put down by the tests (only IDs)

  // The solo Giants with nothing on the map but these buildings.
  function withBuildings(...buildings: readonly (readonly [number, PieceKind])[]): GameState {
    const s = play(...SOLO_START);
    const map = Array.from(
      { length: s.map.length },
      () => null as ReturnType<typeof createPiece> | null,
    );
    for (const [hex, kind] of buildings) {
      map[hex] = createPiece(G, kind, pieceNumber++);
    }
    return { ...s, map };
  }

  function shipping(s: GameState, level: number): GameState {
    return withPlayer(s, { ...playerOf(s, G), shipping: level });
  }

  it.each<[number, number, number]>([
    [0, 12, 12], // along the top row
    [0, 50, 4], // four rows straight down
    [0, 13, 1], // touching
    [50, 53, 3],
  ])('Distances_are_as_the_crow_flies (%i -> %i = %i)', (a, b, expected) => {
    expect(FinalScoring.distance(MAPS.base.layout, a, b)).toBe(expected);
  });

  it('Only_hexes_touching_the_outside_are_on_the_edge', () => {
    const edge = FinalScoring.outerEdge(MAPS.base.layout);
    expect(edge.has(0)).toBe(true);
    expect(edge.has(50)).toBe(true);
    expect(edge.has(51)).toBe(false);
  });

  it('Stronghold_to_sanctuary_counts_only_when_both_are_built_and_connected', () => {
    const joined = withBuildings([50, 'Stronghold'], [51, 'Dwelling'], [52, 'Sanctuary']);
    expect(FinalScoring.value(joined, G, 'StrongholdSanctuary')).toBe(2);

    const apart = withBuildings([50, 'Stronghold'], [52, 'Sanctuary']);
    expect(FinalScoring.value(apart, G, 'StrongholdSanctuary')).toBe(0);

    const noSanctuary = withBuildings([50, 'Stronghold'], [51, 'Dwelling']);
    expect(FinalScoring.value(noSanctuary, G, 'StrongholdSanctuary')).toBe(0);
  });

  it('Distance_is_the_longest_between_two_connected_buildings', () => {
    const s = withBuildings(
      [50, 'Dwelling'],
      [51, 'Dwelling'],
      [52, 'Dwelling'],
      [53, 'Dwelling'],
      [12, 'Dwelling'],
    ); // 12 is far away but on its own
    expect(FinalScoring.value(s, G, 'Distance')).toBe(3);
    expect(FinalScoring.value(withBuildings([12, 'Dwelling']), G, 'Distance')).toBe(0);
  });

  it('Clusters_count_neighbourhoods_joined_by_shipping', () => {
    const s = withBuildings([27, 'Dwelling'], [29, 'Dwelling']);
    expect(FinalScoring.value(s, G, 'Clusters')).toBe(1); // not connected: one each
    expect(FinalScoring.value(shipping(s, 1), G, 'Clusters')).toBe(2); // across river 28
  });

  it('A_key_on_a_river_hex_joins_the_clusters_on_either_side', () => {
    const s = shipping(withBuildings([27, 'Dwelling'], [29, 'Dwelling']), 1); // two clusters across river 28
    const keyed: GameState = {
      ...s,
      placedKeys: [...s.placedKeys, { tile: s.keyBank[0]![0]!, owner: G, hex: 28 }],
    }; // a river town's key
    expect(FinalScoring.value(keyed, G, 'Clusters')).toBe(1);
  });

  it('Edges_count_the_connected_buildings_on_the_edge', () => {
    const s = withBuildings([0, 'Dwelling'], [1, 'Dwelling'], [51, 'Dwelling']);
    expect(FinalScoring.value(s, G, 'Edges')).toBe(2);
    expect(FinalScoring.value(withBuildings([51, 'Dwelling']), G, 'Edges')).toBe(0);
  });

  it('A_final_scoring_tile_needs_fire_and_ice', () => {
    const refused = Rules.apply(INITIAL_GAME_STATE, {
      $type: 'ChooseGame',
      game: 'TerraMystica',
      options: createGameOptions({ fireAndIce: false, finalScoring: 'Edges' }),
    });
    expect(refused.accepted).toBe(false);
    expect(
      Rules.apply(INITIAL_GAME_STATE, {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: createGameOptions({ finalScoring: 'Edges' }),
      }).accepted,
    ).toBe(true);
  });

  it('The_chosen_tile_scores_like_the_network_and_a_value_of_zero_scores_nothing', () => {
    let s = play(...TWO_PLAYER_START); // each faction's two starting dwellings are apart
    const map = [...s.map];
    map[4] = createPiece(G, 'Dwelling', 2); // Giants: 4 and 5, distance 1
    s = { ...s, map, chosenOptions: createGameOptions({ finalScoring: 'Distance' }) };

    const finished = EndGame.finish(s, []);
    const giants = finished.finalScores.find((score) => score.faction === G)!;
    const witches = finished.finalScores.find((score) => score.faction === W)!;

    expect(giants.tile).toBe('Distance');
    expect(giants.tileValue).toBe(1);
    expect(giants.tilePoints).toBe(18);
    expect(witches.tileValue).toBe(0);
    expect(witches.tilePoints).toBe(0); // second, but a value of 0 scores nothing
  });

  it('The_preview_gives_what_final_scoring_would_give_now', () => {
    let s = play(...TWO_PLAYER_START);
    const map = [...s.map];
    map[4] = createPiece(G, 'Dwelling', 2); // Giants: a network of 2, the Witches 1
    s = { ...s, map, chosenOptions: createGameOptions({ finalScoring: 'Distance' }) };

    const previews = EndGame.preview(s);
    const giants = previews.find((preview) => preview.faction === G)!;
    const witches = previews.find((preview) => preview.faction === W)!;
    expect([giants.network, giants.networkPoints, giants.tileValue, giants.tilePoints]).toEqual([
      2, 18, 1, 18,
    ]);
    expect([witches.network, witches.networkPoints, witches.tileValue, witches.tilePoints]).toEqual(
      [1, 12, 0, 0],
    );

    const finished = EndGame.finish(s, []);
    for (const score of finished.finalScores) {
      const preview = previews.find((p) => p.faction === score.faction)!;
      expect(scorePreviewCultPoints(preview)).toBe(score.trackPoints.reduce((a, b) => a + b, 0));
      expect([preview.network, preview.networkPoints]).toEqual([
        score.network,
        score.networkPoints,
      ]);
      expect([preview.tileValue, preview.tilePoints]).toEqual([score.tileValue, score.tilePoints]);
    }
  });
});
