import { CONFIG } from '../data/config';
import { TRACK_INDEX, TRACKS, type Faction } from '../data/enums';
import { factionMaxShipping, factionMaxSpadeUpgrades } from '../data/factions';
import { favorPassVictoryPoints, FAVORS } from '../data/favors';
import { landscapeCountsAs } from '../data/landscape-sets';
import { LANDSCAPES_CONFIG } from '../data/landscapes';
import { PASS_TILES } from '../data/pass-tiles';
import { ROUND_TILES, type RoundTileDefinition } from '../data/round-tiles';
import type { GameEvent, PointsArea, PowerSource } from '../moves/game-events';
import {
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type { EndTurnMove, PassMove, PickPassTileMove, TakeHeldPowerMove } from '../moves/moves';
import { finishEndGame } from '../record/end-game';
import {
  gameOptionsOf,
  hasLandscape,
  hasPassed,
  isInGame,
  isPlanning,
  playerOf,
  turnQueue,
  withPlayer,
  type GameState,
} from '../state/game-state';
import {
  addIncome,
  createIncome,
  isZeroIncome,
  multiplyIncome,
  ZERO_INCOME,
  type Income,
} from '../state/income';
import { playerIncome, playerStrongholdBuilt, type PlayerState } from '../state/player-state';
import { strongholdHex } from './building';
import { checkAction, checkOffersAnswered, checkTurn, midAction } from './checks';
import { gainPriest, returnPriestsFromReturningSlots } from './cults';
import { archivistsPower, openSafe, owesBetweenRounds, takeArchivistsTile } from './fan-factions';
import { isIkm, passedWithLandscape } from './landscapes-ikm';
import { landscapeIncome, timeRiftIncome, timeRiftSpades } from './landscapes-nafghar';
import { endFreeTurn } from './modes';
import { addTokens, gainPower } from './power';
import { gainVictoryPoints, name } from './rules';
import { gainSpades } from './terrain';
import { buildingGroups, ownsBuildingAt } from './towns';

// ---------- Ending a turn ----------

export function applyEndTurn(state: GameState, move: EndTurnMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  if (isPlanning(state)) {
    return endFreeTurn(state, move.player);
  }
  // After the first of the Chaos Magicians' two actions the turn may end, giving up the second.
  const secondGivenUp = !state.actionTaken && (state.actionsOwed === 1 || state.portalActionAdded);
  if (!state.actionTaken && !secondGivenUp) {
    return moveRejected(
      state,
      `The ${name(move.player)} must take an action (or pass) before ending their turn.`,
    );
  }
  const unfinished = midAction(state, move.player, true);
  if (unfinished !== null) return unfinished;

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  if (secondGivenUp) {
    warnings.push({
      severity: 'Note',
      message: `The ${name(move.player)} end their turn without taking their second action.`,
    });
  }
  state = releaseHeldPower(state, move.player, events);
  // Priest exchanges the Darklings did not make are lost with the turn.
  const ended: GameState = {
    ...withPlayer(state, {
      ...playerOf(state, move.player),
      priestExchangesLeft: 0,
      hourglassResting: false,
    }),
    actionTaken: false,
    actionsOwed: 0,
  };
  let next = returnPriestsFromReturningSlots(ended, events);

  if (next.passOrder.length === next.players.length) {
    next = endRound(next, events, warnings); // everyone has passed
  } else {
    const following = nextPlayer(next);
    next = { ...next, activePlayer: following };
  }
  return moveOkWithIssues(next, events, warnings);
}

// The stronghold's power and tokens, a reward after the action: taken when the player chooses, once
// the action's power offers are answered, before, between or after the other rewards and conversions (as on BGA:
// after the town and a conversion in 241070597, before the town in 717052298); at the latest at End turn.
export function applyTakeHeldPower(state: GameState, move: TakeHeldPowerMove): MoveResult {
  const refusal = checkTurn(state, move.player) ?? checkOffersAnswered(state);
  if (refusal !== null) return refusal;
  const p = playerOf(state, move.player);
  if (p.powerHeld === 0 && p.tokensHeld === 0) {
    return moveRejected(state, `The ${name(move.player)} have no stronghold power to take.`);
  }
  const events: GameEvent[] = [];
  return moveOkWithIssues(releaseHeldPower(state, move.player, events), events, NO_ISSUES);
}

// Power held for after the action (PlayerState.powerHeld): TakeHeldPower, or End turn for what is left.
// New tokens held (PlayerState.tokensHeld) go into bowl 1 first.
export function releaseHeldPower(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
): GameState {
  const player = playerOf(state, faction);
  if (player.powerHeld === 0 && player.tokensHeld === 0) return state;
  let next = withPlayer(state, { ...player, powerHeld: 0, tokensHeld: 0 });
  if (player.tokensHeld > 0) {
    next = addTokens(next, faction, 1, player.tokensHeld, events);
  }
  if (player.powerHeld > 0) {
    next = gainPower(next, faction, player.powerHeld, 'Stronghold', events);
  }
  return next;
}

// Who acts after the active player: the next one still in the round (second in turnQueue),
// or the active player again if they are the only one still in.
function nextPlayer(state: GameState): Faction {
  const queue = turnQueue(state);
  if (queue.length > 1) return queue[1]!;
  const active = state.activePlayer!;
  if (!hasPassed(state, active)) return active;
  throw new Error('No player is left to take a turn.'); // a rules bug, not a user error
}

// ---------- Passing and pass tiles ----------

// Passing is the action. The player is out of the round from now on, but it stays their turn
// (they may still convert) until they end it.
// In rounds 1-5 the player also swaps their pass tile for one from the bank (taking its coins);
// in the last round no tile is taken, and the tiles they hold go back to the bank once they have scored (less
// clutter on the boards at the game's end).
export function applyPass(state: GameState, move: PassMove): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  if (state.actionsOwed === 2 && !state.portalActionAdded) {
    return moveRejected(
      state,
      `The ${name(move.player)} take their first action before passing (passing can be the second).`,
    );
  }

  const lastRound = state.round >= CONFIG.rounds;
  const passTile = move.passTile ?? null;
  const keepTile = move.keepTile ?? false;
  if (lastRound && passTile !== null) {
    return moveRejected(state, 'No pass tiles are taken in the last round.');
  }
  if (passTile !== null && !state.passTileBank.includes(passTile)) {
    return moveRejected(state, 'That pass tile is not in the bank.');
  }

  const warnings: Issue[] = [];
  const player = playerOf(state, move.player);
  const owesTile =
    !lastRound &&
    !keepTile &&
    (passTile === null || (move.player === 'Archivists' && playerStrongholdBuilt(player)));
  if (!lastRound && keepTile) {
    warnings.push({
      severity: 'Note',
      message: `The ${name(move.player)} passed without taking a pass tile, so they keep the one they have.`,
    });
  }

  let next: GameState = {
    ...state,
    passOrder: [...state.passOrder, move.player],
    actionTaken: true,
  };
  if (owesTile) {
    next = withPlayer(next, { ...playerOf(next, move.player), passTileOwed: true });
  }
  const events: GameEvent[] = [{ kind: 'Passed', player: move.player }];
  const heldTiles: number[] = [];
  if (player.passTile !== null) heldTiles.push(player.passTile);
  if (player.extraPassTile !== null) heldTiles.push(player.extraPassTile);

  // Snow Shamans: a free step on their shipping or spade track, before the turn ends; the pass scores after it
  // (as on BGA: 819403314 #65, the shipping pass tile counting the new level).
  if (
    move.player === 'SnowShamans' &&
    (player.shipping < factionMaxShipping(move.player) ||
      player.spadeUpgrades < factionMaxSpadeUpgrades(move.player))
  ) {
    next = withPlayer(next, {
      ...playerOf(next, move.player),
      freeUpgradeOwed: true,
      passScoringHeld: heldTiles,
    });
    events.push({ kind: 'FreeUpgradeOwed', faction: move.player });
  } else {
    next = scorePass(next, move.player, heldTiles, events);
  }

  // Archivists with their stronghold: two new tiles, each swapped for one they hold (the first, then the second);
  // the tiles they held when passing can't be taken back this time (heldPassTiles).
  if (owesTile && move.player === 'Archivists' && playerStrongholdBuilt(player)) {
    next = withPlayer(next, {
      ...playerOf(next, move.player),
      heldPassTiles: heldTiles,
      extraPassTileOwed: true,
    });
  } else if (passTile !== null) {
    next = takePassTile(next, move.player, passTile, events);
  }
  if (passTile !== null && playerOf(next, move.player).heldPassTiles !== null) {
    next = takeArchivistsTile(next, move.player, passTile, events);
  }
  if (lastRound) {
    next = returnPassTiles(next, move.player, events);
  }
  next = passedWithLandscape(next, move.player, events);

  return moveOkWithIssues(next, events, warnings);
}

// Victory points for passing, with the faction as it is in this state (the Snow Shamans: after their free step):
// favours that score trading posts, the pass tiles held when passing (heldTiles: given up by now if swapped in the
// pass), and the stronghold's. Each scored separately, from what scores it (and what it counts), for the view.
export function scorePass(
  state: GameState,
  faction: Faction,
  heldTiles: readonly number[],
  events: GameEvent[],
): GameState {
  let next = state;
  const player = playerOf(state, faction);
  let tradingPosts = 0;
  for (const piece of state.map) {
    if (piece !== null && piece.kind === 'TradingPost' && piece.owner === faction) {
      tradingPosts++;
    }
  }
  for (const favor of player.favorTiles) {
    next = gainVictoryPoints(
      next,
      faction,
      favorPassVictoryPoints(FAVORS[favor.id]!, tradingPosts),
      events,
      { kind: 'Favor', id: favor.id },
      { kind: 'Favor', id: favor.id },
    );
  }
  for (const held of heldTiles) {
    // As passTileVictoryPoints, a building at a time.
    const tile = PASS_TILES[held]!;
    for (let hex = 0; hex < state.map.length; hex++) {
      const piece = state.map[hex];
      if (
        piece !== null &&
        piece !== undefined &&
        piece.owner === faction &&
        tile.passScoredBuildings.includes(landscapeCountsAs(state, piece))
      ) {
        next = gainVictoryPoints(
          next,
          faction,
          tile.passVictoryPointsPerBuilding,
          events,
          { kind: 'PassTile', id: held },
          { kind: 'OnHex', hex },
        );
      }
    }
    next = gainVictoryPoints(
      next,
      faction,
      player.shipping * tile.passVictoryPointsPerShipping,
      events,
      { kind: 'PassTile', id: held },
      { kind: 'Shipping' },
    );
  }
  if (playerStrongholdBuilt(player)) {
    // From the stronghold's hex (the portrait if it isn't on the map, as in some tests).
    const shHex = strongholdHex(state, faction);
    const stronghold: PointsArea =
      shHex !== null ? { kind: 'OnHex', hex: shHex } : { kind: 'Portrait' };
    if (faction === 'Engineers') {
      for (const bridge of state.bridges) {
        if (
          bridge.owner === faction &&
          ownsBuildingAt(state, faction, bridge.hexA) &&
          ownsBuildingAt(state, faction, bridge.hexB)
        ) {
          next = gainVictoryPoints(
            next,
            faction,
            CONFIG.engineersVictoryPointsPerBridge,
            events,
            stronghold,
            { kind: 'OnBridge', bridge },
          );
        }
      }
    }
    if (faction === 'Djinni') {
      // 1 VP per priest of theirs on the tracks
      for (const track of TRACKS) {
        const zone = state.priestZones[TRACK_INDEX[track]]!;
        for (let slot = 0; slot < CONFIG.priestSlotsPerZone; slot++) {
          const priest = zone[slot];
          if (priest !== null && priest !== undefined && priest.owner === faction) {
            next = gainVictoryPoints(
              next,
              faction,
              CONFIG.djinniVictoryPointsPerPriest,
              events,
              stronghold,
              stronghold,
            );
          }
        }
      }
    }
    if (faction === 'Firewalkers') {
      // 1 VP per group of their structures (touching or bridged)
      for (const group of buildingGroups(state, faction)) {
        next = gainVictoryPoints(
          next,
          faction,
          CONFIG.firewalkersVictoryPointsPerGroup,
          events,
          stronghold,
          { kind: 'OnHex', hex: group[0]! },
        );
      }
    }
    if (faction === 'IceMaidens') {
      for (let hex = 0; hex < state.map.length; hex++) {
        const piece = state.map[hex];
        if (
          piece !== null &&
          piece !== undefined &&
          piece.kind === 'Temple' &&
          piece.owner === faction
        ) {
          next = gainVictoryPoints(
            next,
            faction,
            CONFIG.iceMaidensVictoryPointsPerTemple,
            events,
            stronghold,
            { kind: 'OnHex', hex },
          );
        }
      }
    }
  }

  return next;
}

// After passing: the new tile from the bank, swapped for the player's own. Conversions are still allowed
// afterwards, until End turn.
export function pickAfterPassing(state: GameState, move: PickPassTileMove): MoveResult {
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (!player.passTileOwed && !player.extraPassTileOwed) {
    return moveRejected(
      state,
      `The ${name(move.player)} pick a new pass tile after passing: click their own pass tile to pass.`,
    );
  }
  if (!state.passTileBank.includes(move.tile)) {
    return moveRejected(state, 'That pass tile is not in the bank.');
  }
  if (player.heldPassTiles !== null && player.heldPassTiles.includes(move.tile)) {
    return moveRejected(
      state,
      `The ${name(move.player)} can't take back a tile they held when passing.`,
    );
  }
  const events: GameEvent[] = [];
  if (player.heldPassTiles !== null) {
    // the Archivists taking two
    return moveOkWithIssues(
      takeArchivistsTile(state, move.player, move.tile, events),
      events,
      NO_ISSUES,
    );
  }
  let next = takePassTile(state, move.player, move.tile, events);
  next = withPlayer(next, { ...playerOf(next, move.player), passTileOwed: false });
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// The player takes this tile from the bank, with the coins on it. The tiles left close up to the left, so
// the bank has no gaps; the tile they held (if any) goes back at the right-hand end, after the others.
export function takePassTile(
  state: GameState,
  faction: Faction,
  tile: number,
  events: GameEvent[],
): GameState {
  const slot = state.passTileBank.indexOf(tile);
  const player = playerOf(state, faction);
  const coins = state.passTileCoins[tile]!;

  const left: (number | null)[] = [];
  for (const t of state.passTileBank) {
    if (t !== null && t !== tile) left.push(t);
  }
  events.push({ kind: 'PassTileTaken', faction, tile, fromSlot: slot, coins });
  if (player.passTile !== null) {
    left.push(player.passTile);
  }
  while (left.length < state.passTileBank.length) {
    left.push(null);
  }

  const nextCoins = state.passTileCoins.slice();
  nextCoins[tile] = 0;
  const next: GameState = {
    ...withPlayer(state, { ...player, passTile: tile, coins: player.coins + coins }),
    passTileBank: left,
    passTileCoins: nextCoins,
  };
  return archivistsPower(next, faction, coins, events);
}

// The player's pass tiles (the Archivists may hold two) back into the bank's free slots, after the tiles there.
function returnPassTiles(state: GameState, faction: Faction, events: GameEvent[]): GameState {
  const player = playerOf(state, faction);
  const held: number[] = [];
  if (player.passTile !== null) held.push(player.passTile);
  if (player.extraPassTile !== null) held.push(player.extraPassTile);
  if (held.length === 0) return state;
  const left: (number | null)[] = [];
  for (const t of state.passTileBank) {
    if (t !== null) left.push(t);
  }
  for (const tile of held) {
    events.push({ kind: 'PassTileReturned', faction, tile, toSlot: left.length });
    left.push(tile);
  }
  while (left.length < state.passTileBank.length) {
    left.push(null);
  }
  return {
    ...withPlayer(state, { ...player, passTile: null, extraPassTile: null }),
    passTileBank: left,
  };
}

export function addCoinsToBankPassTiles(state: GameState): GameState {
  const coins = state.passTileCoins.slice();
  for (const tile of state.passTileBank) {
    if (tile !== null) {
      coins[tile] = coins[tile]! + CONFIG.passTileCoinsPerRound;
    }
  }
  return { ...state, passTileCoins: coins };
}

// ---------- The end of a round ----------

// Everyone has passed. Either the game ends, or the pass order becomes the next round's turn order.
export function endRound(state: GameState, events: GameEvent[], warnings: Issue[]): GameState {
  events.push({ kind: 'RoundEnded', round: state.round });

  // After the last round: final scoring instead of the round tile's reward.
  if (state.round >= CONFIG.rounds) {
    return finishEndGame({ ...state, activePlayer: null }, events);
  }

  // The pass order becomes the next round's turn order (without variable turn order: the first to pass starts it,
  // the others follow round the table). Then this round's tile rewards positions on its track, the bank's pass
  // tiles gain coins, and any round-end transforms are made.
  let order: readonly Faction[];
  if (gameOptionsOf(state).variableTurnOrder) {
    order = state.passOrder;
  } else {
    const firstIdx = state.turnOrder.indexOf(state.passOrder[0]!);
    order = [...state.turnOrder.slice(firstIdx), ...state.turnOrder.slice(0, firstIdx)];
  }
  let next: GameState = {
    ...state,
    turnOrder: order,
    passOrder: [],
    activePlayer: null,
  };
  next = roundEndRewards(next, events, warnings);
  next = addCoinsToBankPassTiles(next);
  // The Treasurers with their stronghold may put the cult reward's coins, workers and priests into their Safe
  // before it opens, so doubled at once (as on BGA): the round waits for their choice
  // (treasuryOfferAfter offers it; applyStoreInTreasury goes on).
  if (isInGame(state, 'Treasurers') && playerStrongholdBuilt(playerOf(state, 'Treasurers'))) {
    const was = playerOf(state, 'Treasurers');
    const now = playerOf(next, 'Treasurers');
    if (
      now.coins > was.coins ||
      now.workers > was.workers ||
      now.priests.length > was.priests.length
    ) {
      return { ...next, safeOpeningHeld: true };
    }
  }
  return continueAfterRoundEnd(next, events, warnings);
}

// What this round's tile will give the faction at the round's end as things stand (coins, workers, priests,
// power; not spades): nothing in the last round, outside the round's play (it is paid once the round ends), or for
// the Archivists. (The panel's income.)
export function roundEndIncome(state: GameState, faction: Faction): Income {
  if (
    state.phase !== 'Playing' ||
    state.round < 1 ||
    state.round >= CONFIG.rounds ||
    state.round > state.chosenRoundTiles.length ||
    faction === 'Archivists' ||
    !isInGame(state, faction)
  ) {
    return ZERO_INCOME;
  }
  return addIncome(
    roundEndIncomeForTile(state, faction, ROUND_TILES[state.chosenRoundTiles[state.round - 1]!]!),
    timeRiftIncome(state, faction),
  );
}

function roundEndTimes(player: PlayerState, tile: RoundTileDefinition): number {
  return tile.track !== null
    ? Math.floor(player.trackSteps[TRACK_INDEX[tile.track]]! / tile.stepsPerReward)
    : 0;
}

function roundEndIncomeForTile(
  state: GameState,
  faction: Faction,
  tile: RoundTileDefinition,
): Income {
  let priestsOnTracks = 0;
  for (const zone of state.priestZones) {
    for (const slot of zone) {
      if (slot !== null && slot.owner === faction) priestsOnTracks++;
    }
  }
  return addIncome(
    multiplyIncome(tile.reward, roundEndTimes(playerOf(state, faction), tile)),
    createIncome(tile.coinsPerPriestOnTracks * priestsOnTracks, 0, 0, 0),
  );
}

// This round's tile rewards every player once for each full stepsPerReward steps on its track
// (and with coins per priest on the tracks, for tiles that count those).
function roundEndRewards(state: GameState, events: GameEvent[], warnings: Issue[]): GameState {
  if (state.round < 1 || state.round > state.chosenRoundTiles.length) return state;
  const tile = ROUND_TILES[state.chosenRoundTiles[state.round - 1]!]!;

  let next = state;
  for (const faction of next.turnOrder) {
    if (faction === 'Archivists') continue; // they get no cult rewards
    const income = addIncome(
      roundEndIncomeForTile(next, faction, tile),
      timeRiftIncome(next, faction),
    );
    let spades =
      tile.spadesPerReward * roundEndTimes(playerOf(next, faction), tile) +
      timeRiftSpades(next, faction);
    if (isZeroIncome(income) && spades === 0) continue;

    events.push({ kind: 'RoundEndRewardReceived', faction, income, spades });
    next = receive(next, faction, income, 'RoundEnd', events, warnings);
    // The Giants need exactly 2 spades for any transform, and spades between rounds cannot be topped up.
    if (faction === 'Giants' && spades % CONFIG.giantsSpadesPerTransform !== 0) {
      const lost = spades % CONFIG.giantsSpadesPerTransform;
      warnings.push({
        severity: 'Note',
        message: `The Giants need ${CONFIG.giantsSpadesPerTransform} spades for every transform, so ${lost} spade${lost === 1 ? ' is' : 's are'} lost.`,
      });
      events.push({ kind: 'SpadesForfeited', faction, count: lost });
      spades -= lost;
    }
    // From the round tile and the player's marker on its track, as the coins and workers (the view's lights).
    next = gainSpades(
      next,
      faction,
      spades,
      events,
      warnings,
      { kind: 'RoundTile' },
      tile.track !== null ? { kind: 'Marker', track: tile.track } : { kind: 'RoundTile' },
    );
  }
  return next;
}

// The first player (in the next round's turn order) still holding round-end spades spends them (the Acolytes:
// still owing the cult steps their spades became, takes them); once nobody owes any, the next round begins.
export function continueAfterRoundEnd(
  state: GameState,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  const faction = state.turnOrder.find((f) => owesBetweenRounds(playerOf(state, f)));
  if (faction === undefined) {
    return beginRound(state, events, warnings);
  }
  return {
    ...state,
    phase: 'RoundEndSpades',
    activePlayer: faction,
    actionTaken: false,
    spadedHexes: [],
    skipUsed: false,
  };
}

// ---------- The start of a round: income ----------

// Starts the next round: everyone receives income, nobody has passed, first in turn order acts.
export function beginRound(state: GameState, events: GameEvent[], warnings: Issue[]): GameState {
  const round = state.round + 1;
  let next: GameState = {
    ...state,
    phase: 'Playing',
    round,
    passOrder: [],
    activePlayer: state.turnOrder[0] ?? null,
    actionTaken: false,
    powerActionsTaken: [], // every power action is available again
  };
  events.push({ kind: 'RoundStarted', round });
  // Dragonlords with their Lava Pond: a new token in bowl 3.
  if (isInGame(next, 'Dragonlords') && hasLandscape(next, 'Dragonlords') && !isIkm(next)) {
    next = addTokens(next, 'Dragonlords', 3, LANDSCAPES_CONFIG.dragonlordsTokensPerRound, events);
  }

  next = openSafe(next, events, warnings); // the Treasurers' Safe, doubled, before income
  for (const player of state.players) {
    const income = addIncome(playerIncome(player), landscapeIncome(next, player.faction));
    if (player.faction === 'Treasurers' && round < CONFIG.rounds) {
      // what may go into their Safe now
      next = {
        ...next,
        treasuryOffer: createIncome(income.coins, income.workers, income.priests, 0),
      };
    }
    events.push({ kind: 'IncomeReceived', faction: player.faction, income });
    // Every bonus action is available again.
    next = withPlayer(next, { ...playerOf(next, player.faction), bonusActionsUsed: [] });
    next = receive(next, player.faction, income, 'Income', events, warnings);
  }

  // Free play: begins with round 1 if Free was chosen before it; the faction selected stays selected.
  if (next.mode === 'Free' && next.planning === null) {
    const first = state.turnOrder[0] ?? null;
    next = {
      ...next,
      planning: {
        entryPlayer: first,
        entryActionTaken: false,
        entryActionsOwed: 0,
        entryRound: round,
        acted: [],
        selected: first,
      },
    };
    events.push({ kind: 'PlanningStarted', selected: first });
  }
  if (next.planning !== null && next.planning.selected !== null) {
    next = { ...next, activePlayer: next.planning.selected };
  }
  return next;
}

// Coins and workers are added; priests are gained one at a time (warning if the supply runs out);
// power is gained into the bowls.
export function receive(
  state: GameState,
  faction: Faction,
  income: Income,
  source: PowerSource,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  const player = playerOf(state, faction);
  let next = withPlayer(state, {
    ...player,
    coins: player.coins + income.coins,
    workers: player.workers + income.workers,
  });
  for (let i = 0; i < income.priests; i++) {
    next = gainPriest(next, faction, events, warnings);
  }
  if (income.power > 0) {
    next = gainPower(next, faction, income.power, source, events);
  }
  if (income.victoryPoints !== 0) {
    next = gainVictoryPoints(
      next,
      faction,
      income.victoryPoints,
      events,
      { kind: 'Portrait' },
      { kind: 'Portrait' },
    );
  }
  return next;
}
