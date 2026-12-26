import { DEFAULT_GAME_OPTIONS, type GameOptions } from '../state/game-options';
import type { GameState } from '../state/game-state';
import type { Piece } from '../state/piece';
import { buildingNoun } from './buildings';
import type { Faction, LandscapeSide, PieceKind } from './enums';
import { isFanFaction } from './factions';
import {
  ikmLandscapeText,
  isTwoSidedIdea,
  LANDSCAPE_TEXT_NONE,
  nafgharLandscapeIdeas,
  officialLandscapeText,
  type LandscapeIdea,
  type LandscapeText,
} from './landscape-texts';
import {
  officialLandscapeCountsAs,
  officialLandscapeName,
  officialLandscapeOnRiver,
  officialLandscapePrerequisite,
  type LandscapePrerequisite,
} from './landscapes';

export const IKM_NAME = '더 IKM revisions';
export const NAFGHAR_NAME = 'Nafghar';

function optionsOf(state: GameState): GameOptions {
  return state.chosenOptions ?? DEFAULT_GAME_OPTIONS;
}

// Whether the faction has a special landscape in this game.
export function hasLandscapeInGame(state: GameState, faction: Faction): boolean {
  return (
    optionsOf(state).landscapes &&
    (!isFanFaction(faction) || landscapeIdeas(state, faction).length > 0)
  );
}

// The fan faction's landscape ideas in this game (none without Nafghar's, or for base/F&I factions).
export function landscapeIdeas(state: GameState, faction: Faction): readonly LandscapeIdea[] {
  const options = optionsOf(state);
  return options.landscapes && options.fanFactionLandscapes ? nafgharLandscapeIdeas(faction) : [];
}

// The idea the fan faction plays with (null: none, or not in the game).
export function landscapeIdeaOf(state: GameState, faction: Faction): LandscapeIdea | null {
  const ideas = landscapeIdeas(state, faction);
  const player = state.players.find((p) => p.faction === faction);
  const idea = player ? player.landscapeIdea : 0;
  return idea >= 1 && idea <= ideas.length ? (ideas[idea - 1] ?? null) : null;
}

export function isTwoSidedLandscape(state: GameState, faction: Faction): boolean {
  const idea = landscapeIdeaOf(state, faction);
  return idea !== null && isTwoSidedIdea(idea);
}

export function landscapeName(state: GameState, faction: Faction): string {
  return isFanFaction(faction)
    ? (landscapeIdeaOf(state, faction)?.name ?? 'special landscape')
    : officialLandscapeName(faction);
}

export function landscapePrerequisite(
  state: GameState,
  faction: Faction,
): LandscapePrerequisite | null {
  if (isFanFaction(faction) || optionsOf(state).landscapeSet !== 'Official') {
    return null;
  }
  return officialLandscapePrerequisite(faction);
}

export function landscapePrerequisiteText(state: GameState, faction: Faction): string {
  const needed = landscapePrerequisite(state, faction);
  if (!needed) return 'nothing';
  return needed.count === 1
    ? `a ${buildingNoun(needed.kind)}`
    : `${needed.count} ${buildingNoun(needed.kind)}s`;
}

// Official Darklings' Camp counts as a Dwelling; in IKM's revisions it doesn't.
export function landscapeCountsAs(state: GameState, piece: Piece): PieceKind {
  return optionsOf(state).landscapeSet === 'Ikm' ? piece.kind : officialLandscapeCountsAs(piece);
}

export function landscapeOnRiver(state: GameState, faction: Faction): boolean {
  return isFanFaction(faction)
    ? landscapeIdeaOf(state, faction)?.onRiver === true
    : officialLandscapeOnRiver(faction);
}

export function landscapeOnRiverForASpade(state: GameState, faction: Faction): boolean {
  return faction === 'Mermaids' || (isFanFaction(faction) && landscapeOnRiver(state, faction));
}

export function landscapeIdeaText(idea: LandscapeIdea, side: LandscapeSide = 'A'): LandscapeText {
  return {
    name: idea.name,
    prerequisite: LANDSCAPE_TEXT_NONE,
    cost: idea.cost,
    effect: side === 'B' && idea.effectB !== null ? idea.effectB : idea.effect,
    side: isTwoSidedIdea(idea) ? (side === 'B' ? `B, ${idea.sideB}` : `A, ${idea.sideA}`) : null,
    power: idea.power === 1 ? null : String(idea.power),
  };
}

export function landscapeText(
  state: GameState,
  faction: Faction,
  side: LandscapeSide = 'A',
): LandscapeText | null {
  if (!hasLandscapeInGame(state, faction)) return null;
  if (!isFanFaction(faction)) {
    return optionsOf(state).landscapeSet === 'Ikm'
      ? ikmLandscapeText(faction)
      : officialLandscapeText(faction);
  }
  const idea = landscapeIdeaOf(state, faction);
  return idea ? landscapeIdeaText(idea, side) : null;
}

// ---------- In the log ----------

export function landscapeOptionsNote(options: GameOptions): string {
  const sets: string[] = [];
  if (options.landscapeSet === 'Ikm') sets.push(IKM_NAME);
  if (options.fanFactionLandscapes) sets.push(NAFGHAR_NAME);
  return sets.length === 0 ? '' : ` (${sets.join(', ')})`;
}

export function landscapeChoiceNote(after: GameState, faction: Faction): string {
  if (landscapeIdeas(after, faction).length <= 1) return '';
  const idea = landscapeIdeaOf(after, faction);
  return idea ? ` (landscape: ${idea.name})` : '';
}

export function landscapeSideNote(state: GameState, faction: Faction, side: LandscapeSide): string {
  const idea = landscapeIdeaOf(state, faction);
  if (!idea || !isTwoSidedIdea(idea)) return '';
  return ` (side ${side}, ${side === 'B' ? idea.sideB : idea.sideA})`;
}
