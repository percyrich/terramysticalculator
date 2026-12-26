import {
  CONFIG,
  FACTIONS,
  incomeTrackIncome,
  incomeTrackVictoryPoints,
  TRACK_INDEX,
  ZERO_INCOME,
  type Cost,
  type Faction,
  type Income,
  type Track,
} from '@core/index';
import { bgaInt, bgaStr, isJsonObject, type JsonObject } from './bga-game';
import { bgaToFaction } from './bga-tables';

// BGA's faction material (gamedatas.factions[type]) is the version of each faction that table was
// played with: it changes over time (Chash Dallah, Enlightened and Goblins changed between tables
// 491140027 and 601872433). Each faction in the game is compared with Core's definition, value by
// value, and every difference is listed in the report. Keys absent from the material count as 0
// for incomes and starting values; absent costs are not compared.

export function materialOf(gameData: JsonObject, faction: Faction): JsonObject | null {
  const all = gameData.factions;
  if (!isJsonObject(all)) return null;
  for (const [type, node] of Object.entries(all)) {
    let f: Faction | null = null;
    try {
      f = bgaToFaction(type);
    } catch {
      // a BGA faction Core doesn't have
    }
    if (f === faction && isJsonObject(node)) return node;
  }
  return null;
}

export function materialDifferences(material: JsonObject, faction: Faction): string[] {
  const d = FACTIONS[faction];
  const list: string[] = [];

  const z = (key: string): number => bgaInt(material[key]) ?? 0;
  const same = (what: string, bga: number, core: number): void => {
    if (bga !== core) list.push(`${what}: BGA ${bga}, Core ${core}`);
  };
  const sameIfGiven = (what: string, key: string, core: number): void => {
    const bga = bgaInt(material[key]);
    if (bga !== null) same(what, bga, core);
  };

  // Starting values.
  sameIfGiven('starting coins', 'coins_setup', d.startingCoins);
  sameIfGiven('starting workers', 'workers_setup', d.startingWorkers);
  same('starting priests', z('priests_setup'), d.startingPriests);
  const power = `${z('power_bowl1_setup')}/${z('power_bowl2_setup')}/${z('power_bowl3_setup')}`;
  const corePower = `${d.startingPower.bowl1}/${d.startingPower.bowl2}/${d.startingPower.bowl3}`;
  if (power !== corePower) list.push(`starting power: BGA ${power}, Core ${corePower}`);
  if (faction === 'Goblins') {
    // older tables: 2 starting treasures (464661609, 372743723)
    sameIfGiven('starting treasures', 'token_setup', CONFIG.goblinsStartingTreasures);
  }
  const cultPairs: readonly (readonly [Track, string])[] = [
    ['Fire', 'firecult'],
    ['Water', 'watercult'],
    ['Earth', 'earthcult'],
    ['Air', 'aircult'],
  ];
  for (const [track, key] of cultPairs) {
    same(`starting ${track} steps`, z(`${key}_setup`), d.startingSteps[TRACK_INDEX[track]] ?? 0);
  }

  // Building costs.
  const buildings: readonly (readonly [string, string, Cost])[] = [
    ['dwelling', 'dwelling', d.dwellingCost],
    ['trading post', 'tradinghouse', d.tradingPostCost],
    ['temple', 'temple', d.templeCost],
    ['sanctuary', 'sanctuary', d.sanctuaryCost],
    ['stronghold', 'stronghold', d.strongholdCost],
  ];
  for (const [name, key, cost] of buildings) {
    if (faction === 'Atlanteans' && key === 'stronghold') {
      continue; // their stronghold is their free starting piece (BGA: 0)
    }
    // BGA's trading post cost is the lonely one, with tradinghouse_coins_reduced_cost next to an opponent: Core's.
    const coinKey = Object.prototype.hasOwnProperty.call(material, `${key}_coins_reduced_cost`)
      ? `${key}_coins_reduced_cost`
      : `${key}_coins_cost`;
    // The Children of the Wyrm: BGA gives every cost lonely (doubled); Core the cost next to an opponent.
    const lonely = faction === 'ChildrenOfTheWyrm' ? bgaInt(material[`${key}_coins_cost`]) : null;
    if (faction === 'ChildrenOfTheWyrm' && lonely !== null) {
      same(`${name} coins (lonely, halved)`, Math.trunc(lonely / 2), cost.coins);
    } else {
      sameIfGiven(`${name} coins`, coinKey, cost.coins);
    }
    sameIfGiven(`${name} workers`, `${key}_workers_cost`, cost.workers);
  }

  // Spade and shipping upgrades (when the faction has them).
  if (bgaStr(material.exchangetrack_upgrade) !== 'false' && d.maxSpadeUpgrades > 0) {
    sameIfGiven('spade upgrade coins', 'exchangetrack_coins_cost', d.spadeUpgradeCost.coins);
    sameIfGiven('spade upgrade workers', 'exchangetrack_workers_cost', d.spadeUpgradeCost.workers);
    sameIfGiven('spade upgrade VP', 'exchangetrack_2_vp_gain', d.spadeUpgradeVictoryPoints);
  }
  if (d.hasShipping && d.maxShipping > d.startingShipping) {
    sameIfGiven('shipping upgrade coins', 'shippingtrack_coins_cost', d.shippingUpgradeCost.coins);
  }

  // Chash Dallah's income track: BGA's additionaltrack_k is Core's step k + 1 (what that step adds, its VP).
  if (
    faction === 'ChashDallah' &&
    material.additionaltrack !== undefined &&
    material.additionaltrack !== null
  ) {
    for (let k = 0; k < CONFIG.chashDallahIncomeTrackTop; k++) {
      const above = incomeTrackIncome(k + 1);
      const below = incomeTrackIncome(k);
      sameIfGiven(
        `income track step ${k + 1} coins`,
        `additionaltrack_${k}_coins_gain`,
        above.coins - below.coins,
      );
      sameIfGiven(
        `income track step ${k + 1} workers`,
        `additionaltrack_${k}_workers_gain`,
        above.workers - below.workers,
      );
      if (k > 0) {
        sameIfGiven(
          `income track step ${k + 1} VP`,
          `additionaltrack_${k}_vp_gain`,
          incomeTrackVictoryPoints(k + 1),
        );
      }
    }
  }

  // Incomes: BGA's "dwelling_0_built" is the base income (before any dwelling is built), "_k_built" the k-th slot.
  const sameIncome = (what: string, prefix: string, core: Income): void => {
    same(`${what} coins`, z(`${prefix}_coins_income`), core.coins);
    same(`${what} workers`, z(`${prefix}_workers_income`), core.workers);
    same(`${what} priests`, z(`${prefix}_priests_income`), core.priests);
    same(`${what} power`, z(`${prefix}_power_income`), core.power);
  };
  const at = (incomes: readonly Income[], i: number): Income => incomes[i] ?? ZERO_INCOME;

  sameIncome('base income', 'dwelling_0_built', d.baseIncome);
  for (let k = 1; k <= 8; k++) {
    sameIncome(`dwelling ${k} income`, `dwelling_${k}_built`, at(d.dwellingIncome, k - 1));
  }
  for (let k = 1; k <= 4; k++) {
    sameIncome(
      `trading post ${k} income`,
      `tradinghouse_${k}_built`,
      at(d.tradingPostIncome, k - 1),
    );
  }
  for (let k = 1; k <= 3; k++) {
    sameIncome(`temple ${k} income`, `temple_${k}_built`, at(d.templeIncome, k - 1));
  }
  sameIncome('sanctuary income', 'sanctuary_1_built', d.sanctuaryIncome);
  sameIncome('stronghold income', 'stronghold_1_built', d.strongholdIncome);

  return list;
}

export const MaterialCheck = {
  materialOf,
  differences: materialDifferences,
} as const;
