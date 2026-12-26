import { buildingNoun } from '../data/buildings';
import { CONFIG } from '../data/config';
import type { Faction, MapId, Terrain } from '../data/enums';
import {
  factionHomeTerrain,
  factionKind,
  factionStartingCoins,
  factionStartingDwellings,
  factionStartingPriests,
  factionStartingWorkers,
  isFanFaction,
} from '../data/factions';
import { fullKeyBank } from '../data/key-tiles';
import { layoutContains, layoutHexCount, layoutNeighbors } from '../data/map-layout';
import {
  CUSTOM_SHAPE_RULE,
  customShapeOf,
  mapById,
  mapFromRows,
  mapShortfall,
  type MapDefinition,
} from '../data/maps';
import { PASS_TILE_COUNT, PASS_TILES } from '../data/pass-tiles';
import { ROUND_TILE_COUNT, ROUND_TILES } from '../data/round-tiles';
import { isBasicTerrain, TERRAIN_WHEEL } from '../data/terrains';
import type { GameEvent } from '../moves/game-events';
import {
  moveOk,
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  AddPassTileMove,
  AddPlayerMove,
  AdjustStartingVictoryPointsMove,
  ChooseCustomMapMove,
  ChooseGameMove,
  ChooseMapMove,
  ChooseRoundTileMove,
  ChooseStartingTerrainMove,
  ChooseTurnOrderMove,
  PickPassTileMove,
  PlaceStartingDwellingMove,
  UnchooseTurnOrderMove,
} from '../moves/moves';
import { DEFAULT_GAME_OPTIONS } from '../state/game-options';
import {
  gameOptionsOf,
  hexesBuiltOnBy,
  isHexOccupied,
  isInGame,
  playerOf,
  takenTerrains,
  withPlayer,
  type GameState,
} from '../state/game-state';
import type { WheelPriest } from '../state/game-state-parts';
import { piecesEqual } from '../state/piece';
import {
  createPlayerState,
  playerBank,
  playerBuildTerrain,
  playerHome,
  playerKind,
  withPlayerBank,
  type PlayerState,
} from '../state/player-state';
import { checkLeftmostInBank, phaseIndex } from './checks';
import { gainPriest } from './cults';
import { changelingTerrain, dynionStartingFavor } from './fan-factions';
import { orderTurn, unorderTurn } from './modes';
import { addCoinsToBankPassTiles, beginRound, pickAfterPassing, takePassTile } from './rounds';
import { name } from './rules';
import { changeTerrain } from './terrain';

// ---------- Game ----------

export function applyChooseGame(state: GameState, move: ChooseGameMove): MoveResult {
  if (state.phase !== 'ChoosingGame') {
    return moveRejected(state, 'The game has already been chosen.');
  }
  const options = move.options ?? DEFAULT_GAME_OPTIONS;
  if (options.finalScoring !== null && !options.fireAndIce) {
    return moveRejected(
      state,
      'The final scoring tiles are from Fire & Ice, which is not in this game.',
    );
  }
  if (options.fanFactionLandscapes && !(options.fanFactions && options.landscapes)) {
    return moveRejected(
      state,
      "Nafghar's landscapes need both the fan factions and the special landscapes.",
    );
  }
  if (options.setUpInProgress && options.startingMode === 'Free' && !options.calculator) {
    return moveRejected(
      state,
      'A game in progress is set up for Strict or Lenient play, not Free.',
    );
  }
  return moveOk({
    ...state,
    game: move.game,
    phase: 'ChoosingMap',
    chosenOptions: options,
    mode: options.calculator ? 'Free' : options.startingMode, // Calculator: always Free
    keyBank: fullKeyBank(options.miniExpansion),
  });
}

// ---------- Map, round tiles ----------

export function applyChooseMap(state: GameState, move: ChooseMapMove): MoveResult {
  if (state.phase !== 'ChoosingMap') {
    return moveRejected(state, 'The map is not being chosen now.');
  }
  if (move.map === 'Custom') {
    return moveRejected(state, 'A custom map is made in the custom map editor.');
  }
  return moveOk(withMap(state, move.map, mapById(move.map)));
}

export function applyChooseCustomMap(state: GameState, move: ChooseCustomMapMove): MoveResult {
  if (state.phase !== 'ChoosingMap') {
    return moveRejected(state, 'The map is not being chosen now.');
  }
  const map = mapFromRows(move.rows);
  if (map === null) {
    return moveRejected(state, 'That is not a map.');
  }
  if (customShapeOf(map.layout) === null) {
    return moveRejected(state, CUSTOM_SHAPE_RULE);
  }
  if (map.hexTerrain.some((terrain) => terrain !== 'River' && !isBasicTerrain(terrain))) {
    return moveRejected(state, 'A custom map has river and the seven terrains of the wheel only.');
  }
  const missing = mapShortfall(map.hexTerrain);
  if (missing.length > 0) {
    return moveRejected(
      state,
      `Every terrain needs at least ${CONFIG.customMapMinimumHexes} hexes: ${missing.map((part) => `${part.missing} more ${part.terrain}`).join(', ')}.`,
    );
  }
  return moveOk(withMap(state, 'Custom', map));
}

function withMap(state: GameState, id: MapId, map: MapDefinition): GameState {
  return {
    ...state,
    phase: 'ChoosingRoundTiles',
    chosenMap: id,
    layout: map.layout,
    hexTerrain: map.hexTerrain,
    map: Array.from({ length: layoutHexCount(map.layout) }, () => null),
  };
}

export function applyChooseRoundTile(state: GameState, move: ChooseRoundTileMove): MoveResult {
  if (state.phase !== 'ChoosingRoundTiles') {
    return moveRejected(state, 'Round tiles are not being chosen now.');
  }
  if (move.tile < 0 || move.tile >= ROUND_TILE_COUNT) {
    return moveRejected(state, 'There is no such round tile.');
  }
  if (state.chosenRoundTiles.includes(move.tile)) {
    return moveRejected(state, 'That round tile has already been chosen.');
  }
  if (ROUND_TILES[move.tile]!.miniExpansion && !gameOptionsOf(state).miniExpansion) {
    return moveRejected(
      state,
      'That round tile is from the mini-expansion, which is not in this game.',
    );
  }
  if (state.chosenRoundTiles.length === CONFIG.rounds) {
    return moveRejected(state, `All ${CONFIG.rounds} round tiles have been chosen.`);
  }

  const next: GameState = {
    ...state,
    chosenRoundTiles: [...state.chosenRoundTiles, move.tile],
  };
  return moveOk(next, {
    kind: 'RoundTileChosen',
    tile: move.tile,
    round: next.chosenRoundTiles.length,
  });
}

export function applyConfirmRoundTiles(state: GameState): MoveResult {
  if (state.phase !== 'ChoosingRoundTiles') {
    return moveRejected(state, 'Round tiles are not being chosen now.');
  }
  if (state.chosenRoundTiles.length !== CONFIG.rounds && !gameOptionsOf(state).calculator) {
    return moveRejected(
      state,
      `Choose a round tile for each of the ${CONFIG.rounds} rounds first.`,
    );
  }
  return moveOk({ ...state, phase: 'ChoosingPassTiles' });
}

// ---------- Pass tiles ----------

// As many as two to five factions need (Calculator: at least as many as two factions, no most).
export const FEWEST_PASS_TILES = CONFIG.minPlayers + CONFIG.extraPassTiles;
export const MOST_PASS_TILES = CONFIG.maxPlayers + CONFIG.extraPassTiles;

// The pass tiles this game could still add to the bank (the mini-expansion's only with it).
export function unchosenPassTiles(state: GameState): number[] {
  const mini = gameOptionsOf(state).miniExpansion;
  const result: number[] = [];
  for (let tile = 0; tile < PASS_TILE_COUNT; tile++) {
    if ((mini || !PASS_TILES[tile]!.miniExpansion) && !state.passTileBank.includes(tile)) {
      result.push(tile);
    }
  }
  return result;
}

// Into the bank's next slot: while the pass tiles are chosen, or the Archivists' extra one just after they are.
export function applyAddPassTile(state: GameState, move: AddPassTileMove): MoveResult {
  const archivists =
    state.phase === 'ChoosingFactions'
      ? (state.players.find((player) => player.extraBankTileOwed) ?? null)
      : null;
  if (state.phase !== 'ChoosingPassTiles' && archivists === null) {
    return moveRejected(state, 'Pass tiles are not being chosen now.');
  }
  if (move.tile < 0 || move.tile >= PASS_TILE_COUNT) {
    return moveRejected(state, 'There is no such pass tile.');
  }
  if (state.passTileBank.includes(move.tile)) {
    return moveRejected(state, 'That pass tile is already in the game.');
  }
  if (PASS_TILES[move.tile]!.miniExpansion && !gameOptionsOf(state).miniExpansion) {
    return moveRejected(
      state,
      'That pass tile is from the mini-expansion, which is not in this game.',
    );
  }
  if (archivists !== null) {
    return moveOk({
      ...withPlayer(state, { ...archivists, extraBankTileOwed: false }),
      passTileBank: [...state.passTileBank, move.tile],
    });
  }
  if (!gameOptionsOf(state).calculator && state.passTileBank.length >= MOST_PASS_TILES) {
    return moveRejected(
      state,
      `At most ${MOST_PASS_TILES} pass tiles: at most ${CONFIG.maxPlayers} factions play, with ${CONFIG.extraPassTiles} more pass tiles than factions.`,
    );
  }
  return moveOk({ ...state, passTileBank: [...state.passTileBank, move.tile] });
}

// The tick: the pass tiles are final, and with them the number of factions. Calculator with none chosen: every pass
// tile in this game, in tile order.
export function applyConfirmPassTiles(state: GameState): MoveResult {
  if (state.phase !== 'ChoosingPassTiles') {
    return moveRejected(state, 'Pass tiles are not being chosen now.');
  }
  let bank: readonly (number | null)[] = state.passTileBank;
  if (gameOptionsOf(state).calculator && bank.length === 0) {
    bank = unchosenPassTiles(state);
  }
  if (bank.length < FEWEST_PASS_TILES) {
    return moveRejected(
      state,
      gameOptionsOf(state).calculator
        ? `Choose at least ${FEWEST_PASS_TILES} pass tiles, or none for all of them.`
        : `Choose at least ${FEWEST_PASS_TILES} pass tiles (${CONFIG.extraPassTiles} more than the number of factions, at least ${CONFIG.minPlayers}).`,
    );
  }
  const factions = gameOptionsOf(state).calculator ? 1 : bank.length - CONFIG.extraPassTiles;
  return moveOk({
    ...state,
    phase: 'ChoosingFactions',
    passTileBank: bank,
    factionCount: factions,
  });
}

// ---------- Factions ----------

// The next faction in the turn order, up to the number the pass tiles allow.
export function applyAddPlayer(state: GameState, move: AddPlayerMove): MoveResult {
  if (state.phase !== 'ChoosingFactions') {
    return moveRejected(state, 'Factions are chosen once the pass tiles are confirmed.');
  }
  if (isInGame(state, move.faction)) {
    return moveRejected(state, `The ${name(move.faction)} are already in the game.`);
  }
  if (state.players.length >= state.factionCount) {
    return moveRejected(
      state,
      gameOptionsOf(state).calculator
        ? 'Calculator plays one faction.'
        : `The pass tiles make this a ${state.factionCount}-faction game, and all ${state.factionCount} are chosen.`,
    );
  }
  const waiting = setupChoiceWaiting(state);
  if (waiting !== null) return waiting;

  // One faction per colour: one ice faction, one volcano faction, and each basic terrain once (a base faction's
  // home, or a starting terrain chosen by an ice or variable faction).
  if (isFanFaction(move.faction) && !gameOptionsOf(state).fanFactions) {
    return moveRejected(
      state,
      `The ${name(move.faction)} are a fan faction, and the fan factions are not in this game.`,
    );
  }
  const kind = factionKind(move.faction);
  if (kind !== 'Base' && !gameOptionsOf(state).fireAndIce) {
    return moveRejected(
      state,
      `The ${name(move.faction)} are from Fire & Ice, which is not in this game.`,
    );
  }
  // One faction of each Fire & Ice kind: one ice, one volcano, one variable (Riverwalkers or Shapeshifters).
  if (kind !== 'Base') {
    const sameKind = state.players.find((player) => playerKind(player) === kind);
    if (sameKind !== undefined) {
      const kindName = kind === 'Ice' ? 'ice' : kind === 'Volcano' ? 'volcano' : 'variable';
      return moveRejected(
        state,
        `The ${name(sameKind.faction)} are already in the game: only one ${kindName} faction can play.`,
      );
    }
  }
  if (kind === 'Base') {
    const home = factionHomeTerrain(move.faction);
    const sameColor = state.players.find(
      (player) =>
        (playerKind(player) === 'Base' ? playerHome(player) : player.startingTerrain) === home,
    );
    if (sameColor !== undefined) {
      return moveRejected(
        state,
        playerKind(sameColor) === 'Base'
          ? `The ${name(sameColor.faction)} already have ${home} as their home terrain: only one faction of each colour can play.`
          : `The ${name(sameColor.faction)} have chosen ${home} as their starting terrain: only one faction of each colour can play.`,
      );
    }
  }
  if (kind === 'Ice' || kind === 'Variable') {
    const taken = takenTerrains(state);
    if (!TERRAIN_WHEEL.some((t) => !taken.includes(t))) {
      return moveRejected(
        state,
        `Every terrain is taken: the ${name(move.faction)} would have no starting terrain to choose.`,
      );
    }
  }

  let added = createPlayerState(move.faction);
  // The Archivists: one more pass tile in the bank, from those not chosen (if any are left).
  if (move.faction === 'Archivists' && unchosenPassTiles(state).length > 0) {
    added = { ...added, extraBankTileOwed: true };
  }
  const next: GameState = {
    ...state,
    players: [...state.players, added],
    trackArrivals: state.trackArrivals.map((order) => [...order, move.faction]),
  };
  return moveOk(next);
}

// During faction choice, a faction just added may still owe its starting terrain (ice, variable) and then, for the
// Ice Maidens, a favour, or for the Archivists, a pass tile: nothing else happens until it has chosen. Null if
// nothing is owed.
function setupChoiceWaiting(state: GameState): MoveResult | null {
  for (const player of state.players) {
    const kind = playerKind(player);
    if ((kind === 'Ice' || kind === 'Variable') && player.startingTerrain === null) {
      return moveRejected(
        state,
        `The ${name(player.faction)} choose their starting terrain first.`,
      );
    }
    if (player.favorsOwed > 0) {
      return moveRejected(state, `The ${name(player.faction)} choose their favour first.`);
    }
    if (player.extraBankTileOwed) {
      return moveRejected(state, `The ${name(player.faction)} add a pass tile to the bank first.`);
    }
  }
  return null;
}

// A basic terrain no other faction in the game has taken (as its home or its starting terrain).
function checkStartingTerrain(
  state: GameState,
  faction: Faction,
  terrain: Terrain,
): MoveResult | null {
  if (!isBasicTerrain(terrain)) {
    return moveRejected(
      state,
      `The starting terrain must be one of the seven basic terrains, not ${terrain}.`,
    );
  }
  const taken = state.players.find(
    (player) =>
      player.faction !== faction &&
      (playerKind(player) === 'Base' ? playerHome(player) : player.startingTerrain) === terrain,
  );
  if (taken !== undefined) {
    return moveRejected(
      state,
      `${terrain} is the ${playerKind(taken) === 'Base' ? 'home' : 'starting'} terrain of the ${name(taken.faction)}: choose another.`,
    );
  }
  return null;
}

// Ice and variable factions choose as soon as they are added; the volcano faction once every faction is chosen
// (not in a game set up in progress, whose map is set directly). The choice sets up what goes with it: the
// Shapeshifters' home, the Riverwalkers' locked terrains (a priest on each of the other six), the Ice Maidens' favour.
export function applyChooseStartingTerrain(
  state: GameState,
  move: ChooseStartingTerrainMove,
): MoveResult {
  if (!isInGame(state, move.player)) {
    return moveRejected(state, `The ${name(move.player)} are not in the game.`);
  }
  const player = playerOf(state, move.player);
  const kind = playerKind(player);
  if (kind === 'Base') {
    return moveRejected(
      state,
      `The ${name(move.player)} start on their home terrain: they don't choose one.`,
    );
  }
  if (player.startingTerrain !== null) {
    return moveRejected(
      state,
      `The ${name(move.player)} have already chosen ${player.startingTerrain}.`,
    );
  }
  const volcano = kind === 'Volcano';
  if (volcano && gameOptionsOf(state).setUpInProgress) {
    return moveRejected(
      state,
      `A game in progress has its map set directly: the ${name(move.player)} don't choose a starting terrain.`,
    );
  }
  if (volcano && state.phase !== 'ChoosingSpecialTerrain') {
    return moveRejected(
      state,
      `The ${name(move.player)} choose their starting terrain once every faction has been chosen.`,
    );
  }
  if (!volcano && state.phase !== 'ChoosingFactions') {
    return moveRejected(state, 'Starting terrains are chosen during faction choice.');
  }
  const refusal = checkStartingTerrain(state, move.player, move.terrain);
  if (refusal !== null) return refusal;

  let chosen: PlayerState = { ...player, startingTerrain: move.terrain };
  if (move.player === 'Shapeshifters') {
    chosen = { ...chosen, shapeshifterHome: move.terrain };
  }
  if (move.player === 'Riverwalkers') {
    // One priest stays in the supply; the other six go on the wheel, one on every other terrain.
    const priests = player.priestSupply;
    const otherTerrains = TERRAIN_WHEEL.filter((terrain) => terrain !== move.terrain);
    const locked: WheelPriest[] = otherTerrains.map((terrain, i) => ({
      terrain,
      priest: priests[i + 1]!,
    }));
    chosen = { ...chosen, priestSupply: [priests[0]!], wheelPriests: locked };
  }
  if (move.player === 'IceMaidens') {
    chosen = { ...chosen, favorsOwed: chosen.favorsOwed + 1 };
  }
  if (move.player === 'Geologists') {
    // a glowing rock on it from the start
    chosen = { ...chosen, rocks: [move.terrain] };
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  if (move.player === 'IceMaidens') {
    events.push({ kind: 'FavorsEarned', faction: move.player, count: 1 });
  }
  let next = withPlayer(state, chosen);
  if (volcano) {
    next = afterSpecialTerrains(next, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

// The tick: the factions are final, and the turn order is the order they were chosen in. Then the special terrains,
// if anyone has one to choose; then starting resources (afterSpecialTerrains).
export function applyConfirmFactions(state: GameState): MoveResult {
  if (phaseIndex(state.phase) < phaseIndex('ChoosingFactions')) {
    return moveRejected(state, 'Choose the pass tiles first.');
  }
  if (state.phase !== 'ChoosingFactions') {
    return moveRejected(state, 'The factions have already been confirmed.');
  }
  if (state.players.length === 0) {
    return moveRejected(state, 'Choose at least one faction first.');
  }
  const waiting = setupChoiceWaiting(state);
  if (waiting !== null) return waiting;
  if (state.players.length < state.factionCount) {
    return moveRejected(
      state,
      `The pass tiles make this a ${state.factionCount}-faction game: choose ${state.factionCount - state.players.length} more.`,
    );
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next: GameState = {
    ...state,
    phase: 'ChoosingSpecialTerrain',
    turnOrder: state.players.map((player) => player.faction),
  };
  next = afterSpecialTerrains(next, events, warnings);
  return moveOkWithIssues(next, events, warnings);
}

// Once the factions are confirmed, the special terrains: the volcano faction's starting terrain (not in a game set up
// in progress), then the Changelings' B and C. Who chooses now (null: nobody left).
export function lateTerrainChooser(state: GameState): Faction | null {
  if (state.phase !== 'ChoosingSpecialTerrain') return null;
  if (!gameOptionsOf(state).setUpInProgress) {
    const volcano = state.players.find(
      (player) => playerKind(player) === 'Volcano' && player.startingTerrain === null,
    );
    if (volcano !== undefined) return volcano.faction;
  }
  if (
    state.players.some((player) => player.faction === 'Changelings' && player.terrainB === null)
  ) {
    return 'Changelings';
  }
  return null;
}

// With nobody left to choose a special terrain: starting resources, then the starting VP. Calculator: straight on to
// the starting dwellings. A game in progress: the board opens for editing, the first faction selected.
export function afterSpecialTerrains(
  state: GameState,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  if (lateTerrainChooser(state) !== null) return state;
  const next = giveStartingResources(state, events, warnings);
  if (gameOptionsOf(next).setUpInProgress) {
    return {
      ...next,
      phase: 'SettingUp',
      activePlayer: next.turnOrder[0] ?? null,
      round: 1,
    };
  }
  if (gameOptionsOf(next).calculator) {
    return beginPlacements(next);
  }
  return { ...next, phase: 'SettingStartingVictoryPoints' };
}

// Starting coins, workers and VP (the Firewalkers' pyro token behind them), priests (the Darklings start with one),
// the Dynion Geifr's favour. A game in progress: the Djinni's starting steps are set directly instead.
function giveStartingResources(
  state: GameState,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  let next = state;
  for (const player of state.players) {
    let paid: PlayerState = {
      ...player,
      coins: player.coins + factionStartingCoins(player.faction),
      workers: player.workers + factionStartingWorkers(player.faction),
      victoryPoints: player.victoryPoints + CONFIG.startingVictoryPoints,
    };
    if (player.faction === 'Firewalkers') {
      paid = { ...paid, pyro: pyroAtStart(paid.victoryPoints) };
    }
    next = withPlayer(next, paid);
    for (let i = 0; i < factionStartingPriests(player.faction); i++) {
      next = gainPriest(next, player.faction, events, warnings);
    }
    if (player.faction === 'DynionGeifr') {
      next = dynionStartingFavor(next, player.faction, events);
    }
    if (gameOptionsOf(state).setUpInProgress && player.startingStepsOwed > 0) {
      next = withPlayer(next, { ...playerOf(next, player.faction), startingStepsOwed: 0 });
    }
  }
  return next;
}

// The Firewalkers' pyro token at the start: a fixed distance behind their VP (never below 0).
function pyroAtStart(victoryPoints: number): number {
  return Math.max(0, victoryPoints - CONFIG.firewalkersPyroBehind);
}

// ---------- Starting VP, Start ----------

// A faction's starting VP up or down: auctions, variants. A high bid can take it below 0.
export function applyAdjustStartingVictoryPoints(
  state: GameState,
  move: AdjustStartingVictoryPointsMove,
): MoveResult {
  if (state.phase !== 'SettingStartingVictoryPoints') {
    return moveRejected(
      state,
      'Starting VP are set once the factions are chosen, before the starting dwellings.',
    );
  }
  if (!isInGame(state, move.player)) {
    return moveRejected(state, `The ${name(move.player)} are not in the game.`);
  }
  if (move.delta === 0) {
    return moveRejected(state, 'Nothing to change.');
  }
  const player = playerOf(state, move.player);
  let adjusted: PlayerState = { ...player, victoryPoints: player.victoryPoints + move.delta };
  if (move.player === 'Firewalkers') {
    // the pyro token keeps its distance
    adjusted = { ...adjusted, pyro: pyroAtStart(adjusted.victoryPoints) };
  }
  return moveOk(withPlayer(state, adjusted));
}

// "Start": the starting VP are final; on to the starting dwellings.
export function applyStartGame(state: GameState): MoveResult {
  const idx = phaseIndex(state.phase);
  const settingIdx = phaseIndex('SettingStartingVictoryPoints');
  if (idx < settingIdx) {
    return moveRejected(state, 'Finish the setup first.');
  }
  if (idx > settingIdx) {
    return moveRejected(state, 'The game has already started.');
  }
  return moveOk(beginPlacements(state));
}

// Starting dwellings: each player in turn order, then each in reverse turn order; then the Nomads' third; then, in
// turn order, the Chaos Magicians' only dwelling, the Atlanteans' stronghold and the Djinni's starting steps
// (TakeStartingSteps).
function beginPlacements(state: GameState): GameState {
  const twice = state.turnOrder.filter((faction) => factionStartingDwellings(faction) >= 2);
  const placements: Faction[] = [
    ...twice,
    ...[...twice].reverse(),
    ...state.turnOrder.filter((faction) => factionStartingDwellings(faction) >= 3),
    ...state.turnOrder.filter(
      (faction) => factionStartingDwellings(faction) === 1 || faction === 'Djinni',
    ),
  ];
  return {
    ...state,
    phase: 'PlacingDwellings',
    placementQueue: placements,
    activePlayer: placements[0] ?? null,
  };
}

// ---------- The turn-order step (after Done, or after Free: modes.ts) ----------

export function applyChooseTurnOrder(state: GameState, move: ChooseTurnOrderMove): MoveResult {
  return state.phase === 'OrderingTurns'
    ? orderTurn(state, move.faction)
    : moveRejected(state, 'Turn order is not being chosen now.');
}

export function applyUnchooseTurnOrder(state: GameState, move: UnchooseTurnOrderMove): MoveResult {
  return state.phase === 'OrderingTurns'
    ? unorderTurn(state, move.faction)
    : moveRejected(state, 'Turn order is not being chosen now.');
}

// ---------- Starting dwellings, first pass tiles ----------

export function applyPlaceStartingDwelling(
  state: GameState,
  move: PlaceStartingDwellingMove,
): MoveResult {
  const dwelling = move.dwelling;
  state = pastStartingTown(state, dwelling.owner);
  if (state.phase !== 'PlacingDwellings') {
    return moveRejected(state, 'Starting dwellings are only placed before round 1.');
  }
  const atlanteans = dwelling.owner === 'Atlanteans'; // their stronghold instead
  if (dwelling.kind !== (atlanteans ? 'Stronghold' : 'Dwelling')) {
    return moveRejected(
      state,
      atlanteans
        ? 'The Atlanteans start with their stronghold instead of dwellings.'
        : 'That piece is not a dwelling.',
    );
  }
  if (dwelling.owner !== state.activePlayer) {
    return moveRejected(state, `It is not the ${name(dwelling.owner)}' turn.`);
  }
  if (isStartingStepsTurn(state)) {
    return moveRejected(
      state,
      `The ${name(dwelling.owner)} choose the track for their starting steps now.`,
    );
  }

  const player = playerOf(state, dwelling.owner);
  const bank = playerBank(player, dwelling.kind);
  const bankRefusal = checkLeftmostInBank(state, bank, dwelling, buildingNoun(dwelling.kind));
  if (bankRefusal !== null) return bankRefusal;
  if (!layoutContains(state.layout, move.hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (isHexOccupied(state, move.hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }

  // Changelings: their A and B dwellings, each on its own terrain.
  const starting =
    dwelling.owner === 'Changelings'
      ? changelingTerrain(player, dwelling)!
      : (player.startingTerrain ?? playerHome(player)!);
  if (state.hexTerrain[move.hex] !== starting) {
    return moveRejected(
      state,
      `The ${name(dwelling.owner)}' starting dwellings must be placed on ${starting}.`,
    );
  }
  if (
    dwelling.owner === 'Riverwalkers' &&
    !layoutNeighbors(state.layout, move.hex).some((n) => state.hexTerrain[n] === 'River')
  ) {
    return moveRejected(state, `The ${name(dwelling.owner)} build only next to a river.`);
  }

  const fromSlot = bank.findIndex((p) => p !== null && piecesEqual(p, dwelling));
  const events: GameEvent[] = [];
  const nextBank = bank.slice();
  nextBank[fromSlot] = null;
  let placed = withPlayerBank(player, dwelling.kind, nextBank);
  if (atlanteans) {
    // their turn goes on until they take their starting town's key token (nextPlacement, applyFormTown)
    placed = { ...placed, startingTownOwed: true };
    events.push({ kind: 'StartingTownOwed', faction: dwelling.owner });
  }
  let next = withPlayer(state, placed);
  // The ice and volcano factions' starting terrain turns into Ice or Volcano under the dwelling.
  const kind = playerKind(player);
  if (kind === 'Ice' || kind === 'Volcano') {
    next = changeTerrain(next, move.hex, playerBuildTerrain(player)!, events);
  }
  const nextMap = next.map.slice();
  nextMap[move.hex] = dwelling;
  next = {
    ...next,
    map: nextMap,
    placementQueue: next.placementQueue.slice(1),
  };

  return moveOkWithIssues(nextPlacement(next), events, NO_ISSUES);
}

// Next placement at once, or, once every starting dwelling is down (and the Djinni's steps taken), the pass tile
// picks: each player once, in reverse turn order. The Atlanteans stay the active player until they take the key token
// for their starting town (applyFormTown then comes here again).
export function nextPlacement(next: GameState): GameState {
  if (next.placementQueue.length === 0) {
    next = {
      ...next,
      phase: 'PickingPassTiles',
      placementQueue: [...next.turnOrder].reverse(),
    };
  }
  const founding = next.players.find((player) => player.startingTownOwed);
  return {
    ...next,
    activePlayer: founding?.faction ?? next.placementQueue[0] ?? null,
  };
}

// Older saves have the last placements after the Atlanteans' stronghold (the Chaos Magicians' dwelling, the Djinni's
// starting steps) before its key token: still accepted from the next in the queue, so that those saves load.
export function pastStartingTown(state: GameState, mover: Faction): GameState {
  return state.phase === 'PlacingDwellings' &&
    state.placementQueue.length > 0 &&
    state.placementQueue[0] === mover &&
    state.players.some((player) => player.startingTownOwed)
    ? { ...state, activePlayer: mover }
    : state;
}

// The Djinni's turn in the last placements (their dwellings down): their starting steps, not a dwelling.
export function isStartingStepsTurn(state: GameState): boolean {
  return (
    state.phase === 'PlacingDwellings' &&
    state.activePlayer !== null &&
    isInGame(state, state.activePlayer) &&
    playerOf(state, state.activePlayer).startingStepsOwed > 0 &&
    hexesBuiltOnBy(state, state.activePlayer).length >= factionStartingDwellings(state.activePlayer)
  );
}

// (TakeStartingSteps moves the placements on: fan-factions.ts.)
export function afterStartingSteps(next: GameState): GameState {
  return nextPlacement({ ...next, placementQueue: next.placementQueue.slice(1) });
}

// After the last pick, coins go on the tiles left in the bank and round 1 begins (with the
// picked tiles' income).
export function applyPickPassTile(state: GameState, move: PickPassTileMove): MoveResult {
  if (state.phase === 'Playing') {
    return pickAfterPassing(state, move);
  }
  if (state.phase !== 'PickingPassTiles') {
    return moveRejected(
      state,
      'Pass tiles are only picked after the starting dwellings, or after passing.',
    );
  }
  const stepping = state.players.find((player) => player.startingStepsOwed > 0);
  if (stepping !== undefined) {
    return moveRejected(
      state,
      `The ${name(stepping.faction)} choose the track for their starting steps first.`,
    );
  }
  const founding = state.players.find((player) => player.startingTownOwed);
  if (founding !== undefined) {
    return moveRejected(
      state,
      `The ${name(founding.faction)} take the key token for their starting town first.`,
    );
  }
  if (move.player !== state.activePlayer) {
    return moveRejected(state, `It is the ${name(state.activePlayer)}' turn to pick a pass tile.`);
  }
  if (!state.passTileBank.includes(move.tile)) {
    return moveRejected(state, 'That pass tile is not in the bank.');
  }

  const events: GameEvent[] = [];
  let next = takePassTile(state, move.player, move.tile, events);
  next = { ...next, placementQueue: next.placementQueue.slice(1) };

  const warnings: Issue[] = [];
  if (next.placementQueue.length === 0) {
    next = addCoinsToBankPassTiles(next);
    next = beginRound(next, events, warnings);
  } else {
    next = { ...next, activePlayer: next.placementQueue[0] ?? null };
  }
  return moveOkWithIssues(next, events, warnings);
}
