import { CONFIG } from '../data/config';
import type { Faction, Reach, Terrain } from '../data/enums';
import { factionSpadesCostPriests } from '../data/factions';
import { landscapeName } from '../data/landscape-sets';
import { LANDSCAPES_CONFIG } from '../data/landscapes';
import { isBasicTerrain } from '../data/terrains';
import type { GameEvent, PointsArea } from '../moves/game-events';
import { moveOkWithIssues, moveRejected, type Issue, type MoveResult } from '../moves/move-result';
import type {
  BuildOnSpadedHexMove,
  FinishSpadesMove,
  SpendSpadesMove,
  TransformTerrainMove,
} from '../moves/moves';
import { hexName } from '../record/game-log';
import { multiplyCost } from '../state/cost';
import {
  hasLandscape,
  isHexOccupied,
  isInGame,
  playerOf,
  spadesPending,
  withPlayer,
  type GameState,
} from '../state/game-state';
import {
  playerCanBuildOn,
  playerKind,
  playerPay,
  playerSpadeCost,
  playerSpadePower,
  playerStrongholdBuilt,
} from '../state/player-state';
import { powerTotal } from '../state/power';
import { placeDwelling } from './building';
import { checkAction, checkHexTarget, checkTurn } from './checks';
import { gainPriest, payPriest } from './cults';
import {
  architectsDiscount,
  checkDwellingAvailable,
  checkSpadePower,
  dwellingCost,
  dwellingTerrain,
  giveUpRockSpades,
  oweLava,
  roundTilePoints,
} from './fan-factions';
import { spadesFor, spadingOpen, tunnelsBetweenRounds } from './landscapes';
import {
  flightSchoolBonus,
  isIkm,
  noteTerrainBefore,
  priestSpadePoints,
  winterfallRefusal,
} from './landscapes-ikm';
import { goldSeam } from './landscapes-nafghar';
import { addTokens, burnAndSpend, gainPower, removeTokens } from './power';
import { reachCost, reachOf, tracksThatCanPay, volcanoPrice } from './queries';
import { continueAfterRoundEnd } from './rounds';
import { debtWarning, gainVictoryPoints, name } from './rules';
import { adjacentHexes } from './towns';

// ---------- Transforming (the turn's action) ----------

export function applyTransformTerrain(state: GameState, move: TransformTerrainMove): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  const { refusal: hexRefusal, reach } = checkHexTarget(state, move.player, move.hex, true);
  if (hexRefusal !== null) return hexRefusal;

  const terrainRefusal = checkTransformTo(state, move.player, move.hex, move.to);
  if (terrainRefusal !== null) return terrainRefusal;
  const volcano = playerKind(playerOf(state, move.player)) === 'Volcano';
  if (volcano) {
    const priceRefusal = checkVolcanoPrice(state, move.player, move.hex);
    if (priceRefusal !== null) return priceRefusal;
  } else {
    const powerRefusal = checkSpadePower(
      state,
      move.player,
      spadesFor(state, move.player, move.hex, move.to) ?? 0,
    );
    if (powerRefusal !== null) return powerRefusal;
  }

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next = payForReach(state, move.player, move.hex, reach, events, warnings);
  next = volcano
    ? { ...makeVolcano(next, move.player, move.hex, events), actionTaken: true }
    : {
        ...transform(next, move.player, move.hex, move.to, 0, events, warnings),
        actionTaken: true,
      };
  warnings.push(...debtWarning(playerOf(next, move.player)));
  // Made home terrain: a dwelling may now be built there, paid (BuildOnSpadedHex), or the landscape placed
  // (PlaceLandscape), or Done gives that up. (Architects: not on a hex their bridges make cheaper: building there
  // with the discount is done by dragging, as BuildDwelling.)
  const buildable: GameState = { ...next, spadedHexes: [move.hex] };
  if (
    spadingOpen(buildable, move.player) &&
    architectsDiscount(state, move.player, move.hex) === 0
  ) {
    next = buildable;
  }
  return moveOkWithIssues(next, events, warnings);
}

// Turns the hex into `to` with spades: free ones first (up to freeSpades), the rest paid at the faction's
// spade cost (workers, or priests for the Darklings, who score for them). Then whatever spades trigger:
// the round tile's VP per spade (main phase only; not the Prospectors' golden spades), the Halflings' VP, the Alchemists' power (with their
// stronghold). Nothing happens if the hex already is `to`.
// discount: spades not needed at all (the Architects' bridges).
export function transform(
  state: GameState,
  faction: Faction,
  hex: number,
  to: Terrain,
  freeSpades: number,
  events: GameEvent[],
  warnings: Issue[],
  discount = 0,
): GameState {
  const needed = spadesFor(state, faction, hex, to) ?? 0;
  if (needed === 0) return state;
  const spades = Math.max(0, needed - discount);
  const free = Math.min(spades, freeSpades);
  let next = paySpades(state, faction, hex, spades - free, events, warnings);
  next = changeTerrain(next, hex, to, events);
  // The Prospectors' golden spades don't score the round tile's spades (as on BGA).
  if (faction !== 'Prospectors') {
    next = gainVictoryPoints(
      next,
      faction,
      spades * roundTilePoints(next, faction, (tile) => tile.victoryPointsPerSpade),
      events,
      { kind: 'RoundTile' },
      { kind: 'OnHex', hex },
    );
  }
  if (faction === 'Halflings') {
    next = gainVictoryPoints(
      next,
      faction,
      spades * CONFIG.halflingsVictoryPointsPerSpade,
      events,
      { kind: 'Portrait' },
      { kind: 'OnHex', hex },
    );
  }
  if (faction === 'Alchemists' && playerStrongholdBuilt(playerOf(next, faction))) {
    next = gainPower(next, faction, spades * CONFIG.alchemistsPowerPerSpade, 'Spades', events);
  }
  return next;
}

// Pays for this many spades: workers (debt allowed), or for the Darklings a priest each (2 VP each priest paid;
// without a ready priest the spade is still made, with a warning, like the upgrades' priests).
export function paySpades(
  state: GameState,
  faction: Faction,
  hex: number,
  spades: number,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  if (spades <= 0) return state;
  const player = playerOf(state, faction);
  if (faction === 'Enlightened') {
    // power instead of workers (checked beforehand: checkSpadePower)
    return burnAndSpend(state, faction, playerSpadePower(player) * spades, events) ?? state;
  }
  if (faction === 'Prospectors') {
    // golden spades: coins, each bringing 1 VP and 1 power
    let next = withPlayer(state, playerPay(player, multiplyCost(playerSpadeCost(player), spades)));
    next = gainVictoryPoints(
      next,
      faction,
      spades * CONFIG.prospectorsVictoryPointsPerSpade,
      events,
      { kind: 'Spades' },
      { kind: 'OnHex', hex },
    );
    return gainPower(next, faction, spades * CONFIG.prospectorsPowerPerSpade, 'Spades', events);
  }
  if (!factionSpadesCostPriests(faction)) {
    return withPlayer(state, playerPay(player, multiplyCost(playerSpadeCost(player), spades)));
  }
  // A priest not in hand is owed (priestDebt), and counts as paid.
  const paid = spades * CONFIG.darklingsPriestsPerSpade;
  let next = state;
  for (let i = 0; i < paid; i++) {
    next = payPriest(next, faction, events, warnings);
  }
  return gainVictoryPoints(
    next,
    faction,
    paid * priestSpadePoints(next, faction, hex),
    events,
    { kind: 'Portrait' },
    { kind: 'OnHex', hex },
  );
}

// A carpet flight or a tunnel to reach the hex: its cost (a priest; workers) and 4 VP. Nothing otherwise.
export function payForReach(
  state: GameState,
  faction: Faction,
  hex: number,
  reach: Reach,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  if (reach !== 'Carpet' && reach !== 'Tunnel') return state;
  let next: GameState = { ...state, skipUsed: true }; // not again in this action (Apply clears it when the next action begins)
  if (reach === 'Carpet') {
    for (let i = 0; i < CONFIG.fakirsCarpetPriests; i++) {
      next = payPriest(next, faction, events, warnings);
    }
    next = flightSchoolBonus(next, faction, hex, events);
    if (faction === 'Fakirs' && hasLandscape(next, faction) && !isIkm(next)) {
      const coins = playerOf(next, faction).coins + LANDSCAPES_CONFIG.fakirsCarpetCoins;
      next = withPlayer(next, { ...playerOf(next, faction), coins });
      events.push({ kind: 'CoinGained', faction, newCoins: coins });
    }
    return gainVictoryPoints(
      next,
      faction,
      CONFIG.carpetVictoryPoints,
      events,
      { kind: 'Portrait' },
      { kind: 'OnHex', hex },
    );
  }
  next = withPlayer(next, playerPay(playerOf(next, faction), reachCost(next, faction, reach)));
  return gainVictoryPoints(
    next,
    faction,
    CONFIG.tunnelVictoryPoints,
    events,
    { kind: 'Portrait' },
    { kind: 'OnHex', hex },
  );
}

// This faction can turn the hex into `to`: it is a basic terrain (Ice and Volcano never change again), and `to` is
// another basic terrain, or Ice for an ice faction. Volcano factions only make Volcano; the Riverwalkers never
// transform.
export function checkTransformTo(
  state: GameState,
  faction: Faction,
  hex: number,
  to: Terrain,
): MoveResult | null {
  const from = state.hexTerrain[hex]!;
  const player = playerOf(state, faction);
  const kind = playerKind(player);
  if (faction === 'Riverwalkers' || faction === 'Geologists') {
    return moveRejected(state, `The ${name(faction)} can't transform terrain.`);
  }
  if (faction === 'KingdomOfEmber') {
    return moveRejected(state, `The ${name(faction)} make Volcano only by letting the lava flow.`);
  }
  if (kind === 'Volcano' && to !== 'Volcano') {
    return moveRejected(state, `The ${name(faction)} only ever make hexes Volcano.`);
  }
  const allowed =
    isBasicTerrain(to) ||
    (to === 'Ice' && kind === 'Ice') ||
    (to === 'Volcano' && kind === 'Volcano');
  if (!allowed) {
    return moveRejected(
      state,
      `A hex can only be transformed into one of the seven basic terrains, not ${to}.`,
    );
  }
  if (!isBasicTerrain(from)) {
    return moveRejected(state, `${from} cannot be transformed.`);
  }
  if (from === to) {
    return moveRejected(state, `That hex is already ${to}.`);
  }
  return null;
}

// The hex becomes `to` (nothing happens if it already is). Spades and what they score are transform's.
export function changeTerrain(
  state: GameState,
  hex: number,
  to: Terrain,
  events: GameEvent[],
): GameState {
  const from = state.hexTerrain[hex]!;
  if (from === to) return state;
  events.push({ kind: 'TerrainTransformed', hex, from, to });
  const noted = noteTerrainBefore(state, hex, from);
  const nextTerrain = noted.hexTerrain.slice();
  nextTerrain[hex] = to;
  return { ...noted, hexTerrain: nextTerrain };
}

// ---------- Volcano ----------

// A volcano faction can pay to make this hex Volcano: enough power tokens (Dragonlords), or one track with enough
// steps (Acolytes).
export function checkVolcanoPrice(
  state: GameState,
  faction: Faction,
  hex: number,
): MoveResult | null {
  const price = volcanoPrice(state, faction, hex);
  if (price === null) {
    return moveRejected(state, `${state.hexTerrain[hex]} cannot be made Volcano.`);
  }
  if (faction === 'Dragonlords' && powerTotal(playerOf(state, faction).power) < price) {
    return moveRejected(
      state,
      `The ${name(faction)} need ${price} power token${price === 1 ? '' : 's'} to remove to make that hex Volcano.`,
    );
  }
  if (faction === 'Acolytes' && tracksThatCanPay(state, faction, price).length === 0) {
    return moveRejected(
      state,
      `The ${name(faction)} need ${price} steps on one track to pay to make that hex Volcano.`,
    );
  }
  return null;
}

// A volcano faction makes the hex Volcano (no spades, so nothing scores for spades): the Dragonlords remove power
// tokens for the game (lowest bowls first); the Acolytes owe steps from a track of their choice (PayCultSteps).
// The caller has checked the price can be paid (checkVolcanoPrice).
export function makeVolcano(
  state: GameState,
  faction: Faction,
  hex: number,
  events: GameEvent[],
): GameState {
  const price = volcanoPrice(state, faction, hex)!;
  const next = changeTerrain(state, hex, 'Volcano', events);
  if (faction === 'Dragonlords') {
    return removeTokens(next, faction, price, events);
  }
  if (faction === 'Firewalkers') {
    // VP (never behind their pyro token: Apply)
    return gainVictoryPoints(
      next,
      faction,
      -price,
      events,
      { kind: 'Portrait' },
      { kind: 'OnHex', hex },
    );
  }
  const p = playerOf(next, faction);
  return withPlayer(next, {
    ...p,
    cultStepsToPay: p.cultStepsToPay + price,
    volcanoStepsPaid: null,
  });
}

// ---------- Free spades ----------

// Spades gained, to spend at once (SpendSpades). Factions without spades get something else: the Dragonlords a new
// power token in bowl 1 per spade, the Acolytes a step per spade on a track of their choice (TakeCultStep); the
// Riverwalkers lose them. source, trigger: what gave them, for the view's light (SpadesGained; trigger null: the
// source).
export function gainSpades(
  state: GameState,
  faction: Faction,
  count: number,
  events: GameEvent[],
  warnings?: Issue[],
  source: PointsArea | null = null,
  trigger: PointsArea | null = null,
): GameState {
  if (count === 0) return state;
  state = goldSeam(state, faction, events); // Nafghar's Gold Seam: 2 coins
  // Not held for the factions below (they get something else); held, to spend, once past them.
  const gained = events.length;
  events.push({
    kind: 'SpadesGained',
    faction,
    count,
    source,
    trigger: trigger ?? source,
    held: false,
  });
  switch (faction) {
    case 'Dragonlords':
      return addTokens(state, faction, 1, count * CONFIG.dragonlordsTokensPerSpade, events);
    case 'Acolytes': {
      const steps = count * CONFIG.acolytesStepsPerSpade;
      for (let i = 0; i < steps; i++) {
        events.push({ kind: 'CultStepOwed', faction });
      }
      const p = playerOf(state, faction);
      return withPlayer(state, { ...p, cultStepsOwed: p.cultStepsOwed + steps });
    }
    case 'Prospectors': {
      // a priest for every spade, which still scores the round tile's spades (as on BGA)
      const w = warnings ?? [];
      for (let i = 0; i < count; i++) {
        state = gainPriest(state, faction, events, w);
      }
      return gainVictoryPoints(
        state,
        faction,
        count * roundTilePoints(state, faction, (tile) => tile.victoryPointsPerSpade),
        events,
        { kind: 'RoundTile' },
      );
    }
    case 'Firewalkers': {
      // the pyro token 4 back for each (never below 0)
      const player = playerOf(state, faction);
      const to = Math.max(0, player.pyro - count * CONFIG.firewalkersPyroPerSpade);
      events.push({ kind: 'PyroMoved', faction, from: player.pyro, to });
      return withPlayer(state, { ...player, pyro: to });
    }
    case 'KingdomOfEmber':
      // lava under a dwelling for each
      return oweLava(state, faction, count, false, events, warnings ?? null);
    case 'Geologists': {
      // a rock placed or removed for each (MoveRock)
      events.push({ kind: 'RockMovesOwed', faction, count });
      const p = playerOf(state, faction);
      return withPlayer(state, { ...p, rockMovesOwed: p.rockMovesOwed + count });
    }
    case 'Riverwalkers':
      events.push({ kind: 'SpadesForfeited', faction, count });
      warnings?.push({
        severity: 'Note',
        message: `The ${name(faction)} can't use spades, so ${count === 1 ? 'the spade is' : `the ${count} spades are`} lost.`,
      });
      return state;
  }
  events[gained] = {
    kind: 'SpadesGained',
    faction,
    count,
    source,
    trigger: trigger ?? source,
    held: true,
  };
  const p = playerOf(state, faction);
  return withPlayer(state, { ...p, spadesOwed: p.spadesOwed + count });
}

// Free spades go on a hex in range, turning it into any basic terrain. Free spades are used first;
// in the main phase any further spades the change needs may be paid for (workers), between rounds not.
// Each hex takes free spades once per batch, and must take at least one.
export function applySpendSpades(state: GameState, move: SpendSpadesMove): MoveResult {
  const refusal = checkSpending(state, move.player);
  if (refusal !== null) return refusal;
  const owed = playerOf(state, move.player).spadesOwed;
  if (owed === 0) {
    return moveRejected(
      state,
      `The ${name(move.player)} have no free spades left. Build on a highlighted hex, or press Done.`,
    );
  }
  // Carpets and tunnels reach hexes for spades during the round, not between rounds (except the Dwarves' tunnels
  // with their Great Tunnel).
  const { refusal: hexRefusal, reach } = checkHexTarget(
    state,
    move.player,
    move.hex,
    state.phase === 'Playing' || tunnelsBetweenRounds(state, move.player),
  );
  if (hexRefusal !== null) return hexRefusal;
  // The landscape placed with this batch's spades doesn't bring other hexes in range for the rest of the batch.
  if (state.landscapeBatchHex !== null) {
    const withoutLandscapeMap = state.map.slice();
    withoutLandscapeMap[state.landscapeBatchHex] = null;
    const withoutLandscape: GameState = { ...state, map: withoutLandscapeMap };
    if (reachOf(withoutLandscape, move.player, move.hex, !state.skipUsed) === 'None') {
      return moveRejected(
        state,
        `That hex is in range only through the ${landscapeName(state, move.player)} just placed with these spades.`,
      );
    }
  }
  if (state.spadedHexes.includes(move.hex)) {
    return moveRejected(state, 'Free spades have already been spent on that hex.');
  }
  const terrainRefusal = checkTransformTo(state, move.player, move.hex, move.to);
  if (terrainRefusal !== null) return terrainRefusal;

  const from = state.hexTerrain[move.hex]!;
  let spades = spadesFor(state, move.player, move.hex, move.to);
  if (spades === null) {
    return moveRejected(state, `The ${name(move.player)} can't make ${move.to} with spades.`);
  }
  // Architects, in the main phase, making the hex at the end of their bridge their home terrain: the bridge saves
  // spades, and a dwelling must then go there (as on BGA: 649833286 #342).
  const discount =
    state.phase === 'Playing' && playerCanBuildOn(playerOf(state, move.player), move.to)
      ? Math.min(spades, architectsDiscount(state, move.player, move.hex))
      : 0;
  spades -= discount;
  const free = Math.min(spades, owed);
  const paidSpades = spades - free;
  if (paidSpades > 0 && state.phase !== 'Playing') {
    return moveRejected(
      state,
      `That needs ${spades} spades but only ${owed} ${owed === 1 ? 'is' : 'are'} left: spades between rounds cannot be topped up.`,
    );
  }
  // Wisps' trading post spade: next to it (a bridge counts), exactly 1 spade.
  if (
    state.spadeAnchorHex !== null &&
    !adjacentHexes(state, move.player, state.spadeAnchorHex).includes(move.hex)
  ) {
    return moveRejected(
      state,
      `The ${name(move.player)}' free spade goes on a hex next to their new trading post.`,
    );
  }
  if (state.spadeAnchorHex !== null && paidSpades > 0) {
    return moveRejected(
      state,
      `The ${name(move.player)}' free spade can't be topped up: choose a terrain 1 spade away.`,
    );
  }
  const winterfall = winterfallRefusal(state, move);
  if (winterfall !== null) return winterfall;
  const powerRefusal = checkSpadePower(state, move.player, paidSpades);
  if (powerRefusal !== null) return powerRefusal;

  const events: GameEvent[] = [
    {
      kind: 'SpadesSpent',
      faction: move.player,
      hex: move.hex,
      from,
      to: move.to,
      freeSpades: free,
      paidSpades,
    },
  ];
  const warnings: Issue[] = [];
  let next = payForReach(state, move.player, move.hex, reach, events, warnings);
  next = transform(next, move.player, move.hex, move.to, free, events, warnings, discount);
  const pAfter = playerOf(next, move.player);
  next = {
    ...withPlayer(next, {
      ...pAfter,
      spadesOwed: owed - free,
      architectsBuildHex: discount > 0 ? move.hex : pAfter.architectsBuildHex,
    }),
    spadedHexes: [...next.spadedHexes, move.hex],
  };
  if (paidSpades > 0 || reach === 'Tunnel') {
    warnings.push(...debtWarning(playerOf(next, move.player)));
  }

  if (state.spadeAnchorHex !== null) {
    // Wisps: nothing is built there now
    next = finishSpading(next, move.player, events);
  } else if (playerOf(next, move.player).spadesOwed === 0) {
    next = endSpadingIfNothingLeft(next, move.player, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

// Main phase only, once every free spade is spent (or given up with Done): build on one hex just made home
// terrain (with free spades, a transform as the action, or the sandstorm). Ends the spending.
export function applyBuildOnSpadedHex(state: GameState, move: BuildOnSpadedHexMove): MoveResult {
  const dwelling = move.dwelling;
  if (dwelling.kind !== 'Dwelling') {
    return moveRejected(state, 'That piece is not a dwelling.');
  }
  const refusal = checkSpending(state, dwelling.owner);
  if (refusal !== null) return refusal;
  if (state.phase !== 'Playing') {
    return moveRejected(state, 'Spades from the end of a round do not allow building.');
  }
  const player = playerOf(state, dwelling.owner);
  if (player.spadesOwed > 0) {
    return moveRejected(
      state,
      `The ${name(dwelling.owner)} have free spades left: spend them first (or press Done to give them up), then build.`,
    );
  }
  if (!state.spadedHexes.includes(move.hex)) {
    return moveRejected(state, 'Only a hex just transformed with free spades can be built on now.');
  }
  if (player.architectsBuildHex !== null && player.architectsBuildHex !== move.hex) {
    return moveRejected(
      state,
      `The ${name(dwelling.owner)}' bridge saved spades on ${hexName(state, player.architectsBuildHex)}: their dwelling goes there.`,
    );
  }
  const bankRefusal = checkDwellingAvailable(state, dwelling);
  if (bankRefusal !== null) return bankRefusal;
  if (isHexOccupied(state, move.hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }
  const buildable =
    dwelling.owner === 'Changelings'
      ? state.hexTerrain[move.hex] === dwellingTerrain(state, dwelling)
      : playerCanBuildOn(player, state.hexTerrain[move.hex]!);
  if (!buildable) {
    return moveRejected(state, `Only ${dwellingTerrain(state, dwelling)} can be built on.`);
  }

  const events: GameEvent[] = [];
  let next = finishSpading(state, dwelling.owner, events);
  next = placeDwelling(
    next,
    dwelling,
    move.hex,
    dwellingCost(next, dwelling.owner, move.hex),
    events,
  );
  return moveOkWithIssues(next, events, debtWarning(playerOf(next, dwelling.owner)));
}

// Done: any spades left are lost; between rounds, the next player (or round) follows. In the main phase, with
// spades left and a hex already made home terrain, Done gives up only the spades: the dwelling may still be
// built (a second Done gives that up too).
export function applyFinishSpades(state: GameState, move: FinishSpadesMove): MoveResult {
  if (isInGame(state, move.player) && playerOf(state, move.player).rockMovesOwed > 0) {
    return giveUpRockSpades(state, move.player);
  }
  const refusal = checkSpending(state, move.player);
  if (refusal !== null) return refusal;

  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  const player = playerOf(state, move.player);
  const owed = player.spadesOwed;
  // The Architects' bridge saved spades on a hex: the dwelling there can't be given up (the spades left can).
  if (player.architectsBuildHex !== null && owed === 0) {
    return moveRejected(
      state,
      `The ${name(move.player)}' bridge saved spades on ${hexName(state, player.architectsBuildHex)}: build their dwelling there.`,
    );
  }
  if (state.phase === 'Playing' && owed > 0) {
    const spadesGone = withPlayer(state, { ...player, spadesOwed: 0 });
    if (spadingOpen(spadesGone, move.player)) {
      events.push({ kind: 'SpadesForfeited', faction: move.player, count: owed });
      return moveOkWithIssues(spadesGone, events, warnings);
    }
  }
  let next = finishSpading(state, move.player, events);
  if (next.phase === 'RoundEndSpades') {
    next = continueAfterRoundEnd(next, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

// The player is spending free spades now (the main phase after a spade bonus action, or between rounds).
export function checkSpending(state: GameState, player: Faction): MoveResult | null {
  if (state.phase === 'RoundEndSpades') {
    return player === state.activePlayer
      ? null
      : moveRejected(state, `It is the ${name(state.activePlayer)}' turn to spend spades.`);
  }
  const refusal = checkTurn(state, player);
  if (refusal !== null) return refusal;
  if (!spadesPending(state)) {
    return moveRejected(state, `The ${name(player)} have no free spades to spend.`);
  }
  return null;
}

// All free spades are spent. In the main phase the batch stays open if a dwelling could still be built
// on one of the hexes; otherwise it ends (and between rounds, play moves on).
export function endSpadingIfNothingLeft(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
  warnings: Issue[],
): GameState {
  if (state.phase === 'Playing' && spadingOpen(state, faction)) {
    return state;
  }
  const next = finishSpading(state, faction, events);
  return next.phase === 'RoundEndSpades' ? continueAfterRoundEnd(next, events, warnings) : next;
}

export function finishSpading(state: GameState, faction: Faction, events: GameEvent[]): GameState {
  const player = playerOf(state, faction);
  const owed = player.spadesOwed;
  if (owed > 0) {
    events.push({ kind: 'SpadesForfeited', faction, count: owed });
  }
  return {
    ...withPlayer(state, { ...player, spadesOwed: 0, architectsBuildHex: null }),
    spadedHexes: [],
    landscapeBatchHex: null,
    spadeAnchorHex: null,
    shippingBoost: false,
    rewardSpades: false,
    winterfallTempleHex: null,
  };
}
