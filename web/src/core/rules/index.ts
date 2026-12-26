export * from './bonus-actions';
export * from './building';
export * from './calculator';
export * from './checks';
export * from './cults';
export * from './edit-position';
export * from './fan-factions';
export * from './free-actions';
export * from './game-setup';
export * from './landscape-sets';
export * from './landscapes';
export * from './landscapes-ikm';
export * from './landscapes-nafghar';
export * from './modes';
export * from './position-checks';
export {
  acceptFreeOffers,
  acceptOffer,
  addTokens,
  applyAnswerPower,
  applyAnswerTokenOffer,
  applyTakePowerAction,
  burnAndSpend,
  gainFrom,
  gainPower as gainPlayerPower,
  neighborsGainPower,
  removeTokens,
  resolveCultists,
} from './power';
export * from './queries';
export * from './rounds';
export * from './rules';
export * from './terrain';
export * from './towns';

import { strongholdHex } from './building';
import { isMidAction } from './checks';
import { priestSlotSteps } from './cults';
import { favorsDue, favorsOver, favorsToClaim } from './edit-position';
import {
  affordableGain,
  changelingLetter,
  changelingTerrain,
  conversionGain,
  dwellingCost,
  dwellingTerrain,
  lavaFlowSoFar,
  rockCanCover,
  rockCanLift,
  scoringTiles,
} from './fan-factions';
import { freeActionIssues } from './free-actions';
import {
  FEWEST_PASS_TILES,
  isStartingStepsTurn,
  lateTerrainChooser,
  MOST_PASS_TILES,
  unchosenPassTiles,
} from './game-setup';
import { landBridgeEdges, spadedLandscapeTargets, spadesFor } from './landscapes';
import { cityPowerNeeded, landscapeShapeshiftTargets } from './landscapes-ikm';
import {
  coinPowerActionCost,
  covenantFavors,
  landscapeIncome,
  miragePriests,
  timeRiftIncome,
} from './landscapes-nafghar';
import { mergeKey, modeName } from './modes';
import { pendingTowns, setupIssues } from './position-checks';
import {
  bonusMove,
  bonusOptions,
  buildCost,
  buildTransformCost,
  canTakeFavor,
  isInRange,
  legalDestinations,
  moveTo,
  powerActionCost,
  powerActionOpen,
  reachCost,
  reachOf,
  shapeshiftTargets,
  spadedBuildTargets,
  spadeTargets,
  skipRange,
  tracksThatCanPay,
  transformChoices,
  transformCost,
  unlockCost,
  upgradeCost,
  volcanoPrice,
} from './queries';
import { roundEndIncome } from './rounds';
import { applyMove, isAction, isEdit } from './rules';
import {
  adjacentHexes,
  bridgeEdges,
  bridgeSpots,
  formableTowns,
  riverTowns,
  townPowerNeeded,
} from './towns';

// Companion namespace mirroring C# `Core.Rules` static API.
export const Rules = {
  apply: applyMove,
  applyMove,
  isAction,
  isEdit,
  mergeKey,
  modeName,
  isMidAction,
  legalDestinations,
  bonusOptions,
  bonusMove,
  moveTo,
  transformChoices,
  spadeTargets,
  spadedBuildTargets,
  shapeshiftTargets,
  transformCost,
  buildTransformCost,
  buildCost,
  upgradeCost,
  volcanoPrice,
  tracksThatCanPay,
  unlockCost,
  powerActionCost,
  powerActionOpen,
  reachCost,
  canTakeFavor,
  isInRange,
  reachOf,
  skipRange,
  fewestPassTiles: FEWEST_PASS_TILES,
  mostPassTiles: MOST_PASS_TILES,
  unchosenPassTiles,
  lateTerrainChooser,
  isStartingStepsTurn,
  strongholdHex,
  priestSlotSteps,
  freeActionIssues,
  adjacentHexes,
  bridgeEdges,
  bridgeSpots,
  townPowerNeeded,
  formableTowns,
  riverTowns,
  roundEndIncome,
  favorsDue,
  favorsToClaim,
  favorsOver,
  pendingTowns,
  setupIssues,
  spadedLandscapeTargets,
  spadesFor,
  landBridgeEdges,
  cityPowerNeeded,
  landscapeShapeshiftTargets,
  coinPowerActionCost,
  landscapeIncome,
  timeRiftIncome,
  covenantFavors,
  miragePriests,
  scoringTiles,
  dwellingCost,
  conversionGain,
  affordableGain,
  lavaFlowSoFar,
  rockCanCover,
  rockCanLift,
  changelingLetter,
  changelingTerrain,
  dwellingTerrain,
} as const;
