import { describe, expect, it } from 'vitest';
import {
  Rules,
  createIncome,
  playerBonusActions,
  playerIncome,
  playerOf,
  type BonusActionId,
} from '../index';
import {
  G,
  GIANTS_START_A,
  GIANTS_START_B,
  SOLO_START,
  TEST_ROUND_TILES,
  TWO_PLAYER_START,
  W,
  WITCHES_START_A,
  WITCHES_START_B,
  concat,
  end,
  passAndEnd,
  passKeeping,
  placing,
  placingWith,
  play,
  playFrom,
  startAt,
} from './test-helpers';

// From TWO_PLAYER_START: Witches hold tile 3, Giants tile 9. Every other tile is in the bank, in the slot
// with its own number, with 1 coin on it. The Witches act first, with 15 coins.
describe('PassTileTests', () => {
  it('The_pass_tile_adds_its_income', () => {
    // Base 1 worker, 2 workers (two emptied dwelling slots), tile 9: 3 power.
    expect(playerIncome(playerOf(play(...TWO_PLAYER_START), G))).toEqual(createIncome(0, 3, 0, 3));
  });

  it('Passing_swaps_tiles_and_takes_the_coins', () => {
    const result = Rules.apply(play(...TWO_PLAYER_START), {
      $type: 'Pass',
      player: W,
      passTile: 0,
    });

    expect(result.accepted).toBe(true);
    expect(result.issues).toEqual([]);
    const s = result.state;
    expect(playerOf(s, W).passTile).toBe(0);
    expect(playerOf(s, W).coins).toBe(16); // the coin lying on tile 0
    // Bank before: 0, 1, 5 (of 0, 1, 3, 5, 9: 9 and 3 picked). Tile 0 goes, the rest close up, and 3 goes back at the end.
    expect(s.passTileBank).toEqual([1, 5, 3, null, null]);
    expect(s.passTileCoins[0]).toBe(0);
    expect(result.events).toContainEqual({
      kind: 'PassTileTaken',
      faction: W,
      tile: 0,
      fromSlot: 0,
      coins: 1,
    });
  });

  it('After_passing_a_new_tile_is_picked_before_the_turn_ends', () => {
    const passed = Rules.apply(play(...TWO_PLAYER_START), { $type: 'Pass', player: W });
    expect(passed.issues).toEqual([]);
    expect(playerOf(passed.state, W).passTileOwed).toBe(true);
    const endRes = Rules.apply(passed.state, end(W));
    expect(endRes.issues).toHaveLength(1);
    expect(endRes.issues[0]!.message).toBe(
      'The Witches must pick a new pass tile from the bank first.',
    );

    // Picking the tile is part of passing: no conversion before it, only after.
    const burnRes = Rules.apply(passed.state, { $type: 'BurnPower', player: W });
    expect(burnRes.issues).toHaveLength(1);
    expect(burnRes.issues[0]!.message).toBe(
      'The Witches must pick a new pass tile from the bank first.',
    );

    const picked = playFrom(
      passed.state,
      { $type: 'PickPassTile', player: W, tile: 0 },
      { $type: 'BurnPower', player: W },
    );
    expect(playerOf(picked, W).passTile).toBe(0);
    expect(playerOf(picked, W).passTileOwed).toBe(false);
    expect(playerOf(picked, W).coins).toBe(16);
    expect(Rules.apply(picked, end(W)).accepted).toBe(true);
  });

  it('A_new_tile_can_only_be_picked_after_passing', () => {
    expect(
      Rules.apply(play(...TWO_PLAYER_START), { $type: 'PickPassTile', player: W, tile: 0 })
        .accepted,
    ).toBe(false);
  });

  it('Keeping_the_tile_is_a_calculator_shortcut_with_a_warning', () => {
    const result = Rules.apply(play(...TWO_PLAYER_START), passKeeping(W));

    expect(result.accepted).toBe(true);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.severity).toBe('Note');
    expect(playerOf(result.state, W).passTile).toBe(3);
    expect(playerOf(result.state, W).passTileOwed).toBe(false);
  });

  it('Only_a_tile_in_the_bank_can_be_taken', () => {
    const result = Rules.apply(play(...TWO_PLAYER_START), {
      $type: 'Pass',
      player: W,
      passTile: 9,
    }); // the Giants hold it
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe('That pass tile is not in the bank.');
  });

  it('The_tile_given_up_scores_when_passing', () => {
    // The Witches pick tile 7 (1 VP per dwelling) and have 2 dwellings. Pass tiles 0, 3, 5, 7, 9 in this game.
    const placed = concat(placingWith([W, G], TEST_ROUND_TILES, [0, 3, 5, 7, 9]), [
      startAt(W, 0, WITCHES_START_A),
      startAt(G, 0, GIANTS_START_A),
      startAt(G, 1, GIANTS_START_B),
      startAt(W, 1, WITCHES_START_B),
    ]);
    const s = play(
      ...concat(placed, [
        { $type: 'PickPassTile', player: G, tile: 5 },
        { $type: 'PickPassTile', player: W, tile: 7 },
      ]),
    );
    const result = Rules.apply(s, { $type: 'Pass', player: W, passTile: 0 });

    expect(playerOf(result.state, W).victoryPoints).toBe(22);
    // One point from each dwelling, scored by the tile.
    const gained = result.events.filter((e) => e.kind === 'VictoryPointsGained');
    expect(gained.map((e) => e.newTotal)).toEqual([21, 22]);
    for (const e of gained) {
      expect(e.source).toEqual({ kind: 'PassTile', id: 7 });
    }
    const triggerHexes = new Set(
      gained
        .map((e) => e.trigger)
        .filter((t): t is { readonly kind: 'OnHex'; readonly hex: number } => t?.kind === 'OnHex')
        .map((t) => t.hex),
    );
    expect(triggerHexes.size).toBe(2);
  });

  it('Tiles_left_in_the_bank_gain_a_coin_at_the_end_of_the_round', () => {
    const s = play(
      ...concat(TWO_PLAYER_START, [
        { $type: 'Pass', player: W, passTile: 0 },
        end(W),
        { $type: 'Pass', player: G, passTile: 1 },
        end(G),
      ]),
    );

    expect(s.round).toBe(2);
    expect(s.passTileCoins[5]).toBe(2); // 1 after the setup pick, 1 after round 1
    expect(s.passTileCoins[3]).toBe(1); // returned by the Witches during round 1
    expect(s.passTileCoins[0]).toBe(0); // held by the Witches
  });

  it('The_new_tile_pays_its_income_the_next_round', () => {
    // Witches: 15 coins + 1 on tile 0 = 16. Round 2 income: tile 0's 6 more.
    const s = play(
      ...concat(TWO_PLAYER_START, [
        { $type: 'Pass', player: W, passTile: 0 },
        end(W),
        { $type: 'Pass', player: G, passTile: 1 },
        end(G),
      ]),
    );
    expect(playerOf(s, W).coins).toBe(22);
  });

  it('In_the_last_round_no_tile_is_taken', () => {
    const round6 = play(...concat(SOLO_START, passAndEnd(G, G, G, G, G)));
    expect(round6.round).toBe(6);

    const takingTile = Rules.apply(round6, { $type: 'Pass', player: G, passTile: 0 });
    expect(takingTile.issues).toHaveLength(1);
    expect(takingTile.issues[0]!.message).toBe('No pass tiles are taken in the last round.');

    const result = Rules.apply(round6, { $type: 'Pass', player: G });
    expect(result.accepted).toBe(true);
    expect(result.issues).toEqual([]);

    // The tile held goes back to the bank (after scoring), and none is owed.
    const held = playerOf(round6, G).passTile!;
    expect(playerOf(result.state, G).passTile).toBeNull();
    expect(playerOf(result.state, G).passTileOwed).toBe(false);
    expect(result.state.passTileBank).toContain(held);
    expect(result.state.passTileBank.length).toBe(round6.passTileBank.length);
    expect(result.events.some((e) => e.kind === 'PassTileReturned' && e.tile === held)).toBe(true);
  });

  it('Pass_tile_one_gives_a_free_spade', () => {
    let s = play(
      ...concat(
        placing(G),
        [startAt(G, 0, GIANTS_START_A), startAt(G, 1, GIANTS_START_B)],
        [{ $type: 'PickPassTile', player: G, tile: 1 }],
      ),
    );
    expect(playerBonusActions(playerOf(s, G))).toEqual([
      { source: 'PassTile', action: 'OneSpade' },
    ]);

    s = playFrom(s, { $type: 'BonusSpades', player: G, source: 'PassTile' });
    expect(playerOf(s, G).spadesOwed).toBe(1);
    expect(s.actionTaken).toBe(true);
  });

  it('A_pass_tile_can_unlock_a_bonus_action', () => {
    const s = play(
      ...concat(
        placing(G),
        [startAt(G, 0, GIANTS_START_A), startAt(G, 1, GIANTS_START_B)],
        [{ $type: 'PickPassTile', player: G, tile: 8 }],
      ),
    ); // 4 coins, bonus action: cult step

    const fromTile: BonusActionId = { source: 'PassTile', action: 'CultStep' };
    expect(playerBonusActions(playerOf(s, G))).toEqual([fromTile]);
    expect(
      Rules.apply(s, {
        $type: 'BonusCultStep',
        player: G,
        source: 'PassTile',
        track: 'Fire',
      }).accepted,
    ).toBe(true);
    expect(
      Rules.apply(s, {
        $type: 'BonusCultStep',
        player: G,
        source: 'Favor',
        track: 'Fire',
      }).accepted,
    ).toBe(false); // no such favor
  });
});
