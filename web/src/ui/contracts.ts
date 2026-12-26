import type {
  BonusActionId,
  Bridge,
  CustomShape,
  Faction,
  FinalScoringTile,
  GameEvent,
  GameState,
  LandscapeSet,
  LandscapeSide,
  Move,
  Piece,
  PlayMode,
  Terrain,
  Track,
} from '@core/index';

export type ActiveOverlay =
  'none' | 'log' | 'map' | 'notes' | 'endgame' | 'import' | 'bookmarklet' | 'charts' | 'share';

export type BookmarkletKind = 'bga' | 'snellman';

export type PlayerButtonMode = 'hidden' | 'blank' | 'waiting' | 'confirm';

export type NeutralPieceKind = 'Dwelling' | 'Bridge' | 'Priest';

export type SelectionTarget =
  | { readonly kind: 'piece'; readonly piece: Piece }
  | {
      readonly kind: 'bridge';
      readonly faction: Faction;
      readonly fromEdge?: readonly [number, number];
    }
  | { readonly kind: 'townKey'; readonly tileId: number }
  | { readonly kind: 'worker'; readonly faction: Faction }
  | { readonly kind: 'coin'; readonly faction: Faction }
  | { readonly kind: 'bonus'; readonly faction: Faction; readonly bonus: BonusActionId }
  | {
      readonly kind: 'neutral';
      readonly piece: NeutralPieceKind;
      readonly fromHex?: number;
      readonly fromEdge?: readonly [number, number];
      readonly fromPriestSlot?: readonly [Track, number];
    }
  | {
      readonly kind: 'powerToken';
      readonly faction: Faction;
      readonly fromBowl: 1 | 2 | 3;
    };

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
  readonly kind: 'transform' | 'upgrade' | 'setupReplace';
}

export interface EmberFlowState {
  readonly from: number;
  readonly path: readonly number[];
  readonly bridging: boolean;
  readonly bridge: readonly [number, number] | null;
}

export interface ChangelingReturnChoice {
  readonly hex: number;
  readonly building: Piece;
}

export interface SafeTakeOutChoice {
  readonly coins: number;
  readonly workers: number;
}

export interface CustomMapEditorState {
  readonly open: boolean;
  readonly shape: CustomShape;
  readonly terrains: readonly Terrain[];
  readonly undoStack: readonly (readonly Terrain[])[];
  readonly redoStack: readonly (readonly Terrain[])[];
  readonly fileName: string | null;
}

export type TransitionKind = 'dispatch' | 'undo' | 'redo' | 'jump' | 'load' | 'reset';

export interface HistoryTransition {
  readonly revision: number;
  readonly kind: TransitionKind;
  readonly before: GameState;
  readonly after: GameState;
  readonly move: Move | null;
  readonly events: readonly GameEvent[];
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

export type { Bridge, LandscapeSide };
