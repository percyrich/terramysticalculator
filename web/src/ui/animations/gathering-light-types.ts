import type { Faction } from '@core/index';
import type { InFlightResourceKind } from '@ui/anim-anchors';

export const SHOT_INTERVAL_MS = 95;
export const FLIGHT_DURATION_MS = 500;
export const ROCK_FLIGHT_DURATION_MS = 560;
export const CUE_DURATION_MS = 420;
export const GATHER_DURATION_MS = 180;
export const BURST_DURATION_MS = 220;

export type ShotStyle =
  'gold' | 'loss' | 'coin' | 'worker' | 'spade' | 'bridge' | 'treasure' | 'priest' | 'cue' | 'rock';

export interface AnchorRef {
  readonly anchor: string;
  readonly fallback?: string;
}

export interface GainSpec {
  readonly faction: Faction;
  readonly kind: InFlightResourceKind | null;
  readonly amount: number;
  readonly source: AnchorRef;
  readonly trigger: AnchorRef;
  readonly target: AnchorRef;
  readonly style: ShotStyle;
  readonly isCue?: boolean;
}

export interface PointShot {
  readonly faction: Faction;
  readonly kind: InFlightResourceKind | null;
  readonly sign: 1 | -1;
  readonly sourceRect: DOMRect;
  readonly triggerRect: DOMRect;
  readonly target: AnchorRef;
  readonly style: ShotStyle;
  readonly isCue: boolean;
}

export interface ShotPalette {
  readonly core: string;
  readonly glow: string;
  readonly size: number;
}
