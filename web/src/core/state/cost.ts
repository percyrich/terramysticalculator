// What something costs. Paying may leave a player in debt (negative coins or workers): that is
// allowed and flagged with a warning, never refused. Priests are pieces, so they are paid one at
// a time by the rules, never by `playerPay`; only the Darklings' spades cost priests (and some
// fan faction costs).
export interface Cost {
  readonly coins: number;
  readonly workers: number;
  readonly priests: number;
}

export const ZERO_COST: Cost = Object.freeze({ coins: 0, workers: 0, priests: 0 });

export function createCost(coins: number, workers: number, priests = 0): Cost {
  return { coins, workers, priests };
}

export function addCost(a: Cost, b: Cost): Cost {
  return {
    coins: a.coins + b.coins,
    workers: a.workers + b.workers,
    priests: a.priests + b.priests,
  };
}

export function multiplyCost(cost: Cost, times: number): Cost {
  return {
    coins: cost.coins * times,
    workers: cost.workers * times,
    priests: cost.priests * times,
  };
}

export function costsEqual(a: Cost, b: Cost): boolean {
  return a.coins === b.coins && a.workers === b.workers && a.priests === b.priests;
}

// e.g. "3 coins, 2 workers"; "0 coins" when it is free.
export function formatCost(cost: Cost): string {
  const parts: string[] = [];
  if (cost.coins !== 0) parts.push(`${cost.coins} coin${cost.coins === 1 ? '' : 's'}`);
  if (cost.workers !== 0) parts.push(`${cost.workers} worker${cost.workers === 1 ? '' : 's'}`);
  if (cost.priests !== 0) parts.push(`${cost.priests} priest${cost.priests === 1 ? '' : 's'}`);
  return parts.length === 0 ? '0 coins' : parts.join(', ');
}

export const Cost = {
  zero: ZERO_COST,
  of: createCost,
  add: addCost,
  multiply: multiplyCost,
  equals: costsEqual,
  format: formatCost,
} as const;
