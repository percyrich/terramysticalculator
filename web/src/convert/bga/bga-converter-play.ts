import {
  CONFIG,
  createPower,
  factionName,
  factionStrongholdAction,
  hasOffer,
  hexesBuiltOnBy,
  hexName,
  isInGame,
  landscapeHex,
  LandscapeOffer,
  PHASES,
  playerOf,
  playerTopPriest,
  Rules,
  spadesPending,
  TRACK_INDEX,
  withPlayer,
  type BonusSource,
  type Faction,
  type FormTownMove,
  type GameState,
  type Move,
  type PieceKind,
  type PlayerState,
  type TakePowerActionMove,
  type Terrain,
  type Track,
} from '@core/index';
import type { BgaConverterHost } from './bga-converter';
import { checkPacket } from './bga-converter-checks';
import { handleDecision, isCoinInstead, resolveOffers } from './bga-converter-power-offers';
import {
  endOfRound,
  ensureActive,
  finishRoundEndSpades,
  roundEndSpender,
  spenderIs,
  takeOwedCultSteps,
} from './bga-converter-rounds';
import { readBridgeSpots } from './bga-converter-setup';
import { BgaFormatError, bgaInt, bgaStr, isJsonObject, type BgaNote } from './bga-game';
import {
  bgaFavor,
  bgaPowerAction,
  bgaPriestSlot,
  bgaToBuilding,
  bgaToTerrain,
  bgaToTrack,
} from './bga-tables';

// BgaConverter, continued: play: every BGA notification, in order, turned into moves.

const PLACING_DWELLINGS_PHASE_INDEX = PHASES.indexOf('PlacingDwellings');

// Notifications that need no move: setup (already done), and what Core does by itself (checked, not sent).
const NO_MOVE = new Set<string>([
  'gameStateChange',
  'updateReflexionTime',
  'gameStateMultipleActiveUpdate',
  'updateCounters',
  'updateScore',
  'updateScoreSmallDelay',
  'advanceCultTrack',
  'incomePhase',
  'someIncome',
  'townBonus',
  'coinsOnBonusCards',
  'tileScored',
  'returnActionTokens',
  'finalScoring',
  'simpleNode',
  'conversionsAppliedWithDelay',
  'timeoutEndOfArenaSeason',
  'timeoutEndOfArenaSeasonMore',
  'factionBoardChosen',
  'factionBoardSwapped',
  'factionPositionSelected',
  'powerIncome', // the Prospectors' power for a transform, which Core gives
  'updateExchangeTrack', // the Prospectors' golden spade price after their stronghold, which Core knows
  'undoRestoreDISAB', // "takes back his move": the replay log already leaves the taken-back move out
  'undoRestorePoint', // the same in a game in progress's log (notificationHistory.html, history=0)
  'addNewBonusCard', // the Archivists' extra bonus card: read with the game data
  'newCustomBoard', // a custom board: read with the game data
  'timeJokerUsed', // more thinking time
  'wakeupPlayers',
  'cultBonus', // round-end cult rewards (Core gives them)
  'workersIncome', // the Swarmlings' 3 workers for a town (Core gives them)
  'tokenPlaced',
  'favorTileLost', // read with the stronghold action they belong to (Wyrm, Conspirators)
  'startingTerrainChosen', // the volcano factions' terrain (read from factionBoardSwapped)
  'emptyTreasury', // the Treasurers' Safe opening (Core does it)
  'simpleNote', // "rematch", "the arena season has ended"
]);

function nameOf(f: Faction | null): string {
  return f !== null ? factionName(f) : 'nobody';
}

function findInSamePacketAfter(
  notes: readonly BgaNote[],
  note: BgaNote,
  pred: (m: BgaNote) => boolean,
): BgaNote | undefined {
  for (let i = note.index + 1; i < notes.length; i++) {
    const m = notes[i]!;
    if (m.packet !== note.packet) break;
    if (pred(m)) return m;
  }
  return undefined;
}

function findInSamePacketBefore(
  notes: readonly BgaNote[],
  note: BgaNote,
  pred: (m: BgaNote) => boolean,
): BgaNote | undefined {
  for (let i = note.index - 1; i >= 0; i--) {
    const m = notes[i]!;
    if (m.packet !== note.packet) break;
    if (pred(m)) return m;
  }
  return undefined;
}

function sourceOf(note: BgaNote): BonusSource {
  if (note.hasArg('favor_id')) return 'Favor';
  if (note.hasArg('bonus_id')) return 'PassTile';
  return 'Stronghold';
}

// The terrain a Geologists' rock goes onto or comes off: the icon title in the log other than "Markers".
function rockTerrain(ring: BgaNote): Terrain | null {
  const regex = /title='([^']+)'/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(ring.log)) !== null) {
    if (match[1] !== 'Markers') {
      return bgaToTerrain(match[1]!);
    }
  }
  return null;
}

// A list in a note's args: a JSON array (["F4", "G5", "G6"]), or the same written as text.
function textList(node: unknown): string[] {
  if (Array.isArray(node)) {
    const out: string[] = [];
    for (const item of node) {
      const s = bgaStr(item) ?? '';
      if (s !== '') out.push(s);
    }
    return out;
  }
  const text = bgaStr(node) ?? '';
  const out: string[] = [];
  const regex = /['"]([^'"]*)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    out.push(match[1]!);
  }
  return out;
}

// The Treasurers' Safe: what they received waits (GameState.treasuryOffer) until they say what
// goes in. BGA's updateTreasury (the same packet or the next) says it; none: nothing goes in.
export function settleTreasury(ctx: BgaConverterHost, note: BgaNote): void {
  if (ctx.stopped || ctx.state.treasuryOffer === null || !isInGame(ctx.state, 'Treasurers')) {
    return;
  }
  const id = ctx.idOfFaction('Treasurers');
  // Also a little earlier: BGA logs the Safe before the actionUsed that the action is read from
  // (a power action); and from the packet that made the offer on (an undo in between can push the
  // next note further on: 840081092 #232, settled only at #235).
  const from = Math.min(note.packet, ctx.treasuryOfferPacket ?? note.packet) - 2;
  const stored = ctx.game.notes.find(
    (m) =>
      m.packet >= from &&
      m.packet <= note.packet + 1 &&
      m.type === 'updateTreasury' &&
      m.str('player_id') === id &&
      !ctx.usedNotes.has(m.index),
  );
  if (stored === undefined) {
    ctx.doMove(
      { $type: 'StoreInTreasury', player: 'Treasurers', coins: 0, workers: 0, priests: 0 },
      note,
    );
    return;
  }
  ctx.usedNotes.add(stored.index);
  ctx.doMove(
    {
      $type: 'StoreInTreasury',
      player: 'Treasurers',
      coins: stored.amount('coins_income'),
      workers: stored.amount('workers_income'),
      priests: stored.amount('priests_income'),
    },
    stored,
  );
}

// The Riverwalkers decide about each priest gained before anyone acts: an unlock BGA logs a little
// later (priestFromTerrainCycle) is made now; with none, they keep the priest.
function settlePriestChoices(ctx: BgaConverterHost, note: BgaNote): void {
  const notes = ctx.game.notes;
  for (let guard = 0; guard < 8 && !ctx.stopped; guard++) {
    const choosing = ctx.state.players.find((p) => p.priestChoicesOwed > 0);
    if (choosing === undefined) break;
    const id = ctx.idOfFaction(choosing.faction);
    let unlock: BgaNote | undefined;
    for (let i = note.index; i < notes.length; i++) {
      const m = notes[i]!;
      if (m.packet > note.packet + 2) break;
      if (
        m.type === 'priestFromTerrainCycle' &&
        m.str('player_id') === id &&
        !ctx.usedNotes.has(m.index)
      ) {
        unlock = m;
        break;
      }
    }
    if (unlock !== undefined) {
      ctx.usedNotes.add(unlock.index);
      const title = /title='([a-z]+)'/.exec(unlock.str('terrain') ?? '')?.[1] ?? '';
      ctx.doMove(
        { $type: 'ChoosePriest', player: choosing.faction, unlock: bgaToTerrain(title) },
        unlock,
      );
    } else {
      ctx.doMove({ $type: 'ChoosePriest', player: choosing.faction, unlock: null }, note);
    }
  }
}

// The Djinni's two starting steps: BGA logs them (advanceCultTrack) with the factions, Core takes
// them in turn with the last starting dwellings. Sent when Core is waiting for them.
function settleStartingSteps(ctx: BgaConverterHost): void {
  if (!Rules.isStartingStepsTurn(ctx.state) || ctx.state.activePlayer === null) return;
  const active = ctx.state.activePlayer;
  const id = ctx.idOfFaction(active);
  const step = ctx.game.notes.find(
    (m) => m.type === 'advanceCultTrack' && m.str('player_id') === id,
  );
  if (step === undefined) {
    ctx.stop(
      null,
      `The ${nameOf(active)} owe their starting steps, but BGA logs no cult advance for them.`,
    );
    return;
  }
  ctx.doMove(
    {
      $type: 'TakeStartingSteps',
      player: active,
      track: bgaToTrack(step.str('cult_id') ?? step.str('cult_name') ?? ''),
    },
    step,
  );
}

function flushPyro(ctx: BgaConverterHost): void {
  const later = ctx.pyroLater;
  if (later === null) return;
  ctx.pyroLater = null;
  for (let i = 0; i < later.steps && !ctx.stopped; i++) {
    ctx.free(later.faction, { $type: 'AdvancePyro', player: later.faction }, later.note);
  }
}

function handlePyro(ctx: BgaConverterHost, f: Faction, steps: number, note: BgaNote): void {
  const conversion = findInSamePacketAfter(
    ctx.game.notes,
    note,
    (m) =>
      m.type === 'conversionsApplied' &&
      m.str('player_id') === note.str('player_id') &&
      m.amount('power_spent') > 0 &&
      !ctx.consumed.has(m.index),
  );
  const conversionFollows = conversion !== undefined;
  // BGA logs the pyro and the conversions as totals, in no order. As in 526060511 #411 (2/1/0 +
  // 5 power -> 6 coins: convert 2, gain 5, convert 4): just enough of the packet's power-to-coin
  // conversions go first for none of the pyro's power to be wasted (each takes a token from bowl 3
  // to bowl 1: 2 more to gain).
  if (conversion !== undefined) {
    const power = playerOf(ctx.state, f).power;
    const room = 2 * power.bowl1 + power.bowl2;
    const toCoins =
      Math.max(
        0,
        conversion.amount('power_spent') -
          5 * conversion.amount('priests_gained') -
          3 * Math.max(0, conversion.amount('workers_gained') - conversion.amount('priests_spent')),
      ) - (ctx.preConverted.get(conversion.index) ?? 0);
    const first = Math.min(Math.min(Math.trunc((steps - room + 1) / 2), toCoins), power.bowl3);
    for (let i = 0; i < first && !ctx.stopped; i++) {
      ctx.free(f, { $type: 'ConvertPowerToCoin', player: f }, conversion);
      ctx.preConverted.set(conversion.index, (ctx.preConverted.get(conversion.index) ?? 0) + 1);
    }
  }
  for (let i = 0; i < steps && !ctx.stopped; i++) {
    const power = playerOf(ctx.state, f).power;
    if (conversionFollows && power.bowl1 + power.bowl2 === 0) {
      ctx.pyroLater = { faction: f, steps: steps - i, note };
      return;
    }
    ctx.free(f, { $type: 'AdvancePyro', player: f }, note);
  }
}

// Older logs fold the Alchemists' VP -> coins into conversionsApplied: the coins that neither power nor workers paid.
function alchemistsVictoryPointCoins(note: BgaNote, f: Faction): number {
  if (f !== 'Alchemists') return 0;
  const powerSpent = note.amount('power_spent');
  const workersGained = note.amount('workers_gained');
  const priestsGained = note.amount('priests_gained');
  const priestsSpent = note.amount('priests_spent');
  const workersSpent = note.amount('workers_spent');
  const coinsGained = note.amount('coins_gained');
  const powerToCoin =
    powerSpent - 5 * priestsGained - 3 * Math.max(0, workersGained - priestsSpent);
  return Math.max(0, coinsGained - workersSpent - Math.max(0, powerToCoin));
}

function convertBeforeLastEndTurn(ctx: BgaConverterHost, note: BgaNote, f: Faction): boolean {
  let index = -1;
  for (let i = ctx.applied.length - 1; i >= 0; i--) {
    const m = ctx.applied[i]!;
    if (m.$type === 'EndTurn' && m.player === f) {
      index = i;
      break;
    }
  }
  if (index < 0) return false;
  const tail = ctx.applied.slice(index);
  for (let i = 0; i < tail.length; i++) {
    if (!ctx.history.undo()) {
      ctx.stop(note, "Couldn't go back to the player's last End turn to make a conversion there.");
      return true;
    }
  }
  ctx.applied.splice(index, tail.length);
  if (ctx.actionStart !== null && ctx.actionStart.index >= index) {
    ctx.actionStart = null;
  }
  ctx.appendTrace(
    `${note.place.padEnd(7, ' ')} (conversion logged during the round-end spades: made before the ${nameOf(f)}' last End turn)`,
  );
  ctx.convertingEarlier = true;
  try {
    handleConversions(ctx, note, f);
  } finally {
    ctx.convertingEarlier = false;
  }
  if (ctx.stopped) return true;
  for (const t of tail) {
    if (!ctx.history.apply(t).accepted) {
      ctx.stop(
        note,
        `After the conversion before their last End turn, Core refuses ${t.$type} again.`,
      );
      return true;
    }
    ctx.applied.push(t);
  }
  return true;
}

// BGA's conversions come as totals (spent: power, priests, workers; gained: priests, workers, coins);
// Core's one at a time. Priests -> workers and workers -> coins are read from what was spent; the
// power conversions are the rest.
function handleConversions(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  let powerSpent = note.amount('power_spent');
  const priestsSpent = note.amount('priests_spent');
  const workersSpent = note.amount('workers_spent');
  const priestsGained = note.amount('priests_gained');
  const workersGained = note.amount('workers_gained');
  let coinsGained = note.amount('coins_gained');
  if (
    powerSpent + priestsSpent + workersSpent + priestsGained + workersGained + coinsGained ===
    0
  ) {
    return;
  }
  const victoryPointCoins = alchemistsVictoryPointCoins(note, f);
  coinsGained -= victoryPointCoins;
  const pre = ctx.preConverted.get(note.index) ?? 0; // made already, before a pyro (handlePyro)
  powerSpent -= pre;
  coinsGained -= pre;

  // During the round-end spades Core allows no conversion: made where it last could be, before the
  // player's last End turn (after their pass tile), the moves since made again (742519089 #259).
  if (
    !ctx.convertingEarlier &&
    ctx.state.phase === 'RoundEndSpades' &&
    convertBeforeLastEndTurn(ctx, note, f)
  ) {
    return;
  }
  if (!ctx.convertingEarlier) {
    ensureActive(ctx, f, ctx.startsNextTurn(f, note), note); // first: what a conversion gives is measured with the faction active
  }

  // What one conversion gives this faction now, as Core has it (the Dynion Geifr's priest: 2 workers
  // and 2 coins; the Enlightened with their stronghold: double); 1 if Core can't make it at the moment.
  const gain = (
    move: Move,
    what: (p: PlayerState) => number,
    otherwise = 1,
    from: GameState | null = null,
  ): number => {
    let at = from ?? ctx.state;
    let tried = Rules.apply(at, move);
    // Refused here (mid-action: 862476363 #347, the Enlightened with their stronghold getting 2
    // coins a power): measured before the action instead, with power to spare.
    if (
      !tried.accepted &&
      from === null &&
      ctx.actionStart !== null &&
      isInGame(ctx.actionStart.before, f)
    ) {
      const before = ctx.actionStart.before;
      at = withPlayer(before, {
        ...playerOf(before, f),
        power: createPower(0, 0, CONFIG.powerTokens),
      });
      tried = Rules.apply(at, move);
    }
    const gained = tried.accepted ? what(playerOf(tried.state, f)) - what(playerOf(at, f)) : 0;
    return gained > 0 ? gained : otherwise;
  };

  const priestToWorker = priestsSpent;
  const workerToCoin = workersSpent;
  // Priests spent that aren't in hand yet come from the power -> priest conversions in the same
  // note: those first (761559628 #87: the Dynion Geifr with 1 priest, 5 power and 2 priests -> 1
  // priest, 4 workers, 4 coins).
  const priestsFirst = priestToWorker > playerOf(ctx.state, f).priests.length && priestsGained > 0;
  const triedPriest = priestsFirst
    ? Rules.apply(ctx.state, { $type: 'ConvertPowerToPriest', player: f })
    : null;
  const priestFrom = triedPriest !== null && triedPriest.accepted ? triedPriest.state : ctx.state;

  const priestWorkers =
    priestToWorker > 0
      ? gain({ $type: 'ConvertPriestToWorker', player: f }, (p) => p.workers, 1, priestFrom)
      : 1;
  const priestCoins =
    priestToWorker > 0
      ? gain({ $type: 'ConvertPriestToWorker', player: f }, (p) => p.coins, 0, priestFrom)
      : 0;
  const workerCoins =
    workerToCoin > 0 ? gain({ $type: 'ConvertWorkerToCoin', player: f }, (p) => p.coins) : 1;
  const powerPriests =
    priestsGained > 0
      ? gain({ $type: 'ConvertPowerToPriest', player: f }, (p) => p.priests.length)
      : 1;
  const powerToPriest = Math.trunc(priestsGained / powerPriests);
  const workersLeft = workersGained - priestToWorker * priestWorkers;
  const powerWorkers =
    workersLeft > 0 ? gain({ $type: 'ConvertPowerToWorker', player: f }, (p) => p.workers) : 1;
  const powerToWorker = Math.trunc(workersLeft / powerWorkers);
  const coinsLeft = coinsGained - workerToCoin * workerCoins - priestToWorker * priestCoins;
  const powerCoins =
    coinsLeft > 0 ? gain({ $type: 'ConvertPowerToCoin', player: f }, (p) => p.coins) : 1;
  const powerToCoin = Math.trunc(coinsLeft / powerCoins);

  if (
    powerToWorker < 0 ||
    powerToCoin < 0 ||
    powerSpent !== 5 * powerToPriest + 3 * powerToWorker + powerToCoin
  ) {
    ctx.problem(
      note,
      `these conversion totals don't add up as Core's conversions (power ${powerSpent}, priests ${priestsSpent}, workers ${workersSpent} → priests ${priestsGained}, workers ${workersGained}, coins ${coinsGained}); converted as far as they go`,
    );
  }

  const repeat = (times: number, makeMove: () => Move): void => {
    for (let i = 0; i < times && !ctx.stopped; i++) {
      ctx.free(f, makeMove(), note);
    }
  };
  repeat(victoryPointCoins, () => ({ $type: 'ConvertVictoryPointToCoin', player: f }));
  if (priestsFirst) repeat(powerToPriest, () => ({ $type: 'ConvertPowerToPriest', player: f }));
  repeat(priestToWorker, () => ({ $type: 'ConvertPriestToWorker', player: f }));
  if (!priestsFirst) repeat(powerToPriest, () => ({ $type: 'ConvertPowerToPriest', player: f }));
  repeat(Math.max(0, powerToWorker), () => ({ $type: 'ConvertPowerToWorker', player: f }));
  repeat(Math.max(0, powerToCoin), () => ({ $type: 'ConvertPowerToCoin', player: f }));
  repeat(workerToCoin, () => ({ $type: 'ConvertWorkerToCoin', player: f }));
  if (ctx.pyroLater?.faction === f) {
    flushPyro(ctx);
  }
}

function handleMessage(ctx: BgaConverterHost, note: BgaNote): void {
  const log = note.log;
  if (log.includes('sacrificed')) {
    ctx.withPlayer(note, (f) => {
      ensureActive(ctx, f, ctx.startsNextTurn(f, note), note);
      // The Firewalkers' pyro power BGA logs after the burn in the same packet: it came first (it fills bowl 2).
      const pyros: BgaNote[] = [];
      for (let i = note.index + 1; i < ctx.game.notes.length; i++) {
        const m = ctx.game.notes[i]!;
        if (m.packet !== note.packet) break;
        if (
          m.type === 'justAMessage' &&
          m.log.includes('moves their VP marker') &&
          m.hasArg('vp') &&
          m.str('player_id') === note.str('player_id') &&
          !ctx.consumed.has(m.index)
        ) {
          pyros.push(m);
        }
      }
      for (const pyro of pyros) {
        ctx.consumed.add(pyro.index);
        handlePyro(ctx, f, pyro.amount('vp'), pyro);
      }
      const burns = note.hasArg('sacrificed_number')
        ? note.amount('sacrificed_number')
        : note.amount('power_gained');
      for (let i = 0; i < burns && !ctx.stopped; i++) {
        ctx.free(f, { $type: 'BurnPower', player: f }, note);
      }
    });
  } else if (log.includes('moves their VP marker') && note.hasArg('vp')) {
    // the Firewalkers' pyro, a power each
    ctx.withPlayer(note, (f) => {
      ensureActive(ctx, f, ctx.startsNextTurn(f, note), note);
      handlePyro(ctx, f, note.amount('vp'), note);
    });
  } else if (log.includes('(Alchemists Ability)') && note.hasArg('vp_spent')) {
    ctx.withPlayer(note, (f) => {
      ensureActive(ctx, f, ctx.startsNextTurn(f, note), note);
      for (let i = 0; i < note.amount('vp_spent') && !ctx.stopped; i++) {
        ctx.free(f, { $type: 'ConvertVictoryPointToCoin', player: f }, note);
      }
    });
  } else if (log.includes('declines getting Power via Structures')) {
    handleDecision(ctx, note);
  } else if (log.includes('Cleanup phase') || log.includes('Final scoring')) {
    endOfRound(ctx, note, settleTreasury);
  } else if (log.includes('Income phase') || log.includes('Action phase')) {
    finishRoundEndSpades(ctx, note);
  }
}

// A town's steps on every track. Newer BGA logs them after the town, one track per packet in the
// order the player chose (advanceCultTrack, then specialActionUsed with no favor or pass tile):
// Core made them with the town, so those notes are used up here. With fewer keys than tracks
// reaching 10 (topStepChoiceOwed), the key goes where BGA shows a 9 -> 10 (927967865 #357: Air,
// not Fire); with no such note, the first track that can take it.
function townTrackSteps(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const id = note.str('player_id');
  const later: BgaNote[] = [];
  for (let i = note.index + 1; i < ctx.game.notes.length; i++) {
    const m = ctx.game.notes[i]!;
    if (m.packet > note.packet + 6) break;
    later.push(m);
  }
  const steps = later
    .filter(
      (m) =>
        m.type === 'advanceCultTrack' &&
        m.str('player_id') === id &&
        (m.str('addendum') ?? '') === '' &&
        !ctx.usedNotes.has(m.index),
    )
    .slice(0, 4);
  const distinctTracks = new Set(steps.map((m) => m.str('cult_id') ?? m.str('cult_name')));
  const perTrack = steps.length === 4 && distinctTracks.size === 4;
  if (perTrack) {
    for (const step of steps) {
      ctx.usedNotes.add(step.index);
      const used = later.find(
        (m) =>
          m.packet === step.packet &&
          m.type === 'specialActionUsed' &&
          m.str('player_id') === id &&
          !m.hasArg('favor_id') &&
          !m.hasArg('bonus_id'),
      );
      if (used !== undefined) ctx.usedNotes.add(used.index);
    }
  }
  for (
    let guard = 0;
    guard < 4 && playerOf(ctx.state, f).topStepChoiceOwed && !ctx.stopped;
    guard++
  ) {
    const p = playerOf(ctx.state, f);
    const held = p.topStepsHeld ?? [];
    const source = perTrack
      ? steps
      : later.filter((m) => m.type === 'advanceCultTrack' && m.str('player_id') === id);
    let chosen: Track | undefined;
    for (const m of source) {
      if (m.int('initial_pos') === CONFIG.trackMax - 1 && m.int('final_pos') === CONFIG.trackMax) {
        const track = bgaToTrack(m.str('cult_id') ?? m.str('cult_name') ?? '');
        if (held.includes(track) && p.trackSteps[TRACK_INDEX[track]] === CONFIG.trackMax - 1) {
          chosen = track;
          break;
        }
      }
    }
    chosen ??= held.find((track) => p.trackSteps[TRACK_INDEX[track]] === CONFIG.trackMax - 1);
    if (chosen === undefined) break;
    ctx.doMove({ $type: 'TakeTopStep', player: f, track: chosen }, note);
  }
}

function handleTown(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  resolveOffers(ctx); // a town waits for the action's power offers (BGA often forms it first)
  const townId = note.int('town_id') ?? -1;
  const key = ctx.keyTiles.get(townId);
  if (key === undefined) {
    ctx.stop(note, `Town tile ${townId} is not in the game data.`);
    return;
  }
  if (
    f === 'Atlanteans' &&
    ctx.state.phase === 'PlacingDwellings' &&
    !playerOf(ctx.state, f).startingTownOwed
  ) {
    ctx.atlanteansTown = note; // their starting town, logged before their stronghold: taken once that is down (handleDwelling)
    return;
  }
  // A Mermaids' river town taken at the start of their turn (BGA state 414, 894202965 #263): their turn first.
  if (ctx.state.phase === 'Playing' && ctx.state.activePlayer !== f) {
    ensureActive(ctx, f, false, note);
  }
  let form: FormTownMove = {
    $type: 'FormTown',
    player: f,
    token: key,
    hex: ctx.keyHex(f, ctx.hex(note.str('bts_id'))),
  };
  // Older BGA tables counted the Mermaids' Coral Reef as an ordinary structure in a town, the key
  // on land (117377020 #336, 117525907 #328). In Core a town through the Reef has its key on the
  // Reef. If it may go there, it goes there, with a warning. (A key on another river hex of such a
  // town, 129565288 and 134295961, can't be rescued: BGA did not yet keep keys off river hexes
  // other than the Reef in a town holding it.)
  const reef = f === 'Mermaids' ? landscapeHex(ctx.state, f) : null;
  if (
    f === 'Mermaids' &&
    !Rules.apply(ctx.state, form).accepted &&
    reef !== null &&
    reef !== form.hex &&
    Rules.apply(ctx.state, { ...form, hex: reef }).accepted
  ) {
    ctx.problem(
      note,
      `BGA puts the Mermaids' key on ${hexName(ctx.state, form.hex)}, in a town joined through their Coral Reef ` +
        `(older BGA counted the Reef as an ordinary structure): the key goes on the Reef (${hexName(ctx.state, reef)}) instead`,
    );
    form = { ...form, hex: reef };
  }
  if (!ctx.doMove(form, note)) return;
  townTrackSteps(ctx, note, f);
  if (playerOf(ctx.state, f).witchesTownBonusHex === null) return;
  // The Witches with Raven's Blunder: BGA logs the 5 VP ("Witches Ability") or a 3-step cult advance.
  const packet: BgaNote[] = [];
  for (let i = note.index + 1; i < ctx.game.notes.length; i++) {
    const m = ctx.game.notes[i]!;
    if (m.packet > note.packet + 1) break;
    if (m.str('player_id') === note.str('player_id')) packet.push(m);
  }
  const steps = packet.find((m) => m.type === 'advanceCultTrack' && m.int('inc_value') === 3);
  if (
    packet.some(
      (m) => m.type === 'updateScore' && m.log.includes('Ability') && m.int('score_inc') === 5,
    ) ||
    steps === undefined
  ) {
    ctx.doMove({ $type: 'ChooseTownBonus', player: f, track: null }, note);
  } else {
    ctx.doMove(
      {
        $type: 'ChooseTownBonus',
        player: f,
        track: bgaToTrack(steps.str('cult_id') ?? steps.str('cult_name') ?? ''),
      },
      note,
    );
  }
}

function handleDwelling(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const hex = ctx.hex(note.str('bts_id'));
  if (ctx.state.phase === 'PlacingDwellings') {
    settleStartingSteps(ctx);
    // The Atlanteans start with their stronghold ("places a Faction Stronghold").
    const structType = note.str('struct_type');
    const kind: PieceKind = structType !== null ? bgaToBuilding(structType) : 'Dwelling';
    if (!ctx.stopped) {
      ctx.doMove({ $type: 'PlaceStartingDwelling', dwelling: ctx.nextPiece(f, kind), hex }, note);
    }
    if (!ctx.stopped && f === 'Atlanteans' && ctx.atlanteansTown !== null) {
      const town = ctx.atlanteansTown;
      ctx.atlanteansTown = null;
      handleTown(ctx, town, f);
    }
    return;
  }
  resolveOffers(ctx);
  const p = playerOf(ctx.state, f);
  if (
    ctx.state.activePlayer === f &&
    (p.lakeDwellingOwed || (p.iceMassesOwed !== null && p.iceMassesOwed.length > 0))
  ) {
    ctx.doMove({ $type: 'PlaceFreeDwelling', dwelling: ctx.nextPiece(f, 'Dwelling'), hex }, note); // the Wisps' Lake, the Snow Shamans' Ice
    return;
  }
  if (
    ctx.state.activePlayer === f &&
    spadesPending(ctx.state) &&
    ctx.state.spadedHexes.includes(hex)
  ) {
    if (p.spadesOwed > 0 && !ctx.doMove({ $type: 'FinishSpades', player: f }, note)) {
      return; // the spades not used are given up first
    }
    const piece =
      f === 'Changelings' ? ctx.changelingDwelling(note, hex, true) : ctx.nextPiece(f, 'Dwelling');
    ctx.doMove({ $type: 'BuildOnSpadedHex', dwelling: piece, hex }, note);
    return;
  }
  ensureActive(ctx, f, true, note);
  const piece =
    f === 'Changelings' ? ctx.changelingDwelling(note, hex) : ctx.nextPiece(f, 'Dwelling');
  ctx.doMove({ $type: 'BuildDwelling', dwelling: piece, hex }, note);
}

function handleDeclineDwelling(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  if (
    ctx.state.phase !== 'Playing' ||
    ctx.state.activePlayer !== f ||
    !spadesPending(ctx.state) ||
    playerOf(ctx.state, f).spadesOwed > 0
  ) {
    return;
  }
  // "For now": a dwelling there later is a new action (713223885 #399: the Dwarves tunnel again;
  // 198809215 #336: the Witches' Ride). In all 253 samples none follows in the same turn.
  ctx.doMove({ $type: 'FinishSpades', player: f }, note);
}

function handleTransformed(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const hex = ctx.hex(note.str('bts_id'));
  const to = bgaToTerrain(note.str('terrain_dest') ?? '');
  if (ctx.state.phase === 'PlacingDwellings') {
    return; // a volcano faction's starting spot: PlaceStartingDwelling makes the Volcano
  }
  if (note.log.includes('places his Special Landscape')) {
    // The landscape itself (the Mermaids' on a river): landscapePlaced follows. With a pass tile's
    // spade, that action is taken now.
    const spade = findInSamePacketAfter(
      ctx.game.notes,
      note,
      (m) => m.type === 'specialActionUsed' && m.str('player_id') === note.str('player_id'),
    );
    if (spade !== undefined) {
      ctx.usedNotes.add(spade.index);
      resolveOffers(ctx);
      ensureActive(ctx, f, true, note);
      ctx.doMove({ $type: 'BonusSpades', player: f, source: sourceOf(spade) }, note);
    }
    return;
  }
  // The Architects' bridge discount comes only with the build: their dwelling on this hex (same
  // packet) is sent as BuildDwelling, which transforms too.
  if (
    f === 'Architects' &&
    playerOf(ctx.state, f).spadesOwed === 0 &&
    findInSamePacketAfter(ctx.game.notes, note, (m) => m.type === 'specialActionUsed') ===
      undefined &&
    findInSamePacketAfter(
      ctx.game.notes,
      note,
      (m) =>
        m.type === 'dwellingPlaced' &&
        m.str('player_id') === note.str('player_id') &&
        m.str('bts_id') === note.str('bts_id'),
    ) !== undefined
  ) {
    return;
  }
  if (ctx.state.phase === 'RoundEndSpades') {
    spenderIs(ctx, f, note);
    ctx.doMove({ $type: 'SpendSpades', player: f, hex, to }, note);
    return;
  }
  resolveOffers(ctx);
  if (
    ctx.state.phase === 'Playing' &&
    ctx.state.activePlayer === f &&
    playerOf(ctx.state, f).spadesOwed > 0
  ) {
    ctx.doMove({ $type: 'SpendSpades', player: f, hex, to }, note);
    return;
  }
  // A pass tile's spade (or a favor's): BGA logs the transform, then specialActionUsed, in one packet.
  const special = findInSamePacketAfter(
    ctx.game.notes,
    note,
    (m) => m.type === 'specialActionUsed' && m.str('player_id') === note.str('player_id'),
  );
  ensureActive(ctx, f, true, note);
  if (special !== undefined) {
    ctx.usedNotes.add(special.index);
    ctx.doMove({ $type: 'BonusSpades', player: f, source: sourceOf(special) }, note);
    if (!ctx.stopped) {
      ctx.doMove({ $type: 'SpendSpades', player: f, hex, to }, note);
    }
    return;
  }
  ctx.doMove({ $type: 'TransformTerrain', player: f, hex, to }, note);
}

// The Acolytes pay a Volcano with cult steps: BGA's spent_cults names the track.
function payAcolyteSteps(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  if (ctx.stopped || playerOf(ctx.state, f).cultStepsToPay === 0) return;
  const spent = note.args.spent_cults;
  if (!isJsonObject(spent)) return;
  for (const [key, value] of Object.entries(spent)) {
    const amount = bgaInt(value);
    if (amount !== null && amount > 0 && playerOf(ctx.state, f).cultStepsToPay > 0) {
      const track = bgaToTrack(key.replaceAll('spent_', '').replaceAll('cult', ''));
      ctx.doMove({ $type: 'PayCultSteps', player: f, track }, note);
    }
  }
}

function handleLandscape(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const hex = ctx.hex(note.str('bts_id'));
  resolveOffers(ctx);
  // Laid on a hex just transformed (or with free spades) it is part of that action; otherwise it is the action.
  if (!(ctx.state.activePlayer === f && spadesPending(ctx.state))) {
    ensureActive(
      ctx,
      f,
      !hasOffer(playerOf(ctx.state, f).landscapeOffers, LandscapeOffer.Portal),
      note,
    );
  }
  ctx.doMove({ $type: 'PlaceLandscape', player: f, hex }, note);
}

function handleUpgraded(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const newStruct = isJsonObject(note.args.new_struct) ? note.args.new_struct : null;
  const oldStruct = isJsonObject(note.args.old_struct) ? note.args.old_struct : null;
  const kind = bgaToBuilding(newStruct !== null ? (bgaStr(newStruct.struct_type) ?? '') : '');
  const hex = ctx.hex(newStruct !== null ? bgaStr(newStruct.bts_id) : null);
  ensureActive(ctx, f, true, note);
  // The Changelings with their stronghold may put the dwelling back beside it: BGA's old_struct
  // then has struct_order 9 (941433855 #173).
  const beside =
    f === 'Changelings' &&
    oldStruct !== null &&
    bgaStr(oldStruct.struct_type) === 'dwelling' &&
    bgaStr(oldStruct.struct_order) === '9';
  ctx.doMove(
    {
      $type: 'UpgradeBuilding',
      building: ctx.nextPiece(f, kind),
      hex,
      returnBesideStronghold: beside,
    },
    note,
  );
}

function handlePriest(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const track = bgaToTrack(note.str('cult_id') ?? note.str('cult_name') ?? '');
  const slot = bgaPriestSlot(note.int('order_space_id') ?? -1);
  ensureActive(ctx, f, true, note);
  const priest = playerTopPriest(playerOf(ctx.state, f));
  if (priest === null) {
    ctx.stop(
      note,
      `BGA sends a priest of the ${factionName(f)} to a cult, but in Core they have none in hand.`,
    );
    return;
  }
  ctx.doMove({ $type: 'PlacePriest', priest, track, slot }, note);
}

function handleShipping(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  if (
    note.log.includes('for free') ||
    (note.str('priests_cost') === null && note.str('coins_cost') === null)
  ) {
    return; // the Mermaids' stronghold: Core moves them up by itself (checked with the counts)
  }
  ensureActive(
    ctx,
    f,
    !hasOffer(playerOf(ctx.state, f).landscapeOffers, LandscapeOffer.Shipping),
    note,
  );
  ctx.doMove({ $type: 'UpgradeShipping', player: f }, note);
}

// The Snow Shamans' free step for passing: BGA logs it before the pass, in the same packet; Core takes it after.
function handleShamansStep(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  if (!playerOf(ctx.state, f).freeUpgradeOwed) {
    const pass = findInSamePacketAfter(
      ctx.game.notes,
      note,
      (m) =>
        (m.type === 'playerPassed' || m.type === 'firstPlayerChanged') &&
        m.str('player_id') === note.str('player_id'),
    );
    if (pass === undefined) {
      ctx.stop(note, "The Snow Shamans' free step with no pass after it.");
      return;
    }
    ensureActive(ctx, f, true, pass);
    ctx.doMove({ $type: 'Pass', player: f }, pass);
    ctx.usedNotes.add(pass.index);
    if (ctx.stopped) return;
  }
  ctx.doMove(
    note.type === 'advanceShippingTrack'
      ? { $type: 'UpgradeShipping', player: f }
      : { $type: 'UpgradeSpades', player: f },
    note,
  );
}

function handlePowerAction(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const used = findInSamePacketAfter(ctx.game.notes, note, (m) => m.type === 'actionUsed');
  const id = used?.int('action_id') ?? null;
  if (id === null) {
    ctx.stop(note, 'A power action without the actionUsed that names it.');
    return;
  }
  ensureActive(ctx, f, true, note);
  // Chash Dallah with their stronghold may pay a power action in coins (all of it): BGA's
  // power_cost icon then says Coins; older logs without it: when the power isn't there.
  let action: TakePowerActionMove = {
    $type: 'TakePowerAction',
    player: f,
    action: bgaPowerAction(id),
  };
  const cost = note.str('power_cost') ?? '';
  if (
    f === 'ChashDallah' &&
    (cost.includes("title='Coins'") ||
      (!Rules.apply(ctx.state, action).accepted &&
        Rules.apply(ctx.state, { ...action, payWithCoins: true }).accepted))
  ) {
    action = { ...action, payWithCoins: true };
  }
  ctx.doMove(action, note);
}

function handleSpecialAction(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  if (ctx.usedNotes.has(note.index)) return;
  const source = sourceOf(note);
  // The Prospectors' pass-tile spade, which Core turns into a priest ("gains 1 spades_converted");
  // the Acolytes', which Core makes a cult step owed: BGA's advanceCultTrack "(Acolyte ability)"
  // after it names the track (941433855 #186).
  if (note.hasArg('spades_converted')) {
    ensureActive(ctx, f, true, note);
    if (ctx.doMove({ $type: 'BonusSpades', player: f, source }, note)) {
      for (
        let guard = 0;
        guard < 6 && playerOf(ctx.state, f).cultStepsOwed > 0 && !ctx.stopped;
        guard++
      ) {
        takeOwedCultSteps(ctx, f, note);
      }
    }
    return;
  }
  // Neither a pass tile nor a favor, with a cult step owed: the Cultists' step for an opponent taking their power.
  if (source === 'Stronghold' && playerOf(ctx.state, f).cultStepsOwed > 0) {
    const owed = findInSamePacketBefore(
      ctx.game.notes,
      note,
      (m) => m.type === 'advanceCultTrack' && m.str('player_id') === note.str('player_id'),
    );
    if (owed === undefined) {
      ctx.stop(note, `The ${nameOf(f)} owe a cult step, but BGA logs no cult advance with it.`);
    } else {
      ctx.doMove(
        {
          $type: 'TakeCultStep',
          player: f,
          track: bgaToTrack(owed.str('cult_id') ?? owed.str('cult_name') ?? ''),
        },
        note,
      );
    }
    return;
  }
  const step = findInSamePacketBefore(
    ctx.game.notes,
    note,
    (m) => m.type === 'advanceCultTrack' && m.str('player_id') === note.str('player_id'),
  );
  if (step !== undefined && ctx.usedNotes.has(step.index)) {
    return; // the stronghold action's own (actionUsed {stronghold}): already sent with its cult step
  }
  if (
    source === 'Stronghold' &&
    findInSamePacketBefore(
      ctx.game.notes,
      note,
      (m) =>
        m.type === 'actionUsed' &&
        m.hasArg('stronghold') &&
        m.str('player_id') === note.str('player_id'),
    ) !== undefined
  ) {
    return;
  }
  // A spade logged before the transform or landscape that spends it (same packet): the spades now, spent by that note.
  if (
    step === undefined &&
    source !== 'Stronghold' &&
    findInSamePacketAfter(
      ctx.game.notes,
      note,
      (m) =>
        (m.type === 'landscapePlaced' || m.type === 'terrainTransformed') &&
        m.str('player_id') === note.str('player_id') &&
        m.amount('spades_used') > 0,
    ) !== undefined
  ) {
    resolveOffers(ctx);
    ensureActive(ctx, f, true, note);
    ctx.doMove({ $type: 'BonusSpades', player: f, source }, note);
    return;
  }
  if (step === undefined) {
    ctx.stop(
      note,
      `A ${source} action other than a cult step (BGA: favor_id ${note.str('favor_id') ?? ''}, bonus_id ${note.str('bonus_id') ?? ''}) is not converted yet.`,
    );
    return;
  }
  ensureActive(ctx, f, true, note);
  ctx.doMove(
    {
      $type: 'BonusCultStep',
      player: f,
      source,
      track: bgaToTrack(step.str('cult_id') ?? step.str('cult_name') ?? ''),
    },
    note,
  );
}

// A stronghold action: BGA logs its effect in the counters, then actionUsed {stronghold: true}.
function handleStrongholdAction(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  // For actions with a choice BGA logs the effect after actionUsed, in the same packet: that note says where.
  const effect = (type: string): BgaNote | undefined => {
    const found = findInSamePacketAfter(
      ctx.game.notes,
      note,
      (m) => m.type === type && m.str('player_id') === note.str('player_id'),
    );
    if (found !== undefined) ctx.usedNotes.add(found.index);
    return found;
  };
  // A note of this type by this player in this packet (before or after) or the next one; marked used.
  const near = (type: string, nextPacket = false): BgaNote | undefined => {
    const maxPacket = note.packet + (nextPacket ? 1 : 0);
    let best: BgaNote | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const m of ctx.game.notes) {
      if (
        m.packet >= note.packet &&
        m.packet <= maxPacket &&
        m.type === type &&
        m.str('player_id') === note.str('player_id') &&
        !ctx.usedNotes.has(m.index)
      ) {
        const dist = Math.abs(m.index - note.index);
        if (dist < bestDist) {
          bestDist = dist;
          best = m;
        }
      }
    }
    if (best !== undefined) ctx.usedNotes.add(best.index);
    return best;
  };
  const hexOf = (e: BgaNote | undefined, key?: string): number | null => {
    if (e === undefined) return null;
    if (key === undefined) return ctx.hex(e.str('bts_id'));
    const sub = e.args[key];
    return ctx.hex(isJsonObject(sub) ? bgaStr(sub.bts_id) : null);
  };

  const source: BonusSource = 'Stronghold';
  const actionKind = factionStrongholdAction(f);
  let move: Move | null = null;

  switch (actionKind) {
    case 'CoinsForTradingPosts':
      move = { $type: 'BonusCoinsForTradingPosts', player: f, source };
      break;
    case 'FourPower':
      move = { $type: 'BonusFourPower', player: f, source };
      break;
    case 'TwoSpades':
      move = { $type: 'BonusSpades', player: f, source }; // the transform follows as its own note (SpendSpades)
      break;
    case 'DoubleAction':
      move = { $type: 'BonusDoubleAction', player: f, source };
      break;
    case 'BuildOnHomeTerrain': {
      const hex = hexOf(effect('dwellingPlaced'));
      if (hex !== null) move = { $type: 'BonusBuild', player: f, source, hex };
      break;
    }
    case 'FreeTradingPost': {
      const hex = hexOf(effect('structureUpgraded'), 'new_struct');
      if (hex !== null) move = { $type: 'BonusTradingPost', player: f, source, hex };
      break;
    }
    case 'Sandstorm': {
      const hex = hexOf(effect('terrainTransformed'));
      if (hex !== null) move = { $type: 'BonusSandstorm', player: f, source, hex };
      break;
    }
    case 'TwoCultSteps': {
      const step = effect('advanceCultTrack');
      if (step !== undefined) {
        move = {
          $type: 'BonusCultStep',
          player: f,
          source,
          track: bgaToTrack(step.str('cult_id') ?? step.str('cult_name') ?? ''),
        };
      }
      break;
    }
    case 'RiverTokens': {
      // The Children of the Wyrm: tokenPlaced (before actionUsed) names the river hexes.
      const tokens = near('tokenPlaced');
      if (tokens !== undefined) {
        const a = tokens.str('bts_id_1');
        const b = tokens.str('bts_id_2');
        move = {
          $type: 'BonusRiverTokens',
          player: f,
          source,
          hexA: a !== null && a !== 'null' ? ctx.hex(a) : null,
          hexB: b !== null && b !== 'null' ? ctx.hex(b) : null,
        };
      } else {
        move = { $type: 'BonusRiverTokens', player: f, source, hexA: null };
      }
      break;
    }
    case 'SelkiesSpade': {
      // The Selkies: actionUsed, then the transform and the dwelling (one move in Core).
      const built = effect('dwellingPlaced');
      if (built !== undefined) {
        effect('terrainTransformed');
        move = {
          $type: 'BonusSelkiesBuild',
          dwelling: ctx.nextPiece(f, 'Dwelling'),
          source,
          hex: ctx.hex(built.str('bts_id')),
        };
      } else {
        // Only the transform (no dwelling): the spade, spent by the terrainTransformed that follows (SpendSpades).
        move = { $type: 'BonusSpades', player: f, source };
      }
      break;
    }
    case 'TokensToBowlThree': {
      // The Time Travellers: powerActionConvert "moves N from Bowl I to Bowl III" (before actionUsed).
      const moved = near('powerActionConvert');
      if (moved !== undefined) {
        move = {
          $type: 'BonusTokensToBowlThree',
          player: f,
          source,
          count: moved.amount('power_moved'),
        };
      }
      break;
    }
    case 'Shapeshift': {
      // The Shapeshifters: shapeshifted names the new home; tokens removed = paid with tokens.
      const shifted = near('shapeshifted');
      if (shifted !== undefined) {
        move = {
          $type: 'BonusShapeshift',
          player: f,
          source,
          to: bgaToTerrain(shifted.str('new_terrain') ?? ''),
          payWithTokens:
            Array.isArray(shifted.args.removed_tokens) && shifted.args.removed_tokens.length > 0,
        };
      }
      break;
    }
    case 'SwapFavor': {
      // The Conspirators: favorTileLost, then favorTileChosen (the next packet).
      const lost = near('favorTileLost');
      const taken = near('favorTileChosen', true);
      if (lost !== undefined && taken !== undefined) {
        move = {
          $type: 'BonusSwapFavor',
          player: f,
          source,
          returnFavor: bgaFavor(lost.int('favor_type') ?? -1),
          takeFavor: bgaFavor(taken.int('favor_type') ?? -1),
        };
      }
      break;
    }
    case 'MoveRock': {
      // The Geologists: terrainRingUpdated "swamp -> Markers" (a rock onto swamp) or "Markers -> mountains" (off it).
      const ring = effect('terrainRingUpdated');
      const rock = ring !== undefined ? rockTerrain(ring) : null;
      if (rock !== null) {
        move = { $type: 'BonusMoveRock', player: f, source, terrain: rock };
      }
      break;
    }
    default:
      break;
  }

  if (move === null) {
    ctx.stop(
      note,
      `The ${factionName(f)}' stronghold action (${actionKind ?? 'none'}) is not converted yet.`,
    );
    return;
  }
  ensureActive(ctx, f, true, note);
  ctx.doMove(move, note);
}

function handleLavaFlow(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const hexes = textList(note.args.terrains).map((id) => ctx.hex(id));
  if (hexes.length < 2) {
    ctx.stop(note, 'A lava flow with no path.');
    return;
  }
  let bridgeA: number | null = null;
  let bridgeB: number | null = null;
  const spots = textList(note.args.bridges_bbs);
  if (spots.length > 1) {
    ctx.stop(note, 'A lava flow with more than one bridge.');
    return;
  }
  if (spots.length === 1) {
    const bbs = bgaInt(spots[0]);
    const spot = bbs !== null ? ctx.bridgeSpots.get(bbs) : undefined;
    if (spot === undefined) {
      ctx.stop(note, `Bridge spot ${spots[0]} is not in the game data.`);
      return;
    }
    bridgeA = ctx.hex(spot.up);
    bridgeB = ctx.hex(spot.down);
    const bridgeId = textList(note.args.bridges)[0];
    if (bridgeId !== undefined) {
      ctx.bridgeById.set(bridgeId, { a: bridgeA, b: bridgeB });
    }
  }
  ensureActive(ctx, f, true, note);
  ctx.doMove(
    {
      $type: 'LetLavaFlow',
      player: f,
      from: hexes[0]!,
      path: hexes.slice(1),
      bridgeA,
      bridgeB,
    },
    note,
  );
}

function handleBridge(ctx: BgaConverterHost, note: BgaNote, f: Faction): void {
  const bbs = note.int('bbs_id') ?? -1;
  const spot = ctx.bridgeSpots.get(bbs);
  if (spot === undefined) {
    ctx.stop(note, `Bridge spot ${bbs} is not in the game data.`);
    return;
  }
  const a = ctx.hex(spot.up);
  const b = ctx.hex(spot.down);
  const bridgeId = note.str('bridge_id');
  if (note.log.includes('moves a Bridge')) {
    // the Architects' stronghold action; its actionUsed follows
    const from = bridgeId !== null ? ctx.bridgeById.get(bridgeId) : undefined;
    if (bridgeId === null || from === undefined) {
      ctx.stop(
        note,
        `The Architects move bridge ${bridgeId ?? ''}, which the converter hasn't seen built.`,
      );
      return;
    }
    const used = findInSamePacketAfter(
      ctx.game.notes,
      note,
      (m) => m.type === 'actionUsed' && m.hasArg('stronghold'),
    );
    if (used !== undefined) ctx.usedNotes.add(used.index);
    ensureActive(ctx, f, true, note);
    if (
      ctx.doMove(
        {
          $type: 'BonusMoveBridge',
          player: f,
          source: 'Stronghold',
          fromA: from.a,
          fromB: from.b,
          toA: a,
          toB: b,
        },
        note,
      )
    ) {
      ctx.bridgeById.set(bridgeId, { a, b });
    }
    return;
  }
  if (bridgeId !== null) ctx.bridgeById.set(bridgeId, { a, b });
  if (ctx.state.activePlayer === f && playerOf(ctx.state, f).bridgesOwed > 0) {
    // owed already (the Riverwalkers' stronghold: up to 2 free)
    ctx.doMove({ $type: 'PlaceBridge', player: f, hexA: a, hexB: b }, note);
    return;
  }
  ensureActive(ctx, f, true, note);
  const byAbility = note.log.includes('Ability') && note.amount('power_cost') === 0;
  const initMove: Move = byAbility
    ? { $type: 'BuildBridge', player: f }
    : { $type: 'TakePowerAction', player: f, action: bgaPowerAction(1) };
  if (!ctx.doMove(initMove, note)) return;
  ctx.doMove(
    { $type: 'PlaceBridge', player: f, hexA: ctx.hex(spot.up), hexB: ctx.hex(spot.down) },
    note,
  );
}

function handleNote(ctx: BgaConverterHost, n: BgaNote): void {
  if (ctx.state.phase === 'Finished') {
    return; // after the last turn BGA's own final conversions follow; Core's final scoring has done that
  }
  if (ctx.usedNotes.has(n.index)) return;
  ctx.flushDeferred();
  if (
    ctx.pyroLater !== null &&
    (n.packet !== ctx.pyroLater.note.packet ||
      (!NO_MOVE.has(n.type) && n.type !== 'conversionsApplied'))
  ) {
    flushPyro(ctx); // the conversion it waited for was not the next note: made now
  }
  if (n.type !== 'priestFromTerrainCycle' && !NO_MOVE.has(n.type)) {
    settlePriestChoices(ctx, n);
  }
  if (n.type !== 'updateTreasury' && !NO_MOVE.has(n.type)) {
    settleTreasury(ctx, n);
  }

  switch (n.type) {
    case 'dwellingPlaced':
      ctx.withPlayer(n, (f) => handleDwelling(ctx, n, f));
      break;
    case 'terrainTransformed':
      ctx.withPlayer(n, (f) => {
        handleTransformed(ctx, n, f);
        payAcolyteSteps(ctx, n, f);
      });
      break;
    case 'landscapePlaced':
      ctx.withPlayer(n, (f) => handleLandscape(ctx, n, f));
      break;
    case 'structureUpgraded':
      ctx.withPlayer(n, (f) => handleUpgraded(ctx, n, f));
      break;
    case 'orderAPriest':
      ctx.withPlayer(n, (f) => handlePriest(ctx, n, f));
      break;
    case 'favorTileChosen':
      ctx.withPlayer(n, (f) => {
        resolveOffers(ctx);
        ctx.doMove(
          { $type: 'TakeFavor', player: f, favor: bgaFavor(n.int('favor_type') ?? -1) },
          n,
        );
      });
      break;
    case 'townFounded':
      ctx.withPlayer(n, (f) => handleTown(ctx, n, f));
      break;
    case 'lavaAdded':
      // The Kingdom of Ember: lavaAdded "place a new volcano" (terrain_bts: the structure's hex) -> PlaceLava
      ctx.withPlayer(n, (f) => {
        roundEndSpender(ctx, f, n);
        ctx.doMove({ $type: 'PlaceLava', player: f, hex: ctx.hex(n.str('terrain_bts')) }, n);
      });
      break;
    case 'terrainRingUpdated':
      // The Geologists' spade on their wheel (the stronghold's is read with its actionUsed)
      if (!n.log.includes('Stronghold')) {
        ctx.withPlayer(n, (f) => {
          const rock = rockTerrain(n);
          if (rock === null) {
            ctx.stop(n, 'A rock moved with no terrain named.');
            return;
          }
          roundEndSpender(ctx, f, n);
          ctx.doMove({ $type: 'MoveRock', player: f, terrain: rock }, n);
        });
      } else if (!NO_MOVE.has(n.type) && !ctx.unknownTypes.has(n.type)) {
        // Guarded stronghold ring update is handled by actionUsed; mirror C# fallthrough check:
        // Wait: in C#, `case "terrainRingUpdated" when !n.Log.Contains("Stronghold"):` DOES fall through to `default:`!
        // Let's check: in C#, if `terrainRingUpdated` contains "Stronghold", `_usedNotes` already contains it because
        // `actionUsed` comes BEFORE `terrainRingUpdated` (Effect("terrainRingUpdated") marks it in `_usedNotes`),
        // so `if (_usedNotes.Contains(n.Index)) return;` already returned at the top of Handle!
        ctx.unknownTypes.add(n.type);
        ctx.problem(n, `notification type "${n.type}" is not converted yet: ${String(n)}`);
      }
      break;
    case 'lavaFlow':
      ctx.withPlayer(n, (f) => handleLavaFlow(ctx, n, f));
      break;
    case 'advanceShippingTrack':
      if (n.log.includes('Snow Shamans ability')) {
        ctx.withPlayer(n, (f) => handleShamansStep(ctx, n, f));
      } else {
        ctx.withPlayer(n, (f) => handleShipping(ctx, n, f));
      }
      break;
    case 'advanceExchangeTrack':
      if (n.log.includes('Snow Shamans ability')) {
        ctx.withPlayer(n, (f) => handleShamansStep(ctx, n, f));
      } else {
        const byLandscape = ctx.playerOf(n);
        if (
          n.amount('coins_cost') + n.amount('workers_cost') + n.amount('priests_cost') === 0 &&
          findInSamePacketBefore(
            ctx.game.notes,
            n,
            (m) => m.type === 'landscapePlaced' && m.str('player_id') === n.str('player_id'),
          ) !== undefined &&
          byLandscape !== null &&
          !hasOffer(playerOf(ctx.state, byLandscape).landscapeOffers, LandscapeOffer.Spades)
        ) {
          // a landscape's free spade step, which Core gave with PlaceLandscape
          break;
        }
        ctx.withPlayer(n, (f) => {
          ensureActive(
            ctx,
            f,
            !hasOffer(playerOf(ctx.state, f).landscapeOffers, LandscapeOffer.Spades),
            n,
          );
          ctx.doMove({ $type: 'UpgradeSpades', player: f }, n);
        });
      }
      break;
    case 'powerActionConvert':
      // with spades_converted: the Prospectors' spades become priests, which Core does itself;
      // with power_moved: the Time Travellers' stronghold action, read with its actionUsed
      if (
        !n.hasArg('spades_converted') &&
        !n.hasArg('power_moved') &&
        !n.log.includes('(Stronghold Action)')
      ) {
        ctx.withPlayer(n, (f) => handlePowerAction(ctx, n, f));
      }
      break;
    case 'powerActionBridge':
      ctx.withPlayer(n, (f) => handleBridge(ctx, n, f));
      break;
    case 'specialActionUsed':
      ctx.withPlayer(n, (f) => handleSpecialAction(ctx, n, f));
      break;
    case 'updateTreasury':
      settleTreasury(ctx, n);
      break;
    case 'swapCultTrack':
      // the Djinni's lamp
      ctx.withPlayer(n, (f) => {
        ensureActive(ctx, f, true, n);
        ctx.doMove(
          {
            $type: 'SwapTracks',
            player: f,
            a: bgaToTrack(n.str('cult_id_1') ?? ''),
            b: bgaToTrack(n.str('cult_id_2') ?? ''),
          },
          n,
        );
      });
      break;
    case 'advanceIncomeTrack':
      // Chash Dallah
      ctx.withPlayer(n, (f) => {
        ensureActive(ctx, f, true, n);
        ctx.doMove({ $type: 'AdvanceIncomeTrack', player: f }, n);
      });
      break;
    case 'advanceCultTrack':
      if ((n.str('addendum') ?? '').includes('Goblins ability')) {
        // The Goblins' treasure for their stronghold and sanctuary: steps BGA puts on one track (token_cost).
        ctx.withPlayer(n, (f) => {
          if (playerOf(ctx.state, f).cultStepsOwed === 0) {
            ensureActive(ctx, f, true, n);
            const hasStronghold = hexesBuiltOnBy(ctx.state, f).some(
              (hex) => ctx.state.map[hex]?.kind === 'Stronghold',
            );
            const kind: PieceKind = hasStronghold ? 'Stronghold' : 'Sanctuary';
            if (!ctx.doMove({ $type: 'SpendTreasure', player: f, kind }, n)) return;
          }
          const track = bgaToTrack(n.str('cult_id') ?? n.str('cult_name') ?? '');
          const count = n.amount('inc_value');
          for (
            let i = 0;
            i < count && playerOf(ctx.state, f).cultStepsOwed > 0 && !ctx.stopped;
            i++
          ) {
            ctx.doMove({ $type: 'TakeCultStep', player: f, track }, n);
          }
        });
      }
      break;
    case 'gainRessources':
      // the Goblins' treasure: power per dwelling, coins per trading post, workers per temple
      ctx.withPlayer(n, (f) => {
        const kind: PieceKind | null =
          n.amount('power_gain') > 0
            ? 'Dwelling'
            : n.amount('coins_gain') > 0
              ? 'TradingPost'
              : n.amount('workers_gain') > 0
                ? 'Temple'
                : null;
        if (kind === null) {
          ctx.stop(n, "A Goblins' treasure with a reward the converter doesn't read yet.");
          return;
        }
        ensureActive(ctx, f, true, n);
        ctx.doMove({ $type: 'SpendTreasure', player: f, kind }, n);
      });
      break;
    case 'shapeshifted':
      // the Shapeshifters' Spectral Polestar (their stronghold's is read with its actionUsed)
      ctx.withPlayer(n, (f) => {
        const to = bgaToTerrain(n.str('new_terrain') ?? '');
        if (hasOffer(playerOf(ctx.state, f).landscapeOffers, LandscapeOffer.Shapeshift)) {
          ctx.doMove({ $type: 'LandscapeShapeshift', player: f, to }, n);
          return;
        }
        // Their stronghold action (older logs have no actionUsed for it; newer ones have it after this note).
        const used = findInSamePacketAfter(
          ctx.game.notes,
          n,
          (m) => m.type === 'actionUsed' && m.hasArg('stronghold'),
        );
        if (used !== undefined) ctx.usedNotes.add(used.index);
        ensureActive(ctx, f, true, n);
        ctx.doMove(
          {
            $type: 'BonusShapeshift',
            player: f,
            source: 'Stronghold',
            to,
            payWithTokens: Array.isArray(n.args.removed_tokens) && n.args.removed_tokens.length > 0,
          },
          n,
        );
      });
      break;
    case 'newPowerTokens':
      // the Shapeshifters pay 1 VP for a token in bowl 3 after an opponent took their power
      ctx.withPlayer(n, (f) => {
        const p = playerOf(ctx.state, f);
        if (p.tokenOfferOwed) {
          ctx.doMove({ $type: 'AnswerTokenOffer', player: f, accept: true }, n);
        } else if (n.log.includes('Enlightened Ability')) {
          // 1 coin a token in bowl 1, a free action (893445224 #226)
          ensureActive(ctx, f, ctx.startsNextTurn(f, n), n);
          // Short of coins: the conversions BGA logs after it in the packet paid for it (615866172 #100,
          // 1 power to a coin, then 4 tokens with 4 coins): those first.
          if (playerOf(ctx.state, f).coins < n.amount('coins_spent')) {
            const paying = findInSamePacketAfter(
              ctx.game.notes,
              n,
              (m) =>
                m.type === 'conversionsApplied' &&
                m.str('player_id') === n.str('player_id') &&
                !ctx.usedNotes.has(m.index),
            );
            if (paying !== undefined) {
              ctx.usedNotes.add(paying.index);
              handleConversions(ctx, paying, f);
            }
          }
          const spent = n.amount('coins_spent');
          for (let i = 0; i < spent && !ctx.stopped; i++) {
            ctx.free(f, { $type: 'BuyPowerToken', player: f }, n);
          }
        } else if (n.log.includes('Stronghold')) {
          // The Children of the Wyrm's stronghold tokens, held as a reward: taken where BGA gives
          // them (717052298 #362, before the town).
          if (p.tokensHeld > 0) {
            resolveOffers(ctx);
            ctx.doMove({ $type: 'TakeHeldPower', player: f }, n);
          }
        } else {
          ctx.problem(n, `BGA has the ${nameOf(f)} take a power token, but Core offers them none`);
        }
      });
      break;
    case 'powerIncome':
      if (n.log.includes('Alchemists Stronghold')) {
        // The Alchemists' 12 power, held as a reward after the action: taken where BGA gives it
        // (241070597 #290, after the town and a conversion). Their 2 power a spade, logged alike,
        // Core gives with the spade.
        ctx.withPlayer(n, (f) => {
          const p = playerOf(ctx.state, f);
          if (
            p.powerHeld > 0 &&
            n.amount('power_income') === p.powerHeld &&
            ctx.state.activePlayer === f
          ) {
            resolveOffers(ctx);
            ctx.doMove({ $type: 'TakeHeldPower', player: f }, n);
          }
        });
      }
      break;
    case 'priestFromTerrainCycle':
      // the Riverwalkers unlock a terrain with a priest gained
      ctx.withPlayer(n, (f) => {
        const title = /title='([a-z]+)'/.exec(n.str('terrain') ?? '')?.[1] ?? '';
        if (title.length === 0) {
          ctx.stop(n, "The Riverwalkers unlock a terrain BGA doesn't name.");
        } else {
          ctx.doMove({ $type: 'ChoosePriest', player: f, unlock: bgaToTerrain(title) }, n);
        }
      });
      break;
    case 'actionUsed':
      // after a power action (read there), or {stronghold: true} for a stronghold action
      if (n.hasArg('stronghold')) {
        ctx.withPlayer(n, (f) => handleStrongholdAction(ctx, n, f));
      } else {
        const actionId = n.int('action_id');
        if (
          actionId !== null &&
          findInSamePacketBefore(
            ctx.game.notes,
            n,
            (m) => m.type === 'powerActionConvert' || m.type === 'powerActionBridge',
          ) === undefined
        ) {
          // No power action note: the Treasurers' gains went into their Safe (updateTreasury "(Power action)").
          const who = findInSamePacketBefore(
            ctx.game.notes,
            n,
            (m) =>
              m.type === 'updateTreasury' ||
              (m.type === 'justAMessage' && m.str('player_id') !== null),
          );
          const actor = who !== undefined ? ctx.playerOf(who) : null;
          if (actor !== null) {
            ensureActive(ctx, actor, true, n);
            ctx.doMove(
              { $type: 'TakePowerAction', player: actor, action: bgaPowerAction(actionId) },
              n,
            );
          } else {
            ctx.problem(n, `a power action (${actionId}) with no player named`);
          }
        }
      }
      break;
    case 'playerPassed':
    case 'firstPlayerChanged':
      ctx.withPlayer(n, (f) => {
        ensureActive(ctx, f, true, n);
        ctx.doMove({ $type: 'Pass', player: f }, n);
      });
      break;
    case 'bonusCardChosen':
      ctx.withPlayer(n, (f) => {
        resolveOffers(ctx);
        settleStartingSteps(ctx);
        if (
          !ctx.stopped &&
          ctx.doMove({ $type: 'PickPassTile', player: f, tile: ctx.passTileOf(n) }, n)
        ) {
          const second = n.int('bonus_id_2');
          if (second !== null && second > 0) {
            // the Archivists with their stronghold: two
            const secondTile = ctx.passTiles.get(second);
            if (secondTile === undefined) {
              throw new BgaFormatError(`Bonus card ${second} is not in the game data.`);
            }
            ctx.doMove({ $type: 'PickPassTile', player: f, tile: secondTile }, n);
          }
        }
      });
      break;
    case 'conversionsApplied':
      ctx.withPlayer(n, (f) => handleConversions(ctx, n, f));
      break;
    case 'powerViaStructures':
      handleDecision(ctx, n);
      break;
    case 'updateCounters':
      if (isCoinInstead(n)) {
        handleDecision(ctx, n); // the Nomads' Trading Camp: 1 coin instead
      } else if (n.log.includes('declines building a Dwelling')) {
        // "declines building a Dwelling for now": with no dwelling of theirs following, the spaded
        // hex is given up now (Done), so the conversions BGA logs next are made there, after the
        // transform (803258738 #258-259: 3 power to a worker with the Alchemists' 2 spade power).
        ctx.withPlayer(n, (f) => handleDeclineDwelling(ctx, n, f));
      } else if (n.log.includes('declines advancing on a Cult track')) {
        // the Cultists' step given up
        ctx.withPlayer(n, (f) => {
          resolveOffers(ctx);
          if (playerOf(ctx.state, f).cultStepsOwed > 0) {
            ctx.doMove({ $type: 'DeclineCultStep', player: f }, n);
          }
        });
      }
      break;
    case 'workersForPriests':
      ctx.withPlayer(n, (f) => {
        resolveOffers(ctx);
        ctx.doMove(
          { $type: 'ExchangeWorkersForPriests', player: f, workers: n.amount('priests_gain') },
          n,
        );
      });
      break;
    case 'createLandBridges':
      readBridgeSpots(
        ctx,
        isJsonObject(n.args.board_bridge_spaces) ? n.args.board_bridge_spaces : null,
      );
      break;
    case 'justAMessage':
      handleMessage(ctx, n);
      break;
    default:
      if (!NO_MOVE.has(n.type) && !ctx.unknownTypes.has(n.type)) {
        ctx.unknownTypes.add(n.type);
        ctx.problem(n, `notification type "${n.type}" is not converted yet: ${String(n)}`);
      }
      break;
  }
}

export function playBga(ctx: BgaConverterHost): void {
  const notes = ctx.game.notes;
  let packetStart = 0;
  for (ctx.pos = 0; ctx.pos < notes.length && !ctx.stopped; ctx.pos++) {
    const n = notes[ctx.pos]!;
    if (!ctx.consumed.has(n.index)) {
      handleNote(ctx, n);
    }
    if (ctx.state.phase !== 'Finished') {
      ctx.flushDeferred();
    }
    const packetEnds = ctx.pos === notes.length - 1 || notes[ctx.pos + 1]!.packet !== n.packet;
    if (
      packetEnds &&
      !ctx.stopped &&
      PHASES.indexOf(ctx.state.phase) >= PLACING_DWELLINGS_PHASE_INDEX
    ) {
      checkPacket(ctx, packetStart, ctx.pos);
    }
    if (packetEnds) {
      packetStart = ctx.pos + 1;
    }
  }
}
