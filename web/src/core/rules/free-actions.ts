import { CONFIG } from '../data/config';
import type { Faction } from '../data/enums';
import type { GameEvent } from '../moves/game-events';
import {
  moveOk,
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  BurnPowerMove,
  ChoosePriestMove,
  ConvertCoinsToVictoryPointMove,
  ConvertPowerToCoinMove,
  ConvertPowerToPriestMove,
  ConvertPowerToWorkerMove,
  ConvertPriestToWorkerMove,
  ConvertVictoryPointToCoinMove,
  ConvertWorkerToCoinMove,
  ExchangeWorkersForPriestsMove,
  FinishPriestExchangeMove,
} from '../moves/moves';
import { isInGame, playerOf, withPlayer, type GameState } from '../state/game-state';
import { playerTopPriest } from '../state/player-state';
import {
  burnPowerOnce,
  burnPowerTimes,
  burnsForPower,
  canBurnPower,
  canSpendPower,
  spendPower,
  type Power,
} from '../state/power';
import { checkFreeAction, checkTurn } from './checks';
import { gainPriest, takePriestFromSupply } from './cults';
import { conversionGain } from './fan-factions';
import { unlockCost } from './queries';
import { debtWarning, gainVictoryPoints, name } from './rules';

// ---------- Conversions ----------

// Why this player can't make a free action (convert or burn) right now (not their turn, mid-action, ...), or
// nothing if they can: the same refusal the conversions and BurnPower give before looking at their power.
export function freeActionIssues(state: GameState, player: Faction): readonly Issue[] {
  return checkFreeAction(state, player)?.issues ?? NO_ISSUES;
}

// The power to pay `cost` from bowl 3 with: as it is or, with burnFirst, after burning just enough to have it
// (`burns` times; 0 without burnFirst). Null if it can't be had.
// doubleBurn: the Children of the Wyrm, whose burns move 2 tokens on.
function powerToSpend(
  power: Power,
  cost: number,
  burnFirst: boolean,
  doubleBurn: boolean,
): { readonly burned: Power; readonly burns: number } | null {
  let burns = 0;
  if (burnFirst) {
    const needed = burnsForPower(power, cost, doubleBurn);
    if (needed === null) return null;
    burns = needed;
  }
  const burned = burnPowerTimes(power, burns, doubleBurn);
  return canSpendPower(burned, cost) ? { burned, burns } : null;
}

// "1 power in bowl 3", or with burning "1 power in bowl 3, burning included".
function powerNeeded(cost: number, burnFirst: boolean): string {
  return `${cost} power in bowl 3${burnFirst ? ', burning included,' : ''}`;
}

// The events of a conversion's payment: the burning, if any.
function paymentEvents(player: Faction, burns: number, burned: Power): GameEvent[] {
  const events: GameEvent[] = [];
  if (burns > 0) {
    events.push({ kind: 'PowerBurned', faction: player, after: burned });
  }
  return events;
}

export function applyConvertPowerToCoin(
  state: GameState,
  move: ConvertPowerToCoinMove,
): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;

  const burnFirst = move.burnFirst ?? false;
  const player = playerOf(state, move.player);
  const res = powerToSpend(
    player.power,
    CONFIG.powerPerCoin,
    burnFirst,
    move.player === 'ChildrenOfTheWyrm',
  );
  if (res === null) {
    return moveRejected(
      state,
      `The ${name(move.player)} need ${powerNeeded(CONFIG.powerPerCoin, burnFirst)} for a coin.`,
    );
  }

  const converted = {
    ...player,
    power: spendPower(res.burned, CONFIG.powerPerCoin),
    coins: player.coins + conversionGain(state, move.player),
  };
  const events = paymentEvents(move.player, res.burns, res.burned);
  events.push({ kind: 'CoinGained', faction: move.player, newCoins: converted.coins });
  return moveOk(withPlayer(state, converted), ...events);
}

export function applyConvertPowerToWorker(
  state: GameState,
  move: ConvertPowerToWorkerMove,
): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;

  const burnFirst = move.burnFirst ?? false;
  const player = playerOf(state, move.player);
  const res = powerToSpend(
    player.power,
    CONFIG.powerPerWorker,
    burnFirst,
    move.player === 'ChildrenOfTheWyrm',
  );
  if (res === null) {
    return moveRejected(
      state,
      `The ${name(move.player)} need ${powerNeeded(CONFIG.powerPerWorker, burnFirst)} for a worker.`,
    );
  }

  const converted = {
    ...player,
    power: spendPower(res.burned, CONFIG.powerPerWorker),
    workers: player.workers + conversionGain(state, move.player),
  };
  const events = paymentEvents(move.player, res.burns, res.burned);
  return moveOk(withPlayer(state, converted), ...events);
}

export function applyConvertPriestToWorker(
  state: GameState,
  move: ConvertPriestToWorkerMove,
): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;

  const player = playerOf(state, move.player);
  const priest = playerTopPriest(player);
  if (priest === null) {
    return moveRejected(state, `The ${name(move.player)} have no priest ready to convert.`);
  }

  // The priest goes back to the front of the supply, so it is the next one gained.
  const dynion = move.player === 'DynionGeifr'; // 2 workers and 2 coins
  const converted = {
    ...player,
    priests: player.priests.slice(0, -1),
    priestSupply: [priest, ...player.priestSupply],
    workers: player.workers + (dynion ? CONFIG.dynionGeifrPriestWorkers : 1),
    coins: player.coins + (dynion ? CONFIG.dynionGeifrPriestCoins : 0),
  };
  return dynion
    ? moveOk(withPlayer(state, converted), {
        kind: 'CoinGained',
        faction: move.player,
        newCoins: converted.coins,
      })
    : moveOk(withPlayer(state, converted));
}

export function applyConvertWorkerToCoin(
  state: GameState,
  move: ConvertWorkerToCoinMove,
): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;

  const player = playerOf(state, move.player);
  const converted = { ...player, workers: player.workers - 1, coins: player.coins + 1 };
  const events: GameEvent[] = [
    { kind: 'CoinGained', faction: move.player, newCoins: converted.coins },
  ];
  return moveOkWithIssues(withPlayer(state, converted), events, debtWarning(converted)); // may go into debt
}

export function applyConvertPowerToPriest(
  state: GameState,
  move: ConvertPowerToPriestMove,
): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;

  const burnFirst = move.burnFirst ?? false;
  const player = playerOf(state, move.player);
  const res = powerToSpend(
    player.power,
    CONFIG.powerPerPriest,
    burnFirst,
    move.player === 'ChildrenOfTheWyrm',
  );
  if (res === null) {
    return moveRejected(
      state,
      `The ${name(move.player)} need ${powerNeeded(CONFIG.powerPerPriest, burnFirst)} for a priest.`,
    );
  }

  const paid = { ...player, power: spendPower(res.burned, CONFIG.powerPerPriest) };
  const events = paymentEvents(move.player, res.burns, res.burned);
  const warnings: Issue[] = [];
  let next = withPlayer(state, paid);
  const gain = conversionGain(state, move.player);
  for (let i = 0; i < gain; i++) {
    next = gainPriest(next, move.player, events, warnings); // may warn: supply empty
  }
  return moveOkWithIssues(next, events, warnings);
}

export function applyBurnPower(state: GameState, move: BurnPowerMove): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;

  const player = playerOf(state, move.player);
  if (!canBurnPower(player.power, 1)) {
    return moveRejected(state, `The ${name(move.player)} need at least 2 power in bowl 2 to burn.`);
  }

  const burned = {
    ...player,
    power: burnPowerOnce(player.power, move.player === 'ChildrenOfTheWyrm'),
  };
  return moveOk(withPlayer(state, burned), {
    kind: 'PowerBurned',
    faction: move.player,
    after: burned.power,
  });
}

// Alchemists: 1 victory point becomes 1 coin (going below 0 VP is allowed, with a warning).
export function applyConvertVictoryPointToCoin(
  state: GameState,
  move: ConvertVictoryPointToCoinMove,
): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Alchemists') {
    return moveRejected(state, 'Only the Alchemists can turn victory points into coins.');
  }

  // The VP lost is logged (VictoryPointsGained, no source), so the statistics count it under the faction's ability.
  const events: GameEvent[] = [];
  const next = gainVictoryPoints(state, move.player, -1, events);
  const converted = {
    ...playerOf(next, move.player),
    coins: playerOf(next, move.player).coins + 1,
  };
  events.push({ kind: 'CoinGained', faction: move.player, newCoins: converted.coins });
  const warnings: readonly Issue[] =
    converted.victoryPoints < 0
      ? [
          {
            severity: 'Warning',
            message: `The ${name(move.player)} now have ${converted.victoryPoints} victory points.`,
          },
        ]
      : NO_ISSUES;
  return moveOkWithIssues(withPlayer(next, converted), events, warnings);
}

// Alchemists: 2 coins become 1 victory point.
export function applyConvertCoinsToVictoryPoint(
  state: GameState,
  move: ConvertCoinsToVictoryPointMove,
): MoveResult {
  const refusal = checkFreeAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Alchemists') {
    return moveRejected(state, 'Only the Alchemists can turn coins into victory points.');
  }
  const player = playerOf(state, move.player);
  if (player.coins < CONFIG.alchemistsCoinsPerVictoryPoint) {
    return moveRejected(
      state,
      `The ${name(move.player)} need ${CONFIG.alchemistsCoinsPerVictoryPoint} coins for a victory point.`,
    );
  }

  const events: GameEvent[] = [];
  let next = withPlayer(state, {
    ...player,
    coins: player.coins - CONFIG.alchemistsCoinsPerVictoryPoint,
  });
  next = gainVictoryPoints(next, move.player, 1, events);
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// ---------- Choices owed ----------

// Riverwalkers, for a priest gained: take it from the supply, or instead move the priest on that terrain of their
// wheel to the supply, unlocking the terrain (coins, debt allowed). Answered whoever's turn it is.
export function applyChoosePriest(state: GameState, move: ChoosePriestMove): MoveResult {
  if (!isInGame(state, move.player)) {
    return moveRejected(state, `The ${name(move.player)} are not in the game.`);
  }
  const player = playerOf(state, move.player);
  if (player.priestChoicesOwed === 0) {
    return moveRejected(state, `The ${name(move.player)} have no priest to choose about.`);
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  const next = withPlayer(state, { ...player, priestChoicesOwed: player.priestChoicesOwed - 1 });
  if (move.unlock === null) {
    return moveOkWithIssues(
      takePriestFromSupply(next, move.player, events, warnings),
      events,
      warnings,
    );
  }

  const terrain = move.unlock;
  const index = player.wheelPriests.findIndex((locked) => locked.terrain === terrain);
  if (index < 0) {
    return moveRejected(state, `${terrain} is not locked on the ${name(move.player)}' wheel.`);
  }
  const wheelPriest = player.wheelPriests[index]!;
  const coins = unlockCost(state, move.player, terrain);
  const unlocked = {
    ...playerOf(next, move.player),
    wheelPriests: [...player.wheelPriests.slice(0, index), ...player.wheelPriests.slice(index + 1)],
    priestSupply: [...player.priestSupply, wheelPriest.priest],
    coins: player.coins - coins,
  };
  warnings.push(...debtWarning(unlocked));
  return moveOkWithIssues(withPlayer(next, unlocked), events, warnings);
}

// Darklings: no more exchanges this turn (those left are given up).
export function applyFinishPriestExchange(
  state: GameState,
  move: FinishPriestExchangeMove,
): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (player.priestExchangesLeft === 0) {
    return moveRejected(
      state,
      `The ${name(move.player)} have no workers to exchange for priests now.`,
    );
  }
  return moveOk(withPlayer(state, { ...player, priestExchangesLeft: 0 }));
}

// Darklings, the turn they build their stronghold: workers become priests (each from the supply), up to 3 in all.
export function applyExchangeWorkersForPriests(
  state: GameState,
  move: ExchangeWorkersForPriestsMove,
): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (player.priestExchangesLeft === 0) {
    return moveRejected(
      state,
      `The ${name(move.player)} have no workers to exchange for priests now.`,
    );
  }
  if (move.workers < 1 || move.workers > player.priestExchangesLeft) {
    return moveRejected(
      state,
      `The ${name(move.player)} can exchange 1 to ${player.priestExchangesLeft} more worker${player.priestExchangesLeft === 1 ? '' : 's'} for priests.`,
    );
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next = withPlayer(state, {
    ...player,
    workers: player.workers - move.workers,
    priestExchangesLeft: player.priestExchangesLeft - move.workers,
  });
  for (let i = 0; i < move.workers; i++) {
    next = gainPriest(next, move.player, events, warnings);
  }
  warnings.push(...debtWarning(playerOf(next, move.player)));
  return moveOkWithIssues(next, events, warnings);
}
