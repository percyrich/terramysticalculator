import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  DEFAULT_GAME_OPTIONS,
  History,
  INITIAL_GAME_STATE,
  MAPS,
  PASS_TILE_COUNT,
  Rules,
  createPiece,
  createPower,
  describeLogEntry,
  layoutHexCount,
  playerOf,
  type GameState,
  type Move,
} from '../index';
import {
  CHOOSE_CALCULATOR,
  CHOOSE_TM,
  G,
  GIANTS_START_A,
  GIANTS_START_B,
  M,
  SOLO_START,
  TEST_ROUND_TILES,
  TWO_PLAYER_START,
  W,
  WITCHES_START_A,
  WITCHES_START_B,
  build,
  choosing,
  concat,
  confirmed,
  end,
  placing,
  play,
  playFrom,
  startAt,
  toFactions,
} from './test-helpers';

// Setup, in order: game, map, round tiles, pass tiles, factions (the turn order), starting VP (mode.test.ts), Start;
// then starting dwellings and the pass tile picks.
describe('SetupTests', () => {
  // ---------- Game and factions ----------

  it('Initial_state_waits_for_the_game_to_be_chosen', () => {
    const s = INITIAL_GAME_STATE;
    expect(s.phase).toBe('ChoosingGame');
    expect(s.game).toBeNull();
    expect(s.round).toBe(0);
    expect(s.players).toEqual([]);
    expect(s.activePlayer).toBeNull();
    expect(s.map.length).toBe(layoutHexCount(s.layout));
    expect(s.hexTerrain.length).toBe(layoutHexCount(s.layout));
    for (const hex of s.map) expect(hex).toBeNull();
    expect(s.priestZones.length).toBe(CONFIG.trackCount);
    for (const zone of s.priestZones) {
      for (const slot of zone) expect(slot).toBeNull();
    }
    expect(s.chosenRoundTiles).toEqual([]);
    expect(s.passTileBank).toEqual([]);
    for (const coins of s.passTileCoins) expect(coins).toBe(0);
  });

  it('The_game_is_chosen_first_then_the_map', () => {
    expect(Rules.apply(INITIAL_GAME_STATE, { $type: 'ChooseMap', map: 'Original' }).accepted).toBe(
      false,
    );

    const s = play(CHOOSE_TM);
    expect(s.phase).toBe('ChoosingMap');
    expect(s.game).toBe('TerraMystica');
    expect(Rules.apply(s, CHOOSE_TM).accepted).toBe(false); // only once
    const addResult = Rules.apply(s, { $type: 'AddPlayer', faction: G });
    expect(addResult.issues).toHaveLength(1);
    expect(addResult.issues[0]!.message).toBe(
      'Factions are chosen once the pass tiles are confirmed.',
    );
  });

  // ---------- Map ----------

  it('Choosing_the_map_leads_to_the_round_tiles', () => {
    const s = play(CHOOSE_TM, { $type: 'ChooseMap', map: 'Original' });
    expect(s.phase).toBe('ChoosingRoundTiles');
    expect(s.chosenMap).toBe('Original');
    expect(s.hexTerrain).toEqual(MAPS.base.hexTerrain);
    expect(Rules.apply(s, { $type: 'ChooseMap', map: 'FireAndIce' }).accepted).toBe(false); // chosen: Undo to change it
  });

  it('Choosing_another_map_replaces_the_layout_and_terrain', () => {
    const s = play(CHOOSE_TM, { $type: 'ChooseMap', map: 'FireAndIce' });
    expect(s.chosenMap).toBe('FireAndIce');
    expect(s.layout).toEqual(MAPS.fireAndIce.layout);
    expect(s.hexTerrain).toEqual(MAPS.fireAndIce.hexTerrain);
    expect(s.map.length).toBe(112);
  });

  // ---------- Round tiles ----------

  function choosingRoundTiles(): GameState {
    return play(CHOOSE_TM, { $type: 'ChooseMap', map: 'Original' });
  }

  it('Round_tiles_are_numbered_in_the_order_chosen', () => {
    const result = Rules.apply(
      playFrom(choosingRoundTiles(), { $type: 'ChooseRoundTile', tile: 3 }),
      { $type: 'ChooseRoundTile', tile: 0 },
    );

    expect(result.state.chosenRoundTiles).toEqual([3, 0]);
    expect(result.events).toContainEqual({ kind: 'RoundTileChosen', tile: 0, round: 2 });
    expect(Rules.apply(result.state, { $type: 'ChooseRoundTile', tile: 3 }).accepted).toBe(false); // already chosen
  });

  it('Exactly_six_round_tiles_are_needed_to_proceed', () => {
    const five = playFrom(
      choosingRoundTiles(),
      ...[0, 1, 2, 3, 4].map((tile): Move => ({ $type: 'ChooseRoundTile', tile })),
    );
    expect(Rules.apply(five, { $type: 'ConfirmRoundTiles' }).accepted).toBe(false);

    const six = playFrom(five, { $type: 'ChooseRoundTile', tile: 8 });
    const extra = Rules.apply(six, { $type: 'ChooseRoundTile', tile: 7 });
    expect(extra.issues).toHaveLength(1);
    expect(extra.issues[0]!.message).toBe('All 6 round tiles have been chosen.');

    const proceeded = playFrom(six, { $type: 'ConfirmRoundTiles' });
    expect(proceeded.phase).toBe('ChoosingPassTiles');
    expect(proceeded.chosenRoundTiles).toEqual([0, 1, 2, 3, 4, 8]);
  });

  // ---------- Pass tiles ----------

  function choosingPassTiles(): GameState {
    return playFrom(
      choosingRoundTiles(),
      ...concat(
        TEST_ROUND_TILES.map((tile): Move => ({ $type: 'ChooseRoundTile', tile })),
        [{ $type: 'ConfirmRoundTiles' }],
      ),
    );
  }

  it('Pass_tiles_go_into_the_bank_in_the_order_chosen', () => {
    const s = playFrom(
      choosingPassTiles(),
      { $type: 'AddPassTile', tile: 7 },
      { $type: 'AddPassTile', tile: 2 },
    );
    expect(s.passTileBank).toEqual([7, 2]);
    const dup = Rules.apply(s, { $type: 'AddPassTile', tile: 2 });
    expect(dup.issues).toHaveLength(1);
    expect(dup.issues[0]!.message).toBe('That pass tile is already in the game.');
  });

  it('Five_to_eight_pass_tiles_fix_the_number_of_factions', () => {
    const four = playFrom(
      choosingPassTiles(),
      ...[0, 1, 2, 3].map((tile): Move => ({ $type: 'AddPassTile', tile })),
    );
    const confirmFour = Rules.apply(four, { $type: 'ConfirmPassTiles' });
    expect(confirmFour.issues).toHaveLength(1);
    expect(confirmFour.issues[0]!.message).toBe(
      'Choose at least 5 pass tiles (3 more than the number of factions, at least 2).',
    );

    const five = playFrom(four, { $type: 'AddPassTile', tile: 4 }, { $type: 'ConfirmPassTiles' });
    expect(five.phase).toBe('ChoosingFactions');
    expect(five.factionCount).toBe(2);

    const eight = playFrom(
      four,
      { $type: 'AddPassTile', tile: 4 },
      { $type: 'AddPassTile', tile: 5 },
      { $type: 'AddPassTile', tile: 6 },
      { $type: 'AddPassTile', tile: 7 },
    );
    const ninth = Rules.apply(eight, { $type: 'AddPassTile', tile: 8 });
    expect(ninth.issues).toHaveLength(1);
    expect(ninth.issues[0]!.message).toBe(
      'At most 8 pass tiles: at most 5 factions play, with 3 more pass tiles than factions.',
    );
    expect(playFrom(eight, { $type: 'ConfirmPassTiles' }).factionCount).toBe(5);
  });

  it('Calculator_takes_any_round_tiles_and_all_pass_tiles_or_at_least_a_two_player_game_s', () => {
    const s = play(
      CHOOSE_CALCULATOR,
      { $type: 'ChooseMap', map: 'Original' },
      { $type: 'ChooseRoundTile', tile: 0 },
      { $type: 'ConfirmRoundTiles' },
    );
    expect(s.chosenRoundTiles).toEqual([0]); // rounds 2-6 blank

    const all = playFrom(s, { $type: 'ConfirmPassTiles' });
    expect(all.passTileBank.length).toBe(PASS_TILE_COUNT);

    const three = playFrom(
      s,
      { $type: 'AddPassTile', tile: 0 },
      { $type: 'AddPassTile', tile: 1 },
      { $type: 'AddPassTile', tile: 2 },
    );
    const confirmThree = Rules.apply(three, { $type: 'ConfirmPassTiles' });
    expect(confirmThree.issues).toHaveLength(1);
    expect(confirmThree.issues[0]!.message).toBe(
      'Choose at least 5 pass tiles, or none for all of them.',
    );
    expect(
      Rules.apply(
        playFrom(three, { $type: 'AddPassTile', tile: 3 }, { $type: 'AddPassTile', tile: 4 }),
        { $type: 'ConfirmPassTiles' },
      ).accepted,
    ).toBe(true);
  });

  // ---------- Factions ----------

  it('Adding_a_faction_creates_its_player_with_a_full_dwelling_bank', () => {
    const p = playerOf(playFrom(choosing(2), { $type: 'AddPlayer', faction: M }), M);

    expect(p.faction).toBe(M);
    expect(p.coins).toBe(0);
    expect(p.workers).toBe(0);
    expect(p.shipping).toBe(1); // the Mermaids start with shipping 1
    expect(p.passTile).toBeNull();
    expect(p.priestSupply.length).toBe(CONFIG.priestsPerPlayer);
    expect(p.priestSupply[0]).toEqual(createPiece(M, 'Priest', 0)); // gained first
    expect(p.priests).toEqual([]);
    expect(p.trackSteps).toEqual([0, 2, 0, 0]); // the Mermaids start with 2 Water (no power for it)
    expect(p.dwellingBank.length).toBe(CONFIG.dwellingsPerPlayer);
    for (let i = 0; i < CONFIG.dwellingsPerPlayer; i++) {
      expect(p.dwellingBank[i]).toEqual(createPiece(M, 'Dwelling', i));
    }
  });

  it('A_faction_cannot_be_added_twice', () => {
    const before = playFrom(choosing(2), { $type: 'AddPlayer', faction: G });
    const result = Rules.apply(before, { $type: 'AddPlayer', faction: G });
    expect(result.accepted).toBe(false);
    expect(result.state).toBe(before);
  });

  it('The_pass_tiles_set_how_many_factions_are_chosen', () => {
    let two = playFrom(choosing(2), { $type: 'AddPlayer', faction: G });
    const confirmOne = Rules.apply(two, { $type: 'ConfirmFactions' });
    expect(confirmOne.issues).toHaveLength(1);
    expect(confirmOne.issues[0]!.message).toBe(
      'The pass tiles make this a 2-faction game: choose 1 more.',
    );

    two = playFrom(two, { $type: 'AddPlayer', faction: W });
    const third = Rules.apply(two, { $type: 'AddPlayer', faction: M });
    expect(third.issues).toHaveLength(1);
    expect(third.issues[0]!.message).toBe(
      'The pass tiles make this a 2-faction game, and all 2 are chosen.',
    );
    expect(Rules.apply(two, { $type: 'ConfirmFactions' }).accepted).toBe(true);

    const confirmZero = Rules.apply(choosing(2), { $type: 'ConfirmFactions' });
    expect(confirmZero.issues).toHaveLength(1);
    expect(confirmZero.issues[0]!.message).toBe('Choose at least one faction first.');

    const calcSecond = Rules.apply(
      playFrom(choosing({ ...DEFAULT_GAME_OPTIONS, calculator: true }), {
        $type: 'AddPlayer',
        faction: G,
      }),
      { $type: 'AddPlayer', faction: W },
    );
    expect(calcSecond.issues).toHaveLength(1);
    expect(calcSecond.issues[0]!.message).toBe('Calculator plays one faction.');
  });

  it('The_factions_are_the_turn_order_in_the_order_chosen', () => {
    let s = playFrom(
      choosing(3),
      { $type: 'AddPlayer', faction: M },
      { $type: 'AddPlayer', faction: G },
      { $type: 'AddPlayer', faction: W },
    );
    expect(s.turnOrder).toEqual([]);
    s = playFrom(s, { $type: 'ConfirmFactions' });
    expect(s.turnOrder).toEqual([M, G, W]);
    expect(s.phase).toBe('SettingStartingVictoryPoints');
    expect(s.activePlayer).toBeNull();
    expect(Rules.apply(s, { $type: 'AddPlayer', faction: 'Darklings' }).accepted).toBe(false); // factions final
    const turnOrder = Rules.apply(s, { $type: 'ChooseTurnOrder', faction: M });
    expect(turnOrder.issues).toHaveLength(1);
    expect(turnOrder.issues[0]!.message).toBe('Turn order is not being chosen now.');
  });

  it('Starting_resources_come_with_the_confirmed_factions', () => {
    const ch = playFrom(
      choosing(2),
      { $type: 'AddPlayer', faction: W },
      { $type: 'AddPlayer', faction: G },
    );
    expect(playerOf(ch, G).coins).toBe(0);
    const s = playFrom(ch, { $type: 'ConfirmFactions' });
    expect(playerOf(s, W).coins).toBe(CONFIG.startingCoins);
    expect(playerOf(s, G).workers).toBe(3);
    expect(playerOf(s, W).victoryPoints).toBe(CONFIG.startingVictoryPoints);
    expect(s.round).toBe(0);
  });

  it('One_faction_alone_plays_in_Calculator_with_its_starting_dwellings_next', () => {
    const s = play(...confirmed(G));
    expect(s.phase).toBe('PlacingDwellings'); // no starting VP step
    expect(s.turnOrder).toEqual([G]);
    expect(s.mode).toBe('Free');
    expect(playerOf(s, G).victoryPoints).toBe(CONFIG.startingVictoryPoints);
    expect(Rules.apply(s, { $type: 'SetMode', mode: 'Lenient' }).accepted).toBe(false);
  });

  it('The_Archivists_add_one_more_pass_tile_before_anything_else', () => {
    const fan = { ...DEFAULT_GAME_OPTIONS, landscapes: false, fanFactions: true };
    let s = playFrom(choosing(fan, 2), { $type: 'AddPlayer', faction: 'Archivists' });
    expect(playerOf(s, 'Archivists').extraBankTileOwed).toBe(true);

    const addOther = Rules.apply(s, { $type: 'AddPlayer', faction: W });
    expect(addOther.issues).toHaveLength(1);
    expect(addOther.issues[0]!.message).toBe('The Archivists add a pass tile to the bank first.');

    const confirm = Rules.apply(s, { $type: 'ConfirmFactions' });
    expect(confirm.issues).toHaveLength(1);
    expect(confirm.issues[0]!.message).toBe('The Archivists add a pass tile to the bank first.');

    const dupTile = Rules.apply(s, { $type: 'AddPassTile', tile: 9 });
    expect(dupTile.issues).toHaveLength(1);
    expect(dupTile.issues[0]!.message).toBe('That pass tile is already in the game.');

    const history = new History(INITIAL_GAME_STATE);
    for (const move of concat(toFactions(fan, 2), [
      { $type: 'AddPlayer', faction: 'Archivists' },
      { $type: 'AddPassTile', tile: 8 },
    ])) {
      expect(history.apply(move).accepted).toBe(true);
    }
    s = history.current;
    expect(playerOf(s, 'Archivists').extraBankTileOwed).toBe(false);
    expect(s.passTileBank).toEqual([0, 1, 3, 5, 9, 8]); // at the end of the bank
    expect(s.factionCount).toBe(2); // still a two-faction game
    const log = history.log();
    expect(
      describeLogEntry(log[log.length - 1]!).startsWith('Archivists add a pass tile to the bank ('),
    ).toBe(true);
    expect(Rules.apply(s, { $type: 'AddPassTile', tile: 7 }).accepted).toBe(false); // only one
    expect(
      playFrom(s, { $type: 'AddPlayer', faction: W }, { $type: 'ConfirmFactions' }).phase,
    ).toBe('SettingStartingVictoryPoints');
  });

  it('The_Archivists_owe_nothing_when_every_pass_tile_is_in', () => {
    const calculator = {
      ...DEFAULT_GAME_OPTIONS,
      calculator: true,
      landscapes: false,
      fanFactions: true,
    };
    const s = playFrom(choosing(calculator), { $type: 'AddPlayer', faction: 'Archivists' }); // none chosen: every pass tile
    expect(playerOf(s, 'Archivists').extraBankTileOwed).toBe(false);
    expect(playFrom(s, { $type: 'ConfirmFactions' }).phase).toBe('PlacingDwellings');
  });

  // ---------- Start ----------

  it('Start_is_refused_before_the_starting_VP_step', () => {
    const before = Rules.apply(playFrom(choosing(2), { $type: 'AddPlayer', faction: G }), {
      $type: 'StartGame',
    });
    expect(before.issues).toHaveLength(1);
    expect(before.issues[0]!.message).toBe('Finish the setup first.');

    const already = Rules.apply(play(...placing(W, G)), { $type: 'StartGame' });
    expect(already.issues).toHaveLength(1);
    expect(already.issues[0]!.message).toBe('The game has already started.');
  });

  // ---------- Starting dwellings ----------

  it('Start_pays_starting_coins_and_begins_snake_order_placement', () => {
    const s = play(...placing(W, G));

    expect(s.phase).toBe('PlacingDwellings');
    expect(s.placementQueue).toEqual([W, G, G, W]);
    expect(s.activePlayer).toBe(W);
    expect(playerOf(s, W).coins).toBe(CONFIG.startingCoins);
    expect(playerOf(s, G).coins).toBe(CONFIG.startingCoins);
    expect(playerOf(s, W).workers).toBe(3);
    expect(playerOf(s, G).workers).toBe(3);
    expect(s.round).toBe(0);
  });

  it('A_starting_dwelling_is_free_and_the_next_placement_follows_at_once', () => {
    const s = play(...concat(placing(W, G), [startAt(W, 0, WITCHES_START_A)]));

    expect(s.map[WITCHES_START_A]).toEqual(createPiece(W, 'Dwelling', 0));
    expect(playerOf(s, W).dwellingBank[0]).toBeNull();
    expect(playerOf(s, W).coins).toBe(CONFIG.startingCoins);
    expect(s.activePlayer).toBe(G);
    expect(s.placementQueue).toEqual([G, G, W]);
  });

  it('Starting_dwellings_must_go_on_starting_terrain', () => {
    const result = Rules.apply(play(...placing(W)), startAt(W, 0, 8)); // hex 8 is Wasteland

    expect(result.accepted).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe(
      "The Witches' starting dwellings must be placed on Forest.",
    );
  });

  it('Starting_dwellings_are_placed_in_turn_and_not_on_occupied_hexes', () => {
    let s = play(...placing(W, G));
    expect(Rules.apply(s, startAt(G, 0, GIANTS_START_A)).accepted).toBe(false); // Witches place first

    s = playFrom(s, startAt(W, 0, WITCHES_START_A));
    expect(Rules.apply(s, startAt(G, 0, WITCHES_START_A)).accepted).toBe(false); // occupied (and not Wasteland)
  });

  it('Round_moves_are_refused_while_starting_dwellings_are_placed', () => {
    const s = play(...placing(G));
    expect(Rules.apply(s, build(G, 0, 4)).accepted).toBe(false);
    expect(Rules.apply(s, { $type: 'ConvertPowerToCoin', player: G }).accepted).toBe(false);
    expect(Rules.apply(s, { $type: 'Pass', player: G }).accepted).toBe(false);
  });

  // ---------- Pass tile picks ----------

  const TWO_PLAYERS_PLACED: readonly Move[] = concat(placing(W, G), [
    startAt(W, 0, WITCHES_START_A),
    startAt(G, 0, GIANTS_START_A),
    startAt(G, 1, GIANTS_START_B),
    startAt(W, 1, WITCHES_START_B),
  ]);

  it('After_the_starting_dwellings_pass_tiles_are_picked_in_reverse_turn_order', () => {
    const s = play(...TWO_PLAYERS_PLACED);

    expect(s.phase).toBe('PickingPassTiles');
    expect(s.activePlayer).toBe(G);
    expect(s.placementQueue).toEqual([G, W]);
    expect(Rules.apply(s, { $type: 'PickPassTile', player: W, tile: 0 }).accepted).toBe(false);
    expect(Rules.apply(s, build(G, 2, 4)).accepted).toBe(false);
  });

  it('Picking_takes_the_tile_out_of_the_bank', () => {
    const s = playFrom(play(...TWO_PLAYERS_PLACED), { $type: 'PickPassTile', player: G, tile: 5 });

    expect(playerOf(s, G).passTile).toBe(5);
    expect(s.passTileBank).not.toContain(5);
    expect(s.passTileBank[3]).toBe(9); // the tiles after it close up to the left (bank 0, 1, 3, 5, 9)
    expect(s.passTileBank[s.passTileBank.length - 1]).toBeNull();
    expect(s.activePlayer).toBe(W);
    expect(Rules.apply(s, { $type: 'PickPassTile', player: W, tile: 5 }).accepted).toBe(false); // already taken
  });

  it('After_the_last_pick_coins_go_on_the_bank_and_round_one_begins_with_income', () => {
    const s = play(...TWO_PLAYER_START);

    expect(s.phase).toBe('Playing');
    expect(s.round).toBe(1);
    expect(s.activePlayer).toBe(W);
    expect(s.actionTaken).toBe(false);
    expect(s.placementQueue).toEqual([]);
    expect(s.passTileCoins[0]).toBe(1); // left in the bank
    expect(s.passTileCoins[9]).toBe(0); // picked by the Giants
    expect(playerOf(s, W).coins).toBe(15); // 15 starting; no coin income yet
    expect(playerOf(s, G).coins).toBe(15);
    expect(playerOf(s, W).workers).toBe(7); // 3 starting + 1 base + 1 under each of two emptied slots + 1 (pass tile 3)
    expect(playerOf(s, G).workers).toBe(6); // 3 starting + 1 base + 2
    expect(playerOf(s, G).power).toEqual(createPower(2, 10, 0)); // 5/7/0, and pass tile 9: 3 power
  });

  it('A_solo_player_places_both_starting_dwellings', () => {
    const s = play(...SOLO_START);
    expect(s.round).toBe(1);
    expect(s.map[GIANTS_START_A]?.owner).toBe(G);
    expect(s.map[GIANTS_START_B]?.owner).toBe(G);
    expect(playerOf(s, G).coins).toBe(15);
    expect(playerOf(s, G).workers).toBe(6);
  });

  it('Picking_is_only_for_after_the_starting_dwellings', () => {
    expect(
      Rules.apply(play(...SOLO_START), { $type: 'PickPassTile', player: G, tile: 0 }).accepted,
    ).toBe(false);
  });

  it('Game_moves_are_refused_before_round_one', () => {
    const ch = play(...confirmed(G, W));
    expect(Rules.apply(ch, build(G, 0, 0)).accepted).toBe(false);
    expect(Rules.apply(ch, startAt(G, 0, GIANTS_START_A)).accepted).toBe(false);
    expect(Rules.apply(ch, { $type: 'ConvertPowerToCoin', player: G }).accepted).toBe(false);
    expect(Rules.apply(ch, { $type: 'Pass', player: G }).accepted).toBe(false);
    expect(Rules.apply(ch, end(G)).accepted).toBe(false);
  });
});
