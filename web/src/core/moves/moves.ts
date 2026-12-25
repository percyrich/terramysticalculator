import type {
  BonusActionId,
  BonusSource,
  Faction,
  GainKind,
  GameKind,
  LandscapeSide,
  Level,
  MapId,
  PieceKind,
  PlayMode,
  Resource,
  Terrain,
  Track,
} from '../data/enums';
import type { GameOptions } from '../state/game-options';
import type { Piece } from '../state/piece';

// All 129 Move variants (124 from Core/Moves/Moves.cs + 5 from Core/Moves/Moves.LandscapeSets.cs),
// using American spelling (`TakeFavor`, `EditFavor`, `BonusSwapFavor`, `favor`) and camelCase fields.
// Wire compatibility with C# `.tmcalc` saves is handled by `wire-mapping.ts`.

// ----- Setup -----
export interface ChooseGameMove {
  readonly $type: 'ChooseGame';
  readonly game: GameKind;
  readonly options?: GameOptions | null;
}

export interface ChooseMapMove {
  readonly $type: 'ChooseMap';
  readonly map: MapId;
}

export interface ChooseCustomMapMove {
  readonly $type: 'ChooseCustomMap';
  readonly rows: string;
}

export interface ChooseRoundTileMove {
  readonly $type: 'ChooseRoundTile';
  readonly tile: number;
}

export interface ConfirmRoundTilesMove {
  readonly $type: 'ConfirmRoundTiles';
}

export interface AddPassTileMove {
  readonly $type: 'AddPassTile';
  readonly tile: number;
}

export interface ConfirmPassTilesMove {
  readonly $type: 'ConfirmPassTiles';
}

export interface AddPlayerMove {
  readonly $type: 'AddPlayer';
  readonly faction: Faction;
  readonly landscapeIdea?: number;
}

export interface ChooseStartingTerrainMove {
  readonly $type: 'ChooseStartingTerrain';
  readonly player: Faction;
  readonly terrain: Terrain;
}

export interface ConfirmFactionsMove {
  readonly $type: 'ConfirmFactions';
}

export interface AdjustStartingVictoryPointsMove {
  readonly $type: 'AdjustStartingVictoryPoints';
  readonly player: Faction;
  readonly delta: number;
}

export interface StartGameMove {
  readonly $type: 'StartGame';
}

export interface PlaceStartingDwellingMove {
  readonly $type: 'PlaceStartingDwelling';
  readonly dwelling: Piece;
  readonly hex: number;
}

export interface PickPassTileMove {
  readonly $type: 'PickPassTile';
  readonly player: Faction;
  readonly tile: number;
}

// ----- Actions -----
export interface BuildDwellingMove {
  readonly $type: 'BuildDwelling';
  readonly dwelling: Piece;
  readonly hex: number;
}

export interface UpgradeBuildingMove {
  readonly $type: 'UpgradeBuilding';
  readonly building: Piece;
  readonly hex: number;
  readonly returnBesideStronghold?: boolean;
}

export interface TransformTerrainMove {
  readonly $type: 'TransformTerrain';
  readonly player: Faction;
  readonly hex: number;
  readonly to: Terrain;
}

export interface PlacePriestMove {
  readonly $type: 'PlacePriest';
  readonly priest: Piece;
  readonly track: Track;
  readonly slot: number;
}

export interface PassMove {
  readonly $type: 'Pass';
  readonly player: Faction;
  readonly passTile?: number | null;
  readonly keepTile?: boolean;
}

// ----- Bonus actions -----
export interface BonusCultStepMove {
  readonly $type: 'BonusCultStep';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly track: Track;
}

export interface BonusSpadesMove {
  readonly $type: 'BonusSpades';
  readonly player: Faction;
  readonly source: BonusSource;
}

export interface BonusBuildMove {
  readonly $type: 'BonusBuild';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly hex: number;
}

export interface BonusTradingPostMove {
  readonly $type: 'BonusTradingPost';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly hex: number;
}

export interface BonusDoubleActionMove {
  readonly $type: 'BonusDoubleAction';
  readonly player: Faction;
  readonly source: BonusSource;
}

export interface BonusSandstormMove {
  readonly $type: 'BonusSandstorm';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly hex: number;
}

export interface BonusShapeshiftMove {
  readonly $type: 'BonusShapeshift';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly to: Terrain;
  readonly payWithTokens: boolean;
}

export interface BuildBridgeMove {
  readonly $type: 'BuildBridge';
  readonly player: Faction;
}

export interface UpgradeShippingMove {
  readonly $type: 'UpgradeShipping';
  readonly player: Faction;
}

export interface UpgradeSpadesMove {
  readonly $type: 'UpgradeSpades';
  readonly player: Faction;
}

export interface TakePowerActionMove {
  readonly $type: 'TakePowerAction';
  readonly player: Faction;
  readonly action: number;
  readonly payWithCoins?: boolean;
}

// ----- Straight after something that gives them -----
export interface PlaceBridgeMove {
  readonly $type: 'PlaceBridge';
  readonly player: Faction;
  readonly hexA: number;
  readonly hexB: number;
}

export interface SkipBridgesMove {
  readonly $type: 'SkipBridges';
  readonly player: Faction;
}

export interface FormTownMove {
  readonly $type: 'FormTown';
  readonly player: Faction;
  readonly token: number;
  readonly hex: number;
}

export interface AcceptPowerMove {
  readonly $type: 'AcceptPower';
  readonly player: Faction;
}

export interface DeclinePowerMove {
  readonly $type: 'DeclinePower';
  readonly player: Faction;
}

// ----- Spending free spades -----
export interface SpendSpadesMove {
  readonly $type: 'SpendSpades';
  readonly player: Faction;
  readonly hex: number;
  readonly to: Terrain;
}

export interface BuildOnSpadedHexMove {
  readonly $type: 'BuildOnSpadedHex';
  readonly dwelling: Piece;
  readonly hex: number;
}

export interface FinishSpadesMove {
  readonly $type: 'FinishSpades';
  readonly player: Faction;
}

// ----- Free actions -----
export interface ConvertPowerToCoinMove {
  readonly $type: 'ConvertPowerToCoin';
  readonly player: Faction;
  readonly burnFirst?: boolean;
}

export interface ConvertPowerToWorkerMove {
  readonly $type: 'ConvertPowerToWorker';
  readonly player: Faction;
  readonly burnFirst?: boolean;
}

export interface ConvertPriestToWorkerMove {
  readonly $type: 'ConvertPriestToWorker';
  readonly player: Faction;
}

export interface ConvertWorkerToCoinMove {
  readonly $type: 'ConvertWorkerToCoin';
  readonly player: Faction;
}

export interface ConvertPowerToPriestMove {
  readonly $type: 'ConvertPowerToPriest';
  readonly player: Faction;
  readonly burnFirst?: boolean;
}

export interface BurnPowerMove {
  readonly $type: 'BurnPower';
  readonly player: Faction;
}

export interface ConvertVictoryPointToCoinMove {
  readonly $type: 'ConvertVictoryPointToCoin';
  readonly player: Faction;
}

export interface ConvertCoinsToVictoryPointMove {
  readonly $type: 'ConvertCoinsToVictoryPoint';
  readonly player: Faction;
}

// ----- Owed after a build -----
export interface TakeCultStepMove {
  readonly $type: 'TakeCultStep';
  readonly player: Faction;
  readonly track: Track;
}

export interface DeclineCultStepMove {
  readonly $type: 'DeclineCultStep';
  readonly player: Faction;
}

export interface TakeHeldPowerMove {
  readonly $type: 'TakeHeldPower';
  readonly player: Faction;
}

export interface TakeTopStepMove {
  readonly $type: 'TakeTopStep';
  readonly player: Faction;
  readonly track: Track;
}

export interface ExchangeWorkersForPriestsMove {
  readonly $type: 'ExchangeWorkersForPriests';
  readonly player: Faction;
  readonly workers: number;
}

export interface FinishPriestExchangeMove {
  readonly $type: 'FinishPriestExchange';
  readonly player: Faction;
}

export interface PayCultStepsMove {
  readonly $type: 'PayCultSteps';
  readonly player: Faction;
  readonly track: Track;
}

export interface AnswerTokenOfferMove {
  readonly $type: 'AnswerTokenOffer';
  readonly player: Faction;
  readonly accept: boolean;
}

// ----- Fan factions -----
export interface SwapTracksMove {
  readonly $type: 'SwapTracks';
  readonly player: Faction;
  readonly a: Track;
  readonly b: Track;
}

export interface SpendTreasureMove {
  readonly $type: 'SpendTreasure';
  readonly player: Faction;
  readonly kind: PieceKind;
}

export interface AdvanceIncomeTrackMove {
  readonly $type: 'AdvanceIncomeTrack';
  readonly player: Faction;
}

export interface BonusMoveBridgeMove {
  readonly $type: 'BonusMoveBridge';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly fromA: number;
  readonly fromB: number;
  readonly toA: number;
  readonly toB: number;
}

export interface BonusTokensToBowlThreeMove {
  readonly $type: 'BonusTokensToBowlThree';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly count: number;
}

export interface BonusCoinsForTradingPostsMove {
  readonly $type: 'BonusCoinsForTradingPosts';
  readonly player: Faction;
  readonly source: BonusSource;
}

export interface BonusFourPowerMove {
  readonly $type: 'BonusFourPower';
  readonly player: Faction;
  readonly source: BonusSource;
}

// Wire: `$type: "BonusSwapFavour"`, `Return` <-> `returnFavor`, `Take` <-> `takeFavor`.
export interface BonusSwapFavorMove {
  readonly $type: 'BonusSwapFavor';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly returnFavor: number;
  readonly takeFavor: number;
}

export interface BuyPowerTokenMove {
  readonly $type: 'BuyPowerToken';
  readonly player: Faction;
}

export interface StoreInTreasuryMove {
  readonly $type: 'StoreInTreasury';
  readonly player: Faction;
  readonly coins: number;
  readonly workers: number;
  readonly priests: number;
}

export interface ChooseForSafeMove {
  readonly $type: 'ChooseForSafe';
  readonly player: Faction;
  readonly coins: number;
  readonly workers: number;
  readonly priests: number;
}

export interface TakeStartingStepsMove {
  readonly $type: 'TakeStartingSteps';
  readonly player: Faction;
  readonly track: Track;
}

export interface PlaceFreeDwellingMove {
  readonly $type: 'PlaceFreeDwelling';
  readonly dwelling: Piece;
  readonly hex: number;
}

export interface SkipFreeDwellingMove {
  readonly $type: 'SkipFreeDwelling';
  readonly player: Faction;
}

export interface ChooseChangelingTerrainsMove {
  readonly $type: 'ChooseChangelingTerrains';
  readonly player: Faction;
  readonly b: Terrain;
  readonly c: Terrain;
}

export interface PlaceLavaMove {
  readonly $type: 'PlaceLava';
  readonly player: Faction;
  readonly hex: number;
}

export interface LetLavaFlowMove {
  readonly $type: 'LetLavaFlow';
  readonly player: Faction;
  readonly from: number;
  readonly path: readonly number[];
  readonly bridgeA?: number | null;
  readonly bridgeB?: number | null;
}

export interface AdvancePyroMove {
  readonly $type: 'AdvancePyro';
  readonly player: Faction;
}

export interface MoveRockMove {
  readonly $type: 'MoveRock';
  readonly player: Faction;
  readonly terrain: Terrain;
}

export interface BonusMoveRockMove {
  readonly $type: 'BonusMoveRock';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly terrain: Terrain;
}

export interface BonusRiverTokensMove {
  readonly $type: 'BonusRiverTokens';
  readonly player: Faction;
  readonly source: BonusSource;
  readonly hexA: number | null;
  readonly hexB?: number | null;
}

export interface BonusSelkiesBuildMove {
  readonly $type: 'BonusSelkiesBuild';
  readonly dwelling: Piece;
  readonly source: BonusSource;
  readonly hex: number;
}

// ----- Special landscapes -----
export interface PlaceLandscapeMove {
  readonly $type: 'PlaceLandscape';
  readonly player: Faction;
  readonly hex: number;
  readonly side?: LandscapeSide;
}

export interface DeclineLandscapeBonusMove {
  readonly $type: 'DeclineLandscapeBonus';
  readonly player: Faction;
}

export interface LandscapeShapeshiftMove {
  readonly $type: 'LandscapeShapeshift';
  readonly player: Faction;
  readonly to: Terrain;
}

export interface ChooseTownBonusMove {
  readonly $type: 'ChooseTownBonus';
  readonly player: Faction;
  readonly track: Track | null;
}

export interface TakeCoinInsteadMove {
  readonly $type: 'TakeCoinInstead';
  readonly player: Faction;
}

// ----- Riverwalkers priest choice, favors, end turn -----
export interface ChoosePriestMove {
  readonly $type: 'ChoosePriest';
  readonly player: Faction;
  readonly unlock: Terrain | null;
}

// Wire: `$type: "TakeFavour"`, `Favour` <-> `favor`.
export interface TakeFavorMove {
  readonly $type: 'TakeFavor';
  readonly player: Faction;
  readonly favor: number;
}

export interface EndTurnMove {
  readonly $type: 'EndTurn';
  readonly player: Faction;
}

// ----- Calculator -----
export interface PlaceNeutralDwellingMove {
  readonly $type: 'PlaceNeutralDwelling';
  readonly hex: number;
}

export interface RemoveNeutralDwellingMove {
  readonly $type: 'RemoveNeutralDwelling';
  readonly hex: number;
}

export interface PlaceNeutralBridgeMove {
  readonly $type: 'PlaceNeutralBridge';
  readonly hexA: number;
  readonly hexB: number;
}

export interface RemoveNeutralBridgeMove {
  readonly $type: 'RemoveNeutralBridge';
  readonly hexA: number;
  readonly hexB: number;
}

export interface PlaceNeutralPriestMove {
  readonly $type: 'PlaceNeutralPriest';
  readonly track: Track;
  readonly slot: number;
}

export interface RemoveNeutralPriestMove {
  readonly $type: 'RemoveNeutralPriest';
  readonly track: Track;
  readonly slot: number;
}

export interface CalculatorGainMove {
  readonly $type: 'CalculatorGain';
  readonly player: Faction;
  readonly kind: GainKind;
}

export interface TakePassTileCoinMove {
  readonly $type: 'TakePassTileCoin';
  readonly tile: number;
}

// ----- Play modes -----
export interface SetModeMove {
  readonly $type: 'SetMode';
  readonly mode: PlayMode;
}

export interface SelectFactionMove {
  readonly $type: 'SelectFaction';
  readonly faction: Faction;
}

export interface CancelPriestDebtMove {
  readonly $type: 'CancelPriestDebt';
  readonly player: Faction;
}

// ----- Setting up a game in progress -----
export interface EditResourceMove {
  readonly $type: 'EditResource';
  readonly player: Faction;
  readonly resource: Resource;
  readonly delta: number;
}

export interface EditPowerTokenMove {
  readonly $type: 'EditPowerToken';
  readonly player: Faction;
  readonly fromBowl: number | null;
  readonly toBowl: number | null;
}

export interface EditGainPriestMove {
  readonly $type: 'EditGainPriest';
  readonly player: Faction;
}

export interface EditSafeMove {
  readonly $type: 'EditSafe';
  readonly player: Faction;
  readonly coins: number;
  readonly workers: number;
  readonly priests: number;
}

export interface EditReturnPriestMove {
  readonly $type: 'EditReturnPriest';
  readonly priest: Piece;
}

export interface EditPlacePriestMove {
  readonly $type: 'EditPlacePriest';
  readonly priest: Piece;
  readonly track: Track;
  readonly slot: number;
}

export interface EditTrackMove {
  readonly $type: 'EditTrack';
  readonly player: Faction;
  readonly track: Track;
  readonly delta: number;
}

// Wire: `$type: "EditFavour"`, `Favour` <-> `favor`.
export interface EditFavorMove {
  readonly $type: 'EditFavor';
  readonly player: Faction;
  readonly favor: number;
  readonly take: boolean;
}

export interface EditLevelMove {
  readonly $type: 'EditLevel';
  readonly player: Faction;
  readonly level: Level;
  readonly delta: number;
}

export interface EditBridgeMove {
  readonly $type: 'EditBridge';
  readonly player: Faction;
  readonly hexA: number;
  readonly hexB: number;
  readonly place: boolean;
}

export interface EditBuildingMove {
  readonly $type: 'EditBuilding';
  readonly building: Piece;
  readonly hex: number | null;
  readonly terrain?: Terrain | null;
}

export interface EditLandscapeMove {
  readonly $type: 'EditLandscape';
  readonly player: Faction;
  readonly hex: number | null;
  readonly side?: LandscapeSide;
}

export interface EditTerrainMove {
  readonly $type: 'EditTerrain';
  readonly hex: number;
  readonly to: Terrain;
}

export interface EditPlaceKeyMove {
  readonly $type: 'EditPlaceKey';
  readonly player: Faction;
  readonly token: number;
  readonly hex: number;
}

export interface EditRemoveKeyMove {
  readonly $type: 'EditRemoveKey';
  readonly hex: number;
}

export interface SetRoundMove {
  readonly $type: 'SetRound';
  readonly round: number;
}

export interface EditPassTileMove {
  readonly $type: 'EditPassTile';
  readonly player: Faction;
  readonly tile: number;
}

export interface EditPassTileCoinsMove {
  readonly $type: 'EditPassTileCoins';
  readonly tile: number;
  readonly delta: number;
}

export interface MarkPassedMove {
  readonly $type: 'MarkPassed';
  readonly player: Faction;
  readonly passed: boolean;
}

export interface TogglePowerActionMove {
  readonly $type: 'TogglePowerAction';
  readonly action: number;
}

export interface ToggleBonusActionMove {
  readonly $type: 'ToggleBonusAction';
  readonly player: Faction;
  readonly bonus: BonusActionId;
}

export interface EditWheelMove {
  readonly $type: 'EditWheel';
  readonly player: Faction;
  readonly terrain: Terrain;
}

export interface EditHomeMove {
  readonly $type: 'EditHome';
  readonly player: Faction;
  readonly terrain: Terrain;
}

export interface EditLavaMove {
  readonly $type: 'EditLava';
  readonly hex: number;
}

export interface EditWyrmTokenMove {
  readonly $type: 'EditWyrmToken';
  readonly player: Faction;
  readonly fromBowl: number;
  readonly hex: number;
}

export interface EditRockMove {
  readonly $type: 'EditRock';
  readonly player: Faction;
  readonly terrain: Terrain;
}

export interface FinishSetupMove {
  readonly $type: 'FinishSetup';
}

export interface ChooseTurnOrderMove {
  readonly $type: 'ChooseTurnOrder';
  readonly faction: Faction;
}

export interface UnchooseTurnOrderMove {
  readonly $type: 'UnchooseTurnOrder';
  readonly faction: Faction;
}

// ----- Landscape sets (Core/Moves/Moves.LandscapeSets.cs) -----
export interface EditLandscapeIdeaMove {
  readonly $type: 'EditLandscapeIdea';
  readonly player: Faction;
  readonly idea: number;
}

export interface AltarVolcanoMove {
  readonly $type: 'AltarVolcano';
  readonly player: Faction;
  readonly hex: number;
}

export interface SpendTreasureAtShrineMove {
  readonly $type: 'SpendTreasureAtShrine';
  readonly player: Faction;
  readonly track: Track;
}

export interface RecallPriestMove {
  readonly $type: 'RecallPriest';
  readonly player: Faction;
  readonly track?: Track | null;
  readonly slot?: number;
}

export interface TakeFromSafeMove {
  readonly $type: 'TakeFromSafe';
  readonly player: Faction;
  readonly coins: number;
  readonly workers: number;
}

export type Move =
  | ChooseGameMove
  | ChooseMapMove
  | ChooseCustomMapMove
  | ChooseRoundTileMove
  | ConfirmRoundTilesMove
  | AddPassTileMove
  | ConfirmPassTilesMove
  | AddPlayerMove
  | ChooseStartingTerrainMove
  | ConfirmFactionsMove
  | AdjustStartingVictoryPointsMove
  | StartGameMove
  | PlaceStartingDwellingMove
  | PickPassTileMove
  | BuildDwellingMove
  | UpgradeBuildingMove
  | TransformTerrainMove
  | PlacePriestMove
  | PassMove
  | BonusCultStepMove
  | BonusSpadesMove
  | BonusBuildMove
  | BonusTradingPostMove
  | BonusDoubleActionMove
  | BonusSandstormMove
  | BonusShapeshiftMove
  | BuildBridgeMove
  | UpgradeShippingMove
  | UpgradeSpadesMove
  | TakePowerActionMove
  | PlaceBridgeMove
  | SkipBridgesMove
  | FormTownMove
  | AcceptPowerMove
  | DeclinePowerMove
  | SpendSpadesMove
  | BuildOnSpadedHexMove
  | FinishSpadesMove
  | ConvertPowerToCoinMove
  | ConvertPowerToWorkerMove
  | ConvertPriestToWorkerMove
  | ConvertWorkerToCoinMove
  | ConvertPowerToPriestMove
  | BurnPowerMove
  | ConvertVictoryPointToCoinMove
  | ConvertCoinsToVictoryPointMove
  | TakeCultStepMove
  | DeclineCultStepMove
  | TakeHeldPowerMove
  | TakeTopStepMove
  | ExchangeWorkersForPriestsMove
  | FinishPriestExchangeMove
  | PayCultStepsMove
  | AnswerTokenOfferMove
  | SwapTracksMove
  | SpendTreasureMove
  | AdvanceIncomeTrackMove
  | BonusMoveBridgeMove
  | BonusTokensToBowlThreeMove
  | BonusCoinsForTradingPostsMove
  | BonusFourPowerMove
  | BonusSwapFavorMove
  | BuyPowerTokenMove
  | StoreInTreasuryMove
  | ChooseForSafeMove
  | TakeStartingStepsMove
  | PlaceFreeDwellingMove
  | SkipFreeDwellingMove
  | ChooseChangelingTerrainsMove
  | PlaceLavaMove
  | LetLavaFlowMove
  | AdvancePyroMove
  | MoveRockMove
  | BonusMoveRockMove
  | BonusRiverTokensMove
  | BonusSelkiesBuildMove
  | PlaceLandscapeMove
  | DeclineLandscapeBonusMove
  | LandscapeShapeshiftMove
  | ChooseTownBonusMove
  | TakeCoinInsteadMove
  | ChoosePriestMove
  | TakeFavorMove
  | EndTurnMove
  | PlaceNeutralDwellingMove
  | RemoveNeutralDwellingMove
  | PlaceNeutralBridgeMove
  | RemoveNeutralBridgeMove
  | PlaceNeutralPriestMove
  | RemoveNeutralPriestMove
  | CalculatorGainMove
  | TakePassTileCoinMove
  | SetModeMove
  | SelectFactionMove
  | CancelPriestDebtMove
  | EditResourceMove
  | EditPowerTokenMove
  | EditGainPriestMove
  | EditSafeMove
  | EditReturnPriestMove
  | EditPlacePriestMove
  | EditTrackMove
  | EditFavorMove
  | EditLevelMove
  | EditBridgeMove
  | EditBuildingMove
  | EditLandscapeMove
  | EditTerrainMove
  | EditPlaceKeyMove
  | EditRemoveKeyMove
  | SetRoundMove
  | EditPassTileMove
  | EditPassTileCoinsMove
  | MarkPassedMove
  | TogglePowerActionMove
  | ToggleBonusActionMove
  | EditWheelMove
  | EditHomeMove
  | EditLavaMove
  | EditWyrmTokenMove
  | EditRockMove
  | FinishSetupMove
  | ChooseTurnOrderMove
  | UnchooseTurnOrderMove
  | EditLandscapeIdeaMove
  | AltarVolcanoMove
  | SpendTreasureAtShrineMove
  | RecallPriestMove
  | TakeFromSafeMove;

export type MoveType = Move['$type'];

export const MOVE_TYPES: readonly MoveType[] = Object.freeze([
  'ChooseGame',
  'ChooseMap',
  'ChooseCustomMap',
  'ChooseRoundTile',
  'ConfirmRoundTiles',
  'AddPassTile',
  'ConfirmPassTiles',
  'AddPlayer',
  'ChooseStartingTerrain',
  'ConfirmFactions',
  'AdjustStartingVictoryPoints',
  'StartGame',
  'PlaceStartingDwelling',
  'PickPassTile',
  'BuildDwelling',
  'UpgradeBuilding',
  'TransformTerrain',
  'PlacePriest',
  'Pass',
  'BonusCultStep',
  'BonusSpades',
  'BonusBuild',
  'BonusTradingPost',
  'BonusDoubleAction',
  'BonusSandstorm',
  'BonusShapeshift',
  'BuildBridge',
  'UpgradeShipping',
  'UpgradeSpades',
  'TakePowerAction',
  'PlaceBridge',
  'SkipBridges',
  'FormTown',
  'AcceptPower',
  'DeclinePower',
  'SpendSpades',
  'BuildOnSpadedHex',
  'FinishSpades',
  'ConvertPowerToCoin',
  'ConvertPowerToWorker',
  'ConvertPriestToWorker',
  'ConvertWorkerToCoin',
  'ConvertPowerToPriest',
  'BurnPower',
  'ConvertVictoryPointToCoin',
  'ConvertCoinsToVictoryPoint',
  'TakeCultStep',
  'DeclineCultStep',
  'TakeHeldPower',
  'TakeTopStep',
  'ExchangeWorkersForPriests',
  'FinishPriestExchange',
  'PayCultSteps',
  'AnswerTokenOffer',
  'SwapTracks',
  'SpendTreasure',
  'AdvanceIncomeTrack',
  'BonusMoveBridge',
  'BonusTokensToBowlThree',
  'BonusCoinsForTradingPosts',
  'BonusFourPower',
  'BonusSwapFavor',
  'BuyPowerToken',
  'StoreInTreasury',
  'ChooseForSafe',
  'TakeStartingSteps',
  'PlaceFreeDwelling',
  'SkipFreeDwelling',
  'ChooseChangelingTerrains',
  'PlaceLava',
  'LetLavaFlow',
  'AdvancePyro',
  'MoveRock',
  'BonusMoveRock',
  'BonusRiverTokens',
  'BonusSelkiesBuild',
  'PlaceLandscape',
  'DeclineLandscapeBonus',
  'LandscapeShapeshift',
  'ChooseTownBonus',
  'TakeCoinInstead',
  'ChoosePriest',
  'TakeFavor',
  'EndTurn',
  'PlaceNeutralDwelling',
  'RemoveNeutralDwelling',
  'PlaceNeutralBridge',
  'RemoveNeutralBridge',
  'PlaceNeutralPriest',
  'RemoveNeutralPriest',
  'CalculatorGain',
  'TakePassTileCoin',
  'SetMode',
  'SelectFaction',
  'CancelPriestDebt',
  'EditResource',
  'EditPowerToken',
  'EditGainPriest',
  'EditSafe',
  'EditReturnPriest',
  'EditPlacePriest',
  'EditTrack',
  'EditFavor',
  'EditLevel',
  'EditBridge',
  'EditBuilding',
  'EditLandscape',
  'EditTerrain',
  'EditPlaceKey',
  'EditRemoveKey',
  'SetRound',
  'EditPassTile',
  'EditPassTileCoins',
  'MarkPassed',
  'TogglePowerAction',
  'ToggleBonusAction',
  'EditWheel',
  'EditHome',
  'EditLava',
  'EditWyrmToken',
  'EditRock',
  'FinishSetup',
  'ChooseTurnOrder',
  'UnchooseTurnOrder',
  'EditLandscapeIdea',
  'AltarVolcano',
  'SpendTreasureAtShrine',
  'RecallPriest',
  'TakeFromSafe',
]);
