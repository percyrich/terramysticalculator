import type { BonusActionId, Faction, LandscapeOffer, Terrain, Track } from '../data/enums';
import type { FavorTile } from '../data/favors';
import type { KeyTile } from '../data/key-tiles';
import type { Bridge } from '../state/game-state-parts';
import type { Income } from '../state/income';
import type { Piece } from '../state/piece';
import type { Power } from '../state/power';

// Power gain sources (American spelling: `NeighboringBuild` vs C# `NeighbouringBuild`).
export const POWER_SOURCES = [
  'Track',
  'NeighboringBuild',
  'Income',
  'RoundEnd',
  'Town',
  'Stronghold',
  'Cultists',
  'Spades',
  'Shapeshifters',
  'Pyro',
  'Upgrade',
  'Calculator',
  'Landscape',
] as const;

export type PowerSource = (typeof POWER_SOURCES)[number];

// Where victory points come from or what set them off, for animations (19 variants).
export type PointsArea =
  | { readonly kind: 'RoundTile' }
  | { readonly kind: 'Favor'; readonly id: number }
  | { readonly kind: 'PassTile'; readonly id: number }
  | { readonly kind: 'Portrait' }
  | { readonly kind: 'Shipping' }
  | { readonly kind: 'Spades' }
  | { readonly kind: 'BowlThree' }
  | { readonly kind: 'OnHex'; readonly hex: number }
  | { readonly kind: 'OnBridge'; readonly bridge: Bridge }
  | { readonly kind: 'KeyOn'; readonly hex: number }
  | { readonly kind: 'Landscape'; readonly hex: number }
  | { readonly kind: 'PowerAction'; readonly action: number }
  | { readonly kind: 'Octagon'; readonly bonus: BonusActionId }
  | { readonly kind: 'BookAction' }
  | { readonly kind: 'Marker'; readonly track: Track }
  | { readonly kind: 'CultTrack'; readonly track: Track }
  | { readonly kind: 'Coins' }
  | { readonly kind: 'Network'; readonly hexes: readonly number[] }
  | { readonly kind: 'FinalTile' };

// All 66 GameEvent variants (1:1 with Core/Moves/GameEvents.cs, American spelling).

// ---------- Setup ----------
export interface TurnOrderChosenEvent {
  readonly kind: 'TurnOrderChosen';
  readonly faction: Faction;
  readonly position: number;
}

export interface RoundTileChosenEvent {
  readonly kind: 'RoundTileChosen';
  readonly tile: number;
  readonly round: number;
}

export interface TurnOrderStepBeganEvent {
  readonly kind: 'TurnOrderStepBegan';
}

export interface KeyRemovedEvent {
  readonly kind: 'KeyRemoved';
  readonly faction: Faction;
  readonly tile: KeyTile;
  readonly hex: number;
}

// ---------- Rounds and turns ----------
export interface RoundStartedEvent {
  readonly kind: 'RoundStarted';
  readonly round: number;
}

export interface IncomeReceivedEvent {
  readonly kind: 'IncomeReceived';
  readonly faction: Faction;
  readonly income: Income;
}

export interface PassedEvent {
  readonly kind: 'Passed';
  readonly player: Faction;
}

export interface PassTileTakenEvent {
  readonly kind: 'PassTileTaken';
  readonly faction: Faction;
  readonly tile: number;
  readonly fromSlot: number;
  readonly coins: number;
}

export interface PassTileReturnedEvent {
  readonly kind: 'PassTileReturned';
  readonly faction: Faction;
  readonly tile: number;
  readonly toSlot: number;
}

export interface RoundEndRewardReceivedEvent {
  readonly kind: 'RoundEndRewardReceived';
  readonly faction: Faction;
  readonly income: Income;
  readonly spades: number;
}

export interface RoundEndedEvent {
  readonly kind: 'RoundEnded';
  readonly round: number;
}

export interface GameEndedEvent {
  readonly kind: 'GameEnded';
  readonly winners: readonly Faction[];
}

export interface PlanningStartedEvent {
  readonly kind: 'PlanningStarted';
  readonly selected: Faction | null;
}

// ---------- The map ----------
export interface TerrainTransformedEvent {
  readonly kind: 'TerrainTransformed';
  readonly hex: number;
  readonly from: Terrain;
  readonly to: Terrain;
}

export interface DwellingBuiltEvent {
  readonly kind: 'DwellingBuilt';
  readonly dwelling: Piece;
  readonly fromSlot: number;
  readonly hex: number;
}

export interface BuildingUpgradedEvent {
  readonly kind: 'BuildingUpgraded';
  readonly building: Piece;
  readonly fromSlot: number;
  readonly hex: number;
}

export interface BuildingReturnedEvent {
  readonly kind: 'BuildingReturned';
  readonly building: Piece;
  readonly fromHex: number;
  readonly toSlot: number;
}

export interface SpadesGainedEvent {
  readonly kind: 'SpadesGained';
  readonly faction: Faction;
  readonly count: number;
  readonly source?: PointsArea | null;
  readonly trigger?: PointsArea | null;
  readonly held?: boolean;
}

export interface SpadesSpentEvent {
  readonly kind: 'SpadesSpent';
  readonly faction: Faction;
  readonly hex: number;
  readonly from: Terrain;
  readonly to: Terrain;
  readonly freeSpades: number;
  readonly paidSpades: number;
}

export interface SpadesForfeitedEvent {
  readonly kind: 'SpadesForfeited';
  readonly faction: Faction;
  readonly count: number;
}

export interface TownFormedEvent {
  readonly kind: 'TownFormed';
  readonly faction: Faction;
  readonly tile: KeyTile;
  readonly hex: number;
  readonly hexes: readonly number[];
}

export interface LandscapePlacedEvent {
  readonly kind: 'LandscapePlaced';
  readonly landscape: Piece;
  readonly hex: number;
}

export interface LandscapeBonusOfferedEvent {
  readonly kind: 'LandscapeBonusOffered';
  readonly faction: Faction;
  readonly offer: LandscapeOffer;
}

export interface BridgesSkippedEvent {
  readonly kind: 'BridgesSkipped';
  readonly faction: Faction;
  readonly count: number;
}

export interface BridgesGainedEvent {
  readonly kind: 'BridgesGained';
  readonly faction: Faction;
  readonly count: number;
  readonly source?: PointsArea | null;
}

// ---------- Priests, tracks, favors ----------
export interface PriestGainedEvent {
  readonly kind: 'PriestGained';
  readonly priest: Piece;
}

export interface PriestPlacedEvent {
  readonly kind: 'PriestPlaced';
  readonly priest: Piece;
  readonly track: Track;
  readonly slot: number;
  readonly stepsBefore: number;
  readonly stepsAfter: number;
}

export interface PriestDebtIncurredEvent {
  readonly kind: 'PriestDebtIncurred';
  readonly faction: Faction;
  readonly debt: number;
}

export interface PriestDebtPaidEvent {
  readonly kind: 'PriestDebtPaid';
  readonly faction: Faction;
  readonly debt: number;
}

export interface TrackAdvancedEvent {
  readonly kind: 'TrackAdvanced';
  readonly faction: Faction;
  readonly track: Track;
  readonly stepsBefore: number;
  readonly stepsAfter: number;
}

export interface TrackDescendedEvent {
  readonly kind: 'TrackDescended';
  readonly faction: Faction;
  readonly track: Track;
  readonly stepsBefore: number;
  readonly stepsAfter: number;
}

export interface CultStepOwedEvent {
  readonly kind: 'CultStepOwed';
  readonly faction: Faction;
}

export interface KeySpentEvent {
  readonly kind: 'KeySpent';
  readonly faction: Faction;
  readonly track: Track;
}

export interface KeyReturnedEvent {
  readonly kind: 'KeyReturned';
  readonly faction: Faction;
  readonly track: Track;
}

export interface FavorsEarnedEvent {
  readonly kind: 'FavorsEarned';
  readonly faction: Faction;
  readonly count: number;
}

// ---------- Coins and levels ----------
export interface CoinGainedEvent {
  readonly kind: 'CoinGained';
  readonly faction: Faction;
  readonly newCoins: number;
}

export interface ShippingUpgradedEvent {
  readonly kind: 'ShippingUpgraded';
  readonly faction: Faction;
  readonly level: number;
}

export interface CarpetRangeIncreasedEvent {
  readonly kind: 'CarpetRangeIncreased';
  readonly faction: Faction;
  readonly range: number;
}

// ---------- Power ----------
export interface PowerGainedEvent {
  readonly kind: 'PowerGained';
  readonly faction: Faction;
  readonly source: PowerSource;
  readonly amount: number;
  readonly before: Power;
  readonly after: Power;
}

export interface PowerBurnedEvent {
  readonly kind: 'PowerBurned';
  readonly faction: Faction;
  readonly after: Power;
}

export interface PowerOfferedEvent {
  readonly kind: 'PowerOffered';
  readonly faction: Faction;
  readonly power: number;
}

export interface PowerOfferAnsweredEvent {
  readonly kind: 'PowerOfferAnswered';
  readonly faction: Faction;
  readonly accepted: boolean;
  readonly gained: number;
  readonly victoryPointsPaid: number;
}

export interface PowerTokensRemovedEvent {
  readonly kind: 'PowerTokensRemoved';
  readonly faction: Faction;
  readonly count: number;
  readonly after: Power;
}

export interface PowerTokensAddedEvent {
  readonly kind: 'PowerTokensAdded';
  readonly faction: Faction;
  readonly bowl: number;
  readonly count: number;
  readonly after: Power;
}

// ---------- Victory points ----------
export interface VictoryPointsGainedEvent {
  readonly kind: 'VictoryPointsGained';
  readonly faction: Faction;
  readonly amount: number;
  readonly newTotal: number;
  readonly source?: PointsArea | null;
  readonly trigger?: PointsArea | null;
}

export interface FinalPointsScoredEvent {
  readonly kind: 'FinalPointsScored';
  readonly faction: Faction;
  readonly amount: number;
  readonly source: PointsArea;
  readonly trigger: PointsArea;
}

// ---------- Faction abilities ----------
export interface TownBonusOwedEvent {
  readonly kind: 'TownBonusOwed';
  readonly faction: Faction;
  readonly hex: number;
}

export interface TreasureGainedEvent {
  readonly kind: 'TreasureGained';
  readonly faction: Faction;
  readonly treasures: number;
}

export interface IncomeTrackAdvancedEvent {
  readonly kind: 'IncomeTrackAdvanced';
  readonly faction: Faction;
  readonly step: number;
}

export interface SafeOpenedEvent {
  readonly kind: 'SafeOpened';
  readonly faction: Faction;
  readonly coins: number;
  readonly workers: number;
  readonly priests: number;
}

export interface BridgeMovedEvent {
  readonly kind: 'BridgeMoved';
  readonly from: Bridge;
  readonly to: Bridge;
}

export interface FavorReturnedEvent {
  readonly kind: 'FavorReturned';
  readonly faction: Faction;
  readonly tile: FavorTile;
  readonly stepsBefore: number;
  readonly stepsAfter: number;
}

export interface FreeDwellingOfferedEvent {
  readonly kind: 'FreeDwellingOffered';
  readonly faction: Faction;
}

export interface IceDwellingsOfferedEvent {
  readonly kind: 'IceDwellingsOffered';
  readonly faction: Faction;
  readonly masses: number;
}

export interface ChangelingTerrainsChosenEvent {
  readonly kind: 'ChangelingTerrainsChosen';
  readonly faction: Faction;
  readonly b: Terrain;
  readonly c: Terrain;
}

export interface LavaOwedEvent {
  readonly kind: 'LavaOwed';
  readonly faction: Faction;
  readonly count: number;
  readonly anyStructure: boolean;
}

export interface LavaPlacedEvent {
  readonly kind: 'LavaPlaced';
  readonly faction: Faction;
  readonly hex: number;
  readonly lava: number;
}

export interface LavaFlowedEvent {
  readonly kind: 'LavaFlowed';
  readonly faction: Faction;
  readonly from: number;
  readonly path: readonly number[];
  readonly left: readonly number[];
}

export interface PyroMovedEvent {
  readonly kind: 'PyroMoved';
  readonly faction: Faction;
  readonly from: number;
  readonly to: number;
}

export interface RockMovedEvent {
  readonly kind: 'RockMoved';
  readonly faction: Faction;
  readonly terrain: Terrain;
  readonly placed: boolean;
}

export interface RocksClearedEvent {
  readonly kind: 'RocksCleared';
  readonly faction: Faction;
}

export interface RockMovesOwedEvent {
  readonly kind: 'RockMovesOwed';
  readonly faction: Faction;
  readonly count: number;
}

export interface RiverTokensPlacedEvent {
  readonly kind: 'RiverTokensPlaced';
  readonly faction: Faction;
  readonly hexes: readonly number[];
  readonly after: Power;
}

export interface StartingTownOwedEvent {
  readonly kind: 'StartingTownOwed';
  readonly faction: Faction;
}

export interface AtlanteansTownRewardEvent {
  readonly kind: 'AtlanteansTownReward';
  readonly faction: Faction;
  readonly power: number;
}

export interface FreeUpgradeOwedEvent {
  readonly kind: 'FreeUpgradeOwed';
  readonly faction: Faction;
}

export type GameEvent =
  | TurnOrderChosenEvent
  | RoundTileChosenEvent
  | TurnOrderStepBeganEvent
  | KeyRemovedEvent
  | RoundStartedEvent
  | IncomeReceivedEvent
  | PassedEvent
  | PassTileTakenEvent
  | PassTileReturnedEvent
  | RoundEndRewardReceivedEvent
  | RoundEndedEvent
  | GameEndedEvent
  | PlanningStartedEvent
  | TerrainTransformedEvent
  | DwellingBuiltEvent
  | BuildingUpgradedEvent
  | BuildingReturnedEvent
  | SpadesGainedEvent
  | SpadesSpentEvent
  | SpadesForfeitedEvent
  | TownFormedEvent
  | LandscapePlacedEvent
  | LandscapeBonusOfferedEvent
  | BridgesSkippedEvent
  | BridgesGainedEvent
  | PriestGainedEvent
  | PriestPlacedEvent
  | PriestDebtIncurredEvent
  | PriestDebtPaidEvent
  | TrackAdvancedEvent
  | TrackDescendedEvent
  | CultStepOwedEvent
  | KeySpentEvent
  | KeyReturnedEvent
  | FavorsEarnedEvent
  | CoinGainedEvent
  | ShippingUpgradedEvent
  | CarpetRangeIncreasedEvent
  | PowerGainedEvent
  | PowerBurnedEvent
  | PowerOfferedEvent
  | PowerOfferAnsweredEvent
  | PowerTokensRemovedEvent
  | PowerTokensAddedEvent
  | VictoryPointsGainedEvent
  | FinalPointsScoredEvent
  | TownBonusOwedEvent
  | TreasureGainedEvent
  | IncomeTrackAdvancedEvent
  | SafeOpenedEvent
  | BridgeMovedEvent
  | FavorReturnedEvent
  | FreeDwellingOfferedEvent
  | IceDwellingsOfferedEvent
  | ChangelingTerrainsChosenEvent
  | LavaOwedEvent
  | LavaPlacedEvent
  | LavaFlowedEvent
  | PyroMovedEvent
  | RockMovedEvent
  | RocksClearedEvent
  | RockMovesOwedEvent
  | RiverTokensPlacedEvent
  | StartingTownOwedEvent
  | AtlanteansTownRewardEvent
  | FreeUpgradeOwedEvent;
