import { buildingNoun, upgradedFrom } from '../data/buildings';
import { CONFIG, shippingUpgradeVictoryPoints } from '../data/config';
import { hasOffer, LandscapeOffer, type BonusActionId, type Faction } from '../data/enums';
import {
  factionFavorsFor,
  factionHasShipping,
  factionMaxShipping,
  factionMaxSpadeUpgrades,
  factionShippingUpgradeCost,
  factionSpadeUpgradeCost,
  factionSpadeUpgradeVictoryPoints,
  factionStartingShipping,
} from '../data/factions';
import { LANDSCAPES_CONFIG } from '../data/landscapes';
import { layoutContains } from '../data/map-layout';
import type { GameEvent } from '../moves/game-events';
import {
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  BuildDwellingMove,
  UpgradeBuildingMove,
  UpgradeShippingMove,
  UpgradeSpadesMove,
} from '../moves/moves';
import { ZERO_COST, type Cost } from '../state/cost';
import {
  hasLandscape,
  isInGame,
  lavaAt,
  playerOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import { piecesEqual, type Piece } from '../state/piece';
import {
  playerBank,
  playerCanBuildOn,
  playerKind,
  playerPay,
  playerSpadesNeeded,
  rightmostEmptySlot,
  withPlayerBank,
} from '../state/player-state';
import { checkBonusAction, markBonusActionUsed } from './bonus-actions';
import { checkAction, checkHexTarget, checkLeftmostInBank } from './checks';
import { earnFavors, payPriest } from './cults';
import {
  architectsDiscount,
  changelingLetter,
  changelingTerrain,
  checkDwellingAvailable,
  checkSpadePower,
  coverRock,
  dwellingCost,
  dwellingTerrain,
  onFanStrongholdBuilt,
  oweLava,
  roundTilePoints,
  selkiesRiverDwelling,
  snowShamansFreeUpgrade,
  wispsSpade,
} from './fan-factions';
import {
  landscapeShippingUpgrade,
  landscapeSpadeUpgrade,
  offerPortal,
  spadesFor,
} from './landscapes';
import { isIkm } from './landscapes-ikm';
import { addTokens, gainPower, neighborsGainPower } from './power';
import { upgradeCost } from './queries';
import { debtWarning, favorPoints, gainVictoryPoints, name } from './rules';
import {
  checkTransformTo,
  checkVolcanoPrice,
  gainSpades,
  makeVolcano,
  payForReach,
  transform,
} from './terrain';
import { freeBridges, freeShippingUpgrade } from './towns';

// ---------- Dwellings ----------

export function applyBuildDwelling(state: GameState, move: BuildDwellingMove): MoveResult {
  return buildDwellingWith(state, move, 0);
}

// freeSpades: spades the transform gets for nothing (the Selkies' stronghold action).
export function buildDwellingWith(
  state: GameState,
  move: BuildDwellingMove,
  freeSpades: number,
): MoveResult {
  const dwelling = move.dwelling;
  if (dwelling.kind !== 'Dwelling') {
    return moveRejected(state, 'That piece is not a dwelling.');
  }
  const refusal = checkAction(state, dwelling.owner);
  if (refusal !== null) return refusal;

  const owner = dwelling.owner;
  const player = playerOf(state, owner);
  const bankRefusal = checkDwellingAvailable(state, dwelling);
  if (bankRefusal !== null) return bankRefusal;
  if (
    owner === 'Selkies' &&
    layoutContains(state.layout, move.hex) &&
    state.hexTerrain[move.hex] === 'River'
  ) {
    return selkiesRiverDwelling(state, dwelling, move.hex);
  }
  const { refusal: hexRefusal, reach } = checkHexTarget(state, owner, move.hex, true);
  if (hexRefusal !== null) return hexRefusal;

  const terrain = state.hexTerrain[move.hex]!;
  const target = dwellingTerrain(state, dwelling); // the Changelings': the dwelling's own terrain
  const needsTransform =
    owner === 'Changelings' ? terrain !== target : !playerCanBuildOn(player, terrain);
  if (needsTransform && owner === 'Riverwalkers') {
    return moveRejected(
      state,
      `The ${name(owner)} can't transform terrain, and haven't unlocked ${terrain} (a priest still stands on it on their wheel).`,
    );
  }
  if (needsTransform && owner === 'Geologists') {
    return moveRejected(
      state,
      `The ${name(owner)} can't transform terrain: they build on a terrain a glowing rock could cover (their ring's, or next to a covered one on their wheel).`,
    );
  }
  const kind = playerKind(player);
  if (needsTransform && kind === 'Volcano') {
    const volcanoRefusal =
      checkTransformTo(state, owner, move.hex, 'Volcano') ??
      checkVolcanoPrice(state, owner, move.hex);
    if (volcanoRefusal !== null) return volcanoRefusal;
  } else if (needsTransform && playerSpadesNeeded(player, terrain, target!) === null) {
    return moveRejected(state, `${terrain} cannot be transformed.`);
  }
  const discount = architectsDiscount(state, owner, move.hex); // only when a dwelling is built there
  if (needsTransform && kind !== 'Volcano') {
    const paidSpades = Math.max(
      0,
      (spadesFor(state, owner, move.hex, target!) ?? 0) - discount - freeSpades,
    );
    const powerRefusal = checkSpadePower(state, owner, paidSpades);
    if (powerRefusal !== null) return powerRefusal;
  }

  // Reach the hex (carpet or tunnel), make it the terrain the faction builds on (paying every spade, or the
  // volcano faction's price), then build.
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next = payForReach(state, owner, move.hex, reach, events, warnings);
  if (needsTransform && kind === 'Volcano') {
    next = makeVolcano(next, owner, move.hex, events);
  } else if (needsTransform) {
    next = transform(next, owner, move.hex, target!, freeSpades, events, warnings, discount);
  }
  next = placeDwelling(next, dwelling, move.hex, dwellingCost(next, owner, move.hex), events);
  if (owner === 'Geologists') {
    // a rock covers the terrain built on
    next = coverRock(next, owner, terrain, events);
  }
  warnings.push(...debtWarning(playerOf(next, owner)));
  return moveOkWithIssues(next, events, warnings);
}

// Takes the dwelling from its bank, pays the cost, builds on the hex (already home terrain), and applies
// everything a new dwelling triggers. Marks the action as taken.
// The caller has already checked that all of this is allowed.
export function placeDwelling(
  state: GameState,
  dwelling: Piece,
  hex: number,
  cost: Cost,
  events: GameEvent[],
): GameState {
  const player = playerOf(state, dwelling.owner);
  const extra = player.extraDwelling !== null && piecesEqual(player.extraDwelling, dwelling);
  const fromSlot = extra
    ? player.dwellingBank.length
    : player.dwellingBank.findIndex((p) => p !== null && piecesEqual(p, dwelling));
  const paid = playerPay(player, cost);
  let built;
  if (extra) {
    built = { ...paid, extraDwelling: null };
  } else {
    const nextBank = player.dwellingBank.slice();
    nextBank[fromSlot] = null;
    built = { ...paid, dwellingBank: nextBank };
  }

  const nextMap = state.map.slice();
  nextMap[hex] = dwelling;
  let next: GameState = {
    ...withPlayer(state, built),
    map: nextMap,
    actionTaken: true,
  };
  events.push({ kind: 'DwellingBuilt', dwelling, fromSlot, hex });
  next = neighborsGainPower(next, dwelling.owner, hex, events);
  next = gainVictoryPoints(
    next,
    dwelling.owner,
    roundTilePoints(next, dwelling.owner, (tile) =>
      tile.scoredBuildings.includes('Dwelling') ? tile.victoryPointsPerBuilding : 0,
    ),
    events,
    { kind: 'RoundTile' },
    { kind: 'OnHex', hex },
  );
  return favorPoints(next, dwelling.owner, (f) => f.victoryPointsPerDwelling, hex, events);
}

// ---------- Upgrading a building ----------

export function applyUpgradeBuilding(state: GameState, move: UpgradeBuildingMove): MoveResult {
  return upgrade(state, move.building, move.hex, null, move.returnBesideStronghold ?? false);
}

// Every upgrade works the same way; the kind of the new building says which one it is.
// bonus: null for a normal upgrade (the player's action, paid); otherwise the bonus action that
// makes it free (and is then used up).
// returnBeside: Changelings with their stronghold, a dwelling going back beside it (UpgradeBuilding).
export function upgrade(
  state: GameState,
  building: Piece,
  hex: number,
  bonus: BonusActionId | null,
  returnBeside = false,
): MoveResult {
  const owner = building.owner;
  const fromKind = upgradedFrom(building.kind);
  if (fromKind === null) {
    return moveRejected(
      state,
      'Only trading posts, temples, strongholds and sanctuaries are built by upgrading.',
    );
  }
  const refusal =
    bonus !== null ? checkBonusAction(state, owner, bonus) : checkAction(state, owner);
  if (refusal !== null) return refusal;

  const player = playerOf(state, owner);
  const noun = buildingNoun(building.kind);
  const fromNoun = buildingNoun(fromKind);
  const bank = playerBank(player, building.kind);
  const bankRefusal = checkLeftmostInBank(state, bank, building, noun);
  if (bankRefusal !== null) return bankRefusal;
  if (!layoutContains(state.layout, hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  const replaced = state.map[hex] ?? null;
  if (replaced === null) {
    return moveRejected(state, `There is no ${fromNoun} there to upgrade.`);
  }
  if (replaced.owner !== owner) {
    return moveRejected(state, `That building belongs to the ${name(replaced.owner)}.`);
  }
  if (replaced.kind !== fromKind) {
    return moveRejected(state, `Only a ${fromNoun} can be upgraded to a ${noun}.`);
  }
  if (owner === 'KingdomOfEmber' && fromKind === 'Dwelling' && lavaAt(state, hex) > 0) {
    return moveRejected(
      state,
      "A dwelling with lava under it (more than one volcano tile) can't be upgraded.",
    );
  }
  if (owner === 'Selkies' && state.hexTerrain[hex] === 'River') {
    return moveRejected(state, `The ${name(owner)}' dwellings on rivers can't be upgraded.`);
  }
  if (owner === 'Changelings' && changelingLetter(building) !== changelingLetter(replaced)) {
    return moveRejected(
      state,
      `The ${name(owner)}' next ${noun} is ${changelingTerrain(player, building)}: it can only replace a ${fromNoun} of that colour.`,
    );
  }

  // The replaced building comes off the map and goes back to the rightmost empty slot of its own
  // bank, covering that slot's income again. A slot is always free: it came out of that bank.
  // Changelings with their stronghold: a dwelling may go back beside it instead (and must, with its row full).
  const fromBank = playerBank(player, fromKind);
  const rightmost = rightmostEmptySlot(fromBank);
  const besideStronghold =
    owner === 'Changelings' &&
    fromKind === 'Dwelling' &&
    player.strongholdBank.every((slot) => slot === null) &&
    player.extraDwelling === null &&
    (returnBeside || rightmost === null);
  if (returnBeside && !besideStronghold) {
    return moveRejected(
      state,
      'Only the Changelings, with their stronghold, put a dwelling back beside it, and only into its empty spot.',
    );
  }
  const returnSlot = besideStronghold ? fromBank.length : rightmost!;
  const fromSlot = bank.findIndex((p) => p !== null && piecesEqual(p, building));
  const cost = bonus === null ? upgradeCost(state, building.kind, owner, hex) : ZERO_COST;
  const nextToBank = bank.slice();
  nextToBank[fromSlot] = null;
  let upgraded = withPlayerBank(playerPay(player, cost), building.kind, nextToBank);
  if (besideStronghold) {
    upgraded = { ...upgraded, extraDwelling: replaced };
  } else {
    const nextFromBank = fromBank.slice();
    nextFromBank[returnSlot] = replaced;
    upgraded = withPlayerBank(upgraded, fromKind, nextFromBank);
  }

  const events: GameEvent[] = [
    { kind: 'BuildingUpgraded', building, fromSlot, hex },
    { kind: 'BuildingReturned', building: replaced, fromHex: hex, toSlot: returnSlot },
  ];
  const warnings: Issue[] = bonus === null ? [...debtWarning(upgraded)] : [...NO_ISSUES];
  const nextMap = state.map.slice();
  nextMap[hex] = building;
  let next: GameState = {
    ...withPlayer(state, upgraded),
    map: nextMap,
    actionTaken: true,
  };
  for (let i = 0; i < cost.priests; i++) {
    // the Enlightened's buildings cost priests
    next = payPriest(next, owner, events, warnings);
  }
  // Upgrading counts as building on that hex, so neighbours gain power as for a new dwelling.
  next = neighborsGainPower(next, owner, hex, events);
  if (building.kind === 'TradingPost') {
    next = favorPoints(next, owner, (f) => f.victoryPointsPerTradingPost, hex, events);
  }
  next = earnFavors(next, owner, factionFavorsFor(owner, building.kind), events, warnings);
  next = gainVictoryPoints(
    next,
    owner,
    roundTilePoints(next, owner, (tile) =>
      tile.scoredBuildings.includes(building.kind) ? tile.victoryPointsPerBuilding : 0,
    ),
    events,
    { kind: 'RoundTile' },
    { kind: 'OnHex', hex },
  );
  if (building.kind === 'Stronghold') {
    next = onStrongholdBuilt(next, owner, hex, events, warnings);
  }
  // Goblins: a treasure with every temple and sanctuary.
  if (owner === 'Goblins' && (building.kind === 'Temple' || building.kind === 'Sanctuary')) {
    const treasures = playerOf(next, owner).treasures + 1;
    next = withPlayer(next, { ...playerOf(next, owner), treasures });
    events.push({ kind: 'TreasureGained', faction: owner, treasures });
  }
  // Wisps: a free spade with every trading post, for a hex next to it.
  if (owner === 'Wisps' && building.kind === 'TradingPost') {
    next = wispsSpade(next, owner, hex, events, warnings);
  }
  // Kingdom of Ember: 1 power and a lava tile under a dwelling with every upgrade.
  if (owner === 'KingdomOfEmber') {
    next = gainPower(next, owner, CONFIG.emberUpgradePower, 'Upgrade', events);
    next = oweLava(next, owner, 1, false, events, warnings);
  }
  // Ice Maidens with their Winterfall: a spade with every temple, spent at once.
  if (building.kind === 'Temple' && owner === 'IceMaidens' && hasLandscape(next, owner)) {
    next = gainSpades(
      { ...next, spadedHexes: [], winterfallTempleHex: isIkm(next) ? hex : null },
      owner,
      LANDSCAPES_CONFIG.iceMaidensSpadesPerTemple,
      events,
      warnings,
      { kind: 'OnHex', hex },
    );
  }
  if (bonus !== null) {
    next = markBonusActionUsed(next, owner, bonus);
  }

  return moveOkWithIssues(next, events, warnings);
}

// What a faction's stronghold does at once when it is built (its lasting effects follow from strongholdBuilt).
function onStrongholdBuilt(
  state: GameState,
  faction: Faction,
  hex: number,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  switch (faction) {
    case 'Auren':
      return earnFavors(state, faction, CONFIG.aurenStrongholdFavors, events, warnings);
    case 'Halflings':
      return gainSpades(
        { ...state, spadedHexes: [], rewardSpades: true },
        faction,
        CONFIG.halflingsStrongholdSpades,
        events,
        undefined,
        { kind: 'OnHex', hex },
      );
    case 'Cultists':
      return gainVictoryPoints(
        state,
        faction,
        CONFIG.cultistsStrongholdVictoryPoints,
        events,
        { kind: 'OnHex', hex },
        { kind: 'OnHex', hex },
      );
    case 'Alchemists': {
      // A reward after the action: held (powerHeld) until the Alchemists take it (TakeHeldPower), at the latest at End turn.
      const p = playerOf(state, faction);
      return withPlayer(state, { ...p, powerHeld: p.powerHeld + CONFIG.alchemistsStrongholdPower });
    }
    case 'Darklings': {
      const p = playerOf(state, faction);
      return withPlayer(state, { ...p, priestExchangesLeft: CONFIG.darklingsPriestExchange });
    }
    case 'Mermaids':
      return freeShippingUpgrade(state, faction, { kind: 'OnHex', hex }, events, warnings);
    case 'Dragonlords':
      return addTokens(state, faction, 1, state.players.length, events);
    case 'Riverwalkers':
      return freeBridges(
        state,
        faction,
        CONFIG.riverwalkersStrongholdBridges,
        hex,
        events,
        warnings,
      );
    case 'ChaosMagicians':
      return offerPortal(state, faction, events);
    default:
      return onFanStrongholdBuilt(state, faction, hex, events, warnings);
  }
}

// The hex of the faction's stronghold on the map, if built.
export function strongholdHex(state: GameState, faction: Faction): number | null {
  for (let hex = 0; hex < state.map.length; hex++) {
    const piece = state.map[hex];
    if (
      piece !== null &&
      piece !== undefined &&
      piece.kind === 'Stronghold' &&
      piece.owner === faction
    ) {
      return hex;
    }
  }
  return null;
}

// ---------- Shipping and spade upgrades ----------

export function applyUpgradeShipping(state: GameState, move: UpgradeShippingMove): MoveResult {
  if (
    isInGame(state, move.player) &&
    hasOffer(playerOf(state, move.player).landscapeOffers, LandscapeOffer.Shipping)
  ) {
    return landscapeShippingUpgrade(state, move.player);
  }
  if (move.player === 'SnowShamans' && isInGame(state, move.player)) {
    return snowShamansFreeUpgrade(state, move.player, true);
  }
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (!factionHasShipping(move.player)) {
    return moveRejected(state, `The ${name(move.player)} have no shipping to upgrade.`);
  }
  if (player.shipping >= factionMaxShipping(move.player)) {
    return moveRejected(
      state,
      `The ${name(move.player)} are already at their highest shipping (${player.shipping}).`,
    );
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  const upgradesBefore = player.shipping - factionStartingShipping(move.player);
  let next = payPriest(state, move.player, events, warnings);
  const upgradeCostDef = factionShippingUpgradeCost(move.player);
  for (let i = 0; i < upgradeCostDef.priests; i++) {
    // the Geologists' second priest
    next = payPriest(next, move.player, events, warnings);
  }
  const paid = {
    ...playerPay(playerOf(next, move.player), upgradeCostDef),
    shipping: player.shipping + 1,
  };
  next = { ...withPlayer(next, paid), actionTaken: true };
  events.push({ kind: 'ShippingUpgraded', faction: move.player, level: paid.shipping });
  next = gainVictoryPoints(
    next,
    move.player,
    shippingUpgradeVictoryPoints(upgradesBefore),
    events,
    { kind: 'Shipping' },
    { kind: 'Shipping' },
  );
  warnings.push(...debtWarning(paid));
  return moveOkWithIssues(next, events, warnings);
}

export function applyUpgradeSpades(state: GameState, move: UpgradeSpadesMove): MoveResult {
  if (
    isInGame(state, move.player) &&
    hasOffer(playerOf(state, move.player).landscapeOffers, LandscapeOffer.Spades)
  ) {
    return landscapeSpadeUpgrade(state, move.player);
  }
  if (move.player === 'SnowShamans' && isInGame(state, move.player)) {
    return snowShamansFreeUpgrade(state, move.player, false);
  }
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (factionMaxSpadeUpgrades(move.player) === 0) {
    return moveRejected(state, `The ${name(move.player)} cannot upgrade their spades.`);
  }
  if (player.spadeUpgrades >= factionMaxSpadeUpgrades(move.player)) {
    return moveRejected(state, `The ${name(move.player)} cannot upgrade their spades any further.`);
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next = payPriest(state, move.player, events, warnings);
  const paid = {
    ...playerPay(playerOf(next, move.player), factionSpadeUpgradeCost(move.player)),
    spadeUpgrades: player.spadeUpgrades + 1,
  };
  next = { ...withPlayer(next, paid), actionTaken: true };
  next = gainVictoryPoints(
    next,
    move.player,
    factionSpadeUpgradeVictoryPoints(move.player),
    events,
    { kind: 'Spades' },
    { kind: 'Spades' },
  );
  warnings.push(...debtWarning(paid));
  return moveOkWithIssues(next, events, warnings);
}
