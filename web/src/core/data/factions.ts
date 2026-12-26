import { createCost, type Cost } from '../state/cost';
import { addIncome, createIncome, ZERO_INCOME, type Income } from '../state/income';
import { createPower, type Power } from '../state/power';
import { CONFIG } from './config';
import {
  FACTION_INDEX,
  type BonusAction,
  type Faction,
  type FactionKind,
  type PieceKind,
  type PlayerColor,
  type Terrain,
} from './enums';
import { spadesBetween } from './terrains';

export interface FactionDefinition {
  readonly name: string;
  readonly home: Terrain;
  readonly color: PlayerColor;
  readonly kind: FactionKind;

  // Setup
  readonly startingCoins: number;
  readonly startingWorkers: number;
  readonly startingPriests: number;
  readonly startingPower: Power;
  readonly startingSteps: readonly [number, number, number, number]; // [Fire, Water, Earth, Air]
  readonly startingDwellings: number;

  // Shipping and spades
  readonly hasShipping: boolean;
  readonly startingShipping: number;
  readonly maxShipping: number;
  readonly shippingUpgradeCost: Cost;
  readonly maxSpadeUpgrades: number;
  readonly spadeUpgradeCost: Cost;
  readonly spadeUpgradeVictoryPoints: number;
  readonly spadesCostPriests: boolean;

  // Buildings
  readonly dwellingCost: Cost;
  readonly tradingPostCost: Cost;
  readonly templeCost: Cost;
  readonly strongholdCost: Cost;
  readonly sanctuaryCost: Cost;
  readonly baseIncome: Income;
  readonly dwellingIncome: readonly Income[];
  readonly tradingPostIncome: readonly Income[];
  readonly templeIncome: readonly Income[];
  readonly strongholdIncome: Income;
  readonly sanctuaryIncome: Income;
  readonly favorsPerTemple: number;
  readonly favorsPerSanctuary: number;

  // Stronghold bonus action
  readonly strongholdAction: BonusAction | null;

  // Towns and end game
  readonly townVictoryPoints: number;
  readonly townIncome: Income;
  readonly coinsPerVictoryPoint: number;
}

const ONE_PRIEST = Object.freeze(createIncome(0, 0, 1, 0));
const ONE_WORKER = Object.freeze(createIncome(0, 1, 0, 0));
const USUAL_DWELLING_INCOME = workerIncomes(1, 1, 1, 1, 1, 1, 1, 0);
const USUAL_TRADING_POST_INCOME = coinsAndPower([2, 1], [2, 1], [2, 2], [2, 2]);
const USUAL_TEMPLE_INCOME: readonly Income[] = Object.freeze([ONE_PRIEST, ONE_PRIEST, ONE_PRIEST]);
const USUAL_SHIPPING_UPGRADE_COST = Object.freeze(createCost(4, 0));
const ZERO_STEPS: readonly [number, number, number, number] = Object.freeze([0, 0, 0, 0]);

function workerIncomes(...workers: number[]): readonly Income[] {
  return Object.freeze(workers.map((w) => Object.freeze(createIncome(0, w, 0, 0))));
}

function coinsAndPower(...slots: readonly (readonly [number, number])[]): readonly Income[] {
  return Object.freeze(
    slots.map(([coins, power]) => Object.freeze(createIncome(coins, 0, 0, power))),
  );
}

function powerIncome(power: number): Income {
  return Object.freeze(createIncome(0, 0, 0, power));
}

function priestIncome(priests: number): Income {
  return Object.freeze(createIncome(0, 0, priests, 0));
}

function steps(
  fire: number,
  water: number,
  earth: number,
  air: number,
): readonly [number, number, number, number] {
  return Object.freeze([fire, water, earth, air]);
}

function factionDef(
  name: string,
  home: Terrain,
  color: PlayerColor,
  overrides: Partial<Omit<FactionDefinition, 'name' | 'home' | 'color'>> = {},
): FactionDefinition {
  return Object.freeze({
    name,
    home,
    color,
    kind: overrides.kind ?? 'Base',
    startingCoins: overrides.startingCoins ?? CONFIG.startingCoins,
    startingWorkers: overrides.startingWorkers ?? CONFIG.startingWorkers,
    startingPriests: overrides.startingPriests ?? 0,
    startingPower: overrides.startingPower ?? CONFIG.startingPower,
    startingSteps: overrides.startingSteps ?? ZERO_STEPS,
    startingDwellings: overrides.startingDwellings ?? 2,
    hasShipping: overrides.hasShipping ?? true,
    startingShipping: overrides.startingShipping ?? 0,
    maxShipping: overrides.maxShipping ?? 3,
    shippingUpgradeCost: overrides.shippingUpgradeCost ?? USUAL_SHIPPING_UPGRADE_COST,
    maxSpadeUpgrades: overrides.maxSpadeUpgrades ?? 2,
    spadeUpgradeCost: overrides.spadeUpgradeCost ?? CONFIG.spadeUpgradeCost,
    spadeUpgradeVictoryPoints:
      overrides.spadeUpgradeVictoryPoints ?? CONFIG.spadeUpgradeVictoryPoints,
    spadesCostPriests: overrides.spadesCostPriests ?? false,
    dwellingCost: overrides.dwellingCost ?? CONFIG.dwellingCost,
    tradingPostCost: overrides.tradingPostCost ?? CONFIG.tradingPostCost,
    templeCost: overrides.templeCost ?? CONFIG.templeCost,
    strongholdCost: overrides.strongholdCost ?? CONFIG.strongholdCost,
    sanctuaryCost: overrides.sanctuaryCost ?? CONFIG.sanctuaryCost,
    baseIncome: overrides.baseIncome ?? ONE_WORKER,
    dwellingIncome: overrides.dwellingIncome ?? USUAL_DWELLING_INCOME,
    tradingPostIncome: overrides.tradingPostIncome ?? USUAL_TRADING_POST_INCOME,
    templeIncome: overrides.templeIncome ?? USUAL_TEMPLE_INCOME,
    strongholdIncome: overrides.strongholdIncome ?? ZERO_INCOME,
    sanctuaryIncome: overrides.sanctuaryIncome ?? ONE_PRIEST,
    favorsPerTemple: overrides.favorsPerTemple ?? CONFIG.favorsPerTemple,
    favorsPerSanctuary: overrides.favorsPerSanctuary ?? CONFIG.favorsPerSanctuary,
    strongholdAction: overrides.strongholdAction ?? null,
    townVictoryPoints: overrides.townVictoryPoints ?? 0,
    townIncome: overrides.townIncome ?? ZERO_INCOME,
    coinsPerVictoryPoint: overrides.coinsPerVictoryPoint ?? CONFIG.endGameCoinsPerVictoryPoint,
  });
}

// Every faction's board (1:1 with Core/Data/Factions.cs).
export const FACTIONS: Readonly<Record<Faction, FactionDefinition>> = Object.freeze({
  Auren: factionDef('Auren', 'Forest', 'Green', {
    sanctuaryCost: createCost(8, 4),
    strongholdIncome: powerIncome(2),
    strongholdAction: 'TwoCultSteps',
    startingSteps: steps(0, 1, 0, 1),
  }),
  Witches: factionDef('Witches', 'Forest', 'Green', {
    strongholdIncome: powerIncome(2),
    strongholdAction: 'BuildOnHomeTerrain',
    townVictoryPoints: CONFIG.witchesTownVictoryPoints,
    startingSteps: steps(0, 0, 0, 2),
  }),
  Giants: factionDef('Giants', 'Wasteland', 'Red', {
    strongholdIncome: powerIncome(4),
    strongholdAction: 'TwoSpades',
    startingSteps: steps(1, 0, 0, 1),
  }),
  ChaosMagicians: factionDef('Chaos Magicians', 'Wasteland', 'Red', {
    startingWorkers: 4,
    startingDwellings: 1,
    strongholdCost: createCost(4, 4),
    sanctuaryCost: createCost(8, 4),
    strongholdIncome: createIncome(0, 2, 0, 0),
    strongholdAction: 'DoubleAction',
    favorsPerTemple: 2,
    favorsPerSanctuary: 2,
    startingSteps: steps(2, 0, 0, 0),
  }),
  Nomads: factionDef('Nomads', 'Desert', 'Yellow', {
    startingWorkers: 2,
    startingDwellings: 3,
    tradingPostIncome: coinsAndPower([2, 1], [2, 1], [3, 1], [4, 1]),
    strongholdCost: createCost(8, 4),
    strongholdIncome: powerIncome(2),
    strongholdAction: 'Sandstorm',
    startingSteps: steps(1, 0, 1, 0),
  }),
  Fakirs: factionDef('Fakirs', 'Desert', 'Yellow', {
    hasShipping: false,
    maxShipping: 0,
    maxSpadeUpgrades: 1,
    strongholdCost: createCost(10, 4),
    strongholdIncome: priestIncome(1),
    startingPower: createPower(7, 5, 0),
    startingSteps: steps(1, 0, 0, 1),
  }),
  Halflings: factionDef('Halflings', 'Plains', 'Brown', {
    spadeUpgradeCost: createCost(1, 2),
    strongholdCost: createCost(8, 4),
    strongholdIncome: powerIncome(2),
    startingPower: createPower(3, 9, 0),
    startingSteps: steps(0, 0, 1, 1),
  }),
  Cultists: factionDef('Cultists', 'Plains', 'Brown', {
    strongholdCost: createCost(8, 4),
    sanctuaryCost: createCost(8, 4),
    strongholdIncome: powerIncome(2),
    startingSteps: steps(1, 0, 1, 0),
  }),
  Alchemists: factionDef('Alchemists', 'Swamp', 'Black', {
    tradingPostIncome: coinsAndPower([2, 1], [2, 1], [3, 1], [4, 1]),
    strongholdIncome: createIncome(6, 0, 0, 0),
    coinsPerVictoryPoint: CONFIG.alchemistsCoinsPerVictoryPoint,
    startingSteps: steps(1, 1, 0, 0),
  }),
  Darklings: factionDef('Darklings', 'Swamp', 'Black', {
    startingWorkers: 1,
    startingPriests: 1,
    spadesCostPriests: true,
    maxSpadeUpgrades: 0,
    strongholdIncome: powerIncome(2),
    sanctuaryCost: createCost(10, 4),
    sanctuaryIncome: priestIncome(2),
    startingSteps: steps(0, 1, 1, 0),
  }),
  Mermaids: factionDef('Mermaids', 'Lake', 'Blue', {
    startingShipping: 1,
    maxShipping: 5,
    strongholdIncome: powerIncome(4),
    sanctuaryCost: createCost(8, 4),
    startingPower: createPower(3, 9, 0),
    startingSteps: steps(0, 2, 0, 0),
  }),
  Swarmlings: factionDef('Swarmlings', 'Lake', 'Blue', {
    startingCoins: 20,
    startingWorkers: 8,
    baseIncome: createIncome(0, 2, 0, 0),
    dwellingCost: createCost(3, 2),
    tradingPostCost: createCost(4, 3),
    tradingPostIncome: coinsAndPower([2, 2], [2, 2], [2, 2], [3, 2]),
    templeCost: createCost(6, 3),
    strongholdCost: createCost(8, 5),
    strongholdIncome: powerIncome(4),
    strongholdAction: 'FreeTradingPost',
    sanctuaryCost: createCost(8, 5),
    sanctuaryIncome: priestIncome(2),
    townIncome: createIncome(0, CONFIG.swarmlingsTownWorkers, 0, 0),
    startingPower: createPower(3, 9, 0),
    startingSteps: steps(1, 1, 1, 1),
  }),
  Dwarves: factionDef('Dwarves', 'Mountain', 'Gray', {
    hasShipping: false,
    maxShipping: 0,
    tradingPostIncome: coinsAndPower([3, 1], [2, 1], [2, 2], [3, 2]),
    strongholdIncome: powerIncome(2),
    startingSteps: steps(0, 0, 2, 0),
  }),
  Engineers: factionDef('Engineers', 'Mountain', 'Gray', {
    startingCoins: 10,
    startingWorkers: 2,
    dwellingCost: createCost(1, 1),
    baseIncome: ZERO_INCOME,
    dwellingIncome: workerIncomes(1, 1, 0, 1, 1, 0, 1, 1),
    tradingPostCost: createCost(2, 1),
    templeCost: createCost(4, 1),
    templeIncome: Object.freeze([priestIncome(1), powerIncome(5), priestIncome(1)]),
    strongholdCost: createCost(6, 3),
    strongholdIncome: powerIncome(2),
    sanctuaryCost: createCost(6, 3),
    startingPower: createPower(3, 9, 0),
  }),

  // ---------- Fire & Ice ----------
  IceMaidens: factionDef('Ice Maidens', 'Ice', 'White', {
    kind: 'Ice',
    spadeUpgradeCost: createCost(5, 1),
    dwellingIncome: workerIncomes(1, 1, 1, 1, 1, 1, 1, 1),
    strongholdIncome: powerIncome(4),
    startingPower: createPower(6, 6, 0),
    startingSteps: steps(0, 1, 0, 1),
  }),
  Yetis: factionDef('Yetis', 'Ice', 'White', {
    kind: 'Ice',
    spadeUpgradeCost: createCost(5, 1),
    dwellingIncome: workerIncomes(1, 1, 1, 1, 1, 1, 1, 1),
    tradingPostIncome: coinsAndPower([2, 2], [2, 2], [2, 2], [2, 2]),
    strongholdIncome: powerIncome(4),
    startingPower: createPower(0, 12, 0),
    startingSteps: steps(0, 0, 1, 1),
  }),
  Dragonlords: factionDef('Dragonlords', 'Volcano', 'Orange', {
    kind: 'Volcano',
    maxSpadeUpgrades: 0,
    baseIncome: ZERO_INCOME,
    dwellingIncome: workerIncomes(1, 1, 1, 0, 1, 1, 1, 0),
    strongholdCost: createCost(8, 4),
    strongholdIncome: powerIncome(2),
    sanctuaryCost: createCost(8, 4),
    startingPower: createPower(4, 4, 0),
    startingSteps: steps(2, 0, 0, 0),
  }),
  Acolytes: factionDef('Acolytes', 'Volcano', 'Orange', {
    kind: 'Volcano',
    maxSpadeUpgrades: 0,
    baseIncome: ZERO_INCOME,
    dwellingIncome: workerIncomes(1, 1, 1, 0, 1, 1, 1, 0),
    strongholdCost: createCost(8, 4),
    strongholdIncome: powerIncome(2),
    sanctuaryCost: createCost(8, 4),
    startingPower: createPower(6, 6, 0),
    startingSteps: steps(3, 3, 3, 3),
  }),
  Riverwalkers: factionDef('Riverwalkers', 'River', 'White', {
    kind: 'Variable',
    startingShipping: 1,
    maxShipping: 1,
    maxSpadeUpgrades: 0,
    dwellingIncome: workerIncomes(1, 1, 0, 1, 1, 0, 1, 1),
    templeIncome: Object.freeze([priestIncome(1), powerIncome(5), priestIncome(1)]),
    strongholdIncome: powerIncome(2),
    startingPower: createPower(10, 2, 0),
    startingSteps: steps(1, 0, 0, 1),
  }),
  Shapeshifters: factionDef('Shapeshifters', 'River', 'White', {
    kind: 'Variable',
    maxSpadeUpgrades: 0,
    strongholdCost: createCost(6, 3),
    strongholdIncome: powerIncome(4),
    strongholdAction: 'Shapeshift',
    startingPower: createPower(4, 4, 0),
    startingSteps: steps(1, 1, 0, 0),
  }),

  // ---------- Fan factions ----------
  Architects: factionDef('Architects', 'Wasteland', 'Red', {
    strongholdIncome: powerIncome(4),
    strongholdAction: 'MoveBridge',
    startingPower: createPower(3, 9, 0),
    startingSteps: steps(1, 0, 0, 1),
  }),
  Treasurers: factionDef('Treasurers', 'Wasteland', 'Red', {
    startingWorkers: 4,
    baseIncome: ZERO_INCOME,
    dwellingIncome: workerIncomes(1, 1, 0, 1, 0, 1, 1, 0),
    tradingPostIncome: coinsAndPower([2, 1], [0, 0], [2, 2], [2, 2]),
    templeIncome: Object.freeze([priestIncome(1), powerIncome(4), priestIncome(1)]),
    strongholdIncome: powerIncome(4),
    startingPower: createPower(4, 8, 0),
    startingSteps: steps(2, 0, 0, 0),
  }),
  Djinni: factionDef('Djinni', 'Desert', 'Yellow', {
    strongholdCost: createCost(6, 3),
    strongholdIncome: powerIncome(4),
  }),
  Archivists: factionDef('Archivists', 'Desert', 'Yellow', {
    baseIncome: createIncome(0, 2, 0, 0),
    dwellingIncome: workerIncomes(1, 1, 1, 0, 1, 1, 1, 0),
    strongholdIncome: powerIncome(2),
  }),
  TimeTravellers: factionDef('Time Travellers', 'Plains', 'Brown', {
    maxSpadeUpgrades: 0,
    sanctuaryCost: createCost(8, 4),
    strongholdCost: createCost(8, 4),
    strongholdIncome: powerIncome(2),
    strongholdAction: 'TokensToBowlThree',
    startingSteps: steps(2, 0, 0, 0),
  }),
  Prospectors: factionDef('Prospectors', 'Plains', 'Brown', {
    startingWorkers: 2,
    maxSpadeUpgrades: 0,
    dwellingIncome: workerIncomes(1, 1, 1, 0, 1, 0, 1, 0),
    tradingPostIncome: coinsAndPower([4, 1], [3, 1], [2, 2], [1, 2]),
    templeIncome: Object.freeze([
      createIncome(3, 0, 0, 0),
      priestIncome(1),
      createIncome(4, 0, 0, 0),
    ]),
    sanctuaryCost: createCost(8, 4),
    strongholdCost: createCost(11, 4),
    strongholdIncome: powerIncome(3),
    strongholdAction: 'CoinsForTradingPosts',
    startingPower: createPower(7, 5, 0),
    startingSteps: steps(0, 0, 3, 0),
  }),
  Goblins: factionDef('Goblins', 'Swamp', 'Black', {
    templeCost: createCost(6, 2),
    strongholdIncome: powerIncome(4),
    startingSteps: steps(0, 0, 1, 1),
  }),
  ChildrenOfTheWyrm: factionDef('Children of the Wyrm', 'Swamp', 'Black', {
    startingCoins: 12,
    dwellingCost: createCost(1, 1),
    strongholdAction: 'RiverTokens',
    templeCost: createCost(4, 2),
    sanctuaryCost: createCost(5, 4),
    strongholdCost: createCost(5, 4),
    strongholdIncome: powerIncome(4),
    startingSteps: steps(0, 1, 1, 0),
  }),
  Wisps: factionDef('Wisps', 'Lake', 'Blue', {
    strongholdCost: createCost(4, 4),
    strongholdIncome: powerIncome(3),
    startingPower: createPower(7, 5, 0),
    startingSteps: steps(0, 1, 0, 1),
  }),
  Atlanteans: factionDef('Atlanteans', 'Lake', 'Blue', {
    spadeUpgradeCost: createCost(4, 1),
    spadeUpgradeVictoryPoints: 4,
    sanctuaryCost: createCost(8, 4),
    strongholdIncome: powerIncome(6),
    startingDwellings: 1,
    startingPower: createPower(11, 1, 0),
    startingSteps: steps(1, 1, 0, 0),
  }),
  ChashDallah: factionDef('Chash Dallah', 'Forest', 'Green', {
    maxSpadeUpgrades: 0,
    tradingPostIncome: coinsAndPower([2, 1], [2, 1], [3, 1], [4, 1]),
    strongholdIncome: createIncome(4, 0, 0, 0),
    startingSteps: steps(0, 0, 1, 1),
  }),
  Enlightened: factionDef('Enlightened', 'Forest', 'Green', {
    baseIncome: powerIncome(3),
    dwellingIncome: Object.freeze([
      powerIncome(2),
      powerIncome(3),
      powerIncome(2),
      powerIncome(3),
      powerIncome(2),
      powerIncome(3),
      powerIncome(2),
      powerIncome(3),
    ]),
    tradingPostIncome: coinsAndPower([2, 1], [2, 1], [3, 1], [4, 1]),
    templeCost: createCost(5, 0, 1),
    sanctuaryCost: createCost(6, 0, 2),
    strongholdCost: createCost(4, 0, 1),
    strongholdAction: 'FourPower',
    startingSteps: steps(0, 0, 0, 2),
  }),
  Conspirators: factionDef('Conspirators', 'Mountain', 'Gray', {
    tradingPostIncome: coinsAndPower([3, 1], [2, 1], [2, 2], [3, 2]),
    strongholdAction: 'SwapFavor',
  }),
  DynionGeifr: factionDef('Dynion Geifr', 'Mountain', 'Gray', {
    startingWorkers: 2,
    baseIncome: createIncome(0, 2, 0, 0),
    dwellingCost: createCost(2, 2),
    templeIncome: Object.freeze([priestIncome(1), powerIncome(5), priestIncome(1)]),
    strongholdIncome: powerIncome(4),
    startingSteps: steps(0, 0, 1, 1),
  }),
  Selkies: factionDef('Selkies', 'Ice', 'White', {
    kind: 'Ice',
    dwellingIncome: workerIncomes(1, 1, 1, 1, 1, 1, 1, 1),
    spadeUpgradeCost: createCost(5, 1),
    strongholdIncome: powerIncome(4),
    strongholdAction: 'SelkiesSpade',
    startingSteps: steps(0, 2, 0, 0),
  }),
  SnowShamans: factionDef('Snow Shamans', 'Ice', 'White', {
    kind: 'Ice',
    dwellingIncome: workerIncomes(1, 1, 1, 1, 1, 1, 1, 1),
    templeIncome: Object.freeze([powerIncome(4), priestIncome(1), powerIncome(4)]),
    strongholdIncome: powerIncome(4),
    startingSteps: steps(0, 1, 1, 0),
  }),
  Firewalkers: factionDef('Firewalkers', 'Volcano', 'Orange', {
    kind: 'Volcano',
    maxSpadeUpgrades: 0,
    baseIncome: ZERO_INCOME,
    dwellingIncome: workerIncomes(1, 1, 1, 0, 1, 1, 1, 0),
    templeIncome: Object.freeze([priestIncome(1), createIncome(0, 0, 0, 0, 2), priestIncome(1)]),
    strongholdCost: createCost(8, 4),
    strongholdIncome: powerIncome(2),
    startingSteps: steps(1, 0, 0, 1),
  }),
  KingdomOfEmber: factionDef('Kingdom of Ember', 'Volcano', 'Orange', {
    kind: 'Volcano',
    maxShipping: 0,
    maxSpadeUpgrades: 0,
    baseIncome: ZERO_INCOME,
    dwellingIncome: workerIncomes(1, 1, 1, 0, 1, 1, 1, 0),
    templeIncome: Object.freeze([priestIncome(1), powerIncome(5), priestIncome(1)]),
    sanctuaryCost: createCost(8, 4),
    strongholdCost: createCost(5, 3),
    strongholdIncome: createIncome(0, 1, 0, 1),
    startingSteps: steps(1, 0, 1, 0),
  }),
  Geologists: factionDef('Geologists', 'River', 'White', {
    kind: 'Variable',
    maxSpadeUpgrades: 0,
    baseIncome: ZERO_INCOME,
    dwellingIncome: workerIncomes(1, 1, 1, 0, 1, 1, 1, 0),
    shippingUpgradeCost: createCost(6, 0, 1),
    strongholdIncome: powerIncome(4),
    strongholdAction: 'MoveRock',
    startingPower: createPower(7, 5, 0),
  }),
  Changelings: factionDef('Changelings', 'River', 'White', {
    kind: 'Variable',
    dwellingIncome: workerIncomes(1, 1, 1, 1, 1, 0, 1, 0),
    tradingPostIncome: coinsAndPower([1, 1], [2, 2], [2, 2], [3, 2]),
    shippingUpgradeCost: createCost(6, 0),
    strongholdCost: createCost(8, 5),
    strongholdIncome: powerIncome(4),
    startingPower: createPower(7, 5, 0),
    startingSteps: steps(1, 1, 0, 1),
  }),
});

export function factionOf(faction: Faction): FactionDefinition {
  return FACTIONS[faction];
}

export function factionName(faction: Faction): string {
  return FACTIONS[faction].name;
}

export function factionColorOf(faction: Faction): PlayerColor {
  return FACTIONS[faction].color;
}

export function factionKind(faction: Faction): FactionKind {
  return FACTIONS[faction].kind;
}

export function factionHomeTerrain(faction: Faction): Terrain {
  return FACTIONS[faction].home;
}

export function factionStartingCoins(faction: Faction): number {
  return FACTIONS[faction].startingCoins;
}

export function factionStartingWorkers(faction: Faction): number {
  return FACTIONS[faction].startingWorkers;
}

export function factionStartingPriests(faction: Faction): number {
  return FACTIONS[faction].startingPriests;
}

export function factionStartingPower(faction: Faction): Power {
  return FACTIONS[faction].startingPower;
}

export function factionStartingDwellings(faction: Faction): number {
  return FACTIONS[faction].startingDwellings;
}

export function factionStartingTrackSteps(faction: Faction): readonly number[] {
  return [...FACTIONS[faction].startingSteps];
}

export function factionHasShipping(faction: Faction): boolean {
  return FACTIONS[faction].hasShipping;
}

export function factionStartingShipping(faction: Faction): number {
  return FACTIONS[faction].startingShipping;
}

export function factionMaxShipping(faction: Faction): number {
  return FACTIONS[faction].maxShipping;
}

export function factionShippingUpgradeCost(faction: Faction): Cost {
  return FACTIONS[faction].shippingUpgradeCost;
}

export function factionSpadeUpgradeVictoryPoints(faction: Faction): number {
  return FACTIONS[faction].spadeUpgradeVictoryPoints;
}

export function factionMaxSpadeUpgrades(faction: Faction): number {
  return FACTIONS[faction].maxSpadeUpgrades;
}

export function factionSpadeUpgradeCost(faction: Faction): Cost {
  return FACTIONS[faction].spadeUpgradeCost;
}

export function factionSpadesCostPriests(faction: Faction): boolean {
  return FACTIONS[faction].spadesCostPriests;
}

export function factionWorkersPerSpade(faction: Faction, upgrades: number): number {
  return factionSpadesCostPriests(faction) ? 0 : CONFIG.workersPerSpade - upgrades;
}

export function factionSpadeCost(faction: Faction, upgrades: number): Cost {
  return factionSpadesCostPriests(faction)
    ? createCost(0, 0, CONFIG.darklingsPriestsPerSpade)
    : createCost(0, factionWorkersPerSpade(faction, upgrades));
}

export function factionSpadesNeeded(faction: Faction, from: Terrain, to: Terrain): number | null {
  const spades = spadesBetween(from, to);
  if (spades === null) return null;
  if (faction === 'Giants' && spades > 0) return CONFIG.giantsSpadesPerTransform;
  return spades;
}

export function factionAcceptsFreePowerAutomatically(faction: Faction): boolean {
  return faction !== 'TimeTravellers';
}

export function factionBuildingPower(faction: Faction, kind: PieceKind): number {
  if (kind === 'Priest') return 0;
  if (faction === 'DynionGeifr') return CONFIG.dynionGeifrBuildingPower;
  switch (kind) {
    case 'Dwelling':
    case 'Landscape':
      return 1;
    case 'TradingPost':
    case 'Temple':
      return 2;
    case 'Stronghold':
    case 'Sanctuary':
      return faction === 'Yetis' ? CONFIG.yetisBigBuildingPower : 3;
    default:
      return 0;
  }
}

export function factionStrongholdAction(faction: Faction): BonusAction | null {
  return FACTIONS[faction].strongholdAction;
}

export function factionBuildingCost(faction: Faction, kind: PieceKind): Cost {
  const def = FACTIONS[faction];
  switch (kind) {
    case 'Dwelling':
      return def.dwellingCost;
    case 'TradingPost':
      return def.tradingPostCost;
    case 'Temple':
      return def.templeCost;
    case 'Stronghold':
      return def.strongholdCost;
    case 'Sanctuary':
      return def.sanctuaryCost;
    default:
      throw new RangeError(`Not a building: ${kind}`);
  }
}

export function factionLonelyTradingPostSurcharge(faction: Faction): number {
  return FACTIONS[faction].tradingPostCost.coins;
}

export function factionFavorsFor(faction: Faction, kind: PieceKind): number {
  switch (kind) {
    case 'Temple':
      return FACTIONS[faction].favorsPerTemple;
    case 'Sanctuary':
      return FACTIONS[faction].favorsPerSanctuary;
    default:
      return 0;
  }
}

export function factionBaseIncome(faction: Faction): Income {
  return FACTIONS[faction].baseIncome;
}

export function factionDwellingSlotIncome(faction: Faction): readonly Income[] {
  return FACTIONS[faction].dwellingIncome;
}

export function factionTradingPostSlotIncome(faction: Faction): readonly Income[] {
  return FACTIONS[faction].tradingPostIncome;
}

export function factionTempleSlotIncome(faction: Faction): readonly Income[] {
  return FACTIONS[faction].templeIncome;
}

export function factionStrongholdSlotIncome(faction: Faction): readonly Income[] {
  return [FACTIONS[faction].strongholdIncome];
}

export function factionSanctuarySlotIncome(faction: Faction): readonly Income[] {
  return [FACTIONS[faction].sanctuaryIncome];
}

export function factionSlotIncome(faction: Faction, kind: PieceKind): readonly Income[] {
  switch (kind) {
    case 'Dwelling':
      return factionDwellingSlotIncome(faction);
    case 'TradingPost':
      return factionTradingPostSlotIncome(faction);
    case 'Temple':
      return factionTempleSlotIncome(faction);
    case 'Stronghold':
      return factionStrongholdSlotIncome(faction);
    case 'Sanctuary':
      return factionSanctuarySlotIncome(faction);
    default:
      throw new RangeError(`Not a building: ${kind}`);
  }
}

export function factionTownVictoryPoints(faction: Faction): number {
  return FACTIONS[faction].townVictoryPoints;
}

export function factionTownIncome(faction: Faction): Income {
  return FACTIONS[faction].townIncome;
}

export function factionCoinsPerVictoryPoint(faction: Faction): number {
  return FACTIONS[faction].coinsPerVictoryPoint;
}

// ---------- Fan factions ----------

const ARCHITECTS_INDEX = FACTION_INDEX.Architects;

export function isFanFaction(faction: Faction): boolean {
  return FACTION_INDEX[faction] >= ARCHITECTS_INDEX;
}

// Chash Dallah: cumulative income track (steps 1-5); nothing at 0.
export function incomeTrackIncome(step: number): Income {
  let income = ZERO_INCOME;
  if (step >= 1) income = addIncome(income, createIncome(2, 0, 0, 0));
  if (step >= 2) income = addIncome(income, createIncome(0, 1, 0, 0));
  if (step >= 3) income = addIncome(income, createIncome(2, 0, 0, 0));
  if (step >= 4) income = addIncome(income, createIncome(0, 1, 0, 0));
  if (step >= 5) income = addIncome(income, createIncome(2, 0, 0, 0));
  return income;
}

// Chash Dallah: VP for reaching this step of their income track (2-5).
export function incomeTrackVictoryPoints(step: number): number {
  return Math.max(0, step - 1);
}
