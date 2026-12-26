import type { Faction, FinalScoringTile, Terrain, Track } from '../data/enums';
import type { KeyTile } from '../data/key-tiles';
import type { PointsArea } from '../moves/game-events';
import type { Piece } from './piece';

// A bridge joins two land hexes across the edge between two river hexes. `hexA < hexB`.
// The two hexes count as adjacent for everyone, whoever owns it.
export interface Bridge {
  readonly owner: Faction;
  readonly hexA: number;
  readonly hexB: number;
}

export function bridgesEqual(a: Bridge, b: Bridge): boolean {
  return a.owner === b.owner && a.hexA === b.hexA && a.hexB === b.hexB;
}

// `builder` built on `hex`, next to `player`'s buildings whose power values sum to `power`.
export interface PowerOffer {
  readonly player: Faction;
  readonly power: number;
  readonly hex: number;
  readonly builder: Faction;
}

export function powerOffersEqual(a: PowerOffer, b: PowerOffer): boolean {
  return a.player === b.player && a.power === b.power && a.hex === b.hex && a.builder === b.builder;
}

// The Cultists or Shapeshifters built and opponents were offered power: once every offer is
// answered, the builder reacts to whether anyone accepted.
export interface CultistReaction {
  readonly cultists: Faction;
  readonly anyAccepted: boolean;
}

// Free play under way (`GameState.planning`).
export interface FreePlan {
  readonly entryPlayer: Faction | null;
  readonly entryActionTaken: boolean;
  readonly entryActionsOwed: number;
  readonly entryRound: number;
  readonly acted: readonly Faction[];
  readonly selected: Faction | null;
}

export interface NeutralBridge {
  readonly hexA: number;
  readonly hexB: number;
}

export interface NeutralPriest {
  readonly track: Track;
  readonly slot: number;
}

// Calculator: the neutral opponent's pieces (any number), standing in for other players.
export interface NeutralBoard {
  readonly hexes: readonly number[];
  readonly bridges: readonly NeutralBridge[];
  readonly priests: readonly NeutralPriest[];
}

export const EMPTY_NEUTRAL_BOARD: NeutralBoard = Object.freeze({
  hexes: Object.freeze([]),
  bridges: Object.freeze([]),
  priests: Object.freeze([]),
});

// A key token placed on the map, on one hex of the town it formed.
export interface PlacedKey {
  readonly tile: KeyTile;
  readonly owner: Faction;
  readonly hex: number;
}

// A town that a building or bridge (`trigger`) made formable this turn, not yet formed.
export interface TownMaker {
  readonly faction: Faction;
  readonly hexes: readonly number[];
  readonly trigger: PointsArea;
}

// Riverwalkers: a priest still on their terrain wheel, locking that terrain.
export interface WheelPriest {
  readonly terrain: Terrain;
  readonly priest: Piece;
}

// Acolytes: what their last transform to Volcano was paid with.
export interface VolcanoStepsPaid {
  readonly track: Track;
  readonly steps: number;
}

// One player's final scoring, step by step, for the end-of-game table (mirrors Core/Record/EndGame.cs).
export interface FinalScore {
  readonly faction: Faction;
  readonly victoryPointsBefore: number;
  readonly coins: number;
  readonly coinPoints: number;
  readonly trackSteps: readonly number[];
  readonly trackPoints: readonly number[];
  readonly network: number;
  readonly networkPoints: number;
  readonly tile: FinalScoringTile | null;
  readonly tileValue: number;
  readonly tilePoints: number;
  readonly total: number;
}

// What final scoring's tracks, network and tile would give a player if the game ended now.
export interface ScorePreview {
  readonly faction: Faction;
  readonly trackPoints: readonly number[];
  readonly network: number;
  readonly networkPoints: number;
  readonly tile: FinalScoringTile | null;
  readonly tileValue: number;
  readonly tilePoints: number;
}

export function scorePreviewCultPoints(preview: ScorePreview): number {
  let sum = 0;
  for (const pts of preview.trackPoints) sum += pts;
  return sum;
}
