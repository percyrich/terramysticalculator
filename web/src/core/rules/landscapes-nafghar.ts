import { CONFIG } from '../data/config';
import {
  hasOffer,
  LandscapeOffer,
  removeOffer,
  TRACK_INDEX,
  TRACKS,
  type Faction,
  type PieceKind,
  type Track,
} from '../data/enums';
import {
  factionBuildingCost,
  factionMaxShipping,
  factionMaxSpadeUpgrades,
  incomeTrackVictoryPoints,
} from '../data/factions';
import { FAVOR_COUNT, FAVORS } from '../data/favors';
import { landscapeIdeaOf, landscapeName } from '../data/landscape-sets';
import { layoutContains, layoutNeighbors } from '../data/map-layout';
import {
  ROUND_TILES,
  roundTileVictoryPointsFor,
  type RoundTileDefinition,
} from '../data/round-tiles';
import type { GameEvent, PointsArea } from '../moves/game-events';
import {
  moveOk,
  moveOkWithIssues,
  moveRejected,
  NO_ISSUES,
  type Issue,
  type MoveResult,
} from '../moves/move-result';
import type {
  AdvanceIncomeTrackMove,
  Move,
  PlaceLandscapeMove,
  RecallPriestMove,
  SpendTreasureAtShrineMove,
  StoreInTreasuryMove,
  TakeFavorMove,
  TakeFromSafeMove,
  TakePowerActionMove,
} from '../moves/moves';
import { createCost, type Cost } from '../state/cost';
import {
  gameOptionsOf,
  hasLandscape,
  hexesBuiltOnBy,
  isHexOccupied,
  isInGame,
  landscapeHex,
  playerOf,
  spadesPending,
  withPlayer,
  type GameState,
} from '../state/game-state';
import type { PowerOffer, TownMaker } from '../state/game-state-parts';
import {
  addIncome,
  createIncome,
  isZeroIncome,
  multiplyIncome,
  ZERO_INCOME,
  type Income,
} from '../state/income';
import { playerHoldsFavor, playerPay, type PlayerState } from '../state/player-state';
import { checkAction, checkHexTarget, checkTurn } from './checks';
import { applyTakeFavor, gainPriest } from './cults';
import { applyAdvanceIncomeTrack, applyStoreInTreasury, scoringTiles } from './fan-factions';
import { landed, offer } from './landscapes';
import { keyHexesIn } from './position-checks';
import { addTokens, gainPower } from './power';
import { powerActionCost } from './queries';
import { receive } from './rounds';
import { debtWarning, gainVictoryPoints, isEdit, name } from './rules';
import { payForReach } from './terrain';
import { adjacentHexes, ownsBuildingAt } from './towns';

// Nafghar's landscapes for the fan factions (GameOptions.fanFactionLandscapes; words: landscape-texts.ts).
// A fan faction's landscape works once it is on the map, as the idea it chose (PlayerState.landscapeIdea; plays).

const EMERGENCY_COINS = 3;
const EMERGENCY_WORKERS = 2;
const MINT_COINS = 2;
const MINT_WORKERS = 2;
const STOCK_EXCHANGE_RATE = 3;
const FLOCKING_STEPS = 4;
const COVENANT_FAVOR_STEPS = 3;
const SHRINE_STEPS_PER_PRIEST = 4;
const TWO_SPADE_ACTION = 5;
const INSIGHT_EXTRA_POWER = 1;
const TIDAL_FORUM_POWER = 1;
const TIDAL_FORUM_LAST_THRESHOLD = 12;
const HIGH_PASTURE_TOWNS = 5;
const HIGH_PASTURE_POINTS = 10;
const PLANNING_OFFICE_POINTS = 5;
const BRIDGEHEAD_SPADES = 2;
const QUARRY_BRIDGE_WORKERS = 1;
const EYRIE_POINTS = 2;
const ROOST_COINS = 1;
const BROOD_PIT_DISCOUNT = 2;
const BAZAAR_WORKERS = 2;
const SPRAWLING_MARKET_COINS = 2;
const GOLD_SEAM_COINS = 2;
const LANTERN_MARKET_PRICE: Cost = createCost(3, 2);

// Whether the faction has placed its landscape and plays it as this idea (1 = the first).
function plays(state: GameState, faction: Faction, idea: number): boolean {
  return (
    isInGame(state, faction) &&
    hasLandscape(state, faction) &&
    playerOf(state, faction).landscapeIdea === idea &&
    landscapeIdeaOf(state, faction) !== null
  );
}

// What placing the landscape brings at once (null: nothing here).
export function landedNafghar(
  state: GameState,
  faction: Faction,
  hex: number,
  events: GameEvent[],
): GameState | null {
  if (faction === 'ChashDallah' && plays(state, faction, 2)) {
    const player = playerOf(state, faction);
    const steps = Math.min(FLOCKING_STEPS, CONFIG.chashDallahIncomeTrackTop - player.incomeTrack);
    return steps <= 0
      ? state
      : offer(
          withPlayer(state, { ...player, flockingStepsLeft: steps }),
          faction,
          LandscapeOffer.IncomeSteps,
          events,
        );
  }
  if (faction === 'Conspirators' && plays(state, faction, 1)) {
    return covenantFavors(state, faction).length > 0
      ? offer(state, faction, LandscapeOffer.CovenantFavor, events)
      : state;
  }
  if (faction === 'TimeTravellers' && plays(state, faction, 1)) {
    const player = playerOf(state, faction);
    return withPlayer(state, { ...player, hourglassResting: true });
  }
  if (
    faction === 'Treasurers' &&
    (plays(state, faction, 2) ||
      (plays(state, faction, 4) && playerOf(state, faction).landscapeSide === 'A'))
  ) {
    return offerSafeTakeOut(state, faction, EMERGENCY_COINS, EMERGENCY_WORKERS);
  }
  if (
    faction === 'DynionGeifr' &&
    plays(state, faction, 2) &&
    !playerOf(state, faction).favorTiles.some((tile) => {
      const def = FAVORS[tile.id]!;
      return def.steps === 1 && def.track !== 'Fire';
    })
  ) {
    return gainVictoryPoints(
      state,
      faction,
      hexesBuiltOnBy(state, faction).length,
      events,
      { kind: 'Portrait' },
      { kind: 'Landscape', hex },
    );
  }
  return null;
}

// Architects: what a bridge of theirs from this hex's other end saves (2 from their Bridgehead, else 1).
export function bridgeheadDiscount(state: GameState, faction: Faction, otherEnd: number): number {
  return plays(state, faction, 1) && landscapeHex(state, faction) === otherEnd
    ? BRIDGEHEAD_SPADES
    : 1;
}

// The workers for a bridge built as the book action (the Atlanteans' Abyssal Quarry: 1).
export function bridgeWorkers(state: GameState, faction: Faction): number {
  return faction === 'Atlanteans' && plays(state, faction, 2)
    ? QUARRY_BRIDGE_WORKERS
    : CONFIG.engineersBridgeWorkers;
}

// Chash Dallah with their Grand Eyrie: the VP added to an income track step.
export function grandEyriePoints(state: GameState, faction: Faction): number {
  return faction === 'ChashDallah' && plays(state, faction, 1) ? EYRIE_POINTS : 0;
}

// Chash Dallah, paying for a power action in coins (their stronghold): its cost, 1 less with their Roost.
export function coinPowerActionCost(state: GameState, faction: Faction, action: number): number {
  return Math.max(
    0,
    powerActionCost(state, faction, action) -
      (faction === 'ChashDallah' && plays(state, faction, 3) ? ROOST_COINS : 0),
  );
}

// Children of the Wyrm: the VP an offer costs them less (1; 2 from a build next to their Brood Pit).
export function wyrmOfferDiscount(state: GameState, powerOffer: PowerOffer): number {
  if (powerOffer.player !== 'ChildrenOfTheWyrm') return 0;
  if (plays(state, powerOffer.player, 1)) {
    const pit = landscapeHex(state, powerOffer.player);
    if (pit !== null && adjacentHexes(state, powerOffer.player, powerOffer.hex).includes(pit)) {
      return BROOD_PIT_DISCOUNT;
    }
  }
  return CONFIG.wyrmOfferVictoryPointDiscount;
}

// Children of the Wyrm: a new build of theirs; its first taker brings their Siphon's token again.
export function siphonReset(state: GameState, builder: Faction): GameState {
  if (builder === 'ChildrenOfTheWyrm' && isInGame(state, builder)) {
    const player = playerOf(state, builder);
    if (player.siphonUsed) {
      return withPlayer(state, { ...player, siphonUsed: false });
    }
  }
  return state;
}

// Children of the Wyrm with their Subterranean Siphon: an opponent took power from their build; the first time for
// this build, a token into bowl I.
export function siphon(state: GameState, powerOffer: PowerOffer, events: GameEvent[]): GameState {
  const wyrm = powerOffer.builder;
  if (wyrm !== 'ChildrenOfTheWyrm' || !plays(state, wyrm, 2)) return state;
  const player = playerOf(state, wyrm);
  if (player.siphonUsed) return state;
  const next = withPlayer(state, { ...player, siphonUsed: true });
  return addTokens(next, wyrm, 1, 1, events);
}

// Djinni with their Esoteric Bazaar: a priest gained with none left in the supply brings 2 workers (null: not so).
export function esotericBazaar(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
  warnings: Issue[],
): GameState | null {
  return faction === 'Djinni' && plays(state, faction, 1)
    ? receive(state, faction, createIncome(0, BAZAAR_WORKERS, 0, 0), 'Landscape', events, warnings)
    : null;
}

// The income a landscape adds (the Goblins' Sprawling Market: 2 coins while they hold no treasures).
export function landscapeIncome(state: GameState, faction: Faction): Income {
  return faction === 'Goblins' &&
    plays(state, faction, 1) &&
    playerOf(state, faction).treasures === 0
    ? createIncome(SPRAWLING_MARKET_COINS, 0, 0, 0)
    : ZERO_INCOME;
}

// Prospectors with their Independent District: their own trading houses, for their stronghold action's coins.
export function independentDistrictPosts(state: GameState, faction: Faction): number {
  if (faction !== 'Prospectors' || !plays(state, faction, 1)) return 0;
  let count = 0;
  for (const piece of state.map) {
    if (piece !== null && piece.kind === 'TradingPost' && piece.owner === faction) count++;
  }
  return count;
}

// Prospectors with their Gold Seam: spades gained bring 2 coins (however many).
export function goldSeam(state: GameState, faction: Faction, events: GameEvent[]): GameState {
  if (faction !== 'Prospectors' || !plays(state, faction, 2)) return state;
  const player = playerOf(state, faction);
  const coins = player.coins + GOLD_SEAM_COINS;
  events.push({ kind: 'CoinGained', faction, newCoins: coins });
  return withPlayer(state, { ...player, coins });
}

// Wisps: a trading house's price with their Lantern Market, wherever it is; with their Glimmering Pool, for a dwelling
// right next to it, never doubled (null: the usual).
export function lanternMarketCost(
  state: GameState,
  kind: PieceKind,
  faction: Faction,
  hex: number,
): Cost | null {
  if (kind !== 'TradingPost' || faction !== 'Wisps') return null;
  if (plays(state, faction, 2)) return LANTERN_MARKET_PRICE;
  if (plays(state, faction, 1)) {
    const pool = landscapeHex(state, faction);
    if (pool !== null && layoutNeighbors(state.layout, hex).includes(pool)) {
      return factionBuildingCost(faction, kind);
    }
  }
  return null;
}

// Selkies: the extra workers for a dwelling on this river hex (none with their Glacial Warden and one of their bridges
// across one of its edges).
export function glacialWardenWorkers(state: GameState, faction: Faction, riverHex: number): number {
  if (
    faction === 'Selkies' &&
    plays(state, faction, 1) &&
    state.bridges.some(
      (bridge) =>
        bridge.owner === faction &&
        layoutNeighbors(state.layout, bridge.hexA).includes(riverHex) &&
        layoutNeighbors(state.layout, bridge.hexB).includes(riverHex),
    )
  ) {
    return 0;
  }
  return CONFIG.selkiesRiverDwellingWorkers;
}

// Selkies with Drift Ice chosen and not yet placed: placing it, their shipping is 1 more.
export function driftIceBoosts(state: GameState, faction: Faction): boolean {
  return (
    faction === 'Selkies' &&
    isInGame(state, faction) &&
    !hasLandscape(state, faction) &&
    playerOf(state, faction).landscapeIdea === 2 &&
    landscapeIdeaOf(state, faction) !== null
  );
}

// On passing: the Snow Shamans' Frozen Totem, 1 VP for every shipping and spade advance not yet made; the
// Architects' Planning Office in round 6.
export function passedWithNafghar(
  state: GameState,
  faction: Faction,
  events: GameEvent[],
): GameState {
  if (faction === 'Architects' && plays(state, faction, 2) && state.round === CONFIG.rounds) {
    return planningOffice(state, faction, events);
  }
  if (faction !== 'SnowShamans' || !plays(state, faction, 1)) return state;
  const player = playerOf(state, faction);
  const left =
    Math.max(0, factionMaxShipping(faction) - player.shipping) +
    Math.max(0, factionMaxSpadeUpgrades(faction) - player.spadeUpgrades);
  return gainVictoryPoints(
    state,
    faction,
    left,
    events,
    { kind: 'Portrait' },
    { kind: 'Landscape', hex: landscapeHex(state, faction)! },
  );
}

// ---------- Cult bonuses, power actions and towns ----------

// Archivists with their Esoteric Vault: a step owed for each coin on the pass tile just taken.
export function esotericVault(
  state: GameState,
  faction: Faction,
  coins: number,
  events: GameEvent[],
): GameState {
  if (faction !== 'Archivists' || !plays(state, faction, 1) || coins <= 0) return state;
  for (let i = 0; i < coins; i++) {
    events.push({ kind: 'CultStepOwed', faction });
  }
  const player = playerOf(state, faction);
  return withPlayer(state, { ...player, cultStepsOwed: player.cultStepsOwed + coins });
}

// Enlightened with their Temple of Insight: a power action acts twice (else once).
export function insightTimes(state: GameState, faction: Faction): number {
  return faction === 'Enlightened' && plays(state, faction, 1) ? 2 : 1;
}

// Enlightened with their Temple of Insight: 1 more power for a power action.
export function insightExtra(state: GameState, faction: Faction): number {
  return insightTimes(state, faction) === 2 ? INSIGHT_EXTRA_POWER : 0;
}

// Enlightened with their Temple of Insight: the 2-spade action is no longer theirs.
export function insightRefusal(state: GameState, move: TakePowerActionMove): MoveResult | null {
  return move.action === TWO_SPADE_ACTION && insightTimes(state, move.player) === 2
    ? moveRejected(
        state,
        `The ${name(move.player)} may no longer take the 2-spade action (${landscapeName(state, move.player)}).`,
      )
    : null;
}

// Time Travellers with their Time Rift: the other round's tile for this round's cult bonus (null: none).
function timeRiftTile(state: GameState, faction: Faction): RoundTileDefinition | null {
  if (
    faction !== 'TimeTravellers' ||
    !plays(state, faction, 2) ||
    state.round < 1 ||
    state.round >= CONFIG.rounds
  ) {
    return null;
  }
  const last = CONFIG.rounds - 1; // round 5: the last with a cult bonus
  const round = state.round;
  const other =
    playerOf(state, faction).landscapeSide === 'B'
      ? round === 1
        ? last
        : round - 1
      : round === last
        ? 1
        : round + 1;
  return other <= state.chosenRoundTiles.length
    ? (ROUND_TILES[state.chosenRoundTiles[other - 1]!] ?? null)
    : null;
}

// How many times the Time Rift's tile rewards them: its steps doubled.
function timeRiftTimes(state: GameState, faction: Faction, tile: RoundTileDefinition): number {
  if (tile.track === null) return 0;
  return Math.floor(
    playerOf(state, faction).trackSteps[TRACK_INDEX[tile.track]]! / (2 * tile.stepsPerReward),
  );
}

// The Time Rift's income at the cult bonus (coins per priest on the tracks: per 2 priests).
export function timeRiftIncome(state: GameState, faction: Faction): Income {
  const tile = timeRiftTile(state, faction);
  if (tile === null) return ZERO_INCOME;
  let priestsOnTracks = 0;
  for (const zone of state.priestZones) {
    for (const slot of zone) {
      if (slot !== null && slot.owner === faction) priestsOnTracks++;
    }
  }
  return addIncome(
    multiplyIncome(tile.reward, timeRiftTimes(state, faction, tile)),
    createIncome(tile.coinsPerPriestOnTracks * Math.floor(priestsOnTracks / 2), 0, 0, 0),
  );
}

// The Time Rift's spades at the cult bonus.
export function timeRiftSpades(state: GameState, faction: Faction): number {
  const tile = timeRiftTile(state, faction);
  return tile !== null ? tile.spadesPerReward * timeRiftTimes(state, faction, tile) : 0;
}

// Atlanteans with their Tidal Forum: the power a town holding it needs less.
export function tidalForumDiscount(
  state: GameState,
  faction: Faction,
  hexes: readonly number[],
): number {
  if (faction !== 'Atlanteans' || !plays(state, faction, 1)) return 0;
  const forum = landscapeHex(state, faction);
  return forum !== null && hexes.includes(forum) ? TIDAL_FORUM_POWER : 0;
}

// Atlanteans: the power for their stronghold group's next reward (the last 12, not 16, with the Tidal Forum in it).
export function atlanteansThreshold(
  state: GameState,
  group: readonly number[],
  claimed: number,
): number {
  return claimed === CONFIG.atlanteansTownThresholds.length - 1 &&
    tidalForumDiscount(state, 'Atlanteans', group) > 0
    ? TIDAL_FORUM_LAST_THRESHOLD
    : CONFIG.atlanteansTownThresholds[claimed]!;
}

// Dynion Geifr with their High Pasture: forming their fifth town, made formable by placing it: 10 VP.
export function highPasture(
  state: GameState,
  faction: Faction,
  maker: TownMaker | null,
  key: PointsArea,
  events: GameEvent[],
): GameState {
  if (
    faction === 'DynionGeifr' &&
    plays(state, faction, 1) &&
    maker !== null &&
    maker.trigger.kind === 'OnHex' &&
    maker.trigger.hex === landscapeHex(state, faction) &&
    state.placedKeys.filter((placed) => placed.owner === faction).length === HIGH_PASTURE_TOWNS
  ) {
    return gainVictoryPoints(
      state,
      faction,
      HIGH_PASTURE_POINTS,
      events,
      { kind: 'Landscape', hex: maker.trigger.hex },
      key,
    );
  }
  return state;
}

// Architects with their Planning Office, passing in round 6: 5 VP for each town all of one kind (landscapes aside;
// bridges may be part of it). A town: buildings in towns joined by adjacency (bridges included); each key in it
// one town.
function planningOffice(state: GameState, faction: Faction, events: GameEvent[]): GameState {
  const inTowns = new Set<number>(
    playerOf(state, faction).townHexes.filter((hex) => ownsBuildingAt(state, faction, hex)),
  );
  const sorted = [...inTowns].sort((a, b) => a - b);
  const seen = new Set<number>();
  let towns = 0;
  for (const start of sorted) {
    if (seen.has(start)) continue;
    seen.add(start);
    const group: number[] = [start];
    for (let i = 0; i < group.length; i++) {
      for (const n of adjacentHexes(state, faction, group[i]!)) {
        if (inTowns.has(n) && !seen.has(n)) {
          seen.add(n);
          group.push(n);
        }
      }
    }
    const kinds = group.map((hex) => state.map[hex]!.kind).filter((kind) => kind !== 'Landscape');
    const pure =
      kinds.length > 0 &&
      (kinds.every((kind) => kind === 'Dwelling') ||
        kinds.every((kind) => kind === 'TradingPost') ||
        kinds.every((kind) => kind === 'Temple' || kind === 'Sanctuary'));
    if (pure) {
      towns += Math.max(1, keyHexesIn(state, faction, group).length);
    }
  }
  return towns === 0
    ? state
    : gainVictoryPoints(
        state,
        faction,
        towns * PLANNING_OFFICE_POINTS,
        events,
        { kind: 'Portrait' },
        { kind: 'Landscape', hex: landscapeHex(state, faction)! },
      );
}

// ---------- Flocking Office, Hall of the Covenant, Treasure Shrine ----------

// Chash Dallah: an income track step. With their Flocking Office's steps offered: without the coins, not an action.
export function applyAdvanceIncomeTrackWithLandscape(
  state: GameState,
  move: AdvanceIncomeTrackMove,
): MoveResult {
  if (
    !isInGame(state, move.player) ||
    !hasOffer(playerOf(state, move.player).landscapeOffers, LandscapeOffer.IncomeSteps)
  ) {
    return applyAdvanceIncomeTrack(state, move);
  }
  const refusal = checkTurn(state, move.player);
  if (refusal !== null) return refusal;
  const player = playerOf(state, move.player);
  if (player.incomeTrack >= CONFIG.chashDallahIncomeTrackTop) {
    return moveRejected(
      state,
      `${name(move.player)} are already at the top of their income track.`,
    );
  }
  const left = player.flockingStepsLeft - 1;
  const offers =
    left > 0 && player.incomeTrack + 1 < CONFIG.chashDallahIncomeTrackTop
      ? player.landscapeOffers
      : removeOffer(player.landscapeOffers, LandscapeOffer.IncomeSteps);
  const paid = {
    ...playerPay(player, { ...CONFIG.chashDallahIncomeStepCost, coins: 0 }),
    incomeTrack: player.incomeTrack + 1,
    flockingStepsLeft: Math.max(0, left),
    landscapeOffers: offers,
  };
  const events: GameEvent[] = [
    { kind: 'IncomeTrackAdvanced', faction: move.player, step: paid.incomeTrack },
  ];
  const next = gainVictoryPoints(
    withPlayer(state, paid),
    move.player,
    incomeTrackVictoryPoints(paid.incomeTrack),
    events,
    { kind: 'Portrait' },
    { kind: 'Portrait' },
  );
  return moveOkWithIssues(next, events, debtWarning(paid));
}

// Conspirators: the favors their Hall of the Covenant could give now: 3-step ones, still in the bank, on a track where
// their marker is on 0.
export function covenantFavors(state: GameState, faction: Faction): number[] {
  if (!isInGame(state, faction)) return [];
  const player = playerOf(state, faction);
  const result: number[] = [];
  for (let id = 0; id < FAVOR_COUNT; id++) {
    const def = FAVORS[id]!;
    if (
      def.steps === COVENANT_FAVOR_STEPS &&
      player.trackSteps[TRACK_INDEX[def.track]] === 0 &&
      state.favorBank[id]!.length > 0 &&
      !playerHoldsFavor(player, id)
    ) {
      result.push(id);
    }
  }
  return result;
}

// A favor taken. With the Hall of the Covenant's favor offered (and no other owed): one of covenantFavors.
export function applyTakeFavorWithLandscape(state: GameState, move: TakeFavorMove): MoveResult {
  if (
    !isInGame(state, move.player) ||
    !hasOffer(playerOf(state, move.player).landscapeOffers, LandscapeOffer.CovenantFavor) ||
    playerOf(state, move.player).favorsOwed > 0
  ) {
    return applyTakeFavor(state, move);
  }
  if (!covenantFavors(state, move.player).includes(move.favor)) {
    return moveRejected(
      state,
      `The ${landscapeName(state, move.player)} gives a 3-step favour of a cult where the ${name(move.player)} are on 0.`,
    );
  }
  const player = playerOf(state, move.player);
  const owing = withPlayer(state, {
    ...player,
    favorsOwed: 1,
    landscapeOffers: removeOffer(player.landscapeOffers, LandscapeOffer.CovenantFavor),
  });
  const taken = applyTakeFavor(owing, move);
  return taken.accepted ? taken : moveRejected(state, taken.issues[0]!.message);
}

// Goblins with their Treasure Shrine, as the turn's action: a treasure for a priest per 4 steps on the track.
export function applySpendTreasureAtShrine(
  state: GameState,
  move: SpendTreasureAtShrineMove,
): MoveResult {
  const refusal = checkAction(state, move.player);
  if (refusal !== null) return refusal;
  if (move.player !== 'Goblins' || !plays(state, move.player, 2)) {
    return moveRejected(
      state,
      'Only the Goblins, with their Treasure Shrine, spend a treasure at it.',
    );
  }
  const player = playerOf(state, move.player);
  if (player.treasures === 0) {
    return moveRejected(state, `The ${name(move.player)} have no treasure left.`);
  }
  const priests = Math.floor(player.trackSteps[TRACK_INDEX[move.track]]! / SHRINE_STEPS_PER_PRIEST);
  if (priests === 0) {
    return moveRejected(
      state,
      `The ${name(move.player)} need ${SHRINE_STEPS_PER_PRIEST} steps on ${move.track} for a priest.`,
    );
  }
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next: GameState = {
    ...withPlayer(state, { ...player, treasures: player.treasures - 1 }),
    actionTaken: true,
  };
  for (let i = 0; i < priests; i++) {
    next = gainPriest(next, move.player, events, warnings);
  }
  return moveOkWithIssues(next, events, warnings);
}

// ---------- Mirage Gallery, Glimmering Pool, Perpetual Hourglass, the Treasurers' Safe ----------

// A choice about a priest that everyone waits for: the Riverwalkers' (unlock or take), the Djinni's Mirage Gallery.
export function owesPriestChoice(player: PlayerState): boolean {
  return player.priestChoicesOwed > 0 || player.mirageRecallsOwed > 0;
}

// Djinni: their priests on the cult board that the Mirage Gallery could take back (not from a slot that returns at
// the end of the turn).
export function miragePriests(
  state: GameState,
  faction: Faction,
): { readonly track: Track; readonly slot: number }[] {
  const found: { readonly track: Track; readonly slot: number }[] = [];
  for (const track of TRACKS) {
    const zone = state.priestZones[TRACK_INDEX[track]]!;
    for (let slot = 0; slot < zone.length; slot++) {
      const priest = zone[slot];
      if (
        priest !== null &&
        priest !== undefined &&
        priest.owner === faction &&
        slot < CONFIG.priestSlotsPerZone &&
        !CONFIG.priestSlots[slot]!.returnsAtEndOfTurn
      ) {
        found.push({ track, slot });
      }
    }
  }
  return found;
}

// Djinni with their Mirage Gallery: a priest gained with none in the supply: one more of theirs may come back from the
// cult board (null: not so, or none there to take).
export function mirageGallery(
  state: GameState,
  faction: Faction,
  _events: GameEvent[],
): GameState | null {
  if (faction !== 'Djinni' || !plays(state, faction, 2)) return null;
  const player = playerOf(state, faction);
  const there = miragePriests(state, faction).length;
  return player.mirageRecallsOwed >= there
    ? null
    : withPlayer(state, { ...player, mirageRecallsOwed: player.mirageRecallsOwed + 1 });
}

// Djinni: one of their priests back from the cult board (their marker stays), or none (the rest given up).
export function applyRecallPriest(state: GameState, move: RecallPriestMove): MoveResult {
  if (!isInGame(state, move.player)) {
    return moveRejected(state, `The ${name(move.player)} are not in the game.`);
  }
  const player = playerOf(state, move.player);
  if (player.mirageRecallsOwed === 0) {
    return moveRejected(state, `The ${name(move.player)} have no priest to take back.`);
  }
  const track = move.track ?? null;
  const slot = move.slot ?? 0;
  if (track === null) {
    return moveOk(withPlayer(state, { ...player, mirageRecallsOwed: 0 }));
  }
  if (!miragePriests(state, move.player).some((p) => p.track === track && p.slot === slot)) {
    return moveRejected(
      state,
      `No priest of the ${name(move.player)} there comes back with their ${landscapeName(state, move.player)}.`,
    );
  }
  const trackIdx = TRACK_INDEX[track];
  const priest = state.priestZones[trackIdx]![slot]!;
  const events: GameEvent[] = [{ kind: 'PriestGained', priest }];
  const nextZone = state.priestZones[trackIdx]!.slice();
  nextZone[slot] = null;
  const nextZones = state.priestZones.slice();
  nextZones[trackIdx] = nextZone;
  let next: GameState = { ...state, priestZones: nextZones };
  const left = Math.min(player.mirageRecallsOwed - 1, miragePriests(next, move.player).length);
  next = withPlayer(next, {
    ...player,
    priests: [...player.priests, priest],
    mirageRecallsOwed: left,
  });
  return moveOkWithIssues(next, events, NO_ISSUES);
}

// Wisps with the Glimmering Pool chosen and not yet placed.
function poolChosen(state: GameState, faction: Faction): boolean {
  return (
    faction === 'Wisps' &&
    isInGame(state, faction) &&
    !hasLandscape(state, faction) &&
    playerOf(state, faction).landscapeIdea === 1 &&
    landscapeIdeaOf(state, faction) !== null
  );
}

// Wisps: their own ways to lay the Glimmering Pool (null: the usual way, or not the Wisps). Their trading house's
// spade: with the Pool, the usual free-spade way (applyPlaceLandscape); with anything else, nothing there.
export function glimmeringPool(state: GameState, move: PlaceLandscapeMove): MoveResult | null {
  const faction = move.player;
  const hex = move.hex;
  if (
    faction !== 'Wisps' ||
    !gameOptionsOf(state).landscapes ||
    !isInGame(state, faction) ||
    hasLandscape(state, faction)
  ) {
    return null;
  }
  const spending = spadesPending(state) && state.activePlayer === faction;
  if (!poolChosen(state, faction)) {
    return spending && state.spadeAnchorHex !== null
      ? moveRejected(state, `Nothing is built with the ${name(faction)}' trading house spade.`)
      : null;
  }
  const player = playerOf(state, faction);
  const landscape = landscapeName(state, faction);
  const onEmptyLake = layoutContains(state.layout, hex) && state.hexTerrain[hex] === 'Lake';
  if (player.lakeDwellingOwed) {
    const turnRefusal = checkTurn(state, faction);
    if (turnRefusal !== null) return turnRefusal;
    if (!onEmptyLake) {
      return moveRejected(
        state,
        `Instead of the free dwelling, the ${landscape} goes on a Lake hex.`,
      );
    }
    if (isHexOccupied(state, hex) || state.placedKeys.some((key) => key.hex === hex)) {
      return moveRejected(state, 'That hex is already occupied.');
    }
    const events: GameEvent[] = [];
    const warnings: Issue[] = [];
    const next = landed(
      withPlayer(state, { ...player, lakeDwellingOwed: false }),
      faction,
      hex,
      events,
      warnings,
    );
    return moveOkWithIssues(next, events, warnings);
  }
  if (spending || !onEmptyLake || state.phase !== 'Playing') return null;
  // Like a dwelling: on a Lake hex they reach, as their action, for nothing.
  const refusal = checkTurn(state, faction);
  if (refusal !== null) return refusal;
  if (isHexOccupied(state, hex) || state.placedKeys.some((key) => key.hex === hex)) {
    return moveRejected(state, 'That hex is already occupied.');
  }
  const actionRefusal = checkAction(state, faction);
  if (actionRefusal !== null) return actionRefusal;
  const { refusal: hexRefusal, reach } = checkHexTarget(state, faction, hex, true);
  if (hexRefusal !== null) return hexRefusal;
  const placedEvents: GameEvent[] = [];
  const placedWarnings: Issue[] = [];
  let placed = payForReach(state, faction, hex, reach, placedEvents, placedWarnings);
  placed = landed({ ...placed, actionTaken: true }, faction, hex, placedEvents, placedWarnings);
  placedWarnings.push(...debtWarning(playerOf(placed, faction)));
  return moveOkWithIssues(placed, placedEvents, placedWarnings);
}

// Time Travellers with their Perpetual Hourglass, the round tiles scoring (or not): side A, 1 power for each tile
// giving VP (they score two at once); side B, 1 power for a dwelling built or an upgrade scoring none. Not in the
// turn it was placed. What was scored is told by the trigger: a building of theirs on the hex (built or upgraded), a
// key (a town), anything else spades.
export function hourglass(
  state: GameState,
  faction: Faction,
  amount: number,
  trigger: PointsArea | null | undefined,
  events: GameEvent[],
): GameState {
  if (
    faction !== 'TimeTravellers' ||
    !plays(state, faction, 1) ||
    playerOf(state, faction).hourglassResting
  ) {
    return state;
  }
  let built: PieceKind | null = null;
  if (trigger?.kind === 'OnHex') {
    const piece = state.map[trigger.hex];
    if (
      piece !== null &&
      piece !== undefined &&
      piece.owner === faction &&
      piece.kind !== 'Landscape'
    ) {
      built = piece.kind;
    }
  }
  let power: number;
  if (playerOf(state, faction).landscapeSide === 'B') {
    power = amount === 0 && built !== null ? 1 : 0;
  } else if (amount <= 0) {
    power = 0;
  } else {
    const scores = (tile: RoundTileDefinition): number =>
      built !== null
        ? roundTileVictoryPointsFor(tile, built)
        : trigger?.kind === 'KeyOn'
          ? tile.victoryPointsPerTown
          : tile.victoryPointsPerSpade;
    let count = 0;
    for (const tile of scoringTiles(state, faction)) {
      if (scores(tile) > 0) count++;
    }
    power = Math.max(1, count);
  }
  return power > 0 ? gainPower(state, faction, power, 'Landscape', events) : state;
}

// After every move: IKM's Chaos Portal's mark goes once no action is owed; whether the Treasurers' Safe offer holds
// the round's income (kept while the offer waits).
export function afterMoveWithNafghar(
  before: GameState,
  _move: Move,
  after: GameState,
  events: readonly GameEvent[],
): GameState {
  let next = after;
  if (next.portalActionAdded && next.actionsOwed === 0) {
    // IKM's Chaos Portal: its action used or given up
    next = { ...next, portalActionAdded: false };
  }
  const income =
    next.treasuryOffer !== null &&
    (events.some((e) => e.kind === 'IncomeReceived' && e.faction === 'Treasurers') ||
      (before.treasuryIncome && before.treasuryOffer !== null));
  return next.treasuryIncome === income ? next : { ...next, treasuryIncome: income };
}

// Treasurers: the most they may take out of the Safe now (none: nothing offered).
function offerSafeTakeOut(
  state: GameState,
  faction: Faction,
  coins: number,
  workers: number,
): GameState {
  const player = playerOf(state, faction);
  const most = createIncome(
    Math.min(coins, player.safeCoins),
    Math.min(workers, player.safeWorkers),
    0,
    0,
  );
  return isZeroIncome(most) ? state : { ...state, safeTakeOut: most };
}

// While the Treasurers choose what to take out of the Safe: everything else waits (their Safe offer aside).
export function safeTakeOutRefusal(state: GameState, move: Move): MoveResult | null {
  if (
    state.safeTakeOut === null ||
    move.$type === 'TakeFromSafe' ||
    move.$type === 'StoreInTreasury' ||
    move.$type === 'ChooseForSafe' ||
    move.$type === 'SetMode' ||
    move.$type === 'SelectFaction' ||
    move.$type === 'SetRound' ||
    isEdit(move)
  ) {
    return null;
  }
  return moveRejected(
    state,
    `Waiting for the ${name('Treasurers')} to choose what to take out of their Safe (${landscapeName(state, 'Treasurers')}).`,
  );
}

// Treasurers: what goes into the Safe settled. With the round's income: the Stock Exchange's extra, the Mint's offer.
export function applyStoreInTreasuryWithLandscape(
  state: GameState,
  move: StoreInTreasuryMove,
): MoveResult {
  const result = applyStoreInTreasury(state, move);
  const faction = move.player;
  if (
    !result.accepted ||
    !state.treasuryIncome ||
    state.treasuryOffer === null ||
    faction !== 'Treasurers'
  ) {
    return result;
  }
  const treasuryOffer = state.treasuryOffer;
  let next = result.state;
  const issues: Issue[] = [...result.issues];
  if (plays(state, faction, 1)) {
    const workers = Math.floor(
      Math.max(0, treasuryOffer.workers - move.workers) / STOCK_EXCHANGE_RATE,
    );
    const coins = Math.floor(Math.max(0, treasuryOffer.coins - move.coins) / STOCK_EXCHANGE_RATE);
    if (workers + coins > 0) {
      const current = playerOf(next, faction);
      next = withPlayer(next, {
        ...current,
        safeWorkers: current.safeWorkers + workers,
        safeCoins: current.safeCoins + coins,
      });
      issues.push({
        severity: 'Note',
        message: `The ${landscapeName(state, faction)} adds ${stored(coins, workers)} to the ${name(faction)}' Safe.`,
      });
    }
  }
  if (
    plays(state, faction, 3) ||
    (plays(state, faction, 4) && playerOf(state, faction).landscapeSide === 'B')
  ) {
    next = offerSafeTakeOut(next, faction, MINT_COINS, MINT_WORKERS);
  }
  return { ...result, state: next, issues };
}

export function stored(coins: number, workers: number): string {
  const parts: string[] = [];
  if (coins > 0) parts.push(`${coins} coin${coins === 1 ? '' : 's'}`);
  if (workers > 0) parts.push(`${workers} worker${workers === 1 ? '' : 's'}`);
  return parts.join(' and ');
}

// Treasurers with their Emergency Department or Mint: this much out of the Safe, doubled from the supply, onto their
// board (nothing: given up).
export function applyTakeFromSafe(state: GameState, move: TakeFromSafeMove): MoveResult {
  if (move.player !== 'Treasurers' || state.safeTakeOut === null || !isInGame(state, move.player)) {
    return moveRejected(state, 'Nothing can be taken out of the Safe now.');
  }
  const most = state.safeTakeOut;
  if (
    move.coins < 0 ||
    move.workers < 0 ||
    move.coins > most.coins ||
    move.workers > most.workers
  ) {
    return moveRejected(
      state,
      `At most ${most.coins} coins and ${most.workers} workers come out of the Safe now.`,
    );
  }
  const player = playerOf(state, move.player);
  const events: GameEvent[] = [];
  const warnings: Issue[] = [];
  let next: GameState = {
    ...withPlayer(state, {
      ...player,
      safeCoins: player.safeCoins - move.coins,
      safeWorkers: player.safeWorkers - move.workers,
    }),
    safeTakeOut: null,
  };
  if (move.coins + move.workers > 0) {
    next = receive(
      next,
      move.player,
      createIncome(2 * move.coins, 2 * move.workers, 0, 0),
      'Landscape',
      events,
      warnings,
    );
  }
  return moveOkWithIssues(next, events, warnings);
}
