// A player's power: tokens sitting in three bowls. Immutable; every operation returns a new Power.
//
// Rules of the three bowls:
//   Gain:  each point moves one token forward: bowl 1 -> bowl 2 while bowl 1 has any,
//          otherwise bowl 2 -> bowl 3. With nothing left to move, the rest of the gain is lost.
//   Spend: spent from bowl 3 only; spent tokens return to bowl 1.
//   Burn:  remove one token from bowl 2 from the game to move another from bowl 2 to bowl 3
//          (or up to two for Children of the Wyrm when `doubleMove` is true).
export interface Power {
  readonly bowl1: number;
  readonly bowl2: number;
  readonly bowl3: number;
}

export interface PowerGainResult {
  readonly power: Power;
  readonly moved: number;
}

export function createPower(bowl1: number, bowl2: number, bowl3: number): Power {
  return { bowl1, bowl2, bowl3 };
}

export function powerTotal(power: Power): number {
  return power.bowl1 + power.bowl2 + power.bowl3;
}

export function canSpendPower(power: Power, amount: number): boolean {
  return amount >= 0 && power.bowl3 >= amount;
}

export function canBurnPower(power: Power, times: number): boolean {
  return times >= 0 && power.bowl2 >= 2 * times;
}

export function powerGainCapacity(power: Power): number {
  return 2 * power.bowl1 + power.bowl2;
}

export function gainPowerWithMoved(power: Power, amount: number): PowerGainResult {
  let { bowl1, bowl2, bowl3 } = power;
  let moved = 0;
  for (let point = 0; point < amount; point++) {
    if (bowl1 > 0) {
      bowl1--;
      bowl2++;
    } else if (bowl2 > 0) {
      bowl2--;
      bowl3++;
    } else {
      break;
    }
    moved++;
  }
  return { power: { bowl1, bowl2, bowl3 }, moved };
}

export function gainPower(power: Power, amount: number): Power {
  return gainPowerWithMoved(power, amount).power;
}

export function spendPower(power: Power, amount: number): Power {
  if (!canSpendPower(power, amount)) {
    throw new Error(`Cannot spend ${amount} power with ${power.bowl3} in bowl 3.`);
  }
  return {
    bowl1: power.bowl1 + amount,
    bowl2: power.bowl2,
    bowl3: power.bowl3 - amount,
  };
}

export function burnPowerOnce(power: Power, doubleMove = false): Power {
  if (power.bowl2 < 2) {
    throw new Error(`Cannot burn with ${power.bowl2} in bowl 2.`);
  }
  const moved = doubleMove ? Math.min(2, power.bowl2 - 1) : 1;
  return {
    bowl1: power.bowl1,
    bowl2: power.bowl2 - 1 - moved,
    bowl3: power.bowl3 + moved,
  };
}

export function burnsForPower(power: Power, cost: number, doubleMove = false): number | null {
  let current = power;
  let burns = 0;
  while (current.bowl3 < cost) {
    if (current.bowl2 < 2) return null;
    current = burnPowerOnce(current, doubleMove);
    burns++;
  }
  return burns;
}

export function burnPowerTimes(power: Power, burns: number, doubleMove = false): Power {
  let current = power;
  for (let i = 0; i < burns; i++) {
    current = burnPowerOnce(current, doubleMove);
  }
  return current;
}

// Tokens leaving the game for good, from the lowest bowls first (Dragonlords, Shapeshifters).
export function removePowerTokens(power: Power, count: number): Power {
  const fromOne = Math.min(count, power.bowl1);
  const fromTwo = Math.min(count - fromOne, power.bowl2);
  const fromThree = Math.min(count - fromOne - fromTwo, power.bowl3);
  return {
    bowl1: power.bowl1 - fromOne,
    bowl2: power.bowl2 - fromTwo,
    bowl3: power.bowl3 - fromThree,
  };
}

// New tokens entering the game (bowl 1, 2, or 3).
export function addPowerTokens(power: Power, bowl: 1 | 2 | 3 | number, amount: number): Power {
  switch (bowl) {
    case 1:
      return { ...power, bowl1: power.bowl1 + amount };
    case 2:
      return { ...power, bowl2: power.bowl2 + amount };
    case 3:
      return { ...power, bowl3: power.bowl3 + amount };
    default:
      throw new RangeError(`Invalid power bowl: ${bowl}`);
  }
}

// Every token's bowl, most valuable first: all 3s, then 2s, then 1s.
export function powerTokenBowls(power: Power): readonly number[] {
  const bowls: number[] = [];
  for (let i = 0; i < power.bowl3; i++) bowls.push(3);
  for (let i = 0; i < power.bowl2; i++) bowls.push(2);
  for (let i = 0; i < power.bowl1; i++) bowls.push(1);
  return bowls;
}

export function formatPower(power: Power): string {
  return `${power.bowl1}/${power.bowl2}/${power.bowl3}`;
}

export function powersEqual(a: Power, b: Power): boolean {
  return a.bowl1 === b.bowl1 && a.bowl2 === b.bowl2 && a.bowl3 === b.bowl3;
}

export const Power = {
  of: createPower,
  total: powerTotal,
  canSpend: canSpendPower,
  canBurn: canBurnPower,
  gainCapacity: powerGainCapacity,
  gain: gainPower,
  gainWithMoved: gainPowerWithMoved,
  spend: spendPower,
  burn: burnPowerOnce,
  burnOnce: burnPowerOnce,
  burnsFor: burnsForPower,
  burnTimes: burnPowerTimes,
  sacrifice: removePowerTokens,
  removeTokens: removePowerTokens,
  addTokens: addPowerTokens,
  tokenBowls: powerTokenBowls,
  format: formatPower,
  equals: powersEqual,
} as const;
