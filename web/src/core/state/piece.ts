import type { Faction, PieceKind } from '../data/enums';

// One physical piece. Identity = owner + kind + number.
// `number` is only an ID so the view can follow one particular piece as it moves;
// it means nothing in the rules.
export interface Piece {
  readonly owner: Faction;
  readonly kind: PieceKind;
  readonly number: number;
}

export function createPiece(owner: Faction, kind: PieceKind, number: number): Piece {
  return { owner, kind, number };
}

export function piecesEqual(a: Piece, b: Piece): boolean {
  return a.owner === b.owner && a.kind === b.kind && a.number === b.number;
}
