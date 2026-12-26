import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  Rules,
  createCost,
  createPiece,
  factionSpadesNeeded,
  playerOf,
  playerWorkersPerSpade,
  spadesBetween,
  spadesPending,
  withPlayer,
} from '../index';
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
  playFrom,
  ruled,
} from './test-helpers';

// The usual spades: the Witches (TWO_PLAYER_START: on 9 and 60, 15 coins, 7 workers, to act first). Next to 9:
// 10 Lake (1 spade to Forest), 21 Swamp (2), 8 Plains (3). Wheel: Wasteland, Desert, Plains, Swamp, Lake, Forest, Mountain.
// The Giants (solo, on 5 and 112, 15 coins, 6 workers): every transform takes 2 spades. Next to 5: 4 Desert, 6 Plains, 17 Swamp.
describe('TransformTests', () => {
  it('The_wheel_counts_steps_either_way_round', () => {
    expect(spadesBetween('Wasteland', 'Mountain')).toBe(1); // wraps round
    expect(spadesBetween('Plains', 'Forest')).toBe(3);
    expect(spadesBetween('Wasteland', 'Swamp')).toBe(3);
    expect(spadesBetween('Desert', 'Desert')).toBe(0);
    expect(spadesBetween('River', 'Plains')).toBeNull();
  });

  it('Transforming_costs_three_workers_per_spade_and_uses_the_action', () => {
    const result = Rules.apply(play(...TWO_PLAYER_START), {
      $type: 'TransformTerrain',
      player: W,
      hex: 10,
      to: 'Forest',
    });

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(s.hexTerrain[10]).toBe('Forest');
    expect(s.map[10]).toBeNull(); // nothing built
    expect(playerOf(s, W).coins).toBe(15);
    expect(playerOf(s, W).workers).toBe(4); // 7 - 1 spade
    expect(s.actionTaken).toBe(true);
    expect(s.activePlayer).toBe(W); // turn continues until End turn
  });

  it('A_hex_can_be_transformed_into_any_basic_terrain', () => {
    const result = Rules.apply(play(...TWO_PLAYER_START), {
      $type: 'TransformTerrain',
      player: W,
      hex: 10,
      to: 'Wasteland',
    }); // Lake -> Wasteland: 3 spades

    expect(result.accepted).toBe(true);
    expect(result.state.hexTerrain[10]).toBe('Wasteland');
    expect(playerOf(result.state, W).workers).toBe(-2);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.severity).toBe('Warning'); // debt
  });

  it('The_Giants_always_need_two_spades', () => {
    expect(factionSpadesNeeded(G, 'Desert', 'Wasteland')).toBe(2);
    expect(factionSpadesNeeded(G, 'Swamp', 'Mountain')).toBe(2);
    expect(factionSpadesNeeded(G, 'Desert', 'Desert')).toBe(0);
    expect(factionSpadesNeeded(W, 'Desert', 'Wasteland')).toBe(1);

    const nextDoor = Rules.apply(play(...SOLO_START), {
      $type: 'TransformTerrain',
      player: G,
      hex: 4,
      to: 'Wasteland',
    }); // 1 step round the wheel
    expect(playerOf(nextDoor.state, G).workers).toBe(0); // 6 - 2 spades
    const farAway = Rules.apply(play(...SOLO_START), {
      $type: 'TransformTerrain',
      player: G,
      hex: 4,
      to: 'Lake',
    }); // 3 steps round the wheel
    expect(playerOf(farAway.state, G).workers).toBe(0);
    expect(farAway.issues).toEqual([]);
  });

  it('After_transforming_the_same_turn_cannot_build_elsewhere', () => {
    const s = ruled(
      play(
        ...concat(SOLO_START, [{ $type: 'TransformTerrain', player: G, hex: 4, to: 'Wasteland' }]),
      ),
    );
    expect(Rules.apply(s, build(G, 2, 4)).accepted).toBe(false); // a second action
    expect(
      Rules.apply(playFrom(s, { $type: 'FinishSpades', player: G }), build(G, 2, 4)).accepted,
    ).toBe(false); // nor after giving up the dwelling
  });

  it('Transforming_to_home_terrain_offers_a_dwelling_there', () => {
    const s = Rules.apply(play(...TWO_PLAYER_START), {
      $type: 'TransformTerrain',
      player: W,
      hex: 10,
      to: 'Forest',
    }).state; // Lake: 1 spade
    expect(spadesPending(s)).toBe(true);
    expect(Rules.spadedBuildTargets(s, W)).toEqual([10]);
    expect(Rules.apply(s, end(W)).accepted).toBe(false); // build, or Done, first

    const dwelling = createPiece(W, 'Dwelling', 2);
    const move = Rules.moveTo(s, dwelling, { kind: 'Hex', hex: 10 });
    expect(move).toEqual({ $type: 'BuildOnSpadedHex', dwelling, hex: 10 });
    expect(Rules.legalDestinations(s, dwelling).destinations).toContainEqual({
      kind: 'Hex',
      hex: 10,
    });
    const built = Rules.apply(s, move);
    expect(built.accepted).toBe(true);
    expect(built.state.map[10]).toEqual(dwelling);
    expect(playerOf(built.state, W).coins).toBe(13); // 15 - dwelling 2
    expect(playerOf(built.state, W).workers).toBe(3); // 7 - 1 spade (3) - dwelling 1
    expect(spadesPending(built.state)).toBe(false);
    expect(Rules.apply(built.state, end(W)).accepted).toBe(true);

    const declined = playFrom(s, { $type: 'FinishSpades', player: W });
    expect(spadesPending(declined)).toBe(false);
    expect(declined.map[10]).toBeNull();
    expect(Rules.apply(declined, end(W)).accepted).toBe(true);

    const otherTerrain = Rules.apply(play(...TWO_PLAYER_START), {
      $type: 'TransformTerrain',
      player: W,
      hex: 10,
      to: 'Mountain',
    }).state;
    expect(spadesPending(otherTerrain)).toBe(false); // not home terrain: nothing to build
  });

  // Home terrain dug away (to score spades, or to get in someone's way): nothing can be built there after.
  it('Home_terrain_can_be_transformed_into_another_and_offers_no_dwelling', () => {
    let start = play(...TWO_PLAYER_START);
    const nextTerrain = [...start.hexTerrain];
    nextTerrain[10] = 'Forest';
    start = { ...start, hexTerrain: nextTerrain };
    expect(Rules.transformChoices(start, W, 10).some((choice) => choice.to === 'Lake')).toBe(true);
    expect(Rules.transformChoices(start, W, 10).some((choice) => choice.to === 'Forest')).toBe(
      false,
    );

    const dug = Rules.apply(start, { $type: 'TransformTerrain', player: W, hex: 10, to: 'Lake' });
    expect(dug.accepted).toBe(true);
    expect(dug.state.hexTerrain[10]).toBe('Lake');
    expect(playerOf(dug.state, W).workers).toBe(4); // 7 - 1 spade
    expect(spadesPending(dug.state)).toBe(false);
    expect(
      Rules.apply(dug.state, {
        $type: 'BuildOnSpadedHex',
        dwelling: createPiece(W, 'Dwelling', 2),
        hex: 10,
      }).accepted,
    ).toBe(false);
  });

  it('A_hex_cannot_be_transformed_into_what_it_already_is', () => {
    const result = Rules.apply(play(...SOLO_START), {
      $type: 'TransformTerrain',
      player: G,
      hex: 4,
      to: 'Desert',
    });
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe('That hex is already Desert.');
  });

  it('Transform_targets_follow_the_same_hex_rules_as_building', () => {
    const s = play(...SOLO_START);
    expect(
      Rules.apply(s, { $type: 'TransformTerrain', player: G, hex: 0, to: 'Wasteland' }).accepted,
    ).toBe(false); // out of range
    expect(
      Rules.apply(s, { $type: 'TransformTerrain', player: G, hex: 18, to: 'Wasteland' }).accepted,
    ).toBe(false); // river
    expect(
      Rules.apply(s, {
        $type: 'TransformTerrain',
        player: G,
        hex: GIANTS_START_A,
        to: 'Desert',
      }).accepted,
    ).toBe(false); // occupied
  });

  it('Costs_count_spades_to_home_terrain', () => {
    const s = play(...TWO_PLAYER_START);
    expect(Rules.buildCost(s, W, 10)).toEqual(createCost(2, 4)); // Lake: 1 spade + dwelling
    expect(Rules.buildCost(s, W, 8)).toEqual(createCost(2, 7)); // Wasteland: 2 spades + dwelling
    expect(Rules.transformCost(s, W, 21, 'Forest')).toEqual(createCost(0, 6)); // Swamp: 2 spades

    const giants = play(...SOLO_START);
    expect(Rules.buildCost(giants, G, 4)).toEqual(createCost(2, 7)); // 2 spades, as always
    expect(Rules.buildCost(giants, G, 17)).toEqual(createCost(2, 7));
  });

  // ---------- Spade upgrades ----------

  it('Upgrading_spades_costs_a_priest_two_workers_five_coins_and_scores_six', () => {
    const s = playCharged(SOLO_START, getPriest(G));
    const result = Rules.apply(s, { $type: 'UpgradeSpades', player: G });

    expect(result.accepted).toBe(true);
    const after = playerOf(result.state, G);
    expect(after.spadeUpgrades).toBe(1);
    expect(playerWorkersPerSpade(after)).toBe(2);
    expect(after.coins).toBe(10);
    expect(after.workers).toBe(4);
    expect(after.victoryPoints).toBe(26);
    expect(after.priests).toEqual([]);
    expect(after.priestSupply.length).toBe(CONFIG.priestsPerPlayer); // the priest is back in the supply
    expect(result.state.actionTaken).toBe(true);
    expect(Rules.buildCost(result.state, G, 4)).toEqual(createCost(2, 5)); // cheaper spades from now on: 2 x 2 + 1
  });

  it('Spades_can_be_upgraded_twice', () => {
    const s = play(...SOLO_START);
    const once = withPlayer(s, { ...playerOf(s, G), spadeUpgrades: 1 });
    expect(
      playerWorkersPerSpade(
        playerOf(Rules.apply(once, { $type: 'UpgradeSpades', player: G }).state, G),
      ),
    ).toBe(1);

    const twice = withPlayer(s, { ...playerOf(s, G), spadeUpgrades: 2 });
    const third = Rules.apply(twice, { $type: 'UpgradeSpades', player: G });
    expect(third.issues).toHaveLength(1);
    expect(third.issues[0]!.message).toBe('The Giants cannot upgrade their spades any further.');
  });

  it('Without_a_ready_priest_an_upgrade_still_happens_and_the_priest_is_owed', () => {
    const result = Rules.apply(play(...SOLO_START), { $type: 'UpgradeSpades', player: G });

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).spadeUpgrades).toBe(1);
    expect(playerOf(result.state, G).priestDebt).toBe(1);
    expect(
      result.issues.some(
        (issue) => issue.severity === 'Warning' && issue.message.includes('1 priest'),
      ),
    ).toBe(true);
  });
});
