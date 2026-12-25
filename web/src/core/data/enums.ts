// Every faction in canonical C# enum order:
//   0..13: base game (two per home terrain)
//   14..19: Fire & Ice (two ice, two volcano, two variable)
//   20..39: fan factions (two per base home terrain, then two ice, two volcano, two variable)
// Note: `TimeTravellers` is kept exact as the canonical BGA/Core faction identifier.
export const FACTION_LIST = [
  'Auren',
  'Witches',
  'Giants',
  'ChaosMagicians',
  'Nomads',
  'Fakirs',
  'Halflings',
  'Cultists',
  'Alchemists',
  'Darklings',
  'Mermaids',
  'Swarmlings',
  'Dwarves',
  'Engineers',
  'IceMaidens',
  'Yetis',
  'Dragonlords',
  'Acolytes',
  'Riverwalkers',
  'Shapeshifters',
  'Architects',
  'Treasurers',
  'Djinni',
  'Archivists',
  'TimeTravellers',
  'Prospectors',
  'Goblins',
  'ChildrenOfTheWyrm',
  'Wisps',
  'Atlanteans',
  'ChashDallah',
  'Enlightened',
  'Conspirators',
  'DynionGeifr',
  'Selkies',
  'SnowShamans',
  'Firewalkers',
  'KingdomOfEmber',
  'Geologists',
  'Changelings',
] as const;

export type Faction = (typeof FACTION_LIST)[number];

export const FACTION_INDEX: Readonly<Record<Faction, number>> = Object.freeze(
  Object.fromEntries(FACTION_LIST.map((faction, index) => [faction, index])) as Record<
    Faction,
    number
  >,
);

export const FACTION_KINDS = ['Base', 'Ice', 'Volcano', 'Variable'] as const;
export type FactionKind = (typeof FACTION_KINDS)[number];

// One per basic terrain, in the order of the terrain wheel, then ice (White) and volcano (Orange).
export const PLAYER_COLORS = [
  'Red',
  'Yellow',
  'Brown',
  'Black',
  'Blue',
  'Green',
  'Gray',
  'White',
  'Orange',
] as const;

export type PlayerColor = (typeof PLAYER_COLORS)[number];

export const REACH_KINDS = ['None', 'Adjacent', 'Shipping', 'Carpet', 'Tunnel'] as const;
export type Reach = (typeof REACH_KINDS)[number];

export const PIECE_KINDS = [
  'Dwelling',
  'TradingPost',
  'Temple',
  'Stronghold',
  'Sanctuary',
  'Priest',
  'Landscape',
] as const;

export type PieceKind = (typeof PIECE_KINDS)[number];

// Bitmask flags for what a special landscape offers its faction once placed,
// taken or declined before the turn ends (`PlayerState.landscapeOffers`).
export const LandscapeOffer = {
  None: 0,
  Shipping: 1,
  Spades: 2,
  Shapeshift: 4,
  Portal: 8,
  SecondSpades: 16,
  IncomeSteps: 32,
  CovenantFavor: 64,
} as const;

export type LandscapeOffer = number;

export function hasOffer(offers: LandscapeOffer, flag: LandscapeOffer): boolean {
  return (offers & flag) === flag;
}

export function addOffer(offers: LandscapeOffer, flag: LandscapeOffer): LandscapeOffer {
  return offers | flag;
}

export function removeOffer(offers: LandscapeOffer, flag: LandscapeOffer): LandscapeOffer {
  return offers & ~flag;
}

// The four cult tracks, in canonical index order (0..3).
export const TRACKS = ['Fire', 'Water', 'Earth', 'Air'] as const;
export type Track = (typeof TRACKS)[number];

export const TRACK_INDEX: Readonly<Record<Track, number>> = Object.freeze({
  Fire: 0,
  Water: 1,
  Earth: 2,
  Air: 3,
});

export const GAME_KINDS = ['TerraMystica'] as const;
export type GameKind = (typeof GAME_KINDS)[number];

export const FINAL_SCORING_TILES = [
  'StrongholdSanctuary',
  'Distance',
  'Clusters',
  'Edges',
] as const;
export type FinalScoringTile = (typeof FINAL_SCORING_TILES)[number];

export const CUSTOM_SHAPES = ['ThirteenTop', 'TwelveTop', 'FourteenTop'] as const;
export type CustomShape = (typeof CUSTOM_SHAPES)[number];

export const MAP_IDS = [
  'Original',
  'OriginalV2',
  'FireAndIce',
  'Fjords',
  'Lakes',
  'Archipelago',
  'Custom',
] as const;
export type MapId = (typeof MAP_IDS)[number];

export const PHASES = [
  'ChoosingGame',
  'ChoosingMap',
  'ChoosingRoundTiles',
  'ChoosingPassTiles',
  'ChoosingFactions',
  'ChoosingSpecialTerrain',
  'SettingStartingVictoryPoints',
  'PlacingDwellings',
  'PickingPassTiles',
  'SettingUp',
  'OrderingTurns',
  'Playing',
  'RoundEndSpades',
  'Finished',
] as const;
export type Phase = (typeof PHASES)[number];

export const BONUS_ACTIONS = [
  'CultStep',
  'OneSpade',
  'TwoSpades',
  'BuildOnHomeTerrain',
  'FreeTradingPost',
  'TwoCultSteps',
  'DoubleAction',
  'Sandstorm',
  'Shapeshift',
  'MoveBridge',
  'TokensToBowlThree',
  'CoinsForTradingPosts',
  'FourPower',
  'SwapFavor',
  'RiverTokens',
  'SelkiesSpade',
  'MoveRock',
] as const;
export type BonusAction = (typeof BONUS_ACTIONS)[number];

export const BONUS_SOURCES = ['Stronghold', 'PassTile', 'Favor'] as const;
export type BonusSource = (typeof BONUS_SOURCES)[number];

export interface BonusActionId {
  readonly source: BonusSource;
  readonly action: BonusAction;
}

export function bonusActionIdsEqual(a: BonusActionId, b: BonusActionId): boolean {
  return a.source === b.source && a.action === b.action;
}

export const TERRAINS = [
  'Wasteland',
  'Desert',
  'Plains',
  'Swamp',
  'Lake',
  'Forest',
  'Mountain',
  'Ice',
  'Volcano',
  'River',
] as const;
export type Terrain = (typeof TERRAINS)[number];

export const PLAY_MODES = ['Strict', 'Lenient', 'Free'] as const;
export type PlayMode = (typeof PLAY_MODES)[number];

export const RESOURCES = ['VictoryPoints', 'Coins', 'Workers'] as const;
export type Resource = (typeof RESOURCES)[number];

export const GAIN_KINDS = ['Coin', 'Worker', 'Priest', 'Power'] as const;
export type GainKind = (typeof GAIN_KINDS)[number];

export const LEVELS = ['Shipping', 'Spades'] as const;
export type Level = (typeof LEVELS)[number];

export const LANDSCAPE_SETS = ['Official', 'Ikm'] as const;
export type LandscapeSet = (typeof LANDSCAPE_SETS)[number];

export const LANDSCAPE_SIDES = ['A', 'B'] as const;
export type LandscapeSide = (typeof LANDSCAPE_SIDES)[number];
