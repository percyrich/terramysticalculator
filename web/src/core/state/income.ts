// What a player receives at the start of each round.
// `victoryPoints`: only the Firewalkers' second temple.
export interface Income {
  readonly coins: number;
  readonly workers: number;
  readonly priests: number;
  readonly power: number;
  readonly victoryPoints: number;
}

export const ZERO_INCOME: Income = Object.freeze({
  coins: 0,
  workers: 0,
  priests: 0,
  power: 0,
  victoryPoints: 0,
});

export function createIncome(
  coins: number,
  workers: number,
  priests: number,
  power: number,
  victoryPoints = 0,
): Income {
  return { coins, workers, priests, power, victoryPoints };
}

export function addIncome(a: Income, b: Income): Income {
  return {
    coins: a.coins + b.coins,
    workers: a.workers + b.workers,
    priests: a.priests + b.priests,
    power: a.power + b.power,
    victoryPoints: a.victoryPoints + b.victoryPoints,
  };
}

export function multiplyIncome(income: Income, times: number): Income {
  return {
    coins: income.coins * times,
    workers: income.workers * times,
    priests: income.priests * times,
    power: income.power * times,
    victoryPoints: income.victoryPoints * times,
  };
}

export function isZeroIncome(income: Income): boolean {
  return (
    income.coins === 0 &&
    income.workers === 0 &&
    income.priests === 0 &&
    income.power === 0 &&
    income.victoryPoints === 0
  );
}

export function incomesEqual(a: Income, b: Income): boolean {
  return (
    a.coins === b.coins &&
    a.workers === b.workers &&
    a.priests === b.priests &&
    a.power === b.power &&
    a.victoryPoints === b.victoryPoints
  );
}

// e.g. "3 coins, 1 worker, 1 power"; "nothing" when every part is 0.
export function formatIncome(income: Income): string {
  const parts: string[] = [];
  if (income.coins !== 0) parts.push(`${income.coins} coin${income.coins === 1 ? '' : 's'}`);
  if (income.workers !== 0) {
    parts.push(`${income.workers} worker${income.workers === 1 ? '' : 's'}`);
  }
  if (income.priests !== 0) {
    parts.push(`${income.priests} priest${income.priests === 1 ? '' : 's'}`);
  }
  if (income.power !== 0) parts.push(`${income.power} power`);
  if (income.victoryPoints !== 0) parts.push(`${income.victoryPoints} VP`);
  return parts.length === 0 ? 'nothing' : parts.join(', ');
}

export const Income = {
  zero: ZERO_INCOME,
  of: createIncome,
  add: addIncome,
  multiply: multiplyIncome,
  isZero: isZeroIncome,
  equals: incomesEqual,
  format: formatIncome,
} as const;
