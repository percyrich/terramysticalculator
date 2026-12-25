import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  createIncome,
  createPlayerState,
  factionBaseIncome,
  factionSanctuarySlotIncome,
  factionStrongholdSlotIncome,
  factionTempleSlotIncome,
  playerIncome,
  playerOf,
  type Faction,
} from '../index';
import { G, SOLO_START, build, concat, end, passAndEnd, play } from './test-helpers';

describe('IncomeTests', () => {
  // Worker income: 1 from the faction board, plus 1 under every emptied dwelling slot except the last.
  // The Swarmlings' board gives 2; the Engineers' gives none, their third and sixth slots nothing, but their last 1.
  it.each<[Faction, readonly number[]]>([
    ['Giants', [1, 2, 3, 4, 5, 6, 7, 8, 8]],
    ['Mermaids', [1, 2, 3, 4, 5, 6, 7, 8, 8]],
    ['Swarmlings', [2, 3, 4, 5, 6, 7, 8, 9, 9]],
    ['Engineers', [0, 1, 2, 2, 3, 4, 4, 5, 6]],
  ])('Worker_income_after_building_each_dwelling (%s)', (faction, expectedAfterBuilds) => {
    let player = createPlayerState(faction);
    for (let built = 0; built <= CONFIG.dwellingsPerPlayer; built++) {
      const income = playerIncome(player);
      expect(income.workers).toBe(expectedAfterBuilds[built]);
      expect(income.coins).toBe(0); // neither the board nor dwellings give coins
      if (built < CONFIG.dwellingsPerPlayer) {
        const bank = [...player.dwellingBank];
        bank[built] = null;
        player = { ...player, dwellingBank: bank };
      }
    }
  });

  // Coins and power after building 0, 1, 2, 3 and 4 trading posts (on top of the base income).
  it.each<[Faction, readonly number[], readonly number[]]>([
    ['Giants', [0, 2, 4, 6, 8], [0, 1, 2, 4, 6]],
    ['Nomads', [0, 2, 4, 7, 11], [0, 1, 2, 3, 4]],
    ['Alchemists', [0, 2, 4, 7, 11], [0, 1, 2, 3, 4]],
    ['Dwarves', [0, 3, 5, 7, 10], [0, 1, 2, 4, 6]],
    ['Swarmlings', [0, 2, 4, 6, 9], [0, 2, 4, 6, 8]],
  ])('Trading_post_slots_give_coins_and_power (%s)', (faction, coins, power) => {
    let player = createPlayerState(faction);
    const workers = factionBaseIncome(faction).workers;
    for (let built = 0; built <= CONFIG.tradingPostsPerPlayer; built++) {
      expect(playerIncome(player)).toEqual(createIncome(coins[built]!, workers, 0, power[built]!));
      if (built < CONFIG.tradingPostsPerPlayer) {
        const bank = [...player.tradingPostBank];
        bank[built] = null;
        player = { ...player, tradingPostBank: bank };
      }
    }
  });

  it('The_Engineers_second_temple_gives_five_power', () => {
    const slots = factionTempleSlotIncome('Engineers');
    expect(slots[0]).toEqual(createIncome(0, 0, 1, 0));
    expect(slots[1]).toEqual(createIncome(0, 0, 0, 5));
    expect(slots[2]).toEqual(createIncome(0, 0, 1, 0));
  });

  // What emptying each faction's stronghold slot gives every round.
  it.each<[Faction, number, number, number, number]>([
    ['Auren', 0, 0, 0, 2],
    ['Witches', 0, 0, 0, 2],
    ['Giants', 0, 0, 0, 4],
    ['ChaosMagicians', 0, 2, 0, 0],
    ['Nomads', 0, 0, 0, 2],
    ['Fakirs', 0, 0, 1, 0],
    ['Halflings', 0, 0, 0, 2],
    ['Cultists', 0, 0, 0, 2],
    ['Alchemists', 6, 0, 0, 0],
    ['Darklings', 0, 0, 0, 2],
    ['Mermaids', 0, 0, 0, 4],
    ['Swarmlings', 0, 0, 0, 4],
    ['Dwarves', 0, 0, 0, 2],
    ['Engineers', 0, 0, 0, 2],
  ])('Stronghold_income_varies_by_faction (%s)', (faction, coins, workers, priests, power) => {
    const slots = factionStrongholdSlotIncome(faction);
    expect(slots).toHaveLength(1);
    expect(slots[0]).toEqual(createIncome(coins, workers, priests, power));
  });

  it.each<[Faction, number]>([
    ['Giants', 1],
    ['Darklings', 2],
    ['Swarmlings', 2],
  ])('Sanctuaries_give_priests (%s)', (faction, priests) => {
    const slots = factionSanctuarySlotIncome(faction);
    expect(slots).toHaveLength(1);
    expect(slots[0]).toEqual(createIncome(0, 0, priests, 0));
  });

  it('Base_income_is_one_worker', () => {
    expect(playerIncome(createPlayerState('Witches'))).toEqual(createIncome(0, 1, 0, 0));
  });

  it('Income_is_paid_at_the_start_of_each_round', () => {
    // Round 1: 15 coins, 6 workers. Build next to hex 5 (2 coins; 1 worker + 2 spades of 3): 13 coins, -1 workers.
    // Worker income is now 4 (1 base + 3 slots). End, pass, end: round 2 pays 4 workers.
    const s = play(...concat(SOLO_START, [build(G, 2, 4), end(G)], passAndEnd(G)));
    expect(s.round).toBe(2);
    expect(playerOf(s, G).coins).toBe(13);
    expect(playerOf(s, G).workers).toBe(3);
  });
});
