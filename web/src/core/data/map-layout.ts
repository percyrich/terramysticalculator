// The shape of a map: how many hexes are in each row. Hexes are numbered row by row, left to right,
// starting at 0. Rows alternate between long and short; a short row sits half a hex to the right,
// tucked between the long rows above and below it.
export interface MapLayout {
  readonly rowLengths: readonly number[];
}

const DIRECTIONS: readonly (readonly [number, number])[] = Object.freeze([
  [0, -2],
  [0, 2],
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
]);

export function createMapLayout(rowLengths: readonly number[]): MapLayout {
  return Object.freeze({ rowLengths: Object.freeze([...rowLengths]) });
}

export function layoutHexCount(layout: MapLayout): number {
  let sum = 0;
  for (const len of layout.rowLengths) sum += len;
  return sum;
}

export function layoutRowCount(layout: MapLayout): number {
  return layout.rowLengths.length;
}

export function layoutIsShifted(layout: MapLayout, row: number): boolean {
  let max = -Infinity;
  for (const len of layout.rowLengths) {
    if (len > max) max = len;
  }
  const rowLen = layout.rowLengths[row];
  if (rowLen === undefined) throw new RangeError(`Row out of range: ${row}`);
  return rowLen < max;
}

export function layoutContains(layout: MapLayout, hex: number): boolean {
  return hex >= 0 && hex < layoutHexCount(layout);
}

export function layoutPosition(
  layout: MapLayout,
  hex: number,
): { readonly row: number; readonly column: number } {
  let remaining = hex;
  for (let row = 0; row < layout.rowLengths.length; row++) {
    const len = layout.rowLengths[row]!;
    if (remaining < len) {
      return { row, column: remaining };
    }
    remaining -= len;
  }
  throw new RangeError(`Hex out of range: ${hex}`);
}

// The hex at (row, column), or -1 if off the map.
export function layoutIndexOf(layout: MapLayout, row: number, column: number): number {
  if (row < 0 || row >= layout.rowLengths.length) return -1;
  const rowLen = layout.rowLengths[row]!;
  if (column < 0 || column >= rowLen) return -1;
  let offset = 0;
  for (let r = 0; r < row; r++) {
    offset += layout.rowLengths[r]!;
  }
  return offset + column;
}

// The hexes touching this one (up to six), using doubled x-coordinates.
export function layoutNeighbors(layout: MapLayout, hex: number): number[] {
  const { row, column } = layoutPosition(layout, hex);
  const x = 2 * column + (layoutIsShifted(layout, row) ? 1 : 0);
  const result: number[] = [];

  for (const [rowStep, xStep] of DIRECTIONS) {
    const otherRow = row + rowStep;
    if (otherRow < 0 || otherRow >= layout.rowLengths.length) continue;

    const doubled = x + xStep - (layoutIsShifted(layout, otherRow) ? 1 : 0);
    if (doubled < 0 || doubled % 2 !== 0) continue;

    const neighbor = layoutIndexOf(layout, otherRow, doubled / 2);
    if (neighbor >= 0) {
      result.push(neighbor);
    }
  }
  return result;
}

export function mapLayoutsEqual(a: MapLayout, b: MapLayout): boolean {
  if (a.rowLengths.length !== b.rowLengths.length) return false;
  for (let i = 0; i < a.rowLengths.length; i++) {
    if (a.rowLengths[i] !== b.rowLengths[i]) return false;
  }
  return true;
}
