import type { Cost, Piece, PieceKind } from '@core/index';

export interface HexMapViewProps {
  readonly className?: string;
}

export interface HexCenter {
  readonly x: number;
  readonly y: number;
}

export interface BridgeEdge {
  readonly hexA: number;
  readonly hexB: number;
}

export interface UpgradeOption {
  readonly kind: PieceKind;
  readonly piece: Piece;
  readonly accepted: boolean;
  readonly cost: Cost;
}

export interface UpgradeMenuData {
  readonly hex: number;
  readonly options: readonly UpgradeOption[];
}

export interface SetupReplaceOption {
  readonly kind: PieceKind;
  readonly piece: Piece;
}

export interface SetupReplaceData {
  readonly hex: number;
  readonly existing: Piece;
  readonly replacements: readonly SetupReplaceOption[];
  readonly hasKey: boolean;
  readonly canAddLava: boolean;
}

export const NEUTRAL_PURPLE = '#8a3b8f';
export const LAVA_LIFT_PER_DISC = 5;

export const UPGRADE_TARGETS: Readonly<Partial<Record<PieceKind, readonly PieceKind[]>>> = {
  Dwelling: ['TradingPost'],
  TradingPost: ['Temple', 'Stronghold'],
  Temple: ['Sanctuary'],
};
