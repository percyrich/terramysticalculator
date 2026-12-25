import { expect } from 'vitest';
import {
  CONFIG,
  DEFAULT_GAME_OPTIONS,
  INITIAL_GAME_STATE,
  Rules,
  createPiece,
  createPower,
  factionStartingDwellings,
  type Faction,
  type GameOptions,
  type GameState,
  type Move,
  type PieceKind,
  type Track,
} from '../index';

// The three factions most tests use. The Witches follow the usual rules most closely; the Giants always need
// 2 spades and start with Fire 1 and Air 1; the Mermaids start with shipping 1, Water 2 and power 3/9/0.
export const G: Faction = 'Giants';
export const W: Faction = 'Witches';
export const M: Faction = 'Mermaids';

// Hexes on the base map used throughout the tests (see map.test.ts for the neighbors relied on).
export const GIANTS_START_A = 5;
export const GIANTS_START_B = 112; // Wasteland
export const WITCHES_START_A = 9;
export const WITCHES_START_B = 60; // Forest
export const MERMAIDS_START_A = 3;
export const MERMAIDS_START_B = 89; // Lake

// Applies moves in order from the initial state, failing the test if any is refused.
// Warnings are allowed (they don't refuse a move).
export function play(...moves: readonly Move[]): GameState {
  return playFrom(INITIAL_GAME_STATE, ...moves);
}

export function playFrom(state: GameState, ...moves: readonly Move[]): GameState {
  let current = state;
  for (const move of moves) {
    const result = Rules.apply(current, move);
    expect(
      result.accepted,
      `Move ${JSON.stringify(move)} was refused: ${result.issues.map((i) => `${i.severity}: ${i.message}`).join('; ')}`,
    ).toBe(true);
    current = result.state;
  }
  return current;
}

// Dwellings leave the bank left to right, so a faction's k-th dwelling (starting ones included) is number k.
export function startAt(f: Faction, number: number, hex: number): Move {
  return { $type: 'PlaceStartingDwelling', dwelling: createPiece(f, 'Dwelling', number), hex };
}

export function build(f: Faction, number: number, hex: number): Move {
  return { $type: 'BuildDwelling', dwelling: createPiece(f, 'Dwelling', number), hex };
}

// Priests are numbered by purchase: the k-th priest a faction buys is number k.
export function place(f: Faction, number: number, track: Track, slot: number): Move {
  return { $type: 'PlacePriest', priest: createPiece(f, 'Priest', number), track, slot };
}

export function end(f: Faction): Move {
  return { $type: 'EndTurn', player: f };
}

// An opponent's answer to the power offered when someone builds next to them.
export function decline(f: Faction): Move {
  return { $type: 'DeclinePower', player: f };
}

export function accept(f: Faction): Move {
  return { $type: 'AcceptPower', player: f };
}

// Upgrading to a kind of building: number is that building's own number (its bank slot, left to right).
export function upgradeTo(f: Faction, kind: PieceKind, number: number, hex: number): Move {
  return { $type: 'UpgradeBuilding', building: createPiece(f, kind, number), hex };
}

// 5 power from bowl 3 for a priest. Priests are numbered in the order gained.
export function getPriest(f: Faction): Move {
  return { $type: 'ConvertPowerToPriest', player: f };
}

// A copy of the state with every player's power set to 0/0/12: enough for two priests each,
// so tests about priests don't have to earn the power first.
export function charged(s: GameState): GameState {
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, power: createPower(0, 0, 12) })),
  };
}

// Plays the start, charges everyone's power, then plays the moves.
export function playCharged(start: readonly Move[], ...moves: readonly Move[]): GameState {
  return playFrom(charged(play(...start)), ...moves);
}

// Passing without picking a new pass tile (a calculator shortcut; warns in rounds 1-5).
export function passKeeping(f: Faction): Move {
  return { $type: 'Pass', player: f, keepTile: true };
}

// Passing and ending the turn, keeping the pass tile (see passKeeping), so tests can pass
// without caring which tiles are in the bank.
export function passAndEnd(...order: readonly Faction[]): Move[] {
  return order.flatMap((f): Move[] => [passKeeping(f), { $type: 'EndTurn', player: f }]);
}

// ---------- Setup ----------

export const CHOOSE_TM: Move = { $type: 'ChooseGame', game: 'TerraMystica' };

// A solo (Calculator) game with the turn rules of Strict and Lenient (one action per turn, End turn after it), for
// tests of those rules: Free play taken away.
export function ruled(s: GameState): GameState {
  return { ...s, mode: 'Lenient', planning: null };
}

export const CHOOSE_CALCULATOR: Move = {
  $type: 'ChooseGame',
  game: 'TerraMystica',
  options: { ...DEFAULT_GAME_OPTIONS, calculator: true },
};

// The round tiles the standard starts use, round 1 first. Chosen so that the end of a round never
// owes transforms, and round 1 scores only strongholds and sanctuaries (5 VP each).
export const TEST_ROUND_TILES: readonly number[] = [0, 1, 2, 4, 6, 8];

// Each faction's pass tile in the standard starts. Giants: tile 9 (3 power; VP for shipping when
// passing, 0 at shipping 0). Witches: tile 3 (3 power, 1 worker). Mermaids: tile 0 (6 coins).
// So nobody gets extra shipping or a bonus action from their tile.
// Power after round 1's income: 2/10/0 for Giants and Witches (5/7/0 + 3), 3/9/0 for the Mermaids.
export function testPassTile(f: Faction): number {
  if (f === 'Giants') return 9;
  if (f === 'Witches') return 3;
  return 0;
}

// Pass tiles for the other factions in startWith: the first of these not already taken. None has a bonus
// action or extra shipping, or scores buildings when passing (tile 9 scores shipping: 0 for these starts).
const OTHER_PASS_TILES: readonly number[] = [9, 3, 0, 6];

// The pass tile each of these factions picks in startWith (in the same order).
export function passTilesFor(factions: readonly Faction[]): number[] {
  const taken = new Set<number>(
    factions
      .filter((f) => f === 'Giants' || f === 'Witches' || f === 'Mermaids')
      .map((f) => testPassTile(f)),
  );
  return factions.map((f) => {
    if (f === 'Giants' || f === 'Witches' || f === 'Mermaids') return testPassTile(f);
    for (const tile of OTHER_PASS_TILES) {
      if (!taken.has(tile)) {
        taken.add(tile);
        return tile;
      }
    }
    throw new Error('No available pass tile for faction.');
  });
}

// The order starting dwellings are placed in, as Rules.beginPlacements makes it: in turn order, then reverse
// turn order; then the Nomads' third; then the Chaos Magicians' only one.
export function placementOrder(turnOrder: readonly Faction[]): Faction[] {
  const twice = turnOrder.filter((f) => factionStartingDwellings(f) >= 2);
  return [
    ...twice,
    ...[...twice].reverse(),
    ...turnOrder.filter((f) => factionStartingDwellings(f) >= 3),
    ...turnOrder.filter((f) => factionStartingDwellings(f) === 1),
  ];
}

export function concat(...parts: readonly (readonly Move[])[]): Move[] {
  return parts.flatMap((part) => part);
}

// The pass tiles of a game with these factions: those they pick (passTilesFor), then others up to three more than
// the factions.
const FILLER_PASS_TILES: readonly number[] = [0, 1, 5, 2, 4, 7, 6, 8, 3, 9]; // 0, 1 and 5 are picked in tests

export function passTileChoice(factions: readonly Faction[]): number[] {
  const tiles = [...new Set(passTilesFor(factions))];
  for (const tile of FILLER_PASS_TILES) {
    if (tiles.length < factions.length + CONFIG.extraPassTiles && !tiles.includes(tile)) {
      tiles.push(tile);
    }
  }
  return tiles;
}

// The pass tiles of a game of this many factions, whichever they are (for tests that choose the factions
// themselves): 9, 3 and 0 (the Giants', the Witches' and the Mermaids' in the standard starts), then fillers.
const COUNT_PASS_TILES: readonly number[] = [9, 3, 0, 1, 5, 2, 4, 7, 6, 8];

export function passTilesForCount(factions: number): number[] {
  return COUNT_PASS_TILES.slice(0, factions + CONFIG.extraPassTiles);
}

// The game chosen, the base map, these round tiles (TEST_ROUND_TILES if none given), then these pass tiles, added in
// tile order so the bank is in tile order, and confirmed: the factions are chosen next. Calculator with no pass tiles
// given: none chosen, so all of them.
export function tilesChosen(
  chooseGame: Move,
  passTiles: readonly number[] | null = null,
  roundTiles: readonly number[] | null = null,
): Move[] {
  const chosenRounds = roundTiles ?? TEST_ROUND_TILES;
  const chosenPass = passTiles ? [...passTiles].sort((a, b) => a - b) : [];
  return concat(
    [chooseGame, { $type: 'ChooseMap', map: 'Original' }],
    chosenRounds.map((tile): Move => ({ $type: 'ChooseRoundTile', tile })),
    [{ $type: 'ConfirmRoundTiles' }],
    chosenPass.map((tile): Move => ({ $type: 'AddPassTile', tile })),
    [{ $type: 'ConfirmPassTiles' }],
  );
}

// Up to choosing the factions of a game of this many (passTilesForCount), with these options (Calculator: one
// faction, every pass tile).
export function toFactions(count: number): Move[];
export function toFactions(options: GameOptions, count?: number): Move[];
export function toFactions(countOrOptions: number | GameOptions, count = 1): Move[] {
  if (typeof countOrOptions === 'number') {
    return tilesChosen(CHOOSE_TM, passTilesForCount(countOrOptions));
  }
  return tilesChosen(
    { $type: 'ChooseGame', game: 'TerraMystica', options: countOrOptions },
    countOrOptions.calculator ? null : passTilesForCount(count),
  );
}

// The state there.
export function choosing(count: number): GameState;
export function choosing(options: GameOptions, count?: number): GameState;
export function choosing(countOrOptions: number | GameOptions, count = 1): GameState {
  if (typeof countOrOptions === 'number') {
    return play(...toFactions(countOrOptions));
  }
  return play(...toFactions(countOrOptions, count));
}

// The game chosen, the tiles (these round tiles, these pass tiles or passTileChoice), these factions added in this
// turn order and confirmed: the starting VP are set next. One faction alone plays in Calculator mode (every pass
// tile in, unless some are given): its starting dwellings are placed next.
export function confirmed(...turnOrder: readonly Faction[]): Move[] {
  return confirmedWith(turnOrder, TEST_ROUND_TILES);
}

export function confirmedWith(
  turnOrder: readonly Faction[],
  roundTiles: readonly number[],
  passTiles: readonly number[] | null = null,
): Move[] {
  return concat(
    turnOrder.length === 1
      ? tilesChosen(CHOOSE_CALCULATOR, passTiles, roundTiles)
      : tilesChosen(CHOOSE_TM, passTiles ?? passTileChoice(turnOrder), roundTiles),
    turnOrder.map((faction): Move => ({ $type: 'AddPlayer', faction })),
    [{ $type: 'ConfirmFactions' }],
  );
}

// Start, the starting VP left as they are (Calculator: no such step, so nothing).
export function begin(...turnOrder: readonly Faction[]): Move[] {
  return turnOrder.length > 1 ? [{ $type: 'StartGame' }] : [];
}

// Started: starting dwellings are placed next.
export function placing(...turnOrder: readonly Faction[]): Move[] {
  return placingWith(turnOrder, TEST_ROUND_TILES);
}

export function placingWith(
  turnOrder: readonly Faction[],
  roundTiles: readonly number[],
  passTiles: readonly number[] | null = null,
): Move[] {
  return concat(confirmedWith(turnOrder, roundTiles, passTiles), begin(...turnOrder));
}

// Every faction picks its testPassTile, in reverse turn order. Round 1 begins after the last pick.
export function picks(...turnOrder: readonly Faction[]): Move[] {
  return [...turnOrder]
    .reverse()
    .map((player): Move => ({ $type: 'PickPassTile', player, tile: testPassTile(player) }));
}

// Any factions, in this turn order: set up and started, their starting dwellings on these hexes (in placement
// order, see placementOrder), and their pass tiles picked (passTilesFor). Round 1 has begun, the first in turn
// order to act, with the usual round tiles (TEST_ROUND_TILES).
export function startWith(turnOrder: readonly Faction[], ...hexes: readonly number[]): Move[] {
  const order = placementOrder(turnOrder);
  expect(hexes.length).toBe(order.length);
  const placed = new Map<Faction, number>();
  const placements: Move[] = [];
  for (let i = 0; i < order.length; i++) {
    const f = order[i]!;
    const number = placed.get(f) ?? 0;
    placed.set(f, number + 1);
    placements.push(startAt(f, number, hexes[i]!));
  }
  const tiles = passTilesFor(turnOrder);
  const tilePicks: Move[] = [];
  for (let i = turnOrder.length - 1; i >= 0; i--) {
    tilePicks.push({ $type: 'PickPassTile', player: turnOrder[i]!, tile: tiles[i]! });
  }
  return concat(placing(...turnOrder), placements, tilePicks);
}

// One faction alone (see startWith).
export function solo(f: Faction, ...hexes: readonly number[]): Move[] {
  return startWith([f], ...hexes);
}

// Giants alone, starting dwellings on hexes 5 and 112. Round 1 has begun.
// Coins: 15 starting. Workers: 3 starting + 1 base income + 2 (1 under each emptied slot) = 6. Power 2/10/0.
// Giants start with Fire 1 and Air 1.
export const SOLO_START: readonly Move[] = concat(
  placing(G),
  [startAt(G, 0, GIANTS_START_A), startAt(G, 1, GIANTS_START_B)],
  picks(G),
);

// Witches and Giants; Witches first. Placement order: Witches, Giants, Giants, Witches.
// Round 1 has begun with the Witches to act. Coins: 15 each. Workers: Witches 7, Giants 6. Power 2/10/0 each.
// Next to the Witches' 9: 8 Plains (3 spades to Forest), 10 Lake (1), 21 Swamp (2).
export const TWO_PLAYER_START: readonly Move[] = concat(
  placing(W, G),
  [
    startAt(W, 0, WITCHES_START_A),
    startAt(G, 0, GIANTS_START_A),
    startAt(G, 1, GIANTS_START_B),
    startAt(W, 1, WITCHES_START_B),
  ],
  picks(W, G),
);

// All three factions (Giants, Witches, Mermaids, in that turn order), confirmed: the starting VP are set next.
export const THREE_PLAYERS_CONFIRMED: readonly Move[] = confirmed(G, W, M);

// Turn order Witches, Giants, Mermaids. Round 1 has begun with the Witches to act.
export const THREE_PLAYER_START: readonly Move[] = concat(
  placing(W, G, M),
  [
    startAt(W, 0, WITCHES_START_A),
    startAt(G, 0, GIANTS_START_A),
    startAt(M, 0, MERMAIDS_START_A),
    startAt(M, 1, MERMAIDS_START_B),
    startAt(G, 1, GIANTS_START_B),
    startAt(W, 1, WITCHES_START_B),
  ],
  picks(W, G, M),
);
