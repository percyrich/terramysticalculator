import { CONFIG } from '../data/config';
import { TRACK_INDEX, TRACKS, type Faction, type Track } from '../data/enums';
import { FAVOR_COUNT, FAVORS } from '../data/favors';
import { LANDSCAPES_CONFIG } from '../data/landscapes';
import type { GameEvent } from '../moves/game-events';
import {
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  DeclineCultStepMove,
  PayCultStepsMove,
  PlacePriestMove,
  TakeCultStepMove,
  TakeFavorMove,
  TakeTopStepMove,
} from '../moves/moves';
import {
  hasLandscape,
  isInGame,
  isSlotTaken,
  landscapeHex,
  playerOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import { piecesEqual } from '../state/piece';
import { playerHoldsFavor, playerStrongholdBuilt, playerTopPriest } from '../state/player-state';
import { checkAction, checkOffersAnswered, checkTurn } from './checks';
import { descentRewards } from './landscapes';
import { isIkm } from './landscapes-ikm';
import { esotericBazaar, mirageGallery } from './landscapes-nafghar';
import { gainPower } from './power';
import { canTakeFavor } from './queries';
import { continueAfterRoundEnd } from './rounds';
import { gainVictoryPoints, name } from './rules';
import { formableTowns } from './towns';

// ---------- Priests ----------

// The next priest in the supply becomes ready to place. With the supply empty, nothing is gained
// and a warning says so (the move still goes ahead).
// Riverwalkers with priests still on their wheel choose instead, each time (ChoosePriest): the priest, or a terrain.
export function gainPriest(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  const owner = playerOf(state, faction);
  if (faction === 'Riverwalkers' && owner.wheelPriests.length > 0) {
    return withPlayer(state, { ...owner, priestChoicesOwed: owner.priestChoicesOwed + 1 });
  }
  return takePriestFromSupply(state, faction, events, warnings);
}

export function takePriestFromSupply(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  const player = playerOf(state, faction);
  // A priest owed is paid back first, by the priest gained, whether or not the supply has one.
  if (player.priestDebt > 0) {
    events.push({ kind: 'PriestDebtPaid', faction, debt: player.priestDebt - 1 });
    return withPlayer(state, { ...player, priestDebt: player.priestDebt - 1 });
  }
  if (player.priestSupply.length === 0) {
    const bazaar = esotericBazaar(state, faction, events, warnings);
    if (bazaar !== null) return bazaar;
    const mirage = mirageGallery(state, faction, events);
    if (mirage !== null) return mirage;
    warnings.push({
      severity: 'Note',
      message: `The ${name(faction)} have no priests left in their supply, so gain none.`,
    });
    return state;
  }

  const priest = player.priestSupply[0]!;
  events.push({ kind: 'PriestGained', priest });
  return withPlayer(state, {
    ...player,
    priestSupply: player.priestSupply.slice(1),
    priests: [...player.priests, priest],
  });
}

// A priest paid: the top ready priest goes back to the front of the supply. With none ready, the faction owes it
// (priestDebt, a debt: debtWarning); the next priest gained pays it back.
export function payPriest(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
  _warnings: Issue[],
): GameState {
  const player = playerOf(state, faction);
  const priest = playerTopPriest(player);
  if (priest === null) {
    events.push({ kind: 'PriestDebtIncurred', faction, debt: player.priestDebt + 1 });
    return withPlayer(state, { ...player, priestDebt: player.priestDebt + 1 });
  }
  return withPlayer(state, {
    ...player,
    priests: player.priests.slice(0, -1),
    priestSupply: [priest, ...player.priestSupply],
  });
}

// How many steps a priest sent to a track in this slot moves this faction: the slot's number, 1 more for the
// Acolytes with their stronghold.
export function priestSlotSteps(state: GameState, faction: Faction, slot: number): number {
  return (
    CONFIG.priestSlots[slot]!.steps +
    (faction === 'Acolytes' &&
    isInGame(state, faction) &&
    playerStrongholdBuilt(playerOf(state, faction))
      ? CONFIG.acolytesPriestBonusSteps
      : 0)
  );
}

export function applyPlacePriest(state: GameState, move: PlacePriestMove): MoveResult {
  const priest = move.priest;
  if (priest.kind !== 'Priest') {
    return moveRejected(state, 'That piece is not a priest.');
  }
  if (!isInGame(state, priest.owner)) {
    return moveRejected(state, `The ${name(priest.owner)} are not in the game.`);
  }

  const player = playerOf(state, priest.owner);
  if (player.priestSupply.some((p) => piecesEqual(p, priest))) {
    return moveRejected(
      state,
      `That priest is still in the ${name(priest.owner)}' supply. A priest must be gained before it can be placed.`,
    );
  }
  const refusal = checkAction(state, priest.owner);
  if (refusal !== null) return refusal;
  if (!player.priests.some((p) => piecesEqual(p, priest))) {
    return moveRejected(state, 'That priest is not ready to place.');
  }
  const top = playerTopPriest(player);
  if (top === null || !piecesEqual(priest, top)) {
    return moveRejected(state, 'Only the top priest can be placed.');
  }
  if (move.slot < 0 || move.slot >= CONFIG.priestSlotsPerZone) {
    return moveRejected(state, 'There is no such slot.');
  }

  const trackIdx = TRACK_INDEX[move.track];
  const zone = state.priestZones[trackIdx]!;
  if (isSlotTaken(state, move.track, move.slot)) {
    return moveRejected(state, 'That slot is already taken.');
  }

  const before = player.trackSteps[trackIdx]!;
  const placed = { ...player, priests: player.priests.slice(0, -1) };
  const nextZone = zone.slice();
  nextZone[move.slot] = priest;
  const nextZones = state.priestZones.slice();
  nextZones[trackIdx] = nextZone;
  let next: GameState = {
    ...withPlayer(state, placed),
    priestZones: nextZones,
    actionTaken: true,
  };

  const events: GameEvent[] = [];
  const climbed = climbTrack(
    next,
    priest.owner,
    move.track,
    priestSlotSteps(state, priest.owner, move.slot),
    events,
  );
  next = climbed.state;
  const after = climbed.after;
  events.unshift({
    kind: 'PriestPlaced',
    priest,
    track: move.track,
    slot: move.slot,
    stepsBefore: before,
    stepsAfter: after,
  });
  next = trackRewards(next, priest.owner, before, after, events);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// Priests in returning slots go back to the front of their owners' supplies.
export function returnPriestsFromReturningSlots(state: GameState, _events: GameEvent[]): GameState {
  let next = state;
  for (const track of TRACKS) {
    const trackIdx = TRACK_INDEX[track];
    for (let slot = 0; slot < CONFIG.priestSlotsPerZone; slot++) {
      if (!CONFIG.priestSlots[slot]!.returnsAtEndOfTurn) continue;
      const priest = next.priestZones[trackIdx]![slot] ?? null;
      if (priest === null) continue;

      const owner = playerOf(next, priest.owner);
      next = withPlayer(next, { ...owner, priestSupply: [priest, ...owner.priestSupply] });
      const nextZone = next.priestZones[trackIdx]!.slice();
      nextZone[slot] = null;
      const nextZones = next.priestZones.slice();
      nextZones[trackIdx] = nextZone;
      next = { ...next, priestZones: nextZones };
    }
  }
  return next;
}

// ---------- Tracks ----------

export interface ClimbTrackResult {
  readonly state: GameState;
  readonly after: number;
}

// Moves the player `steps` up a track (steps never go down). The top step needs a key, which is
// spent, and only one player may be on it; without both, the climb stops one short (TM).
// Steps beyond the top are lost. Track power rewards are separate (trackRewards).
// Without a key, in the player's own action, with a town still to be formed: the key that town brings is used at
// once (keysBorrowed; as BGA: "is founding a Town this turn and can use the key immediately",
// 854471936 #404), so the top step's power comes now. Not during a town's own rewards (mayBorrow false): one town
// is finished before the next begins.
export function climbTrack(
  state: GameState,
  faction: Faction,
  track: Track,
  steps: number,
  events: GameEvent[],
  mayBorrow = true,
): ClimbTrackResult {
  const trackIdx = TRACK_INDEX[track];
  const player = playerOf(state, faction);
  const before = player.trackSteps[trackIdx]!;
  let after = Math.min(CONFIG.trackMax, before + steps);
  let spendsKey = false;
  let borrows = false;
  let held = player.topStepsHeld;
  if (after === CONFIG.trackMax && before < CONFIG.trackMax) {
    const topTaken = state.players.some(
      (other) => other.faction !== faction && other.trackSteps[trackIdx] === CONFIG.trackMax,
    );
    const ownAction = state.phase === 'Playing' && state.activePlayer === faction;
    if (
      !topTaken &&
      player.keys === 0 &&
      mayBorrow &&
      ownAction &&
      formableTowns(state, faction).length > player.keysBorrowed
    ) {
      borrows = true;
    } else if (topTaken || player.keys === 0) {
      after = Math.max(before, CONFIG.trackMax - 1);
      // Without a key and no town to form yet, in the player's own action: the step onto 10 waits in case a
      // town later in the action brings one (a step may be taken after the town it
      // helped to form), e.g. the Acolytes' steps for a spade before the dwelling that makes the town.
      if (!topTaken && ownAction && state.actionTaken && (held === null || !held.includes(track))) {
        held = [...(held ?? []), track];
      }
    } else {
      spendsKey = true;
    }
  }
  if (spendsKey || borrows) {
    events.push({ kind: 'KeySpent', faction, track });
  }
  const nextSteps = player.trackSteps.slice();
  nextSteps[trackIdx] = after;
  let next = withPlayer(state, {
    ...player,
    trackSteps: nextSteps,
    keys: player.keys - (spendsKey ? 1 : 0),
    keysBorrowed: player.keysBorrowed + (borrows ? 1 : 0),
    topStepsHeld: held,
  });
  // A faction that moves arrives last on its new step.
  if (after !== before) {
    const order = next.trackArrivals[trackIdx]!.filter((f) => f !== faction);
    order.push(faction);
    const nextArrivals = next.trackArrivals.slice();
    nextArrivals[trackIdx] = order;
    next = { ...next, trackArrivals: nextArrivals };
  }
  return { state: next, after };
}

// The steps onto 10 held this action for want of a key (topStepsHeld), taken now that a town has brought one: one
// key each, in the order held; those still without a key keep waiting.
// With fewer keys than such tracks the player chooses instead (topStepChoiceOwed, then TakeTopStep).
export function releaseHeldTopSteps(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
): GameState {
  const held = playerOf(state, faction).topStepsHeld;
  if (held === null || held.length === 0) return state;
  const keys = playerOf(state, faction).keys;
  if (keys > 0 && held.filter((track) => topStepOpen(state, faction, track)).length > keys) {
    return withPlayer(state, { ...playerOf(state, faction), topStepChoiceOwed: true });
  }
  let next = withPlayer(state, { ...playerOf(state, faction), topStepsHeld: null });
  const waiting: Track[] = [];
  for (const track of held) {
    const before = playerOf(next, faction).trackSteps[TRACK_INDEX[track]]!;
    if (before !== CONFIG.trackMax - 1) continue;
    if (playerOf(next, faction).keys === 0) {
      waiting.push(track);
      continue;
    }
    const climbed = climbTrack(next, faction, track, 1, events);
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
  return waiting.length === 0
    ? next
    : withPlayer(next, { ...playerOf(next, faction), topStepsHeld: waiting });
}

// When the action ends (the turn moves on, a new action begins, the phase changes), held steps are dropped.
export function dropHeldTopSteps(before: GameState, after: GameState): GameState {
  if (!after.players.some((p) => p.topStepsHeld !== null)) return after;
  if (
    after.phase === 'Playing' &&
    after.activePlayer === before.activePlayer &&
    !(before.actionTaken && !after.actionTaken)
  ) {
    return after;
  }
  let next = after;
  for (const player of after.players) {
    if (player.topStepsHeld !== null) {
      next = withPlayer(next, { ...player, topStepsHeld: null, topStepChoiceOwed: false });
    }
  }
  return next;
}

// One step from 9 onto the top of this track is open to the faction: they are on 9 and nobody else is on 10.
export function topStepOpen(state: GameState, faction: Faction, track: Track): boolean {
  const idx = TRACK_INDEX[track];
  return (
    playerOf(state, faction).trackSteps[idx] === CONFIG.trackMax - 1 &&
    !state.players.some(
      (other) => other.faction !== faction && other.trackSteps[idx] === CONFIG.trackMax,
    )
  );
}

// The key goes on this track: the step onto 10 held there is taken. The steps still held then wait for the keys
// left (another choice if those are still too few).
export function applyTakeTopStep(state: GameState, move: TakeTopStepMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  const held = player.topStepsHeld;
  if (!player.topStepChoiceOwed || held === null || player.keys === 0) {
    return moveRejected(state, `The ${name(move.player)} have no key to place on a track.`);
  }
  if (!held.includes(move.track) || !topStepOpen(state, move.player, move.track)) {
    const valid = held.filter((track) => topStepOpen(state, move.player, track));
    return moveRejected(
      state,
      `The ${name(move.player)} cannot take their key to the top of ${move.track}: choose ${valid.join(' or ')}.`,
    );
  }

  const events: GameEvent[] = [];
  const rest = held.filter((t) => t !== move.track);
  let next = withPlayer(state, {
    ...player,
    topStepChoiceOwed: false,
    topStepsHeld: rest.length === 0 ? null : rest,
  });
  const before = player.trackSteps[TRACK_INDEX[move.track]]!;
  const climbed = climbTrack(next, move.player, move.track, 1, events);
  next = climbed.state;
  events.unshift({
    kind: 'TrackAdvanced',
    faction: move.player,
    track: move.track,
    stepsBefore: before,
    stepsAfter: climbed.after,
  });
  next = trackRewards(next, move.player, before, climbed.after, events);
  next = releaseHeldTopSteps(next, move.player, events);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// Power for every reward step passed on the way up a track, in order (each is a separate gain).
export function trackRewards(
  state: GameState,
  faction: Faction,
  before: number,
  after: number,
  events: GameEvent[],
): GameState {
  let next = state;
  for (const { step, power } of CONFIG.trackPowerRewards) {
    if (before < step && step <= after) {
      next = gainPower(next, faction, power, 'Track', events);
    }
  }
  // Auren with their Tree of Serenity: VP for reaching the top.
  if (faction === 'Auren' && before < CONFIG.trackMax && after >= CONFIG.trackMax) {
    const tree = landscapeHex(next, faction);
    if (tree !== null) {
      next = gainVictoryPoints(
        next,
        faction,
        LANDSCAPES_CONFIG.aurenVictoryPoints,
        events,
        { kind: 'Landscape', hex: tree },
        { kind: 'Landscape', hex: tree },
      );
    }
  }
  return next;
}

// Moves the player down a track (the Acolytes paying for Volcano). No power is gained or lost on the way. Leaving the
// top step gives back the key spent to reach it, and frees the step for someone else.
export function descendTrack(
  state: GameState,
  faction: Faction,
  track: Track,
  steps: number,
  events: GameEvent[],
): GameState {
  const trackIdx = TRACK_INDEX[track];
  const player = playerOf(state, faction);
  const before = player.trackSteps[trackIdx]!;
  const after = Math.max(0, before - steps);
  const keyBack = before === CONFIG.trackMax && after < CONFIG.trackMax;
  events.push({
    kind: 'TrackDescended',
    faction,
    track,
    stepsBefore: before,
    stepsAfter: after,
  });
  if (keyBack) {
    events.push({ kind: 'KeyReturned', faction, track });
  }
  const nextSteps = player.trackSteps.slice();
  nextSteps[trackIdx] = after;
  let next = withPlayer(state, {
    ...player,
    trackSteps: nextSteps,
    keys: player.keys + (keyBack ? 1 : 0),
  });
  if (after !== before) {
    // arrives last on its new step
    const order = next.trackArrivals[trackIdx]!.filter((f) => f !== faction);
    order.push(faction);
    const nextArrivals = next.trackArrivals.slice();
    nextArrivals[trackIdx] = order;
    next = { ...next, trackArrivals: nextArrivals };
  }
  return next;
}

// One step up the chosen track, owed: the Cultists' because an opponent took the power from their build; the
// Acolytes' for a spade (between rounds too, when it is their turn to spend round-end spades).
export function applyTakeCultStep(state: GameState, move: TakeCultStepMove): MoveResult {
  const betweenRounds = state.phase === 'RoundEndSpades' && move.player === state.activePlayer;
  if (!betweenRounds) {
    const refusal = checkTurn(state, move.player);
    if (refusal !== null) return refusal;
  }
  const player = playerOf(state, move.player);
  if (player.cultStepsOwed === 0) {
    return moveRejected(state, `The ${name(move.player)} have no cult step to take.`);
  }

  const before = player.trackSteps[TRACK_INDEX[move.track]]!;
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next = withPlayer(state, { ...player, cultStepsOwed: player.cultStepsOwed - 1 });
  const climbed = climbTrack(next, move.player, move.track, 1, events);
  next = climbed.state;
  const after = climbed.after;
  events.unshift({
    kind: 'TrackAdvanced',
    faction: move.player,
    track: move.track,
    stepsBefore: before,
    stepsAfter: after,
  });
  next = trackRewards(next, move.player, before, after, events);
  if (after === before) {
    warnings.push({
      severity: 'Note',
      message: `The ${name(move.player)} cannot go further up ${move.track}, so the step is lost.`,
    });
  }
  if (
    betweenRounds &&
    playerOf(next, move.player).cultStepsOwed === 0 &&
    playerOf(next, move.player).spadesOwed === 0
  ) {
    next = continueAfterRoundEnd(next, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

// The Cultists give up the step an opponent's power brought them.
export function applyDeclineCultStep(state: GameState, move: DeclineCultStepMove): MoveResult {
  if (move.player !== 'Cultists') {
    return moveRejected(state, 'Only the Cultists may give up their cult step.');
  }
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (player.cultStepsOwed === 0) {
    return moveRejected(state, `The ${name(move.player)} have no cult step to give up.`);
  }
  const next = withPlayer(state, { ...player, cultStepsOwed: player.cultStepsOwed - 1 });
  return moveOkWithIssues(next, [], NO_ISSUES);
}

// Acolytes: the steps owed for a hex just made Volcano, paid down one track that has them all.
export function applyPayCultSteps(state: GameState, move: PayCultStepsMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  const steps = player.cultStepsToPay;
  if (steps === 0) {
    return moveRejected(state, `The ${name(move.player)} have no cult steps to pay.`);
  }
  const currentSteps = player.trackSteps[TRACK_INDEX[move.track]]!;
  if (currentSteps < steps) {
    return moveRejected(
      state,
      `The ${name(move.player)} have only ${currentSteps} steps on ${move.track}: ${steps} are owed, all from one track.`,
    );
  }

  const events: GameEvent[] = [];
  const before = currentSteps;
  let next = withPlayer(state, {
    ...player,
    cultStepsToPay: 0,
    altarStepsToPay: false,
    volcanoStepsPaid: player.altarStepsToPay ? null : { track: move.track, steps },
  });
  next = descendTrack(next, move.player, move.track, steps, events);
  // Acolytes with their Altar of Sacrifice: power for the reward steps left (not when paying for the Altar).
  if (
    move.player === 'Acolytes' &&
    !player.altarStepsToPay &&
    hasLandscape(next, move.player) &&
    !isIkm(next)
  ) {
    next = descentRewards(
      next,
      move.player,
      before,
      playerOf(next, move.player).trackSteps[TRACK_INDEX[move.track]]!,
      events,
    );
  }
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// ---------- Favours ----------

export function applyTakeFavor(state: GameState, move: TakeFavorMove): MoveResult {
  // The Ice Maidens take theirs during faction choice, straight after their starting terrain.
  const setup = state.phase === 'ChoosingFactions' && isInGame(state, move.player);
  if (!setup) {
    const refusal = checkTurn(state, move.player) ?? checkOffersAnswered(state);
    if (refusal !== null) return refusal;
  }

  const player = playerOf(state, move.player);
  if (player.favorsOwed === 0) {
    return moveRejected(state, `The ${name(move.player)} have no favour to take.`);
  }
  if (move.favor < 0 || move.favor >= FAVOR_COUNT) {
    return moveRejected(state, 'There is no such favour.');
  }
  if (playerHoldsFavor(player, move.favor)) {
    return moveRejected(state, `The ${name(move.player)} already have that favour.`);
  }
  const stack = state.favorBank[move.favor]!;
  if (stack.length === 0) {
    return moveRejected(state, 'That favour has run out.');
  }

  const events: GameEvent[] = [];
  let next = withPlayer(state, { ...player, favorsOwed: player.favorsOwed - 1 });
  next = takeFavorTile(next, move.player, move.favor, events);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// The top tile of that favour to the player (who doesn't hold one): its steps and the power they bring; the
// Conspirators' 2 coins.
export function takeFavorTile(
  state: GameState,
  faction: Faction,
  id: number,
  events: GameEvent[],
): GameState {
  const player = playerOf(state, faction);
  const stack = state.favorBank[id]!;
  const tile = stack[stack.length - 1]!; // the top tile
  const favor = FAVORS[id]!;
  const before = player.trackSteps[TRACK_INDEX[favor.track]]!;
  const nextFavorBank = state.favorBank.slice();
  nextFavorBank[id] = stack.slice(0, -1);
  let next: GameState = {
    ...withPlayer(state, { ...player, favorTiles: [...player.favorTiles, tile] }),
    favorBank: nextFavorBank,
  };
  const climbed = climbTrack(next, faction, favor.track, favor.steps, events);
  next = climbed.state;
  next = trackRewards(next, faction, before, climbed.after, events);
  if (faction === 'Conspirators') {
    // 2 coins with every favour
    const coins = playerOf(next, faction).coins + CONFIG.conspiratorsCoinsPerFavor;
    next = withPlayer(next, { ...playerOf(next, faction), coins });
    events.push({ kind: 'CoinGained', faction, newCoins: coins });
  }
  return next;
}

// The player is owed favours, to be chosen before their turn ends. A favour is only owed if there is
// still one the player could take; otherwise it is lost, with a warning (the move still goes ahead).
export function earnFavors(
  state: GameState,
  faction: Faction,
  count: number,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  if (count === 0) return state;

  let available = 0;
  for (let id = 0; id < FAVOR_COUNT; id++) {
    if (canTakeFavor(state, faction, id)) available++;
  }
  const player = playerOf(state, faction);
  const earned = Math.min(count, available - player.favorsOwed);
  if (earned < count) {
    warnings.push({
      severity: 'Note',
      message: `There are not enough favours left that the ${name(faction)} can take, so they gain ${Math.max(earned, 0)} instead of ${count}.`,
    });
  }
  if (earned <= 0) return state;

  events.push({ kind: 'FavorsEarned', faction, count: earned });
  return withPlayer(state, { ...player, favorsOwed: player.favorsOwed + earned });
}
