import type {
  BonusActionId,
  Faction,
  FinalScoringTile,
  LandscapeSet,
  Piece,
  PlayMode,
} from '@core/index';

export type ActiveOverlay = 'none' | 'log' | 'map' | 'notes' | 'endgame' | 'import' | 'bookmarklet';

export type BookmarkletKind = 'bga' | 'snellman';

export type PlayerButtonMode = 'hidden' | 'blank' | 'waiting' | 'confirm';

export type SelectionTarget =
  | { readonly kind: 'piece'; readonly piece: Piece }
  | { readonly kind: 'bridge'; readonly faction: Faction }
  | { readonly kind: 'townKey'; readonly tileId: number }
  | { readonly kind: 'worker'; readonly faction: Faction }
  | { readonly kind: 'coin'; readonly faction: Faction }
  | { readonly kind: 'bonus'; readonly faction: Faction; readonly bonus: BonusActionId };

export interface DragSession {
  readonly target: SelectionTarget;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly x: number;
  readonly y: number;
  readonly isDragging: boolean;
}

export interface PendingHexMenu {
  readonly hex: number;
  readonly kind: 'transform' | 'upgrade';
}

export interface GameSetupDraft {
  readonly gameSelected: boolean;
  readonly variableTurnOrder: boolean;
  readonly miniExpansion: boolean;
  readonly landscapes: boolean;
  readonly landscapeSet: LandscapeSet;
  readonly nafgharLandscapes: boolean;
  readonly fireAndIce: boolean;
  readonly finalScoring: FinalScoringTile | null;
  readonly fanFactions: boolean;
  readonly setUpInProgress: boolean;
  readonly calculator: boolean;
  readonly calculatorStrict: boolean;
  readonly startingMode: PlayMode;
}

export const DEFAULT_GAME_SETUP_DRAFT: GameSetupDraft = Object.freeze({
  gameSelected: true,
  variableTurnOrder: true,
  miniExpansion: true,
  landscapes: false,
  landscapeSet: 'Official',
  nafgharLandscapes: false,
  fireAndIce: false,
  finalScoring: null,
  fanFactions: false,
  setUpInProgress: false,
  calculator: false,
  calculatorStrict: false,
  startingMode: 'Lenient',
});
