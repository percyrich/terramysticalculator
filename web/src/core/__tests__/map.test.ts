import { describe, expect, it } from 'vitest';
import {
  CUSTOM_SHAPE_RULE,
  MAPS,
  MapFile,
  PREMADE_MAPS,
  Rules,
  TERRAIN_WHEEL,
  customLayout,
  customLayoutFromTwelveTop,
  customShapeOf,
  describeMove,
  layoutHexCount,
  layoutIndexOf,
  layoutIsShifted,
  layoutNeighbors,
  layoutRowCount,
  mapById,
  mapFromRows,
  mapRows,
  mapShortfall,
  parseMap,
  type GameState,
  type MapId,
  type Terrain,
} from '../index';
import { CHOOSE_TM, play, playFrom } from './test-helpers';

describe('MapTests', () => {
  const BASE = MAPS.base.layout;

  it('Base_map_has_nine_alternating_rows', () => {
    expect(BASE.rowLengths).toEqual([13, 12, 13, 12, 13, 12, 13, 12, 13]);
    expect(layoutHexCount(BASE)).toBe(113);
    expect(MAPS.base.hexTerrain.length).toBe(113);
  });

  it('Letters_become_terrain', () => {
    const terrain = MAPS.base.hexTerrain;
    expect(terrain[0]).toBe('Plains');
    expect(terrain[5]).toBe('Wasteland');
    expect(terrain[18]).toBe('River');
    expect(terrain[112]).toBe('Wasteland');
  });

  it.each<[number, readonly number[]]>([
    [0, [1, 13]], // top-left corner
    [5, [4, 6, 17, 18]], // top row
    [18, [5, 6, 17, 19, 30, 31]], // a shifted (short) row: six neighbors
    [31, [18, 19, 30, 32, 43, 44]], // a long row in the middle
  ])('Neighbours_on_the_base_map (hex %i)', (hex, expected) => {
    expect([...layoutNeighbors(BASE, hex)].sort((a, b) => a - b)).toEqual(
      [...expected].sort((a, b) => a - b),
    );
  });

  it('Neighbours_are_mutual', () => {
    const hexCount = layoutHexCount(BASE);
    for (let hex = 0; hex < hexCount; hex++) {
      for (const neighbor of layoutNeighbors(BASE, hex)) {
        expect(layoutNeighbors(BASE, neighbor)).toContain(hex);
      }
    }
  });

  it('A_map_may_start_with_a_short_row', () => {
    const layout = parseMap('PP', 'PPP', 'PP').layout;
    expect(layoutIsShifted(layout, 0)).toBe(true);
    expect(layoutIsShifted(layout, 1)).toBe(false);
    // Hex 0 (short row, shifted right) touches hex 1 beside it and hexes 2 and 3 below it.
    expect([...layoutNeighbors(layout, 0)].sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });

  // ---------- The other maps ----------

  it.each(PREMADE_MAPS)('Every_map_has_nine_alternating_rows (%s)', (id) => {
    const map = mapById(id);
    const layout = map.layout;
    expect(layoutRowCount(layout)).toBe(9);
    expect(map.hexTerrain.length).toBe(layoutHexCount(layout));
    for (let row = 1; row < layoutRowCount(layout); row++) {
      expect(Math.abs(layout.rowLengths[row]! - layout.rowLengths[row - 1]!)).toBe(1);
    }
    for (const length of layout.rowLengths) {
      expect(length).toBeGreaterThanOrEqual(12);
      expect(length).toBeLessThanOrEqual(13);
    }
  });

  it.each(PREMADE_MAPS)('Every_map_has_neighbours_that_are_mutual (%s)', (id) => {
    const layout = mapById(id).layout;
    const hexCount = layoutHexCount(layout);
    for (let hex = 0; hex < hexCount; hex++) {
      for (const neighbor of layoutNeighbors(layout, hex)) {
        expect(layoutNeighbors(layout, neighbor)).toContain(hex);
      }
    }
  });

  it.each<MapId>(['Original', 'OriginalV2', 'FireAndIce', 'Lakes', 'Archipelago'])(
    'Balanced_maps_have_eleven_hexes_of_each_land_terrain (%s)',
    (id) => {
      const terrain = mapById(id).hexTerrain;
      const lands: readonly Terrain[] = [
        'Plains',
        'Swamp',
        'Lake',
        'Forest',
        'Mountain',
        'Wasteland',
        'Desert',
      ];
      for (const land of lands) {
        expect(terrain.filter((t) => t === land).length).toBe(11);
      }
    },
  );

  it.each<MapId>(['FireAndIce', 'Lakes'])(
    'Fire_and_Ice_and_Lakes_start_with_a_short_row (%s)',
    (id) => {
      const layout = mapById(id).layout;
      expect(layout.rowLengths).toEqual([12, 13, 12, 13, 12, 13, 12, 13, 12]);
      expect(layoutHexCount(layout)).toBe(112);
      expect(layoutIsShifted(layout, 0)).toBe(true);
      expect(layoutIsShifted(layout, 1)).toBe(false);
      // Hex 0 sits half a hex right of hex 12 (the start of the long row below), so it touches 12 and 13.
      expect([...layoutNeighbors(layout, 0)].sort((a, b) => a - b)).toEqual([1, 12, 13]);
      // Hex 24 (end of row 1, a long row) touches only hex 11 above (row 0 has no 13th hex) and 36 below.
      expect([...layoutNeighbors(layout, 24)].sort((a, b) => a - b)).toEqual([11, 23, 36]);
    },
  );

  it('Original_V2_keeps_the_original_rivers', () => {
    const original = MAPS.base.hexTerrain;
    const v2 = MAPS.originalV2.hexTerrain;
    expect(MAPS.originalV2.layout).toEqual(MAPS.base.layout);
    for (let hex = 0; hex < original.length; hex++) {
      expect(v2[hex] === 'River').toBe(original[hex] === 'River');
    }
  });

  it('Lakes_terrain_matches_its_labels', () => {
    const map = MAPS.lakes;
    const at = (row: number, column: number) => layoutIndexOf(map.layout, row, column);
    expect(map.hexTerrain[at(0, 0)]).toBe('Mountain'); // A1
    expect(map.hexTerrain[at(0, 8)]).toBe('River'); // A9
    expect(map.hexTerrain[at(0, 11)]).toBe('Lake'); // A12
    expect(map.hexTerrain[at(1, 12)]).toBe('Swamp'); // B13
    expect(map.hexTerrain[at(8, 11)]).toBe('Swamp'); // I12
  });

  // ---------- Custom maps ----------

  // A custom map: the first three hexes of each row after the first seven hold one terrain each (rows B to H: 3 of
  // each of the seven), the rest river.
  function customRows(twelveTop: boolean, perTerrain = 3): string {
    const layout = customLayoutFromTwelveTop(twelveTop);
    const terrain: Terrain[] = Array.from({ length: layoutHexCount(layout) }, () => 'River');
    for (let t = 0; t < TERRAIN_WHEEL.length; t++) {
      for (let i = 0; i < perTerrain; i++) {
        terrain[layoutIndexOf(layout, t + 1, i)] = TERRAIN_WHEEL[t]!;
      }
    }
    return mapRows(layout, terrain);
  }

  function atTheMap(): GameState {
    return play(CHOOSE_TM);
  }

  it('Custom_layouts_alternate_thirteen_and_twelve', () => {
    expect(customLayoutFromTwelveTop(false)).toEqual(MAPS.base.layout);
    expect(customLayoutFromTwelveTop(true)).toEqual(MAPS.fireAndIce.layout);
    expect(layoutHexCount(customLayoutFromTwelveTop(true))).toBe(112);
  });

  it('The_fourteen_top_layout_has_ten_rows_of_fourteen_and_thirteen_and_can_be_chosen', () => {
    const layout = customLayout('FourteenTop');
    expect(layoutRowCount(layout)).toBe(10);
    expect(layout.rowLengths).toEqual([14, 13, 14, 13, 14, 13, 14, 13, 14, 13]);
    expect(layoutHexCount(layout)).toBe(135);
    expect(customShapeOf(layout)).toBe('FourteenTop');

    // Every terrain three times over, the rest river.
    const terrain: Terrain[] = Array.from({ length: layoutHexCount(layout) }, (_, hex) =>
      hex < 21 ? TERRAIN_WHEEL[Math.trunc(hex / 3)]! : 'River',
    );
    const chosen = Rules.apply(atTheMap(), {
      $type: 'ChooseCustomMap',
      rows: mapRows(layout, terrain),
    });
    expect(chosen.accepted).toBe(true);
    expect(chosen.state.layout).toEqual(layout);
  });

  it('A_map_written_as_rows_reads_back_the_same', () => {
    const rows = mapRows(MAPS.base.layout, MAPS.base.hexTerrain);
    expect(rows.startsWith('PMFLDWPSWFLWS/DRRPSRRDSRRD/')).toBe(true);
    expect(mapFromRows(rows)).toEqual(MAPS.base);
    expect(mapFromRows('PMX/RR')).toBeNull();
    expect(mapFromRows('PM//RR')).toBeNull();
  });

  it('A_custom_map_is_chosen_from_its_rows', () => {
    const rows = customRows(true);
    const s = playFrom(atTheMap(), { $type: 'ChooseCustomMap', rows });
    expect(s.phase).toBe('ChoosingRoundTiles');
    expect(s.chosenMap).toBe('Custom');
    expect(s.layout).toEqual(customLayoutFromTwelveTop(true));
    expect(s.hexTerrain).toEqual(mapFromRows(rows)!.hexTerrain);
    expect(s.map.length).toBe(112);
    expect(describeMove(atTheMap(), { $type: 'ChooseCustomMap', rows }, [], s)).toBe(
      'Map: custom (12-top)',
    );
  });

  it('A_custom_map_needs_three_hexes_of_every_terrain_and_its_usual_shape', () => {
    const s = atTheMap();
    expect(mapShortfall(mapFromRows(customRows(false))!.hexTerrain)).toEqual([]);
    const two = Rules.apply(s, { $type: 'ChooseCustomMap', rows: customRows(false, 2) });
    expect(two.accepted).toBe(false);
    expect(two.issues).toHaveLength(1);
    expect(two.issues[0]!.message).toBe(
      'Every terrain needs at least 3 hexes: 1 more Wasteland, 1 more Desert, 1 more Plains, 1 more Swamp, 1 more Lake, 1 more Forest, 1 more Mountain.',
    );
    expect(
      Rules.apply(s, { $type: 'ChooseCustomMap', rows: 'WWWDDDPPPSSSLLLFFFMMM' }).accepted,
    ).toBe(false); // one row
    expect(
      Rules.apply(s, {
        $type: 'ChooseCustomMap',
        rows: customRows(false).replaceAll('R', 'I'),
      }).accepted,
    ).toBe(false); // ice
    expect(Rules.apply(s, { $type: 'ChooseMap', map: 'Custom' }).accepted).toBe(false);
  });

  it('A_custom_map_file_reads_back_the_same_and_refuses_anything_else', () => {
    const map = mapFromRows(customRows(true, 1))!; // unfinished maps save too
    const json = MapFile.toJson(map.layout, map.hexTerrain);
    expect(json).toContain('"Format": "tmmap"');
    const loaded = MapFile.fromJson(json);
    expect(loaded.error).toBeNull();
    expect(loaded.twelveTop).toBe(true);
    expect(loaded.map).toEqual(map);

    expect(MapFile.fromJson('{ "Format": "tmcalc", "Version": 1 }').error).toBe(
      'Not a Terra Mystica Calculator map.',
    );
    expect(MapFile.fromJson('not json').error?.startsWith('Not a readable map')).toBe(true);
    expect(MapFile.fromJson('{ "Format": "tmmap", "Version": 1, "Rows": [ "RRR" ] }').error).toBe(
      CUSTOM_SHAPE_RULE,
    );
    expect(
      MapFile.fromJson(
        MapFile.toJson(
          map.layout,
          map.hexTerrain.map((t) => (t === 'River' ? 'Ice' : t)),
        ),
      ).error,
    ).toBe('A custom map has river and the seven terrains of the wheel only.');
  });

  it('At_the_board_s_edge_a_bridge_needs_only_the_river_hex_on_the_board', () => {
    // The Fire & Ice map's B13–D13 (hexes 24 and 49): between them river C12 and, off the board, nothing. BGA allows
    // a bridge there.
    const s = play(CHOOSE_TM, { $type: 'ChooseMap', map: 'FireAndIce' });
    expect(Rules.bridgeEdges(s)).toContainEqual({ hexA: 24, hexB: 49 });
  });
});
