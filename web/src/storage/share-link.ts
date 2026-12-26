import {
  BONUS_ACTIONS,
  BONUS_SOURCES,
  createGameOptions,
  DEFAULT_GAME_OPTIONS,
  FACTION_INDEX,
  FACTION_LIST,
  FINAL_SCORING_TILES,
  GAIN_KINDS,
  GAME_KINDS,
  LANDSCAPE_SETS,
  LANDSCAPE_SIDES,
  LEVELS,
  MAP_IDS,
  MOVE_TYPES,
  PIECE_KINDS,
  PLAY_MODES,
  RESOURCES,
  SESSION_START,
  TERRAINS,
  TRACK_INDEX,
  TRACKS,
  type BonusAction,
  type BonusActionId,
  type BonusSource,
  type Faction,
  type FinalScoringTile,
  type GainKind,
  type GameKind,
  type GameOptions,
  type HistoryData,
  type LandscapeSet,
  type LandscapeSide,
  type Level,
  type MapId,
  type Move,
  type MoveType,
  type Piece,
  type PieceKind,
  type PlayMode,
  type PositionData,
  type Resource,
  type Terrain,
  type Track,
} from '@core/index';

export const SHARE_HASH_PREFIX = '#g=';
export const SHARE_FORMAT_VERSION = 'v1';

export interface ShareEncodeOptions {
  readonly includeBranches?: boolean;
}

export interface ShareEncodeResult {
  readonly hash: string;
  readonly length: number;
  readonly rawBytes: number;
  readonly compressedBytes: number;
  readonly moveCount: number;
  readonly includesBranches: boolean;
}

export interface ShareDecodeResult {
  readonly ok: boolean;
  readonly historyData: HistoryData | null;
  readonly error: string | null;
}

export interface LocationLike {
  readonly origin: string;
  readonly pathname: string;
  readonly search?: string;
}

// ---------- Lookup maps for compact enum indexing ----------

const MOVE_TYPE_INDEX: Readonly<Record<MoveType, number>> = Object.freeze(
  Object.fromEntries(MOVE_TYPES.map((type, index) => [type, index])) as Record<MoveType, number>,
);

const TERRAIN_INDEX: Readonly<Record<Terrain, number>> = Object.freeze(
  Object.fromEntries(TERRAINS.map((value, index) => [value, index])) as Record<Terrain, number>,
);

const PIECE_KIND_INDEX: Readonly<Record<PieceKind, number>> = Object.freeze(
  Object.fromEntries(PIECE_KINDS.map((value, index) => [value, index])) as Record<
    PieceKind,
    number
  >,
);

const BONUS_SOURCE_INDEX: Readonly<Record<BonusSource, number>> = Object.freeze(
  Object.fromEntries(BONUS_SOURCES.map((value, index) => [value, index])) as Record<
    BonusSource,
    number
  >,
);

const BONUS_ACTION_INDEX: Readonly<Record<BonusAction, number>> = Object.freeze(
  Object.fromEntries(BONUS_ACTIONS.map((value, index) => [value, index])) as Record<
    BonusAction,
    number
  >,
);

const MAP_ID_INDEX: Readonly<Record<MapId, number>> = Object.freeze(
  Object.fromEntries(MAP_IDS.map((value, index) => [value, index])) as Record<MapId, number>,
);

const GAME_KIND_INDEX: Readonly<Record<GameKind, number>> = Object.freeze(
  Object.fromEntries(GAME_KINDS.map((value, index) => [value, index])) as Record<GameKind, number>,
);

const PLAY_MODE_INDEX: Readonly<Record<PlayMode, number>> = Object.freeze(
  Object.fromEntries(PLAY_MODES.map((value, index) => [value, index])) as Record<PlayMode, number>,
);

const RESOURCE_INDEX: Readonly<Record<Resource, number>> = Object.freeze(
  Object.fromEntries(RESOURCES.map((value, index) => [value, index])) as Record<Resource, number>,
);

const GAIN_KIND_INDEX: Readonly<Record<GainKind, number>> = Object.freeze(
  Object.fromEntries(GAIN_KINDS.map((value, index) => [value, index])) as Record<GainKind, number>,
);

const LEVEL_INDEX: Readonly<Record<Level, number>> = Object.freeze(
  Object.fromEntries(LEVELS.map((value, index) => [value, index])) as Record<Level, number>,
);

const LANDSCAPE_SET_INDEX: Readonly<Record<LandscapeSet, number>> = Object.freeze(
  Object.fromEntries(LANDSCAPE_SETS.map((value, index) => [value, index])) as Record<
    LandscapeSet,
    number
  >,
);

const LANDSCAPE_SIDE_INDEX: Readonly<Record<LandscapeSide, number>> = Object.freeze(
  Object.fromEntries(LANDSCAPE_SIDES.map((value, index) => [value, index])) as Record<
    LandscapeSide,
    number
  >,
);

const FINAL_SCORING_INDEX: Readonly<Record<FinalScoringTile, number>> = Object.freeze(
  Object.fromEntries(FINAL_SCORING_TILES.map((value, index) => [value, index])) as Record<
    FinalScoringTile,
    number
  >,
);

// ---------- Enum / nested value pack & unpack helpers ----------

function enumAt<T>(table: readonly T[], value: unknown, label: string): T {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= table.length) {
    throw new Error(`Invalid ${label} index: ${String(value)}`);
  }
  return table[value]!;
}

function numAt(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid ${label}: ${String(value)}`);
  }
  return value;
}

function nullableNumAt(value: unknown, label: string): number | null {
  if (value === null || value === undefined) return null;
  return numAt(value, label);
}

function strAt(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Invalid ${label}: expected string`);
  }
  return value;
}

function numArrayAt(value: unknown, label: string): number[] {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${label}: expected array`);
  }
  return value.map((item, idx) => numAt(item, `${label}[${idx}]`));
}

type PackedPiece = [number, number, number];

function packPiece(piece: Piece): PackedPiece {
  return [FACTION_INDEX[piece.owner], PIECE_KIND_INDEX[piece.kind], piece.number];
}

function unpackPiece(raw: unknown): Piece {
  if (!Array.isArray(raw) || raw.length !== 3) {
    throw new Error('Invalid packed piece.');
  }
  return {
    owner: enumAt(FACTION_LIST, raw[0], 'piece.owner'),
    kind: enumAt(PIECE_KINDS, raw[1], 'piece.kind'),
    number: numAt(raw[2], 'piece.number'),
  };
}

type PackedGameOptions = [number, number, number, number];

function packGameOptions(options: GameOptions): PackedGameOptions {
  let flags = 0;
  if (options.variableTurnOrder) flags |= 1 << 0;
  if (options.miniExpansion) flags |= 1 << 1;
  if (options.fireAndIce) flags |= 1 << 2;
  if (options.setUpInProgress) flags |= 1 << 3;
  if (options.calculator) flags |= 1 << 4;
  if (options.landscapes) flags |= 1 << 5;
  if (options.fanFactions) flags |= 1 << 6;
  if (options.calculatorStrict) flags |= 1 << 7;
  if (options.fanFactionLandscapes) flags |= 1 << 8;

  const finalScoringIdx =
    options.finalScoring === null ? -1 : FINAL_SCORING_INDEX[options.finalScoring];
  return [
    flags,
    finalScoringIdx,
    PLAY_MODE_INDEX[options.startingMode],
    LANDSCAPE_SET_INDEX[options.landscapeSet],
  ];
}

function unpackGameOptions(raw: unknown): GameOptions {
  if (!Array.isArray(raw) || raw.length !== 4) {
    throw new Error('Invalid packed game options.');
  }
  const flags = numAt(raw[0], 'options.flags');
  const finalScoringRaw = numAt(raw[1], 'options.finalScoring');
  const finalScoring =
    finalScoringRaw < 0
      ? null
      : enumAt(FINAL_SCORING_TILES, finalScoringRaw, 'options.finalScoring');

  return createGameOptions({
    variableTurnOrder: (flags & (1 << 0)) !== 0,
    miniExpansion: (flags & (1 << 1)) !== 0,
    fireAndIce: (flags & (1 << 2)) !== 0,
    setUpInProgress: (flags & (1 << 3)) !== 0,
    calculator: (flags & (1 << 4)) !== 0,
    landscapes: (flags & (1 << 5)) !== 0,
    fanFactions: (flags & (1 << 6)) !== 0,
    calculatorStrict: (flags & (1 << 7)) !== 0,
    fanFactionLandscapes: (flags & (1 << 8)) !== 0,
    finalScoring,
    startingMode: enumAt(PLAY_MODES, raw[2], 'options.startingMode'),
    landscapeSet: enumAt(LANDSCAPE_SETS, raw[3], 'options.landscapeSet'),
  });
}

function optionsEqualDefault(options: GameOptions): boolean {
  return (
    options.variableTurnOrder === DEFAULT_GAME_OPTIONS.variableTurnOrder &&
    options.miniExpansion === DEFAULT_GAME_OPTIONS.miniExpansion &&
    options.fireAndIce === DEFAULT_GAME_OPTIONS.fireAndIce &&
    options.finalScoring === DEFAULT_GAME_OPTIONS.finalScoring &&
    options.startingMode === DEFAULT_GAME_OPTIONS.startingMode &&
    options.setUpInProgress === DEFAULT_GAME_OPTIONS.setUpInProgress &&
    options.calculator === DEFAULT_GAME_OPTIONS.calculator &&
    options.landscapes === DEFAULT_GAME_OPTIONS.landscapes &&
    options.fanFactions === DEFAULT_GAME_OPTIONS.fanFactions &&
    options.calculatorStrict === DEFAULT_GAME_OPTIONS.calculatorStrict &&
    options.landscapeSet === DEFAULT_GAME_OPTIONS.landscapeSet &&
    options.fanFactionLandscapes === DEFAULT_GAME_OPTIONS.fanFactionLandscapes
  );
}

// ---------- Compact Move packing (exhaustive across all 129 Move variants) ----------

type PackedMove = readonly unknown[];

function packMove(move: Move): PackedMove {
  const id = MOVE_TYPE_INDEX[move.$type];
  switch (move.$type) {
    case 'ChooseGame':
      if (!move.options) return [id, GAME_KIND_INDEX[move.game]];
      if (optionsEqualDefault(move.options)) return [id, GAME_KIND_INDEX[move.game], 1];
      return [id, GAME_KIND_INDEX[move.game], packGameOptions(move.options)];
    case 'ChooseMap':
      return [id, MAP_ID_INDEX[move.map]];
    case 'ChooseCustomMap':
      return [id, move.rows];
    case 'ChooseRoundTile':
      return [id, move.tile];
    case 'ConfirmRoundTiles':
      return [id];
    case 'AddPassTile':
      return [id, move.tile];
    case 'ConfirmPassTiles':
      return [id];
    case 'AddPlayer':
      return move.landscapeIdea
        ? [id, FACTION_INDEX[move.faction], move.landscapeIdea]
        : [id, FACTION_INDEX[move.faction]];
    case 'ChooseStartingTerrain':
      return [id, FACTION_INDEX[move.player], TERRAIN_INDEX[move.terrain]];
    case 'ConfirmFactions':
      return [id];
    case 'AdjustStartingVictoryPoints':
      return [id, FACTION_INDEX[move.player], move.delta];
    case 'StartGame':
      return [id];
    case 'PlaceStartingDwelling':
      return [id, packPiece(move.dwelling), move.hex];
    case 'PickPassTile':
      return [id, FACTION_INDEX[move.player], move.tile];

    case 'BuildDwelling':
      return [id, packPiece(move.dwelling), move.hex];
    case 'UpgradeBuilding':
      return move.returnBesideStronghold
        ? [id, packPiece(move.building), move.hex, 1]
        : [id, packPiece(move.building), move.hex];
    case 'TransformTerrain':
      return [id, FACTION_INDEX[move.player], move.hex, TERRAIN_INDEX[move.to]];
    case 'PlacePriest':
      return [id, packPiece(move.priest), TRACK_INDEX[move.track], move.slot];
    case 'Pass':
      if (move.keepTile) return [id, FACTION_INDEX[move.player], move.passTile ?? null, 1];
      if (move.passTile !== undefined && move.passTile !== null) {
        return [id, FACTION_INDEX[move.player], move.passTile];
      }
      return [id, FACTION_INDEX[move.player]];

    case 'BonusCultStep':
      return [
        id,
        FACTION_INDEX[move.player],
        BONUS_SOURCE_INDEX[move.source],
        TRACK_INDEX[move.track],
      ];
    case 'BonusSpades':
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source]];
    case 'BonusBuild':
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source], move.hex];
    case 'BonusTradingPost':
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source], move.hex];
    case 'BonusDoubleAction':
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source]];
    case 'BonusSandstorm':
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source], move.hex];
    case 'BonusShapeshift':
      return [
        id,
        FACTION_INDEX[move.player],
        BONUS_SOURCE_INDEX[move.source],
        TERRAIN_INDEX[move.to],
        move.payWithTokens ? 1 : 0,
      ];
    case 'BuildBridge':
      return [id, FACTION_INDEX[move.player]];
    case 'UpgradeShipping':
      return [id, FACTION_INDEX[move.player]];
    case 'UpgradeSpades':
      return [id, FACTION_INDEX[move.player]];
    case 'TakePowerAction':
      return move.payWithCoins
        ? [id, FACTION_INDEX[move.player], move.action, 1]
        : [id, FACTION_INDEX[move.player], move.action];

    case 'PlaceBridge':
      return [id, FACTION_INDEX[move.player], move.hexA, move.hexB];
    case 'SkipBridges':
      return [id, FACTION_INDEX[move.player]];
    case 'FormTown':
      return [id, FACTION_INDEX[move.player], move.token, move.hex];
    case 'AcceptPower':
      return [id, FACTION_INDEX[move.player]];
    case 'DeclinePower':
      return [id, FACTION_INDEX[move.player]];

    case 'SpendSpades':
      return [id, FACTION_INDEX[move.player], move.hex, TERRAIN_INDEX[move.to]];
    case 'BuildOnSpadedHex':
      return [id, packPiece(move.dwelling), move.hex];
    case 'FinishSpades':
      return [id, FACTION_INDEX[move.player]];

    case 'ConvertPowerToCoin':
      return move.burnFirst
        ? [id, FACTION_INDEX[move.player], 1]
        : [id, FACTION_INDEX[move.player]];
    case 'ConvertPowerToWorker':
      return move.burnFirst
        ? [id, FACTION_INDEX[move.player], 1]
        : [id, FACTION_INDEX[move.player]];
    case 'ConvertPriestToWorker':
      return [id, FACTION_INDEX[move.player]];
    case 'ConvertWorkerToCoin':
      return [id, FACTION_INDEX[move.player]];
    case 'ConvertPowerToPriest':
      return move.burnFirst
        ? [id, FACTION_INDEX[move.player], 1]
        : [id, FACTION_INDEX[move.player]];
    case 'BurnPower':
      return [id, FACTION_INDEX[move.player]];
    case 'ConvertVictoryPointToCoin':
      return [id, FACTION_INDEX[move.player]];
    case 'ConvertCoinsToVictoryPoint':
      return [id, FACTION_INDEX[move.player]];

    case 'TakeCultStep':
      return [id, FACTION_INDEX[move.player], TRACK_INDEX[move.track]];
    case 'DeclineCultStep':
      return [id, FACTION_INDEX[move.player]];
    case 'TakeHeldPower':
      return [id, FACTION_INDEX[move.player]];
    case 'TakeTopStep':
      return [id, FACTION_INDEX[move.player], TRACK_INDEX[move.track]];
    case 'ExchangeWorkersForPriests':
      return [id, FACTION_INDEX[move.player], move.workers];
    case 'FinishPriestExchange':
      return [id, FACTION_INDEX[move.player]];
    case 'PayCultSteps':
      return [id, FACTION_INDEX[move.player], TRACK_INDEX[move.track]];
    case 'AnswerTokenOffer':
      return [id, FACTION_INDEX[move.player], move.accept ? 1 : 0];

    case 'SwapTracks':
      return [id, FACTION_INDEX[move.player], TRACK_INDEX[move.a], TRACK_INDEX[move.b]];
    case 'SpendTreasure':
      return [id, FACTION_INDEX[move.player], PIECE_KIND_INDEX[move.kind]];
    case 'AdvanceIncomeTrack':
      return [id, FACTION_INDEX[move.player]];
    case 'BonusMoveBridge':
      return [
        id,
        FACTION_INDEX[move.player],
        BONUS_SOURCE_INDEX[move.source],
        move.fromA,
        move.fromB,
        move.toA,
        move.toB,
      ];
    case 'BonusTokensToBowlThree':
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source], move.count];
    case 'BonusCoinsForTradingPosts':
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source]];
    case 'BonusFourPower':
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source]];
    case 'BonusSwapFavor':
      return [
        id,
        FACTION_INDEX[move.player],
        BONUS_SOURCE_INDEX[move.source],
        move.returnFavor,
        move.takeFavor,
      ];
    case 'BuyPowerToken':
      return [id, FACTION_INDEX[move.player]];
    case 'StoreInTreasury':
      return [id, FACTION_INDEX[move.player], move.coins, move.workers, move.priests];
    case 'ChooseForSafe':
      return [id, FACTION_INDEX[move.player], move.coins, move.workers, move.priests];
    case 'TakeStartingSteps':
      return [id, FACTION_INDEX[move.player], TRACK_INDEX[move.track]];
    case 'PlaceFreeDwelling':
      return [id, packPiece(move.dwelling), move.hex];
    case 'SkipFreeDwelling':
      return [id, FACTION_INDEX[move.player]];
    case 'ChooseChangelingTerrains':
      return [id, FACTION_INDEX[move.player], TERRAIN_INDEX[move.b], TERRAIN_INDEX[move.c]];
    case 'PlaceLava':
      return [id, FACTION_INDEX[move.player], move.hex];
    case 'LetLavaFlow':
      if (
        (move.bridgeA !== undefined && move.bridgeA !== null) ||
        (move.bridgeB !== undefined && move.bridgeB !== null)
      ) {
        return [
          id,
          FACTION_INDEX[move.player],
          move.from,
          [...move.path],
          move.bridgeA ?? null,
          move.bridgeB ?? null,
        ];
      }
      return [id, FACTION_INDEX[move.player], move.from, [...move.path]];
    case 'AdvancePyro':
      return [id, FACTION_INDEX[move.player]];
    case 'MoveRock':
      return [id, FACTION_INDEX[move.player], TERRAIN_INDEX[move.terrain]];
    case 'BonusMoveRock':
      return [
        id,
        FACTION_INDEX[move.player],
        BONUS_SOURCE_INDEX[move.source],
        TERRAIN_INDEX[move.terrain],
      ];
    case 'BonusRiverTokens':
      if (move.hexB !== undefined && move.hexB !== null) {
        return [
          id,
          FACTION_INDEX[move.player],
          BONUS_SOURCE_INDEX[move.source],
          move.hexA,
          move.hexB,
        ];
      }
      return [id, FACTION_INDEX[move.player], BONUS_SOURCE_INDEX[move.source], move.hexA];
    case 'BonusSelkiesBuild':
      return [id, packPiece(move.dwelling), BONUS_SOURCE_INDEX[move.source], move.hex];

    case 'PlaceLandscape':
      return move.side && move.side !== 'A'
        ? [id, FACTION_INDEX[move.player], move.hex, LANDSCAPE_SIDE_INDEX[move.side]]
        : [id, FACTION_INDEX[move.player], move.hex];
    case 'DeclineLandscapeBonus':
      return [id, FACTION_INDEX[move.player]];
    case 'LandscapeShapeshift':
      return [id, FACTION_INDEX[move.player], TERRAIN_INDEX[move.to]];
    case 'ChooseTownBonus':
      return [id, FACTION_INDEX[move.player], move.track === null ? null : TRACK_INDEX[move.track]];
    case 'TakeCoinInstead':
      return [id, FACTION_INDEX[move.player]];

    case 'ChoosePriest':
      return [
        id,
        FACTION_INDEX[move.player],
        move.unlock === null ? null : TERRAIN_INDEX[move.unlock],
      ];
    case 'TakeFavor':
      return [id, FACTION_INDEX[move.player], move.favor];
    case 'EndTurn':
      return [id, FACTION_INDEX[move.player]];

    case 'PlaceNeutralDwelling':
      return [id, move.hex];
    case 'RemoveNeutralDwelling':
      return [id, move.hex];
    case 'PlaceNeutralBridge':
      return [id, move.hexA, move.hexB];
    case 'RemoveNeutralBridge':
      return [id, move.hexA, move.hexB];
    case 'PlaceNeutralPriest':
      return [id, TRACK_INDEX[move.track], move.slot];
    case 'RemoveNeutralPriest':
      return [id, TRACK_INDEX[move.track], move.slot];
    case 'CalculatorGain':
      return [id, FACTION_INDEX[move.player], GAIN_KIND_INDEX[move.kind]];
    case 'TakePassTileCoin':
      return [id, move.tile];

    case 'SetMode':
      return [id, PLAY_MODE_INDEX[move.mode]];
    case 'SelectFaction':
      return [id, FACTION_INDEX[move.faction]];
    case 'CancelPriestDebt':
      return [id, FACTION_INDEX[move.player]];

    case 'EditResource':
      return [id, FACTION_INDEX[move.player], RESOURCE_INDEX[move.resource], move.delta];
    case 'EditPowerToken':
      return [id, FACTION_INDEX[move.player], move.fromBowl, move.toBowl];
    case 'EditGainPriest':
      return [id, FACTION_INDEX[move.player]];
    case 'EditSafe':
      return [id, FACTION_INDEX[move.player], move.coins, move.workers, move.priests];
    case 'EditReturnPriest':
      return [id, packPiece(move.priest)];
    case 'EditPlacePriest':
      return [id, packPiece(move.priest), TRACK_INDEX[move.track], move.slot];
    case 'EditTrack':
      return [id, FACTION_INDEX[move.player], TRACK_INDEX[move.track], move.delta];
    case 'EditFavor':
      return [id, FACTION_INDEX[move.player], move.favor, move.take ? 1 : 0];
    case 'EditLevel':
      return [id, FACTION_INDEX[move.player], LEVEL_INDEX[move.level], move.delta];
    case 'EditBridge':
      return [id, FACTION_INDEX[move.player], move.hexA, move.hexB, move.place ? 1 : 0];
    case 'EditBuilding':
      return move.terrain !== undefined && move.terrain !== null
        ? [id, packPiece(move.building), move.hex, TERRAIN_INDEX[move.terrain]]
        : [id, packPiece(move.building), move.hex];
    case 'EditLandscape':
      return move.side && move.side !== 'A'
        ? [id, FACTION_INDEX[move.player], move.hex, LANDSCAPE_SIDE_INDEX[move.side]]
        : [id, FACTION_INDEX[move.player], move.hex];
    case 'EditTerrain':
      return [id, move.hex, TERRAIN_INDEX[move.to]];
    case 'EditPlaceKey':
      return [id, FACTION_INDEX[move.player], move.token, move.hex];
    case 'EditRemoveKey':
      return [id, move.hex];
    case 'SetRound':
      return [id, move.round];
    case 'EditPassTile':
      return [id, FACTION_INDEX[move.player], move.tile];
    case 'EditPassTileCoins':
      return [id, move.tile, move.delta];
    case 'MarkPassed':
      return [id, FACTION_INDEX[move.player], move.passed ? 1 : 0];
    case 'TogglePowerAction':
      return [id, move.action];
    case 'ToggleBonusAction':
      return [
        id,
        FACTION_INDEX[move.player],
        BONUS_SOURCE_INDEX[move.bonus.source],
        BONUS_ACTION_INDEX[move.bonus.action],
      ];
    case 'EditWheel':
      return [id, FACTION_INDEX[move.player], TERRAIN_INDEX[move.terrain]];
    case 'EditHome':
      return [id, FACTION_INDEX[move.player], TERRAIN_INDEX[move.terrain]];
    case 'EditLava':
      return [id, move.hex];
    case 'EditWyrmToken':
      return [id, FACTION_INDEX[move.player], move.fromBowl, move.hex];
    case 'EditRock':
      return [id, FACTION_INDEX[move.player], TERRAIN_INDEX[move.terrain]];
    case 'FinishSetup':
      return [id];
    case 'ChooseTurnOrder':
      return [id, FACTION_INDEX[move.faction]];
    case 'UnchooseTurnOrder':
      return [id, FACTION_INDEX[move.faction]];

    case 'EditLandscapeIdea':
      return [id, FACTION_INDEX[move.player], move.idea];
    case 'AltarVolcano':
      return [id, FACTION_INDEX[move.player], move.hex];
    case 'SpendTreasureAtShrine':
      return [id, FACTION_INDEX[move.player], TRACK_INDEX[move.track]];
    case 'RecallPriest': {
      const hasTrack = move.track !== undefined && move.track !== null;
      const slot = move.slot ?? 0;
      if (!hasTrack && slot === 0) return [id, FACTION_INDEX[move.player]];
      return [id, FACTION_INDEX[move.player], hasTrack ? TRACK_INDEX[move.track!] : null, slot];
    }
    case 'TakeFromSafe':
      return [id, FACTION_INDEX[move.player], move.coins, move.workers];

    default: {
      const _exhaustive: never = move;
      throw new Error(`Unsupported move type: ${String(_exhaustive)}`);
    }
  }
}

function unpackMove(raw: unknown): Move {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('Invalid packed move.');
  }
  const type = enumAt(MOVE_TYPES, raw[0], 'move.$type');
  const f = (idx: number): Faction => enumAt(FACTION_LIST, raw[idx], `${type}.faction`);
  const t = (idx: number): Terrain => enumAt(TERRAINS, raw[idx], `${type}.terrain`);
  const tr = (idx: number): Track => enumAt(TRACKS, raw[idx], `${type}.track`);
  const src = (idx: number): BonusSource => enumAt(BONUS_SOURCES, raw[idx], `${type}.source`);
  const n = (idx: number): number => numAt(raw[idx], `${type}[${idx}]`);
  const nn = (idx: number): number | null => nullableNumAt(raw[idx], `${type}[${idx}]`);
  const b = (idx: number): boolean => Boolean(raw[idx]);

  switch (type) {
    case 'ChooseGame': {
      const game = enumAt(GAME_KINDS, raw[1], 'ChooseGame.game');
      let options: GameOptions | null = null;
      if (raw[2] === 1) {
        options = DEFAULT_GAME_OPTIONS;
      } else if (raw[2] !== undefined && raw[2] !== null) {
        options = unpackGameOptions(raw[2]);
      }
      return { $type: 'ChooseGame', game, options };
    }
    case 'ChooseMap':
      return { $type: 'ChooseMap', map: enumAt(MAP_IDS, raw[1], 'ChooseMap.map') };
    case 'ChooseCustomMap':
      return { $type: 'ChooseCustomMap', rows: strAt(raw[1], 'ChooseCustomMap.rows') };
    case 'ChooseRoundTile':
      return { $type: 'ChooseRoundTile', tile: n(1) };
    case 'ConfirmRoundTiles':
      return { $type: 'ConfirmRoundTiles' };
    case 'AddPassTile':
      return { $type: 'AddPassTile', tile: n(1) };
    case 'ConfirmPassTiles':
      return { $type: 'ConfirmPassTiles' };
    case 'AddPlayer':
      return {
        $type: 'AddPlayer',
        faction: f(1),
        landscapeIdea: raw[2] !== undefined ? n(2) : 0,
      };
    case 'ChooseStartingTerrain':
      return { $type: 'ChooseStartingTerrain', player: f(1), terrain: t(2) };
    case 'ConfirmFactions':
      return { $type: 'ConfirmFactions' };
    case 'AdjustStartingVictoryPoints':
      return { $type: 'AdjustStartingVictoryPoints', player: f(1), delta: n(2) };
    case 'StartGame':
      return { $type: 'StartGame' };
    case 'PlaceStartingDwelling':
      return { $type: 'PlaceStartingDwelling', dwelling: unpackPiece(raw[1]), hex: n(2) };
    case 'PickPassTile':
      return { $type: 'PickPassTile', player: f(1), tile: n(2) };

    case 'BuildDwelling':
      return { $type: 'BuildDwelling', dwelling: unpackPiece(raw[1]), hex: n(2) };
    case 'UpgradeBuilding':
      return {
        $type: 'UpgradeBuilding',
        building: unpackPiece(raw[1]),
        hex: n(2),
        returnBesideStronghold: b(3),
      };
    case 'TransformTerrain':
      return { $type: 'TransformTerrain', player: f(1), hex: n(2), to: t(3) };
    case 'PlacePriest':
      return { $type: 'PlacePriest', priest: unpackPiece(raw[1]), track: tr(2), slot: n(3) };
    case 'Pass':
      return {
        $type: 'Pass',
        player: f(1),
        passTile: nn(2),
        keepTile: b(3),
      };

    case 'BonusCultStep':
      return { $type: 'BonusCultStep', player: f(1), source: src(2), track: tr(3) };
    case 'BonusSpades':
      return { $type: 'BonusSpades', player: f(1), source: src(2) };
    case 'BonusBuild':
      return { $type: 'BonusBuild', player: f(1), source: src(2), hex: n(3) };
    case 'BonusTradingPost':
      return { $type: 'BonusTradingPost', player: f(1), source: src(2), hex: n(3) };
    case 'BonusDoubleAction':
      return { $type: 'BonusDoubleAction', player: f(1), source: src(2) };
    case 'BonusSandstorm':
      return { $type: 'BonusSandstorm', player: f(1), source: src(2), hex: n(3) };
    case 'BonusShapeshift':
      return {
        $type: 'BonusShapeshift',
        player: f(1),
        source: src(2),
        to: t(3),
        payWithTokens: b(4),
      };
    case 'BuildBridge':
      return { $type: 'BuildBridge', player: f(1) };
    case 'UpgradeShipping':
      return { $type: 'UpgradeShipping', player: f(1) };
    case 'UpgradeSpades':
      return { $type: 'UpgradeSpades', player: f(1) };
    case 'TakePowerAction':
      return {
        $type: 'TakePowerAction',
        player: f(1),
        action: n(2),
        payWithCoins: b(3),
      };

    case 'PlaceBridge':
      return { $type: 'PlaceBridge', player: f(1), hexA: n(2), hexB: n(3) };
    case 'SkipBridges':
      return { $type: 'SkipBridges', player: f(1) };
    case 'FormTown':
      return { $type: 'FormTown', player: f(1), token: n(2), hex: n(3) };
    case 'AcceptPower':
      return { $type: 'AcceptPower', player: f(1) };
    case 'DeclinePower':
      return { $type: 'DeclinePower', player: f(1) };

    case 'SpendSpades':
      return { $type: 'SpendSpades', player: f(1), hex: n(2), to: t(3) };
    case 'BuildOnSpadedHex':
      return { $type: 'BuildOnSpadedHex', dwelling: unpackPiece(raw[1]), hex: n(2) };
    case 'FinishSpades':
      return { $type: 'FinishSpades', player: f(1) };

    case 'ConvertPowerToCoin':
      return { $type: 'ConvertPowerToCoin', player: f(1), burnFirst: b(2) };
    case 'ConvertPowerToWorker':
      return { $type: 'ConvertPowerToWorker', player: f(1), burnFirst: b(2) };
    case 'ConvertPriestToWorker':
      return { $type: 'ConvertPriestToWorker', player: f(1) };
    case 'ConvertWorkerToCoin':
      return { $type: 'ConvertWorkerToCoin', player: f(1) };
    case 'ConvertPowerToPriest':
      return { $type: 'ConvertPowerToPriest', player: f(1), burnFirst: b(2) };
    case 'BurnPower':
      return { $type: 'BurnPower', player: f(1) };
    case 'ConvertVictoryPointToCoin':
      return { $type: 'ConvertVictoryPointToCoin', player: f(1) };
    case 'ConvertCoinsToVictoryPoint':
      return { $type: 'ConvertCoinsToVictoryPoint', player: f(1) };

    case 'TakeCultStep':
      return { $type: 'TakeCultStep', player: f(1), track: tr(2) };
    case 'DeclineCultStep':
      return { $type: 'DeclineCultStep', player: f(1) };
    case 'TakeHeldPower':
      return { $type: 'TakeHeldPower', player: f(1) };
    case 'TakeTopStep':
      return { $type: 'TakeTopStep', player: f(1), track: tr(2) };
    case 'ExchangeWorkersForPriests':
      return { $type: 'ExchangeWorkersForPriests', player: f(1), workers: n(2) };
    case 'FinishPriestExchange':
      return { $type: 'FinishPriestExchange', player: f(1) };
    case 'PayCultSteps':
      return { $type: 'PayCultSteps', player: f(1), track: tr(2) };
    case 'AnswerTokenOffer':
      return { $type: 'AnswerTokenOffer', player: f(1), accept: b(2) };

    case 'SwapTracks':
      return { $type: 'SwapTracks', player: f(1), a: tr(2), b: tr(3) };
    case 'SpendTreasure':
      return {
        $type: 'SpendTreasure',
        player: f(1),
        kind: enumAt(PIECE_KINDS, raw[2], 'SpendTreasure.kind'),
      };
    case 'AdvanceIncomeTrack':
      return { $type: 'AdvanceIncomeTrack', player: f(1) };
    case 'BonusMoveBridge':
      return {
        $type: 'BonusMoveBridge',
        player: f(1),
        source: src(2),
        fromA: n(3),
        fromB: n(4),
        toA: n(5),
        toB: n(6),
      };
    case 'BonusTokensToBowlThree':
      return { $type: 'BonusTokensToBowlThree', player: f(1), source: src(2), count: n(3) };
    case 'BonusCoinsForTradingPosts':
      return { $type: 'BonusCoinsForTradingPosts', player: f(1), source: src(2) };
    case 'BonusFourPower':
      return { $type: 'BonusFourPower', player: f(1), source: src(2) };
    case 'BonusSwapFavor':
      return {
        $type: 'BonusSwapFavor',
        player: f(1),
        source: src(2),
        returnFavor: n(3),
        takeFavor: n(4),
      };
    case 'BuyPowerToken':
      return { $type: 'BuyPowerToken', player: f(1) };
    case 'StoreInTreasury':
      return {
        $type: 'StoreInTreasury',
        player: f(1),
        coins: n(2),
        workers: n(3),
        priests: n(4),
      };
    case 'ChooseForSafe':
      return {
        $type: 'ChooseForSafe',
        player: f(1),
        coins: n(2),
        workers: n(3),
        priests: n(4),
      };
    case 'TakeStartingSteps':
      return { $type: 'TakeStartingSteps', player: f(1), track: tr(2) };
    case 'PlaceFreeDwelling':
      return { $type: 'PlaceFreeDwelling', dwelling: unpackPiece(raw[1]), hex: n(2) };
    case 'SkipFreeDwelling':
      return { $type: 'SkipFreeDwelling', player: f(1) };
    case 'ChooseChangelingTerrains':
      return { $type: 'ChooseChangelingTerrains', player: f(1), b: t(2), c: t(3) };
    case 'PlaceLava':
      return { $type: 'PlaceLava', player: f(1), hex: n(2) };
    case 'LetLavaFlow':
      return {
        $type: 'LetLavaFlow',
        player: f(1),
        from: n(2),
        path: numArrayAt(raw[3], 'LetLavaFlow.path'),
        bridgeA: nn(4),
        bridgeB: nn(5),
      };
    case 'AdvancePyro':
      return { $type: 'AdvancePyro', player: f(1) };
    case 'MoveRock':
      return { $type: 'MoveRock', player: f(1), terrain: t(2) };
    case 'BonusMoveRock':
      return { $type: 'BonusMoveRock', player: f(1), source: src(2), terrain: t(3) };
    case 'BonusRiverTokens':
      return {
        $type: 'BonusRiverTokens',
        player: f(1),
        source: src(2),
        hexA: nn(3),
        hexB: nn(4),
      };
    case 'BonusSelkiesBuild':
      return {
        $type: 'BonusSelkiesBuild',
        dwelling: unpackPiece(raw[1]),
        source: src(2),
        hex: n(3),
      };

    case 'PlaceLandscape':
      return {
        $type: 'PlaceLandscape',
        player: f(1),
        hex: n(2),
        side: raw[3] !== undefined ? enumAt(LANDSCAPE_SIDES, raw[3], 'PlaceLandscape.side') : 'A',
      };
    case 'DeclineLandscapeBonus':
      return { $type: 'DeclineLandscapeBonus', player: f(1) };
    case 'LandscapeShapeshift':
      return { $type: 'LandscapeShapeshift', player: f(1), to: t(2) };
    case 'ChooseTownBonus':
      return {
        $type: 'ChooseTownBonus',
        player: f(1),
        track: raw[2] === null || raw[2] === undefined ? null : tr(2),
      };
    case 'TakeCoinInstead':
      return { $type: 'TakeCoinInstead', player: f(1) };

    case 'ChoosePriest':
      return {
        $type: 'ChoosePriest',
        player: f(1),
        unlock: raw[2] === null || raw[2] === undefined ? null : t(2),
      };
    case 'TakeFavor':
      return { $type: 'TakeFavor', player: f(1), favor: n(2) };
    case 'EndTurn':
      return { $type: 'EndTurn', player: f(1) };

    case 'PlaceNeutralDwelling':
      return { $type: 'PlaceNeutralDwelling', hex: n(1) };
    case 'RemoveNeutralDwelling':
      return { $type: 'RemoveNeutralDwelling', hex: n(1) };
    case 'PlaceNeutralBridge':
      return { $type: 'PlaceNeutralBridge', hexA: n(1), hexB: n(2) };
    case 'RemoveNeutralBridge':
      return { $type: 'RemoveNeutralBridge', hexA: n(1), hexB: n(2) };
    case 'PlaceNeutralPriest':
      return { $type: 'PlaceNeutralPriest', track: tr(1), slot: n(2) };
    case 'RemoveNeutralPriest':
      return { $type: 'RemoveNeutralPriest', track: tr(1), slot: n(2) };
    case 'CalculatorGain':
      return {
        $type: 'CalculatorGain',
        player: f(1),
        kind: enumAt(GAIN_KINDS, raw[2], 'CalculatorGain.kind'),
      };
    case 'TakePassTileCoin':
      return { $type: 'TakePassTileCoin', tile: n(1) };

    case 'SetMode':
      return { $type: 'SetMode', mode: enumAt(PLAY_MODES, raw[1], 'SetMode.mode') };
    case 'SelectFaction':
      return { $type: 'SelectFaction', faction: f(1) };
    case 'CancelPriestDebt':
      return { $type: 'CancelPriestDebt', player: f(1) };

    case 'EditResource':
      return {
        $type: 'EditResource',
        player: f(1),
        resource: enumAt(RESOURCES, raw[2], 'EditResource.resource'),
        delta: n(3),
      };
    case 'EditPowerToken':
      return { $type: 'EditPowerToken', player: f(1), fromBowl: nn(2), toBowl: nn(3) };
    case 'EditGainPriest':
      return { $type: 'EditGainPriest', player: f(1) };
    case 'EditSafe':
      return {
        $type: 'EditSafe',
        player: f(1),
        coins: n(2),
        workers: n(3),
        priests: n(4),
      };
    case 'EditReturnPriest':
      return { $type: 'EditReturnPriest', priest: unpackPiece(raw[1]) };
    case 'EditPlacePriest':
      return {
        $type: 'EditPlacePriest',
        priest: unpackPiece(raw[1]),
        track: tr(2),
        slot: n(3),
      };
    case 'EditTrack':
      return { $type: 'EditTrack', player: f(1), track: tr(2), delta: n(3) };
    case 'EditFavor':
      return { $type: 'EditFavor', player: f(1), favor: n(2), take: b(3) };
    case 'EditLevel':
      return {
        $type: 'EditLevel',
        player: f(1),
        level: enumAt(LEVELS, raw[2], 'EditLevel.level'),
        delta: n(3),
      };
    case 'EditBridge':
      return {
        $type: 'EditBridge',
        player: f(1),
        hexA: n(2),
        hexB: n(3),
        place: b(4),
      };
    case 'EditBuilding':
      return {
        $type: 'EditBuilding',
        building: unpackPiece(raw[1]),
        hex: nn(2),
        terrain: raw[3] === null || raw[3] === undefined ? null : t(3),
      };
    case 'EditLandscape':
      return {
        $type: 'EditLandscape',
        player: f(1),
        hex: nn(2),
        side: raw[3] !== undefined ? enumAt(LANDSCAPE_SIDES, raw[3], 'EditLandscape.side') : 'A',
      };
    case 'EditTerrain':
      return { $type: 'EditTerrain', hex: n(1), to: t(2) };
    case 'EditPlaceKey':
      return { $type: 'EditPlaceKey', player: f(1), token: n(2), hex: n(3) };
    case 'EditRemoveKey':
      return { $type: 'EditRemoveKey', hex: n(1) };
    case 'SetRound':
      return { $type: 'SetRound', round: n(1) };
    case 'EditPassTile':
      return { $type: 'EditPassTile', player: f(1), tile: n(2) };
    case 'EditPassTileCoins':
      return { $type: 'EditPassTileCoins', tile: n(1), delta: n(2) };
    case 'MarkPassed':
      return { $type: 'MarkPassed', player: f(1), passed: b(2) };
    case 'TogglePowerAction':
      return { $type: 'TogglePowerAction', action: n(1) };
    case 'ToggleBonusAction': {
      const bonus: BonusActionId = {
        source: src(2),
        action: enumAt(BONUS_ACTIONS, raw[3], 'ToggleBonusAction.bonus.action'),
      };
      return { $type: 'ToggleBonusAction', player: f(1), bonus };
    }
    case 'EditWheel':
      return { $type: 'EditWheel', player: f(1), terrain: t(2) };
    case 'EditHome':
      return { $type: 'EditHome', player: f(1), terrain: t(2) };
    case 'EditLava':
      return { $type: 'EditLava', hex: n(1) };
    case 'EditWyrmToken':
      return { $type: 'EditWyrmToken', player: f(1), fromBowl: n(2), hex: n(3) };
    case 'EditRock':
      return { $type: 'EditRock', player: f(1), terrain: t(2) };
    case 'FinishSetup':
      return { $type: 'FinishSetup' };
    case 'ChooseTurnOrder':
      return { $type: 'ChooseTurnOrder', faction: f(1) };
    case 'UnchooseTurnOrder':
      return { $type: 'UnchooseTurnOrder', faction: f(1) };

    case 'EditLandscapeIdea':
      return { $type: 'EditLandscapeIdea', player: f(1), idea: n(2) };
    case 'AltarVolcano':
      return { $type: 'AltarVolcano', player: f(1), hex: n(2) };
    case 'SpendTreasureAtShrine':
      return { $type: 'SpendTreasureAtShrine', player: f(1), track: tr(2) };
    case 'RecallPriest':
      return {
        $type: 'RecallPriest',
        player: f(1),
        track: raw[2] === null || raw[2] === undefined ? null : tr(2),
        slot: raw[3] !== undefined ? n(3) : 0,
      };
    case 'TakeFromSafe':
      return { $type: 'TakeFromSafe', player: f(1), coins: n(2), workers: n(3) };

    default: {
      const _exhaustive: never = type;
      throw new Error(`Unsupported move type: ${String(_exhaustive)}`);
    }
  }
}

// ---------- Compact position move-list encoding ----------
// Most positions contain a single move (encoded directly as `PackedMove`, where element 0 is a
// number). Merged positions with != 1 moves are encoded as `[PackedMove, ...]` (element 0 is an
// array, or `[]` for 0 moves).

type PackedMoveList = PackedMove | readonly PackedMove[];

function packMoveList(moves: readonly Move[]): PackedMoveList {
  if (moves.length === 1) {
    return packMove(moves[0]!);
  }
  return moves.map((move) => packMove(move));
}

function unpackMoveList(raw: unknown): Move[] {
  if (!Array.isArray(raw)) {
    throw new Error('Invalid packed move list.');
  }
  if (raw.length === 0) {
    return [];
  }
  if (typeof raw[0] === 'number') {
    return [unpackMove(raw)];
  }
  return raw.map((item) => unpackMove(item));
}

// ---------- HistoryData active-line & tree payloads ----------

// Wire payload (JSON before deflate-raw):
// - Linear (active line only):
//   { t: 0, m: PackedMoveList[], c?: number, g?: 1, b?: [posIdx, name][], u?: Record<string, number> }
// - Full tree (with alternate branches):
//   { t: 1, p: [parentIdx, PackedMoveList][], n?: [posIdx, nextIdx][], c?: number, g?: number, b?: [posIdx, name][], u?: Record<string, number> }

interface LinearSharePayload {
  readonly t: 0;
  readonly m: readonly PackedMoveList[];
  readonly c?: number;
  readonly g?: 1;
  readonly b?: readonly [number, string][];
  readonly u?: Readonly<Record<string, number>>;
}

interface TreeSharePayload {
  readonly t: 1;
  readonly p: readonly [number, PackedMoveList][];
  readonly n?: readonly [number, number][];
  readonly c?: number;
  readonly g?: number;
  readonly b?: readonly [number, string][];
  readonly u?: Readonly<Record<string, number>>;
}

function extractActiveLine(data: HistoryData): {
  readonly line: PositionData[];
  readonly cursorIndex: number;
  readonly isGameLine: boolean;
} {
  const byId = new Map<number, PositionData>();
  const childrenById = new Map<number, PositionData[]>();
  for (const pos of data.positions) {
    byId.set(pos.id, pos);
    if (pos.parent !== null) {
      let list = childrenById.get(pos.parent);
      if (!list) {
        list = [];
        childrenById.set(pos.parent, list);
      }
      list.push(pos);
    }
  }

  const gameLineIds = new Set<number>();
  for (let id: number | null = data.gameEnd; id !== null;) {
    if (gameLineIds.has(id)) break;
    const pos = byId.get(id);
    if (!pos) break;
    gameLineIds.add(id);
    id = pos.parent;
  }

  const nextOf = (id: number): PositionData | null => {
    if (gameLineIds.has(id)) {
      const children = childrenById.get(id);
      if (children) {
        const onGameLine = children.find((child) => gameLineIds.has(child.id));
        if (onGameLine) return onGameLine;
      }
    }
    const pos = byId.get(id);
    if (!pos || pos.next === null) return null;
    return byId.get(pos.next) ?? null;
  };

  const prefix: PositionData[] = [];
  const seen = new Set<number>();
  for (let id: number | null = data.current; id !== null;) {
    if (seen.has(id)) break;
    const pos = byId.get(id);
    if (!pos) break;
    seen.add(id);
    prefix.push(pos);
    id = pos.parent;
  }
  prefix.reverse();

  if (prefix.length === 0) {
    const root = data.positions.find((pos) => pos.parent === null) ?? data.positions[0];
    if (root) {
      prefix.push(root);
      seen.add(root.id);
    }
  }

  const cursorIndex = Math.max(0, prefix.length - 1);
  const line = [...prefix];

  let tail = line[line.length - 1] ?? null;
  while (tail !== null) {
    const next = nextOf(tail.id);
    if (!next || seen.has(next.id)) break;
    seen.add(next.id);
    line.push(next);
    tail = next;
  }

  const last = line[line.length - 1];
  const isGameLine = data.gameEnd !== null && last !== undefined && last.id === data.gameEnd;

  return { line, cursorIndex, isGameLine };
}

function buildLinearPayload(data: HistoryData): {
  readonly payload: LinearSharePayload;
  readonly moveCount: number;
} {
  const { line, cursorIndex, isGameLine } = extractActiveLine(data);
  const packedMoves: PackedMoveList[] = [];
  const bookmarks: [number, string][] = [];
  let moveCount = 0;

  for (let i = 0; i < line.length; i++) {
    const pos = line[i]!;
    if (i > 0) {
      packedMoves.push(packMoveList(pos.moves));
      moveCount += pos.moves.length;
      if (pos.bookmark !== null) {
        bookmarks.push([i, pos.bookmark]);
      }
    } else if (pos.bookmark !== null && pos.bookmark !== SESSION_START) {
      bookmarks.push([0, pos.bookmark]);
    }
  }

  const hasUsed = Object.keys(data.used).length > 0;
  const payload: LinearSharePayload = {
    t: 0,
    m: packedMoves,
    ...(cursorIndex !== line.length - 1 ? { c: cursorIndex } : {}),
    ...(isGameLine ? { g: 1 } : {}),
    ...(bookmarks.length > 0 ? { b: bookmarks } : {}),
    ...(hasUsed ? { u: data.used } : {}),
  };

  return { payload, moveCount };
}

function buildTreePayload(data: HistoryData): {
  readonly payload: TreeSharePayload;
  readonly moveCount: number;
} {
  // Sort positions so parent always precedes child (History IDs are monotonic).
  const sorted = [...data.positions].sort((a, b) => a.id - b.id);
  const idToIdx = new Map<number, number>();
  for (let i = 0; i < sorted.length; i++) {
    idToIdx.set(sorted[i]!.id, i);
  }

  const entries: [number, PackedMoveList][] = [];
  const bookmarks: [number, string][] = [];
  const parentIndices: (number | null)[] = [null];
  let moveCount = 0;

  for (let i = 0; i < sorted.length; i++) {
    const pos = sorted[i]!;
    if (i === 0) {
      if (pos.bookmark !== null && pos.bookmark !== SESSION_START) {
        bookmarks.push([0, pos.bookmark]);
      }
      continue;
    }
    const parentIdx = pos.parent !== null ? (idToIdx.get(pos.parent) ?? 0) : 0;
    parentIndices.push(parentIdx);
    entries.push([parentIdx, packMoveList(pos.moves)]);
    moveCount += pos.moves.length;
    if (pos.bookmark !== null) {
      bookmarks.push([i, pos.bookmark]);
    }
  }

  // Only store `next` pointers that differ from the default `(i + 1 if parent[i+1] === i else null)`.
  const nextOverrides: [number, number][] = [];
  for (let i = 0; i < sorted.length; i++) {
    const pos = sorted[i]!;
    const actualNext = pos.next !== null ? (idToIdx.get(pos.next) ?? null) : null;
    const defaultNext = i + 1 < sorted.length && parentIndices[i + 1] === i ? i + 1 : null;
    if (actualNext !== defaultNext) {
      nextOverrides.push([i, actualNext ?? -1]);
    }
  }

  const currentIdx = idToIdx.get(data.current) ?? 0;
  const gameEndIdx = data.gameEnd !== null ? (idToIdx.get(data.gameEnd) ?? null) : null;
  const hasUsed = Object.keys(data.used).length > 0;

  const payload: TreeSharePayload = {
    t: 1,
    p: entries,
    ...(nextOverrides.length > 0 ? { n: nextOverrides } : {}),
    ...(currentIdx !== sorted.length - 1 ? { c: currentIdx } : {}),
    ...(gameEndIdx !== null ? { g: gameEndIdx } : {}),
    ...(bookmarks.length > 0 ? { b: bookmarks } : {}),
    ...(hasUsed ? { u: data.used } : {}),
  };

  return { payload, moveCount };
}

function parseBookmarks(raw: unknown): Map<number, string> {
  const map = new Map<number, string>();
  if (raw === undefined || raw === null) return map;
  if (!Array.isArray(raw)) {
    throw new Error('Invalid bookmark list.');
  }
  for (const item of raw) {
    if (!Array.isArray(item) || item.length !== 2) {
      throw new Error('Invalid bookmark entry.');
    }
    const idx = numAt(item[0], 'bookmark.position');
    const name = strAt(item[1], 'bookmark.name');
    map.set(idx, name);
  }
  return map;
}

function parseUsed(raw: unknown): Record<string, number> {
  const used: Record<string, number> = {};
  if (raw === undefined || raw === null) return used;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid used map.');
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    used[key] = numAt(value, `used.${key}`);
  }
  return used;
}

function unpackPayload(raw: unknown): HistoryData {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Invalid share payload.');
  }
  const obj = raw as Record<string, unknown>;
  const mode = obj.t;
  const bookmarks = parseBookmarks(obj.b);
  const used = parseUsed(obj.u);

  if (mode === 0) {
    if (!Array.isArray(obj.m)) {
      throw new Error('Invalid linear move list.');
    }
    const totalPositions = obj.m.length + 1;
    const positions: PositionData[] = [
      {
        id: 0,
        parent: null,
        moves: [],
        bookmark: bookmarks.get(0) ?? SESSION_START,
        next: totalPositions > 1 ? 1 : null,
      },
    ];
    for (let i = 0; i < obj.m.length; i++) {
      const id = i + 1;
      positions.push({
        id,
        parent: i,
        moves: unpackMoveList(obj.m[i]),
        bookmark: bookmarks.get(id) ?? null,
        next: id + 1 < totalPositions ? id + 1 : null,
      });
    }
    const current = obj.c !== undefined ? numAt(obj.c, 'current') : totalPositions - 1;
    if (current < 0 || current >= totalPositions) {
      throw new Error('Invalid current cursor.');
    }
    const gameEnd = obj.g === 1 ? totalPositions - 1 : null;
    return { positions, current, gameEnd, used };
  }

  if (mode === 1) {
    if (!Array.isArray(obj.p)) {
      throw new Error('Invalid tree position list.');
    }
    const totalPositions = obj.p.length + 1;
    const parentIndices: (number | null)[] = [null];
    const moveLists: Move[][] = [[]];

    for (let i = 0; i < obj.p.length; i++) {
      const entry = obj.p[i];
      if (!Array.isArray(entry) || entry.length !== 2) {
        throw new Error(`Invalid tree position entry at ${i}.`);
      }
      const parentIdx = numAt(entry[0], `position[${i + 1}].parent`);
      if (parentIdx < 0 || parentIdx >= i + 1) {
        throw new Error(`Invalid parent index at position ${i + 1}.`);
      }
      parentIndices.push(parentIdx);
      moveLists.push(unpackMoveList(entry[1]));
    }

    const nextOverrides = new Map<number, number | null>();
    if (obj.n !== undefined && obj.n !== null) {
      if (!Array.isArray(obj.n)) {
        throw new Error('Invalid next pointer overrides.');
      }
      for (const pair of obj.n) {
        if (!Array.isArray(pair) || pair.length !== 2) {
          throw new Error('Invalid next pointer entry.');
        }
        const posIdx = numAt(pair[0], 'next.pos');
        const nextIdx = numAt(pair[1], 'next.target');
        nextOverrides.set(posIdx, nextIdx < 0 ? null : nextIdx);
      }
    }

    const positions: PositionData[] = [];
    for (let i = 0; i < totalPositions; i++) {
      const defaultNext = i + 1 < totalPositions && parentIndices[i + 1] === i ? i + 1 : null;
      const next = nextOverrides.has(i) ? (nextOverrides.get(i) ?? null) : defaultNext;
      positions.push({
        id: i,
        parent: parentIndices[i]!,
        moves: moveLists[i]!,
        bookmark: i === 0 ? (bookmarks.get(0) ?? SESSION_START) : (bookmarks.get(i) ?? null),
        next,
      });
    }

    const current = obj.c !== undefined ? numAt(obj.c, 'current') : totalPositions - 1;
    if (current < 0 || current >= totalPositions) {
      throw new Error('Invalid current cursor.');
    }
    const gameEnd = obj.g !== undefined && obj.g !== null ? numAt(obj.g, 'gameEnd') : null;
    if (gameEnd !== null && (gameEnd < 0 || gameEnd >= totalPositions)) {
      throw new Error('Invalid gameEnd index.');
    }
    return { positions, current, gameEnd, used };
  }

  throw new Error(`Unsupported share payload mode: ${String(mode)}`);
}

// ---------- Native deflate-raw + Base64url helpers ----------

async function transformBytes(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const writePromise = writer
    .write(input as BufferSource)
    .then(() => writer.close())
    .catch((err: unknown) => {
      throw err;
    });

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } catch (readError) {
    void writePromise.catch(() => {});
    throw readError;
  } finally {
    reader.releaseLock();
  }

  await writePromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('CompressionStream is not supported in this environment.');
  }
  return transformBytes(bytes, new CompressionStream('deflate-raw'));
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported in this environment.');
  }
  return transformBytes(bytes, new DecompressionStream('deflate-raw'));
}

function bytesToBase64Url(bytes: Uint8Array): string {
  const CHUNK_SIZE = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

function base64UrlToBytes(encoded: string): Uint8Array {
  if (encoded.length === 0 || !BASE64URL_PATTERN.test(encoded)) {
    throw new Error('Invalid base64url payload.');
  }
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  if (mod === 1) {
    throw new Error('Truncated base64url payload.');
  }
  const base64 = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// ---------- Public API ----------

export function hasAlternateBranches(data: HistoryData): boolean {
  const childCounts = new Map<number, number>();
  for (const pos of data.positions) {
    if (pos.parent !== null) {
      const count = (childCounts.get(pos.parent) ?? 0) + 1;
      if (count > 1) return true;
      childCounts.set(pos.parent, count);
    }
  }
  return false;
}

export function buildShareUrl(hash: string, loc?: LocationLike): string {
  const normalizedHash = hash.startsWith('#') ? hash : `${SHARE_HASH_PREFIX}${hash}`;
  if (loc) {
    return `${loc.origin}${loc.pathname}${normalizedHash}`;
  }
  if (typeof window !== 'undefined' && window.location) {
    return `${window.location.origin}${window.location.pathname}${normalizedHash}`;
  }
  return normalizedHash;
}

export async function encodeShareHash(
  data: HistoryData,
  options: ShareEncodeOptions = {},
): Promise<ShareEncodeResult> {
  const includeBranches = options.includeBranches === true && hasAlternateBranches(data);
  const { payload, moveCount } = includeBranches
    ? buildTreePayload(data)
    : buildLinearPayload(data);

  const json = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(json);
  const compressed = await deflateRaw(rawBytes);
  const encoded = bytesToBase64Url(compressed);
  const hash = `${SHARE_HASH_PREFIX}${SHARE_FORMAT_VERSION}.${encoded}`;

  return {
    hash,
    length: hash.length,
    rawBytes: rawBytes.byteLength,
    compressedBytes: compressed.byteLength,
    moveCount,
    includesBranches: includeBranches,
  };
}

export async function decodeShareHash(hash: string): Promise<ShareDecodeResult> {
  try {
    const trimmed = hash.trim();
    if (!trimmed.startsWith(SHARE_HASH_PREFIX)) {
      return {
        ok: false,
        historyData: null,
        error: 'Share link is missing the #g= prefix.',
      };
    }

    const body = trimmed.slice(SHARE_HASH_PREFIX.length);
    const dotIndex = body.indexOf('.');
    if (dotIndex <= 0) {
      return {
        ok: false,
        historyData: null,
        error: 'Share link is missing a valid format version.',
      };
    }

    const version = body.slice(0, dotIndex);
    if (version !== SHARE_FORMAT_VERSION) {
      return {
        ok: false,
        historyData: null,
        error: `Unsupported share link version "${version}".`,
      };
    }

    const encoded = body.slice(dotIndex + 1);
    if (encoded.length === 0) {
      return {
        ok: false,
        historyData: null,
        error: 'Share link payload is empty.',
      };
    }

    const compressed = base64UrlToBytes(encoded);
    const decompressed = await inflateRaw(compressed);
    const json = new TextDecoder().decode(decompressed);
    const parsed: unknown = JSON.parse(json);
    const historyData = unpackPayload(parsed);

    return {
      ok: true,
      historyData,
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      historyData: null,
      error: `Could not decode shared game link: ${message}`,
    };
  }
}
