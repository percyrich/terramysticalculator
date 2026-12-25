import { upgradedFrom } from '../data/buildings';
import { CONFIG, shippingUpgradeVictoryPoints } from '../data/config';
import {
  addOffer,
  hasOffer,
  LandscapeOffer,
  removeOffer,
  TRACK_INDEX,
  type Faction,
  type PieceKind,
  type Terrain,
} from '../data/enums';
import {
  factionBuildingPower,
  factionHasShipping,
  factionMaxShipping,
  factionMaxSpadeUpgrades,
  factionShippingUpgradeCost,
  factionSpadeUpgradeCost,
  factionSpadeUpgradeVictoryPoints,
  factionStartingShipping,
  factionTownVictoryPoints,
} from '../data/factions';
import {
  hasLandscapeInGame,
  landscapeName,
  landscapeOnRiver,
  landscapeOnRiverForASpade,
  landscapePrerequisite,
  landscapePrerequisiteText,
} from '../data/landscape-sets';
import { LANDSCAPES_CONFIG, officialLandscapeName } from '../data/landscapes';
import { layoutContains, layoutHexCount, layoutNeighbors } from '../data/map-layout';
import { roundTileVictoryPointsFor } from '../data/round-tiles';
import { isBasicTerrain } from '../data/terrains';
import type { GameEvent, PointsArea } from '../moves/game-events';
import {
  moveOk,
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  ChooseTownBonusMove,
  DeclineLandscapeBonusMove,
  LandscapeShapeshiftMove,
  PlaceLandscapeMove,
  TakeCoinInsteadMove,
} from '../moves/moves';
import {
  gameOptionsOf,
  hasLandscape,
  hexesBuiltOnBy,
  isHexOccupied,
  isInGame,
  landscapeHex,
  playerOf,
  spadesPending,
  withPlayer,
  type GameState,
} from '../state/game-state';
import { createPiece } from '../state/piece';
import {
  playerBuildTerrain,
  playerCanBuildOn,
  playerHome,
  playerPay,
  playerSpadesNeeded,
} from '../state/player-state';
import { checkAction, checkHexTarget, checkTurn } from './checks';
import { climbTrack, payPriest, trackRewards } from './cults';
import { roundTilePoints } from './fan-factions';
import {
  anotherSpadeUpgrade,
  cityPowerNeeded,
  isIkm,
  landedIkm,
  landscapeShapeshiftTargets,
} from './landscapes-ikm';
import { landedNafghar } from './landscapes-nafghar';
import { buildingsIn } from './position-checks';
import {
  acceptFreeOffers,
  addTokens,
  gainPower,
  neighborsGainPower,
  resolveCultists,
} from './power';
import { shapeshiftTargets, spadedBuildTargets, tracksThatCanPay } from './queries';
import { debtWarning, favorPoints, gainVictoryPoints, name } from './rules';
import {
  applySpendSpades,
  changeTerrain,
  checkTransformTo,
  checkVolcanoPrice,
  endSpadingIfNothingLeft,
  makeVolcano,
  payForReach,
  paySpades,
  transform,
} from './terrain';
import { adjacentHexes, isTown, ownsBuildingAt, townPowerNeeded, type HexEdge } from './towns';

// The Special Landscapes expansion (GameOptions.landscapes; landscapes.ts has the names, prerequisites and numbers).
// A special landscape is a structure with power 1 (PieceKind 'Landscape' on the map): it counts for reach, towns,
// neighbors' power both ways, networks and the final scoring tiles, but is none of the building kinds and is never
// upgraded.

// ---------- Placing ----------

export function applyPlaceLandscape(state: GameState, move: PlaceLandscapeMove): MoveResult {
  const faction = move.player;
  const hex = move.hex;
  if (!gameOptionsOf(state).landscapes) {
    return moveRejected(state, 'The special landscapes are not in this game.');
  }
  if (!isInGame(state, faction)) {
    return moveRejected(state, `The ${name(faction)} are not in the game.`);
  }
  const player = playerOf(state, faction);
  const landscape = landscapeName(state, faction);
  if (hasOffer(player.landscapeOffers, LandscapeOffer.Portal)) {
    return placePortal(state, faction, hex);
  }
  if (state.phase === 'RoundEndSpades') {
    return moveRejected(
      state,
      "A special landscape can't be placed with spades from the end of a round.",
    );
  }
  const turnRefusal = checkTurn(state, faction);
  if (turnRefusal !== null) return turnRefusal;
  if (hasLandscape(state, faction)) {
    return moveRejected(state, `The ${name(faction)} have already placed their ${landscape}.`);
  }
  if (faction === 'ChaosMagicians' && !isIkm(state)) {
    return moveRejected(
      state,
      `The ${name(faction)} place their ${landscape} only as their stronghold is built.`,
    );
  }
  const missing = prerequisiteMissing(state, faction);
  if (missing !== null) {
    return moveRejected(state, missing);
  }
  if (!layoutContains(state.layout, hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (isHexOccupied(state, hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }
  if (state.placedKeys.some((key) => key.hex === hex)) {
    return moveRejected(state, 'A key lies on that hex.');
  }
  if (landscapeOnRiver(state, faction)) {
    return placeOnRiver(state, faction, hex);
  }
  if (state.hexTerrain[hex] === 'River') {
    return moveRejected(state, `The ${name(faction)}' ${landscape} goes on land.`);
  }
  const build = playerBuildTerrain(player);
  if (build === null) {
    return moveRejected(state, `The ${name(faction)} have no home terrain yet.`);
  }
  const spending = spadesPending(state) && state.activePlayer === faction;
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next: GameState;

  // A hex just transformed into the faction's terrain (a transform, free spades or the sandstorm):
  // laid instead of the dwelling that could now be built there.
  if (spending && state.spadedHexes.includes(hex)) {
    if (!playerCanBuildOn(player, state.hexTerrain[hex]!)) {
      return moveRejected(state, `The ${landscape} can only go on a hex just made ${build}.`);
    }
    next = landed({ ...state, landscapeBatchHex: hex }, faction, hex, events, warnings);
    if (faction === 'Acolytes') {
      next = altarInsteadOfVolcano(next, faction, events);
    }
    if (playerOf(next, faction).spadesOwed === 0) {
      next = endSpadingIfNothingLeft(next, faction, events, warnings);
    }
    return moveOkWithIssues(next, events, warnings);
  }
  if (playerCanBuildOn(player, state.hexTerrain[hex]!)) {
    return moveRejected(
      state,
      `The ${landscape} is laid instead of a terrain tile: only a hex being transformed into ${build} can take it.`,
    );
  }

  // With free spades: spent as SpendSpades would, into the faction's terrain.
  if (spending && player.spadesOwed > 0) {
    const spent = applySpendSpades(state, {
      $type: 'SpendSpades',
      player: faction,
      hex,
      to: build,
    });
    if (!spent.accepted) return spent;
    events.push(...spent.events);
    warnings.push(...spent.issues);
    next = landed({ ...spent.state, landscapeBatchHex: hex }, faction, hex, events, warnings);
    if (spadesPending(next) && playerOf(next, faction).spadesOwed === 0) {
      next = endSpadingIfNothingLeft(next, faction, events, warnings);
    }
    return moveOkWithIssues(next, events, warnings);
  }

  // As the turn's action: the transform paid as usual (the Acolytes 3 steps whatever the terrain).
  const actionRefusal = checkAction(state, faction);
  if (actionRefusal !== null) return actionRefusal;
  const { refusal: hexRefusal, reach } = checkHexTarget(state, faction, hex, true);
  if (hexRefusal !== null) return hexRefusal;
  const terrainRefusal = checkTransformTo(state, faction, hex, build);
  if (terrainRefusal !== null) return terrainRefusal;
  if (faction === 'Dragonlords') {
    const priceRefusal = checkVolcanoPrice(state, faction, hex);
    if (priceRefusal !== null) return priceRefusal;
  }
  if (
    faction === 'Acolytes' &&
    tracksThatCanPay(state, faction, LANDSCAPES_CONFIG.acolytesSteps).length === 0
  ) {
    return moveRejected(
      state,
      `The ${name(faction)} need ${LANDSCAPES_CONFIG.acolytesSteps} steps on one track to pay for their ${landscape}.`,
    );
  }

  next = payForReach(state, faction, hex, reach, events, warnings);
  if (faction === 'Acolytes') {
    next = changeTerrain(next, hex, 'Volcano', events);
    const current = playerOf(next, faction);
    next = withPlayer(next, {
      ...current,
      cultStepsToPay: current.cultStepsToPay + LANDSCAPES_CONFIG.acolytesSteps,
      altarStepsToPay: true,
    });
  } else if (faction === 'Dragonlords') {
    next = makeVolcano(next, faction, hex, events);
  } else {
    next = transform(next, faction, hex, build, 0, events, warnings);
  }
  next = landed({ ...next, actionTaken: true }, faction, hex, events, warnings);
  warnings.push(...debtWarning(playerOf(next, faction)));
  return moveOkWithIssues(next, events, warnings);
}

// The Acolytes' Altar laid on a hex just made Volcano: it costs 3 steps whatever the terrain.
// Steps still owed for that transform pay for the Altar (no more than 3); steps already paid
// beyond 3 come back to the track they were paid from (no power for them).
function altarInsteadOfVolcano(state: GameState, faction: Faction, events: GameEvent[]): GameState {
  const player = playerOf(state, faction);
  if (player.cultStepsToPay > 0) {
    return withPlayer(state, {
      ...player,
      cultStepsToPay: Math.min(player.cultStepsToPay, LANDSCAPES_CONFIG.acolytesSteps),
      altarStepsToPay: true,
    });
  }
  const paid = player.volcanoStepsPaid;
  if (paid === null) return state;
  let next = withPlayer(state, { ...player, volcanoStepsPaid: null });
  if (paid.steps <= LANDSCAPES_CONFIG.acolytesSteps) return next;
  const before = playerOf(next, faction).trackSteps[TRACK_INDEX[paid.track]]!;
  const climbed = climbTrack(
    next,
    faction,
    paid.track,
    paid.steps - LANDSCAPES_CONFIG.acolytesSteps,
    events,
  );
  next = climbed.state;
  events.push({
    kind: 'TrackAdvanced',
    faction,
    track: paid.track,
    stepsBefore: before,
    stepsAfter: climbed.after,
  });
  return next;
}

// Witches with Raven's Blunder: the town bonus chosen, 5 VP or 3 steps on a track (with the power the track gives).
export function applyChooseTownBonus(state: GameState, move: ChooseTownBonusMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  const hex = player.witchesTownBonusHex;
  if (hex === null) {
    return moveRejected(state, `The ${name(move.player)} have no town bonus to choose.`);
  }
  const events: GameEvent[] = [];
  let next = withPlayer(state, { ...player, witchesTownBonusHex: null });
  if (move.track !== null) {
    const track = move.track;
    const before = playerOf(next, move.player).trackSteps[TRACK_INDEX[track]]!;
    // the town's own reward (mayBorrow: false)
    const climbed = climbTrack(
      next,
      move.player,
      track,
      LANDSCAPES_CONFIG.witchesTownSteps,
      events,
      false,
    );
    next = climbed.state;
    events.unshift({
      kind: 'TrackAdvanced',
      faction: move.player,
      track,
      stepsBefore: before,
      stepsAfter: climbed.after,
    });
    next = trackRewards(next, move.player, before, climbed.after, events);
  } else {
    next = gainVictoryPoints(
      next,
      move.player,
      factionTownVictoryPoints(move.player),
      events,
      { kind: 'Portrait' },
      { kind: 'KeyOn', hex },
    );
  }
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// The Mermaids' and Riverwalkers': a river hex next to one of their structures (not by a bridge), for 1 spade
// (Mermaids; a free one while spending them) or 1 priest (Riverwalkers).
function placeOnRiver(state: GameState, faction: Faction, hex: number): MoveResult {
  const landscape = landscapeName(state, faction);
  if (state.hexTerrain[hex] !== 'River') {
    return moveRejected(state, `The ${name(faction)}' ${landscape} goes on a river hex.`);
  }
  if (!layoutNeighbors(state.layout, hex).some((n) => ownsBuildingAt(state, faction, n))) {
    return moveRejected(
      state,
      `The ${landscape} must go next to one of the ${name(faction)}' structures.`,
    );
  }
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next: GameState;
  if (
    landscapeOnRiverForASpade(state, faction) &&
    spadesPending(state) &&
    state.activePlayer === faction &&
    playerOf(state, faction).spadesOwed > 0
  ) {
    events.push({
      kind: 'SpadesSpent',
      faction,
      hex,
      from: 'River',
      to: 'River',
      freeSpades: LANDSCAPES_CONFIG.mermaidsSpades,
      paidSpades: 0,
    });
    const current = playerOf(state, faction);
    next = {
      ...withPlayer(state, {
        ...current,
        spadesOwed: current.spadesOwed - LANDSCAPES_CONFIG.mermaidsSpades,
      }),
      spadedHexes: [...state.spadedHexes, hex],
      landscapeBatchHex: hex,
    };
    next = scoreSpades(next, faction, hex, LANDSCAPES_CONFIG.mermaidsSpades, events);
    next = landed(next, faction, hex, events, warnings);
    if (playerOf(next, faction).spadesOwed === 0) {
      next = endSpadingIfNothingLeft(next, faction, events, warnings);
    }
    return moveOkWithIssues(next, events, warnings);
  }
  const refusal = checkAction(state, faction);
  if (refusal !== null) return refusal;
  if (landscapeOnRiverForASpade(state, faction)) {
    next = paySpades(state, faction, hex, LANDSCAPES_CONFIG.mermaidsSpades, events, warnings);
    next = scoreSpades(next, faction, hex, LANDSCAPES_CONFIG.mermaidsSpades, events);
  } else {
    next = payPriest(state, faction, events, warnings);
  }
  next = landed({ ...next, actionTaken: true }, faction, hex, events, warnings);
  warnings.push(...debtWarning(playerOf(next, faction)));
  return moveOkWithIssues(next, events, warnings);
}

// The round tile's VP for spades used without a terrain changing (the Coral Reef's spade).
function scoreSpades(
  state: GameState,
  faction: Faction,
  hex: number,
  spades: number,
  events: GameEvent[],
): GameState {
  return gainVictoryPoints(
    state,
    faction,
    spades * roundTilePoints(state, faction, (tile) => tile.victoryPointsPerSpade),
    events,
    { kind: 'RoundTile' },
    { kind: 'OnHex', hex },
  );
}

// The Chaos Magicians' portal, offered as their stronghold is built: on any free Wasteland hex, for nothing.
function placePortal(state: GameState, faction: Faction, hex: number): MoveResult {
  const refusal = checkTurn(state, faction);
  if (refusal !== null) return refusal;
  if (!layoutContains(state.layout, hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (state.hexTerrain[hex] !== 'Wasteland') {
    return moveRejected(state, `The ${officialLandscapeName(faction)} goes on a Wasteland hex.`);
  }
  if (isHexOccupied(state, hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  const current = playerOf(state, faction);
  let next = withPlayer(state, {
    ...current,
    landscapeOffers: removeOffer(current.landscapeOffers, LandscapeOffer.Portal),
  });
  next = landed(next, faction, hex, events, warnings);
  return moveOkWithIssues(next, events, warnings);
}

// The landscape is on the hex (already paid for): neighbors are offered power, and what the faction gains at once.
export function landed(
  state: GameState,
  faction: Faction,
  hex: number,
  events: GameEvent[],
  _warnings: Issue[],
): GameState {
  const piece = createPiece(faction, 'Landscape', 0);
  const nextMap = state.map.slice();
  nextMap[hex] = piece;
  let next: GameState = { ...state, map: nextMap };
  events.push({ kind: 'LandscapePlaced', landscape: piece, hex });
  next = neighborsGainPower(next, faction, hex, events);
  const here: PointsArea = { kind: 'Landscape', hex };
  const ikm = landedIkm(next, faction, events); // IKM's revisions, where they differ (landscapes-ikm.ts)
  if (ikm !== null) return ikm;
  const nafghar = landedNafghar(next, faction, hex, events); // Nafghar's (landscapes-nafghar.ts)
  if (nafghar !== null) return nafghar;
  const player = playerOf(next, faction);
  switch (faction) {
    case 'Darklings': // the Camp counts as a dwelling for the tiles that score dwellings
      next = gainVictoryPoints(
        next,
        faction,
        roundTilePoints(next, faction, (tile) => roundTileVictoryPointsFor(tile, 'Dwelling')),
        events,
        { kind: 'RoundTile' },
        here,
      );
      next = favorPoints(next, faction, (f) => f.victoryPointsPerDwelling, hex, events);
      break;
    case 'Alchemists': {
      let upgrades: LandscapeOffer = LandscapeOffer.None;
      if (factionHasShipping(faction) && player.shipping < factionMaxShipping(faction)) {
        upgrades = addOffer(upgrades, LandscapeOffer.Shipping);
      }
      if (player.spadeUpgrades < factionMaxSpadeUpgrades(faction)) {
        upgrades = addOffer(upgrades, LandscapeOffer.Spades);
      }
      next = offer(next, faction, upgrades, events);
      break;
    }
    case 'Giants':
      if (player.spadeUpgrades < factionMaxSpadeUpgrades(faction)) {
        next = withPlayer(next, { ...player, spadeUpgrades: player.spadeUpgrades + 1 });
        next = gainVictoryPoints(
          next,
          faction,
          factionSpadeUpgradeVictoryPoints(faction),
          events,
          { kind: 'Spades' },
          here,
        );
      }
      break;
    case 'Yetis':
      next = addTokens(next, faction, 3, LANDSCAPES_CONFIG.yetisTokens, events);
      break;
    case 'Shapeshifters':
      if (shapeshiftTargets(next, faction).length > 0) {
        next = offer(next, faction, LandscapeOffer.Shapeshift, events);
      }
      break;
  }
  return next;
}

export function offer(
  state: GameState,
  faction: Faction,
  landscapeOffer: LandscapeOffer,
  events: GameEvent[],
): GameState {
  if (landscapeOffer === LandscapeOffer.None) return state;
  events.push({ kind: 'LandscapeBonusOffered', faction, offer: landscapeOffer });
  const current = playerOf(state, faction);
  return withPlayer(state, {
    ...current,
    landscapeOffers: addOffer(current.landscapeOffers, landscapeOffer),
  });
}

// The Chaos Magicians' stronghold built: their portal is offered, if it can go anywhere.
export function offerPortal(state: GameState, faction: Faction, events: GameEvent[]): GameState {
  if (!gameOptionsOf(state).landscapes || hasLandscape(state, faction) || isIkm(state)) {
    // (IKM: placed like any landscape)
    return state;
  }
  const hexCount = layoutHexCount(state.layout);
  let hasEmptyWasteland = false;
  for (let hex = 0; hex < hexCount; hex++) {
    if (state.hexTerrain[hex] === 'Wasteland' && !isHexOccupied(state, hex)) {
      hasEmptyWasteland = true;
      break;
    }
  }
  if (!hasEmptyWasteland) return state;
  return offer(state, faction, LandscapeOffer.Portal, events);
}

// Why the faction can't place its landscape yet (its prerequisite isn't on the map), or null.
function prerequisiteMissing(state: GameState, faction: Faction): string | null {
  const needed = landscapePrerequisite(state, faction);
  if (needed === null) return null;
  let have = 0;
  for (const hex of hexesBuiltOnBy(state, faction)) {
    if (state.map[hex]!.kind === needed.kind) have++;
  }
  return have >= needed.count
    ? null
    : `The ${name(faction)} need ${landscapePrerequisiteText(state, faction)} on the map before placing their ${landscapeName(state, faction)}.`;
}

// Setup's check: a higher building of the same line counts (a sanctuary was a temple; a temple or stronghold was a
// trading post).
export function prerequisiteMetInSetup(state: GameState, faction: Faction): boolean {
  const needed = landscapePrerequisite(state, faction);
  if (needed === null) return true;
  const above = (kind: PieceKind, wanted: PieceKind): boolean => {
    if (kind === wanted) return true;
    const from = upgradedFrom(kind);
    return from !== null && above(from, wanted);
  };
  let count = 0;
  for (const hex of hexesBuiltOnBy(state, faction)) {
    const kind = state.map[hex]!.kind;
    if (kind !== 'Landscape' && above(kind, needed.kind)) count++;
  }
  return count >= needed.count;
}

// While free spades are being spent in the main phase: the hexes just transformed that could take the faction's
// landscape instead of a dwelling.
export function spadedLandscapeTargets(state: GameState, faction: Faction): number[] {
  if (
    !gameOptionsOf(state).landscapes ||
    state.phase !== 'Playing' ||
    !isInGame(state, faction) ||
    hasLandscape(state, faction) ||
    (faction === 'ChaosMagicians' && !isIkm(state)) ||
    landscapeOnRiver(state, faction) ||
    !hasLandscapeInGame(state, faction) ||
    prerequisiteMissing(state, faction) !== null
  ) {
    return [];
  }
  const player = playerOf(state, faction);
  return state.spadedHexes.filter(
    (hex) => !isHexOccupied(state, hex) && playerCanBuildOn(player, state.hexTerrain[hex]!),
  );
}

// Something can still go on a hex just transformed: a dwelling, or the landscape.
export function spadingOpen(state: GameState, faction: Faction): boolean {
  return (
    spadedBuildTargets(state, faction).length > 0 ||
    spadedLandscapeTargets(state, faction).length > 0
  );
}

// ---------- What the landscape offers ----------

export function applyDeclineLandscapeBonus(
  state: GameState,
  move: DeclineLandscapeBonusMove,
): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (player.landscapeOffers === LandscapeOffer.None) {
    return moveRejected(
      state,
      `The ${name(move.player)} have nothing from their landscape to decline.`,
    );
  }
  return moveOk(withPlayer(state, { ...player, landscapeOffers: LandscapeOffer.None }));
}

// Shapeshifters: the Spectral Polestar's free move of their home terrain.
export function applyLandscapeShapeshift(
  state: GameState,
  move: LandscapeShapeshiftMove,
): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (!hasOffer(player.landscapeOffers, LandscapeOffer.Shapeshift)) {
    return moveRejected(state, `The ${name(move.player)} have no free move of their home terrain.`);
  }
  if (!isBasicTerrain(move.to)) {
    return moveRejected(
      state,
      `The ${name(move.player)}' home must be one of the seven basic terrains, not ${move.to}.`,
    );
  }
  if (isIkm(state)) {
    const targets = landscapeShapeshiftTargets(state, move.player);
    if (!targets.includes(move.to)) {
      return moveRejected(
        state,
        `The ${name(move.player)}' home can move only to ${targets.join(' or ')}.`,
      );
    }
  }
  const owner = state.players.find((other) => playerHome(other) === move.to);
  if (owner !== undefined) {
    return moveRejected(
      state,
      owner.faction === move.player
        ? `${move.to} already is the ${name(move.player)}' home terrain.`
        : `${move.to} is the ${name(owner.faction)}' home terrain.`,
    );
  }
  const next = withPlayer(state, {
    ...player,
    shapeshifterHome: move.to,
    landscapeOffers: removeOffer(player.landscapeOffers, LandscapeOffer.Shapeshift),
    polestarReturnHome: isIkm(state) ? playerHome(player) : null, // IKM: back at their next pass
  });
  return moveOk(next);
}

// Alchemists: the Gloomy Workshop's shipping upgrade, without the priest and not an action.
export function landscapeShippingUpgrade(state: GameState, faction: Faction): MoveResult {
  const refusal = checkTurn(state, faction);
  if (refusal !== null) return refusal;
  const player = playerOf(state, faction);
  const events: GameEvent[] = [];
  const upgradesBefore = player.shipping - factionStartingShipping(faction);
  const paid = {
    ...playerPay(player, factionShippingUpgradeCost(faction)),
    shipping: player.shipping + 1,
    landscapeOffers: removeOffer(player.landscapeOffers, LandscapeOffer.Shipping),
  };
  events.push({ kind: 'ShippingUpgraded', faction, level: paid.shipping });
  const next = gainVictoryPoints(
    withPlayer(state, paid),
    faction,
    shippingUpgradeVictoryPoints(upgradesBefore),
    events,
    { kind: 'Shipping' },
    { kind: 'Shipping' },
  );
  return moveOkWithIssues(next, events, debtWarning(paid));
}

// Alchemists: the Gloomy Workshop's spade upgrade, without the priest and not an action.
export function landscapeSpadeUpgrade(state: GameState, faction: Faction): MoveResult {
  const refusal = checkTurn(state, faction);
  if (refusal !== null) return refusal;
  const player = playerOf(state, faction);
  const events: GameEvent[] = [];
  let paid = {
    ...playerPay(player, factionSpadeUpgradeCost(faction)),
    spadeUpgrades: player.spadeUpgrades + 1,
    landscapeOffers: removeOffer(player.landscapeOffers, LandscapeOffer.Spades),
  };
  paid = anotherSpadeUpgrade(paid); // IKM: the second one, if offered (landscapes-ikm.ts)
  const next = gainVictoryPoints(
    withPlayer(state, paid),
    faction,
    factionSpadeUpgradeVictoryPoints(faction),
    events,
    { kind: 'Spades' },
    { kind: 'Spades' },
  );
  return moveOkWithIssues(next, events, debtWarning(paid));
}

// ---------- Nomads: the Trading Camp ----------

// A build on this hex is next to the Nomads' Trading Camp (as power offers count adjacency: bridges too).
export function campNextTo(state: GameState, faction: Faction, hex: number): boolean {
  if (faction !== 'Nomads') return false;
  const camp = landscapeHex(state, faction);
  return camp !== null && adjacentHexes(state, faction, hex).includes(camp);
}

// The Nomads answer a power offer from a build next to their Trading Camp with exactly 1 coin (no VP paid).
export function applyTakeCoinInstead(state: GameState, move: TakeCoinInsteadMove): MoveResult {
  const player = move.player;
  if (state.powerOffers.length === 0 || state.powerOffers.every((o) => o.player !== player)) {
    return moveRejected(state, `The ${name(player)} have no power offer to answer.`);
  }
  const first = state.powerOffers[0]!;
  if (first.player !== player) {
    return moveRejected(state, `The ${name(first.player)} answer their power offer first.`);
  }
  if (!campNextTo(state, player, first.hex)) {
    return moveRejected(
      state,
      "Only a build next to the Nomads' Trading Camp can be answered with a coin.",
    );
  }
  const events: GameEvent[] = [];
  const current = playerOf(state, player);
  const coins = current.coins + 1;
  const next: GameState = {
    ...withPlayer(state, { ...current, coins }),
    powerOffers: state.powerOffers.slice(1),
  };
  return moveOkWithIssues(
    resolveCultists(acceptFreeOffers(next, events), events),
    events,
    NO_ISSUES,
  );
}

// ---------- Other abilities ----------

// Spades this faction needs to turn the hex into `to` (playerSpadesNeeded), 1 fewer (at least 1) for the
// Halflings next to their Driller.
export function spadesFor(
  state: GameState,
  faction: Faction,
  hex: number,
  to: Terrain,
): number | null {
  const spades = playerSpadesNeeded(playerOf(state, faction), state.hexTerrain[hex]!, to);
  if (spades !== null && spades > 1 && faction === 'Halflings') {
    const driller = landscapeHex(state, faction);
    if (driller !== null && layoutNeighbors(state.layout, driller).includes(hex)) {
      return Math.max(1, spades - LANDSCAPES_CONFIG.halflingsSpadesSaved);
    }
  }
  return spades;
}

// Dwarves with their Great Tunnel: spades between rounds may tunnel (no workers paid).
export function tunnelsBetweenRounds(state: GameState, faction: Faction): boolean {
  return faction === 'Dwarves' && hasLandscape(state, faction);
}

// Engineers with their Bridge Tower: land bridges from it, along the edge between the two hexes at each of its
// corners, to the hex beyond (on the map, not a river), whatever those two hexes are. hexA < hexB.
export function landBridgeEdges(state: GameState, faction: Faction): HexEdge[] {
  if (faction !== 'Engineers' || !isInGame(state, faction)) return [];
  const tower = landscapeHex(state, faction);
  if (tower === null) return [];
  const edges: HexEdge[] = [];
  const around = layoutNeighbors(state.layout, tower);
  for (const a of around) {
    const neighborsA = layoutNeighbors(state.layout, a);
    for (const b of around) {
      if (a >= b || !neighborsA.includes(b)) continue;
      const neighborsB = layoutNeighbors(state.layout, b);
      const beyond = neighborsA.filter((n) => n !== tower && neighborsB.includes(n));
      if (beyond.length === 1 && state.hexTerrain[beyond[0]!] !== 'River') {
        const target = beyond[0]!;
        edges.push({ hexA: Math.min(tower, target), hexB: Math.max(tower, target) });
      }
    }
  }
  return edges;
}

// Acolytes with their Altar: power for every reward step left on the way down a track.
export function descentRewards(
  state: GameState,
  faction: Faction,
  before: number,
  after: number,
  events: GameEvent[],
): GameState {
  let next = state;
  for (const { step, power } of CONFIG.trackPowerRewards) {
    if (after < step && step <= before) {
      next = gainPower(next, faction, power, 'Track', events);
    }
  }
  return next;
}

// Swarmlings with their Breeding Ground: the town holding it takes another key (city, metropolis, megacity) once its
// buildings' power reaches the town power times one more than the keys it holds (7: 14, 21, 28).
export function cityGrows(
  state: GameState,
  faction: Faction,
  group: readonly number[],
  powerNeeded: number,
): boolean {
  if (faction !== 'Swarmlings') return false;
  const ground = landscapeHex(state, faction);
  if (ground === null || !group.includes(ground)) return false;
  let keys = 0;
  for (const key of state.placedKeys) {
    if (key.owner === faction && group.includes(key.hex)) keys++;
  }
  let power = 0;
  for (const hex of group) {
    power += factionBuildingPower(faction, state.map[hex]!.kind);
  }
  return (
    keys >= 1 &&
    keys < LANDSCAPES_CONFIG.swarmlingsMaxKeys &&
    power >= cityPowerNeeded(state, powerNeeded, keys + 1)
  );
}

// Setup: a Swarmlings' group with their Breeding Ground may hold up to 4 keys, each with power for it.
export function cityKeysFit(
  state: GameState,
  faction: Faction,
  group: readonly number[],
  keys: number,
): boolean {
  if (faction !== 'Swarmlings') return false;
  const ground = landscapeHex(state, faction);
  if (
    ground === null ||
    !group.includes(ground) ||
    keys < 2 ||
    keys > LANDSCAPES_CONFIG.swarmlingsMaxKeys
  ) {
    return false;
  }
  const buildings = buildingsIn(state, group);
  const needed = townPowerNeeded(state, faction);
  let power = 0;
  for (const hex of buildings) {
    power += factionBuildingPower(faction, state.map[hex]!.kind);
  }
  return isTown(state, faction, buildings, needed) && power >= cityPowerNeeded(state, needed, keys);
}
