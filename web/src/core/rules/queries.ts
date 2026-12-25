import { isUpgrade } from '../data/buildings';
import { CONFIG } from '../data/config';
import {
  TRACK_INDEX,
  TRACKS,
  type BonusActionId,
  type Faction,
  type PieceKind,
  type Reach,
  type Terrain,
  type Track,
} from '../data/enums';
import { factionBuildingCost } from '../data/factions';
import { FAVOR_COUNT } from '../data/favors';
import { layoutContains, layoutHexCount, layoutNeighbors } from '../data/map-layout';
import { POWER_ACTIONS } from '../data/power-actions';
import { isBasicTerrain, TERRAIN_WHEEL } from '../data/terrains';
import type { Destination, PieceOptions, TransformChoice } from '../moves/destinations';
import type { Move } from '../moves/moves';
import { addCost, createCost, multiplyCost, ZERO_COST, type Cost } from '../state/cost';
import {
  carpetRange,
  hexesBuiltOnBy,
  isInGame,
  isOthersHome,
  landscapeHex,
  playerOf,
  shippingOf,
  spadesPending,
  type GameState,
} from '../state/game-state';
import type { Piece } from '../state/piece';
import {
  playerBuildTerrain,
  playerHoldsFavor,
  playerHome,
  playerKind,
  playerNextBuilding,
  playerSpadeCost,
  playerStrongholdBuilt,
} from '../state/player-state';
import { architectsDiscount, dwellingCost, opponentNext } from './fan-factions';
import { LANDSCAPES_CONFIG } from '../data/landscapes';
import { spadesFor, tunnelsBetweenRounds } from './landscapes';
import { flightSchoolReaches, portalDiscount } from './landscapes-ikm';
import { insightExtra, lanternMarketCost } from './landscapes-nafghar';
import { applyMove } from './rules';
import { adjacentHexes } from './towns';

// ---------- Where a piece can go ----------

// Every destination this piece could legally be moved to right now, or a reason why there are none.
// Legality is decided by Apply itself: each candidate move is tried and its result kept or discarded.
// So this query can never disagree with the rules, because it IS the rules.
// Moves that are accepted with a warning (e.g. going into debt) count as legal.
export function legalDestinations(state: GameState, piece: Piece): PieceOptions {
  return options(
    state,
    candidateDestinations(state, piece.kind),
    (destination) => moveTo(state, piece, destination),
    'There is nowhere this piece can go.',
  );
}

// Every target this bonus action could legally be used on right now, or a reason why there are none.
// Decided by Apply, exactly like legalDestinations. Spade bonus actions and the double action have no target
// of their own: use BonusSpades (then SpendSpades for each hex) or BonusDoubleAction directly.
export function bonusOptions(
  state: GameState,
  faction: Faction,
  bonus: BonusActionId,
): PieceOptions {
  if (bonus.action === 'Shapeshift') {
    return {
      destinations: [],
      reason: 'The Shapeshifters choose a terrain for their home.',
    };
  }
  // The fan factions' stronghold actions have moves of their own (BonusMoveBridge, BonusRiverTokens, ...).
  if (
    bonus.action !== 'CultStep' &&
    bonus.action !== 'TwoCultSteps' &&
    bonus.action !== 'OneSpade' &&
    bonus.action !== 'TwoSpades' &&
    bonus.action !== 'SelkiesSpade' &&
    bonus.action !== 'BuildOnHomeTerrain' &&
    bonus.action !== 'FreeTradingPost' &&
    bonus.action !== 'DoubleAction' &&
    bonus.action !== 'Sandstorm'
  ) {
    return {
      destinations: [],
      reason: 'That bonus action has a move of its own.',
    };
  }
  const candidates: Destination[] =
    bonus.action === 'CultStep' || bonus.action === 'TwoCultSteps'
      ? TRACKS.map((track): Destination => ({ kind: 'Track', track }))
      : Array.from({ length: layoutHexCount(state.layout) }, (_, hex): Destination => ({
          kind: 'Hex',
          hex,
        }));
  return options(
    state,
    candidates,
    (destination) => bonusMove(faction, bonus, destination),
    'There is nowhere this bonus action can be used right now.',
  );
}

// The move that uses this bonus action on this target.
export function bonusMove(faction: Faction, bonus: BonusActionId, destination: Destination): Move {
  switch (bonus.action) {
    case 'CultStep':
    case 'TwoCultSteps':
      if (destination.kind === 'Track') {
        return {
          $type: 'BonusCultStep',
          player: faction,
          source: bonus.source,
          track: destination.track,
        };
      }
      break;
    case 'OneSpade':
    case 'TwoSpades':
    case 'SelkiesSpade':
      return { $type: 'BonusSpades', player: faction, source: bonus.source };
    case 'BuildOnHomeTerrain':
      if (destination.kind === 'Hex') {
        return { $type: 'BonusBuild', player: faction, source: bonus.source, hex: destination.hex };
      }
      break;
    case 'FreeTradingPost':
      if (destination.kind === 'Hex') {
        return {
          $type: 'BonusTradingPost',
          player: faction,
          source: bonus.source,
          hex: destination.hex,
        };
      }
      break;
    case 'DoubleAction':
      return { $type: 'BonusDoubleAction', player: faction, source: bonus.source };
    case 'Sandstorm':
      if (destination.kind === 'Hex') {
        return {
          $type: 'BonusSandstorm',
          player: faction,
          source: bonus.source,
          hex: destination.hex,
        };
      }
      break;
  }
  throw new RangeError(`Not a target for ${bonus.action}: ${JSON.stringify(destination)}`);
}

// Tries the move for every candidate and keeps the accepted ones (see legalDestinations).
// nowhere: the reason given when candidates fail for different reasons.
function options(
  state: GameState,
  candidates: readonly Destination[],
  moveFor: (destination: Destination) => Move,
  nowhere: string,
): PieceOptions {
  const legal: Destination[] = [];
  const refusals = new Set<string>();

  for (const destination of candidates) {
    const result = applyMove(state, moveFor(destination));
    if (result.accepted) {
      legal.push(destination);
    } else {
      for (const issue of result.issues) {
        if (issue.severity === 'Error') refusals.add(issue.message);
      }
    }
  }

  if (legal.length > 0) {
    return { destinations: legal, reason: null };
  }

  // If every candidate failed for the same reason (wrong turn, not the leftmost, ...) report it.
  // Different reasons for different candidates means the piece is fine but every spot is unavailable.
  const reason = refusals.size === 1 ? [...refusals][0]! : nowhere;
  return { destinations: [], reason };
}

// The move that puts this piece at this destination. The view uses this when a piece is dropped,
// so it never needs to know which Move type belongs to which kind of piece or which phase.
export function moveTo(state: GameState, piece: Piece, destination: Destination): Move {
  if (destination.kind === 'Hex') {
    const hex = destination.hex;
    if (state.phase === 'PlacingDwellings') {
      return { $type: 'PlaceStartingDwelling', dwelling: piece, hex }; // the Atlanteans' stronghold too
    }
    if (isUpgrade(piece.kind)) {
      return { $type: 'UpgradeBuilding', building: piece, hex };
    }
    if (piece.kind === 'Landscape') {
      return { $type: 'PlaceLandscape', player: piece.owner, hex };
    }
    // Just made home terrain (with spades, a transform or the sandstorm): the dwelling goes there as part of that.
    if (piece.kind === 'Dwelling' && spadesPending(state) && state.spadedHexes.includes(hex)) {
      return { $type: 'BuildOnSpadedHex', dwelling: piece, hex };
    }
    // Owed a free dwelling (the Wisps' Lake, the Snow Shamans' masses of Ice).
    if (piece.kind === 'Dwelling' && isInGame(state, piece.owner)) {
      const p = playerOf(state, piece.owner);
      if (p.lakeDwellingOwed || (p.iceMassesOwed !== null && p.iceMassesOwed.length > 0)) {
        return { $type: 'PlaceFreeDwelling', dwelling: piece, hex };
      }
    }
    return { $type: 'BuildDwelling', dwelling: piece, hex };
  }
  if (destination.kind === 'PriestSlot') {
    return {
      $type: 'PlacePriest',
      priest: piece,
      track: destination.track,
      slot: destination.slot,
    };
  }
  throw new RangeError(`Unknown destination type: ${JSON.stringify(destination)}`);
}

// Every spot a piece of this kind could conceivably go, legal or not.
// Buildings (dwellings and every upgrade) go on hexes; priests go in priest slots.
function candidateDestinations(state: GameState, kind: PieceKind): Destination[] {
  if (kind === 'Priest') {
    const list: Destination[] = [];
    for (const track of TRACKS) {
      for (let slot = 0; slot < CONFIG.priestSlotsPerZone; slot++) {
        list.push({ kind: 'PriestSlot', track, slot });
      }
    }
    return list;
  }
  const hexCount = layoutHexCount(state.layout);
  const list: Destination[] = [];
  for (let hex = 0; hex < hexCount; hex++) {
    list.push({ kind: 'Hex', hex });
  }
  return list;
}

// ---------- Transforming ----------

// Every terrain this hex can be turned into right now, each legal per Apply: with free spades while
// the player is spending them (SpendSpades), otherwise as the turn's action (TransformTerrain).
export function transformChoices(
  state: GameState,
  faction: Faction,
  hex: number,
): readonly TransformChoice[] {
  if (!layoutContains(state.layout, hex) || !isInGame(state, faction)) {
    return [];
  }
  const spending = spadesPending(state);
  const player = playerOf(state, faction);
  const reach = reachCost(
    state,
    faction,
    reachOf(
      state,
      faction,
      hex,
      !spending ||
        ((state.phase === 'Playing' || tunnelsBetweenRounds(state, faction)) && !state.skipUsed),
    ),
  );
  const choices: TransformChoice[] = [];
  // Volcano factions: only Volcano, for their own price (never with free spades: they get none).
  if (playerKind(player) === 'Volcano') {
    const volcano: Move = { $type: 'TransformTerrain', player: faction, hex, to: 'Volcano' };
    const price = volcanoPrice(state, faction, hex);
    if (!spending && price !== null && applyMove(state, volcano).accepted) {
      choices.push({
        to: 'Volcano',
        spades: 0,
        freeSpades: 0,
        cost: reach,
        move: volcano,
        volcanoPrice: price,
      });
    }
    return choices;
  }
  // The wheel's terrains, and Ice for the ice factions.
  const terrains: readonly Terrain[] =
    playerKind(player) === 'Ice' ? [...TERRAIN_WHEEL, 'Ice'] : TERRAIN_WHEEL;
  for (const to of terrains) {
    const spades = spadesFor(state, faction, hex, to);
    if (spades === null || spades === 0) continue;
    const move: Move = spending
      ? { $type: 'SpendSpades', player: faction, hex, to }
      : { $type: 'TransformTerrain', player: faction, hex, to };
    if (!applyMove(state, move).accepted) continue;
    const free = spending ? Math.min(spades, player.spadesOwed) : 0;
    choices.push({
      to,
      spades,
      freeSpades: free,
      cost: addCost(multiplyCost(playerSpadeCost(player), spades - free), reach),
      move,
      volcanoPrice: 0,
    });
  }
  return choices;
}

// While free spades are being spent: every hex they could go on now.
export function spadeTargets(state: GameState, faction: Faction): readonly number[] {
  const result: number[] = [];
  const hexCount = layoutHexCount(state.layout);
  for (let hex = 0; hex < hexCount; hex++) {
    if (transformChoices(state, faction, hex).length > 0) result.push(hex);
  }
  return result;
}

// While free spades are being spent in the main phase: the hexes a dwelling could now be built on.
// (Changelings with their stronghold: the dwelling beside it too.)
export function spadedBuildTargets(state: GameState, faction: Faction): readonly number[] {
  const player = playerOf(state, faction);
  const dwellings: Piece[] = [];
  const nextDwelling = playerNextBuilding(player, 'Dwelling');
  if (nextDwelling !== null) dwellings.push(nextDwelling);
  if (playerStrongholdBuilt(player) && player.extraDwelling !== null) {
    dwellings.push(player.extraDwelling);
  }
  const seen = new Set<number>();
  const result: number[] = [];
  for (const dwelling of dwellings) {
    for (const hex of state.spadedHexes) {
      if (
        !seen.has(hex) &&
        applyMove(state, { $type: 'BuildOnSpadedHex', dwelling, hex }).accepted
      ) {
        seen.add(hex);
        result.push(hex);
      }
    }
  }
  return result;
}

// Shapeshifters: the terrains their home could move to now: basic, and no faction's home terrain (their own included).
export function shapeshiftTargets(state: GameState, _faction?: Faction): readonly Terrain[] {
  return TERRAIN_WHEEL.filter((terrain) =>
    state.players.every((player) => playerHome(player) !== terrain),
  );
}

// ---------- Costs ----------

// What paying for every spade to turn this hex into `to` costs this faction (workers per spade, by its spade
// upgrades, or priests for the Darklings; the Giants always need 2 spades). Null if the hex cannot be turned
// into it (not a basic terrain). A carpet flight or tunnel to reach the hex is extra (reachCost).
export function transformCost(
  state: GameState,
  faction: Faction,
  hex: number,
  to: Terrain,
): Cost | null {
  const spades = spadesFor(state, faction, hex, to);
  return spades !== null ? multiplyCost(playerSpadeCost(playerOf(state, faction)), spades) : null;
}

// The same when a dwelling is built there (BuildDwelling): less the spades the Architects' bridges save (1 a bridge,
// 2 from Nafghar's Bridgehead), which count only then.
export function buildTransformCost(
  state: GameState,
  faction: Faction,
  hex: number,
  to: Terrain,
): Cost | null {
  const spades = spadesFor(state, faction, hex, to);
  return spades !== null
    ? multiplyCost(
        playerSpadeCost(playerOf(state, faction)),
        Math.max(0, spades - architectsDiscount(state, faction, hex)),
      )
    : null;
}

// Everything a dwelling on this hex costs this faction in coins, workers and priests: the dwelling, the spades to
// make it the terrain it builds on, and the carpet flight or tunnel if that is how the hex is reached. A volcano
// faction's price for making it Volcano is separate (volcanoPrice).
export function buildCost(state: GameState, faction: Faction, hex: number): Cost {
  const player = playerOf(state, faction);
  const build = playerBuildTerrain(player);
  const spades = build !== null ? spadesFor(state, faction, hex, build) : null;
  const spadePart =
    spades !== null
      ? multiplyCost(
          playerSpadeCost(player),
          Math.max(0, spades - architectsDiscount(state, faction, hex)),
        )
      : ZERO_COST;
  return addCost(
    addCost(dwellingCost(state, faction, hex), spadePart),
    reachCost(state, faction, reachOf(state, faction, hex, true)),
  );
}

// What upgrading the building on this hex to this kind costs. Only a trading post costs more
// when no opponent's building is next to the hex; the other upgrades cost the same anywhere.
export function upgradeCost(
  state: GameState,
  kind: PieceKind,
  faction: Faction,
  hex: number,
): Cost {
  const lantern = lanternMarketCost(state, kind, faction, hex);
  if (lantern !== null) return lantern;
  const cost = addCost(
    factionBuildingCost(faction, kind),
    portalDiscount(state, kind, faction, hex),
  );
  if (kind !== 'TradingPost' && faction !== 'ChildrenOfTheWyrm') {
    return cost;
  }
  return opponentNext(state, faction, hex) ? cost : addCost(cost, createCost(cost.coins, 0));
}

// What making this hex Volcano costs this volcano faction: power tokens removed (Dragonlords) or steps paid from
// one track (Acolytes); more if it is another faction's home terrain. Null for other factions, or a hex that
// can't become Volcano (not a basic terrain).
export function volcanoPrice(state: GameState, faction: Faction, hex: number): number | null {
  if (
    !layoutContains(state.layout, hex) ||
    !isInGame(state, faction) ||
    !isBasicTerrain(state.hexTerrain[hex]!)
  ) {
    return null;
  }
  const home = isOthersHome(state, faction, state.hexTerrain[hex]!);
  switch (faction) {
    case 'Dragonlords':
      return home ? CONFIG.dragonlordsVolcanoHomeTokens : CONFIG.dragonlordsVolcanoTokens;
    case 'Acolytes':
      return home ? CONFIG.acolytesVolcanoHomeSteps : CONFIG.acolytesVolcanoSteps;
    case 'Firewalkers':
      return home ? CONFIG.firewalkersVolcanoHomePoints : CONFIG.firewalkersVolcanoPoints;
    default:
      return null; // the Kingdom of Ember: only by letting the lava flow
  }
}

// Acolytes: the tracks they could pay these steps from now (each has at least that many).
export function tracksThatCanPay(
  state: GameState,
  faction: Faction,
  steps: number,
): readonly Track[] {
  const player = playerOf(state, faction);
  return TRACKS.filter((track) => player.trackSteps[TRACK_INDEX[track]]! >= steps);
}

// Riverwalkers: what unlocking this terrain costs: 1 coin, or 2 if it is another faction's home terrain.
export function unlockCost(state: GameState, faction: Faction, terrain: Terrain): number {
  return isOthersHome(state, faction, terrain)
    ? CONFIG.riverwalkersUnlockHomeCoins
    : CONFIG.riverwalkersUnlockCoins;
}

// What this power action costs this faction (the Yetis pay 1 less).
export function powerActionCost(state: GameState, faction: Faction, action: number): number {
  return (
    Math.max(
      0,
      POWER_ACTIONS[action]!.cost - (faction === 'Yetis' ? CONFIG.yetisPowerActionDiscount : 0),
    ) + insightExtra(state, faction)
  );
}

// Could this faction take this power action this round, as far as who has taken it goes? The Yetis, with their
// stronghold, may take any; everyone else only one nobody has taken.
export function powerActionOpen(state: GameState, faction: Faction, action: number): boolean {
  return (
    !state.powerActionsTaken.includes(action) ||
    (faction === 'Yetis' &&
      isInGame(state, faction) &&
      playerStrongholdBuilt(playerOf(state, faction)))
  );
}

// The extra cost of reaching a hex this way: a priest for the Fakirs' carpet, workers for the Dwarves' tunnel.
export function reachCost(state: GameState, faction: Faction, reach: Reach): Cost {
  switch (reach) {
    case 'Carpet':
      return createCost(0, 0, CONFIG.fakirsCarpetPriests);
    case 'Tunnel':
      return state.phase === 'RoundEndSpades'
        ? ZERO_COST
        : createCost(0, tunnelWorkers(state, faction));
    default:
      return ZERO_COST;
  }
}

function tunnelWorkers(state: GameState, faction: Faction): number {
  return playerStrongholdBuilt(playerOf(state, faction))
    ? CONFIG.dwarvesTunnelWorkersWithStronghold
    : CONFIG.dwarvesTunnelWorkers;
}

// Can this faction take this favour (ignoring whose turn it is)? Some must be left, and nobody
// may hold two of the same favour.
export function canTakeFavor(state: GameState, faction: Faction, id: number): boolean {
  return (
    id >= 0 &&
    id < FAVOR_COUNT &&
    state.favorBank[id]!.length > 0 &&
    !playerHoldsFavor(playerOf(state, faction), id)
  );
}

// ---------- Range ----------

// Can this faction reach this hex from its buildings (with a carpet flight or tunnel if it has one)?
export function isInRange(state: GameState, faction: Faction, hex: number): boolean {
  return reachOf(state, faction, hex, true) !== 'None';
}

// How this faction reaches this hex from its buildings, if it can:
//   Adjacent: next to one of its buildings (bridges count as touching: never a flight or tunnel to the other end);
//   Shipping: across at most shippingOf river hexes;
//   Carpet (Fakirs): not adjacent, but at most carpetRange hexes of any kind (rivers too) skipped;
//   Tunnel (Dwarves): not adjacent, with exactly one hex of any kind skipped.
// allowSkip: whether carpets and tunnels may be used (not for spades between rounds).
// Rivers themselves are never reachable (nothing is built on them).
export function reachOf(
  state: GameState,
  faction: Faction,
  hex: number,
  allowSkip: boolean,
): Reach {
  if (
    !layoutContains(state.layout, hex) ||
    state.hexTerrain[hex] === 'River' ||
    !isInGame(state, faction)
  ) {
    return 'None';
  }
  // The Riverwalkers reach only across rivers (by shipping), never by land.
  if (faction === 'Riverwalkers') {
    return riversCrossedTo(state, faction, hex, false) !== null ? 'Shipping' : 'None';
  }
  const crossed = riversCrossedTo(state, faction, hex);
  if (crossed !== null) {
    return crossed === 0 ? 'Adjacent' : 'Shipping';
  }
  const skip = skipRange(state, faction);
  if (!allowSkip || skip === 0) return 'None';
  const skipping: Reach = faction === 'Dwarves' ? 'Tunnel' : 'Carpet';
  const distance = distanceFrom(state, hexesBuiltOnBy(state, faction), hex, skip + 1);
  if (distance !== null && distance >= 2) return skipping;
  // Dwarves: from their Great Tunnel, a tunnel skips 2 hexes.
  if (faction === 'Dwarves') {
    const tunnel = landscapeHex(state, faction);
    if (tunnel !== null) {
      const fromTunnel = distanceFrom(
        state,
        [tunnel],
        hex,
        LANDSCAPES_CONFIG.dwarvesTunnelSkip + 1,
      );
      if (fromTunnel !== null && fromTunnel >= 2) return skipping;
    }
  }
  if (flightSchoolReaches(state, faction, hex)) return skipping;
  return 'None';
}

// How many hexes this faction may skip to reach one: the Fakirs' carpet range, 1 for the Dwarves' tunnel, else 0.
export function skipRange(state: GameState, faction: Faction): number {
  switch (faction) {
    case 'Fakirs':
      return carpetRange(state, faction);
    case 'Dwarves':
      return 1;
    default:
      return 0;
  }
}

// The fewest rivers crossed to reach this land hex from the faction's buildings, within its shipping, or null.
// Breadth-first: start from the faction's buildings, and step outwards only through rivers.
// "frontier" is the set of hexes reached so far by crossing exactly "riversCrossed" rivers.
// byLand false: hexes next to the buildings don't count unless reached across a river (Riverwalkers).
function riversCrossedTo(
  state: GameState,
  faction: Faction,
  hex: number,
  byLand = true,
): number | null {
  const shipping = shippingOf(state, faction);
  let frontier = hexesBuiltOnBy(state, faction);
  const riversSeen = new Set<number>();

  for (let riversCrossed = 0; frontier.length > 0; riversCrossed++) {
    const nextFrontier: number[] = [];
    for (const from of frontier) {
      for (const neighbor of adjacentHexes(state, faction, from)) {
        if (state.hexTerrain[neighbor] !== 'River') {
          // land next to a building, or next to a reachable river (a structure on a river: that river)
          if (
            neighbor === hex &&
            (byLand || riversCrossed > 0 || state.hexTerrain[from] === 'River')
          ) {
            return riversCrossed;
          }
        } else if (riversCrossed < shipping && !riversSeen.has(neighbor)) {
          riversSeen.add(neighbor);
          nextFrontier.push(neighbor); // one more river crossed; still within shipping
        }
      }
    }
    frontier = nextFrontier;
  }
  return null;
}

// How many hexes away (counting through any hex, land or river; bridges ignored) the nearest of these hexes is, if
// it is at most maxDistance away.
export function distanceFrom(
  state: GameState,
  starts: Iterable<number>,
  hex: number,
  maxDistance: number,
): number | null {
  const seen = new Set<number>(starts);
  let frontier = [...seen];
  for (let distance = 0; distance <= maxDistance && frontier.length > 0; distance++) {
    if (frontier.includes(hex)) return distance;
    const next: number[] = [];
    for (const h of frontier) {
      for (const n of layoutNeighbors(state.layout, h)) {
        if (!seen.has(n)) {
          seen.add(n);
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  return null;
}
