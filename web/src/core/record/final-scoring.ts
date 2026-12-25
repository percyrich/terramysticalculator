import type { Faction, FinalScoringTile, PieceKind } from '../data/enums';
import {
  layoutHexCount,
  layoutIsShifted,
  layoutPosition,
  layoutRowCount,
  type MapLayout,
} from '../data/map-layout';
import { adjacentHexes } from '../rules';
import type { GameState } from '../state/game-state';
import { networks } from './end-game';

// Fire & Ice's final scoring tiles. One or none is chosen with the game (`GameOptions.finalScoring`);
// at the end it is scored like the largest network (EndGame: 18 / 12 / 6 by place, ties sharing, a
// value of 0 scoring nothing). Every value can be worked out for any player at any time.
export function finalScoringValue(
  state: GameState,
  faction: Faction,
  tile: FinalScoringTile,
): number {
  switch (tile) {
    case 'StrongholdSanctuary':
      return strongholdSanctuaryDistance(state, faction);
    case 'Distance':
      return longestDistance(state, faction);
    case 'Clusters':
      return clusters(state, faction);
    case 'Edges':
      return edges(state, faction);
  }
}

export function strongholdSanctuaryDistance(state: GameState, faction: Faction): number {
  const stronghold = hexOf(state, faction, 'Stronghold');
  const sanctuary = hexOf(state, faction, 'Sanctuary');
  if (stronghold === null || sanctuary === null) return 0;
  return networks(state, faction).some(
    (network) => network.includes(stronghold) && network.includes(sanctuary),
  )
    ? hexDistance(state.layout, stronghold, sanctuary)
    : 0;
}

export function longestDistance(state: GameState, faction: Faction): number {
  let max = 0;
  for (const network of networks(state, faction)) {
    for (const a of network) {
      for (const b of network) {
        const dist = hexDistance(state.layout, a, b);
        if (dist > max) max = dist;
      }
    }
  }
  return max;
}

export function clusters(state: GameState, faction: Faction): number {
  let max = 0;
  for (const network of networks(state, faction)) {
    const count = neighborhoods(state, faction, network);
    if (count > max) max = count;
  }
  return max;
}

export function edges(state: GameState, faction: Faction): number {
  const edge = outerEdge(state.layout);
  let max = 0;
  for (const network of networks(state, faction)) {
    let count = 0;
    for (const hex of network) {
      if (edge.has(hex)) count++;
    }
    if (count > max) max = count;
  }
  return max;
}

// The fewest steps from hex a to hex b, crossing any hexes (on the map or not).
export function hexDistance(layout: MapLayout, a: number, b: number): number {
  const [rowA, xA] = doubled(layout, a);
  const [rowB, xB] = doubled(layout, b);
  const rows = Math.abs(rowA - rowB);
  const across = Math.abs(xA - xB);
  return rows + Math.max(0, Math.trunc((across - rows) / 2));
}

// The hexes on the map's outer edge: those touching a place off the map that can be reached from
// outside the map without crossing it (a gap enclosed by the map doesn't count).
export function outerEdge(layout: MapLayout): Set<number> {
  const hexCount = layoutHexCount(layout);
  const onMap = new Map<
    string,
    { readonly row: number; readonly x: number; readonly hex: number }
  >();
  let minX = Infinity;
  let maxX = -Infinity;

  for (let hex = 0; hex < hexCount; hex++) {
    const [row, x] = doubled(layout, hex);
    onMap.set(coordKey(row, x), { row, x, hex });
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  minX -= 2;
  maxX += 2;
  const rowCount = layoutRowCount(layout);
  const inFrame = (row: number, x: number): boolean =>
    row >= -1 && row <= rowCount && x >= minX && x <= maxX;

  // Every place off the map reachable from outside, within a frame one hex wider than the map all
  // round; a start just above hex 0 sets which places are hexes in this grid.
  const [row0, x0] = doubled(layout, 0);
  const startRow = row0 - 1;
  const startX = x0 - 1;
  const outside = new Set<string>([coordKey(startRow, startX)]);
  const queue: (readonly [number, number])[] = [[startRow, startX]];

  for (let head = 0; head < queue.length; head++) {
    const [hereRow, hereX] = queue[head]!;
    for (const [nextRow, nextX] of around(hereRow, hereX)) {
      const key = coordKey(nextRow, nextX);
      if (inFrame(nextRow, nextX) && !onMap.has(key) && !outside.has(key)) {
        outside.add(key);
        queue.push([nextRow, nextX]);
      }
    }
  }

  const edge = new Set<number>();
  for (const { row, x, hex } of onMap.values()) {
    for (const [nextRow, nextX] of around(row, x)) {
      if (!inFrame(nextRow, nextX) || outside.has(coordKey(nextRow, nextX))) {
        edge.add(hex);
        break;
      }
    }
  }
  return edge;
}

function coordKey(row: number, x: number): string {
  return `${row},${x}`;
}

// The six places round one, in doubled coordinates (`layoutNeighbors`: x is 2 * column, plus 1 in
// shifted rows).
function around(row: number, x: number): readonly (readonly [number, number])[] {
  return [
    [row, x - 2],
    [row, x + 2],
    [row - 1, x - 1],
    [row - 1, x + 1],
    [row + 1, x - 1],
    [row + 1, x + 1],
  ];
}

function doubled(layout: MapLayout, hex: number): readonly [number, number] {
  const { row, column } = layoutPosition(layout, hex);
  return [row, 2 * column + (layoutIsShifted(layout, row) ? 1 : 0)];
}

// How many neighborhoods (touching, or joined by a bridge) the network's buildings form.
// The faction's key on an empty river hex (the Mermaids' river town) joins the settlements on
// either side of it (as on BGA); the key itself is no settlement.
function neighborhoods(state: GameState, faction: Faction, network: readonly number[]): number {
  const buildings = new Set(network);
  const riverKeys = new Set<number>();
  for (const key of state.placedKeys) {
    if (
      key.owner === faction &&
      state.hexTerrain[key.hex] === 'River' &&
      (state.map[key.hex] ?? null) === null
    ) {
      riverKeys.add(key.hex);
    }
  }

  const seen = new Set<number>();
  let count = 0;
  for (const start of network) {
    if (seen.has(start)) continue;
    seen.add(start);
    count++;
    const group = [start];
    for (let i = 0; i < group.length; i++) {
      for (const hex of adjacentHexes(state, faction, group[i]!)) {
        if ((buildings.has(hex) || riverKeys.has(hex)) && !seen.has(hex)) {
          seen.add(hex);
          group.push(hex);
        }
      }
    }
  }
  return count;
}

function hexOf(state: GameState, faction: Faction, kind: PieceKind): number | null {
  for (let hex = 0; hex < state.map.length; hex++) {
    const piece = state.map[hex] ?? null;
    if (piece !== null && piece.owner === faction && piece.kind === kind) {
      return hex;
    }
  }
  return null;
}

export const FinalScoring = {
  value: finalScoringValue,
  strongholdSanctuaryDistance,
  longestDistance,
  clusters,
  edges,
  distance: hexDistance,
  outerEdge,
} as const;
