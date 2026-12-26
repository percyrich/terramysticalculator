import { describe, expect, it } from 'vitest';
import {
  Rules,
  createCost,
  createIncome,
  createPiece,
  playerIncome,
  playerOf,
  upgradesOf,
  type Move,
} from '../index';
import {
  G,
  W,
  concat,
  end,
  passAndEnd,
  picks,
  placing,
  play,
  startAt,
  upgradeTo,
} from './test-helpers';

// Temples, strongholds and sanctuaries, all built by upgrading.
describe('BuildingTests', () => {
  const TRADING_POST_SETUP: readonly Move[] = concat(
    placing(W, G),
    [startAt(W, 0, 31), startAt(G, 0, 43), startAt(G, 1, 5), startAt(W, 1, 9)],
    picks(W, G),
    passAndEnd(W),
  );

  // From TradingPostTests.Setup: the Giants upgrade 43 (next to the Witches' 31) to a trading post;
  // the Witches take the 1 power offered (free, so automatically). So does each upgrade of 43 below.
  // The Witches have passed, so it is the Giants' turn again, with 12 coins and 4 workers.
  // Giants' bank slots now empty: dwelling slot 0, nothing else.
  const TRADING_POST_BUILT: readonly Move[] = concat(TRADING_POST_SETUP, [
    upgradeTo(G, 'TradingPost', 0, 43),
    end(G),
  ]);

  // Then a temple on 43, with favor 1 (Fire +2: Fire 1 to 3, 1 power). Giants to act, with 7 coins and 2 workers.
  const TEMPLE_BUILT: readonly Move[] = concat(TRADING_POST_BUILT, [
    upgradeTo(G, 'Temple', 0, 43),
    { $type: 'TakeFavor', player: G, favor: 1 },
    end(G),
  ]);

  it('A_trading_post_upgrades_to_a_temple', () => {
    const result = Rules.apply(play(...TRADING_POST_BUILT), upgradeTo(G, 'Temple', 0, 43));

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(s.map[43]).toEqual(createPiece(G, 'Temple', 0));
    expect(playerOf(s, G).templeBank[0]).toBeNull();
    // The trading post goes back to the only empty slot of its bank.
    expect(playerOf(s, G).tradingPostBank[0]).toEqual(createPiece(G, 'TradingPost', 0));
    expect(result.events).toContainEqual({
      kind: 'BuildingReturned',
      building: createPiece(G, 'TradingPost', 0),
      fromHex: 43,
      toSlot: 0,
    });
  });

  it('A_temple_costs_five_coins_and_two_workers_anywhere', () => {
    const before = play(...TRADING_POST_BUILT);
    expect(Rules.upgradeCost(before, 'Temple', G, 43)).toEqual(createCost(5, 2));
    expect(Rules.upgradeCost(before, 'Temple', G, 5)).toEqual(createCost(5, 2)); // no opponent nearby: no surcharge

    const s = Rules.apply(before, upgradeTo(G, 'Temple', 0, 43)).state;
    expect(playerOf(s, G).coins).toBe(7);
    expect(playerOf(s, G).workers).toBe(2);
  });

  it('A_trading_post_upgrades_to_a_stronghold_for_six_coins_and_four_workers', () => {
    const s = Rules.apply(play(...TRADING_POST_BUILT), upgradeTo(G, 'Stronghold', 0, 43)).state;

    expect(s.map[43]).toEqual(createPiece(G, 'Stronghold', 0));
    expect(playerOf(s, G).strongholdBank[0]).toBeNull();
    expect(playerOf(s, G).coins).toBe(6);
    expect(playerOf(s, G).workers).toBe(0);
  });

  it('A_temple_gives_a_priest_and_the_Giants_stronghold_four_power', () => {
    // Base 1 worker; dwelling slot 0 empty: 1 worker; pass tile: 3 power. The trading post is back in its bank.
    const withTemple = Rules.apply(
      play(...TRADING_POST_BUILT),
      upgradeTo(G, 'Temple', 0, 43),
    ).state;
    expect(playerIncome(playerOf(withTemple, G))).toEqual(createIncome(0, 2, 1, 3));

    const withStronghold = Rules.apply(
      play(...TRADING_POST_BUILT),
      upgradeTo(G, 'Stronghold', 0, 43),
    ).state;
    expect(playerIncome(playerOf(withStronghold, G))).toEqual(createIncome(0, 2, 0, 7));
  });

  it('A_temple_upgrades_to_a_sanctuary', () => {
    const result = Rules.apply(play(...TEMPLE_BUILT), upgradeTo(G, 'Sanctuary', 0, 43));

    expect(result.accepted).toBe(true);
    const s = result.state;
    expect(s.map[43]).toEqual(createPiece(G, 'Sanctuary', 0));
    expect(playerOf(s, G).templeBank[0]).toEqual(createPiece(G, 'Temple', 0));
    expect(playerOf(s, G).coins).toBe(1);
    expect(playerOf(s, G).workers).toBe(-2);
    // The temple's priest slot is covered again; the sanctuary's slot gives a priest instead.
    expect(playerIncome(playerOf(s, G))).toEqual(createIncome(0, 2, 1, 3));
  });

  it('Each_upgrade_needs_the_building_below_it', () => {
    const s = play(...TRADING_POST_BUILT);
    const temple = Rules.apply(s, upgradeTo(G, 'Temple', 0, 5));
    expect(temple.issues).toHaveLength(1);
    expect(temple.issues[0]!.message).toBe('Only a trading post can be upgraded to a temple.');

    const sanctuary = Rules.apply(s, upgradeTo(G, 'Sanctuary', 0, 43));
    expect(sanctuary.issues).toHaveLength(1);
    expect(sanctuary.issues[0]!.message).toBe('Only a temple can be upgraded to a sanctuary.');

    const stronghold = Rules.apply(s, upgradeTo(G, 'Stronghold', 0, 4));
    expect(stronghold.issues).toHaveLength(1);
    expect(stronghold.issues[0]!.message).toBe('There is no trading post there to upgrade.');
  });

  it('A_dwelling_is_not_built_by_upgrading', () => {
    const result = Rules.apply(play(...TRADING_POST_BUILT), upgradeTo(G, 'Dwelling', 0, 43));
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe(
      'Only trading posts, temples, strongholds and sanctuaries are built by upgrading.',
    );
  });

  it('The_only_stronghold_cannot_be_built_twice', () => {
    const s = play(
      ...concat(TRADING_POST_BUILT, [
        upgradeTo(G, 'Stronghold', 0, 43),
        end(G),
        upgradeTo(G, 'TradingPost', 0, 5),
        end(G),
      ]),
    );
    const result = Rules.apply(s, upgradeTo(G, 'Stronghold', 0, 5));
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe('That stronghold has already been built.');
  });

  it('Temples_and_sanctuaries_earn_favours_strongholds_do_not', () => {
    const temple = Rules.apply(play(...TRADING_POST_BUILT), upgradeTo(G, 'Temple', 0, 43)).state;
    expect(playerOf(temple, G).favorsOwed).toBe(1);

    const stronghold = Rules.apply(
      play(...TRADING_POST_BUILT),
      upgradeTo(G, 'Stronghold', 0, 43),
    ).state;
    expect(playerOf(stronghold, G).favorsOwed).toBe(0);

    const sanctuary = Rules.apply(play(...TEMPLE_BUILT), upgradeTo(G, 'Sanctuary', 0, 43)).state;
    expect(playerOf(sanctuary, G).favorsOwed).toBe(1);
  });

  it('A_temple_is_offered_exactly_your_trading_posts', () => {
    const s = play(...TRADING_POST_BUILT);
    const temple = createPiece(G, 'Temple', 0);
    const options = Rules.legalDestinations(s, temple);

    expect(options.destinations).toHaveLength(1);
    expect(options.destinations[0]).toEqual({ kind: 'Hex', hex: 43 });
    expect(Rules.moveTo(s, temple, { kind: 'Hex', hex: 43 })).toEqual({
      $type: 'UpgradeBuilding',
      building: temple,
      hex: 43,
    });
  });

  it('A_trading_post_has_two_upgrades', () => {
    expect(upgradesOf('TradingPost')).toEqual(['Temple', 'Stronghold']);
    expect(upgradesOf('Temple')).toEqual(['Sanctuary']);
    expect(upgradesOf('Sanctuary')).toEqual([]);
  });
});
