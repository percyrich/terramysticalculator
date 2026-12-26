import { buildingNoun } from '../data/buildings';
import { CONFIG } from '../data/config';
import {
  TRACK_INDEX,
  TRACKS,
  type BonusActionId,
  type Faction,
  type PieceKind,
  type Terrain,
} from '../data/enums';
import {
  factionBuildingCost,
  factionBuildingPower,
  factionMaxShipping,
  factionMaxSpadeUpgrades,
  incomeTrackVictoryPoints,
} from '../data/factions';
import { FAVOR_COUNT, FAVORS, favorTilesEqual } from '../data/favors';
import { layoutContains, layoutHexCount, layoutNeighbors } from '../data/map-layout';
import { ROUND_TILES, type RoundTileDefinition } from '../data/round-tiles';
import { isBasicTerrain, TERRAIN_WHEEL } from '../data/terrains';
import type { GameEvent, SafeOpenedEvent } from '../moves/game-events';
import {
  moveOk,
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  AdvanceIncomeTrackMove,
  AdvancePyroMove,
  BonusCoinsForTradingPostsMove,
  BonusFourPowerMove,
  BonusMoveBridgeMove,
  BonusMoveRockMove,
  BonusRiverTokensMove,
  BonusSelkiesBuildMove,
  BonusSwapFavorMove,
  BonusTokensToBowlThreeMove,
  BuyPowerTokenMove,
  ChooseChangelingTerrainsMove,
  ChooseForSafeMove,
  LetLavaFlowMove,
  Move,
  MoveRockMove,
  PlaceFreeDwellingMove,
  PlaceLavaMove,
  SkipFreeDwellingMove,
  SpendTreasureMove,
  StoreInTreasuryMove,
  SwapTracksMove,
  TakeStartingStepsMove,
} from '../moves/moves';
import { addCost, createCost, ZERO_COST, type Cost } from '../state/cost';
import {
  bridgesLeft,
  currentRoundTile,
  hexesBuiltOnBy,
  isBridged,
  isHexOccupied,
  isInGame,
  isOthersHome,
  lavaAt,
  neutralsOf,
  playerOf,
  takenTerrains,
  withPlayer,
  wyrmTokenHexes,
  type GameState,
} from '../state/game-state';
import { bridgesEqual, type Bridge } from '../state/game-state-parts';
import {
  createIncome,
  formatIncome,
  incomesEqual,
  isZeroIncome,
  type Income,
} from '../state/income';
import { piecesEqual, type Piece } from '../state/piece';
import {
  playerBuildTerrain,
  playerHoldsFavor,
  playerNextBuilding,
  playerPay,
  playerSpadePower,
  playerStrongholdBuilt,
  rockCanCover,
  rockCanLift,
  rockList,
  safePriestList,
  type PlayerState,
} from '../state/player-state';
import {
  addPowerTokens,
  canBurnPower,
  createPower,
  powerTotal,
  removePowerTokens,
} from '../state/power';
import { checkBonusAction, markBonusActionUsed } from './bonus-actions';
import { buildDwellingWith, placeDwelling, strongholdHex } from './building';
import { checkAction, checkFreeAction, checkLeftmostInBank, checkTurn } from './checks';
import {
  climbTrack,
  descendTrack,
  earnFavors,
  gainPriest,
  takeFavorTile,
  takePriestFromSupply,
  trackRewards,
} from './cults';
import {
  afterSpecialTerrains,
  afterStartingSteps,
  isStartingStepsTurn,
  lateTerrainChooser,
  pastStartingTown,
} from './game-setup';
import {
  atlanteansThreshold,
  bridgeheadDiscount,
  esotericVault,
  glacialWardenWorkers,
  grandEyriePoints,
  independentDistrictPosts,
} from './landscapes-nafghar';
import { gainPower } from './power';
import { continueAfterRoundEnd, scorePass } from './rounds';
import { debtWarning, gainVictoryPoints, isEdit, name, plural } from './rules';
import { changeTerrain, gainSpades } from './terrain';
import {
  adjacentHexes,
  bridgeEdges,
  bridgeSpots,
  buildingGroups,
  freeShippingUpgrade,
  ownsBuildingAt,
} from './towns';

export { rockCanCover, rockCanLift } from '../state/player-state';

// The fan factions (GameOptions.fanFactions; their boards in factions.ts), one
// section each, in the order of the Faction enum: their own moves and the helpers the rest of the rules call.

// ---------- Strongholds, as they are built ----------

// Fan factions' strongholds, as they are built (with onStrongholdBuilt).
export function onFanStrongholdBuilt(
  state: GameState,
  faction: Faction,
  hex: number,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  switch (faction) {
    case 'Wisps': {
      let next = gainVictoryPoints(
        state,
        faction,
        CONFIG.wispsStrongholdVictoryPoints,
        events,
        { kind: 'OnHex', hex },
        { kind: 'OnHex', hex },
      );
      if (playerNextBuilding(playerOf(next, faction), 'Dwelling') !== null) {
        const hexCount = layoutHexCount(next.layout);
        let hasEmptyLake = false;
        for (let h = 0; h < hexCount; h++) {
          if (next.hexTerrain[h] === 'Lake' && !isHexOccupied(next, h)) {
            hasEmptyLake = true;
            break;
          }
        }
        if (hasEmptyLake) {
          events.push({ kind: 'FreeDwellingOffered', faction });
          next = withPlayer(next, { ...playerOf(next, faction), lakeDwellingOwed: true });
        }
      }
      return next;
    }
    case 'Conspirators':
      return earnFavors(state, faction, CONFIG.conspiratorsStrongholdFavors, events, warnings);
    case 'DynionGeifr': {
      let next = state;
      for (let i = 0; i < CONFIG.dynionGeifrStrongholdPriests; i++) {
        next = gainPriest(next, faction, events, warnings);
      }
      return next;
    }
    case 'ChildrenOfTheWyrm': {
      // the tokens burned so far come back, into bowl 1: a reward after the action,
      // held until they take it (TakeHeldPower), at the latest at End turn
      const player = playerOf(state, faction);
      const back = Math.max(0, CONFIG.powerTokens - powerTotal(player.power));
      return back === 0
        ? state
        : withPlayer(state, { ...player, tokensHeld: player.tokensHeld + back });
    }
    case 'KingdomOfEmber':
      return oweLava(state, faction, CONFIG.emberStrongholdLava, true, events, warnings);
    case 'SnowShamans': {
      const masses = iceMasses(state).filter((mass) => mass.some((h) => !isHexOccupied(state, h)));
      if (
        masses.length === 0 ||
        playerNextBuilding(playerOf(state, faction), 'Dwelling') === null
      ) {
        return state;
      }
      events.push({ kind: 'IceDwellingsOffered', faction, masses: masses.length });
      return withPlayer(state, {
        ...playerOf(state, faction),
        iceMassesOwed: masses,
      });
    }
    default:
      return state;
  }
}

// ---------- Architects ----------

// Architects: a bridge of theirs moved to another spot a new bridge could go; +3 VP.
export function applyBonusMoveBridge(state: GameState, move: BonusMoveBridgeMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'MoveBridge' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  const from: Bridge = {
    owner: move.player,
    hexA: Math.min(move.fromA, move.fromB),
    hexB: Math.max(move.fromA, move.fromB),
  };
  const toA = Math.min(move.toA, move.toB);
  const toB = Math.max(move.toA, move.toB);
  const fromIndex = state.bridges.findIndex((b) => bridgesEqual(b, from));
  if (fromIndex < 0) {
    return moveRejected(state, `The ${name(move.player)} have no bridge there.`);
  }
  if (toA === from.hexA && toB === from.hexB) {
    return moveRejected(state, 'Move the bridge somewhere else.');
  }
  const liftedBridges = state.bridges.slice();
  liftedBridges.splice(fromIndex, 1);
  const lifted: GameState = { ...state, bridges: liftedBridges };
  if (!bridgeSpots(lifted, move.player).some((edge) => edge.hexA === toA && edge.hexB === toB)) {
    return moveRejected(state, "A new bridge couldn't go there.");
  }
  const to: Bridge = { owner: move.player, hexA: toA, hexB: toB };
  let next: GameState = {
    ...lifted,
    bridges: [...lifted.bridges, to],
    actionTaken: true,
  };
  // A town the move splits: the part holding its key stays a town, whatever its power; every other part is in no
  // town any more and may form another (as on BGA: 661421495 #394 -> #475, 738842993 #370 -> #371;
  // as the Kingdom of Ember's lava).
  const warnings: Issue[] = [];
  next = leaveKeylessTownParts(next, move.player, warnings);

  const events: GameEvent[] = [{ kind: 'BridgeMoved', from, to }];
  next = gainVictoryPoints(
    next,
    move.player,
    CONFIG.architectsMoveBridgeVictoryPoints,
    events,
    { kind: 'OnBridge', bridge: to },
    { kind: 'OnBridge', bridge: to },
  );
  next = markBonusActionUsed(next, move.player, bonus);
  return moveOkWithIssues(next, events, warnings);
}

// The faction's town hexes in parts still joined together (touching or bridged): a part holding none of their keys
// leaves its town (townHexes), with a Note.
function leaveKeylessTownParts(state: GameState, faction: Faction, warnings: Issue[]): GameState {
  const player = playerOf(state, faction);
  const leaving = new Set<number>();
  for (const part of joinedParts(state, player.townHexes)) {
    if (!state.placedKeys.some((key) => key.owner === faction && part.includes(key.hex))) {
      for (const hex of part) leaving.add(hex);
    }
  }
  if (leaving.size === 0) return state;
  warnings.push({
    severity: 'Note',
    message: `Part of a town of the ${name(faction)} is cut off from its key: its structures may form another.`,
  });
  return withPlayer(state, {
    ...player,
    townHexes: player.townHexes.filter((hex) => !leaving.has(hex)),
  });
}

// Architects: spades saved transforming this hex to build on it: one per bridge of theirs from it to one of their
// structures.
export function architectsDiscount(state: GameState, faction: Faction, hex: number): number {
  if (faction !== 'Architects') return 0;
  let sum = 0;
  for (const bridge of state.bridges) {
    if (bridge.owner !== faction) continue;
    if (bridge.hexA === hex && ownsBuildingAt(state, faction, bridge.hexB)) {
      sum += bridgeheadDiscount(state, faction, bridge.hexB); // (Nafghar's Bridgehead: 2)
    } else if (bridge.hexB === hex && ownsBuildingAt(state, faction, bridge.hexA)) {
      sum += bridgeheadDiscount(state, faction, bridge.hexA);
    }
  }
  return sum;
}

// Architects: the power their bridges add to a town (1 each, at either end of it).
export function bridgePower(state: GameState, faction: Faction, hexes: readonly number[]): number {
  if (faction !== 'Architects') return 0;
  let count = 0;
  for (const bridge of state.bridges) {
    if (bridge.owner === faction && (hexes.includes(bridge.hexA) || hexes.includes(bridge.hexB))) {
      count++;
    }
  }
  return count;
}

// ---------- Treasurers ----------

// Treasurers: some of what they just received into the Safe.
export function applyStoreInTreasury(state: GameState, move: StoreInTreasuryMove): MoveResult {
  const refusal = safeRefusal(state, move.player, move.coins, move.workers, move.priests);
  if (refusal !== null) return moveRejected(state, refusal);
  const player = playerOf(state, move.player);
  const keepCount = player.priests.length - move.priests;
  const priests = player.priests.slice(keepCount); // the top ones
  const stored: PlayerState = {
    ...player,
    coins: player.coins - move.coins,
    workers: player.workers - move.workers,
    priests: player.priests.slice(0, keepCount),
    safeCoins: player.safeCoins + move.coins,
    safeWorkers: player.safeWorkers + move.workers,
    safePriests: [...safePriestList(player), ...priests],
  };
  // The rest stays out: the offer is settled (nothing at all stored: declined).
  let next: GameState = {
    ...withPlayer(state, stored),
    treasuryOffer: null,
    treasuryChosen: null,
  };
  if (!state.safeOpeningHeld) return moveOk(next);
  // A round-end cult reward settled: the round's end goes on (round-end spades, then the next round: the Safe opens).
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  next = continueAfterRoundEnd({ ...next, safeOpeningHeld: false }, events, warnings);
  return moveOkWithIssues(next, events, warnings);
}

// Treasurers: what is going into the Safe so far (settled later by StoreInTreasury).
export function applyChooseForSafe(state: GameState, move: ChooseForSafeMove): MoveResult {
  const refusal = safeRefusal(state, move.player, move.coins, move.workers, move.priests);
  if (refusal !== null) return moveRejected(state, refusal);
  const chosen = createIncome(move.coins, move.workers, move.priests, 0);
  const now: Income | null = isZeroIncome(chosen) ? null : chosen;
  if (nullableIncomesEqual(now, state.treasuryChosen)) {
    return moveRejected(state, 'That is already what is going into the Safe.');
  }
  return moveOk({ ...state, treasuryChosen: now });
}

function nullableIncomesEqual(a: Income | null, b: Income | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return incomesEqual(a, b);
}

// Why this can't go into the Treasurers' Safe now (null: it can).
function safeRefusal(
  state: GameState,
  faction: Faction,
  coins: number,
  workers: number,
  priests: number,
): string | null {
  if (faction !== 'Treasurers' || !isInGame(state, faction)) {
    return 'Only the Treasurers have a Safe.';
  }
  const treasuryOffer = state.treasuryOffer;
  if (treasuryOffer === null) {
    return `The ${name(faction)} have received nothing they could put in their Safe just now.`;
  }
  if (coins < 0 || workers < 0 || priests < 0) {
    return 'Nothing can be taken out of the Safe.';
  }
  if (
    coins > treasuryOffer.coins ||
    workers > treasuryOffer.workers ||
    priests > treasuryOffer.priests
  ) {
    return `Only what was just received can go in: ${formatIncome(treasuryOffer)}.`;
  }
  const player = playerOf(state, faction);
  if (coins > player.coins || workers > player.workers || priests > player.priests.length) {
    return `The ${name(faction)} don't have that much.`;
  }
  return null;
}

// As a round begins, before income: the Treasurers' Safe emptied, everything in it doubled (this isn't receiving).
export function openSafe(state: GameState, events: GameEvent[], warnings: Issue[]): GameState {
  if (!isInGame(state, 'Treasurers')) return state;
  const player = playerOf(state, 'Treasurers');
  const priests = safePriestList(player);
  if (player.safeCoins === 0 && player.safeWorkers === 0 && priests.length === 0) return state;
  let next = withPlayer(state, {
    ...player,
    coins: player.coins + 2 * player.safeCoins,
    workers: player.workers + 2 * player.safeWorkers,
    priests: [...player.priests, ...priests],
    safeCoins: 0,
    safeWorkers: 0,
    safePriests: null,
  });
  for (let i = 0; i < priests.length; i++) {
    // the doubling: as many again from the supply (as far as it goes)
    next = takePriestFromSupply(next, 'Treasurers', events, warnings);
  }
  events.push({
    kind: 'SafeOpened',
    faction: 'Treasurers',
    coins: 2 * player.safeCoins,
    workers: 2 * player.safeWorkers,
    priests: 2 * priests.length,
  });
  return next;
}

// With their stronghold, the Treasurers' conversions while an offer waits: allowed, and what they give joins it.
export function treasurersConverting(state: GameState, move: Move): boolean {
  if (
    state.treasuryOffer === null ||
    !isInGame(state, 'Treasurers') ||
    !playerStrongholdBuilt(playerOf(state, 'Treasurers'))
  ) {
    return false;
  }
  switch (move.$type) {
    case 'ConvertPowerToCoin':
    case 'ConvertPowerToWorker':
    case 'ConvertPowerToPriest':
    case 'ConvertPriestToWorker':
    case 'ConvertWorkerToCoin':
    case 'BurnPower':
      return move.player === 'Treasurers';
    default:
      return false;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// After every move: what the Treasurers may put in their Safe now (apply then holds everything else until they
// settle it: StoreInTreasury). Their income (set by beginRound) right after the round begins; with their
// stronghold, every coin, worker and priest the move gave them (round-end cult rewards too; not what their Safe
// gives back), and their conversions may go on before it is settled, each one's gain added to the offer.
// Never in the last round (the Safe would never open). Setup mode's edits offer nothing.
export function treasuryOfferAfter(
  before: GameState,
  move: Move,
  after: GameState,
  events: readonly GameEvent[],
): GameState {
  if (
    move.$type === 'StoreInTreasury' ||
    move.$type === 'ChooseForSafe' ||
    move.$type === 'TakeFromSafe'
  ) {
    // (Nafghar's Emergency Department and Mint: not received)
    return after;
  }
  if (isEdit(move)) {
    return {
      ...after,
      treasuryOffer: before.treasuryOffer,
      treasuryChosen: before.treasuryChosen,
    };
  }
  let offer: Income | null = null;
  if (after.phase === 'Playing' && after.round < CONFIG.rounds && isInGame(after, 'Treasurers')) {
    if (playerStrongholdBuilt(playerOf(after, 'Treasurers')) && isInGame(before, 'Treasurers')) {
      const was = playerOf(before, 'Treasurers');
      const now = playerOf(after, 'Treasurers');
      const opened = events.find((e): e is SafeOpenedEvent => e.kind === 'SafeOpened');
      let gained = createIncome(
        Math.max(0, now.coins - was.coins - (opened?.coins ?? 0)),
        Math.max(0, now.workers - was.workers - (opened?.workers ?? 0)),
        Math.max(0, now.priests.length - was.priests.length - (opened?.priests ?? 0)),
        0,
      );
      if (treasurersConverting(before, move) && before.treasuryOffer !== null) {
        const held = before.treasuryOffer;
        // A conversion while an offer waits: its gain joins the offer, which never holds more than they have
        // (a converted worker or priest leaves it).
        gained = createIncome(
          clamp(held.coins + gained.coins, 0, Math.max(0, now.coins)),
          clamp(held.workers + gained.workers, 0, Math.max(0, now.workers)),
          clamp(held.priests + gained.priests, 0, now.priests.length),
          0,
        );
      }
      if (!isZeroIncome(gained)) {
        offer = gained;
      }
    } else if (events.some((e) => e.kind === 'IncomeReceived' && e.faction === 'Treasurers')) {
      offer = after.treasuryOffer; // set by beginRound
    }
  }
  // What was chosen for the Safe so far, as far as the offer now goes (nothing without one).
  let chosen: Income | null =
    offer !== null && after.treasuryChosen !== null
      ? createIncome(
          Math.min(after.treasuryChosen.coins, offer.coins),
          Math.min(after.treasuryChosen.workers, offer.workers),
          Math.min(after.treasuryChosen.priests, offer.priests),
          0,
        )
      : null;
  if (chosen !== null && isZeroIncome(chosen)) {
    chosen = null;
  }
  return nullableIncomesEqual(after.treasuryOffer, offer) &&
    nullableIncomesEqual(after.treasuryChosen, chosen)
    ? after
    : { ...after, treasuryOffer: offer, treasuryChosen: chosen };
}

// ---------- Djinni ----------

// Djinni: a lamp for two trackers trading tracks, each keeping its step (no power for the one going up).
export function applySwapTracks(state: GameState, move: SwapTracksMove): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Djinni') {
    return moveRejected(state, 'Only the Djinni swap their trackers.');
  }
  const player = playerOf(state, move.player);
  if (player.lamps === 0) {
    return moveRejected(state, `The ${name(move.player)} have no magic lamp left.`);
  }
  if (move.a === move.b) {
    return moveRejected(state, 'Choose two different tracks.');
  }
  const idxA = TRACK_INDEX[move.a];
  const idxB = TRACK_INDEX[move.b];
  const a = player.trackSteps[idxA]!;
  const b = player.trackSteps[idxB]!;
  if (a === b) {
    return moveRejected(
      state,
      `The ${name(move.player)} are on the same step of both tracks: nothing would change.`,
    );
  }
  const topTaken = (trackIdx: number): boolean =>
    state.players.some(
      (other) => other.faction !== move.player && other.trackSteps[trackIdx] === CONFIG.trackMax,
    );
  if ((a === CONFIG.trackMax && topTaken(idxB)) || (b === CONFIG.trackMax && topTaken(idxA))) {
    return moveRejected(state, 'Someone else already holds the top of that track.');
  }

  const steps = player.trackSteps.slice();
  steps[idxA] = b;
  steps[idxB] = a;
  let next: GameState = {
    ...withPlayer(state, { ...player, trackSteps: steps, lamps: player.lamps - 1 }),
    actionTaken: true,
  };
  const nextArrivals = next.trackArrivals.slice();
  for (const trackIdx of [idxA, idxB]) {
    // each arrives last on its new step
    const order = nextArrivals[trackIdx]!.slice();
    const pos = order.indexOf(move.player);
    if (pos >= 0) order.splice(pos, 1);
    order.push(move.player);
    nextArrivals[trackIdx] = order;
  }
  next = { ...next, trackArrivals: nextArrivals };
  return moveOk(next);
}

// Djinni: their 2 starting steps on one track, at their turn among the last starting placements (isStartingStepsTurn).
export function applyTakeStartingSteps(state: GameState, move: TakeStartingStepsMove): MoveResult {
  const afterTown = pastStartingTown(state, move.player);
  if (
    !isInGame(afterTown, move.player) ||
    playerOf(afterTown, move.player).startingStepsOwed === 0
  ) {
    return moveRejected(afterTown, `The ${name(move.player)} have no starting steps to take.`);
  }
  if (afterTown.activePlayer !== move.player || !isStartingStepsTurn(afterTown)) {
    return moveRejected(
      afterTown,
      `The ${name(move.player)} take their starting steps in turn order with the last starting buildings.`,
    );
  }
  const player = playerOf(afterTown, move.player);
  const events: GameEvent[] = [];
  const before = player.trackSteps[TRACK_INDEX[move.track]]!;
  let next = withPlayer(afterTown, { ...player, startingStepsOwed: 0 });
  const climbed = climbTrack(next, move.player, move.track, player.startingStepsOwed, events);
  next = climbed.state;
  events.unshift({
    kind: 'TrackAdvanced',
    faction: move.player,
    track: move.track,
    stepsBefore: before,
    stepsAfter: climbed.after,
  });
  return moveOkWithIssues(afterStartingSteps(next), events, NO_ISSUES);
}

// ---------- Archivists ----------

// Archivists: taking a pass tile after passing, 2 power per coin on it.
export function archivistsPower(
  state: GameState,
  faction: Faction,
  coins: number,
  events: GameEvent[],
): GameState {
  if (faction === 'Archivists' && state.phase === 'Playing' && coins > 0) {
    const gained = gainPower(
      state,
      faction,
      coins * CONFIG.archivistsPowerPerPassTileCoin,
      'Income',
      events,
    );
    return esotericVault(gained, faction, coins, events); // (Nafghar's Esoteric Vault: a step per coin too)
  }
  return state;
}

// Archivists with their stronghold, after passing: one of their two new tiles, swapped for the one in that place (the
// first, then the second; the first time, the second place is empty). Done once both are taken, or when no tile is
// left that they may take (not one they held when passing: heldPassTiles).
export function takeArchivistsTile(
  state: GameState,
  faction: Faction,
  tile: number,
  events: GameEvent[],
): GameState {
  const slot = state.passTileBank.indexOf(tile);
  const coins = state.passTileCoins[tile] ?? 0;
  const player = playerOf(state, faction);
  const firstPlace = player.passTileOwed;
  events.push({ kind: 'PassTileTaken', faction, tile, fromSlot: slot, coins });
  const left: number[] = [];
  for (const t of state.passTileBank) {
    if (t !== null && t !== tile) left.push(t);
  }
  const back = firstPlace ? player.passTile : player.extraPassTile;
  if (back !== null) left.push(back);
  let taking: PlayerState = firstPlace
    ? { ...player, passTile: tile, passTileOwed: false, coins: player.coins + coins }
    : { ...player, extraPassTile: tile, extraPassTileOwed: false, coins: player.coins + coins };
  const given = player.heldPassTiles ?? [];
  if (
    !taking.passTileOwed &&
    (!taking.extraPassTileOwed || !left.some((other) => !given.includes(other)))
  ) {
    taking = { ...taking, heldPassTiles: null, extraPassTileOwed: false };
  }
  const paddedBank: (number | null)[] = [...left];
  while (paddedBank.length < state.passTileBank.length) {
    paddedBank.push(null);
  }
  const nextCoins = state.passTileCoins.slice();
  nextCoins[tile] = 0;
  const next: GameState = {
    ...withPlayer(state, taking),
    passTileBank: paddedBank,
    passTileCoins: nextCoins,
  };
  return archivistsPower(next, faction, coins, events);
}

// ---------- Time Travellers ----------

// The round tiles whose "during the round" scoring applies to this faction now: this round's (currentRoundTile);
// for the Time Travellers instead the previous and the next round's (round 1's previous is round 6's, round 6's
// next is round 1's). Missing tiles (Calculator's blank rounds) score nothing.
export function scoringTiles(state: GameState, faction: Faction): RoundTileDefinition[] {
  if (faction !== 'TimeTravellers') {
    const current = currentRoundTile(state);
    return current !== null ? [current] : [];
  }
  if (state.phase !== 'Playing' || state.round < 1 || state.round > CONFIG.rounds) {
    return [];
  }
  const rounds = [
    state.round === 1 ? CONFIG.rounds : state.round - 1,
    state.round === CONFIG.rounds ? 1 : state.round + 1,
  ];
  const result: RoundTileDefinition[] = [];
  for (const round of rounds) {
    if (round <= state.chosenRoundTiles.length) {
      result.push(ROUND_TILES[state.chosenRoundTiles[round - 1]!]!);
    }
  }
  return result;
}

// The VP this faction's round tiles give for something (see scoringTiles).
export function roundTilePoints(
  state: GameState,
  faction: Faction,
  points: (tile: RoundTileDefinition) => number,
): number {
  let sum = 0;
  for (const tile of scoringTiles(state, faction)) {
    sum += points(tile);
  }
  return sum;
}

// Time Travellers: up to 4 tokens straight from bowl 1 to bowl 3.
export function applyBonusTokensToBowlThree(
  state: GameState,
  move: BonusTokensToBowlThreeMove,
): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'TokensToBowlThree' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  const power = player.power;
  if (move.count < 1 || move.count > CONFIG.timeTravellersTokensToBowlThree) {
    return moveRejected(state, `Move 1 to ${CONFIG.timeTravellersTokensToBowlThree} tokens.`);
  }
  if (move.count > power.bowl1) {
    return moveRejected(
      state,
      `The ${name(move.player)} have only ${power.bowl1} tokens in bowl 1.`,
    );
  }
  const after = createPower(power.bowl1 - move.count, power.bowl2, power.bowl3 + move.count);
  const events: GameEvent[] = [
    {
      kind: 'PowerGained',
      faction: move.player,
      source: 'Stronghold',
      amount: 2 * move.count,
      before: power,
      after,
    },
  ];
  let next: GameState = {
    ...withPlayer(state, { ...player, power: after }),
    actionTaken: true,
  };
  next = markBonusActionUsed(next, move.player, bonus);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// ---------- Prospectors ----------

// Prospectors: a coin for each opponent's trading post on the map.
export function applyBonusCoinsForTradingPosts(
  state: GameState,
  move: BonusCoinsForTradingPostsMove,
): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'CoinsForTradingPosts' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  let posts = 0;
  for (const piece of state.map) {
    if (piece !== null && piece.kind === 'TradingPost' && piece.owner !== move.player) posts++;
  }
  posts += independentDistrictPosts(state, move.player); // (Nafghar's Independent District: their own too)
  const player = playerOf(state, move.player);
  const newCoins = player.coins + posts;
  let next: GameState = {
    ...withPlayer(state, { ...player, coins: newCoins }),
    actionTaken: true,
  };
  const events: GameEvent[] = [{ kind: 'CoinGained', faction: move.player, newCoins }];
  next = markBonusActionUsed(next, move.player, bonus);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// ---------- Goblins ----------

// Goblins: a treasure for a reward by the number of their buildings of the chosen kind on the map.
export function applySpendTreasure(state: GameState, move: SpendTreasureMove): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Goblins') {
    return moveRejected(state, 'Only the Goblins have treasures.');
  }
  const player = playerOf(state, move.player);
  if (player.treasures === 0) {
    return moveRejected(state, `The ${name(move.player)} have no treasure left.`);
  }
  const count = (kind: PieceKind): number => {
    let total = 0;
    for (const hex of hexesBuiltOnBy(state, move.player)) {
      if (state.map[hex]!.kind === kind) total++;
    }
    return total;
  };

  const events: GameEvent[] = [];
  const spent: PlayerState = { ...player, treasures: player.treasures - 1 };
  let next: GameState;
  switch (move.kind) {
    case 'Dwelling': {
      const n = count('Dwelling');
      if (n <= 0) {
        return moveRejected(
          state,
          `The ${name(move.player)} have no ${buildingNoun(move.kind)} on the map.`,
        );
      }
      next = gainPower(
        withPlayer(state, spent),
        move.player,
        n * CONFIG.goblinsPowerPerDwelling,
        'Income',
        events,
      );
      break;
    }
    case 'TradingPost': {
      const n = count('TradingPost');
      if (n <= 0) {
        return moveRejected(
          state,
          `The ${name(move.player)} have no ${buildingNoun(move.kind)} on the map.`,
        );
      }
      const newCoins = spent.coins + n * CONFIG.goblinsCoinsPerTradingPost;
      next = withPlayer(state, { ...spent, coins: newCoins });
      events.push({ kind: 'CoinGained', faction: move.player, newCoins });
      break;
    }
    case 'Temple': {
      const n = count('Temple');
      if (n <= 0) {
        return moveRejected(
          state,
          `The ${name(move.player)} have no ${buildingNoun(move.kind)} on the map.`,
        );
      }
      next = withPlayer(state, {
        ...spent,
        workers: spent.workers + n * CONFIG.goblinsWorkersPerTemple,
      });
      break;
    }
    case 'Stronghold':
    case 'Sanctuary': {
      const strongholds = count('Stronghold');
      const sanctuaries = count('Sanctuary');
      if (strongholds + sanctuaries <= 0) {
        return moveRejected(
          state,
          `The ${name(move.player)} have no ${buildingNoun(move.kind)} on the map.`,
        );
      }
      const owed =
        strongholds * CONFIG.goblinsStepsForStronghold +
        sanctuaries * CONFIG.goblinsStepsForSanctuary;
      for (let i = 0; i < owed; i++) {
        events.push({ kind: 'CultStepOwed', faction: move.player });
      }
      next = withPlayer(state, { ...spent, cultStepsOwed: spent.cultStepsOwed + owed });
      break;
    }
    default:
      return moveRejected(
        state,
        'Choose dwellings, trading posts, temples, or the stronghold and sanctuary.',
      );
  }
  return moveOkWithIssues({ ...next, actionTaken: true }, events, NO_ISSUES);
}

// ---------- Children of the Wyrm ----------

// Children of the Wyrm: the land hexes joined to this land hex by a chain of their power tokens on rivers (a token
// touching it, then tokens touching each other): adjacent to it for them only.
export function wyrmChainHexes(state: GameState, hex: number): number[] {
  if (state.hexTerrain[hex] === 'River') return [];
  const tokens = new Set<number>(wyrmTokenHexes(state));
  const chain: number[] = layoutNeighbors(state.layout, hex).filter((n) => tokens.has(n));
  const seen = new Set<number>(chain);
  for (let i = 0; i < chain.length; i++) {
    for (const n of layoutNeighbors(state.layout, chain[i]!)) {
      if (tokens.has(n) && !seen.has(n)) {
        seen.add(n);
        chain.push(n);
      }
    }
  }
  const resultSet = new Set<number>();
  const result: number[] = [];
  for (const tokenHex of chain) {
    for (const n of layoutNeighbors(state.layout, tokenHex)) {
      if (n !== hex && state.hexTerrain[n] !== 'River' && !resultSet.has(n)) {
        resultSet.add(n);
        result.push(n);
      }
    }
  }
  return result;
}

// An opponent's structure (or a neutral dwelling) next to this hex, for this faction: touching it, or across a
// bridge, anyone's (as on BGA: 608085870 #326, and Snellman: MtLHiScoreEng1 row 395); for the Children of the Wyrm
// also through their token chains. Without one, trading posts (and all the Wyrm's structures) cost double coins.
export function opponentNext(state: GameState, faction: Faction, hex: number): boolean {
  const neutralHexes = neutralsOf(state).hexes;
  return adjacentHexes(state, faction, hex).some((n) => {
    const piece = state.map[n];
    return (
      (piece !== null && piece !== undefined && piece.owner !== faction) || neutralHexes.includes(n)
    );
  });
}

// What a dwelling on this hex costs this faction: its board's cost, the coins doubled for the Children of the Wyrm
// with no opponent next to it.
export function dwellingCost(state: GameState, faction: Faction, hex: number): Cost {
  const cost = factionBuildingCost(faction, 'Dwelling');
  return faction === 'ChildrenOfTheWyrm' && !opponentNext(state, faction, hex)
    ? addCost(cost, createCost(cost.coins, 0))
    : cost;
}

// Children of the Wyrm's stronghold action: one or two power tokens (bowl 1 first, then 2, then 3) onto river hexes,
// each next to one of their structures or tokens (the first counts for the second).
export function applyBonusRiverTokens(state: GameState, move: BonusRiverTokensMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'RiverTokens' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  const hexes: number[] = []; // none: the action used for nothing
  if (move.hexA !== null) hexes.push(move.hexA);
  if (move.hexB !== null && move.hexB !== undefined) hexes.push(move.hexB);
  const player = playerOf(state, move.player);
  const total = powerTotal(player.power);
  if (total < hexes.length) {
    return moveRejected(
      state,
      `The ${name(move.player)} have only ${plural(total, 'power token')}.`,
    );
  }
  const tokens = [...wyrmTokenHexes(state)];
  for (const hex of hexes) {
    if (!layoutContains(state.layout, hex) || state.hexTerrain[hex] !== 'River') {
      return moveRejected(state, 'Power tokens go on river hexes.');
    }
    if (tokens.includes(hex)) {
      return moveRejected(
        state,
        `One of the ${name(move.player)}' power tokens already lies there.`,
      );
    }
    if (
      !layoutNeighbors(state.layout, hex).some(
        (n) => ownsBuildingAt(state, move.player, n) || tokens.includes(n),
      )
    ) {
      return moveRejected(
        state,
        `A power token goes next to one of the ${name(move.player)}' structures or power tokens.`,
      );
    }
    tokens.push(hex);
  }
  const after = removePowerTokens(player.power, hexes.length);
  const events: GameEvent[] = [{ kind: 'RiverTokensPlaced', faction: move.player, hexes, after }];
  let next: GameState = {
    ...withPlayer(state, { ...player, power: after }),
    wyrmTokens: tokens,
    actionTaken: true,
  };
  next = markBonusActionUsed(next, move.player, bonus);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// ---------- Wisps ----------

// Wisps: their stronghold's free Lake dwelling given up (the tick). Snow Shamans: the dwellings left on their masses
// of Ice.
export function applySkipFreeDwelling(state: GameState, move: SkipFreeDwellingMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (
    !player.lakeDwellingOwed &&
    (player.iceMassesOwed === null || player.iceMassesOwed.length === 0)
  ) {
    return moveRejected(state, `The ${name(move.player)} have no free dwelling to give up.`);
  }
  return moveOk(withPlayer(state, { ...player, lakeDwellingOwed: false, iceMassesOwed: null }));
}

// Wisps' stronghold: the leftmost dwelling, free, on any empty Lake hex. Snow Shamans' stronghold: one on each mass
// of Ice offered, on any empty Ice hex of it (once their dwellings run out, the rest are lost).
export function applyPlaceFreeDwelling(state: GameState, move: PlaceFreeDwellingMove): MoveResult {
  const owner = move.dwelling.owner;
  const refusal = checkTurn(state, owner);
  if (refusal !== null) return refusal;
  const player = playerOf(state, owner);
  const lake = player.lakeDwellingOwed;
  if (!lake && (player.iceMassesOwed === null || player.iceMassesOwed.length === 0)) {
    return moveRejected(state, `The ${name(owner)} have no free dwelling to place.`);
  }
  if (move.dwelling.kind !== 'Dwelling') {
    return moveRejected(state, 'That piece is not a dwelling.');
  }
  const bankRefusal = checkLeftmostInBank(state, player.dwellingBank, move.dwelling, 'dwelling');
  if (bankRefusal !== null) return bankRefusal;
  const terrain: Terrain = lake ? 'Lake' : 'Ice';
  if (!layoutContains(state.layout, move.hex) || state.hexTerrain[move.hex] !== terrain) {
    return moveRejected(state, `The free dwelling goes on ${lake ? 'a Lake' : 'an Ice'} hex.`);
  }
  if (isHexOccupied(state, move.hex) || state.placedKeys.some((key) => key.hex === move.hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }
  const masses = player.iceMassesOwed ?? [];
  const mass = lake ? -1 : masses.findIndex((m) => m.includes(move.hex));
  if (!lake && mass < 0) {
    return moveRejected(
      state,
      'Each mass of Ice takes one free dwelling: that one already has it.',
    );
  }
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  const left = lake ? null : masses.filter((_, i) => i !== mass);
  let next = withPlayer(state, {
    ...player,
    lakeDwellingOwed: false,
    iceMassesOwed: left !== null && left.length > 0 ? left : null,
  });
  next = placeDwelling(next, move.dwelling, move.hex, ZERO_COST, events);
  if (
    playerOf(next, owner).iceMassesOwed !== null &&
    playerNextBuilding(playerOf(next, owner), 'Dwelling') === null
  ) {
    warnings.push({
      severity: 'Note',
      message: `The ${name(owner)} have no dwellings left, so the other masses of Ice get none.`,
    });
    next = withPlayer(next, { ...playerOf(next, owner), iceMassesOwed: null });
  }
  return moveOkWithIssues(next, events, warnings);
}

// Wisps: a trading post just built brings 1 free spade, for a hex next to it (across bridges too), exactly 1 spade,
// nothing built there after (GameState.spadeAnchorHex). Wasted if no hex next to it could take it.
export function wispsSpade(
  state: GameState,
  faction: Faction,
  hex: number,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  const usable = adjacentHexes(state, faction, hex).some(
    (n) => isBasicTerrain(state.hexTerrain[n]!) && !isHexOccupied(state, n),
  );
  if (!usable) {
    warnings.push({
      severity: 'Note',
      message: `No hex next to the ${name(faction)}' trading post can be transformed, so their free spade is lost.`,
    });
    return state;
  }
  return gainSpades(
    { ...state, spadedHexes: [], spadeAnchorHex: hex },
    faction,
    1,
    events,
    warnings,
    { kind: 'OnHex', hex },
  );
}

// ---------- Atlanteans ----------

// Atlanteans: the power of the town holding their stronghold reaching 7, 10 and 16 pays out once each (a shipping
// step, 2 steps on every track, 20 VP). Checked after every move in the main phase and between rounds.
export function atlanteansTownRewards(
  state: GameState,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  const faction: Faction = 'Atlanteans';
  if (
    !isInGame(state, faction) ||
    (state.phase !== 'Playing' && state.phase !== 'RoundEndSpades' && state.phase !== 'SettingUp')
  ) {
    return state; // (setting up a game in progress: they apply as the map is edited)
  }
  const thresholds = CONFIG.atlanteansTownThresholds;
  let claimed = playerOf(state, faction).atlanteansRewards;
  const hex = strongholdHex(state, faction);
  if (claimed >= thresholds.length || hex === null) return state;
  const group = buildingGroups(state, faction).find((g) => g.includes(hex))!;
  let power = bridgePower(state, faction, group);
  for (const h of group) {
    power += factionBuildingPower(faction, state.map[h]!.kind);
  }
  const source = { kind: 'OnHex', hex } as const;
  let next = state;
  while (claimed < thresholds.length && power >= atlanteansThreshold(next, group, claimed)) {
    // (Nafghar's Tidal Forum: 12, not 16)
    events.push({ kind: 'AtlanteansTownReward', faction, power: thresholds[claimed]! });
    claimed++;
    next = withPlayer(next, { ...playerOf(next, faction), atlanteansRewards: claimed });
    switch (claimed) {
      case 1:
        next = freeShippingUpgrade(next, faction, source, events, warnings);
        break;
      case 2:
        for (const track of TRACKS) {
          const before = playerOf(next, faction).trackSteps[TRACK_INDEX[track]]!;
          const climbed = climbTrack(
            next,
            faction,
            track,
            CONFIG.atlanteansStepsOnEveryTrack,
            events,
          );
          next = climbed.state;
          events.push({
            kind: 'TrackAdvanced',
            faction,
            track,
            stepsBefore: before,
            stepsAfter: climbed.after,
          });
          next = trackRewards(next, faction, before, climbed.after, events);
        }
        break;
      default:
        next = gainVictoryPoints(
          next,
          faction,
          CONFIG.atlanteansTownVictoryPoints,
          events,
          source,
          source,
        );
        break;
    }
  }
  return next;
}

// ---------- Chash Dallah ----------

// Chash Dallah: their income track a step up (2 workers, 2 coins), for that step's VP.
export function applyAdvanceIncomeTrack(
  state: GameState,
  move: AdvanceIncomeTrackMove,
): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'ChashDallah') {
    return moveRejected(state, 'Only Chash Dallah have an income track.');
  }
  const player = playerOf(state, move.player);
  if (player.incomeTrack >= CONFIG.chashDallahIncomeTrackTop) {
    return moveRejected(
      state,
      `${name(move.player)} are already at the top of their income track.`,
    );
  }
  const paid: PlayerState = {
    ...playerPay(player, CONFIG.chashDallahIncomeStepCost),
    incomeTrack: player.incomeTrack + 1,
  };
  const events: GameEvent[] = [
    { kind: 'IncomeTrackAdvanced', faction: move.player, step: paid.incomeTrack },
  ];
  const next = gainVictoryPoints(
    { ...withPlayer(state, paid), actionTaken: true },
    move.player,
    incomeTrackVictoryPoints(paid.incomeTrack) + grandEyriePoints(state, move.player), // (Nafghar's Grand Eyrie)
    events,
    { kind: 'Portrait' },
    { kind: 'Portrait' },
  );
  return moveOkWithIssues(next, events, debtWarning(paid));
}

// ---------- Enlightened ----------

// Enlightened: 1 coin for a new token in bowl 1.
export function applyBuyPowerToken(state: GameState, move: BuyPowerTokenMove): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Enlightened') {
    return moveRejected(state, 'Only the Enlightened buy power tokens.');
  }
  const player = playerOf(state, move.player);
  const paid: PlayerState = {
    ...player,
    coins: player.coins - CONFIG.enlightenedTokenCoins,
    power: addPowerTokens(player.power, 1, 1),
  };
  return moveOkWithIssues(withPlayer(state, paid), [], debtWarning(paid));
}

// Enlightened: 4 power.
export function applyBonusFourPower(state: GameState, move: BonusFourPowerMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'FourPower' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  const events: GameEvent[] = [];
  let next = gainPower(
    { ...state, actionTaken: true },
    move.player,
    CONFIG.enlightenedStrongholdPower,
    'Stronghold',
    events,
  );
  next = markBonusActionUsed(next, move.player, bonus);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// Enlightened: refused if the power for these paid spades can't be found in bowl 3, burning included.
export function checkSpadePower(
  state: GameState,
  faction: Faction,
  paidSpades: number,
): MoveResult | null {
  const player = playerOf(state, faction);
  const power = playerSpadePower(player) * paidSpades;
  if (power === 0) return null;
  return canBurnPower(player.power, Math.max(0, power - player.power.bowl3))
    ? null
    : moveRejected(
        state,
        `The ${name(faction)} need ${power} power in bowl 3 (burning included) for ${plural(paidSpades, 'spade')}.`,
      );
}

// What one power conversion (to a coin, a worker or a priest) gives: 2 for the Enlightened with their stronghold.
export function conversionGain(state: GameState, faction: Faction): number {
  return faction === 'Enlightened' && playerStrongholdBuilt(playerOf(state, faction)) ? 2 : 1;
}

// ---------- Conspirators ----------

// Conspirators: a favor back to the supply (its steps lost, no power gained or lost on the way, nothing it gave
// taken back) for another they don't hold (its steps and power, and their 2 coins).
export function applyBonusSwapFavor(state: GameState, move: BonusSwapFavorMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'SwapFavor' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (!playerHoldsFavor(player, move.returnFavor)) {
    return moveRejected(state, `The ${name(move.player)} don't hold that favour.`);
  }
  if (move.takeFavor === move.returnFavor) {
    return moveRejected(state, 'Take a different favour.');
  }
  if (move.takeFavor < 0 || move.takeFavor >= FAVOR_COUNT) {
    return moveRejected(state, 'There is no such favour.');
  }
  if (playerHoldsFavor(player, move.takeFavor)) {
    return moveRejected(state, `The ${name(move.player)} already have that favour.`);
  }
  if (state.favorBank[move.takeFavor]!.length === 0) {
    return moveRejected(state, 'That favour has run out.');
  }

  const events: GameEvent[] = [];
  const returnedIdx = player.favorTiles.findIndex((tile) => tile.id === move.returnFavor);
  const returned = player.favorTiles[returnedIdx]!;
  const given = FAVORS[move.returnFavor]!;
  const before = player.trackSteps[TRACK_INDEX[given.track]]!;
  const remainingFavors = player.favorTiles.filter((tile) => !favorTilesEqual(tile, returned));
  const nextFavorBank = state.favorBank.slice();
  nextFavorBank[move.returnFavor] = [...nextFavorBank[move.returnFavor]!, returned];
  let next: GameState = {
    ...withPlayer(state, { ...player, favorTiles: remainingFavors }),
    favorBank: nextFavorBank,
    actionTaken: true,
  };
  next = descendTrack(next, move.player, given.track, given.steps, events);
  events.unshift({
    kind: 'FavorReturned',
    faction: move.player,
    tile: returned,
    stepsBefore: before,
    stepsAfter: playerOf(next, move.player).trackSteps[TRACK_INDEX[given.track]]!,
  });
  next = takeFavorTile(next, move.player, move.takeFavor, events);
  next = markBonusActionUsed(next, move.player, bonus);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// ---------- Dynion Geifr ----------

// Dynion Geifr: the Fire-2 favor (the one lowering a town's power) at the start, with its steps.
export function dynionStartingFavor(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
): GameState {
  const id = FAVORS.findIndex((f) => f.track === 'Fire' && f.townPowerReduction > 0);
  if (id < 0 || state.favorBank[id]!.length === 0) return state;
  return takeFavorTile(state, faction, id, events);
}

// ---------- Selkies ----------

// Selkies' stronghold action: a dwelling built (dragged) with their shipping 1 more and 1 spade free for the transform.
export function applyBonusSelkiesBuild(state: GameState, move: BonusSelkiesBuildMove): MoveResult {
  const owner = move.dwelling.owner;
  const bonus: BonusActionId = { source: move.source, action: 'SelkiesSpade' };
  if (owner !== 'Selkies') {
    return moveRejected(state, 'Only the Selkies have that stronghold action.');
  }
  const refusal = checkBonusAction(state, owner, bonus);
  if (refusal !== null) return refusal;
  const built = buildDwellingWith(
    { ...state, shippingBoost: true },
    { $type: 'BuildDwelling', dwelling: move.dwelling, hex: move.hex },
    CONFIG.selkiesFreeSpades,
  );
  if (!built.accepted) {
    return moveRejected(state, built.issues[0]!.message);
  }
  const events = [...built.events];
  const next = markBonusActionUsed({ ...built.state, shippingBoost: false }, owner, bonus);
  return moveOkWithIssues(next, events, built.issues);
}

// Selkies: a dwelling on a river hex next to two of their structures that don't touch each other. A bridge joining the
// two doesn't stand in the way, though it makes them directly adjacent for everything else (README, Bridges).
export function selkiesRiverDwelling(state: GameState, dwelling: Piece, hex: number): MoveResult {
  const owner = dwelling.owner;
  if (isHexOccupied(state, hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }
  if (state.placedKeys.some((key) => key.hex === hex)) {
    return moveRejected(state, 'A key lies on that river hex.');
  }
  const touching = layoutNeighbors(state.layout, hex).filter((n) =>
    ownsBuildingAt(state, owner, n),
  );
  const hasNonTouchingPair = touching.some((a) =>
    touching.some((b) => a < b && !layoutNeighbors(state.layout, a).includes(b)),
  );
  if (!hasNonTouchingPair) {
    return moveRejected(
      state,
      `The ${name(owner)} build on a river hex only next to two of their structures that don't touch each other.`,
    );
  }
  const cost = addCost(
    dwellingCost(state, owner, hex),
    createCost(0, glacialWardenWorkers(state, owner, hex)), // (Nafghar's Glacial Warden)
  );
  const events: GameEvent[] = [];
  let next = placeDwelling(state, dwelling, hex, cost, events);
  next = gainVictoryPoints(
    next,
    owner,
    CONFIG.selkiesRiverDwellingVictoryPoints,
    events,
    { kind: 'Portrait' },
    { kind: 'OnHex', hex },
  );
  return moveOkWithIssues(next, events, debtWarning(playerOf(next, owner)));
}

// ---------- Snow Shamans ----------

// Every mass of Ice on the map: Ice hexes joined by touching.
function iceMasses(state: GameState): number[][] {
  const masses: number[][] = [];
  const seen = new Set<number>();
  const hexCount = layoutHexCount(state.layout);
  for (let start = 0; start < hexCount; start++) {
    if (state.hexTerrain[start] !== 'Ice' || seen.has(start)) continue;
    seen.add(start);
    const mass: number[] = [start];
    for (let i = 0; i < mass.length; i++) {
      for (const n of layoutNeighbors(state.layout, mass[i]!)) {
        if (state.hexTerrain[n] === 'Ice' && !seen.has(n)) {
          seen.add(n);
          mass.push(n);
        }
      }
    }
    masses.push(mass);
  }
  return masses;
}

// Snow Shamans, after passing: a free step on their shipping or spade track (no VP of its own, not an action), then
// the pass scores (passScoringHeld). They never pay for either.
export function snowShamansFreeUpgrade(
  state: GameState,
  faction: Faction,
  shipping: boolean,
): MoveResult {
  const refusal = checkTurn(state, faction);
  if (refusal !== null) return refusal;
  const player = playerOf(state, faction);
  if (!player.freeUpgradeOwed) {
    return moveRejected(
      state,
      `The ${name(faction)} don't pay to advance: they take one free step each time they pass.`,
    );
  }
  if (shipping && player.shipping >= factionMaxShipping(faction)) {
    return moveRejected(state, `The ${name(faction)} are already at their highest shipping.`);
  }
  if (!shipping && player.spadeUpgrades >= factionMaxSpadeUpgrades(faction)) {
    return moveRejected(state, `The ${name(faction)} cannot upgrade their spades any further.`);
  }
  let next = withPlayer(
    state,
    shipping
      ? { ...player, shipping: player.shipping + 1, freeUpgradeOwed: false, passScoringHeld: null }
      : {
          ...player,
          spadeUpgrades: player.spadeUpgrades + 1,
          freeUpgradeOwed: false,
          passScoringHeld: null,
        },
  );
  const events: GameEvent[] = [];
  if (shipping) {
    events.push({ kind: 'ShippingUpgraded', faction, level: player.shipping + 1 });
  }
  // The pass scores now, with the step taken (a shipping pass tile counts the new level).
  next = scorePass(next, faction, player.passScoringHeld ?? [], events);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// ---------- Firewalkers ----------

// Firewalkers, any time in their turn: the pyro token 1 forward (never past their VP) for 1 power.
export function applyAdvancePyro(state: GameState, move: AdvancePyroMove): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Firewalkers') {
    return moveRejected(state, 'Only the Firewalkers have a pyro token.');
  }
  const player = playerOf(state, move.player);
  if (player.pyro + 1 > player.victoryPoints) {
    return moveRejected(
      state,
      `The ${name(move.player)}' pyro token can't pass their VP (${player.victoryPoints}).`,
    );
  }
  const events: GameEvent[] = [
    { kind: 'PyroMoved', faction: move.player, from: player.pyro, to: player.pyro + 1 },
  ];
  const next = gainPower(
    withPlayer(state, { ...player, pyro: player.pyro + 1 }),
    move.player,
    1,
    'Pyro',
    events,
  );
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// The most power this faction may take from a neighbor's build: no more than its VP pay for (the first power is
// free; the Children of the Wyrm pay 1 VP less), as the rules and BGA have it (BGA table 171020282 #186: 1 of 3 at
// 0 VP). The Firewalkers' VP may only fall to their pyro.
export function affordableGain(state: GameState, faction: Faction): number {
  const player = playerOf(state, faction);
  switch (faction) {
    case 'Firewalkers':
      return Math.max(1, player.victoryPoints - player.pyro + 1);
    case 'ChildrenOfTheWyrm':
      return Math.max(1, player.victoryPoints + 1 + CONFIG.wyrmOfferVictoryPointDiscount);
    default:
      return Math.max(1, player.victoryPoints + 1);
  }
}

// Firewalkers: a move that leaves their VP behind their pyro token (lowering the VP or moving the pyro): the
// message, or null. Refused in Strict and Lenient, a warning in Free (apply). Not while the starting VP are set (the
// token follows them: a bid may take the VP below 0).
export function pyroOvertaken(before: GameState, after: GameState): string | null {
  if (
    !isInGame(before, 'Firewalkers') ||
    !isInGame(after, 'Firewalkers') ||
    after.phase === 'SettingUp' ||
    after.phase === 'SettingStartingVictoryPoints'
  ) {
    return null;
  }
  const was = playerOf(before, 'Firewalkers');
  const now = playerOf(after, 'Firewalkers');
  if (
    now.victoryPoints >= now.pyro ||
    (now.victoryPoints >= was.victoryPoints && now.pyro <= was.pyro)
  ) {
    return null;
  }
  return `The ${name('Firewalkers')}' VP (${now.victoryPoints}) can't fall behind their pyro token (${now.pyro}).`;
}

// ---------- Kingdom of Ember ----------

// Kingdom of Ember: lava owed, to place under a dwelling (or, from their stronghold, any structure). Lost if there is
// no dwelling to put it under.
export function oweLava(
  state: GameState,
  faction: Faction,
  count: number,
  anyStructure: boolean,
  events: GameEvent[],
  warnings: Issue[] | null,
): GameState {
  if (count <= 0) return state;
  if (
    !anyStructure &&
    !hexesBuiltOnBy(state, faction).some((hex) => state.map[hex]!.kind === 'Dwelling')
  ) {
    warnings?.push({
      severity: 'Note',
      message: `The ${name(faction)} have no dwelling on the map to put lava under, so it is lost.`,
    });
    return state;
  }
  events.push({ kind: 'LavaOwed', faction, count, anyStructure });
  const player = playerOf(state, faction);
  return withPlayer(
    state,
    anyStructure
      ? { ...player, lavaOwedAny: player.lavaOwedAny + count }
      : { ...player, lavaOwed: player.lavaOwed + count },
  );
}

// Something still to settle between rounds (the player whose turn it is then keeps it until nothing is left).
export function owesBetweenRounds(player: PlayerState): boolean {
  return (
    player.spadesOwed > 0 ||
    player.cultStepsOwed > 0 ||
    player.lavaOwed > 0 ||
    player.lavaOwedAny > 0 ||
    player.rockMovesOwed > 0
  );
}

export function applyPlaceLava(state: GameState, move: PlaceLavaMove): MoveResult {
  const betweenRounds = state.phase === 'RoundEndSpades' && move.player === state.activePlayer;
  if (!betweenRounds) {
    const refusal = checkTurn(state, move.player);
    if (refusal !== null) return refusal;
  }
  if (!isInGame(state, move.player)) {
    return moveRejected(state, `The ${name(move.player)} are not in the game.`);
  }
  const player = playerOf(state, move.player);
  if (player.lavaOwed + player.lavaOwedAny === 0) {
    return moveRejected(state, `The ${name(move.player)} have no lava to place.`);
  }
  if (!layoutContains(state.layout, move.hex) || !ownsBuildingAt(state, move.player, move.hex)) {
    return moveRejected(state, `Lava goes under one of the ${name(move.player)}' structures.`);
  }
  const dwelling = state.map[move.hex]!.kind === 'Dwelling';
  if (!dwelling && player.lavaOwedAny === 0) {
    return moveRejected(state, 'This lava goes under a dwelling.');
  }
  const paid: PlayerState =
    dwelling && player.lavaOwed > 0
      ? { ...player, lavaOwed: player.lavaOwed - 1 }
      : { ...player, lavaOwedAny: player.lavaOwedAny - 1 };
  const lava =
    state.lava !== null
      ? state.lava.slice()
      : Array.from<number>({ length: layoutHexCount(state.layout) }).fill(0);
  const count = lava[move.hex]! + 1;
  lava[move.hex] = count;
  const events: GameEvent[] = [
    { kind: 'LavaPlaced', faction: move.player, hex: move.hex, lava: count },
  ];
  const warnings: Issue[] = [];
  let next: GameState = { ...withPlayer(state, paid), lava };
  if (betweenRounds && !owesBetweenRounds(playerOf(next, move.player))) {
    next = continueAfterRoundEnd(next, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

// Kingdom of Ember, the turn's action: a structure with lava under it (and no key) flows along the path. On every
// land hex it leaves (its start included) one tile stays, making it Volcano; a river hex or another faction's home
// terrain takes a tile (never the last); it can't stop on a river, never enters Volcano, and keeps going past a land
// hex only with 2 tiles or more under it. Not a build: nobody is offered power, nothing scores. A river crossed may
// take a free bridge across it (no structure of theirs needed at either end).
export function applyLetLavaFlow(state: GameState, move: LetLavaFlowMove): MoveResult {
  const flowed = flowAlong(state, move, false);
  if (!flowed.accepted) return flowed;
  let next = flowed.state;
  const faction = move.player;
  const rivers = move.path.filter((hex) => state.hexTerrain[hex] === 'River'); // the river hexes crossed

  if (move.bridgeA != null && move.bridgeB != null) {
    const a = Math.min(move.bridgeA, move.bridgeB);
    const b = Math.max(move.bridgeA, move.bridgeB);
    if (!bridgeEdges(next).some((edge) => edge.hexA === a && edge.hexB === b)) {
      return moveRejected(
        state,
        'A bridge must join two land hexes across the edge between two river hexes.',
      );
    }
    const neighborsA = layoutNeighbors(next.layout, a);
    const neighborsB = layoutNeighbors(next.layout, b);
    if (!neighborsA.some((n) => neighborsB.includes(n) && rivers.includes(n))) {
      return moveRejected(state, 'The free bridge goes across a river hex the lava crossed.');
    }
    if (isBridged(next, a, b)) {
      return moveRejected(state, 'There is already a bridge there.');
    }
    // No structure of theirs needed at either end (as on BGA: 557813258 #239, E3–G3 across F2
    // with the structure gone on to H2).
    if (bridgesLeft(next, faction) <= 0) {
      return moveRejected(state, `The ${name(faction)} have no bridges left.`);
    }
    const bridge: Bridge = { owner: faction, hexA: a, hexB: b };
    next = { ...next, bridges: [...next.bridges, bridge] };
  } else if (move.bridgeA != null || move.bridgeB != null) {
    return moveRejected(state, 'A bridge needs both its hexes.');
  }
  return moveOkWithIssues(next, flowed.events, flowed.issues);
}

// The Kingdom of Ember's flow so far, as the board shows it while the path is being chosen: as if it stopped at
// the path's end (flowAlong), a river end allowed (the structure over the river on all the tiles it still has).
// The state itself for no path yet; null if the path so far isn't one the lava can take.
export function lavaFlowSoFar(
  state: GameState,
  faction: Faction,
  from: number,
  path: readonly number[],
): GameState | null {
  if (path.length === 0) return state;
  const flowed = flowAlong(state, { $type: 'LetLavaFlow', player: faction, from, path }, true);
  return flowed.accepted ? flowed.state : null;
}

// The flow itself, without its free bridge (applyLetLavaFlow). riverEnd: the path may end on a river (the flow so
// far, lavaFlowSoFar): the structure stops over it with all the tiles it still has, and the river stays a river.
function flowAlong(state: GameState, move: LetLavaFlowMove, riverEnd: boolean): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  const faction = move.player;
  if (faction !== 'KingdomOfEmber') {
    return moveRejected(state, 'Only the Kingdom of Ember let the lava flow.');
  }
  if (!layoutContains(state.layout, move.from) || !ownsBuildingAt(state, faction, move.from)) {
    return moveRejected(state, `Choose one of the ${name(faction)}' structures.`);
  }
  let moving = lavaAt(state, move.from); // the tiles moving with it: all but the one left behind
  if (moving === 0) {
    return moveRejected(
      state,
      'Only a structure with lava under it (more than one volcano tile) can flow.',
    );
  }
  if (state.placedKeys.some((key) => key.hex === move.from)) {
    return moveRejected(state, "A structure with a key token under it can't flow.");
  }
  if (move.path.length === 0) {
    return moveRejected(state, 'Choose where the lava flows.');
  }

  const left: number[] = []; // land hexes left behind (Volcano now)
  const rivers: number[] = []; // river hexes crossed
  let at = move.from;
  for (let i = 0; i < move.path.length; i++) {
    const to = move.path[i]!;
    const last = i === move.path.length - 1;
    if (!layoutContains(state.layout, to) || !layoutNeighbors(state.layout, at).includes(to)) {
      return moveRejected(state, 'Lava flows only to a hex next to the one before.');
    }
    const terrain = state.hexTerrain[to]!;
    if (terrain === 'Volcano') {
      return moveRejected(state, "Lava can't flow onto a Volcano hex.");
    }
    if (
      isHexOccupied(state, to) ||
      to === move.from ||
      left.includes(to) ||
      rivers.includes(to) ||
      state.placedKeys.some((key) => key.hex === to)
    ) {
      return moveRejected(state, 'Lava flows only onto empty hexes, each once.');
    }
    if (terrain === 'River' || isOthersHome(state, faction, terrain)) {
      moving--;
      if (moving < 1) {
        return moveRejected(
          state,
          terrain === 'River'
            ? 'Crossing that river would take the last volcano tile under the structure.'
            : `${terrain} is another faction's home terrain: it would take the last volcano tile under the structure.`,
        );
      }
    }
    if (terrain === 'River') {
      if (last && !riverEnd) {
        return moveRejected(state, "Lava can't stop on a river hex.");
      }
      rivers.push(to);
    } else if (!last) {
      if (moving < 2) {
        return moveRejected(
          state,
          'Lava flows on from a land hex only with more than one volcano tile under the structure.',
        );
      }
      moving--;
      left.push(to);
    }
    at = to;
  }

  const piece = state.map[move.from]!;
  const onRiver = state.hexTerrain[at] === 'River'; // (only the flow so far ends on one)
  const lava =
    state.lava !== null
      ? state.lava.slice()
      : Array.from<number>({ length: layoutHexCount(state.layout) }).fill(0);
  lava[move.from] = 0;
  lava[at] = onRiver ? moving : moving - 1; // on land, one of them is the hex's own (Volcano now)
  const events: GameEvent[] = [
    { kind: 'LavaFlowed', faction, from: move.from, path: move.path, left },
  ];
  const warnings: Issue[] = [];
  const nextMap = state.map.slice();
  nextMap[move.from] = null;
  nextMap[at] = piece;
  let next: GameState = { ...state, map: nextMap, lava, actionTaken: true };
  const volcanoHexes = onRiver ? left : [...left, at];
  for (const hex of volcanoHexes) {
    next = changeTerrain(next, hex, 'Volcano', events);
  }
  const player = playerOf(next, faction);
  if (player.townHexes.includes(move.from)) {
    // it leaves its town (its key stays behind)
    // What's left of the town, in parts still joined together (touching or bridged): the part holding the
    // town's key stays a town, whatever its power; every other part is in no town any more and may form
    // another. As on BGA (585709876 #244, #261, #278, then towns at #269 and #281; 557813258
    // #288: the key's part, below a town, kept as one).
    const rest = townOf(state, faction, move.from).filter((hex) => hex !== move.from);
    const leaving = new Set<number>();
    for (const part of joinedParts(next, rest)) {
      if (!next.placedKeys.some((key) => key.owner === faction && part.includes(key.hex))) {
        for (const hex of part) leaving.add(hex);
      }
    }
    next = withPlayer(next, {
      ...player,
      townHexes: player.townHexes.filter((hex) => hex !== move.from && !leaving.has(hex)),
    });
    if (leaving.size > 0) {
      warnings.push({
        severity: 'Note',
        message: `Part of the ${name(faction)}' town there is no longer a town: its structures may form another.`,
      });
    }
  }

  return moveOkWithIssues(next, events, warnings);
}

// The structures of the town this hex is in: its town hexes joined to it (touching or bridged).
function townOf(state: GameState, faction: Faction, hex: number): number[] {
  const unique = [...new Set([...playerOf(state, faction).townHexes, hex])];
  return joinedParts(state, unique).find((part) => part.includes(hex))!;
}

// These hexes in groups joined together (touching or bridged), each in the order found.
function joinedParts(state: GameState, hexes: readonly number[]): number[][] {
  const parts: number[][] = [];
  const left = [...hexes];
  while (left.length > 0) {
    const part: number[] = [left.shift()!];
    for (let i = 0; i < part.length; i++) {
      const current = part[i]!;
      const neighbors = layoutNeighbors(state.layout, current);
      for (let j = 0; j < left.length;) {
        const other = left[j]!;
        if (
          neighbors.includes(other) ||
          isBridged(state, Math.min(current, other), Math.max(current, other))
        ) {
          part.push(other);
          left.splice(j, 1);
        } else {
          j++;
        }
      }
    }
    parts.push(part);
  }
  return parts;
}

// ---------- Geologists ----------

// A rock onto this terrain; all seven covered: all come off.
export function coverRock(
  state: GameState,
  faction: Faction,
  terrain: Terrain,
  events: GameEvent[],
): GameState {
  const player = playerOf(state, faction);
  let rocks: readonly Terrain[] = [...rockList(player), terrain];
  events.push({ kind: 'RockMoved', faction, terrain, placed: true });
  if (rocks.length >= TERRAIN_WHEEL.length) {
    events.push({ kind: 'RocksCleared', faction });
    rocks = [];
  }
  return withPlayer(state, { ...player, rocks });
}

// A spade's use (or the stronghold's): a rock onto the terrain if it may go there, else off it if it may come off.
// Null if neither.
export function useRockSpade(
  state: GameState,
  faction: Faction,
  terrain: Terrain,
  events: GameEvent[],
): GameState | null {
  const player = playerOf(state, faction);
  if (rockCanCover(player, terrain)) {
    return coverRock(state, faction, terrain, events);
  }
  if (!rockCanLift(player, terrain)) return null;
  events.push({ kind: 'RockMoved', faction, terrain, placed: false });
  const currentRocks = rockList(player);
  const idx = currentRocks.indexOf(terrain);
  const nextRocks = currentRocks.filter((_, i) => i !== idx);
  return withPlayer(state, { ...player, rocks: nextRocks });
}

export const ROCK_RULE =
  'A rock goes onto an uncovered terrain at their ring or next to a covered one, or off a covered terrain next to an uncovered one.';

export function applyMoveRock(state: GameState, move: MoveRockMove): MoveResult {
  const betweenRounds = state.phase === 'RoundEndSpades' && move.player === state.activePlayer;
  if (!betweenRounds) {
    const refusal = checkTurn(state, move.player);
    if (refusal !== null) return refusal;
  }
  if (!isInGame(state, move.player) || playerOf(state, move.player).rockMovesOwed === 0) {
    return moveRejected(state, `The ${name(move.player)} have no spade to use on their rocks.`);
  }
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  const moved = useRockSpade(state, move.player, move.terrain, events);
  if (moved === null) return moveRejected(state, ROCK_RULE);
  const movedPlayer = playerOf(moved, move.player);
  let next = withPlayer(moved, { ...movedPlayer, rockMovesOwed: movedPlayer.rockMovesOwed - 1 });
  // The spade scores the round tile's spades as a transform's would (as on BGA: 920031063 #129).
  // None between rounds (no round tile then).
  next = gainVictoryPoints(
    next,
    move.player,
    roundTilePoints(next, move.player, (tile) => tile.victoryPointsPerSpade),
    events,
    { kind: 'RoundTile' },
  );
  if (betweenRounds && !owesBetweenRounds(playerOf(next, move.player))) {
    next = continueAfterRoundEnd(next, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

// Done with rock spades still owed: they are given up.
export function giveUpRockSpades(state: GameState, faction: Faction): MoveResult {
  const betweenRounds = state.phase === 'RoundEndSpades' && faction === state.activePlayer;
  if (!betweenRounds) {
    const refusal = checkTurn(state, faction);
    if (refusal !== null) return refusal;
  }
  const player = playerOf(state, faction);
  const events: GameEvent[] = [{ kind: 'SpadesForfeited', faction, count: player.rockMovesOwed }];
  const warnings: Issue[] = [];
  let next = withPlayer(state, { ...player, rockMovesOwed: 0 });
  if (betweenRounds && !owesBetweenRounds(playerOf(next, faction))) {
    next = continueAfterRoundEnd(next, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

export function applyBonusMoveRock(state: GameState, move: BonusMoveRockMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'MoveRock' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  const events: GameEvent[] = [];
  const moved = useRockSpade(state, move.player, move.terrain, events);
  if (moved === null) return moveRejected(state, ROCK_RULE);
  const next = markBonusActionUsed({ ...moved, actionTaken: true }, move.player, bonus);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// ---------- Changelings ----------

// The letter of each spot on the Changelings' board, left to right; the ninth dwelling's spot is beside the
// stronghold.
const CHANGELING_DWELLING_LETTERS = ['A', 'B', 'C', 'A', 'B', 'C', 'A', 'B', 'C'] as const;
const CHANGELING_TRADING_POST_LETTERS = ['A', 'C', 'B', 'A'] as const;
const CHANGELING_TEMPLE_LETTERS = ['C', 'A', 'B'] as const;

// Changelings: a piece's letter (A, B or C), from the spot it started on: it keeps its color wherever it goes back.
export function changelingLetter(piece: Piece): 'A' | 'B' | 'C' {
  switch (piece.kind) {
    case 'Dwelling':
      return CHANGELING_DWELLING_LETTERS[
        clamp(piece.number, 0, CHANGELING_DWELLING_LETTERS.length - 1)
      ]!;
    case 'TradingPost':
      return CHANGELING_TRADING_POST_LETTERS[
        clamp(piece.number, 0, CHANGELING_TRADING_POST_LETTERS.length - 1)
      ]!;
    case 'Temple':
      return CHANGELING_TEMPLE_LETTERS[
        clamp(piece.number, 0, CHANGELING_TEMPLE_LETTERS.length - 1)
      ]!;
    case 'Stronghold':
      return 'B';
    default:
      return 'A';
  }
}

// Changelings: the terrain (and color) of one of their pieces: A their starting terrain, B and C chosen later
// (null until then).
export function changelingTerrain(player: PlayerState, piece: Piece): Terrain | null {
  switch (changelingLetter(piece)) {
    case 'A':
      return player.startingTerrain;
    case 'B':
      return player.terrainB;
    default:
      return player.terrainC;
  }
}

// The terrain this dwelling is built on: its faction's (playerBuildTerrain), or the Changelings' dwelling's own.
export function dwellingTerrain(state: GameState, dwelling: Piece): Terrain | null {
  const player = playerOf(state, dwelling.owner);
  return dwelling.owner === 'Changelings'
    ? changelingTerrain(player, dwelling)
    : playerBuildTerrain(player);
}

// May this dwelling be built now: the leftmost in its row, or (Changelings with their stronghold) the one beside it.
export function checkDwellingAvailable(state: GameState, dwelling: Piece): MoveResult | null {
  const player = playerOf(state, dwelling.owner);
  if (player.extraDwelling !== null && piecesEqual(player.extraDwelling, dwelling)) {
    return playerStrongholdBuilt(player)
      ? null
      : moveRejected(
          state,
          `The ${name(dwelling.owner)}' dwelling beside their stronghold can be built once the stronghold is.`,
        );
  }
  return checkLeftmostInBank(state, player.dwellingBank, dwelling, 'dwelling');
}

export function applyChooseChangelingTerrains(
  state: GameState,
  move: ChooseChangelingTerrainsMove,
): MoveResult {
  if (move.player !== 'Changelings' || !isInGame(state, move.player)) {
    return moveRejected(state, 'Only the Changelings choose B and C terrains.');
  }
  const player = playerOf(state, move.player);
  if (player.terrainB !== null) {
    return moveRejected(
      state,
      `The ${name(move.player)} have already chosen ${player.terrainB} and ${player.terrainC}.`,
    );
  }
  // Once the factions are confirmed, after the volcano faction's starting terrain (a game set up in progress too).
  if (state.phase !== 'ChoosingSpecialTerrain') {
    return moveRejected(
      state,
      `The ${name(move.player)} choose their B and C terrains once every faction is chosen.`,
    );
  }
  const first = lateTerrainChooser(state);
  if (first !== null && first !== move.player) {
    return moveRejected(state, `The ${name(first)} choose their starting terrain first.`);
  }
  if (move.b === move.c) {
    return moveRejected(state, 'Choose two different terrains.');
  }
  const taken = takenTerrains(state, move.player);
  for (const terrain of [move.b, move.c]) {
    if (!isBasicTerrain(terrain)) {
      return moveRejected(state, `${terrain} is not one of the seven basic terrains.`);
    }
    if (terrain === player.startingTerrain) {
      return moveRejected(state, `${terrain} is already the ${name(move.player)}' A terrain.`);
    }
    if (taken.includes(terrain)) {
      return moveRejected(state, `${terrain} is another faction's home or starting terrain.`);
    }
  }
  const events: GameEvent[] = [
    { kind: 'ChangelingTerrainsChosen', faction: move.player, b: move.b, c: move.c },
  ];
  const warnings: Issue[] = [];
  const next = afterSpecialTerrains(
    withPlayer(state, { ...player, terrainB: move.b, terrainC: move.c }),
    events,
    warnings,
  );
  return moveOkWithIssues(next, events, warnings);
}
