import { buildingNoun } from '../data/buildings';
import { CONFIG } from '../data/config';
import {
  bonusActionIdsEqual,
  TRACK_INDEX,
  TRACKS,
  type BonusActionId,
  type Faction,
  type Terrain,
  type Track,
} from '../data/enums';
import {
  factionFavorsFor,
  factionHasShipping,
  factionMaxShipping,
  factionMaxSpadeUpgrades,
  factionStartingShipping,
} from '../data/factions';
import { FAVOR_COUNT, FAVORS } from '../data/favors';
import { KEY_TILE_COUNT, KEY_TILES } from '../data/key-tiles';
import { landscapeName, landscapeOnRiver } from '../data/landscape-sets';
import { layoutContains, layoutHexCount, layoutNeighbors } from '../data/map-layout';
import { POWER_ACTION_COUNT } from '../data/power-actions';
import { isBasicTerrain } from '../data/terrains';
import type { GameEvent } from '../moves/game-events';
import {
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  EditBridgeMove,
  EditBuildingMove,
  EditFavorMove,
  EditGainPriestMove,
  EditHomeMove,
  EditLandscapeMove,
  EditLavaMove,
  EditLevelMove,
  EditPassTileCoinsMove,
  EditPassTileMove,
  EditPlaceKeyMove,
  EditPlacePriestMove,
  EditPowerTokenMove,
  EditRemoveKeyMove,
  EditResourceMove,
  EditReturnPriestMove,
  EditRockMove,
  EditSafeMove,
  EditTerrainMove,
  EditTrackMove,
  EditWheelMove,
  EditWyrmTokenMove,
  MarkPassedMove,
  SetRoundMove,
  ToggleBonusActionMove,
  TogglePowerActionMove,
} from '../moves/moves';
import {
  bridgesLeft,
  gameOptionsOf,
  hasPassed,
  hexesBuiltOnBy,
  isBridged,
  isHexOccupied,
  isInGame,
  isSlotTaken,
  landscapeHex,
  neutralsOf,
  playerOf,
  takenTerrains,
  withPlayer,
  wyrmTokenHexes,
  type GameState,
} from '../state/game-state';
import { bridgesEqual, type Bridge } from '../state/game-state-parts';
import { createPiece, piecesEqual, type Piece } from '../state/piece';
import {
  playerBank,
  playerBuildTerrain,
  playerHasUnlocked,
  playerHoldsFavor,
  playerKind,
  playerStrongholdBuilt,
  rightmostEmptySlot,
  safePriestList,
  withPlayerBank,
  type PlayerState,
} from '../state/player-state';
import { addPowerTokens, type Power } from '../state/power';
import { checkLeftmostInBank } from './checks';
import { climbTrack, descendTrack, priestSlotSteps } from './cults';
import { ROCK_RULE, useRockSpade } from './fan-factions';
import { landBridgeEdges } from './landscapes';
import { beginOrdering } from './modes';
import {
  keepTownsConsistent,
  keyHexesIn,
  keysFit,
  setupIssues,
  townGroups,
} from './position-checks';
import { canTakeFavor } from './queries';
import { name } from './rules';
import { changeTerrain } from './terrain';
import { bridgeEdges, ownsBuildingAt, townPowerNeeded } from './towns';

export function checkEditing(state: GameState, faction: Faction | null = null): MoveResult | null {
  if (state.phase !== 'SettingUp') {
    return moveRejected(state, 'Values are set directly only while a game in progress is set up.');
  }
  if (faction !== null && !isInGame(state, faction)) {
    return moveRejected(state, `The ${name(faction)} are not in the game.`);
  }
  return null;
}

// An edit made: the towns and keys are brought in line with it, and each faction's favours owed (shown as blank
// favours) are those still to claim (favorsToClaim).
export function edited(next: GameState, events?: GameEvent[]): MoveResult {
  const all = events ?? [];
  next = keepTownsConsistent(next, all);
  for (const player of next.players) {
    const owed = favorsToClaim(next, player.faction);
    if (owed !== player.favorsOwed) {
      next = withPlayer(next, { ...player, favorsOwed: owed });
    }
  }
  return moveOkWithIssues(next, all, NO_ISSUES);
}

// ---------- Resources, power, priests ----------

export function applyEditResource(state: GameState, move: EditResourceMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  const current =
    move.resource === 'VictoryPoints'
      ? player.victoryPoints
      : move.resource === 'Coins'
        ? player.coins
        : player.workers;
  let value = current + move.delta;
  if (move.resource !== 'VictoryPoints' && value < 0) {
    value = 0; // only VP go below 0
  }
  if (value === current) {
    return moveRejected(
      state,
      move.delta === 0 ? 'Nothing to change.' : `The ${name(move.player)} have none to take away.`,
    );
  }
  const updated: PlayerState =
    move.resource === 'VictoryPoints'
      ? { ...player, victoryPoints: value }
      : move.resource === 'Coins'
        ? { ...player, coins: value }
        : { ...player, workers: value };
  return edited(withPlayer(state, updated));
}

export function applyEditPowerToken(state: GameState, move: EditPowerTokenMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  const validBowl = (b: number | null) => b === null || (b >= 1 && b <= 3);
  if (!validBowl(move.fromBowl) || !validBowl(move.toBowl)) {
    return moveRejected(state, 'There is no such bowl.');
  }
  if (move.fromBowl === move.toBowl) {
    return moveRejected(state, 'Nothing to change.');
  }
  let power = playerOf(state, move.player).power;
  if (move.fromBowl !== null) {
    const from = move.fromBowl;
    if (bowl(power, from) === 0) {
      return moveRejected(state, `Bowl ${from} is empty.`);
    }
    power =
      from === 1
        ? { ...power, bowl1: power.bowl1 - 1 }
        : from === 2
          ? { ...power, bowl2: power.bowl2 - 1 }
          : { ...power, bowl3: power.bowl3 - 1 };
  }
  if (move.toBowl !== null) {
    power = addPowerTokens(power, move.toBowl, 1);
  }
  return edited(withPlayer(state, { ...playerOf(state, move.player), power }));
}

function bowl(power: Power, b: number): number {
  return b === 1 ? power.bowl1 : b === 2 ? power.bowl2 : power.bowl3;
}

export function applyEditGainPriest(state: GameState, move: EditGainPriestMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (player.priestSupply.length === 0) {
    return moveRejected(state, `The ${name(move.player)} have no priest left in their supply.`);
  }
  return edited(
    withPlayer(state, {
      ...player,
      priestSupply: player.priestSupply.slice(1),
      priests: [...player.priests, player.priestSupply[0]!],
    }),
  );
}

// The Treasurers' Safe: coins and workers set directly; priests from the front of the supply in, the last in back.
export function applyEditSafe(state: GameState, move: EditSafeMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Treasurers') {
    return moveRejected(state, 'Only the Treasurers have a Safe.');
  }
  const player = playerOf(state, move.player);
  const coins = Math.max(0, player.safeCoins + move.coins);
  const workers = Math.max(0, player.safeWorkers + move.workers);
  const safe = [...safePriestList(player)];
  const supply = [...player.priestSupply];
  for (let i = 0; i < move.priests && supply.length > 0; i++) {
    safe.push(supply.shift()!);
  }
  for (let i = 0; i < -move.priests && safe.length > 0; i++) {
    supply.unshift(safe.pop()!);
  }
  if (
    coins === player.safeCoins &&
    workers === player.safeWorkers &&
    safe.length === safePriestList(player).length
  ) {
    return moveRejected(
      state,
      move.priests > 0 && supply.length === 0
        ? `The ${name(move.player)} have no priest left in their supply.`
        : 'There is none of that in the Safe to take out.',
    );
  }
  return edited(
    withPlayer(state, {
      ...player,
      safeCoins: coins,
      safeWorkers: workers,
      safePriests: safe.length === 0 ? null : safe,
      priestSupply: supply,
    }),
  );
}

export function applyEditReturnPriest(state: GameState, move: EditReturnPriestMove): MoveResult {
  const priest = move.priest;
  const refusal = checkEditing(state, priest.owner);
  if (refusal !== null) return refusal;
  const player = playerOf(state, priest.owner);
  const handIdx = player.priests.findIndex((p) => piecesEqual(p, priest));
  if (handIdx >= 0) {
    return edited(
      withPlayer(state, {
        ...player,
        priests: [...player.priests.slice(0, handIdx), ...player.priests.slice(handIdx + 1)],
        priestSupply: [priest, ...player.priestSupply],
      }),
    );
  }
  const found = findPriest(state, priest);
  if (found === null) {
    return moveRejected(state, 'That priest is neither in the hand nor in a priest zone.');
  }

  const { track, slot } = found;
  const trackIdx = TRACK_INDEX[track];
  const events: GameEvent[] = [];
  const nextZone = state.priestZones[trackIdx]!.slice();
  nextZone[slot] = null;
  const nextZones = state.priestZones.slice();
  nextZones[trackIdx] = nextZone;
  let next: GameState = { ...state, priestZones: nextZones };
  const owner = playerOf(next, priest.owner);
  next = withPlayer(next, { ...owner, priestSupply: [priest, ...owner.priestSupply] });
  next = descendTrack(
    next,
    priest.owner,
    track,
    priestSlotSteps(state, priest.owner, slot),
    events,
  );
  return edited(next, events);
}

function findPriest(
  state: GameState,
  priest: Piece,
): { readonly track: Track; readonly slot: number } | null {
  for (let i = 0; i < TRACKS.length; i++) {
    const zone = state.priestZones[i]!;
    const slot = zone.findIndex((p) => p !== null && piecesEqual(p, priest));
    if (slot >= 0) {
      return { track: TRACKS[i]!, slot };
    }
  }
  return null;
}

export function applyEditPlacePriest(state: GameState, move: EditPlacePriestMove): MoveResult {
  const priest = move.priest;
  if (priest.kind !== 'Priest') {
    return moveRejected(state, 'That piece is not a priest.');
  }
  const refusal = checkEditing(state, priest.owner);
  if (refusal !== null) return refusal;
  if (move.slot < 0 || move.slot >= CONFIG.priestSlotsPerZone) {
    return moveRejected(state, 'There is no such slot.');
  }
  if (CONFIG.priestSlots[move.slot]!.returnsAtEndOfTurn) {
    return moveRejected(
      state,
      'A priest in that slot goes back at the end of the turn: only the slots that keep their priest can be set up.',
    );
  }
  const trackIdx = TRACK_INDEX[move.track];
  const zone = state.priestZones[trackIdx]!;
  if (isSlotTaken(state, move.track, move.slot)) {
    return moveRejected(state, 'That slot is already taken.');
  }

  const player = playerOf(state, priest.owner);
  let taken: PlayerState;
  const supplyIdx = player.priestSupply.findIndex((p) => piecesEqual(p, priest));
  const handIdx = player.priests.findIndex((p) => piecesEqual(p, priest));
  if (supplyIdx >= 0) {
    taken = {
      ...player,
      priestSupply: [
        ...player.priestSupply.slice(0, supplyIdx),
        ...player.priestSupply.slice(supplyIdx + 1),
      ],
    };
  } else if (handIdx >= 0) {
    taken = {
      ...player,
      priests: [...player.priests.slice(0, handIdx), ...player.priests.slice(handIdx + 1)],
    };
  } else {
    return moveRejected(state, 'Only a priest from the supply or the hand can be placed.');
  }

  const events: GameEvent[] = [];
  const nextZone = zone.slice();
  nextZone[move.slot] = priest;
  const nextZones = state.priestZones.slice();
  nextZones[trackIdx] = nextZone;
  let next: GameState = { ...withPlayer(state, taken), priestZones: nextZones };
  next = climbTrack(
    next,
    priest.owner,
    move.track,
    priestSlotSteps(state, priest.owner, move.slot),
    events,
  ).state;
  return edited(next, events);
}

// ---------- Tracks, favours, levels ----------

export function applyEditTrack(state: GameState, move: EditTrackMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  const before = playerOf(state, move.player).trackSteps[TRACK_INDEX[move.track]]!;
  const events: GameEvent[] = [];
  if (move.delta > 0) {
    const { state: next, after } = climbTrack(state, move.player, move.track, move.delta, events);
    if (after === before) {
      return moveRejected(
        state,
        before === CONFIG.trackMax
          ? `The ${name(move.player)} are already at the top of ${move.track}.`
          : `The top of ${move.track} needs a key, and only one faction may be there.`,
      );
    }
    return edited(next, events);
  }
  if (move.delta === 0 || before === 0) {
    return moveRejected(
      state,
      move.delta === 0
        ? 'Nothing to change.'
        : `The ${name(move.player)} are already at the bottom of ${move.track}.`,
    );
  }
  return edited(descendTrack(state, move.player, move.track, -move.delta, events), events);
}

// The favours a faction's buildings give: one per temple and one for the sanctuary (the Chaos Magicians two each),
// the sanctuary counting the temple it was upgraded from too; one more for the Auren's stronghold, and the Ice
// Maidens' starting favour.
export function favorsDue(state: GameState, faction: Faction): number {
  let sum = 0;
  for (const hex of hexesBuiltOnBy(state, faction)) {
    const kind = state.map[hex]!.kind;
    if (kind === 'Sanctuary') {
      sum += factionFavorsFor(faction, 'Sanctuary') + factionFavorsFor(faction, 'Temple');
    } else {
      sum += factionFavorsFor(faction, kind);
    }
  }
  if (faction === 'Auren' && playerStrongholdBuilt(playerOf(state, faction))) sum += 1;
  if (faction === 'IceMaidens') sum += 1;
  return sum;
}

// Favours still to be taken (blank favours on the board): no more than there are favours left that the faction can
// take (the others could never have been taken).
export function favorsToClaim(state: GameState, faction: Faction): number {
  const blank = favorsDue(state, faction) - playerOf(state, faction).favorTiles.length;
  let takeable = 0;
  for (let id = 0; id < FAVOR_COUNT; id++) {
    if (canTakeFavor(state, faction, id)) takeable++;
  }
  return Math.max(0, Math.min(blank, takeable));
}

// Favours held beyond what the buildings give (outlined in red until resolved).
export function favorsOver(state: GameState, faction: Faction): number {
  return Math.max(0, playerOf(state, faction).favorTiles.length - favorsDue(state, faction));
}

export function applyEditFavor(state: GameState, move: EditFavorMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  if (move.favor < 0 || move.favor >= FAVOR_COUNT) {
    return moveRejected(state, 'There is no such favour.');
  }
  const player = playerOf(state, move.player);
  const favor = FAVORS[move.favor]!;
  const events: GameEvent[] = [];
  if (move.take) {
    if (playerHoldsFavor(player, move.favor)) {
      return moveRejected(state, `The ${name(move.player)} already have that favour.`);
    }
    const stack = state.favorBank[move.favor]!;
    if (stack.length === 0) {
      return moveRejected(state, 'That favour has run out.');
    }
    const due = favorsDue(state, move.player);
    if (player.favorTiles.length >= due) {
      return moveRejected(
        state,
        `The ${name(move.player)} have no favour to take: their buildings give ${due}.`,
      );
    }
    const tile = stack[stack.length - 1]!;
    const nextBank = state.favorBank.slice();
    nextBank[move.favor] = stack.slice(0, -1);
    let next: GameState = {
      ...withPlayer(state, { ...player, favorTiles: [...player.favorTiles, tile] }),
      favorBank: nextBank,
    };
    if (favor.steps > 0) {
      next = climbTrack(next, move.player, favor.track, favor.steps, events).state;
    }
    return edited(next, events);
  }

  const index = player.favorTiles.findIndex((tile) => tile.id === move.favor);
  if (index < 0) {
    return moveRejected(state, `The ${name(move.player)} don't have that favour.`);
  }
  const returned = player.favorTiles[index]!;
  const nextBank = state.favorBank.slice();
  nextBank[move.favor] = [...state.favorBank[move.favor]!, returned];
  let back: GameState = {
    ...withPlayer(state, {
      ...player,
      favorTiles: [...player.favorTiles.slice(0, index), ...player.favorTiles.slice(index + 1)],
    }),
    favorBank: nextBank,
  };
  if (favor.steps > 0) {
    back = descendTrack(back, move.player, favor.track, favor.steps, events);
  }
  return edited(back, events);
}

export function applyEditLevel(state: GameState, move: EditLevelMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (move.level === 'Shipping') {
    if (!factionHasShipping(move.player)) {
      return moveRejected(
        state,
        move.player === 'Fakirs'
          ? 'The Fakirs have no shipping: their carpet range follows from their stronghold and shipping keys.'
          : `The ${name(move.player)} have no shipping.`,
      );
    }
    const shipping = Math.min(
      factionMaxShipping(move.player),
      Math.max(factionStartingShipping(move.player), player.shipping + move.delta),
    );
    if (shipping === player.shipping) {
      return moveRejected(
        state,
        `The ${name(move.player)}' shipping can't go ${move.delta > 0 ? 'higher' : 'lower'}.`,
      );
    }
    return edited(withPlayer(state, { ...player, shipping }));
  }
  if (factionMaxSpadeUpgrades(move.player) === 0) {
    return moveRejected(state, `The ${name(move.player)} cannot upgrade their spades.`);
  }
  const upgrades = Math.min(
    factionMaxSpadeUpgrades(move.player),
    Math.max(0, player.spadeUpgrades + move.delta),
  );
  if (upgrades === player.spadeUpgrades) {
    return moveRejected(
      state,
      `The ${name(move.player)}' spades can't go ${move.delta > 0 ? 'higher' : 'lower'}.`,
    );
  }
  return edited(withPlayer(state, { ...player, spadeUpgrades: upgrades }));
}

// ---------- The map ----------

export function applyEditBridge(state: GameState, move: EditBridgeMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  const a = move.hexA < move.hexB ? move.hexA : move.hexB;
  const b = move.hexA < move.hexB ? move.hexB : move.hexA;
  const bridge: Bridge = { owner: move.player, hexA: a, hexB: b };
  if (!move.place) {
    const idx = state.bridges.findIndex((br) => bridgesEqual(br, bridge));
    if (idx < 0) {
      return moveRejected(state, `The ${name(move.player)} have no bridge there.`);
    }
    return edited({
      ...state,
      bridges: [...state.bridges.slice(0, idx), ...state.bridges.slice(idx + 1)],
    });
  }
  if (
    !bridgeEdges(state).some((e) => e.hexA === a && e.hexB === b) &&
    !landBridgeEdges(state, move.player).some((e) => e.hexA === a && e.hexB === b)
  ) {
    return moveRejected(state, "A bridge can't go there.");
  }
  if (isBridged(state, a, b)) {
    return moveRejected(state, 'There is already a bridge there.');
  }
  if (bridgesLeft(state, move.player) === 0) {
    return moveRejected(state, `The ${name(move.player)} have no bridge left.`);
  }
  return edited({ ...state, bridges: [...state.bridges, bridge] });
}

export function applyEditBuilding(state: GameState, move: EditBuildingMove): MoveResult {
  const piece = move.building;
  if (piece.kind === 'Priest' || piece.kind === 'Landscape') {
    return moveRejected(state, 'That piece is not a building.');
  }
  const refusal = checkEditing(state, piece.owner);
  if (refusal !== null) return refusal;
  const owner = piece.owner;
  const player = playerOf(state, owner);
  const bank = playerBank(player, piece.kind);
  const fromHex = state.map.findIndex((p) => p !== null && piecesEqual(p, piece));
  const fromSlot = bank.findIndex((p) => p !== null && piecesEqual(p, piece));
  if (fromHex < 0 && fromSlot < 0) {
    return moveRejected(state, 'There is no such building.');
  }
  const events: GameEvent[] = [];

  // Back to its board: the rightmost empty slot of its kind.
  if (move.hex === null) {
    if (fromHex < 0) {
      return moveRejected(state, 'That building is already on its board.');
    }
    const nextMap = state.map.slice();
    nextMap[fromHex] = null;
    return edited(returnToBoard({ ...state, map: nextMap }, piece), events);
  }

  const hex = move.hex;
  if (fromSlot >= 0) {
    const bankRefusal = checkLeftmostInBank(state, bank, piece, buildingNoun(piece.kind));
    if (bankRefusal !== null) return bankRefusal;
  }
  if (!layoutContains(state.layout, hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (state.hexTerrain[hex] === 'River') {
    return moveRejected(state, 'Rivers cannot be built on.');
  }
  if (neutralsOf(state).hexes.includes(hex)) {
    return moveRejected(state, 'A neutral dwelling stands there.');
  }
  const chosenTerrain = move.terrain ?? null;
  if (fromHex === hex && chosenTerrain === null) {
    return moveRejected(state, 'That building is already there.');
  }

  // The terrain the hex ends up with.
  let terrain: Terrain;
  if (owner === 'Riverwalkers') {
    terrain = chosenTerrain ?? state.hexTerrain[hex]!;
    if (!isBasicTerrain(terrain)) {
      return moveRejected(state, 'The Riverwalkers build only on the basic terrains.');
    }
    if (!layoutNeighbors(state.layout, hex).some((n) => state.hexTerrain[n] === 'River')) {
      return moveRejected(state, 'The Riverwalkers build only beside a river.');
    }
  } else if (chosenTerrain !== null) {
    if (owner !== 'Shapeshifters') {
      return moveRejected(
        state,
        'Only the Shapeshifters and the Riverwalkers choose the terrain under a building.',
      );
    }
    if (!isBasicTerrain(chosenTerrain) || takenTerrains(state, owner).includes(chosenTerrain)) {
      return moveRejected(
        state,
        `The Shapeshifters can't stand on ${chosenTerrain}: it is another faction's.`,
      );
    }
    terrain = chosenTerrain;
  } else {
    const buildTerrain = playerBuildTerrain(player);
    if (buildTerrain === null) {
      return moveRejected(state, `The ${name(owner)} have no terrain to build on yet.`);
    }
    terrain = buildTerrain;
  }

  let next = state;
  if (fromHex >= 0) {
    const nextMap = next.map.slice();
    nextMap[fromHex] = null;
    next = { ...next, map: nextMap };
  } else {
    const nextBank = bank.slice();
    nextBank[fromSlot] = null;
    next = withPlayer(next, withPlayerBank(player, piece.kind, nextBank));
  }
  const old = next.map[hex] ?? null;
  if (old !== null && !piecesEqual(old, piece)) {
    const clearedMap = next.map.slice();
    clearedMap[hex] = null;
    next = returnToBoard({ ...next, map: clearedMap }, old);
  }
  next = changeTerrain(next, hex, terrain, events);
  const placedMap = next.map.slice();
  placedMap[hex] = piece;
  next = { ...next, map: placedMap };
  if (owner === 'Riverwalkers') {
    next = unlockOnWheel(next, terrain);
  }
  return edited(next, events);
}

// A building off the map, back to the rightmost empty slot of its own bank.
function returnToBoard(state: GameState, piece: Piece): GameState {
  if (piece.kind === 'Landscape') return state; // no board: it is simply off the map
  const player = playerOf(state, piece.owner);
  const bank = playerBank(player, piece.kind);
  const slot = rightmostEmptySlot(bank)!; // it came out of this bank, so a slot is free
  const nextBank = bank.slice();
  nextBank[slot] = piece;
  return withPlayer(state, withPlayerBank(player, piece.kind, nextBank));
}

// Riverwalkers: a terrain their building stands on is unlocked; its wheel priest goes to the supply.
function unlockOnWheel(state: GameState, terrain: Terrain): GameState {
  const player = playerOf(state, 'Riverwalkers');
  const index = player.wheelPriests.findIndex((locked) => locked.terrain === terrain);
  if (index < 0) return state;
  return withPlayer(state, {
    ...player,
    wheelPriests: [...player.wheelPriests.slice(0, index), ...player.wheelPriests.slice(index + 1)],
    priestSupply: [...player.priestSupply, player.wheelPriests[index]!.priest],
  });
}

export function applyEditTerrain(state: GameState, move: EditTerrainMove): MoveResult {
  const refusal = checkEditing(state);
  if (refusal !== null) return refusal;
  if (!layoutContains(state.layout, move.hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (state.hexTerrain[move.hex] === 'River' || move.to === 'River') {
    return moveRejected(state, 'Rivers stay rivers, and land stays land.');
  }
  if (isHexOccupied(state, move.hex)) {
    return moveRejected(state, "Only an empty hex's terrain can be changed.");
  }
  const allowed =
    isBasicTerrain(move.to) ||
    (move.to === 'Ice' && state.players.some((p) => playerKind(p) === 'Ice')) ||
    (move.to === 'Volcano' && state.players.some((p) => playerKind(p) === 'Volcano'));
  if (!allowed) {
    return moveRejected(state, `No faction in this game makes ${move.to}.`);
  }
  if (state.hexTerrain[move.hex] === move.to) {
    return moveRejected(state, `That hex is already ${move.to}.`);
  }
  const events: GameEvent[] = [];
  return edited(changeTerrain(state, move.hex, move.to, events), events);
}

export function applyEditLandscape(state: GameState, move: EditLandscapeMove): MoveResult {
  const faction = move.player;
  const refusal = checkEditing(state, faction);
  if (refusal !== null) return refusal;
  if (!gameOptionsOf(state).landscapes) {
    return moveRejected(state, 'The special landscapes are not in this game.');
  }
  const piece = createPiece(faction, 'Landscape', 0);
  const from = landscapeHex(state, faction);
  const events: GameEvent[] = [];
  if (move.hex === null) {
    if (from === null) {
      return moveRejected(
        state,
        `The ${name(faction)}' ${landscapeName(state, faction)} is not on the map.`,
      );
    }
    const nextMap = state.map.slice();
    nextMap[from] = null;
    return edited({ ...state, map: nextMap }, events);
  }
  const hex = move.hex;
  if (!layoutContains(state.layout, hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (from === hex) {
    return moveRejected(state, 'It is already there.');
  }
  if (neutralsOf(state).hexes.includes(hex)) {
    return moveRejected(state, 'A neutral dwelling stands there.');
  }
  if (state.placedKeys.some((key) => key.hex === hex)) {
    return moveRejected(state, 'A key lies on that hex.');
  }
  const river = state.hexTerrain[hex] === 'River';
  if (landscapeOnRiver(state, faction) !== river) {
    return moveRejected(
      state,
      river
        ? `The ${name(faction)}' ${landscapeName(state, faction)} goes on land.`
        : `The ${name(faction)}' ${landscapeName(state, faction)} goes on a river hex.`,
    );
  }

  let next = state;
  if (from !== null) {
    const clearedMap = next.map.slice();
    clearedMap[from] = null;
    next = { ...next, map: clearedMap };
  }
  const there = next.map[hex] ?? null;
  if (there !== null) {
    const clearedMap = next.map.slice();
    clearedMap[hex] = null;
    next = returnToBoard({ ...next, map: clearedMap }, there);
  }
  const build = playerBuildTerrain(playerOf(next, faction));
  if (!river && faction !== 'ChaosMagicians' && build !== null) {
    next = changeTerrain(next, hex, build, events);
  } else if (faction === 'ChaosMagicians') {
    next = changeTerrain(next, hex, 'Wasteland', events);
  }
  const placedMap = next.map.slice();
  placedMap[hex] = piece;
  next = { ...next, map: placedMap };
  events.push({ kind: 'LandscapePlaced', landscape: piece, hex });
  return edited(next, events);
}

// ---------- Keys and towns ----------

export function applyEditPlaceKey(state: GameState, move: EditPlaceKeyMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  if (move.token < 0 || move.token >= KEY_TILE_COUNT) {
    return moveRejected(state, 'There is no such key token.');
  }
  const stack = state.keyBank[move.token]!;
  if (stack.length === 0) {
    return moveRejected(state, 'That key token has run out.');
  }
  if (!layoutContains(state.layout, move.hex)) {
    return moveRejected(state, 'There is no such hex.');
  }
  if (state.placedKeys.some((key) => key.hex === move.hex)) {
    return moveRejected(state, 'There is already a key on that hex.');
  }
  const onRiver = state.hexTerrain[move.hex] === 'River';
  if (
    onRiver &&
    !(
      move.player === 'Mermaids' &&
      layoutNeighbors(state.layout, move.hex).some((n) => ownsBuildingAt(state, move.player, n))
    )
  ) {
    return moveRejected(
      state,
      'Only the Mermaids place a key on a river hex, beside their buildings.',
    );
  }
  if (!onRiver && !ownsBuildingAt(state, move.player, move.hex)) {
    return moveRejected(state, `A key goes on one of the ${name(move.player)}' buildings.`);
  }

  const tile = stack[stack.length - 1]!;
  const player = playerOf(state, move.player);
  const nextKeyBank = state.keyBank.slice();
  nextKeyBank[move.token] = stack.slice(0, -1);
  const next: GameState = {
    ...withPlayer(state, { ...player, keys: player.keys + KEY_TILES[move.token]!.keys }),
    keyBank: nextKeyBank,
    placedKeys: [...state.placedKeys, { tile, owner: move.player, hex: move.hex }],
  };
  const group = townGroups(next, move.player).find((g) => g.includes(move.hex))!;
  const keyHexes = keyHexesIn(next, move.player, group);
  if (!keysFit(next, move.player, group, keyHexes)) {
    return moveRejected(
      state,
      keyHexes.length === 1
        ? `Those buildings are not a town: it needs ${townPowerNeeded(state, move.player)} power and ${CONFIG.townBuildings} buildings (${CONFIG.townBuildingsWithSanctuary} with the sanctuary).`
        : `Those buildings can't hold another key: they could not have been formed as ${keyHexes.length} separate towns.`,
    );
  }
  return edited(next);
}

export function applyEditRemoveKey(state: GameState, move: EditRemoveKeyMove): MoveResult {
  const refusal = checkEditing(state);
  if (refusal !== null) return refusal;
  const index = state.placedKeys.findIndex((key) => key.hex === move.hex);
  if (index < 0) {
    return moveRejected(state, 'There is no key on that hex.');
  }
  return edited(removeKey(state, index));
}

// The key back on top of its stack in the bank; its faction loses the keys it gave.
export function removeKey(state: GameState, index: number): GameState {
  const key = state.placedKeys[index]!;
  const owner = playerOf(state, key.owner);
  const nextKeyBank = state.keyBank.slice();
  nextKeyBank[key.tile.id] = [...state.keyBank[key.tile.id]!, key.tile];
  return {
    ...withPlayer(state, { ...owner, keys: owner.keys - KEY_TILES[key.tile.id]!.keys }),
    placedKeys: [...state.placedKeys.slice(0, index), ...state.placedKeys.slice(index + 1)],
    keyBank: nextKeyBank,
  };
}

// ---------- Round, pass tiles, marks ----------

export function applySetRound(state: GameState, move: SetRoundMove): MoveResult {
  const refusal = checkEditing(state);
  if (refusal !== null) return refusal;
  if (move.round < 1 || move.round > CONFIG.rounds) {
    return moveRejected(state, 'There is no such round.');
  }
  if (move.round === state.round) {
    return moveRejected(state, `Round ${move.round} is already the current round.`);
  }
  return edited({ ...state, round: move.round });
}

export function applyEditPassTile(state: GameState, move: EditPassTileMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  const slot = state.passTileBank.indexOf(move.tile);
  if (slot < 0) {
    return moveRejected(state, 'That pass tile is not in the bank.');
  }
  const player = playerOf(state, move.player);
  const nextBank = state.passTileBank.slice();
  nextBank[slot] = player.passTile;
  return edited({
    ...withPlayer(state, { ...player, passTile: move.tile }),
    passTileBank: nextBank,
  });
}

export function applyEditPassTileCoins(state: GameState, move: EditPassTileCoinsMove): MoveResult {
  const refusal = checkEditing(state);
  if (refusal !== null) return refusal;
  if (!state.passTileBank.includes(move.tile)) {
    return moveRejected(state, 'That pass tile is not in the bank.');
  }
  const current = state.passTileCoins[move.tile]!;
  const coins = Math.max(0, current + move.delta);
  if (coins === current) {
    return moveRejected(
      state,
      move.delta === 0 ? 'Nothing to change.' : 'That pass tile has no coins on it.',
    );
  }
  const nextCoins = state.passTileCoins.slice();
  nextCoins[move.tile] = coins;
  return edited({ ...state, passTileCoins: nextCoins });
}

export function applyMarkPassed(state: GameState, move: MarkPassedMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  if (move.passed === hasPassed(state, move.player)) {
    return moveRejected(
      state,
      `The ${name(move.player)} are already ${move.passed ? 'passed' : 'still in the round'}.`,
    );
  }
  const order = move.passed
    ? [...state.passOrder, move.player]
    : state.passOrder.filter((f) => f !== move.player);
  return edited({ ...state, passOrder: order });
}

export function applyTogglePowerAction(state: GameState, move: TogglePowerActionMove): MoveResult {
  const refusal = checkEditing(state);
  if (refusal !== null) return refusal;
  if (move.action < 0 || move.action >= POWER_ACTION_COUNT) {
    return moveRejected(state, 'There is no such power action.');
  }
  const taken = state.powerActionsTaken.includes(move.action)
    ? state.powerActionsTaken.filter((a) => a !== move.action)
    : [...state.powerActionsTaken, move.action];
  return edited({ ...state, powerActionsTaken: taken });
}

export function applyToggleBonusAction(state: GameState, move: ToggleBonusActionMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  const idx = player.bonusActionsUsed.findIndex((b) => bonusActionIdsEqual(b, move.bonus));
  if (idx >= 0) {
    return edited(
      withPlayer(state, {
        ...player,
        bonusActionsUsed: [
          ...player.bonusActionsUsed.slice(0, idx),
          ...player.bonusActionsUsed.slice(idx + 1),
        ],
      }),
    );
  }
  const problem = bonusActionProblem(state, move.player, move.bonus);
  if (problem !== null) return moveRejected(state, problem);
  return edited(
    withPlayer(state, { ...player, bonusActionsUsed: [...player.bonusActionsUsed, move.bonus] }),
  );
}

// Why this bonus action can't have been used this round, or null: the faction must have it, the Witches' stronghold
// action needs at least 3 buildings, and the Swarmlings' can't have been used with just one dwelling and the
// stronghold.
export function bonusActionProblem(
  state: GameState,
  faction: Faction,
  bonus: BonusActionId,
): string | null {
  if (!playerHasUnlocked(playerOf(state, faction), bonus)) {
    return `The ${name(faction)} don't have that bonus action.`;
  }
  if (bonus.source !== 'Stronghold') return null;
  const kinds = hexesBuiltOnBy(state, faction).map((hex) => state.map[hex]!.kind);
  if (faction === 'Witches' && kinds.length < 3) {
    return "The Witches' stronghold action needs at least 3 of their buildings on the map.";
  }
  if (
    faction === 'Swarmlings' &&
    kinds.length === 2 &&
    kinds.includes('Dwelling') &&
    kinds.includes('Stronghold')
  ) {
    return "The Swarmlings' stronghold action can't have been used with only one dwelling and their stronghold.";
  }
  return null;
}

// ---------- Wheels ----------

export function applyEditWheel(state: GameState, move: EditWheelMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Riverwalkers') {
    return moveRejected(state, 'Only the Riverwalkers have a terrain wheel to lock and unlock.');
  }
  if (!isBasicTerrain(move.terrain)) {
    return moveRejected(state, 'Only the basic terrains are on the wheel.');
  }
  const player = playerOf(state, move.player);
  if (player.wheelPriests.some((locked) => locked.terrain === move.terrain)) {
    return edited(unlockOnWheel(state, move.terrain));
  }
  if (hexesBuiltOnBy(state, move.player).some((hex) => state.hexTerrain[hex] === move.terrain)) {
    return moveRejected(
      state,
      `The Riverwalkers have a building on ${move.terrain}, so it stays unlocked.`,
    );
  }
  if (player.priestSupply.length === 0) {
    return moveRejected(state, 'The Riverwalkers have no priest in their supply to lock it with.');
  }
  const priest = player.priestSupply[player.priestSupply.length - 1]!;
  return edited(
    withPlayer(state, {
      ...player,
      priestSupply: player.priestSupply.slice(0, -1),
      wheelPriests: [...player.wheelPriests, { terrain: move.terrain, priest }],
    }),
  );
}

export function applyEditHome(state: GameState, move: EditHomeMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Shapeshifters') {
    return moveRejected(state, 'Only the Shapeshifters move their home terrain.');
  }
  if (!isBasicTerrain(move.terrain) || takenTerrains(state, move.player).includes(move.terrain)) {
    return moveRejected(state, `${move.terrain} is another faction's terrain.`);
  }
  if (playerOf(state, move.player).shapeshifterHome === move.terrain) {
    return moveRejected(state, `The Shapeshifters' home is already ${move.terrain}.`);
  }
  return edited(
    withPlayer(state, { ...playerOf(state, move.player), shapeshifterHome: move.terrain }),
  );
}

// ---------- Fan factions ----------

export function applyEditLava(state: GameState, move: EditLavaMove): MoveResult {
  const refusal = checkEditing(state, 'KingdomOfEmber');
  if (refusal !== null) return refusal;
  if (
    !layoutContains(state.layout, move.hex) ||
    !ownsBuildingAt(state, 'KingdomOfEmber', move.hex)
  ) {
    return moveRejected(state, `Lava goes under one of the ${name('KingdomOfEmber')}' structures.`);
  }
  const lava = state.lava
    ? state.lava.slice()
    : Array.from({ length: layoutHexCount(state.layout) }, () => 0);
  lava[move.hex] = lava[move.hex]! + 1;
  return edited({ ...state, lava });
}

export function applyEditWyrmToken(state: GameState, move: EditWyrmTokenMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'ChildrenOfTheWyrm') {
    return moveRejected(state, 'Only the Children of the Wyrm put power tokens on rivers.');
  }
  if (!layoutContains(state.layout, move.hex) || state.hexTerrain[move.hex] !== 'River') {
    return moveRejected(state, 'Power tokens go on river hexes.');
  }
  if (wyrmTokenHexes(state).includes(move.hex)) {
    return moveRejected(state, 'A power token already lies there.');
  }
  let power = playerOf(state, move.player).power;
  if (move.fromBowl < 1 || move.fromBowl > 3 || bowl(power, move.fromBowl) === 0) {
    return moveRejected(state, 'That bowl is empty.');
  }
  power =
    move.fromBowl === 1
      ? { ...power, bowl1: power.bowl1 - 1 }
      : move.fromBowl === 2
        ? { ...power, bowl2: power.bowl2 - 1 }
        : { ...power, bowl3: power.bowl3 - 1 };
  return edited({
    ...withPlayer(state, { ...playerOf(state, move.player), power }),
    wyrmTokens: [...wyrmTokenHexes(state), move.hex],
  });
}

export function applyEditRock(state: GameState, move: EditRockMove): MoveResult {
  const refusal = checkEditing(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Geologists') {
    return moveRejected(state, 'Only the Geologists have glowing rocks.');
  }
  const events: GameEvent[] = [];
  const next = useRockSpade(state, move.player, move.terrain, events);
  if (next === null) {
    return moveRejected(state, ROCK_RULE);
  }
  return edited(next, events);
}

// ---------- Done ----------

export function applyFinishSetup(state: GameState): MoveResult {
  const refusal = checkEditing(state);
  if (refusal !== null) return refusal;
  const issues = setupIssues(state);
  if (issues.length > 0) {
    return moveOkWithIssues(
      state,
      [],
      issues.map((message) => ({ severity: 'Error', message })),
    );
  }
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  return moveOkWithIssues(beginOrdering(state, events, warnings), events, warnings);
}
