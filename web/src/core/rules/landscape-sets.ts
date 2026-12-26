import type { Faction, LandscapeSide } from '../data/enums';
import {
  hasLandscapeInGame,
  isTwoSidedLandscape,
  landscapeIdeas,
  landscapeName,
} from '../data/landscape-sets';
import { isTwoSidedIdea } from '../data/landscape-texts';
import { moveRejected, type MoveResult } from '../moves/move-result';
import type {
  AddPlayerMove,
  EditLandscapeIdeaMove,
  EditLandscapeMove,
  PlaceLandscapeMove,
} from '../moves/moves';
import {
  gameOptionsOf,
  hasLandscape,
  isInGame,
  playerOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import { applyEditLandscape, checkEditing, edited } from './edit-position';
import { applyAddPlayer } from './game-setup';
import { applyPlaceLandscape } from './landscapes';
import { driftIceBoosts, glimmeringPool } from './landscapes-nafghar';
import { name } from './rules';

// The landscape sets (landscape-sets.ts): what they add round the moves that join a faction and place or set up its
// landscape. Each wraps the move's own rules (applyAddPlayer, applyPlaceLandscape, applyEditLandscape), which know
// nothing of the sets beyond the names and prerequisites they read through landscape-sets.

// A faction joins with its landscape idea: required (1 to the number of ideas) for a fan faction with a choice in
// this game; none for any other (a fan faction with a single idea gets it).
export function applyAddPlayerWithLandscape(state: GameState, move: AddPlayerMove): MoveResult {
  const joined = applyAddPlayer(state, move);
  if (!joined.accepted) return joined;
  const faction = move.faction;
  const landscapeIdea = move.landscapeIdea ?? 0;
  const ideas = landscapeIdeas(state, faction);
  if (ideas.length > 1 && (landscapeIdea < 1 || landscapeIdea > ideas.length)) {
    return moveRejected(
      state,
      `The ${name(faction)} must choose one of their ${ideas.length} landscapes as they join.`,
    );
  }
  if (ideas.length <= 1 && landscapeIdea !== 0) {
    return moveRejected(state, `The ${name(faction)} have no landscape to choose in this game.`);
  }
  if (ideas.length === 0) return joined;
  const idea = ideas.length === 1 ? 1 : landscapeIdea;
  return {
    ...joined,
    state: withPlayer(joined.state, {
      ...playerOf(joined.state, faction),
      landscapeIdea: idea,
    }),
  };
}

// A landscape placed: the faction must have one in this game, and only a two-sided one goes side B up. The side
// stays with the faction once it is on the map.
export function applyPlaceLandscapeInSet(state: GameState, move: PlaceLandscapeMove): MoveResult {
  const side: LandscapeSide = move.side ?? 'A';
  if (gameOptionsOf(state).landscapes && isInGame(state, move.player)) {
    const refusal = checkSetLandscape(state, move.player, side);
    if (refusal !== null) return refusal;
  }
  const pool = glimmeringPool(state, move); // Nafghar's Glimmering Pool: the Wisps' own ways to lay it
  if (pool !== null) return pool;
  if (driftIceBoosts(state, move.player)) {
    // Nafghar's Drift Ice: shipping +1 for its own transform
    const boosted = withSide(
      applyPlaceLandscape({ ...state, driftIceBoost: true }, move),
      move.player,
      side,
    );
    return boosted.accepted
      ? { ...boosted, state: { ...boosted.state, driftIceBoost: false } }
      : { ...boosted, state }; // (a refusal keeps nothing)
  }
  return withSide(applyPlaceLandscape(state, move), move.player, side);
}

// Setup: the same for a landscape put on the map directly.
export function applyEditLandscapeInSet(state: GameState, move: EditLandscapeMove): MoveResult {
  const side: LandscapeSide = move.side ?? 'A';
  if (gameOptionsOf(state).landscapes && isInGame(state, move.player)) {
    const refusal = checkSetLandscape(state, move.player, side);
    if (refusal !== null) return refusal;
  }
  return move.hex === null
    ? applyEditLandscape(state, move)
    : withSide(applyEditLandscape(state, move), move.player, side);
}

// Setup: the fan faction's idea changed.
export function applyEditLandscapeIdea(state: GameState, move: EditLandscapeIdeaMove): MoveResult {
  const faction = move.player;
  const refusal = checkEditing(state, faction);
  if (refusal !== null) return refusal;
  const ideas = landscapeIdeas(state, faction);
  if (ideas.length <= 1) {
    return moveRejected(state, `The ${name(faction)} have no landscape to choose in this game.`);
  }
  if (move.idea < 1 || move.idea > ideas.length) {
    return moveRejected(
      state,
      `The ${name(faction)} have ${ideas.length} landscapes to choose from.`,
    );
  }
  const player = playerOf(state, faction);
  const chosen = ideas[move.idea - 1]!;
  if (move.idea === player.landscapeIdea) {
    return moveRejected(state, `The ${name(faction)} already play with their ${chosen.name}.`);
  }
  const side: LandscapeSide = isTwoSidedIdea(chosen) ? player.landscapeSide : 'A';
  return edited(withPlayer(state, { ...player, landscapeIdea: move.idea, landscapeSide: side }));
}

// Why this faction can't place a landscape with this side up in this game, or null.
function checkSetLandscape(
  state: GameState,
  faction: Faction,
  side: LandscapeSide,
): MoveResult | null {
  if (!hasLandscapeInGame(state, faction)) {
    return moveRejected(state, `The ${name(faction)} have no special landscape in this game.`);
  }
  if (side === 'B' && !isTwoSidedLandscape(state, faction)) {
    return moveRejected(
      state,
      `The ${name(faction)}' ${landscapeName(state, faction)} has only one side.`,
    );
  }
  return null;
}

// An accepted move that put the landscape on the map: the side it went with.
function withSide(result: MoveResult, faction: Faction, side: LandscapeSide): MoveResult {
  if (result.accepted && isInGame(result.state, faction) && hasLandscape(result.state, faction)) {
    return {
      ...result,
      state: withPlayer(result.state, {
        ...playerOf(result.state, faction),
        landscapeSide: side,
      }),
    };
  }
  return result;
}
