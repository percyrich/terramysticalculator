import { LandscapeOffer, PHASES, type Faction, type Phase, type Reach } from '../data/enums';
import { officialLandscapeName } from '../data/landscapes';
import { layoutContains } from '../data/map-layout';
import { moveRejected, type MoveResult } from '../moves/move-result';
import {
  isHexOccupied,
  isPlanning,
  hasPassed,
  playerOf,
  spadesPending,
  type GameState,
} from '../state/game-state';
import { piecesEqual, type Piece } from '../state/piece';
import { owesPriestChoice } from './landscapes-nafghar';
import { reachOf } from './queries';
import { name } from './rules';
import { formableTowns } from './towns';

const PHASE_INDEX: Readonly<Record<Phase, number>> = Object.freeze(
  Object.fromEntries(PHASES.map((phase, index) => [phase, index])) as Record<Phase, number>,
);

export function phaseIndex(phase: Phase): number {
  return PHASE_INDEX[phase];
}

// For anything a player does during a round. Returns a rejection, or null if they may proceed.
export function checkTurn(state: GameState, player: Faction): MoveResult | null {
  if (phaseIndex(state.phase) < phaseIndex('PlacingDwellings')) {
    return moveRejected(state, 'The game has not started yet.');
  }
  if (state.phase === 'PlacingDwellings') {
    return moveRejected(state, 'Starting dwellings are still being placed.');
  }
  if (state.phase === 'PickingPassTiles') {
    return moveRejected(state, 'Pass tiles are still being picked.');
  }
  if (state.phase === 'SettingUp') {
    return moveRejected(state, 'The game in progress is still being set up: press Done first.');
  }
  if (state.phase === 'OrderingTurns') {
    return moveRejected(state, 'Click the factions still in the round in turn order first.');
  }
  if (state.phase === 'RoundEndSpades') {
    return moveRejected(state, 'The round has ended: round-end spades are being spent.');
  }
  if (state.phase === 'Finished') {
    return moveRejected(state, 'The game is over.');
  }
  if (player !== state.activePlayer) {
    return moveRejected(state, `It is not the ${name(player)}' turn.`);
  }
  return null;
}

// Rewards after the action (a favour, a town, the stronghold's held power) wait for the power offers from it: those
// are part of the action.
export function checkOffersAnswered(state: GameState): MoveResult | null {
  if (state.powerOffers.length > 0) {
    return moveRejected(
      state,
      `Waiting for the ${name(state.powerOffers[0]!.player)} to accept or decline power.`,
    );
  }
  return null;
}

// For the one action per turn: it must be your turn, and you must not have acted yet.
export function checkAction(state: GameState, player: Faction): MoveResult | null {
  const refusal = checkTurn(state, player);
  if (refusal !== null) return refusal;
  // Free play: any number of actions, each once the one before is finished, until the faction passes.
  if (isPlanning(state) && hasPassed(state, player)) {
    return moveRejected(state, `The ${name(player)} have passed this round.`);
  }
  if (state.actionTaken && isPlanning(state)) {
    const unfinished = midAction(state, player, false);
    if (unfinished !== null) return unfinished;
  } else if (state.actionTaken) {
    return moveRejected(
      state,
      `The ${name(player)} have already taken their action this turn. Press End turn.`,
    );
  }
  // Only between the Chaos Magicians' two actions can these still be waiting.
  if (spadesPending(state)) {
    return moveRejected(
      state,
      `The ${name(player)} must finish spending their free spades first (or press Done).`,
    );
  }
  const p = playerOf(state, player);
  if (p.bridgesOwed > 0) {
    return moveRejected(state, `The ${name(player)} must place their bridge first.`);
  }
  if (state.powerOffers.length > 0) {
    return moveRejected(
      state,
      `Waiting for the ${name(state.powerOffers[0]!.player)} to accept or decline power.`,
    );
  }
  // The Riverwalkers decide about priests gained (e.g. as income) before anyone acts.
  const choosing = state.players.find(owesPriestChoice);
  if (choosing !== undefined) {
    return moveRejected(
      state,
      `Waiting for the ${name(choosing.faction)} to choose what to do with their priest.`,
    );
  }
  if (p.cultStepsToPay > 0) {
    return moveRejected(state, `The ${name(player)} must pay their cult steps first.`);
  }
  if (p.tokenOfferOwed) {
    return moveRejected(state, `The ${name(player)} must answer the power token offer first.`);
  }
  if (p.landscapeOffers !== LandscapeOffer.None) {
    return moveRejected(
      state,
      `The ${name(player)} must take or decline what their ${officialLandscapeName(player)} offers first.`,
    );
  }
  if (p.witchesTownBonusHex !== null) {
    return moveRejected(
      state,
      `The ${name(player)} must choose their town bonus first: 5 VP or 3 cult steps.`,
    );
  }
  return null;
}

// For free actions (conversions, burning): any time during your own turn, before or after your action, but not in
// the middle of it (e.g. between a transform and the dwelling built there) nor while power offers from it wait. The
// rewards after the action don't stop them, before, between or after them (MidAction's rewardsAllowed;
// as on BGA: 931629591 #359, 4 power to coins between the favour and the town).
export function checkFreeAction(state: GameState, player: Faction): MoveResult | null {
  const refusal = checkTurn(state, player);
  if (refusal !== null) return refusal;
  const unfinished = midAction(state, player, false, true);
  if (unfinished !== null) return unfinished;
  const choosing = state.players.find(owesPriestChoice);
  if (choosing !== undefined) {
    return moveRejected(
      state,
      `Waiting for the ${name(choosing.faction)} to choose what to do with their priest.`,
    );
  }
  return null;
}

// Whether the player is part-way through an action (see MidAction): for the view (the player button's dots).
export function isMidAction(state: GameState, player: Faction): boolean {
  return midAction(state, player, false) !== null;
}

// Something of the player's action still to finish (a favour to take, spades to spend or a dwelling to build on the
// hex just transformed, a bridge, a town, a priest choice, power offers to be answered, ...): a rejection naming it,
// or null if the action is complete (or none has begun). endingTurn: worded for End turn.
// rewardsAllowed: the rewards after the action don't count (free actions): a favour still to take, a town still to be
// formed, the Halflings' stronghold spades (RewardSpades) and the dwelling after them, the Riverwalkers' free bridges
// (BridgesOptional). Power offers from the action still do: they are part of it.
export function midAction(
  state: GameState,
  player: Faction,
  endingTurn: boolean,
  rewardsAllowed = false,
): MoveResult | null {
  const p = playerOf(state, player);
  if (!rewardsAllowed && p.favorsOwed > 0) {
    return moveRejected(
      state,
      `The ${name(player)} must take their favour ${endingTurn ? 'before ending their turn' : 'first'}.`,
    );
  }
  if (spadesPending(state) && !(rewardsAllowed && state.rewardSpades)) {
    return moveRejected(
      state,
      `The ${name(player)} must finish spending their free spades first (or press Done).`,
    );
  }
  if (p.bridgesOwed > 0 && !(rewardsAllowed && p.bridgesOptional)) {
    return moveRejected(
      state,
      p.bridgesOptional
        ? `The ${name(player)} must place their bridges first (or skip them).`
        : `The ${name(player)} must place their bridge first.`,
    );
  }
  if (owesPriestChoice(p)) {
    return moveRejected(
      state,
      `The ${name(player)} must choose what to do with their priest first.`,
    );
  }
  if (p.cultStepsToPay > 0) {
    return moveRejected(state, `The ${name(player)} must pay their cult steps first.`);
  }
  if (p.tokenOfferOwed) {
    return moveRejected(state, `The ${name(player)} must answer the power token offer first.`);
  }
  if (p.landscapeOffers !== LandscapeOffer.None) {
    return moveRejected(
      state,
      `The ${name(player)} must take or decline what their ${officialLandscapeName(player)} offers first.`,
    );
  }
  if (p.witchesTownBonusHex !== null) {
    return moveRejected(
      state,
      `The ${name(player)} must choose their town bonus first: 5 VP or 3 cult steps.`,
    );
  }
  if (p.passTileOwed || p.extraPassTileOwed) {
    return moveRejected(
      state,
      `The ${name(player)} must pick a new pass tile from the bank first.`,
    );
  }
  if (p.lakeDwellingOwed) {
    return moveRejected(
      state,
      `The ${name(player)} must place their free dwelling on a Lake hex first.`,
    );
  }
  if (p.iceMassesOwed !== null && p.iceMassesOwed.length > 0) {
    return moveRejected(
      state,
      `The ${name(player)} must place their free dwellings on the masses of Ice first.`,
    );
  }
  if (p.lavaOwed > 0 || p.lavaOwedAny > 0) {
    return moveRejected(state, `The ${name(player)} must place their lava first.`);
  }
  if (p.rockMovesOwed > 0) {
    return moveRejected(
      state,
      `The ${name(player)} must place or remove a glowing rock first (or press Done).`,
    );
  }
  if (p.freeUpgradeOwed) {
    return moveRejected(
      state,
      `The ${name(player)} must take their free shipping or spade step first.`,
    );
  }
  if (!rewardsAllowed && formableTowns(state, player).length > 0) {
    return moveRejected(
      state,
      `The ${name(player)} must form their town first (place a key token on it).`,
    );
  }
  if (state.powerOffers.length > 0) {
    return moveRejected(
      state,
      `Waiting for the ${name(state.powerOffers[0]!.player)} to accept or decline power.`,
    );
  }
  if (p.cultStepsOwed > 0) {
    return moveRejected(
      state,
      `The ${name(player)} must choose a track for their cult step first.`,
    );
  }
  if (p.topStepChoiceOwed) {
    return moveRejected(
      state,
      `The ${name(player)} must choose which track their key takes to the top first.`,
    );
  }
  return null;
}

// The piece must still be in its bank, and must be the leftmost one there.
export function checkLeftmostInBank(
  state: GameState,
  bank: readonly (Piece | null)[],
  piece: Piece,
  noun: string,
): MoveResult | null {
  const slot = bank.findIndex((p) => p !== null && piecesEqual(p, piece));
  if (slot < 0) {
    return moveRejected(state, `That ${noun} has already been built.`);
  }
  for (let left = 0; left < slot; left++) {
    if (bank[left] !== null) {
      return moveRejected(state, `Only the leftmost ${noun} can be built.`);
    }
  }
  return null;
}

export interface HexTargetCheck {
  readonly refusal: MoveResult | null;
  readonly reach: Reach;
}

// Can this faction transform or build on this hex? Checked in the order a player would want to hear it.
// reach: how the hex is reached (a carpet flight or tunnel is paid for by the caller, payForReach).
// allowSkip: whether carpets and tunnels may be used.
export function checkHexTarget(
  state: GameState,
  faction: Faction,
  hex: number,
  allowSkip: boolean,
): HexTargetCheck {
  if (!layoutContains(state.layout, hex)) {
    return { refusal: moveRejected(state, 'There is no such hex.'), reach: 'None' };
  }
  if (state.hexTerrain[hex] === 'River') {
    return {
      refusal: moveRejected(state, 'Rivers cannot be built on or transformed.'),
      reach: 'None',
    };
  }
  if (isHexOccupied(state, hex)) {
    return { refusal: moveRejected(state, 'That hex is already occupied.'), reach: 'None' };
  }
  // A carpet flight or tunnel only once per action (e.g. two free spades: only one may go on a hex reached so).
  const reach = reachOf(state, faction, hex, allowSkip && !state.skipUsed);
  if (reach === 'None' && allowSkip && state.skipUsed) {
    const withSkip = reachOf(state, faction, hex, true);
    if (withSkip === 'Carpet' || withSkip === 'Tunnel') {
      return {
        refusal: moveRejected(
          state,
          faction === 'Dwarves'
            ? `The ${name(faction)} have already tunnelled in this action: only one hex per action can be reached that way.`
            : `The ${name(faction)} have already used their carpet flight in this action: only one hex per action can be reached that way.`,
        ),
        reach: 'None',
      };
    }
  }
  if (reach === 'None') {
    return {
      refusal: moveRejected(state, `That hex is out of range of the ${name(faction)}' buildings.`),
      reach: 'None',
    };
  }
  return { refusal: null, reach };
}
