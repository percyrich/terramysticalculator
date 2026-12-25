import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_OPTIONS,
  KEY_TILES,
  KEY_TILE_COUNT,
  PASS_TILE_COUNT,
  ROUND_TILE_COUNT,
  Rules,
  createGameOptions,
  createPiece,
  gameOptionsOf,
  playerOf,
  spadesPending,
  withPlayer,
  type Faction,
  type GameOptions,
  type GameState,
} from '../index';
import {
  CHOOSE_TM,
  G,
  M,
  THREE_PLAYER_START,
  TWO_PLAYER_START,
  W,
  choosing,
  concat,
  end,
  passKeeping,
  play,
  playFrom,
} from './test-helpers';

// What a game includes (GameOptions, chosen with ChooseGame), and free actions only outside an action.
describe('GameOptionsTests', () => {
  // THREE_PLAYER_START (Witches, Giants, Mermaids) with these options.
  function threePlayersWith(options: GameOptions): GameState {
    return play(
      ...concat(
        [{ $type: 'ChooseGame', game: 'TerraMystica', options }],
        THREE_PLAYER_START.slice(1),
      ),
    );
  }

  function rich(s: GameState, f: Faction): GameState {
    return withPlayer(s, {
      ...playerOf(s, f),
      coins: 30,
      workers: 30,
      priests: [createPiece(f, 'Priest', 6)],
    });
  }

  it('Everything_is_in_the_game_unless_left_out', () => {
    const s = play(CHOOSE_TM);
    expect(gameOptionsOf(s)).toEqual(DEFAULT_GAME_OPTIONS);
    for (const stack of s.keyBank) {
      expect(stack.length).toBeGreaterThan(0);
    }
  });

  it.each([true, false])(
    'Without_variable_turn_order_the_first_to_pass_starts_and_the_others_follow_round_the_table (variable=%s)',
    (variable) => {
      let s = threePlayersWith(createGameOptions({ variableTurnOrder: variable }));
      expect(s.turnOrder).toEqual([W, G, M]);
      s = rich(rich(s, W), M);
      // The Giants pass first, then the Witches, then the Mermaids.
      s = playFrom(
        s,
        { $type: 'UpgradeSpades', player: W },
        end(W),
        passKeeping(G),
        end(G),
        { $type: 'UpgradeSpades', player: M },
        end(M),
        passKeeping(W),
        end(W),
        passKeeping(M),
        end(M),
      );
      expect(s.round).toBe(2);
      expect(s.turnOrder).toEqual(variable ? [G, W, M] : [G, M, W]);
      expect(s.activePlayer).toBe(s.turnOrder[0]);
    },
  );

  it('Without_the_mini_expansion_its_key_tokens_round_tile_and_pass_tile_are_left_out', () => {
    const s = play({
      $type: 'ChooseGame',
      game: 'TerraMystica',
      options: createGameOptions({ miniExpansion: false, calculator: true }),
    });
    for (let id = 0; id < KEY_TILE_COUNT; id++) {
      expect(s.keyBank[id]!.length).toBe(KEY_TILES[id]!.miniExpansion ? 0 : KEY_TILES[id]!.copies);
    }
    expect(KEY_TILES.filter((token) => token.miniExpansion).length).toBe(3);

    let tiles = playFrom(s, { $type: 'ChooseMap', map: 'Original' });
    const badRound = Rules.apply(tiles, { $type: 'ChooseRoundTile', tile: ROUND_TILE_COUNT - 1 });
    expect(badRound.issues).toHaveLength(1);
    expect(badRound.issues[0]!.message).toBe(
      'That round tile is from the mini-expansion, which is not in this game.',
    );

    tiles = playFrom(
      tiles,
      { $type: 'ChooseRoundTile', tile: 0 },
      { $type: 'ChooseRoundTile', tile: 1 },
      { $type: 'ChooseRoundTile', tile: 2 },
      { $type: 'ChooseRoundTile', tile: 3 },
      { $type: 'ChooseRoundTile', tile: 4 },
      { $type: 'ChooseRoundTile', tile: 5 },
      { $type: 'ConfirmRoundTiles' },
    );
    const badPass = Rules.apply(tiles, { $type: 'AddPassTile', tile: PASS_TILE_COUNT - 1 });
    expect(badPass.issues).toHaveLength(1);
    expect(badPass.issues[0]!.message).toBe(
      'That pass tile is from the mini-expansion, which is not in this game.',
    );
    expect(Rules.apply(tiles, { $type: 'AddPassTile', tile: 0 }).accepted).toBe(true);
    expect(playFrom(tiles, { $type: 'ConfirmPassTiles' }).passTileBank.length).toBe(
      PASS_TILE_COUNT - 1,
    ); // none chosen: every one but its own
  });

  it('Without_Fire_and_Ice_its_factions_cannot_be_chosen', () => {
    const s = choosing(createGameOptions({ fireAndIce: false }), 2);
    const ice = Rules.apply(s, { $type: 'AddPlayer', faction: 'IceMaidens' });
    expect(ice.issues).toHaveLength(1);
    expect(ice.issues[0]!.message).toBe(
      'The Ice Maidens are from Fire & Ice, which is not in this game.',
    );
    expect(Rules.apply(s, { $type: 'AddPlayer', faction: W }).accepted).toBe(true);
  });

  it('Free_actions_wait_until_the_action_is_finished', () => {
    // The Witches turn 10 (Lake) into Forest: the dwelling may follow, so the action isn't finished yet.
    const transformed = playFrom(play(...TWO_PLAYER_START), {
      $type: 'TransformTerrain',
      player: W,
      hex: 10,
      to: 'Forest',
    });
    expect(spadesPending(transformed)).toBe(true);
    const burnRes = Rules.apply(transformed, { $type: 'BurnPower', player: W });
    expect(burnRes.issues).toHaveLength(1);
    expect(burnRes.issues[0]!.message).toBe(
      'The Witches must finish spending their free spades first (or press Done).',
    );
    expect(Rules.apply(transformed, { $type: 'ConvertWorkerToCoin', player: W }).accepted).toBe(
      false,
    );

    const done = playFrom(transformed, { $type: 'FinishSpades', player: W });
    expect(Rules.apply(done, { $type: 'BurnPower', player: W }).accepted).toBe(true);
    expect(Rules.apply(play(...TWO_PLAYER_START), { $type: 'BurnPower', player: W }).accepted).toBe(
      true,
    ); // before the action too
  });
});
