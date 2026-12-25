import type { FinalScoringTile, LandscapeSet, PlayMode } from '../data/enums';

// What a game includes, chosen with `ChooseGame`; everything by default except fan factions.
export interface GameOptions {
  readonly variableTurnOrder: boolean;
  readonly miniExpansion: boolean;
  readonly fireAndIce: boolean;
  readonly finalScoring: FinalScoringTile | null;
  readonly startingMode: PlayMode;
  readonly setUpInProgress: boolean;
  readonly calculator: boolean;
  readonly landscapes: boolean;
  readonly fanFactions: boolean;
  readonly calculatorStrict: boolean;
  readonly landscapeSet: LandscapeSet;
  readonly fanFactionLandscapes: boolean;
}

export const DEFAULT_GAME_OPTIONS: GameOptions = Object.freeze({
  variableTurnOrder: true,
  miniExpansion: true,
  fireAndIce: true,
  finalScoring: null,
  startingMode: 'Lenient',
  setUpInProgress: false,
  calculator: false,
  landscapes: true,
  fanFactions: false,
  calculatorStrict: false,
  landscapeSet: 'Official',
  fanFactionLandscapes: false,
});

export function createGameOptions(overrides?: Partial<GameOptions>): GameOptions {
  if (!overrides) return DEFAULT_GAME_OPTIONS;
  return { ...DEFAULT_GAME_OPTIONS, ...overrides };
}

export const GameOptions = {
  all: DEFAULT_GAME_OPTIONS,
  create: createGameOptions,
} as const;
