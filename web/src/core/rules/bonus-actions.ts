import { bonusActionSpades } from '../data/bonus-actions';
import { CONFIG } from '../data/config';
import { bonusActionIdsEqual, TRACK_INDEX, type BonusActionId, type Faction } from '../data/enums';
import { layoutContains } from '../data/map-layout';
import { isBasicTerrain } from '../data/terrains';
import type { GameEvent } from '../moves/game-events';
import {
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  BonusBuildMove,
  BonusCultStepMove,
  BonusDoubleActionMove,
  BonusSandstormMove,
  BonusShapeshiftMove,
  BonusSpadesMove,
  BonusTradingPostMove,
} from '../moves/moves';
import { ZERO_COST } from '../state/cost';
import {
  hexesBuiltOnBy,
  isHexOccupied,
  isPlanning,
  playerOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import {
  playerBonusActions,
  playerBuildTerrain,
  playerCanBuildOn,
  playerHasUnlocked,
  playerHome,
  playerNextBuilding,
} from '../state/player-state';
import { powerTotal } from '../state/power';
import { placeDwelling, upgrade } from './building';
import { checkAction } from './checks';
import { climbTrack, trackRewards } from './cults';
import { spadingOpen } from './landscapes';
import { burnAndSpend, removeTokens } from './power';
import { name } from './rules';
import { changeTerrain, checkTransformTo, gainSpades } from './terrain';
import { adjacentHexes } from './towns';

// One step (two for the Auren's stronghold) up the chosen track.
export function applyBonusCultStep(state: GameState, move: BonusCultStepMove): MoveResult {
  const actionRefusal = checkAction(state, move.player);
  if (actionRefusal !== null) return actionRefusal;
  const bonus: BonusActionId = playerBonusActions(playerOf(state, move.player)).find(
    (unlocked) =>
      unlocked.source === move.source &&
      (unlocked.action === 'CultStep' || unlocked.action === 'TwoCultSteps'),
  ) ?? { source: move.source, action: 'CultStep' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;

  const steps = bonus.action === 'TwoCultSteps' ? 2 : 1;
  const before = playerOf(state, move.player).trackSteps[TRACK_INDEX[move.track]]!;
  const events: GameEvent[] = [];
  const climbed = climbTrack(
    { ...state, actionTaken: true },
    move.player,
    move.track,
    steps,
    events,
  );
  let next = climbed.state;
  const after = climbed.after;
  const warnings: readonly Issue[] =
    after < before + steps
      ? [
          {
            severity: 'Note',
            message: `The ${name(move.player)} cannot go further up ${move.track} (the top step needs a key, and only one player may be on it), so ${after === before ? 'the step is' : 'a step is'} lost.`,
          },
        ]
      : NO_ISSUES;
  events.unshift({
    kind: 'TrackAdvanced',
    faction: move.player,
    track: move.track,
    stepsBefore: before,
    stepsAfter: after,
  });
  next = trackRewards(next, move.player, before, after, events);
  next = markBonusActionUsed(next, move.player, bonus);
  return moveOkWithIssues(next, events, warnings);
}

// The bonus action gives its free spades, which must then be spent at once (SpendSpades), before
// anything else but free actions. It is the turn's action.
export function applyBonusSpades(state: GameState, move: BonusSpadesMove): MoveResult {
  const actionRefusal = checkAction(state, move.player);
  if (actionRefusal !== null) return actionRefusal;
  const spadeBonus = playerBonusActions(playerOf(state, move.player)).find(
    (bonus) => bonus.source === move.source && bonusActionSpades(bonus.action) > 0,
  );
  if (spadeBonus === undefined) {
    return moveRejected(
      state,
      `The ${name(move.player)} have no spade bonus action from their ${move.source}.`,
    );
  }
  const refusal = checkBonusAction(state, move.player, spadeBonus);
  if (refusal !== null) return refusal;

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next = gainSpades(
    { ...state, actionTaken: true, spadedHexes: [] },
    move.player,
    bonusActionSpades(spadeBonus.action),
    events,
    warnings,
    { kind: 'Octagon', bonus: spadeBonus },
  );
  if (spadeBonus.action === 'SelkiesSpade') {
    // shipping +1 until these spades are done (finishSpading)
    next = { ...next, shippingBoost: true };
  }
  next = markBonusActionUsed(next, move.player, spadeBonus);
  return moveOkWithIssues(next, events, warnings);
}

// A free dwelling on any empty hex of home terrain: range does not matter.
export function applyBonusBuild(state: GameState, move: BonusBuildMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'BuildOnHomeTerrain' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  const dwelling = playerNextBuilding(player, 'Dwelling');
  if (dwelling === null) {
    return moveRejected(state, `The ${name(move.player)} have no dwellings left to build.`);
  }
  if (!layoutContains(state.layout, move.hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (isHexOccupied(state, move.hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }
  if (!playerCanBuildOn(player, state.hexTerrain[move.hex]!)) {
    return moveRejected(state, `This bonus action builds only on ${playerBuildTerrain(player)}.`);
  }

  const events: GameEvent[] = [];
  let next = placeDwelling(state, dwelling, move.hex, ZERO_COST, events);
  next = markBonusActionUsed(next, move.player, bonus);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// A free upgrade to a trading post: everything else is as for a normal upgrade.
export function applyBonusTradingPost(state: GameState, move: BonusTradingPostMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'FreeTradingPost' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  const tradingPost = playerNextBuilding(playerOf(state, move.player), 'TradingPost');
  if (tradingPost === null) {
    return moveRejected(state, `The ${name(move.player)} have no trading posts left.`);
  }
  return upgrade(state, tradingPost, move.hex, bonus);
}

// Chaos Magicians: this is the turn's action, and two more follow (see applyMove).
export function applyBonusDoubleAction(state: GameState, move: BonusDoubleActionMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'DoubleAction' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  // In Free play, where actions are not counted, the octagon is only marked used.
  const next = isPlanning(state)
    ? markBonusActionUsed({ ...state, actionTaken: true }, move.player, bonus)
    : markBonusActionUsed({ ...state, actionsOwed: 2 }, move.player, bonus);
  return moveOkWithIssues(next, [], NO_ISSUES);
}

// Nomads: a hex next to one of their buildings (bridges count; shipping does not) becomes Desert. No
// spades are spent, so nothing scores for spades. A dwelling may then be built there, paid (BuildOnSpadedHex),
// or Done gives that up.
export function applyBonusSandstorm(state: GameState, move: BonusSandstormMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'Sandstorm' };
  const refusal = checkBonusAction(state, move.player, bonus);
  if (refusal !== null) return refusal;
  if (!layoutContains(state.layout, move.hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (state.hexTerrain[move.hex] === 'River') {
    return moveRejected(state, 'Rivers cannot be built on or transformed.');
  }
  if (isHexOccupied(state, move.hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }
  const home = playerHome(playerOf(state, move.player))!;
  const terrainRefusal = checkTransformTo(state, move.player, move.hex, home);
  if (terrainRefusal !== null) return terrainRefusal;
  if (
    !hexesBuiltOnBy(state, move.player).some((built) =>
      adjacentHexes(state, move.player, built).includes(move.hex),
    )
  ) {
    return moveRejected(
      state,
      `The sandstorm only reaches hexes next to the ${name(move.player)}' buildings.`,
    );
  }

  const events: GameEvent[] = [];
  let next: GameState = {
    ...changeTerrain(state, move.hex, home, events),
    actionTaken: true,
    spadedHexes: [],
  };
  next = markBonusActionUsed(next, move.player, bonus);
  const buildable: GameState = { ...next, spadedHexes: [move.hex] };
  if (spadingOpen(buildable, move.player)) {
    next = buildable;
  }
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// Shapeshifters' stronghold: their home terrain moves to another basic terrain that is nobody's home, for 5 power
// (burning first if needed) or 5 power tokens removed for the game (lowest bowls first). The turn's action, as often
// as they like once unlocked: not once a round (as on BGA).
export function applyBonusShapeshift(state: GameState, move: BonusShapeshiftMove): MoveResult {
  const bonus: BonusActionId = { source: move.source, action: 'Shapeshift' };
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  if (!playerHasUnlocked(playerOf(state, move.player), bonus)) {
    return moveRejected(state, `The ${name(move.player)} have not unlocked that bonus action.`);
  }
  if (!isBasicTerrain(move.to)) {
    return moveRejected(
      state,
      `The ${name(move.player)}' home must be one of the seven basic terrains, not ${move.to}.`,
    );
  }
  const owner = state.players.find((player) => playerHome(player) === move.to);
  if (owner !== undefined) {
    return moveRejected(
      state,
      owner.faction === move.player
        ? `${move.to} already is the ${name(move.player)}' home terrain.`
        : `${move.to} is the ${name(owner.faction)}' home terrain.`,
    );
  }

  const events: GameEvent[] = [];
  let next: GameState;
  if (move.payWithTokens) {
    if (powerTotal(playerOf(state, move.player).power) < CONFIG.shapeshiftCost) {
      return moveRejected(
        state,
        `The ${name(move.player)} need ${CONFIG.shapeshiftCost} power tokens to remove.`,
      );
    }
    next = removeTokens(state, move.player, CONFIG.shapeshiftCost, events);
  } else {
    const paid = burnAndSpend(state, move.player, CONFIG.shapeshiftCost, events);
    if (paid === null) {
      return moveRejected(
        state,
        `The ${name(move.player)} need ${CONFIG.shapeshiftCost} power in bowl 3 (burning included).`,
      );
    }
    next = paid;
  }

  next = {
    ...withPlayer(next, {
      ...playerOf(next, move.player),
      shapeshifterHome: move.to,
      polestarReturnHome: null,
    }),
    actionTaken: true,
  };
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// For a bonus action: it must be the player's turn and their action not yet taken (it IS the action),
// and the bonus action must be unlocked and not used yet this round.
export function checkBonusAction(
  state: GameState,
  player: Faction,
  bonus: BonusActionId,
): MoveResult | null {
  const refusal = checkAction(state, player);
  if (refusal !== null) return refusal;
  const p = playerOf(state, player);
  if (!playerHasUnlocked(p, bonus)) {
    return moveRejected(state, `The ${name(player)} have not unlocked that bonus action.`);
  }
  if (p.bonusActionsUsed.some((b) => bonusActionIdsEqual(b, bonus))) {
    return moveRejected(
      state,
      `The ${name(player)} have already used that bonus action this round.`,
    );
  }
  return null;
}

export function markBonusActionUsed(
  state: GameState,
  faction: Faction,
  bonus: BonusActionId,
): GameState {
  const player = playerOf(state, faction);
  return withPlayer(state, {
    ...player,
    bonusActionsUsed: [...player.bonusActionsUsed, bonus],
  });
}
