import {
  createIncome,
  formatIncome,
  isZeroIncome,
  ZERO_INCOME,
  type Income,
} from '../state/income';

// One key token (town tile). `id` indexes `KEY_TILES`; `copy` only distinguishes identical tokens.
export interface KeyTile {
  readonly id: number;
  readonly copy: number;
}

export function keyTilesEqual(a: KeyTile, b: KeyTile): boolean {
  return a.id === b.id && a.copy === b.copy;
}

export interface KeyTileDefinition {
  readonly victoryPoints: number;
  readonly keys: number;
  readonly copies: number;
  readonly income: Income;
  readonly stepsOnEveryTrack: number;
  readonly shippingUpgrade: boolean;
  readonly miniExpansion: boolean;
}

function keyTileDef(
  victoryPoints: number,
  keys: number,
  copies: number,
  extra: Partial<Omit<KeyTileDefinition, 'victoryPoints' | 'keys' | 'copies'>> = {},
): KeyTileDefinition {
  return Object.freeze({
    victoryPoints,
    keys,
    copies,
    income: extra.income ?? ZERO_INCOME,
    stepsOnEveryTrack: extra.stepsOnEveryTrack ?? 0,
    shippingUpgrade: extra.shippingUpgrade ?? false,
    miniExpansion: extra.miniExpansion ?? false,
  });
}

// Indexed by token id.
export const KEY_TILES: readonly KeyTileDefinition[] = Object.freeze([
  keyTileDef(9, 1, 2, { income: createIncome(0, 0, 1, 0) }),
  keyTileDef(8, 1, 2, { stepsOnEveryTrack: 1 }),
  keyTileDef(7, 1, 2, { income: createIncome(0, 2, 0, 0) }),
  keyTileDef(6, 1, 2, { income: createIncome(0, 0, 0, 8) }),
  keyTileDef(5, 1, 2, { income: createIncome(6, 0, 0, 0) }),
  keyTileDef(4, 1, 2, { shippingUpgrade: true, miniExpansion: true }),
  keyTileDef(11, 1, 1, { miniExpansion: true }),
  keyTileDef(2, 2, 1, { stepsOnEveryTrack: 2, miniExpansion: true }),
]);

export const KEY_TILE_COUNT = KEY_TILES.length;

// [id] = every copy of that token, bottom first, top last.
// `miniExpansion = false`: the mini-expansion stacks are empty.
export function fullKeyBank(miniExpansion = true): readonly (readonly KeyTile[])[] {
  return KEY_TILES.map((token, id) =>
    token.miniExpansion && !miniExpansion
      ? []
      : Array.from({ length: token.copies }, (_, copy): KeyTile => ({ id, copy })),
  );
}

export function describeKeyTile(id: number): string {
  const token = KEY_TILES[id];
  if (!token) throw new RangeError(`Unknown key tile id: ${id}`);
  const lines: string[] = [
    `${token.victoryPoints} VP, ${token.keys} key${token.keys === 1 ? '' : 's'}`,
  ];
  if (!isZeroIncome(token.income)) {
    lines.push(formatIncome(token.income));
  }
  if (token.stepsOnEveryTrack > 0) {
    lines.push(`+${token.stepsOnEveryTrack} on every track`);
  }
  if (token.shippingUpgrade) {
    lines.push('Free shipping upgrade');
  }
  return lines.join('\n');
}
