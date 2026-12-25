import type { Faction, PlayMode } from '../data/enums';
import type { GameEvent } from '../moves/game-events';
import {
  moveOk,
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type { Move, CancelPriestDebtMove, SelectFactionMove, SetModeMove } from '../moves/moves';
import {
  anyoneInDebt,
  gameOptionsOf,
  hasPassed,
  isInGame,
  isPlanning,
  playerOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import type { FreePlan } from '../state/game-state-parts';
import { midAction } from './checks';
import { returnPriestsFromReturningSlots } from './cults';
import { setupIssues } from './position-checks';
import { endRound, releaseHeldPower } from './rounds';
import { debtText, name } from './rules';

// Repeated edits of one value by one faction share a key, and merge in History into one record and one undo step;
// null for every other move.
export function mergeKey(move: Move): string | null {
  switch (move.$type) {
    case 'EditResource':
      return `${move.player}:${move.resource}`;
    case 'EditPowerToken':
      return `${move.player}:power`;
    case 'EditGainPriest':
      return `${move.player}:priests`;
    case 'EditSafe':
      return `${move.player}:safe contents`;
    case 'CalculatorGain':
      return `${move.player}:calculator ${move.kind}`;
    case 'TakePassTileCoin':
      return `pass tile ${move.tile}:coin taken`;
    case 'ChooseForSafe':
      return `${move.player}:safe`;
    case 'StoreInTreasury':
      return `${move.player}:safe`; // settling joins the choices before it
    case 'EditTrack':
      return `${move.player}:${move.track}`;
    case 'EditLevel':
      return `${move.player}:${move.level}`;
    case 'EditPassTileCoins':
      return `pass tile ${move.tile}:coins`;
    case 'CancelPriestDebt':
      return `${move.player}:priest debt`;
    case 'AdjustStartingVictoryPoints':
      return `${move.player}:starting VP`;
    default:
      return null;
  }
}

export function modeName(mode: PlayMode): string {
  switch (mode) {
    case 'Strict':
      return 'Strict';
    case 'Lenient':
      return 'Lenient';
    default:
      return 'Free';
  }
}

export function applySetMode(state: GameState, move: SetModeMove): MoveResult {
  if (state.phase === 'ChoosingGame') {
    return moveRejected(
      state,
      'Choose the game first: the mode to start in is one of its options.',
    );
  }
  if (gameOptionsOf(state).calculator) {
    return moveRejected(state, 'Calculator plays in Free mode throughout.');
  }
  if (move.mode === state.mode) {
    return moveRejected(state, `The game is already in ${modeName(move.mode)} mode.`);
  }
  if (move.mode === 'Free' && state.phase === 'SettingUp') {
    return moveRejected(
      state,
      'Free is not available while a game in progress is set up: choose Strict or Lenient for afterwards.',
    );
  }
  if (move.mode === 'Free' && state.phase === 'OrderingTurns') {
    return moveRejected(state, 'Finish the turn order first.');
  }
  if (move.mode === 'Strict' && state.phase !== 'SettingUp' && anyoneInDebt(state)) {
    return moveRejected(state, `Strict can't begin while ${debtText(state, false, true)}`);
  }

  const events: GameEvent[] = [];
  let next: GameState = { ...state, mode: move.mode };
  if (state.planning !== null) {
    return leaveFree(state, next, state.planning, events);
  }
  // Free begins at once during the rounds; before round 1, once it begins (beginRound).
  if (move.mode === 'Free' && (state.phase === 'Playing' || state.phase === 'RoundEndSpades')) {
    const active = state.activePlayer;
    next = {
      ...next,
      planning: {
        entryPlayer: active,
        entryActionTaken: state.actionTaken,
        entryActionsOwed: state.actionsOwed,
        entryRound: state.round,
        acted: [],
        selected: active,
      },
    };
    events.push({ kind: 'PlanningStarted', selected: active });
  }
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// Out of Free: the selected faction's action must be finished, and every check of FinishSetup must pass. Then, if a
// round was advanced in Free, the turn-order step; otherwise the faction whose turn it was on entering has it back,
// with its action taken if it acted in Free.
function leaveFree(
  state: GameState,
  next: GameState,
  plan: FreePlan,
  events: GameEvent[],
): MoveResult {
  next = { ...next, planning: null };
  if (state.phase === 'Finished') {
    return moveOkWithIssues(next, events, NO_ISSUES);
  }
  if (state.phase === 'RoundEndSpades') {
    return moveRejected(state, 'Finish spending the round-end spades first.');
  }
  if (state.activePlayer !== null) {
    const unfinished = midAction(state, state.activePlayer, false);
    if (unfinished !== null) return unfinished;
  }
  const issues = setupIssues(next);
  if (issues.length > 0) {
    return moveOkWithIssues(
      state,
      [],
      issues.map((message) => ({ severity: 'Error', message })),
    );
  }

  if (state.round > plan.entryRound) {
    const warnings: Issue[] = [];
    return moveOkWithIssues(beginOrdering(next, events, warnings), events, warnings);
  }
  const entry = plan.entryPlayer ?? state.activePlayer!;
  const acted = plan.acted.includes(entry);
  next = {
    ...next,
    activePlayer: entry,
    actionTaken: plan.entryActionTaken || acted,
    actionsOwed: acted ? 0 : plan.entryActionsOwed,
    skipUsed: false,
  };
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// Setup: the faction the tools are for. Free: the faction that acts, starting afresh (as if its turn began; the one
// before must have finished its action, and gives up what a turn's end gives up).
export function applySelectFaction(state: GameState, move: SelectFactionMove): MoveResult {
  if (!isInGame(state, move.faction)) {
    return moveRejected(state, `The ${name(move.faction)} are not in the game.`);
  }
  if (state.phase !== 'SettingUp' && !isPlanning(state)) {
    return moveRejected(
      state,
      'A faction is selected only while setting up a game in progress, or in Free play.',
    );
  }
  if (state.activePlayer === move.faction) {
    return moveRejected(state, `The ${name(move.faction)} are already selected.`);
  }
  const events: GameEvent[] = [];
  if (state.phase === 'SettingUp') {
    return moveOkWithIssues({ ...state, activePlayer: move.faction }, events, NO_ISSUES);
  }
  if (state.phase !== 'Playing') {
    return moveRejected(state, 'Finish spending the round-end spades first.');
  }

  let next = state;
  if (state.activePlayer !== null) {
    const current = state.activePlayer;
    const unfinished = midAction(state, current, false);
    if (unfinished !== null) return unfinished;
    next = withPlayer(next, {
      ...playerOf(next, current),
      priestExchangesLeft: 0,
      hourglassResting: false,
    });
    next = returnPriestsFromReturningSlots(next, events);
  }
  next = {
    ...next,
    activePlayer: move.faction,
    actionTaken: false,
    actionsOwed: 0,
    skipUsed: false,
    planning: { ...next.planning!, selected: move.faction },
  };
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// Free play: the faction stays selected; once everyone has passed, the round ends.
export function endFreeTurn(state: GameState, player: Faction): MoveResult {
  const unfinished = midAction(state, player, true);
  if (unfinished !== null) return unfinished;
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  state = releaseHeldPower(state, player, events);
  const ended: GameState = {
    ...withPlayer(state, {
      ...playerOf(state, player),
      priestExchangesLeft: 0,
      hourglassResting: false,
    }),
    actionTaken: false,
    actionsOwed: 0,
  };
  let next = returnPriestsFromReturningSlots(ended, events);
  if (next.passOrder.length === next.players.length) {
    next = endRound(next, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

export function applyCancelPriestDebt(state: GameState, move: CancelPriestDebtMove): MoveResult {
  if (state.phase !== 'SettingUp' && !isPlanning(state)) {
    return moveRejected(
      state,
      'A priest owed is cancelled only while setting up a game in progress, or in Free play.',
    );
  }
  if (!isInGame(state, move.player)) {
    return moveRejected(state, `The ${name(move.player)} are not in the game.`);
  }
  const player = playerOf(state, move.player);
  if (player.priestDebt === 0) {
    return moveRejected(state, `The ${name(move.player)} owe no priest.`);
  }
  return moveOk(withPlayer(state, { ...player, priestDebt: player.priestDebt - 1 }), {
    kind: 'PriestDebtPaid',
    faction: move.player,
    debt: player.priestDebt - 1,
  });
}

// ---------- The turn-order step ----------

// After Setup's Done, or leaving Free once a round was advanced: the factions still in the round are clicked into
// turn order. If everyone has passed, there is nothing to order: the round ends.
export function beginOrdering(state: GameState, events: GameEvent[], warnings: Issue[]): GameState {
  const next: GameState = {
    ...state,
    activePlayer: null,
    actionTaken: false,
    actionsOwed: 0,
    skipUsed: false,
    spadedHexes: [],
  };
  if (next.passOrder.length === next.players.length) {
    return endRound({ ...next, phase: 'Playing' }, events, warnings);
  }
  // Calculator: the one faction plays on at once, in Free.
  if (gameOptionsOf(next).calculator) {
    const only = next.players[0]!.faction;
    return beginPlanningIfFree(
      { ...next, phase: 'Playing', activePlayer: only, turnOrder: [only] },
      events,
    );
  }
  events.push({ kind: 'TurnOrderStepBegan' });
  return { ...next, phase: 'OrderingTurns', startOrder: [] };
}

// Play goes on in Free mode with no Free play under way yet (after Setup in Free, i.e. Calculator): it begins now,
// from the active player's turn.
function beginPlanningIfFree(state: GameState, events: GameEvent[]): GameState {
  if (state.mode !== 'Free' || state.planning !== null || state.phase !== 'Playing') {
    return state;
  }
  events.push({ kind: 'PlanningStarted', selected: state.activePlayer });
  return {
    ...state,
    planning: {
      entryPlayer: state.activePlayer,
      entryActionTaken: state.actionTaken,
      entryActionsOwed: state.actionsOwed,
      entryRound: state.round,
      acted: [],
      selected: state.activePlayer,
    },
  };
}

// The faction takes the next place among those still in the round. With the last of them, play goes on: the first
// clicked begins their turn, the passed factions after them in the order they passed.
export function orderTurn(state: GameState, faction: Faction): MoveResult {
  if (!isInGame(state, faction)) {
    return moveRejected(state, `The ${name(faction)} are not in the game.`);
  }
  if (hasPassed(state, faction)) {
    return moveRejected(
      state,
      `The ${name(faction)} have passed: they keep their place in the pass order.`,
    );
  }
  const order = state.startOrder ?? [];
  if (order.includes(faction)) {
    return moveRejected(state, `The ${name(faction)} already have a place in the turn order.`);
  }
  const nextOrder = [...order, faction];
  const events: GameEvent[] = [{ kind: 'TurnOrderChosen', faction, position: nextOrder.length }];
  if (nextOrder.length < state.players.length - state.passOrder.length) {
    return moveOkWithIssues({ ...state, startOrder: nextOrder }, events, NO_ISSUES);
  }

  const next: GameState = {
    ...state,
    phase: 'Playing',
    turnOrder: [...nextOrder, ...state.passOrder],
    startOrder: null,
    activePlayer: nextOrder[0] ?? null,
    actionTaken: false,
  };
  return moveOkWithIssues(beginPlanningIfFree(next, events), events, NO_ISSUES);
}

// That faction loses its place, and so does every faction clicked after it.
export function unorderTurn(state: GameState, faction: Faction): MoveResult {
  const order = state.startOrder ?? [];
  const position = order.indexOf(faction);
  if (position < 0) {
    return moveRejected(state, `The ${name(faction)} do not have a place in the turn order yet.`);
  }
  return moveOk({ ...state, startOrder: order.slice(0, position) });
}
