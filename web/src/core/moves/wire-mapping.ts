import type { BonusAction, BonusActionId, BonusSource, PlayerColor } from '../data/enums';
import { createGameOptions, type GameOptions } from '../state/game-options';
import type { Piece } from '../state/piece';
import type { PowerSource } from './game-events';
import { MOVE_TYPES, type Move, type MoveType } from './moves';

// Complete bidirectional wire-format mappings between TypeScript (American spelling, camelCase)
// and C# `.tmcalc` / `.tmmap` JSON (British spelling where C# uses it, PascalCase).
//
// Used by `record/save-game.ts` to guarantee 100% lossless round-trip compatibility with
// Godot desktop `.tmcalc` save files.

// ---------- Move `$type` name overrides (only those that differ between TS and C#) ----------

export const TS_TO_WIRE_MOVE_TYPE: Readonly<Partial<Record<MoveType, string>>> = Object.freeze({
  TakeFavor: 'TakeFavour',
  EditFavor: 'EditFavour',
  BonusSwapFavor: 'BonusSwapFavour',
});

export const WIRE_TO_TS_MOVE_TYPE: Readonly<Record<string, MoveType>> = Object.freeze({
  TakeFavour: 'TakeFavor',
  EditFavour: 'EditFavor',
  BonusSwapFavour: 'BonusSwapFavor',
});

// ---------- Per-move field overrides (beyond standard camelCase <-> PascalCase) ----------

export const TS_TO_WIRE_MOVE_FIELDS: Readonly<
  Partial<Record<MoveType, Readonly<Record<string, string>>>>
> = Object.freeze({
  TakeFavor: Object.freeze({ favor: 'Favour' }),
  EditFavor: Object.freeze({ favor: 'Favour' }),
  BonusSwapFavor: Object.freeze({ returnFavor: 'Return', takeFavor: 'Take' }),
});

export const WIRE_TO_TS_MOVE_FIELDS: Readonly<
  Partial<Record<MoveType, Readonly<Record<string, string>>>>
> = Object.freeze({
  TakeFavor: Object.freeze({ Favour: 'favor' }),
  EditFavor: Object.freeze({ Favour: 'favor' }),
  BonusSwapFavor: Object.freeze({ Return: 'returnFavor', Take: 'takeFavor' }),
});

// ---------- Enum value overrides (American TS <-> British C#) ----------

export const TS_TO_WIRE_BONUS_SOURCE: Readonly<Record<BonusSource, string>> = Object.freeze({
  Stronghold: 'Stronghold',
  PassTile: 'PassTile',
  Favor: 'Favour',
});

export const WIRE_TO_TS_BONUS_SOURCE: Readonly<Record<string, BonusSource>> = Object.freeze({
  Stronghold: 'Stronghold',
  PassTile: 'PassTile',
  Favour: 'Favor',
  Favor: 'Favor',
});

export const TS_TO_WIRE_BONUS_ACTION: Readonly<Partial<Record<BonusAction, string>>> =
  Object.freeze({
    SwapFavor: 'SwapFavour',
  });

export const WIRE_TO_TS_BONUS_ACTION: Readonly<Record<string, BonusAction>> = Object.freeze({
  SwapFavour: 'SwapFavor',
});

export const TS_TO_WIRE_PLAYER_COLOR: Readonly<Partial<Record<PlayerColor, string>>> =
  Object.freeze({
    Gray: 'Grey',
  });

export const WIRE_TO_TS_PLAYER_COLOR: Readonly<Record<string, PlayerColor>> = Object.freeze({
  Grey: 'Gray',
});

export const TS_TO_WIRE_LANDSCAPE_OFFER_NAME: Readonly<Record<string, string>> = Object.freeze({
  CovenantFavor: 'CovenantFavour',
});

export const WIRE_TO_TS_LANDSCAPE_OFFER_NAME: Readonly<Record<string, string>> = Object.freeze({
  CovenantFavour: 'CovenantFavor',
});

export const TS_TO_WIRE_POWER_SOURCE: Readonly<Partial<Record<PowerSource, string>>> =
  Object.freeze({
    NeighboringBuild: 'NeighbouringBuild',
  });

export const WIRE_TO_TS_POWER_SOURCE: Readonly<Record<string, PowerSource>> = Object.freeze({
  NeighbouringBuild: 'NeighboringBuild',
});

export const TS_TO_WIRE_POINTS_AREA_KIND: Readonly<Record<string, string>> = Object.freeze({
  Favor: 'Favour',
});

export const WIRE_TO_TS_POINTS_AREA_KIND: Readonly<Record<string, string>> = Object.freeze({
  Favour: 'Favor',
});

// ---------- Case conversion helpers ----------

export function toPascalCase(key: string): string {
  return key.length === 0 ? key : key[0]!.toUpperCase() + key.slice(1);
}

export function toCamelCase(key: string): string {
  return key.length === 0 ? key : key[0]!.toLowerCase() + key.slice(1);
}

const KNOWN_MOVE_TYPES = new Set<string>(MOVE_TYPES);

export function moveTypeToWire(tsType: MoveType): string {
  return TS_TO_WIRE_MOVE_TYPE[tsType] ?? tsType;
}

export function moveTypeFromWire(wireType: string): MoveType {
  const mapped = WIRE_TO_TS_MOVE_TYPE[wireType] ?? wireType;
  if (!KNOWN_MOVE_TYPES.has(mapped)) {
    throw new Error(`Unknown move "${wireType}".`);
  }
  return mapped as MoveType;
}

// ---------- Nested struct wire converters ----------

function pieceToWire(piece: Piece): Record<string, unknown> {
  return {
    Owner: piece.owner,
    Kind: piece.kind,
    Number: piece.number,
  };
}

function pieceFromWire(raw: Record<string, unknown>): Piece {
  return {
    owner: raw.Owner as Piece['owner'],
    kind: raw.Kind as Piece['kind'],
    number: raw.Number as number,
  };
}

function bonusActionIdToWire(bonus: BonusActionId): Record<string, unknown> {
  return {
    Source: TS_TO_WIRE_BONUS_SOURCE[bonus.source],
    Action: TS_TO_WIRE_BONUS_ACTION[bonus.action] ?? bonus.action,
  };
}

function bonusActionIdFromWire(raw: Record<string, unknown>): BonusActionId {
  const wireSource = String(raw.Source);
  const wireAction = String(raw.Action);
  return {
    source: WIRE_TO_TS_BONUS_SOURCE[wireSource] ?? (wireSource as BonusSource),
    action: WIRE_TO_TS_BONUS_ACTION[wireAction] ?? (wireAction as BonusAction),
  };
}

export function gameOptionsToWire(options: GameOptions): Record<string, unknown> {
  return {
    VariableTurnOrder: options.variableTurnOrder,
    MiniExpansion: options.miniExpansion,
    FireAndIce: options.fireAndIce,
    FinalScoring: options.finalScoring,
    StartingMode: options.startingMode,
    SetUpInProgress: options.setUpInProgress,
    Calculator: options.calculator,
    Landscapes: options.landscapes,
    FanFactions: options.fanFactions,
    CalculatorStrict: options.calculatorStrict,
    LandscapeSet: options.landscapeSet,
    FanFactionLandscapes: options.fanFactionLandscapes,
  };
}

export function gameOptionsFromWire(raw: Record<string, unknown>): GameOptions {
  return createGameOptions({
    ...(raw.VariableTurnOrder !== undefined && {
      variableTurnOrder: raw.VariableTurnOrder as boolean,
    }),
    ...(raw.MiniExpansion !== undefined && { miniExpansion: raw.MiniExpansion as boolean }),
    ...(raw.FireAndIce !== undefined && { fireAndIce: raw.FireAndIce as boolean }),
    ...(raw.FinalScoring !== undefined && {
      finalScoring: raw.FinalScoring as GameOptions['finalScoring'],
    }),
    ...(raw.StartingMode !== undefined && {
      startingMode: raw.StartingMode as GameOptions['startingMode'],
    }),
    ...(raw.SetUpInProgress !== undefined && {
      setUpInProgress: raw.SetUpInProgress as boolean,
    }),
    ...(raw.Calculator !== undefined && { calculator: raw.Calculator as boolean }),
    ...(raw.Landscapes !== undefined && { landscapes: raw.Landscapes as boolean }),
    ...(raw.FanFactions !== undefined && { fanFactions: raw.FanFactions as boolean }),
    ...(raw.CalculatorStrict !== undefined && {
      calculatorStrict: raw.CalculatorStrict as boolean,
    }),
    ...(raw.LandscapeSet !== undefined && {
      landscapeSet: raw.LandscapeSet as GameOptions['landscapeSet'],
    }),
    ...(raw.FanFactionLandscapes !== undefined && {
      fanFactionLandscapes: raw.FanFactionLandscapes as boolean,
    }),
  });
}

// Default field values emitted by C# System.Text.Json for moves with optional parameters.
const MOVE_FIELD_DEFAULTS: Readonly<Partial<Record<MoveType, Readonly<Record<string, unknown>>>>> =
  Object.freeze({
    ChooseGame: Object.freeze({ options: null }),
    AddPlayer: Object.freeze({ landscapeIdea: 0 }),
    UpgradeBuilding: Object.freeze({ returnBesideStronghold: false }),
    Pass: Object.freeze({ passTile: null, keepTile: false }),
    TakePowerAction: Object.freeze({ payWithCoins: false }),
    ConvertPowerToCoin: Object.freeze({ burnFirst: false }),
    ConvertPowerToWorker: Object.freeze({ burnFirst: false }),
    ConvertPowerToPriest: Object.freeze({ burnFirst: false }),
    LetLavaFlow: Object.freeze({ bridgeA: null, bridgeB: null }),
    BonusRiverTokens: Object.freeze({ hexB: null }),
    PlaceLandscape: Object.freeze({ side: 'A' }),
    EditBuilding: Object.freeze({ terrain: null }),
    EditLandscape: Object.freeze({ side: 'A' }),
    RecallPriest: Object.freeze({ track: null, slot: 0 }),
  });

// Fields whose values are nested Piece objects.
const PIECE_FIELDS = new Set(['dwelling', 'building', 'priest']);

// Convert a TypeScript `Move` into a C#-compatible `.tmcalc` JSON object.
export function moveToWire(move: Move): Record<string, unknown> {
  const tsType = move.$type;
  const wire: Record<string, unknown> = { $type: moveTypeToWire(tsType) };
  const fieldOverrides = TS_TO_WIRE_MOVE_FIELDS[tsType];
  const defaults = MOVE_FIELD_DEFAULTS[tsType];

  const merged: Record<string, unknown> = {
    ...(defaults ?? {}),
    ...(move as unknown as Record<string, unknown>),
  };

  for (const [key, value] of Object.entries(merged)) {
    if (key === '$type') continue;
    const wireKey = fieldOverrides?.[key] ?? toPascalCase(key);

    if (value === undefined) {
      wire[wireKey] = defaults?.[key] ?? null;
    } else if (key === 'options' && tsType === 'ChooseGame') {
      wire[wireKey] = value === null ? null : gameOptionsToWire(value as GameOptions);
    } else if (PIECE_FIELDS.has(key) && value !== null && typeof value === 'object') {
      wire[wireKey] = pieceToWire(value as Piece);
    } else if (key === 'bonus' && tsType === 'ToggleBonusAction') {
      wire[wireKey] = bonusActionIdToWire(value as BonusActionId);
    } else if (key === 'source' && typeof value === 'string') {
      wire[wireKey] = TS_TO_WIRE_BONUS_SOURCE[value as BonusSource] ?? value;
    } else {
      wire[wireKey] = value;
    }
  }

  return wire;
}

// Convert a C# `.tmcalc` JSON move object into a TypeScript `Move`.
export function moveFromWire(raw: Record<string, unknown>): Move {
  const wireType = raw.$type;
  if (typeof wireType !== 'string' || wireType.length === 0) {
    throw new Error('A move without its "$type".');
  }
  const tsType = moveTypeFromWire(wireType);
  const fieldOverrides = WIRE_TO_TS_MOVE_FIELDS[tsType];
  const defaults = MOVE_FIELD_DEFAULTS[tsType];

  const result: Record<string, unknown> = { ...(defaults ?? {}), $type: tsType };

  for (const [wireKey, value] of Object.entries(raw)) {
    if (wireKey === '$type') continue;
    const tsKey = fieldOverrides?.[wireKey] ?? toCamelCase(wireKey);

    if (tsKey === 'options' && tsType === 'ChooseGame') {
      result[tsKey] =
        value === null || value === undefined
          ? null
          : gameOptionsFromWire(value as Record<string, unknown>);
    } else if (PIECE_FIELDS.has(tsKey) && value !== null && typeof value === 'object') {
      result[tsKey] = pieceFromWire(value as Record<string, unknown>);
    } else if (tsKey === 'bonus' && tsType === 'ToggleBonusAction') {
      result[tsKey] = bonusActionIdFromWire(value as Record<string, unknown>);
    } else if (tsKey === 'source' && typeof value === 'string') {
      result[tsKey] = WIRE_TO_TS_BONUS_SOURCE[value] ?? value;
    } else {
      result[tsKey] = value;
    }
  }

  return result as unknown as Move;
}
