import { ALL_BUILDINGS, buildingsPerPlayer } from '../data/buildings';
import { CONFIG } from '../data/config';
import {
  bonusActionIdsEqual,
  LandscapeOffer,
  type BonusActionId,
  type Faction,
  type FactionKind,
  type LandscapeSide,
  type PieceKind,
  type PlayerColor,
  type Terrain,
  type Track,
} from '../data/enums';
import {
  factionBaseIncome,
  factionColorOf,
  factionHomeTerrain,
  factionKind,
  factionSlotIncome,
  factionSpadeCost,
  factionSpadesNeeded,
  factionStartingPower,
  factionStartingShipping,
  factionStartingTrackSteps,
  factionStrongholdAction,
  factionWorkersPerSpade,
  incomeTrackIncome,
} from '../data/factions';
import { FAVORS, type FavorDefinition, type FavorTile } from '../data/favors';
import { PASS_TILES } from '../data/pass-tiles';
import {
  areWheelNeighbors,
  colorOfTerrain,
  isBasicTerrain,
  spadesBetween,
  TERRAIN_WHEEL,
} from '../data/terrains';
import { createCost, ZERO_COST, type Cost } from './cost';
import type { VolcanoStepsPaid, WheelPriest } from './game-state-parts';
import { addIncome, createIncome, ZERO_INCOME, type Income } from './income';
import { createPiece, type Piece } from './piece';
import type { Power } from './power';

// Everything belonging to one player. Strictly immutable; updates produce new copies.
// Income and bonus actions are derived from stored fields so they can never disagree.
export interface PlayerState {
  readonly faction: Faction;
  readonly coins: number;
  readonly workers: number;
  readonly victoryPoints: number;
  readonly dwellingBank: readonly (Piece | null)[];
  readonly tradingPostBank: readonly (Piece | null)[];
  readonly templeBank: readonly (Piece | null)[];
  readonly strongholdBank: readonly (Piece | null)[];
  readonly sanctuaryBank: readonly (Piece | null)[];
  readonly priests: readonly Piece[];
  readonly priestSupply: readonly Piece[];
  readonly favorTiles: readonly FavorTile[];
  readonly favorsOwed: number;
  readonly bonusActionsUsed: readonly BonusActionId[];
  readonly passTile: number | null;
  readonly spadesOwed: number;
  readonly spadeUpgrades: number;
  readonly keys: number;
  readonly townHexes: readonly number[];
  readonly bridgesOwed: number;
  readonly passTileOwed: boolean;
  readonly trackSteps: readonly number[]; // indexed by TRACK_INDEX[track], each 0..CONFIG.trackMax
  readonly shipping: number;
  readonly power: Power;
  readonly startingTerrain: Terrain | null;
  readonly shapeshifterHome: Terrain | null;
  readonly wheelPriests: readonly WheelPriest[];
  readonly cultStepsOwed: number;
  readonly priestExchangesLeft: number;
  readonly priestChoicesOwed: number;
  readonly cultStepsToPay: number;
  readonly tokenOfferOwed: boolean;
  readonly bridgesOptional: boolean;
  readonly priestDebt: number;
  readonly landscapeOffers: LandscapeOffer;
  readonly altarStepsToPay: boolean;
  readonly volcanoStepsPaid: VolcanoStepsPaid | null;
  readonly witchesTownBonusHex: number | null;
  readonly landscapeIdea: number;
  readonly landscapeSide: LandscapeSide;
  readonly flockingStepsLeft: number;
  readonly siphonUsed: boolean;
  readonly mirageRecallsOwed: number;
  readonly hourglassResting: boolean;
  readonly polestarReturnHome: Terrain | null;

  // ---------- Fan factions ----------
  readonly lamps: number;
  readonly treasures: number;
  readonly incomeTrack: number;
  readonly safeCoins: number;
  readonly safeWorkers: number;
  readonly safePriests: readonly Piece[] | null;
  readonly extraPassTile: number | null;
  readonly extraPassTileOwed: boolean;
  readonly extraBankTileOwed: boolean;
  readonly heldPassTiles: readonly number[] | null;
  readonly startingStepsOwed: number;
  readonly lakeDwellingOwed: boolean;
  readonly iceMassesOwed: readonly (readonly number[])[] | null;
  readonly freeUpgradeOwed: boolean;
  readonly terrainB: Terrain | null;
  readonly terrainC: Terrain | null;
  readonly extraDwelling: Piece | null;
  readonly lavaOwed: number;
  readonly lavaOwedAny: number;
  readonly pyro: number;
  readonly rocks: readonly Terrain[] | null;
  readonly rockMovesOwed: number;
  readonly startingTownOwed: boolean;
  readonly atlanteansRewards: number;
  readonly topStepsHeld: readonly Track[] | null;
  readonly topStepChoiceOwed: boolean;
  readonly keysBorrowed: number;
  readonly tokensHeld: number;
  readonly powerHeld: number;
  readonly passScoringHeld: readonly number[] | null;
  readonly architectsBuildHex: number | null;
}

function fullBank(faction: Faction, kind: PieceKind): readonly (Piece | null)[] {
  return Array.from({ length: buildingsPerPlayer(kind) }, (_, i) => createPiece(faction, kind, i));
}

// Coins, workers and VP start at 0; starting resources are given when the game starts.
export function createPlayerState(faction: Faction): PlayerState {
  return {
    faction,
    coins: 0,
    workers: 0,
    victoryPoints: 0,
    dwellingBank: fullBank(faction, 'Dwelling'),
    tradingPostBank: fullBank(faction, 'TradingPost'),
    templeBank: fullBank(faction, 'Temple'),
    strongholdBank: fullBank(faction, 'Stronghold'),
    sanctuaryBank: fullBank(faction, 'Sanctuary'),
    priests: [],
    priestSupply: Array.from({ length: CONFIG.priestsPerPlayer }, (_, i) =>
      createPiece(faction, 'Priest', i),
    ),
    favorTiles: [],
    favorsOwed: 0,
    bonusActionsUsed: [],
    passTile: null,
    spadesOwed: 0,
    spadeUpgrades: 0,
    keys: 0,
    townHexes: [],
    bridgesOwed: 0,
    passTileOwed: false,
    trackSteps: factionStartingTrackSteps(faction),
    shipping: factionStartingShipping(faction),
    power: factionStartingPower(faction),
    startingTerrain: null,
    shapeshifterHome: null,
    wheelPriests: [],
    cultStepsOwed: 0,
    priestExchangesLeft: 0,
    priestChoicesOwed: 0,
    cultStepsToPay: 0,
    tokenOfferOwed: false,
    bridgesOptional: false,
    priestDebt: 0,
    landscapeOffers: LandscapeOffer.None,
    altarStepsToPay: false,
    volcanoStepsPaid: null,
    witchesTownBonusHex: null,
    landscapeIdea: 0,
    landscapeSide: 'A',
    flockingStepsLeft: 0,
    siphonUsed: false,
    mirageRecallsOwed: 0,
    hourglassResting: false,
    polestarReturnHome: null,
    lamps: faction === 'Djinni' ? CONFIG.djinniLamps : 0,
    treasures: faction === 'Goblins' ? CONFIG.goblinsStartingTreasures : 0,
    incomeTrack: faction === 'ChashDallah' ? 1 : 0,
    safeCoins: 0,
    safeWorkers: 0,
    safePriests: null,
    extraPassTile: null,
    extraPassTileOwed: false,
    extraBankTileOwed: false,
    heldPassTiles: null,
    startingStepsOwed: faction === 'Djinni' ? CONFIG.djinniStartingSteps : 0,
    lakeDwellingOwed: false,
    iceMassesOwed: null,
    freeUpgradeOwed: false,
    terrainB: null,
    terrainC: null,
    extraDwelling:
      faction === 'Changelings'
        ? createPiece(faction, 'Dwelling', buildingsPerPlayer('Dwelling'))
        : null,
    lavaOwed: 0,
    lavaOwedAny: 0,
    pyro: 0,
    rocks: null,
    rockMovesOwed: 0,
    startingTownOwed: false,
    atlanteansRewards: 0,
    topStepsHeld: null,
    topStepChoiceOwed: false,
    keysBorrowed: 0,
    tokensHeld: 0,
    powerHeld: 0,
    passScoringHeld: null,
    architectsBuildHex: null,
  };
}

export function withPlayerPatch(player: PlayerState, patch: Partial<PlayerState>): PlayerState {
  return { ...player, ...patch };
}

export function safePriestList(player: PlayerState): readonly Piece[] {
  return player.safePriests ?? [];
}

export function rockList(player: PlayerState): readonly Terrain[] {
  return player.rocks ?? [];
}

export function playerKind(player: PlayerState): FactionKind {
  return factionKind(player.faction);
}

// The faction's color: its own, or for variable factions their starting terrain's (White until
// chosen); Shapeshifters follow their home terrain wherever their ring moves.
export function playerColor(player: PlayerState): PlayerColor {
  const chosen = player.shapeshifterHome ?? player.startingTerrain;
  if (playerKind(player) === 'Variable' && chosen !== null) {
    return colorOfTerrain(chosen);
  }
  return factionColorOf(player.faction);
}

// Its home terrain, if it has one: base factions, Shapeshifters' ring, Changelings' A.
// Ice, volcano factions and Riverwalkers have none.
export function playerHome(player: PlayerState): Terrain | null {
  if (playerKind(player) === 'Base') return factionHomeTerrain(player.faction);
  if (player.faction === 'Shapeshifters') return player.shapeshifterHome;
  if (player.faction === 'Changelings') return player.startingTerrain;
  return null;
}

// The terrain its dwellings go on and transforms aim at. Null for Riverwalkers.
export function playerBuildTerrain(player: PlayerState): Terrain | null {
  switch (playerKind(player)) {
    case 'Ice':
      return 'Ice';
    case 'Volcano':
      return 'Volcano';
    default:
      return playerHome(player);
  }
}

// Geologists: may a rock cover this terrain (and so a dwelling go on it)?
// Uncovered, and their ring's terrain or next to a covered one on their wheel.
export function rockCanCover(player: PlayerState, terrain: Terrain): boolean {
  const rocks = rockList(player);
  return (
    isBasicTerrain(terrain) &&
    !rocks.includes(terrain) &&
    (terrain === player.startingTerrain || rocks.some((rock) => areWheelNeighbors(rock, terrain)))
  );
}

// Geologists: may the rock on this terrain be lifted (with a spade)?
// Covered, next to an uncovered one on their wheel.
export function rockCanLift(player: PlayerState, terrain: Terrain): boolean {
  const rocks = rockList(player);
  return (
    rocks.includes(terrain) &&
    TERRAIN_WHEEL.some((other) => !rocks.includes(other) && areWheelNeighbors(other, terrain))
  );
}

// Can its dwellings go on this terrain as it is now, without transforming?
export function playerCanBuildOn(player: PlayerState, terrain: Terrain): boolean {
  switch (player.faction) {
    case 'Riverwalkers':
      return (
        player.startingTerrain !== null &&
        isBasicTerrain(terrain) &&
        player.wheelPriests.every((locked) => locked.terrain !== terrain)
      );
    case 'Changelings':
      return (
        terrain === player.startingTerrain ||
        terrain === player.terrainB ||
        terrain === player.terrainC
      );
    case 'Geologists':
      return rockCanCover(player, terrain);
    default:
      return terrain === playerBuildTerrain(player);
  }
}

// Spades this player needs to turn `from` into `to` (null if impossible with spades).
export function playerSpadesNeeded(player: PlayerState, from: Terrain, to: Terrain): number | null {
  if (
    playerKind(player) === 'Volcano' ||
    player.faction === 'Riverwalkers' ||
    player.faction === 'Geologists'
  ) {
    return null;
  }
  if (to !== 'Ice') {
    return factionSpadesNeeded(player.faction, from, to);
  }
  if (playerKind(player) !== 'Ice' || player.startingTerrain === null) {
    return null;
  }
  const steps = spadesBetween(from, player.startingTerrain);
  if (steps === null) return null;
  return steps === 0 ? CONFIG.iceSpadesFromStartingTerrain : steps;
}

export function playerBank(player: PlayerState, kind: PieceKind): readonly (Piece | null)[] {
  switch (kind) {
    case 'Dwelling':
      return player.dwellingBank;
    case 'TradingPost':
      return player.tradingPostBank;
    case 'Temple':
      return player.templeBank;
    case 'Stronghold':
      return player.strongholdBank;
    case 'Sanctuary':
      return player.sanctuaryBank;
    default:
      throw new RangeError(`Not a building: ${kind}`);
  }
}

export function withPlayerBank(
  player: PlayerState,
  kind: PieceKind,
  bank: readonly (Piece | null)[],
): PlayerState {
  switch (kind) {
    case 'Dwelling':
      return { ...player, dwellingBank: bank };
    case 'TradingPost':
      return { ...player, tradingPostBank: bank };
    case 'Temple':
      return { ...player, templeBank: bank };
    case 'Stronghold':
      return { ...player, strongholdBank: bank };
    case 'Sanctuary':
      return { ...player, sanctuaryBank: bank };
    default:
      throw new RangeError(`Not a building: ${kind}`);
  }
}

function revealedIncome(bank: readonly (Piece | null)[], slotIncome: readonly Income[]): Income {
  let sum = ZERO_INCOME;
  for (let slot = 0; slot < bank.length; slot++) {
    if (bank[slot] === null) {
      sum = addIncome(sum, slotIncome[slot]!);
    }
  }
  return sum;
}

// Income received at the start of the next round.
export function playerIncome(player: PlayerState): Income {
  let total = factionBaseIncome(player.faction);
  for (const kind of ALL_BUILDINGS) {
    total = addIncome(
      total,
      revealedIncome(playerBank(player, kind), factionSlotIncome(player.faction, kind)),
    );
  }
  for (const tile of player.favorTiles) {
    total = addIncome(total, FAVORS[tile.id]!.income);
  }
  if (player.passTile !== null) {
    total = addIncome(total, PASS_TILES[player.passTile]!.income);
  }
  if (player.extraPassTile !== null) {
    total = addIncome(total, PASS_TILES[player.extraPassTile]!.income);
  }
  total = addIncome(total, incomeTrackIncome(player.incomeTrack));
  if (player.faction === 'Changelings' && player.extraDwelling === null) {
    total = addIncome(total, createIncome(0, CONFIG.changelingsExtraDwellingWorkers, 0, 0));
  }
  return total;
}

function leftmostOccupied(bank: readonly (Piece | null)[]): number | null {
  for (let slot = 0; slot < bank.length; slot++) {
    if (bank[slot] !== null) return slot;
  }
  return null;
}

// The only slot of a bank that may be built from. Null if empty.
export function playerLeftmostSlot(player: PlayerState, kind: PieceKind): number | null {
  return leftmostOccupied(playerBank(player, kind));
}

export function playerLeftmostDwellingSlot(player: PlayerState): number | null {
  return playerLeftmostSlot(player, 'Dwelling');
}

export function playerNextBuilding(player: PlayerState, kind: PieceKind): Piece | null {
  const slot = playerLeftmostSlot(player, kind);
  return slot === null ? null : (playerBank(player, kind)[slot] ?? null);
}

// Where a building coming back to the board goes: the rightmost empty slot. Null if none empty.
export function rightmostEmptySlot(bank: readonly (Piece | null)[]): number | null {
  for (let slot = bank.length - 1; slot >= 0; slot--) {
    if (bank[slot] === null) return slot;
  }
  return null;
}

// In debt (coins, workers or priests), or below 0 VP.
export function playerInDebt(player: PlayerState): boolean {
  return (
    player.coins < 0 || player.workers < 0 || player.priestDebt > 0 || player.victoryPoints < 0
  );
}

// In debt as Strict counts it: coins, workers or priests owed (below 0 VP is allowed with a warning).
export function playerOwesResources(player: PlayerState): boolean {
  return player.coins < 0 || player.workers < 0 || player.priestDebt > 0;
}

export function playerPay(player: PlayerState, cost: Cost): PlayerState {
  return {
    ...player,
    coins: player.coins - cost.coins,
    workers: player.workers - cost.workers,
  };
}

export function playerTopPriest(player: PlayerState): Piece | null {
  return player.priests.length === 0 ? null : (player.priests[player.priests.length - 1] ?? null);
}

export function playerWorkersPerSpade(player: PlayerState): number {
  return factionWorkersPerSpade(player.faction, player.spadeUpgrades);
}

export function playerStrongholdBuilt(player: PlayerState): boolean {
  return player.strongholdBank.every((slot) => slot === null);
}

export function playerSpadeCost(player: PlayerState): Cost {
  switch (player.faction) {
    case 'Prospectors':
      return createCost(
        playerStrongholdBuilt(player)
          ? CONFIG.prospectorsSpadeCoinsWithStronghold
          : CONFIG.prospectorsSpadeCoins,
        0,
      );
    case 'Enlightened':
      return ZERO_COST;
    default:
      return factionSpadeCost(player.faction, player.spadeUpgrades);
  }
}

export function playerSpadePower(player: PlayerState): number {
  return player.faction === 'Enlightened' ? CONFIG.enlightenedSpadePower - player.spadeUpgrades : 0;
}

export function playerHoldsFavor(player: PlayerState, id: number): boolean {
  return player.favorTiles.some((tile) => tile.id === id);
}

// Every bonus action unlocked: stronghold (if built), pass tile(s), then favors in order taken.
export function playerBonusActions(player: PlayerState): BonusActionId[] {
  const unlocked: BonusActionId[] = [];
  const addUnique = (id: BonusActionId) => {
    if (!unlocked.some((existing) => bonusActionIdsEqual(existing, id))) {
      unlocked.push(id);
    }
  };
  const fromStronghold = factionStrongholdAction(player.faction);
  if (playerStrongholdBuilt(player) && fromStronghold !== null) {
    addUnique({ source: 'Stronghold', action: fromStronghold });
  }
  if (player.passTile !== null) {
    const fromTile = PASS_TILES[player.passTile]!.bonusAction;
    if (fromTile !== null) {
      addUnique({ source: 'PassTile', action: fromTile });
    }
  }
  if (player.extraPassTile !== null) {
    const fromExtra = PASS_TILES[player.extraPassTile]!.bonusAction;
    if (fromExtra !== null) {
      addUnique({ source: 'PassTile', action: fromExtra });
    }
  }
  for (const tile of player.favorTiles) {
    const fromFavor = FAVORS[tile.id]!.bonusAction;
    if (fromFavor !== null) {
      addUnique({ source: 'Favor', action: fromFavor });
    }
  }
  return unlocked;
}

export function playerHasUnlocked(player: PlayerState, bonus: BonusActionId): boolean {
  return playerBonusActions(player).some((id) => bonusActionIdsEqual(id, bonus));
}

export function playerFavorBonus(
  player: PlayerState,
  effect: (favor: FavorDefinition) => number,
): number {
  let sum = 0;
  for (const tile of player.favorTiles) {
    sum += effect(FAVORS[tile.id]!);
  }
  return sum;
}
