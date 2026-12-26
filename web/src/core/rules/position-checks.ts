import { CONFIG } from '../data/config';
import { TRACK_INDEX, TRACKS, type Faction } from '../data/enums';
import { factionBuildingPower, factionStartingDwellings } from '../data/factions';
import { landscapePrerequisiteText } from '../data/landscape-sets';
import { layoutNeighbors } from '../data/map-layout';
import type { GameEvent } from '../moves/game-events';
import { hexName } from '../record/game-log';
import {
  anyoneInDebt,
  hexesBuiltOnBy,
  isInGame,
  landscapeHex,
  playerOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import type { Bridge } from '../state/game-state-parts';
import { powerTotal } from '../state/power';
import { bonusActionProblem, favorsOver, favorsToClaim, removeKey } from './edit-position';
import { cityGrows, cityKeysFit, prerequisiteMetInSetup } from './landscapes';
import { reachOf } from './queries';
import { debtText, name } from './rules';
import { adjacentHexes, isTown, ownsBuildingAt, townPowerNeeded } from './towns';

// ---------- Towns and keys ----------

// A faction's pieces in groups for towns: its buildings joined by adjacency (bridges included), and for the
// Mermaids the river hexes holding their keys, which join the buildings around them.
export function townGroups(state: GameState, faction: Faction): number[][] {
  const nodes = new Set<number>(hexesBuiltOnBy(state, faction));
  if (faction === 'Mermaids') {
    for (const key of state.placedKeys) {
      if (key.owner === faction && state.hexTerrain[key.hex] === 'River') {
        nodes.add(key.hex);
      }
    }
  }
  const groups: number[][] = [];
  const seen = new Set<number>();
  const sortedNodes = [...nodes].sort((a, b) => a - b);
  for (const start of sortedNodes) {
    if (seen.has(start)) continue;
    seen.add(start);
    const group: number[] = [start];
    for (let i = 0; i < group.length; i++) {
      for (const n of adjacentHexes(state, faction, group[i]!)) {
        if (nodes.has(n) && !seen.has(n)) {
          seen.add(n);
          group.push(n);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

export function keyHexesIn(state: GameState, faction: Faction, group: readonly number[]): number[] {
  return state.placedKeys
    .filter((key) => key.owner === faction && group.includes(key.hex))
    .map((key) => key.hex);
}

export function buildingsIn(state: GameState, hexes: Iterable<number>): number[] {
  const result: number[] = [];
  for (const hex of hexes) {
    if (state.map[hex] !== null && state.map[hex] !== undefined) {
      result.push(hex);
    }
  }
  return result;
}

// Groups of the faction's buildings that are towns but hold no key: each needs one (Setup's Done).
export function pendingTowns(state: GameState, faction: Faction): readonly (readonly number[])[] {
  if (!isInGame(state, faction)) return [];
  const needed = townPowerNeeded(state, faction);
  return townGroups(state, faction)
    .filter(
      (group) =>
        keyHexesIn(state, faction, group).length === 0 &&
        isTown(state, faction, buildingsIn(state, group), needed),
    )
    .map((group) => [...group].sort((a, b) => a - b));
}

// Whether a group may hold these keys: one key, if it is a town; k keys, if some of its buildings and bridges, taken
// away, would leave k separate groups, each a town holding exactly one of the keys' hexes (the towns were formed
// apart and joined later). Removal sets are tried smallest first, within a budget; past it the keys are allowed.
export function keysFit(
  state: GameState,
  faction: Faction,
  group: readonly number[],
  keyHexes: readonly number[],
): boolean {
  if (keyHexes.length === 0) return true;
  // Kingdom of Ember: never checked. Their structures flow out of their towns, leaving keys in groups that could
  // never have formed a town (not worth working out).
  if (faction === 'KingdomOfEmber') return true;
  const needed = townPowerNeeded(state, faction);
  const buildings = buildingsIn(state, group);
  if (keyHexes.length === 1) {
    return isTown(state, faction, buildings, needed);
  }
  if (cityKeysFit(state, faction, group, keyHexes.length)) {
    return true;
  }

  const power = (hex: number) => factionBuildingPower(faction, state.map[hex]!.kind);
  const k = keyHexes.length;
  let totalPower = 0;
  for (const h of buildings) totalPower += power(h);
  if (totalPower < k * needed || buildings.length < k * CONFIG.townBuildingsWithSanctuary) {
    return false;
  }
  const removable = buildings
    .filter((hex) => !keyHexes.includes(hex))
    .sort((a, b) => power(a) - power(b));
  // The most buildings that can go while k towns' power is left.
  let maxRemoved = 0;
  for (
    let left = totalPower;
    maxRemoved < removable.length && left - power(removable[maxRemoved]!) >= k * needed;
    maxRemoved++
  ) {
    left -= power(removable[maxRemoved]!);
  }
  maxRemoved = Math.min(maxRemoved, buildings.length - k * CONFIG.townBuildingsWithSanctuary);

  const bridges = state.bridges.filter((b) => group.includes(b.hexA) && group.includes(b.hexB));
  let budget = 200_000;
  const maskLimit = 1 << bridges.length;
  for (let size = 0; size <= maxRemoved; size++) {
    for (let mask = 0; mask < maskLimit; mask++) {
      const kept = bridges.filter((_, i) => (mask & (1 << i)) !== 0);
      for (const removed of combinations(removable, size)) {
        if (--budget < 0) return true; // too many to try: allowed, as the reach check is
        if (splitWorks(state, faction, group, keyHexes, removed, kept, needed)) {
          return true;
        }
      }
    }
  }
  return false;
}

// With these buildings gone and only these bridges kept, every remaining group holds at most one key, and every
// group holding one is a town.
function splitWorks(
  state: GameState,
  faction: Faction,
  group: readonly number[],
  keyHexes: readonly number[],
  removed: readonly number[],
  kept: readonly Bridge[],
  needed: number,
): boolean {
  const removedSet = new Set(removed);
  const nodes = new Set(group.filter((hex) => !removedSet.has(hex)));
  const seen = new Set<number>();
  for (const start of nodes) {
    if (seen.has(start)) continue;
    seen.add(start);
    const part: number[] = [start];
    for (let i = 0; i < part.length; i++) {
      const hex = part[i]!;
      for (const n of layoutNeighbors(state.layout, hex)) {
        if (nodes.has(n) && !seen.has(n)) {
          seen.add(n);
          part.push(n);
        }
      }
      for (const b of kept) {
        const other = b.hexA === hex ? b.hexB : b.hexB === hex ? b.hexA : -1;
        if (other >= 0 && nodes.has(other) && !seen.has(other)) {
          seen.add(other);
          part.push(other);
        }
      }
    }
    let keys = 0;
    for (const h of part) {
      if (keyHexes.includes(h)) keys++;
    }
    if (keys > 1 || (keys === 1 && !isTown(state, faction, buildingsIn(state, part), needed))) {
      return false;
    }
  }
  return true;
}

function* combinations(items: readonly number[], size: number): Generator<number[]> {
  const chosen = new Array<number>(size);
  function* from(start: number, depth: number): Generator<number[]> {
    if (depth === size) {
      yield chosen.map((i) => items[i]!);
      return;
    }
    for (let i = start; i <= items.length - (size - depth); i++) {
      chosen[depth] = i;
      yield* from(i + 1, depth + 1);
    }
  }
  yield* from(0, 0);
}

function numberArraysEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// After every Setup edit: a key whose hex is no longer one of its faction's (or whose group no longer allows it:
// the most recently placed goes first) goes back to the bank, its faction losing its keys; then each faction's town
// buildings (townHexes) are those of its groups holding a key.
export function keepTownsConsistent(state: GameState, events: GameEvent[]): GameState {
  let next = state;
  for (const faction of next.players.map((p) => p.faction)) {
    while (true) {
      const groups = townGroups(next, faction);
      let drop: number | null = null;
      for (let i = next.placedKeys.length - 1; i >= 0 && drop === null; i--) {
        const key = next.placedKeys[i]!;
        if (key.owner !== faction) continue;
        const group = groups.find((g) => g.includes(key.hex)) ?? null;
        if (group === null || !keysFit(next, faction, group, keyHexesIn(next, faction, group))) {
          drop = i;
        }
      }
      if (drop === null) break;
      const removed = next.placedKeys[drop]!;
      events.push({ kind: 'KeyRemoved', faction, tile: removed.tile, hex: removed.hex });
      next = removeKey(next, drop);
    }
    const townHexes = townGroups(next, faction)
      .filter((group) => keyHexesIn(next, faction, group).length > 0)
      .flatMap((group) => buildingsIn(next, group))
      .sort((a, b) => a - b);
    const current = playerOf(next, faction);
    if (!numberArraysEqual(townHexes, current.townHexes)) {
      next = withPlayer(next, { ...current, townHexes });
    }
  }
  return next;
}

// ---------- Reach ----------

// How many starting dwellings the faction's buildings need at least: the groups they fall into when each building
// must be in reach (at the current range: adjacency, bridges, shipping, carpet or tunnel) of the others of its group.
function reachGroups(state: GameState, faction: Faction): number {
  // A landscape on a river (never reached as land is) or the Chaos Portal (placed anywhere) needs no reaching: it
  // stands throughout, lending its reach.
  const ls = landscapeHex(state, faction);
  const placedAnywhere =
    ls !== null && (state.hexTerrain[ls] === 'River' || faction === 'ChaosMagicians') ? ls : -1;
  let left = hexesBuiltOnBy(state, faction).filter((hex) => hex !== placedAnywhere);
  let groups = 0;
  while (left.length > 0) {
    const group = new Set<number>([left[0]!]);
    left = left.slice(1);
    for (let grew = true; grew;) {
      grew = false;
      // Only this group's buildings of the faction stand.
      const only: GameState = {
        ...state,
        map: state.map.map((piece, hex) =>
          piece !== null && piece.owner === faction && !group.has(hex) && hex !== placedAnywhere
            ? null
            : piece,
        ),
      };
      for (const hex of [...left]) {
        if (reachOf(only, faction, hex, true) !== 'None') {
          group.add(hex);
          left = left.filter((h) => h !== hex);
          grew = true;
        }
      }
    }
    groups++;
  }
  return groups;
}

// ---------- Setup's Done (and leaving Free) ----------

// Everything that stops a set-up position from being played on, worded for the top line, in the order a player would
// want to fix them; empty when Done may be pressed. Also checked when leaving Free play.
export function setupIssues(state: GameState): readonly string[] {
  const issues: string[] = [];
  const hexLabel = (hex: number) => hexName(state, hex);
  if (state.round < 1 || state.round > CONFIG.rounds) {
    issues.push('No current round: click the round tile being played');
  }
  for (const player of state.players) {
    const f = player.faction;
    const who = name(f);
    const buildings = hexesBuiltOnBy(state, f);
    if (player.passTile === null) {
      issues.push(`No pass tile: ${who}`);
    }
    const starting = factionStartingDwellings(f);
    if (buildings.length < starting) {
      issues.push(
        `Too few buildings: ${who} (${buildings.length} on the map, ${starting} to start with)`,
      );
    } else if (reachGroups(state, f) > starting) {
      issues.push(
        `Out of reach: ${who} (their buildings can't all have been reached from ${starting} starting dwelling${starting === 1 ? '' : 's'})`,
      );
    }
    if (f === 'Riverwalkers') {
      for (const hex of buildings) {
        if (
          state.hexTerrain[hex] !== 'River' &&
          !layoutNeighbors(state.layout, hex).some((n) => state.hexTerrain[n] === 'River')
        ) {
          issues.push(`Not beside a river: Riverwalkers at ${hexLabel(hex)}`);
        }
      }
    }
    for (const bridge of state.bridges) {
      if (
        bridge.owner === f &&
        !ownsBuildingAt(state, f, bridge.hexA) &&
        !ownsBuildingAt(state, f, bridge.hexB)
      ) {
        issues.push(
          `Bridge away from their buildings: ${who} (${hexLabel(bridge.hexA)}–${hexLabel(bridge.hexB)})`,
        );
      }
    }
    const pending = f === 'KingdomOfEmber' ? [] : pendingTowns(state, f);
    for (const town of pending) {
      issues.push(`Town without a key: ${who} at ${hexLabel(town[0]!)}`);
    }
    const landscape = landscapeHex(state, f);
    if (landscape !== null) {
      if (!prerequisiteMetInSetup(state, f)) {
        issues.push(
          `Landscape without its prerequisite: ${who} (${landscapePrerequisiteText(state, f)})`,
        );
      }
      if (f === 'Swarmlings') {
        const city = townGroups(state, f).find((group) => group.includes(landscape));
        if (
          city !== undefined &&
          cityGrows(state, f, buildingsIn(state, city), townPowerNeeded(state, f))
        ) {
          issues.push(`Town without its next key: ${who} at ${hexLabel(landscape)}`);
        }
      }
    }
    for (const group of townGroups(state, f)) {
      if (!keysFit(state, f, group, keyHexesIn(state, f, group))) {
        issues.push(`Too many keys: ${who} at ${hexLabel(Math.min(...group))}`);
      }
    }
    const claim = favorsToClaim(state, f);
    if (claim > 0) {
      issues.push(`Favours to claim: ${who} (${claim})`);
    }
    const over = favorsOver(state, f);
    if (over > 0) {
      issues.push(`Too many favours: ${who} (${over} more than their buildings give)`);
    }
    if (
      f !== 'Dragonlords' &&
      f !== 'Shapeshifters' &&
      powerTotal(player.power) > CONFIG.powerTokenCap
    ) {
      issues.push(
        `Too many power tokens: ${who} (${powerTotal(player.power)}, at most ${CONFIG.powerTokenCap})`,
      );
    }
    if (player.keys < 0) {
      issues.push(`Not enough keys for the tops of the tracks: ${who}`);
    }
    for (const bonus of player.bonusActionsUsed) {
      const problem = bonusActionProblem(state, f, bonus);
      if (problem !== null) {
        issues.push(`Bonus action: ${problem}`);
      }
    }
  }
  for (const track of TRACKS) {
    const idx = TRACK_INDEX[track];
    const top = state.players
      .filter((p) => p.trackSteps[idx] === CONFIG.trackMax)
      .map((p) => name(p.faction));
    if (top.length > 1) {
      issues.push(`More than one faction at the top of ${track}: ${top.join(', ')}`);
    }
  }
  if (state.mode === 'Strict' && anyoneInDebt(state)) {
    issues.push(`Strict: ${debtText(state, false, true)}`);
  }
  return issues;
}
