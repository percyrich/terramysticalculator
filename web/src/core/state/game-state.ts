import { CONFIG } from '../data/config';
import {
  TRACK_INDEX,
  type Faction,
  type GameKind,
  type MapId,
  type Phase,
  type PlayMode,
  type Terrain,
  type Track,
} from '../data/enums';
import { factionHasShipping } from '../data/factions';
import { fullFavorBank, type FavorTile } from '../data/favors';
import { fullKeyBank, KEY_TILES, type KeyTile } from '../data/key-tiles';
import { layoutHexCount, type MapLayout } from '../data/map-layout';
import { MAPS, type MapDefinition } from '../data/maps';
import { PASS_TILE_COUNT, PASS_TILES } from '../data/pass-tiles';
import { ROUND_TILES, type RoundTileDefinition } from '../data/round-tiles';
import { DEFAULT_GAME_OPTIONS, type GameOptions } from './game-options';
import {
  EMPTY_NEUTRAL_BOARD,
  type Bridge,
  type CultistReaction,
  type FinalScore,
  type FreePlan,
  type NeutralBoard,
  type PlacedKey,
  type PowerOffer,
  type TownMaker,
} from './game-state-parts';
import type { Income } from './income';
import type { Piece } from './piece';
import {
  playerHome,
  playerKind,
  playerOwesResources,
  playerStrongholdBuilt,
  type PlayerState,
} from './player-state';

// The complete game at one instant. Nothing else holds game data. Strictly immutable.
export interface GameState {
  readonly phase: Phase;
  readonly game: GameKind | null;
  readonly chosenMap: MapId | null;
  readonly chosenRoundTiles: readonly number[];
  readonly passTileBank: readonly (number | null)[];
  readonly passTileCoins: readonly number[];
  readonly round: number;
  readonly players: readonly PlayerState[];
  readonly turnOrder: readonly Faction[];
  readonly passOrder: readonly Faction[];
  readonly placementQueue: readonly Faction[];
  readonly activePlayer: Faction | null;
  readonly actionTaken: boolean;
  readonly layout: MapLayout;
  readonly hexTerrain: readonly Terrain[];
  readonly map: readonly (Piece | null)[];
  readonly spadedHexes: readonly number[];
  readonly bridges: readonly Bridge[];
  readonly placedKeys: readonly PlacedKey[];
  readonly keyBank: readonly (readonly KeyTile[])[];
  readonly powerOffers: readonly PowerOffer[];
  readonly powerActionsTaken: readonly number[];
  readonly priestZones: readonly (readonly (Piece | null)[])[];
  readonly trackArrivals: readonly (readonly Faction[])[];
  readonly favorBank: readonly (readonly FavorTile[])[];
  readonly winners: readonly Faction[];
  readonly finalScores: readonly FinalScore[];
  readonly actionsOwed: number;
  readonly pendingCultistReaction: CultistReaction | null;
  readonly chosenOptions: GameOptions | null;
  readonly skipUsed: boolean;
  readonly townMakers: readonly TownMaker[] | null;
  readonly mode: PlayMode;
  readonly planning: FreePlan | null;
  readonly startOrder: readonly Faction[] | null;
  readonly neutral: NeutralBoard | null;
  readonly landscapeBatchHex: number | null;
  readonly treasuryOffer: Income | null;
  readonly spadeAnchorHex: number | null;
  readonly winterfallTempleHex: number | null;
  readonly driftIceBoost: boolean;
  readonly portalActionAdded: boolean;
  readonly safeTakeOut: Income | null;
  readonly treasuryIncome: boolean;
  readonly terrainBeforeChange: readonly (Terrain | null)[] | null;
  readonly lava: readonly number[] | null;
  readonly wyrmTokens: readonly number[] | null;
  readonly shippingBoost: boolean;
  readonly rewardSpades: boolean;
  readonly treasuryChosen: Income | null;
  readonly safeOpeningHeld: boolean;
  readonly factionCount: number;
}

// A fresh game on the given map.
export function createGameStateStartingOn(map: MapDefinition): GameState {
  const hexCount = layoutHexCount(map.layout);
  return {
    phase: 'ChoosingGame',
    game: null,
    chosenMap: null,
    chosenRoundTiles: [],
    passTileBank: [],
    passTileCoins: Array.from({ length: PASS_TILE_COUNT }, () => 0),
    round: 0,
    players: [],
    turnOrder: [],
    passOrder: [],
    placementQueue: [],
    activePlayer: null,
    actionTaken: false,
    layout: map.layout,
    hexTerrain: map.hexTerrain,
    map: Array.from({ length: hexCount }, () => null),
    spadedHexes: [],
    bridges: [],
    placedKeys: [],
    keyBank: fullKeyBank(),
    powerOffers: [],
    powerActionsTaken: [],
    priestZones: Array.from({ length: CONFIG.trackCount }, () =>
      Array.from({ length: CONFIG.priestSlotsPerZone }, () => null),
    ),
    trackArrivals: Array.from({ length: CONFIG.trackCount }, () => []),
    favorBank: fullFavorBank(),
    winners: [],
    finalScores: [],
    actionsOwed: 0,
    pendingCultistReaction: null,
    chosenOptions: null,
    skipUsed: false,
    townMakers: null,
    mode: 'Lenient',
    planning: null,
    startOrder: null,
    neutral: null,
    landscapeBatchHex: null,
    treasuryOffer: null,
    spadeAnchorHex: null,
    winterfallTempleHex: null,
    driftIceBoost: false,
    portalActionAdded: false,
    safeTakeOut: null,
    treasuryIncome: false,
    terrainBeforeChange: null,
    lava: null,
    wyrmTokens: null,
    shippingBoost: false,
    rewardSpades: false,
    treasuryChosen: null,
    safeOpeningHeld: false,
    factionCount: 0,
  };
}

// The map shown before one is chosen is the base map; ChooseMap replaces it.
export const INITIAL_GAME_STATE: GameState = Object.freeze(createGameStateStartingOn(MAPS.base));

// ---------- Accessors & pure update helpers ----------

export function lavaAt(state: GameState, hex: number): number {
  if (state.lava === null || hex < 0 || hex >= state.lava.length) return 0;
  return state.lava[hex] ?? 0;
}

export function wyrmTokenHexes(state: GameState): readonly number[] {
  return state.wyrmTokens ?? [];
}

export function neutralsOf(state: GameState): NeutralBoard {
  return state.neutral ?? EMPTY_NEUTRAL_BOARD;
}

export function isHexOccupied(state: GameState, hex: number): boolean {
  return (state.map[hex] ?? null) !== null || neutralsOf(state).hexes.includes(hex);
}

export function isBridged(state: GameState, hexA: number, hexB: number): boolean {
  return (
    state.bridges.some((bridge) => bridge.hexA === hexA && bridge.hexB === hexB) ||
    neutralsOf(state).bridges.some((bridge) => bridge.hexA === hexA && bridge.hexB === hexB)
  );
}

export function isSlotTaken(state: GameState, track: Track, slot: number): boolean {
  const zone = state.priestZones[TRACK_INDEX[track]];
  return (
    (zone?.[slot] ?? null) !== null ||
    neutralsOf(state).priests.some((p) => p.track === track && p.slot === slot)
  );
}

export function gameOptionsOf(state: GameState): GameOptions {
  return state.chosenOptions ?? DEFAULT_GAME_OPTIONS;
}

export function isPlanning(state: GameState): boolean {
  return state.planning !== null;
}

export function anyoneInDebt(state: GameState): boolean {
  return state.players.some(playerOwesResources);
}

export function townMakersOf(state: GameState): readonly TownMaker[] {
  return state.townMakers ?? [];
}

export function isInGame(state: GameState, faction: Faction): boolean {
  return state.players.some((player) => player.faction === faction);
}

export function isOthersHome(state: GameState, faction: Faction, terrain: Terrain): boolean {
  return state.players.some(
    (player) => player.faction !== faction && playerHome(player) === terrain,
  );
}

export function takenTerrains(state: GameState, except?: Faction | null): Terrain[] {
  const result: Terrain[] = [];
  for (const player of state.players) {
    if (player.faction === except) continue;
    const terrain = playerKind(player) === 'Base' ? playerHome(player) : player.startingTerrain;
    if (terrain !== null) result.push(terrain);
  }
  return result;
}

export function findPlayer(state: GameState, faction: Faction): PlayerState | undefined {
  return state.players.find((player) => player.faction === faction);
}

// Mirrors C# `state[faction]`: throws if the faction is not in the game.
export function playerOf(state: GameState, faction: Faction): PlayerState {
  const player = findPlayer(state, faction);
  if (!player) {
    throw new Error(`Faction ${faction} is not in the game.`);
  }
  return player;
}

export const getPlayer = playerOf;

// Returns a new GameState with that faction's PlayerState replaced; original is untouched.
export function withPlayer(state: GameState, updated: PlayerState): GameState {
  const index = state.players.findIndex((player) => player.faction === updated.faction);
  if (index < 0) {
    throw new Error(`Faction ${updated.faction} is not in the game.`);
  }
  const nextPlayers = state.players.slice();
  nextPlayers[index] = updated;
  return { ...state, players: nextPlayers };
}

export function updatePlayer(
  state: GameState,
  faction: Faction,
  updater: (player: PlayerState) => PlayerState,
): GameState {
  return withPlayer(state, updater(playerOf(state, faction)));
}

export function hasPassed(state: GameState, faction: Faction): boolean {
  return state.passOrder.includes(faction);
}

export function shippingOf(state: GameState, faction: Faction): number {
  if (!factionHasShipping(faction)) return 0;
  const player = playerOf(state, faction);
  const bonus =
    state.phase !== 'Playing'
      ? 0
      : (player.passTile !== null ? PASS_TILES[player.passTile]!.shippingBonus : 0) +
        (player.extraPassTile !== null ? PASS_TILES[player.extraPassTile]!.shippingBonus : 0);
  return (
    player.shipping +
    bonus +
    (state.shippingBoost && faction === 'Selkies' ? CONFIG.selkiesShippingBonus : 0) +
    (state.driftIceBoost && faction === 'Selkies' ? 1 : 0)
  );
}

export function factionsOnStep(state: GameState, track: Track, step: number): Faction[] {
  const trackIdx = TRACK_INDEX[track];
  const arrivals = state.trackArrivals[trackIdx] ?? [];
  return arrivals.filter(
    (faction) => isInGame(state, faction) && playerOf(state, faction).trackSteps[trackIdx] === step,
  );
}

export function bridgesLeft(state: GameState, faction: Faction): number {
  let placed = 0;
  for (const bridge of state.bridges) {
    if (bridge.owner === faction) placed++;
  }
  return CONFIG.bridgesPerPlayer - placed;
}

export function carpetRange(state: GameState, faction: Faction): number {
  if (faction !== 'Fakirs' || !isInGame(state, faction)) return 0;
  let keys = 0;
  for (const key of state.placedKeys) {
    if (key.owner === faction && KEY_TILES[key.tile.id]!.shippingUpgrade) {
      keys++;
    }
  }
  return (
    CONFIG.fakirsCarpetRange + (playerStrongholdBuilt(playerOf(state, faction)) ? 1 : 0) + keys
  );
}

export function spadesPending(state: GameState): boolean {
  if (
    (state.phase !== 'Playing' && state.phase !== 'RoundEndSpades') ||
    state.activePlayer === null
  ) {
    return false;
  }
  return playerOf(state, state.activePlayer).spadesOwed > 0 || state.spadedHexes.length > 0;
}

export function currentRoundTile(state: GameState): RoundTileDefinition | null {
  if (state.phase !== 'Playing' || state.round < 1 || state.round > state.chosenRoundTiles.length) {
    return null;
  }
  const tileId = state.chosenRoundTiles[state.round - 1];
  return tileId === undefined ? null : (ROUND_TILES[tileId] ?? null);
}

export function turnQueue(state: GameState): Faction[] {
  if (state.activePlayer === null) return [];
  const active = state.activePlayer;
  const start = state.turnOrder.indexOf(active);
  if (start < 0) return [active];
  const queue: Faction[] = [active];
  const count = state.turnOrder.length;
  for (let offset = 1; offset < count; offset++) {
    const faction = state.turnOrder[(start + offset) % count]!;
    if (!hasPassed(state, faction)) {
      queue.push(faction);
    }
  }
  return queue;
}

export function landscapeHex(state: GameState, faction: Faction): number | null {
  for (let hex = 0; hex < state.map.length; hex++) {
    const piece = state.map[hex];
    if (
      piece !== null &&
      piece !== undefined &&
      piece.kind === 'Landscape' &&
      piece.owner === faction
    ) {
      return hex;
    }
  }
  return null;
}

export function hasLandscape(state: GameState, faction: Faction): boolean {
  return landscapeHex(state, faction) !== null;
}

export function hexesBuiltOnBy(state: GameState, faction: Faction): number[] {
  const result: number[] = [];
  for (let hex = 0; hex < state.map.length; hex++) {
    const piece = state.map[hex];
    if (piece !== null && piece !== undefined && piece.owner === faction) {
      result.push(hex);
    }
  }
  return result;
}

export const GameState = {
  initial: INITIAL_GAME_STATE,
  startingOn: createGameStateStartingOn,
  withPlayer,
  updatePlayer,
  playerOf,
  getPlayer,
  findPlayer,
  isInGame,
  isOthersHome,
  takenTerrains,
  hasPassed,
  anyoneInDebt,
  isPlanning,
  optionsOf: gameOptionsOf,
  neutralsOf,
  townMakersOf,
  lavaAt,
  wyrmTokenHexes,
  isHexOccupied,
  isBridged,
  isSlotTaken,
  shippingOf,
  factionsOnStep,
  bridgesLeft,
  carpetRange,
  spadesPending,
  currentRoundTile,
  turnQueue,
  landscapeHex,
  hasLandscape,
  hexesBuiltOnBy,
} as const;
