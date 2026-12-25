import { createIncome, formatIncome, ZERO_INCOME, type Income } from '../state/income';

export interface PowerActionDefinition {
  readonly cost: number;
  readonly income: Income;
  readonly spades: number;
  readonly bridges: number;
}

function powerActionDef(
  cost: number,
  extra: Partial<Omit<PowerActionDefinition, 'cost'>> = {},
): PowerActionDefinition {
  return Object.freeze({
    cost,
    income: extra.income ?? ZERO_INCOME,
    spades: extra.spades ?? 0,
    bridges: extra.bridges ?? 0,
  });
}

// Indexed by action id (0..5).
export const POWER_ACTIONS: readonly PowerActionDefinition[] = Object.freeze([
  powerActionDef(3, { bridges: 1 }),
  powerActionDef(3, { income: createIncome(0, 0, 1, 0) }),
  powerActionDef(4, { income: createIncome(7, 0, 0, 0) }),
  powerActionDef(4, { income: createIncome(0, 2, 0, 0) }),
  powerActionDef(4, { spades: 1 }),
  powerActionDef(6, { spades: 2 }),
]);

export const POWER_ACTION_COUNT = POWER_ACTIONS.length;

export function describePowerAction(id: number): string {
  const action = POWER_ACTIONS[id];
  if (!action) throw new RangeError(`Unknown power action id: ${id}`);
  const gain =
    action.bridges > 0
      ? '1 bridge'
      : action.spades > 0
        ? `${action.spades} spade${action.spades === 1 ? '' : 's'}`
        : formatIncome(action.income);
  return `${action.cost} power: ${gain}`;
}
