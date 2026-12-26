import { CONFIG, shippingUpgradeVictoryPoints } from '../data/config';
import { TRACK_INDEX, TRACKS, type Faction, type Track } from '../data/enums';
import {
  factionBuildingPower,
  factionHasShipping,
  factionMaxShipping,
  factionStartingShipping,
  factionTownIncome,
  factionTownVictoryPoints,
} from '../data/factions';
import { KEY_TILE_COUNT, KEY_TILES } from '../data/key-tiles';
import {
  layoutContains,
  layoutHexCount,
  layoutIndexOf,
  layoutIsShifted,
  layoutNeighbors,
  layoutPosition,
  layoutRowCount,
} from '../data/map-layout';
import type { RiverTown } from '../moves/destinations';
import type { GameEvent, PointsArea } from '../moves/game-events';
import {
  moveOk,
  moveOkWithIssues,
  moveRejected,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  BuildBridgeMove,
  FormTownMove,
  PlaceBridgeMove,
  SkipBridgesMove,
} from '../moves/moves';
import { createCost } from '../state/cost';
import {
  bridgesLeft,
  carpetRange,
  gameOptionsOf,
  hasLandscape,
  hexesBuiltOnBy,
  isBridged,
  isInGame,
  landscapeHex,
  playerOf,
  townMakersOf,
  withPlayer,
  wyrmTokenHexes,
  type GameState,
} from '../state/game-state';
import type { Bridge } from '../state/game-state-parts';
import { addIncome } from '../state/income';
import { playerFavorBonus, playerPay, playerStrongholdBuilt } from '../state/player-state';
import { strongholdHex } from './building';
import { checkAction, checkOffersAnswered, checkTurn } from './checks';
import { climbTrack, payPriest, releaseHeldTopSteps, topStepOpen, trackRewards } from './cults';
import { bridgePower, roundTilePoints, wyrmChainHexes } from './fan-factions';
import { nextPlacement } from './game-setup';
import { cityGrows, landBridgeEdges } from './landscapes';
import { bridgeWorkers, highPasture, tidalForumDiscount } from './landscapes-nafghar';
import { receive } from './rounds';
import { debtWarning, gainVictoryPoints, name } from './rules';

export interface HexEdge {
  readonly hexA: number;
  readonly hexB: number;
}

// ---------- Adjacency ----------

// The hexes adjacent to this one for this faction: touching it, or joined to it by a bridge, whoever's it is: a bridge
// makes the two hexes it joins directly adjacent for everyone, for every purpose but one (the Selkies' river
// dwellings: selkiesRiverDwelling). What a bridge gives its owner alone (the Engineers' VP, the Architects' spades and
// power, the Glacial Warden) is counted where it is given.
// Calculator: a neutral bridge counts once a neutral dwelling stands at one end, as a real one has its owner's there.
// Children of the Wyrm: also the land hexes joined to it by a chain of their power tokens on rivers.
export function adjacentHexes(state: GameState, faction: Faction, hex: number): number[] {
  const result: number[] = [];
  const seen = new Set<number>();
  const add = (n: number) => {
    if (!seen.has(n)) {
      seen.add(n);
      result.push(n);
    }
  };
  for (const n of layoutNeighbors(state.layout, hex)) add(n);
  for (const bridge of state.bridges) {
    if (bridge.hexA === hex) add(bridge.hexB);
    else if (bridge.hexB === hex) add(bridge.hexA);
  }
  if (state.neutral !== null && state.neutral.bridges.length > 0) {
    const neutral = state.neutral;
    for (const bridge of neutral.bridges) {
      if (
        (bridge.hexA === hex || bridge.hexB === hex) &&
        (neutral.hexes.includes(bridge.hexA) || neutral.hexes.includes(bridge.hexB))
      ) {
        add(bridge.hexA === hex ? bridge.hexB : bridge.hexA);
      }
    }
  }
  if (faction === 'ChildrenOfTheWyrm' && wyrmTokenHexes(state).length > 0) {
    for (const n of wyrmChainHexes(state, hex)) add(n);
  }
  return result;
}

export function ownsBuildingAt(state: GameState, faction: Faction, hex: number): boolean {
  const piece = state.map[hex];
  return piece !== null && piece !== undefined && piece.owner === faction;
}

// ---------- Bridges ----------

const BRIDGE_STEPS: readonly (readonly [number, number])[] = [
  [0, -2],
  [0, 2],
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

// Every place a bridge could ever go on this map: two land hexes on either side of the edge between
// two touching river hexes (the two hexes share exactly those two neighbours). hexA < hexB.
// At the board's edge one of the two may be off the board: the other, on it, must be river (as on BGA: the Fire &
// Ice map's B13–D13).
export function bridgeEdges(state: GameState): HexEdge[] {
  const layout = state.layout;
  const hexCount = layoutHexCount(layout);
  const rowCount = layoutRowCount(layout);
  const isRiver = (hex: number) => state.hexTerrain[hex] === 'River';

  const at = (hex: number): readonly [number, number] => {
    const { row, column } = layoutPosition(layout, hex);
    return [row, 2 * column + (layoutIsShifted(layout, row) ? 1 : 0)];
  };
  const hexAt = (row: number, x: number): number => {
    if (row < 0 || row >= rowCount) return -1;
    const doubled = x - (layoutIsShifted(layout, row) ? 1 : 0);
    return doubled < 0 || doubled % 2 !== 0 ? -1 : layoutIndexOf(layout, row, doubled / 2);
  };
  const isPlace = (row: number, x: number): boolean =>
    row < 0 || row >= rowCount || (x - (layoutIsShifted(layout, row) ? 1 : 0)) % 2 === 0;
  const around = (hex: number): Map<string, readonly [number, number]> => {
    const [row, x] = at(hex);
    const map = new Map<string, readonly [number, number]>();
    for (const [dr, dx] of BRIDGE_STEPS) {
      const r = row + dr;
      const nx = x + dx;
      if (isPlace(r, nx)) {
        map.set(`${r},${nx}`, [r, nx]);
      }
    }
    return map;
  };

  const edges: HexEdge[] = [];
  for (let a = 0; a < hexCount; a++) {
    if (isRiver(a)) continue;
    const aNeighbors = new Set(layoutNeighbors(layout, a));
    const aAround = around(a);
    for (let b = a + 1; b < hexCount; b++) {
      if (isRiver(b) || aNeighbors.has(b)) continue;
      const bAround = around(b);
      const shared: (readonly [number, number])[] = [];
      for (const [key, pos] of bAround) {
        if (aAround.has(key)) shared.push(pos);
      }
      if (shared.length !== 2) continue;
      const hexes = shared.map(([r, x]) => hexAt(r, x));
      const onBoard = hexes.filter((h) => h >= 0);
      if (onBoard.length === 0 || !onBoard.every(isRiver)) continue;
      if (onBoard.length === 2 && !layoutNeighbors(layout, onBoard[0]!).includes(onBoard[1]!)) {
        continue;
      }
      edges.push({ hexA: a, hexB: b });
    }
  }
  return edges;
}

// Where this faction could place a bridge now: a free bridge edge with one of its buildings at an end.
// The Engineers' land bridges from their Bridge Tower are among them (landBridgeEdges).
export function bridgeSpots(state: GameState, faction: Faction): HexEdge[] {
  const seen = new Set<string>();
  const result: HexEdge[] = [];
  const consider = (edge: HexEdge) => {
    const key = `${edge.hexA}:${edge.hexB}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (
      !isBridged(state, edge.hexA, edge.hexB) &&
      (ownsBuildingAt(state, faction, edge.hexA) || ownsBuildingAt(state, faction, edge.hexB))
    ) {
      result.push(edge);
    }
  };
  for (const edge of bridgeEdges(state)) consider(edge);
  for (const edge of landBridgeEdges(state, faction)) consider(edge);
  return result;
}

// Engineers' book action: 2 workers for a bridge, placed at once (PlaceBridge). The turn's action.
export function applyBuildBridge(state: GameState, move: BuildBridgeMove): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Engineers' && move.player !== 'Architects' && move.player !== 'Atlanteans') {
    return moveRejected(
      state,
      gameOptionsOf(state).fanFactions
        ? 'Only the Engineers, Architects and Atlanteans can build a bridge as an action.'
        : 'Only the Engineers can build a bridge as an action.',
    );
  }
  const player = playerOf(state, move.player);
  if (bridgesLeft(state, move.player) - player.bridgesOwed <= 0) {
    return moveRejected(state, `The ${name(move.player)} have no bridges left.`);
  }
  if (bridgeSpots(state, move.player).length === 0) {
    return moveRejected(state, `There is nowhere the ${name(move.player)} could place a bridge.`);
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next: GameState;
  if (move.player === 'Architects') {
    // a priest
    next = {
      ...withPlayer(state, { ...player, bridgesOwed: player.bridgesOwed + 1 }),
      actionTaken: true,
    };
    events.push({
      kind: 'BridgesGained',
      faction: move.player,
      count: 1,
      source: { kind: 'BookAction' },
    });
    for (let i = 0; i < CONFIG.architectsBridgePriests; i++) {
      next = payPriest(next, move.player, events, warnings);
    }
  } else {
    const paid = {
      ...playerPay(player, createCost(0, bridgeWorkers(state, move.player))),
      bridgesOwed: player.bridgesOwed + 1,
    };
    next = { ...withPlayer(state, paid), actionTaken: true };
    events.push({
      kind: 'BridgesGained',
      faction: move.player,
      count: 1,
      source: { kind: 'BookAction' },
    });
  }
  warnings.push(...debtWarning(playerOf(next, move.player)));
  return moveOkWithIssues(next, events, warnings);
}

export function applyPlaceBridge(state: GameState, move: PlaceBridgeMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (player.bridgesOwed === 0) {
    return moveRejected(state, `The ${name(move.player)} have no bridge to place.`);
  }
  const a = Math.min(move.hexA, move.hexB);
  const b = Math.max(move.hexA, move.hexB);
  const isEdge =
    layoutContains(state.layout, a) &&
    layoutContains(state.layout, b) &&
    (bridgeEdges(state).some((e) => e.hexA === a && e.hexB === b) ||
      landBridgeEdges(state, move.player).some((e) => e.hexA === a && e.hexB === b));
  if (!isEdge) {
    return moveRejected(
      state,
      'A bridge must join two land hexes across the edge between two river hexes.',
    );
  }
  if (isBridged(state, a, b)) {
    return moveRejected(state, 'There is already a bridge there.');
  }
  if (!ownsBuildingAt(state, move.player, a) && !ownsBuildingAt(state, move.player, b)) {
    return moveRejected(
      state,
      `The ${name(move.player)} need a building at one end of the bridge.`,
    );
  }

  const bridge: Bridge = { owner: move.player, hexA: a, hexB: b };
  const next: GameState = {
    ...withPlayer(state, {
      ...player,
      bridgesOwed: player.bridgesOwed - 1,
      bridgesOptional: player.bridgesOwed > 1 && player.bridgesOptional,
    }),
    bridges: [...state.bridges, bridge],
  };
  return moveOk(next);
}

// Riverwalkers' stronghold bridges: the ones not placed yet are given up.
export function applySkipBridges(state: GameState, move: SkipBridgesMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (player.bridgesOwed === 0 || !player.bridgesOptional) {
    return moveRejected(state, `The ${name(move.player)} have no free bridges to skip.`);
  }
  const next = withPlayer(state, { ...player, bridgesOwed: 0, bridgesOptional: false });
  return moveOk(next, { kind: 'BridgesSkipped', faction: move.player, count: player.bridgesOwed });
}

// Riverwalkers' stronghold: up to this many bridges, placed at once for free; any may be left unplaced (SkipBridges).
// hex: the stronghold's (where the view's light starts).
export function freeBridges(
  state: GameState,
  faction: Faction,
  count: number,
  hex: number,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  const player = playerOf(state, faction);
  const bridges = Math.min(count, bridgesLeft(state, faction) - player.bridgesOwed);
  if (bridges <= 0 || bridgeSpots(state, faction).length === 0) {
    warnings.push({
      severity: 'Note',
      message: `The ${name(faction)} have no bridge left or nowhere to place one, so their free bridges are lost.`,
    });
    return state;
  }
  events.push({
    kind: 'BridgesGained',
    faction,
    count: bridges,
    source: { kind: 'OnHex', hex },
  });
  return withPlayer(state, {
    ...player,
    bridgesOwed: player.bridgesOwed + bridges,
    bridgesOptional: true,
  });
}

// ---------- Towns ----------

// The power a town needs for this faction (less with the favour that lowers it).
export function townPowerNeeded(state: GameState, faction: Faction): number {
  return CONFIG.townPower - playerFavorBonus(playerOf(state, faction), (f) => f.townPowerReduction);
}

// Every group of this faction's buildings that would form a town now: joined by adjacency (its
// bridges included, shipping not), none of them already in a town, with enough power and enough
// buildings (fewer with the sanctuary). Empty when no key token is left to form one with.
export function formableTowns(state: GameState, faction: Faction): readonly (readonly number[])[] {
  if (!isInGame(state, faction) || state.keyBank.every((stack) => stack.length === 0)) {
    return [];
  }

  const player = playerOf(state, faction);
  const needed = townPowerNeeded(state, faction);
  return buildingGroups(state, faction, true)
    .filter(
      (group) =>
        (!group.some((h) => player.townHexes.includes(h)) &&
          isTown(state, faction, group, needed)) ||
        cityGrows(state, faction, group, needed),
    )
    .map((group) => [...group].sort((a, b) => a - b));
}

// Mermaids only: every river hex (without a key on it) where a key token would join two or more groups of
// their buildings, none already in a town, into a town (enough power and buildings together). Optional:
// unlike formableTowns, these never hold up the end of the turn.
export function riverTowns(state: GameState, faction: Faction): readonly RiverTown[] {
  if (
    faction !== 'Mermaids' ||
    !isInGame(state, faction) ||
    state.keyBank.every((stack) => stack.length === 0)
  ) {
    return [];
  }

  // A river town is always the Mermaids' free choice, never forced. The Coral Reef
  // takes part in a town only this way, with the key on the Reef itself (its town is it and the untowned groups
  // touching it). Another river hex joining groups that the Reef already joins is not offered.
  const player = playerOf(state, faction);
  const needed = townPowerNeeded(state, faction);
  const groups = buildingGroups(state, faction, true).filter(
    (group) => !group.some((h) => player.townHexes.includes(h)),
  );
  const reefRaw = landscapeHex(state, faction);
  const reef = reefRaw !== null && !player.townHexes.includes(reefRaw) ? reefRaw : null;

  const touching = (river: number): number[][] => {
    const neighbors = new Set(layoutNeighbors(state.layout, river));
    return groups.filter((group) => group.some((h) => neighbors.has(h)));
  };
  const byReef = reef !== null ? touching(reef) : [];
  const towns: RiverTown[] = [];
  const hexCount = layoutHexCount(state.layout);
  for (let river = 0; river < hexCount; river++) {
    if (state.hexTerrain[river] !== 'River' || state.placedKeys.some((key) => key.hex === river)) {
      continue;
    }
    if (river === reef) {
      const withReef = [...byReef.flat(), river].sort((a, b) => a - b);
      if (byReef.length > 0 && isTown(state, faction, withReef, needed)) {
        towns.push({ riverHex: river, hexes: withReef });
      }
      continue;
    }
    if (state.map[river] !== null) {
      // never on another piece on a river (a landscape, a Selkies' dwelling)
      continue;
    }
    const joined = touching(river);
    if (joined.length < 2 || joined.filter((g) => byReef.includes(g)).length >= 2) {
      continue;
    }
    const hexes = joined.flat().sort((a, b) => a - b);
    if (isTown(state, faction, hexes, needed)) {
      towns.push({ riverHex: river, hexes });
    }
  }
  return towns;
}

// The faction's buildings in groups joined by adjacency (bridges included, shipping not).
// withoutReef: the Mermaids' Coral Reef left out (it joins a town only through their river-town choice).
export function buildingGroups(
  state: GameState,
  faction: Faction,
  withoutReef = false,
): number[][] {
  const groups: number[][] = [];
  const seen = new Set<number>();
  if (withoutReef && faction === 'Mermaids') {
    const reefHex = landscapeHex(state, faction);
    if (reefHex !== null) seen.add(reefHex);
  }
  for (const start of hexesBuiltOnBy(state, faction)) {
    if (seen.has(start)) continue;
    seen.add(start);
    // Breadth-first: every building reachable from this one through adjacent buildings.
    const group: number[] = [start];
    for (let i = 0; i < group.length; i++) {
      for (const n of adjacentHexes(state, faction, group[i]!)) {
        if (ownsBuildingAt(state, faction, n) && !seen.has(n)) {
          seen.add(n);
          group.push(n);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

// Enough power and enough buildings (fewer with the sanctuary) for a town.
export function isTown(
  state: GameState,
  faction: Faction,
  hexes: readonly number[],
  powerNeeded: number,
): boolean {
  let power = bridgePower(state, faction, hexes);
  let hasSanctuary = false;
  for (const hex of hexes) {
    const kind = state.map[hex]!.kind;
    power += factionBuildingPower(faction, kind);
    if (kind === 'Sanctuary' || (faction === 'DynionGeifr' && kind === 'Stronghold')) {
      hasSanctuary = true;
    }
  }
  const enough =
    hexes.length >= CONFIG.townBuildings ||
    (hasSanctuary && hexes.length >= CONFIG.townBuildingsWithSanctuary);
  return enough && power >= powerNeeded - tidalForumDiscount(state, faction, hexes);
}

// The town is formed by placing the key token on one of its hexes. Any time during the player's turn;
// the turn cannot end while a town could be formed.
// Atlanteans: their starting town, straight after their stronghold is placed (it is still their turn): the key on it.
export function applyFormTown(state: GameState, move: FormTownMove): MoveResult {
  const startingTown =
    (state.phase === 'PlacingDwellings' || state.phase === 'PickingPassTiles') &&
    isInGame(state, move.player) &&
    playerOf(state, move.player).startingTownOwed;
  if (!startingTown) {
    const refusal = checkTurn(state, move.player) ?? checkOffersAnswered(state);
    if (refusal !== null) return refusal;
  }
  if (move.token < 0 || move.token >= KEY_TILE_COUNT) {
    return moveRejected(state, 'There is no such key token.');
  }
  const stack = state.keyBank[move.token]!;
  if (stack.length === 0) {
    return moveRejected(state, 'That key token has run out.');
  }
  if (state.placedKeys.some((placed) => placed.hex === move.hex)) {
    return moveRejected(state, 'A key already lies on that hex.');
  }
  // A key on an empty river hex: a Mermaids' river town. Never on another faction's landscape on a river.
  if (layoutContains(state.layout, move.hex)) {
    const there = state.map[move.hex] ?? null;
    if (there !== null && there.owner !== move.player) {
      return moveRejected(state, "A key can't go on another faction's building or landscape.");
    }
  }
  // A key on a river hex: only the Mermaids' river town (an empty river hex, or their Coral Reef); no one else's,
  // not even on their own piece there (the Riverwalkers' landscape, a Selkies' dwelling).
  const onRiver = layoutContains(state.layout, move.hex) && state.hexTerrain[move.hex] === 'River';
  if (onRiver && !startingTown && move.player !== 'Mermaids') {
    return moveRejected(state, "A key can't go on a river hex.");
  }
  let town: readonly number[] | undefined;
  if (startingTown) {
    town = strongholdHex(state, move.player) === move.hex ? [move.hex] : undefined;
  } else if (onRiver) {
    town = riverTowns(state, move.player).find((river) => river.riverHex === move.hex)?.hexes;
  } else {
    town = formableTowns(state, move.player).find((t) => t.includes(move.hex));
  }
  if (town === undefined) {
    return moveRejected(
      state,
      startingTown
        ? `The ${name(move.player)}' starting key token goes on their stronghold.`
        : onRiver
          ? 'That river hex does not join buildings into a town that can be formed now.'
          : 'That hex is not part of a town that can be formed now.',
    );
  }
  // Kingdom of Ember: the key goes under one of the town's structures with the most power.
  const under = state.map[move.hex] ?? null;
  if (
    move.player === 'KingdomOfEmber' &&
    under !== null &&
    town.some(
      (hex) =>
        factionBuildingPower(move.player, state.map[hex]!.kind) >
        factionBuildingPower(move.player, under.kind),
    )
  ) {
    return moveRejected(
      state,
      `The ${name(move.player)} put the key under one of the town's structures with the most power.`,
    );
  }

  const tile = stack[stack.length - 1]!;
  const token = KEY_TILES[move.token]!;
  const player = playerOf(state, move.player);
  const events: GameEvent[] = [
    { kind: 'TownFormed', faction: move.player, tile, hex: move.hex, hexes: town },
  ];
  const warnings: Issue[] = [];
  const repaid = Math.min(player.keysBorrowed, token.keys); // keys already used on a step onto 10 (climbTrack)
  const nextTownHexes = [...new Set([...player.townHexes, ...town])];
  const nextKeyBank = state.keyBank.slice();
  nextKeyBank[move.token] = stack.slice(0, -1);
  let next: GameState = {
    ...withPlayer(state, {
      ...player,
      townHexes: nextTownHexes,
      keys: player.keys + token.keys - repaid,
      keysBorrowed: player.keysBorrowed - repaid,
      startingTownOwed: false,
    }),
    keyBank: nextKeyBank,
    placedKeys: [...state.placedKeys, { tile, owner: move.player, hex: move.hex }],
  };

  // Set off by the building or bridge that made the town formable this turn; the key itself if nothing did (a
  // favour lowering the power needed, a Mermaids' river town).
  const keyArea: PointsArea = { kind: 'KeyOn', hex: move.hex };
  const makers = townMakersOf(next);
  const maker = onRiver
    ? null
    : (makers.find((m) => m.faction === move.player && m.hexes.some((h) => town.includes(h))) ??
      null);
  const trigger: PointsArea = maker?.trigger ?? keyArea;
  const makersLeft = makers.filter(
    (m) => !(m.faction === move.player && m.hexes.some((h) => town.includes(h))),
  );
  next = { ...next, townMakers: makersLeft.length === 0 ? null : makersLeft };
  next = gainVictoryPoints(next, move.player, token.victoryPoints, events, keyArea, trigger);
  next = highPasture(next, move.player, maker, keyArea, events);
  next = gainVictoryPoints(
    next,
    move.player,
    roundTilePoints(next, move.player, (t) => t.victoryPointsPerTown),
    events,
    { kind: 'RoundTile' },
    trigger,
  );
  if (move.player === 'Witches' && hasLandscape(next, move.player)) {
    // Raven's Blunder: 5 VP or 3 steps, chosen next
    events.push({ kind: 'TownBonusOwed', faction: move.player, hex: move.hex });
    next = withPlayer(next, { ...playerOf(next, move.player), witchesTownBonusHex: move.hex });
  } else {
    next = gainVictoryPoints(
      next,
      move.player,
      factionTownVictoryPoints(move.player),
      events,
      { kind: 'Portrait' },
      keyArea,
    );
  }
  next = receive(
    next,
    move.player,
    addIncome(token.income, factionTownIncome(move.player)),
    'Town',
    events,
    warnings,
  );
  if (token.stepsOnEveryTrack > 0) {
    // More tracks reaching the top (with those held earlier in the action) than keys: each stops on 9, held, and
    // the player chooses where the keys go (releaseHeldTopSteps, then TakeTopStep), as BGA lets them.
    const keys = playerOf(next, move.player).keys;
    const heldBefore = playerOf(next, move.player).topStepsHeld ?? [];
    const reaching = TRACKS.filter((track) => {
      const idx = TRACK_INDEX[track];
      const steps = playerOf(next, move.player).trackSteps[idx]!;
      return (
        steps < CONFIG.trackMax &&
        steps + token.stepsOnEveryTrack >= CONFIG.trackMax &&
        !next.players.some(
          (other) => other.faction !== move.player && other.trackSteps[idx] === CONFIG.trackMax,
        )
      );
    });
    const combined = new Set<Track>([
      ...reaching,
      ...heldBefore.filter((track) => topStepOpen(next, move.player, track)),
    ]);
    const choose = keys > 0 && combined.size > keys;
    if (choose) {
      next = withPlayer(next, { ...playerOf(next, move.player), keys: 0 });
    }
    for (const track of TRACKS) {
      const before = playerOf(next, move.player).trackSteps[TRACK_INDEX[track]]!;
      const climbed = climbTrack(next, move.player, track, token.stepsOnEveryTrack, events, false);
      next = climbed.state;
      events.push({
        kind: 'TrackAdvanced',
        faction: move.player,
        track,
        stepsBefore: before,
        stepsAfter: climbed.after,
      });
      next = trackRewards(next, move.player, before, climbed.after, events);
    }
    if (choose) {
      const held: Track[] = [...(playerOf(next, move.player).topStepsHeld ?? [])];
      for (const track of reaching) {
        if (!held.includes(track)) held.push(track);
      }
      next = withPlayer(next, { ...playerOf(next, move.player), keys, topStepsHeld: held });
    }
  }
  next = releaseHeldTopSteps(next, move.player, events); // a favour's step onto 10 held earlier in this action
  if (token.shippingUpgrade) {
    next = freeShippingUpgrade(next, move.player, keyArea, events, warnings);
  }
  if (move.player === 'Goblins' && playerStrongholdBuilt(playerOf(next, move.player))) {
    // a treasure with every town
    const treasures = playerOf(next, move.player).treasures + 1;
    next = withPlayer(next, { ...playerOf(next, move.player), treasures });
    events.push({ kind: 'TreasureGained', faction: move.player, treasures });
  }
  if (startingTown) {
    // the next placement, or the first pass tile pick
    next = nextPlacement(next);
  }
  return moveOkWithIssues(next, events, warnings);
}

// Fakirs: instead their carpet range grows (carpetRange counts the key token, already placed). Dwarves: nothing.
// source: what gave the upgrade (the Mermaids' stronghold, the key token), for its VP.
export function freeShippingUpgrade(
  state: GameState,
  faction: Faction,
  source: PointsArea,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  if (faction === 'Fakirs') {
    events.push({ kind: 'CarpetRangeIncreased', faction, range: carpetRange(state, faction) });
    return state;
  }
  if (!factionHasShipping(faction)) {
    warnings.push({
      severity: 'Note',
      message: `The ${name(faction)} have no shipping, so the free shipping upgrade is lost.`,
    });
    return state;
  }
  const player = playerOf(state, faction);
  if (player.shipping >= factionMaxShipping(faction)) {
    warnings.push({
      severity: 'Note',
      message: `The ${name(faction)} are already at their highest shipping, so the free upgrade is lost.`,
    });
    return state;
  }
  const upgradesBefore = player.shipping - factionStartingShipping(faction);
  const next = withPlayer(state, { ...player, shipping: player.shipping + 1 });
  events.push({ kind: 'ShippingUpgraded', faction, level: player.shipping + 1 });
  return gainVictoryPoints(
    next,
    faction,
    shippingUpgradeVictoryPoints(upgradesBefore),
    events,
    source,
    { kind: 'Shipping' },
  );
}
