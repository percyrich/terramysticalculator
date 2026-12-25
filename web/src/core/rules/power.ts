import { CONFIG } from '../data/config';
import type { Faction } from '../data/enums';
import { factionAcceptsFreePowerAutomatically, factionBuildingPower } from '../data/factions';
import { POWER_ACTION_COUNT, POWER_ACTIONS } from '../data/power-actions';
import type { GameEvent, PowerSource } from '../moves/game-events';
import { moveOkWithIssues, moveRejected, type Issue, type MoveResult } from '../moves/move-result';
import type { AnswerTokenOfferMove, TakePowerActionMove } from '../moves/moves';
import { bridgesLeft, isPlanning, playerOf, withPlayer, type GameState } from '../state/game-state';
import type { PowerOffer } from '../state/game-state-parts';
import { multiplyIncome } from '../state/income';
import { playerStrongholdBuilt } from '../state/player-state';
import {
  addPowerTokens,
  burnPowerOnce,
  burnsForPower,
  gainPowerWithMoved,
  powerGainCapacity,
  powerTotal,
  removePowerTokens,
  spendPower,
} from '../state/power';
import { checkAction, checkTurn } from './checks';
import { affordableGain } from './fan-factions';
import { campNextTo } from './landscapes';
import { palaceOffer, palaceReaction } from './landscapes-ikm';
import {
  coinPowerActionCost,
  insightRefusal,
  insightTimes,
  siphon,
  siphonReset,
  wyrmOfferDiscount,
} from './landscapes-nafghar';
import { powerActionCost, powerActionOpen } from './queries';
import { receive } from './rounds';
import { debtWarning, gainVictoryPoints, name } from './rules';
import { gainSpades } from './terrain';
import { adjacentHexes, bridgeSpots } from './towns';

// ---------- Gaining, spending, tokens ----------

export function gainPower(
  state: GameState,
  faction: Faction,
  amount: number,
  source: PowerSource,
  events: GameEvent[],
): GameState {
  const player = playerOf(state, faction);
  const { power: after, moved } = gainPowerWithMoved(player.power, amount);
  if (moved === 0) return state; // nothing could move: all tokens already in bowl 3 (or none left)
  events.push({
    kind: 'PowerGained',
    faction,
    source,
    amount: moved,
    before: player.power,
    after,
  });
  return withPlayer(state, { ...player, power: after });
}

// Spends this much power from bowl 3, burning first as needed. Null if even burning can't make enough.
export function burnAndSpend(
  state: GameState,
  faction: Faction,
  cost: number,
  events: GameEvent[],
): GameState | null {
  const player = playerOf(state, faction);
  const wyrm = faction === 'ChildrenOfTheWyrm'; // 2 tokens on for every one burned
  const burns = burnsForPower(player.power, cost, wyrm);
  if (burns === null) return null;
  let power = player.power;
  for (let i = 0; i < burns; i++) {
    power = burnPowerOnce(power, wyrm);
    events.push({ kind: 'PowerBurned', faction, after: power });
  }
  power = spendPower(power, cost);
  return withPlayer(state, { ...player, power });
}

// Power tokens leave the game for good, from the lowest bowls first.
export function removeTokens(
  state: GameState,
  faction: Faction,
  count: number,
  events: GameEvent[],
): GameState {
  const player = playerOf(state, faction);
  const after = removePowerTokens(player.power, count);
  events.push({
    kind: 'PowerTokensRemoved',
    faction,
    count: powerTotal(player.power) - powerTotal(after),
    after,
  });
  return withPlayer(state, { ...player, power: after });
}

// New power tokens join a bowl.
export function addTokens(
  state: GameState,
  faction: Faction,
  bowl: number,
  count: number,
  events: GameEvent[],
): GameState {
  if (count <= 0) return state;
  const player = playerOf(state, faction);
  const after = addPowerTokens(player.power, bowl, count);
  events.push({ kind: 'PowerTokensAdded', faction, bowl, count, after });
  return withPlayer(state, { ...player, power: after });
}

// ---------- Power from neighbours' builds (automatic, part of the move that causes it) ----------

// When a player builds (or upgrades), every other player with buildings next to the hex (their own
// bridges included) is offered power: the total power value of those buildings. Offers wait in player
// order (the players after the builder, going round) and are answered with AcceptPower / DeclinePower.
// A player who could gain no power at all (everything in bowl 3) gets no offer. Free offers are accepted
// automatically (see acceptFreeOffers).
export function neighborsGainPower(
  state: GameState,
  builder: Faction,
  hex: number,
  events: GameEvent[],
): GameState {
  if (isPlanning(state)) {
    return state; // Free play: nobody is offered power (and the Cultists and Shapeshifters get nothing for it)
  }
  let next = siphonReset(state, builder); // a new build for Nafghar's Siphon
  const start = next.turnOrder.indexOf(builder);
  const count = next.turnOrder.length;
  for (let offset = 1; offset < count; offset++) {
    const faction = next.turnOrder[(start + offset) % count]!;
    let total = 0;
    for (const n of adjacentHexes(next, faction, hex)) {
      const piece = next.map[n];
      if (piece !== null && piece !== undefined && piece.owner === faction) {
        total += factionBuildingPower(faction, piece.kind);
      }
    }
    // Nomads: a build next to their Trading Camp may be answered with a coin, so it is offered even when no power fits.
    if (
      total === 0 ||
      (powerGainCapacity(playerOf(next, faction).power) === 0 && !campNextTo(next, faction, hex))
    ) {
      continue;
    }
    events.push({ kind: 'PowerOffered', faction, power: total });
    next = {
      ...next,
      powerOffers: [...next.powerOffers, { player: faction, power: total, hex, builder }],
    };
    if (builder === 'Cultists' || builder === 'Shapeshifters') {
      next = {
        ...next,
        pendingCultistReaction: { cultists: builder, anyAccepted: false },
      };
    }
  }
  return resolveCultists(acceptFreeOffers(next, events), events);
}

// Once every offer from the Cultists' build is answered: a step on a track of their choice if anyone accepted
// (cultStepsOwed, then TakeCultStep), or 1 power if everyone declined.
export function resolveCultists(state: GameState, events: GameEvent[]): GameState {
  const reaction = state.pendingCultistReaction;
  if (reaction === null || state.powerOffers.some((offer) => offer.builder === reaction.cultists)) {
    return state;
  }
  const next: GameState = { ...state, pendingCultistReaction: null };
  if (reaction.cultists === 'Shapeshifters') {
    if (!reaction.anyAccepted) {
      return gainPower(
        next,
        reaction.cultists,
        CONFIG.shapeshiftersPowerWhenDeclined,
        'Shapeshifters',
        events,
      );
    }
    return withPlayer(next, { ...playerOf(next, reaction.cultists), tokenOfferOwed: true });
  }
  if (!reaction.anyAccepted) {
    return gainPower(next, reaction.cultists, CONFIG.cultistsPowerWhenDeclined, 'Cultists', events);
  }
  events.push({ kind: 'CultStepOwed', faction: reaction.cultists });
  const p = playerOf(next, reaction.cultists);
  return withPlayer(next, { ...p, cultStepsOwed: p.cultStepsOwed + 1 });
}

// The first waiting offer is accepted without asking while it costs nothing (at most 1 power would be
// gained) and its faction always takes free power; offers from the Cultists' builds are always asked (they
// care whether anyone accepts). An offer that needs an answer holds up the ones after it, so a player's
// offers are always settled in order (each one changes how much the next can gain).
export function acceptFreeOffers(state: GameState, events: GameEvent[]): GameState {
  let next = state;
  while (next.powerOffers.length > 0) {
    const first = next.powerOffers[0]!;
    if (
      gainFrom(next, first) > 1 ||
      first.builder === 'Cultists' ||
      first.builder === 'Shapeshifters' ||
      palaceOffer(next, first) ||
      !factionAcceptsFreePowerAutomatically(first.player) ||
      campNextTo(next, first.player, first.hex)
    ) {
      break;
    }
    next = acceptOffer({ ...next, powerOffers: next.powerOffers.slice(1) }, first, events);
  }
  return next;
}

// How much of the offer would be gained now: as much as fits (power beyond bowl 3 is lost).
// (The Firewalkers: only as much as their VP can pay without falling behind their pyro token.)
export function gainFrom(state: GameState, offer: PowerOffer): number {
  return Math.min(
    Math.min(offer.power, powerGainCapacity(playerOf(state, offer.player).power)),
    affordableGain(state, offer.player),
  );
}

// Gains the offered power that fits, paying one victory point less than that.
export function acceptOffer(state: GameState, offer: PowerOffer, events: GameEvent[]): GameState {
  const gain = gainFrom(state, offer);
  const cost = Math.max(0, gain - 1 - wyrmOfferDiscount(state, offer));
  let next = gainPower(state, offer.player, gain, 'NeighboringBuild', events);
  // Set off by the accepting player's neighbouring building with the most power (the first, if tied).
  const neighborHexes = adjacentHexes(next, offer.player, offer.hex).filter((n) => {
    const piece = next.map[n];
    return piece !== null && piece !== undefined && piece.owner === offer.player;
  });
  neighborHexes.sort(
    (a, b) =>
      factionBuildingPower(offer.player, next.map[b]!.kind) -
      factionBuildingPower(offer.player, next.map[a]!.kind),
  );
  const neighbor = neighborHexes[0] ?? offer.hex;
  next = gainVictoryPoints(
    next,
    offer.player,
    -cost,
    events,
    { kind: 'OnHex', hex: offer.hex },
    { kind: 'OnHex', hex: neighbor },
  );
  events.push({
    kind: 'PowerOfferAnswered',
    faction: offer.player,
    accepted: true,
    gained: gain,
    victoryPointsPaid: cost,
  });
  next = siphon(next, offer, events);
  next = palaceReaction(next, offer, true, events);
  if (
    next.pendingCultistReaction !== null &&
    offer.builder === next.pendingCultistReaction.cultists
  ) {
    next = {
      ...next,
      pendingCultistReaction: { ...next.pendingCultistReaction, anyAccepted: true },
    };
  }
  return next;
}

// Accepting gains as much of the offer as fits (power beyond bowl 3 is lost) and costs one victory
// point less than that. Only the first waiting offer can be answered.
export function applyAnswerPower(state: GameState, player: Faction, accept: boolean): MoveResult {
  if (
    state.powerOffers.length === 0 ||
    state.powerOffers.every((offer) => offer.player !== player)
  ) {
    return moveRejected(state, `The ${name(player)} have no power offer to answer.`);
  }
  const first = state.powerOffers[0]!;
  if (first.player !== player) {
    return moveRejected(state, `The ${name(first.player)} answer their power offer first.`);
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next: GameState = { ...state, powerOffers: state.powerOffers.slice(1) };
  if (!accept) {
    events.push({
      kind: 'PowerOfferAnswered',
      faction: player,
      accepted: false,
      gained: 0,
      victoryPointsPaid: 0,
    });
    next = palaceReaction(next, first, false, events);
  } else {
    next = acceptOffer(next, first, events);
    const vp = playerOf(next, player).victoryPoints;
    if (vp < 0) {
      warnings.push({
        severity: 'Warning',
        message: `The ${name(player)} now have ${vp} victory points.`,
      });
    }
  }
  // Offers waiting behind this one that cost nothing are now taken; then the Cultists may react.
  return moveOkWithIssues(
    resolveCultists(acceptFreeOffers(next, events), events),
    events,
    warnings,
  );
}

// Shapeshifters, after an opponent took the power from their build: 1 VP for a new token in bowl 3, or nothing.
export function applyAnswerTokenOffer(state: GameState, move: AnswerTokenOfferMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  if (!playerOf(state, move.player).tokenOfferOwed) {
    return moveRejected(state, `The ${name(move.player)} have no power token offer to answer.`);
  }
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next = withPlayer(state, { ...playerOf(state, move.player), tokenOfferOwed: false });
  if (move.accept) {
    next = addTokens(next, move.player, 3, 1, events);
    next = gainVictoryPoints(
      next,
      move.player,
      -CONFIG.shapeshiftersTokenVictoryPoints,
      events,
      { kind: 'Portrait' },
      { kind: 'BowlThree' },
    );
    const vp = playerOf(next, move.player).victoryPoints;
    if (vp < 0) {
      warnings.push({
        severity: 'Warning',
        message: `The ${name(move.player)} now have ${vp} victory points.`,
      });
    }
  }
  return moveOkWithIssues(next, events, warnings);
}

// ---------- Special power actions ----------

export function applyTakePowerAction(state: GameState, move: TakePowerActionMove): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.action < 0 || move.action >= POWER_ACTION_COUNT) {
    return moveRejected(state, 'There is no such power action.');
  }
  if (!powerActionOpen(state, move.player, move.action)) {
    return moveRejected(state, 'That power action has already been taken this round.');
  }
  const insight = insightRefusal(state, move);
  if (insight !== null) return insight;

  const action = POWER_ACTIONS[move.action]!;
  const cost = powerActionCost(state, move.player, move.action);
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let paid: GameState;
  if (move.payWithCoins) {
    // Chash Dallah's stronghold: coins instead of power, all of it
    if (move.player !== 'ChashDallah' || !playerStrongholdBuilt(playerOf(state, move.player))) {
      return moveRejected(
        state,
        'Only Chash Dallah, with their stronghold, pay for power actions with coins.',
      );
    }
    const payer = {
      ...playerOf(state, move.player),
      coins:
        playerOf(state, move.player).coins - coinPowerActionCost(state, move.player, move.action),
    };
    paid = withPlayer(state, payer);
    warnings.push(...debtWarning(payer));
  } else {
    const spent = burnAndSpend(state, move.player, cost, events);
    if (spent === null) {
      return moveRejected(
        state,
        `The ${name(move.player)} need ${cost} power in bowl 3 (burning included) for that.`,
      );
    }
    paid = spent;
  }

  let next: GameState = {
    ...paid,
    powerActionsTaken: paid.powerActionsTaken.includes(move.action)
      ? paid.powerActionsTaken
      : [...paid.powerActionsTaken, move.action],
    actionTaken: true,
  };
  const times = insightTimes(state, move.player); // Nafghar's Temple of Insight: twice
  next = receive(
    next,
    move.player,
    multiplyIncome(action.income, times),
    'Income',
    events,
    warnings,
  );
  if (action.spades > 0) {
    next = gainSpades(
      { ...next, spadedHexes: [] },
      move.player,
      action.spades * times,
      events,
      warnings,
      { kind: 'PowerAction', action: move.action },
    );
  }
  if (action.bridges > 0) {
    const p = playerOf(next, move.player);
    if (
      bridgesLeft(next, move.player) - p.bridgesOwed > 0 &&
      bridgeSpots(next, move.player).length > 0
    ) {
      next = withPlayer(next, { ...p, bridgesOwed: p.bridgesOwed + action.bridges * times });
      events.push({
        kind: 'BridgesGained',
        faction: move.player,
        count: action.bridges * times,
        source: { kind: 'PowerAction', action: move.action },
      });
    } else {
      warnings.push({
        severity: 'Note',
        message: `The ${name(move.player)} have no bridge left or nowhere to place one, so the power action is wasted.`,
      });
    }
  }
  return moveOkWithIssues(next, events, warnings);
}
