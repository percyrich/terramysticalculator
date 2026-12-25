import { createCost } from '../state/cost';
import { createPower } from '../state/power';

// One slot of a priest zone: the steps a priest placed there gives, and whether it returns at end of turn.
export interface PriestSlotRule {
  readonly steps: number;
  readonly returnsAtEndOfTurn: boolean;
}

export interface TrackPowerReward {
  readonly step: number;
  readonly power: number;
}

const PRIEST_SLOTS: readonly PriestSlotRule[] = Object.freeze([
  Object.freeze({ steps: 3, returnsAtEndOfTurn: false }),
  Object.freeze({ steps: 2, returnsAtEndOfTurn: false }),
  Object.freeze({ steps: 2, returnsAtEndOfTurn: false }),
  Object.freeze({ steps: 2, returnsAtEndOfTurn: false }),
  Object.freeze({ steps: 1, returnsAtEndOfTurn: true }),
]);

const TRACK_POWER_REWARDS: readonly TrackPowerReward[] = Object.freeze([
  Object.freeze({ step: 3, power: 1 }),
  Object.freeze({ step: 5, power: 2 }),
  Object.freeze({ step: 7, power: 2 }),
  Object.freeze({ step: 10, power: 3 }),
]);

// Every fixed number in the rules, in one place (1:1 with Core/Data/Config.cs).
export const CONFIG = Object.freeze({
  rounds: 6,
  customMapMinimumHexes: 3,
  minPlayers: 2,
  maxPlayers: 5,

  // Usual values printed on faction boards
  startingCoins: 15,
  startingWorkers: 3,
  dwellingCost: Object.freeze(createCost(2, 1)),
  tradingPostCost: Object.freeze(createCost(3, 2)),
  lonelyTradingPostSurcharge: 3,
  templeCost: Object.freeze(createCost(5, 2)),
  strongholdCost: Object.freeze(createCost(6, 4)),
  sanctuaryCost: Object.freeze(createCost(6, 4)),
  startingPower: Object.freeze(createPower(5, 7, 0)),

  // Power conversions (free actions)
  powerPerCoin: 1,
  powerPerWorker: 3,
  powerPerPriest: 5,
  startingVictoryPoints: 20,

  // Piece counts per player
  dwellingsPerPlayer: 8,
  tradingPostsPerPlayer: 4,
  templesPerPlayer: 3,
  strongholdsPerPlayer: 1,
  sanctuariesPerPlayer: 1,
  priestsPerPlayer: 7,

  // Cult tracks
  trackCount: 4,
  trackMax: 10,
  priestSlots: PRIEST_SLOTS,
  priestSlotsPerZone: PRIEST_SLOTS.length,
  trackPowerRewards: TRACK_POWER_REWARDS,

  // Towns
  townPower: 7,
  townBuildings: 4,
  townBuildingsWithSanctuary: 3,

  bridgesPerPlayer: 3,
  powerTokenCap: 12,
  extraPassTiles: 3,
  passTileCoinsPerRound: 1,

  // Spades
  workersPerSpade: 3,
  spadeUpgradeCost: Object.freeze(createCost(5, 2)),
  spadeUpgradeVictoryPoints: 6,

  // Favors
  favorsPerTemple: 1,
  favorsPerSanctuary: 1,

  // End game default (mirrors EndGame.CoinsPerVictoryPoint)
  endGameCoinsPerVictoryPoint: 3,

  // ---------- Faction abilities ----------
  giantsSpadesPerTransform: 2,
  aurenStrongholdFavors: 1,
  halflingsStrongholdSpades: 3,
  halflingsVictoryPointsPerSpade: 1,
  cultistsStrongholdVictoryPoints: 7,
  cultistsPowerWhenDeclined: 1,
  alchemistsStrongholdPower: 12,
  alchemistsPowerPerSpade: 2,
  alchemistsCoinsPerVictoryPoint: 2,
  darklingsPriestsPerSpade: 1,
  darklingsVictoryPointsPerPriestSpade: 2,
  darklingsPriestExchange: 3,
  fakirsCarpetRange: 1,
  fakirsCarpetPriests: 1,
  carpetVictoryPoints: 4,
  dwarvesTunnelWorkers: 2,
  dwarvesTunnelWorkersWithStronghold: 1,
  tunnelVictoryPoints: 4,
  engineersBridgeWorkers: 2,
  engineersVictoryPointsPerBridge: 3,
  witchesTownVictoryPoints: 5,
  swarmlingsTownWorkers: 3,

  // ---------- Fire & Ice faction abilities ----------
  iceSpadesFromStartingTerrain: 1,
  iceMaidensVictoryPointsPerTemple: 3,
  yetisPowerActionDiscount: 1,
  yetisBigBuildingPower: 4,
  dragonlordsVolcanoTokens: 1,
  dragonlordsVolcanoHomeTokens: 2,
  dragonlordsTokensPerSpade: 1,
  acolytesVolcanoSteps: 3,
  acolytesVolcanoHomeSteps: 4,
  acolytesStepsPerSpade: 1,
  acolytesPriestBonusSteps: 1,
  riverwalkersUnlockCoins: 1,
  riverwalkersUnlockHomeCoins: 2,
  riverwalkersStrongholdBridges: 2,
  shapeshiftCost: 5,
  shapeshiftersTokenVictoryPoints: 1,
  shapeshiftersPowerWhenDeclined: 1,

  // ---------- Fan faction abilities ----------
  architectsBridgePriests: 1,
  architectsMoveBridgeVictoryPoints: 3,
  djinniLamps: 3,
  djinniStartingSteps: 2,
  djinniVictoryPointsPerPriest: 1,
  archivistsPowerPerPassTileCoin: 2,
  timeTravellersTokensToBowlThree: 4,
  prospectorsSpadeCoins: 4,
  prospectorsSpadeCoinsWithStronghold: 3,
  prospectorsVictoryPointsPerSpade: 1,
  prospectorsPowerPerSpade: 1,
  goblinsStartingTreasures: 1,
  goblinsPowerPerDwelling: 1,
  goblinsCoinsPerTradingPost: 2,
  goblinsWorkersPerTemple: 1,
  goblinsStepsForStronghold: 1,
  goblinsStepsForSanctuary: 2,
  wispsStrongholdVictoryPoints: 7,
  chashDallahIncomeTrackTop: 5,
  chashDallahIncomeStepCost: Object.freeze(createCost(2, 2)),
  enlightenedSpadePower: 3,
  enlightenedTokenCoins: 1,
  enlightenedStrongholdPower: 4,
  conspiratorsCoinsPerFavor: 2,
  conspiratorsStrongholdFavors: 1,
  dynionGeifrBuildingPower: 2,
  dynionGeifrStrongholdPriests: 2,
  dynionGeifrPriestWorkers: 2,
  dynionGeifrPriestCoins: 2,
  powerTokens: 12,
  wyrmOfferVictoryPointDiscount: 1,
  atlanteansTownThresholds: Object.freeze([7, 10, 16] as const),
  atlanteansStepsOnEveryTrack: 2,
  atlanteansTownVictoryPoints: 20,
  selkiesRiverDwellingWorkers: 1,
  selkiesRiverDwellingVictoryPoints: 2,
  selkiesShippingBonus: 1,
  selkiesFreeSpades: 1,
  firewalkersPyroBehind: 4,
  firewalkersVolcanoPoints: 4,
  firewalkersVolcanoHomePoints: 6,
  firewalkersPyroPerSpade: 4,
  firewalkersVictoryPointsPerGroup: 1,
  emberStrongholdLava: 2,
  emberUpgradePower: 1,
  changelingsExtraDwellingWorkers: 2,
});

// Shipping upgrades cost 1 priest plus coins. The n-th upgrade scores n + 1 VP (upgradesBefore + 2).
export function shippingUpgradeVictoryPoints(upgradesBefore: number): number {
  return upgradesBefore + 2;
}
