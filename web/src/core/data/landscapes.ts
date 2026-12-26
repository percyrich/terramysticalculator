import type { Piece } from '../state/piece';
import { buildingNoun } from './buildings';
import type { Faction, PieceKind } from './enums';

// Official Special Landscapes expansion constants (1:1 with Core/Data/Landscapes.cs).
export const LANDSCAPES_CONFIG = Object.freeze({
  aurenVictoryPoints: 4,
  witchesTownSteps: 3,
  mermaidsSpades: 1,
  swarmlingsMaxKeys: 4,
  fakirsCarpetCoins: 2,
  yetisTokens: 2,
  dragonlordsTokensPerRound: 1,
  acolytesSteps: 3,
  iceMaidensSpadesPerTemple: 1,
  dwarvesTunnelSkip: 2,
  halflingsSpadesSaved: 1,
});

export interface LandscapePrerequisite {
  readonly kind: PieceKind;
  readonly count: number;
}

export function officialLandscapeName(faction: Faction): string {
  switch (faction) {
    case 'Auren':
      return 'Tree of Serenity';
    case 'Witches':
      return "Raven's Blunder";
    case 'Alchemists':
      return 'Gloomy Workshop';
    case 'Darklings':
      return 'Camp';
    case 'Cultists':
      return 'Cult Palace';
    case 'Halflings':
      return 'Driller';
    case 'Dwarves':
      return 'Great Tunnel';
    case 'Engineers':
      return 'Bridge Tower';
    case 'Mermaids':
      return 'Coral Reef';
    case 'Swarmlings':
      return 'Breeding Ground';
    case 'ChaosMagicians':
      return 'Chaos Portal';
    case 'Giants':
      return 'Cave of Wisdom';
    case 'Fakirs':
      return 'Flight School';
    case 'Nomads':
      return 'Trading Camp';
    case 'IceMaidens':
      return 'Winterfall';
    case 'Yetis':
      return 'Frozen Peak';
    case 'Acolytes':
      return 'Altar of Sacrifice';
    case 'Dragonlords':
      return 'Lava Pond';
    case 'Riverwalkers':
      return 'Floating Palace';
    case 'Shapeshifters':
      return 'Spectral Polestar';
    default:
      return 'special landscape';
  }
}

export function officialLandscapePrerequisite(faction: Faction): LandscapePrerequisite | null {
  switch (faction) {
    case 'Witches':
      return { kind: 'Temple', count: 2 };
    case 'Giants':
      return { kind: 'Temple', count: 1 };
    case 'Nomads':
      return { kind: 'TradingPost', count: 1 };
    case 'Alchemists':
    case 'Darklings':
    case 'Halflings':
    case 'ChaosMagicians':
      return { kind: 'Stronghold', count: 1 };
    case 'Swarmlings':
    case 'Dragonlords':
      return { kind: 'Sanctuary', count: 1 };
    default:
      return null;
  }
}

// Official Darklings' Camp counts as a Dwelling for tiles that score building kinds.
export function officialLandscapeCountsAs(piece: Piece): PieceKind {
  return piece.kind === 'Landscape' && piece.owner === 'Darklings' ? 'Dwelling' : piece.kind;
}

export function officialLandscapeOnRiver(faction: Faction): boolean {
  return faction === 'Mermaids' || faction === 'Riverwalkers';
}

export function officialLandscapePrerequisiteText(faction: Faction): string {
  const needed = officialLandscapePrerequisite(faction);
  if (!needed) return 'nothing';
  return needed.count === 1
    ? `a ${buildingNoun(needed.kind)}`
    : `${needed.count} ${buildingNoun(needed.kind)}s`;
}
