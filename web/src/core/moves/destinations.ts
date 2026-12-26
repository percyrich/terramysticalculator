import type { Terrain, Track } from '../data/enums';
import type { Cost } from '../state/cost';
import type { Move } from './moves';

// A place a piece can be moved to. Pure data, like a Move, without saying which piece.
export interface HexDestination {
  readonly kind: 'Hex';
  readonly hex: number;
}

export interface PriestSlotDestination {
  readonly kind: 'PriestSlot';
  readonly track: Track;
  readonly slot: number;
}

export interface TrackDestination {
  readonly kind: 'Track';
  readonly track: Track;
}

export type Destination = HexDestination | PriestSlotDestination | TrackDestination;

// One way to transform a hex: into `to`, with `spades` total (`freeSpades` free, rest paid `cost`).
export interface TransformChoice {
  readonly to: Terrain;
  readonly spades: number;
  readonly freeSpades: number;
  readonly cost: Cost;
  readonly move: Move;
  readonly volcanoPrice: number;
}

// Mermaids: a key token on this river hex would join these buildings into a town.
export interface RiverTown {
  readonly riverHex: number;
  readonly hexes: readonly number[];
}

// Answer to "where can this piece go?".
// `reason` explains an empty list; null when `destinations` is non-empty.
export interface PieceOptions {
  readonly destinations: readonly Destination[];
  readonly reason: string | null;
}

export function canMovePiece(options: PieceOptions): boolean {
  return options.destinations.length > 0;
}
