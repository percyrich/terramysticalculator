import { buildingNoun } from '../data/buildings';
import { CONFIG } from '../data/config';
import {
  bonusActionIdsEqual,
  hasOffer,
  LandscapeOffer,
  TRACK_INDEX,
  type BonusSource,
  type Faction,
  type FinalScoringTile,
  type PieceKind,
  type Resource,
  type Track,
} from '../data/enums';
import { factionName } from '../data/factions';
import { describeFavor } from '../data/favors';
import { describeKeyTile } from '../data/key-tiles';
import {
  landscapeChoiceNote,
  landscapeName,
  landscapeOptionsNote,
  landscapeSideNote,
} from '../data/landscape-sets';
import { LANDSCAPES_CONFIG, officialLandscapeName } from '../data/landscapes';
import { layoutContains, layoutIndexOf, layoutPosition } from '../data/map-layout';
import { mapName } from '../data/maps';
import { describePassTile } from '../data/pass-tiles';
import { describePowerAction } from '../data/power-actions';
import { describeRoundTile } from '../data/round-tiles';
import type { GameEvent, PointsArea, PowerOfferAnsweredEvent } from '../moves/game-events';
import type { EditBuildingMove, Move, SpendTreasureMove } from '../moves/moves';
import { modeName } from '../rules';
import { DEFAULT_GAME_OPTIONS, type GameOptions } from '../state/game-options';
import { gameOptionsOf, isInGame, isPlanning, playerOf, type GameState } from '../state/game-state';
import { formatIncome, isZeroIncome, type Income } from '../state/income';
import { piecesEqual } from '../state/piece';
import { safePriestList, type PlayerState } from '../state/player-state';
import { formatPower } from '../state/power';
import { SESSION_START, type LogEntry, type NoteEntry } from './history';

// What a part is: the action itself, a power offer from it ("X offered 2pw", tagged "(yes)" or
// "(no)" once answered), what accepting an offer brought, or anything else.
export type LogPartKind = 'Action' | 'Offer' | 'OfferGain' | 'Other';

// One part of a record's text, and the faction it is about (null: nobody in particular).
export interface LogPart {
  readonly text: string;
  readonly faction: Faction | null;
  readonly kind: LogPartKind;
}

export interface LogLine {
  readonly index: number;
  readonly parts: readonly LogPart[];
  readonly text: string;
}

export interface NoteLine {
  readonly index: number;
  readonly parts: readonly LogPart[];
  readonly depth: number;
  readonly opens: boolean;
  readonly text: string;
}

export const LOG_SEPARATOR = ' · ';

const OFFER_POINTS_SOURCE = 'power';

const AMOUNT_PATTERN = /\b(\d+) (?:(coin|worker|priest)s?\b|power\b(?! token))/g;
const JOINED_PATTERN = /(\d+(?:pw|[cwp])), (?=-?\d+(?:pw|[cwp])\b)/g;

export function plainLog(parts: readonly LogPart[]): string {
  return parts.map((part) => part.text).join(LOG_SEPARATOR);
}

export function describeLogEntry(entry: LogEntry): string {
  return plainLog(logPartsOfEntry(entry));
}

export function describeMove(
  before: GameState,
  move: Move,
  events: readonly GameEvent[],
  after: GameState,
): string {
  return plainLog(logPartsOfMove(before, move, events, after));
}

export function logPartsOfEntry(entry: LogEntry): readonly LogPart[] {
  return entry.move !== null && entry.before !== null
    ? logPartsOfMove(entry.before, entry.move, entry.events, entry.after)
    : [{ text: SESSION_START, faction: null, kind: 'Action' }];
}

// The action (with what it paid), then what it brought about (`results`), resource amounts written
// short. Power offers answered in the same record (taken without asking) are tagged at once.
export function logPartsOfMove(
  before: GameState,
  move: Move,
  events: readonly GameEvent[],
  after: GameState,
): readonly LogPart[] {
  let text = actionText(before, move, events, after) + paidText(before, move, events, after);
  if (isPlanning(before) && !gameOptionsOf(before).calculator && move.$type !== 'SetMode') {
    text += ' (Free)';
  }
  const parts: LogPart[] = [
    { text: abbreviateLogText(text), faction: partFaction(move), kind: 'Action' },
  ];
  for (const part of resultsParts(move, moveActor(move), events)) {
    parts.push({ ...part, text: abbreviateLogText(part.text) });
  }
  return offerTags(parts, events);
}

export function abbreviateLogText(text: string): string {
  return text
    .replace(AMOUNT_PATTERN, (_match, amount: string, unit: string | undefined) =>
      unit !== undefined ? `${amount}${unit[0]!}` : `${amount}pw`,
    )
    .replace(JOINED_PATTERN, '$1 ');
}

export function logLines(
  entries: readonly LogEntry[],
  played: number,
  describe: (entry: LogEntry) => readonly LogPart[] = logPartsOfEntry,
): LogLine[] {
  const lines: LogLine[] = [];
  for (let i = 0; i < entries.length; i++) {
    const last = runEnd(entries, i, i < played ? played : i + 1, () => true);
    const parts = runParts(entries, i, last, i < played, describe);
    lines.push({ index: last, parts, text: plainLog(parts) });
    i = last;
  }
  return lines;
}

export function noteLines(
  notes: readonly NoteEntry[],
  current: number,
  describe: (entry: LogEntry) => readonly LogPart[] = logPartsOfEntry,
): NoteLine[] {
  const entries = notes.map((n) => n.entry);
  const lines: NoteLine[] = [];
  for (let i = 0; i < notes.length; i++) {
    const first = i;
    const last = runEnd(
      entries,
      i,
      notes.length,
      (next) =>
        entries[next - 1]!.position !== current &&
        !notes[next]!.opens &&
        notes[next]!.depth === notes[first]!.depth,
    );
    const parts = runParts(entries, i, last, true, describe);
    lines.push({
      index: last,
      parts,
      depth: notes[i]!.depth,
      opens: notes[i]!.opens,
      text: plainLog(parts),
    });
    i = last;
  }
  return lines;
}

// A hex's name on the board: rows A, B, C, ... from the top, land hexes numbered from 1 along each
// row (river hexes skipped); river hexes r0, r1, ... over the whole map, row by row.
export function hexName(state: GameState, hex: number): string {
  if (!layoutContains(state.layout, hex)) {
    return `hex ${hex}`;
  }
  if (state.hexTerrain[hex] === 'River') {
    let rivers = 0;
    for (let h = 0; h < hex; h++) {
      if (state.hexTerrain[h] === 'River') rivers++;
    }
    return `r${rivers}`;
  }
  const { row, column } = layoutPosition(state.layout, hex);
  const first = layoutIndexOf(state.layout, row, 0);
  let number = 1;
  for (let h = first; h < first + column; h++) {
    if (state.hexTerrain[h] !== 'River') number++;
  }
  return `${String.fromCharCode(65 + row)}${number}`;
}

export function finalScoringTileName(tile: FinalScoringTile): string {
  switch (tile) {
    case 'StrongholdSanctuary':
      return 'stronghold to sanctuary';
    case 'Distance':
      return 'longest distance';
    case 'Clusters':
      return 'clusters';
    default:
      return 'edges';
  }
}

// ---------- Runs (conversions and power offers) ----------

function runEnd(
  entries: readonly LogEntry[],
  first: number,
  limit: number,
  joins: (next: number) => boolean,
): number {
  let last = first;
  const more = (next: number): boolean =>
    next < limit &&
    entries[next - 1]!.bookmark === null &&
    joins(next) &&
    entries[next]!.before === entries[next - 1]!.after;

  const actor = conversionActor(entries[first]!);
  if (actor !== null) {
    while (more(last + 1) && conversionActor(entries[last + 1]!) === actor) {
      last++;
    }
  } else if (entries[first]!.events.some((e) => e.kind === 'PowerOffered')) {
    while (
      more(last + 1) &&
      (entries[last + 1]!.move?.$type === 'AcceptPower' ||
        entries[last + 1]!.move?.$type === 'DeclinePower')
    ) {
      last++;
    }
  }
  return last;
}

function runParts(
  entries: readonly LogEntry[],
  first: number,
  last: number,
  played: boolean,
  describe: (entry: LogEntry) => readonly LogPart[],
): readonly LogPart[] {
  const actor = conversionActor(entries[first]!);
  if (actor !== null && (played || last > first)) {
    return [{ text: conversionsText(entries, first, last), faction: actor, kind: 'Action' }];
  }
  if (last === first) {
    return describe(entries[first]!);
  }
  const later: LogPart[] = [];
  for (let i = first + 1; i <= last; i++) {
    const described = describe(entries[i]!);
    for (let j = 1; j < described.length; j++) {
      later.push(described[j]!);
    }
  }
  const events: GameEvent[] = [];
  for (let i = first; i <= last; i++) {
    events.push(...entries[i]!.events);
  }
  return offerTags(describe(entries[first]!), events, later);
}

function conversionActor(entry: LogEntry): Faction | null {
  const move = entry.move;
  if (!move) return null;
  switch (move.$type) {
    case 'BurnPower':
    case 'ConvertPowerToCoin':
    case 'ConvertPowerToWorker':
    case 'ConvertPowerToPriest':
    case 'ConvertPriestToWorker':
    case 'ConvertWorkerToCoin':
      return move.player;
    default:
      return null;
  }
}

function conversionsText(entries: readonly LogEntry[], first: number, last: number): string {
  const faction = conversionActor(entries[first]!)!;
  const before = entries[first]!.before!;
  const after = entries[last]!.after;
  let burns = 0;
  for (let i = first; i <= last; i++) {
    for (const e of entries[i]!.events) {
      if (e.kind === 'PowerBurned' && e.faction === faction) burns++;
    }
  }
  const was = playerOf(before, faction);
  const now = playerOf(after, faction);
  const costs: string[] = [];
  const gains: string[] = [];
  const part = (change: number, unit: string) => {
    if (change < 0) costs.push(`${-change}${unit}`);
    else if (change > 0) gains.push(`${change}${unit}`);
  };
  part(now.priests.length - was.priests.length, 'p');
  part(now.workers - was.workers, 'w');
  part(now.coins - was.coins, 'c');
  const spent = Math.max(0, now.power.bowl1 - was.power.bowl1);
  if (spent > 0) costs.push(`${spent}pw`);

  const parts: string[] = [];
  if (burns > 0) parts.push(`${name(faction)} burn ${burns}pw`);
  if (costs.length + gains.length > 0) {
    parts.push(`${name(faction)} do conversions: ${costs.join(' ')} → ${gains.join(' ')}`);
  }
  return parts.length === 0 ? `${name(faction)} convert nothing` : parts.join('. ');
}

function offerTags(
  parts: readonly LogPart[],
  events: readonly GameEvent[],
  extra: readonly LogPart[] = [],
): LogPart[] {
  const answers: PowerOfferAnsweredEvent[] = [];
  for (const e of events) {
    if (e.kind === 'PowerOfferAnswered') answers.push(e);
  }
  const tagged = new Set<Faction>();
  const combined: LogPart[] = [];

  for (const part of [...parts, ...extra]) {
    if (part.kind === 'Offer' && part.faction !== null) {
      const idx = answers.findIndex((a) => a.faction === part.faction);
      if (idx >= 0) {
        const answer = answers[idx]!;
        answers.splice(idx, 1);
        if (answer.accepted) tagged.add(part.faction);
        const tag = !answer.accepted
          ? 'no'
          : answer.victoryPointsPaid > 0
            ? `yes, −${answer.victoryPointsPaid} VP`
            : 'yes';
        combined.push({ ...part, text: `${part.text} (${tag})`, kind: 'Other' });
        continue;
      }
    }
    combined.push(part);
  }

  return combined.filter(
    (part) => !(part.kind === 'OfferGain' && part.faction !== null && tagged.has(part.faction)),
  );
}

// ---------- What an action paid ----------

const PAID_MOVE_TYPES = new Set<Move['$type']>([
  'BuildDwelling',
  'UpgradeBuilding',
  'TransformTerrain',
  'TakePowerAction',
  'BuildBridge',
  'UpgradeShipping',
  'UpgradeSpades',
  'BonusShapeshift',
  'AdvanceIncomeTrack',
  'BonusSelkiesBuild',
  'BuildOnSpadedHex',
  'SpendSpades',
  'PlaceLandscape',
  'BuyPowerToken',
  'AdvancePyro',
]);

function paidText(
  before: GameState,
  move: Move,
  events: readonly GameEvent[],
  after: GameState,
): string {
  if (!PAID_MOVE_TYPES.has(move.$type)) return '';
  const actor = moveActor(move);
  if (actor === null || !isInGame(before, actor) || !isInGame(after, actor)) return '';

  const was = playerOf(before, actor);
  const now = playerOf(after, actor);
  const parts: string[] = [];
  const spent = (amount: number, unit: string) => {
    if (amount > 0) parts.push(`${amount}${unit}`);
  };
  spent(was.priests.length - now.priests.length, 'p');
  spent(was.workers - now.workers, 'w');
  spent(was.coins - now.coins, 'c');
  spent(now.power.bowl1 - was.power.bowl1, 'pw');

  let removed = 0;
  for (const e of events) {
    if (e.kind === 'PowerTokensRemoved' && e.faction === actor) removed += e.count;
  }
  if (removed > 0) {
    parts.push(`${removed} power token${removed === 1 ? '' : 's'} removed`);
  }
  return parts.length === 0 ? '' : ` (${parts.join(' ')})`;
}

function treasureGain(
  before: GameState,
  move: SpendTreasureMove,
  events: readonly GameEvent[],
  after: GameState,
): string {
  switch (move.kind) {
    case 'Dwelling': {
      let sum = 0;
      for (const e of events) {
        if (e.kind === 'PowerGained' && e.faction === move.player) sum += e.amount;
      }
      return `${sum}pw`;
    }
    case 'TradingPost':
      return `${playerOf(after, move.player).coins - playerOf(before, move.player).coins}c`;
    case 'Temple':
      return `${playerOf(after, move.player).workers - playerOf(before, move.player).workers}w`;
    default: {
      let count = 0;
      for (const e of events) {
        if (e.kind === 'CultStepOwed' && e.faction === move.player) count++;
      }
      return plural(count, 'cult step');
    }
  }
}

// ---------- What was done ----------

function firstEvent<K extends GameEvent['kind']>(
  events: readonly GameEvent[],
  kind: K,
): Extract<GameEvent, { readonly kind: K }> | undefined {
  for (const e of events) {
    if (e.kind === kind) {
      return e as Extract<GameEvent, { readonly kind: K }>;
    }
  }
  return undefined;
}

function actionText(
  s: GameState,
  move: Move,
  events: readonly GameEvent[],
  after: GameState,
): string {
  const hex = (h: number) => hexName(s, h);

  switch (move.$type) {
    // Setting up
    case 'ChooseGame':
      return `Terra Mystica: ${optionsText(move.options ?? DEFAULT_GAME_OPTIONS)}`;
    case 'ChooseMap':
      return `Map: ${mapName(move.map)}`;
    case 'ChooseCustomMap':
      return `Map: custom (${after.layout.rowLengths[0]!}-top)`;
    case 'ChooseRoundTile':
      return `Round ${firstEvent(events, 'RoundTileChosen')?.round ?? ''}: ${short(describeRoundTile(move.tile))}`;
    case 'ConfirmRoundTiles':
      return 'Round tiles confirmed';
    case 'AddPassTile': {
      if (s.phase === 'ChoosingFactions') {
        const archivists = s.players.find((p) => p.extraBankTileOwed);
        if (archivists) {
          return `${name(archivists.faction)} add a pass tile to the bank (${short(describePassTile(move.tile))})`;
        }
      }
      return `Pass tile added (${short(describePassTile(move.tile))})`;
    }
    case 'ConfirmPassTiles':
      return `Pass tiles confirmed: ${after.passTileBank.length} pass tiles, ${after.factionCount} faction${after.factionCount === 1 ? '' : 's'}`;
    case 'AddPlayer':
      return `${name(move.faction)} join the game, in place ${after.players.length}${landscapeChoiceNote(after, move.faction)}`;
    case 'ChooseStartingTerrain':
      return `${name(move.player)} start on ${move.terrain}`;
    case 'ConfirmFactions':
      return `Turn order: ${after.turnOrder.map((f) => name(f)).join(', ')}`;
    case 'AdjustStartingVictoryPoints':
      return `${name(move.player)}: Starting VP ${playerOf(s, move.player).victoryPoints} → ${playerOf(after, move.player).victoryPoints}`;
    case 'StartGame':
      return 'Game started';
    case 'ChooseTurnOrder':
      return `${name(move.faction)} take place ${firstEvent(events, 'TurnOrderChosen')?.position ?? ''} in the turn order`;
    case 'UnchooseTurnOrder':
      return `${name(move.faction)} taken out of the turn order`;
    case 'PlaceStartingDwelling':
      return `${name(move.dwelling.owner)} place a starting dwelling at ${hex(move.hex)}`;
    case 'PickPassTile':
      return `${name(move.player)} pick a pass tile (${short(describePassTile(move.tile))})${coinsNote(firstEvent(events, 'PassTileTaken')?.coins)}`;

    // Actions
    case 'BuildDwelling':
      return `${name(move.dwelling.owner)} build a dwelling at ${hex(move.hex)}${transformedText(events)}`;
    case 'UpgradeBuilding': {
      const returned = firstEvent(events, 'BuildingReturned');
      const upgraded = firstEvent(events, 'BuildingUpgraded');
      return `${name(move.building.owner)} upgrade the ${noun(returned?.building.kind ?? null)} at ${hex(move.hex)} to a ${noun(upgraded?.building.kind ?? move.building.kind)}`;
    }
    case 'TransformTerrain': {
      const t = firstEvent(events, 'TerrainTransformed');
      return t
        ? `${name(move.player)} transform ${hex(move.hex)} from ${t.from} to ${t.to}`
        : `${name(move.player)} transform ${hex(move.hex)} to ${move.to}`;
    }
    case 'PlacePriest': {
      const p = firstEvent(events, 'PriestPlaced');
      return p
        ? `${name(move.priest.owner)} send a priest to ${move.track} (+${p.stepsAfter - p.stepsBefore})`
        : `${name(move.priest.owner)} send a priest to ${move.track}`;
    }
    case 'Pass': {
      const tile = move.passTile ?? null;
      const keepTile = move.keepTile ?? false;
      const suffix =
        tile !== null
          ? `, taking a pass tile (${short(describePassTile(tile))})${coinsNote(firstEvent(events, 'PassTileTaken')?.coins)}`
          : keepTile
            ? ', keeping their pass tile'
            : firstEvent(events, 'PassTileReturned') !== undefined
              ? ', handing back their pass tile'
              : '';
      return `${name(move.player)} pass${suffix}`;
    }
    case 'BonusCultStep':
      return `${name(move.player)} take a cult step on ${move.track} (${sourceText(move.source)})`;
    case 'BonusSpades': {
      let spadesCount = 0;
      for (const e of events) {
        if (e.kind === 'SpadesGained') spadesCount += e.count;
      }
      return `${name(move.player)} take ${spadesText(spadesCount)} (${sourceText(move.source)})`;
    }
    case 'BonusBuild':
      return `${name(move.player)} build a dwelling at ${hex(move.hex)} for free (${sourceText(move.source)})`;
    case 'BonusTradingPost':
      return `${name(move.player)} build a trading post at ${hex(move.hex)} for free (${sourceText(move.source)})`;
    case 'BonusDoubleAction':
      return `${name(move.player)} begin a double action (${sourceText(move.source)})`;
    case 'BonusSandstorm':
      return `${name(move.player)} sandstorm ${hex(move.hex)} (${sourceText(move.source)})`;
    case 'BonusShapeshift':
      return `${name(move.player)} move their home to ${move.to}, ${move.payWithTokens ? `removing ${CONFIG.shapeshiftCost} power tokens` : `spending ${CONFIG.shapeshiftCost} power`}`;
    case 'BuildBridge':
      return `${name(move.player)} build a bridge (book action)`;
    case 'UpgradeShipping': {
      const c = firstEvent(events, 'CarpetRangeIncreased');
      if (c) return `${name(move.player)} raise their carpet range to ${c.range}`;
      const u = firstEvent(events, 'ShippingUpgraded');
      return `${name(move.player)} upgrade shipping to ${u?.level ?? ''}${noPriestText(s, move.player, LandscapeOffer.Shipping)}`;
    }
    case 'UpgradeSpades':
      return `${name(move.player)} upgrade their spades${noPriestText(s, move.player, LandscapeOffer.Spades)}`;
    case 'TakePowerAction':
      return `${name(move.player)} take a power action (${describePowerAction(move.action)})${move.payWithCoins ? ', paying in coins' : ''}`;
    case 'SwapTracks':
      return `${name(move.player)} swap their ${move.a} and ${move.b} steps (book action)`;
    case 'SpendTreasure': {
      const target =
        move.kind === 'Stronghold' || move.kind === 'Sanctuary'
          ? 'stronghold/sanctuary'
          : `${noun(move.kind)}s`;
      return `${name(move.player)} spend a treasure on their ${target} (${treasureGain(s, move, events, after)})`;
    }
    case 'AdvanceIncomeTrack': {
      const adv = firstEvent(events, 'IncomeTrackAdvanced');
      const via =
        isInGame(s, move.player) &&
        hasOffer(playerOf(s, move.player).landscapeOffers, LandscapeOffer.IncomeSteps)
          ? landscapeName(s, move.player)
          : 'book action';
      return `${name(move.player)} advance their income track to ${adv?.step ?? ''} (${via})`;
    }
    case 'SpendTreasureAtShrine':
      return `${name(move.player)} spend a treasure at their ${landscapeName(s, move.player)} for priests (${move.track})`;
    case 'BonusMoveBridge':
      return `${name(move.player)} move a bridge from ${hex(move.fromA)}–${hex(move.fromB)} to ${hex(move.toA)}–${hex(move.toB)} (${sourceText(move.source)})`;
    case 'BonusTokensToBowlThree':
      return `${name(move.player)} move ${plural(move.count, 'power token')} from bowl 1 to bowl 3 (${sourceText(move.source)})`;
    case 'BonusCoinsForTradingPosts': {
      const c = firstEvent(events, 'CoinGained');
      const delta = c ? c.newCoins - playerOf(s, move.player).coins : 0;
      return `${name(move.player)} take ${plural(delta, 'coin')} for opponents' trading posts (${sourceText(move.source)})`;
    }
    case 'BonusFourPower':
      return `${name(move.player)} gain ${CONFIG.enlightenedStrongholdPower} power (${sourceText(move.source)})`;
    case 'BonusSwapFavor':
      return `${name(move.player)} swap a favour (${short(describeFavor(move.returnFavor))}) for another (${short(describeFavor(move.takeFavor))}) (${sourceText(move.source)})`;

    // During a turn
    case 'PlaceBridge':
      return `${name(move.player)} place a bridge between ${hex(move.hexA)} and ${hex(move.hexB)}`;
    case 'SkipBridges':
      return `${name(move.player)} leave ${plural(firstEvent(events, 'BridgesSkipped')?.count ?? 0, 'bridge')} unplaced`;
    case 'FormTown': {
      const town = firstEvent(events, 'TownFormed');
      return `${name(move.player)} form a town at ${hex(move.hex)}${town ? ` (${short(describeKeyTile(town.tile.id))})` : ''}`;
    }
    case 'ChooseTownBonus':
      return move.track !== null
        ? `${name(move.player)} take ${LANDSCAPES_CONFIG.witchesTownSteps} steps on ${move.track} for the town (${officialLandscapeName(move.player)})`
        : `${name(move.player)} take ${CONFIG.witchesTownVictoryPoints} VP for the town`;
    case 'AcceptPower': {
      const a = firstEvent(events, 'PowerOfferAnswered');
      return a
        ? `${name(move.player)} take ${a.gained} power for ${a.victoryPointsPaid} VP`
        : `${name(move.player)} take the power`;
    }
    case 'DeclinePower':
      return `${name(move.player)} decline the power`;
    case 'SpendSpades': {
      const spent = firstEvent(events, 'SpadesSpent');
      return spent
        ? `${name(move.player)} use ${spadesText(spent.freeSpades + spent.paidSpades)} on ${hex(move.hex)}: ${spent.from} to ${spent.to}`
        : `${name(move.player)} use spades on ${hex(move.hex)}`;
    }
    case 'BuildOnSpadedHex':
      return `${name(move.dwelling.owner)} build a dwelling at ${hex(move.hex)}`;
    case 'FinishSpades': {
      const lost = firstEvent(events, 'SpadesForfeited');
      return lost && lost.count > 0
        ? `${name(move.player)} give up ${spadesText(lost.count)}`
        : `${name(move.player)} build nothing there`;
    }
    case 'ConvertPowerToCoin':
      return `${name(move.player)} convert 1pw → 1c${burnedText(events)}`;
    case 'ConvertPowerToWorker':
      return `${name(move.player)} convert 3pw → 1w${burnedText(events)}`;
    case 'ConvertPowerToPriest':
      return `${name(move.player)} convert 5pw → 1p${burnedText(events)}`;
    case 'ConvertPriestToWorker':
      return `${name(move.player)} convert 1p → 1w`;
    case 'ConvertWorkerToCoin':
      return `${name(move.player)} convert 1w → 1c`;
    case 'BurnPower':
      return `${name(move.player)} burn 1 power`;
    case 'ConvertVictoryPointToCoin':
      return `${name(move.player)} sell 1 VP for a coin`;
    case 'ConvertCoinsToVictoryPoint':
      return `${name(move.player)} buy 1 VP with coins`;
    case 'TakeCultStep':
      return `${name(move.player)} take a cult step on ${move.track}`;
    case 'DeclineCultStep':
      return `${name(move.player)} give up their cult step`;
    case 'TakeHeldPower':
      return `${name(move.player)} take their stronghold's power`;
    case 'TakeTopStep':
      return `${name(move.player)} use a key to reach the top of ${move.track}`;
    case 'ExchangeWorkersForPriests':
      return `${name(move.player)} exchange ${plural(move.workers, 'worker')} for priests`;
    case 'FinishPriestExchange':
      return `${name(move.player)} stop exchanging workers for priests`;
    case 'PayCultSteps': {
      const d = firstEvent(events, 'TrackDescended');
      return d
        ? `${name(move.player)} pay ${plural(d.stepsBefore - d.stepsAfter, 'step')} on ${move.track}`
        : `${name(move.player)} pay steps on ${move.track}`;
    }
    case 'AnswerTokenOffer':
      return move.accept
        ? `${name(move.player)} pay 1 VP for a new power token`
        : `${name(move.player)} decline the power token`;
    case 'ChoosePriest':
      return move.unlock !== null
        ? `${name(move.player)} unlock ${move.unlock}`
        : `${name(move.player)} take the priest`;
    case 'RecallPriest': {
      const recalled = move.track ?? null;
      return recalled !== null
        ? `${name(move.player)} take back their priest from ${recalled} (${landscapeName(s, move.player)})`
        : `${name(move.player)} leave their priests on the cult board (${landscapeName(s, move.player)})`;
    }
    case 'PlaceLandscape': {
      const side = move.side ?? 'A';
      return `${name(move.player)} place their ${landscapeName(s, move.player)}${landscapeSideNote(s, move.player, side)} at ${hex(move.hex)}${transformedText(events)}`;
    }
    case 'DeclineLandscapeBonus':
      return `${name(move.player)} decline what their ${officialLandscapeName(move.player)} offers`;
    case 'LandscapeShapeshift':
      return `${name(move.player)} move their home to ${move.to} for free (${officialLandscapeName(move.player)})`;
    case 'TakeCoinInstead':
      return `${name(move.player)} take 1 coin instead of the power (${officialLandscapeName(move.player)})`;
    case 'TakeFavor':
      return `${name(move.player)} take a favour (${short(describeFavor(move.favor))})`;
    case 'BuyPowerToken':
      return `${name(move.player)} buy a power token for ${plural(CONFIG.enlightenedTokenCoins, 'coin')}`;
    case 'StoreInTreasury':
      return move.coins + move.workers + move.priests === 0
        ? `${name(move.player)} keep everything out of their Safe`
        : `${name(move.player)} put ${storedText(move.coins, move.workers, move.priests)} in their Safe`;
    case 'ChooseForSafe':
      return `${name(move.player)} choose ${storedText(move.coins, move.workers, move.priests)} for their Safe`;
    case 'TakeFromSafe':
      return move.coins + move.workers === 0
        ? `${name(move.player)} take nothing out of their Safe (${landscapeName(s, move.player)})`
        : `${name(move.player)} take ${storedText(move.coins, move.workers, 0)} out of their Safe, doubled (${landscapeName(s, move.player)})`;
    case 'SkipFreeDwelling':
      return `${name(move.player)} give up their free dwelling${move.player === 'SnowShamans' ? 's' : ''}`;
    case 'TakeStartingSteps':
      return `${name(move.player)} take their starting steps on ${move.track}`;
    case 'PlaceFreeDwelling':
      return `${name(move.dwelling.owner)} place a free dwelling at ${hex(move.hex)}`;
    case 'ChooseChangelingTerrains':
      return `${name(move.player)} choose ${move.b} (B) and ${move.c} (C)`;
    case 'PlaceLava':
      return `${name(move.player)} put lava under ${hex(move.hex)}`;
    case 'LetLavaFlow': {
      const targetHex = move.path[move.path.length - 1]!;
      const bridgeNote =
        move.bridgeA !== null &&
        move.bridgeA !== undefined &&
        move.bridgeB !== null &&
        move.bridgeB !== undefined
          ? `, bridging ${hex(move.bridgeA)} and ${hex(move.bridgeB)}`
          : '';
      return `${name(move.player)} let the lava flow from ${hex(move.from)} to ${hex(targetHex)}${bridgeNote}`;
    }
    case 'AdvancePyro':
      return `${name(move.player)} move their pyro token forward for 1 power`;
    case 'MoveRock': {
      const r = firstEvent(events, 'RockMoved');
      return r
        ? `${name(move.player)} ${r.placed ? 'cover' : 'uncover'} ${move.terrain} with a glowing rock`
        : `${name(move.player)} move a glowing rock on ${move.terrain}`;
    }
    case 'BonusMoveRock': {
      const r = firstEvent(events, 'RockMoved');
      return r
        ? `${name(move.player)} ${r.placed ? 'cover' : 'uncover'} ${move.terrain} with a glowing rock (${sourceText(move.source)})`
        : `${name(move.player)} move a glowing rock on ${move.terrain} (${sourceText(move.source)})`;
    }
    case 'BonusRiverTokens': {
      if (move.hexA === null) {
        return `${name(move.player)} use their stronghold action for nothing`;
      }
      const hexB = move.hexB ?? null;
      return `${name(move.player)} put ${hexB === null ? 'a power token' : 'power tokens'} on ${hex(move.hexA)}${hexB !== null ? ` and ${hex(hexB)}` : ''} (${sourceText(move.source)})`;
    }
    case 'BonusSelkiesBuild':
      return `${name(move.dwelling.owner)} build a dwelling on ${hex(move.hex)} with shipping +1 and a free spade (${sourceText(move.source)})`;
    case 'EditLava':
      return `Lava added under ${hex(move.hex)}`;
    case 'EditWyrmToken':
      return `${name(move.player)}: a power token from bowl ${move.fromBowl} onto ${hex(move.hex)}`;
    case 'EditRock':
      return `${name(move.player)}: rock moved on ${move.terrain}`;
    case 'EndTurn':
      return `${name(move.player)} end their turn`;

    // Modes, Setup and Free
    case 'SetMode':
      return `${modeName(move.mode)} mode`;
    case 'SelectFaction':
      return `${name(move.faction)} selected`;
    case 'CancelPriestDebt':
      return `${name(move.player)} priest debt ${playerOf(s, move.player).priestDebt} → ${playerOf(after, move.player).priestDebt}`;
    case 'EditResource':
      return `${name(move.player)} ${resourceNoun(move.resource)} ${resourceValue(playerOf(s, move.player), move.resource)} → ${resourceValue(playerOf(after, move.player), move.resource)}`;
    case 'EditPowerToken':
      return `${name(move.player)} power ${formatPower(playerOf(s, move.player).power)} → ${formatPower(playerOf(after, move.player).power)}`;
    case 'EditGainPriest':
      return `${name(move.player)} priests in hand ${playerOf(s, move.player).priests.length} → ${playerOf(after, move.player).priests.length}`;
    case 'EditSafe': {
      const beforePlayer = playerOf(s, move.player);
      const afterPlayer = playerOf(after, move.player);
      return `${name(move.player)} Safe: ${storedText(beforePlayer.safeCoins, beforePlayer.safeWorkers, safePriestList(beforePlayer).length)} → ${storedText(afterPlayer.safeCoins, afterPlayer.safeWorkers, safePriestList(afterPlayer).length)}`;
    }
    case 'EditReturnPriest':
      return `${name(move.priest.owner)} return a priest to their supply`;
    case 'EditPlacePriest': {
      const idx = TRACK_INDEX[move.track];
      const delta =
        playerOf(after, move.priest.owner).trackSteps[idx]! -
        playerOf(s, move.priest.owner).trackSteps[idx]!;
      return `${name(move.priest.owner)} priest on ${move.track} (+${delta})`;
    }
    case 'EditTrack': {
      const idx = TRACK_INDEX[move.track];
      return `${name(move.player)} ${move.track} ${playerOf(s, move.player).trackSteps[idx]!} → ${playerOf(after, move.player).trackSteps[idx]!}`;
    }
    case 'EditFavor':
      return move.take
        ? `${name(move.player)} take a favour (${short(describeFavor(move.favor))})`
        : `${name(move.player)} return a favour (${short(describeFavor(move.favor))})`;
    case 'EditLevel':
      return move.level === 'Shipping'
        ? `${name(move.player)} shipping ${playerOf(s, move.player).shipping} → ${playerOf(after, move.player).shipping}`
        : `${name(move.player)} spade upgrades ${playerOf(s, move.player).spadeUpgrades} → ${playerOf(after, move.player).spadeUpgrades}`;
    case 'EditBridge':
      return move.place
        ? `${name(move.player)} bridge between ${hex(move.hexA)} and ${hex(move.hexB)}`
        : `${name(move.player)} bridge between ${hex(move.hexA)} and ${hex(move.hexB)} taken away`;
    case 'EditBuilding':
      return placedText(s, move, hex);
    case 'EditTerrain':
      return `${hex(move.hex)}: ${s.hexTerrain[move.hex]!} to ${move.to}`;
    case 'EditPlaceKey':
      return `${name(move.player)} key at ${hex(move.hex)} (${short(describeKeyTile(move.token))})`;
    case 'EditRemoveKey':
      return `Key at ${hex(move.hex)} back to the bank`;
    case 'SetRound':
      return `Current round: ${move.round}`;
    case 'EditPassTile':
      return `${name(move.player)} pass tile (${short(describePassTile(move.tile))})`;
    case 'EditPassTileCoins':
      return `Coins on a pass tile ${s.passTileCoins[move.tile]!} → ${after.passTileCoins[move.tile]!} (${short(describePassTile(move.tile))})`;
    case 'MarkPassed':
      return move.passed
        ? `${name(move.player)} marked passed`
        : `${name(move.player)} marked still in the round`;
    case 'TogglePowerAction':
      return `Power action marked ${after.powerActionsTaken.includes(move.action) ? 'taken' : 'not taken'} (${describePowerAction(move.action)})`;
    case 'ToggleBonusAction':
      return `${name(move.player)} bonus action marked ${playerOf(after, move.player).bonusActionsUsed.some((b) => bonusActionIdsEqual(b, move.bonus)) ? 'used' : 'not used'}`;
    case 'EditWheel':
      return playerOf(after, move.player).wheelPriests.some(
        (locked) => locked.terrain === move.terrain,
      )
        ? `${name(move.player)} lock ${move.terrain}`
        : `${name(move.player)} unlock ${move.terrain}`;
    case 'EditHome':
      return `${name(move.player)} home: ${move.terrain}`;
    case 'EditLandscape': {
      const side = move.side ?? 'A';
      return move.hex !== null
        ? `${name(move.player)} ${landscapeName(s, move.player)}${landscapeSideNote(s, move.player, side)} at ${hex(move.hex)}`
        : `${name(move.player)} ${landscapeName(s, move.player)} taken off the map`;
    }
    case 'EditLandscapeIdea':
      return `${name(move.player)} landscape: ${landscapeName(after, move.player)}`;
    case 'AltarVolcano':
      return `${name(move.player)} make ${hex(move.hex)} Volcano with a cult bonus spade (${officialLandscapeName(move.player)})`;
    case 'FinishSetup':
      return 'Setup done';
    case 'PlaceNeutralDwelling':
      return `Neutral dwelling at ${hex(move.hex)}`;
    case 'TakePassTileCoin':
      return `Coins on pass tile ${move.tile + 1}: ${s.passTileCoins[move.tile]!} → ${after.passTileCoins[move.tile]!}`;
    case 'RemoveNeutralDwelling':
      return `Neutral dwelling at ${hex(move.hex)} taken away`;
    case 'PlaceNeutralBridge':
      return `Neutral bridge between ${hex(move.hexA)} and ${hex(move.hexB)}`;
    case 'RemoveNeutralBridge':
      return `Neutral bridge between ${hex(move.hexA)} and ${hex(move.hexB)} taken away`;
    case 'PlaceNeutralPriest':
      return `Neutral priest on ${move.track}`;
    case 'RemoveNeutralPriest':
      return `Neutral priest on ${move.track} taken away`;
    case 'CalculatorGain': {
      switch (move.kind) {
        case 'Coin':
          return `${name(move.player)} given coins: ${playerOf(s, move.player).coins} → ${playerOf(after, move.player).coins}`;
        case 'Worker':
          return `${name(move.player)} given workers: ${playerOf(s, move.player).workers} → ${playerOf(after, move.player).workers}`;
        case 'Priest':
          return `${name(move.player)} given a priest: priests in hand ${playerOf(s, move.player).priests.length} → ${playerOf(after, move.player).priests.length}`;
        case 'Power':
          return `${name(move.player)} given power: ${formatPower(playerOf(s, move.player).power)} → ${formatPower(playerOf(after, move.player).power)}`;
      }
    }
  }
}

// ---------- What it brought about ----------

function resultsParts(move: Move, actor: Faction | null, events: readonly GameEvent[]): LogPart[] {
  const results: (LogPart | null)[] = [];
  const pointsIndex = new Map<string, number>();
  const pointEntries = new Map<
    string,
    { readonly faction: Faction; readonly source: string | null; amount: number }
  >();

  const skipActorPoints =
    move.$type === 'AcceptPower' ||
    move.$type === 'AnswerTokenOffer' ||
    move.$type === 'ConvertCoinsToVictoryPoint' ||
    move.$type === 'ConvertVictoryPointToCoin';

  const paid = new Set<Faction>();
  const spadeRewards = new Set<Faction>();
  for (const e of events) {
    if (e.kind === 'IncomeReceived') {
      paid.add(e.faction);
    } else if (e.kind === 'RoundEndRewardReceived') {
      paid.add(e.faction);
      if (e.spades > 0) spadeRewards.add(e.faction);
    }
  }

  let ownTrack: Track | null;
  switch (move.$type) {
    case 'ChooseTownBonus':
      ownTrack = move.track;
      break;
    case 'PlacePriest':
    case 'BonusCultStep':
    case 'TakeCultStep':
    case 'TakeTopStep':
      ownTrack = move.track;
      break;
    default:
      ownTrack = null;
      break;
  }

  for (const e of events) {
    if (e.kind === 'VictoryPointsGained') {
      if (!(skipActorPoints && e.faction === actor)) {
        const source = pointsSource(e.source ?? null, e.amount);
        const key = `${e.faction}\0${source ?? '\x01'}`;
        if (!pointsIndex.has(key)) {
          pointsIndex.set(key, results.length);
          results.push(null);
          pointEntries.set(key, { faction: e.faction, source, amount: e.amount });
        } else {
          pointEntries.get(key)!.amount += e.amount;
        }
      }
      continue;
    }

    const text = eventText(e, move, actor, paid, spadeRewards, ownTrack);
    if (text !== null) {
      const kind: LogPartKind =
        e.kind === 'PowerOffered'
          ? 'Offer'
          : e.kind === 'PowerGained' && e.source === 'NeighboringBuild'
            ? 'OfferGain'
            : 'Other';
      results.push({ text, faction: eventFaction(e), kind });
    }
  }

  for (const [key, at] of pointsIndex) {
    const entry = pointEntries.get(key)!;
    if (entry.amount === 0) {
      results[at] = null;
    } else {
      const prefix = entry.faction === actor ? '' : `${name(entry.faction)} `;
      const sign = entry.amount > 0 ? '+' : '−';
      const sourceSuffix = entry.source === null ? '' : ` (${entry.source})`;
      results[at] = {
        text: `${prefix}${sign}${Math.abs(entry.amount)} VP${sourceSuffix}`,
        faction: entry.faction,
        kind: entry.source === OFFER_POINTS_SOURCE ? 'OfferGain' : 'Other',
      };
    }
  }

  return results.filter((part): part is LogPart => part !== null);
}

function eventText(
  e: GameEvent,
  move: Move,
  actor: Faction | null,
  paid: ReadonlySet<Faction>,
  spadeRewards: ReadonlySet<Faction>,
  ownTrack: Track | null,
): string | null {
  switch (e.kind) {
    case 'PowerGained':
      if (e.source === 'Income' || e.source === 'RoundEnd') return null;
      if (move.$type === 'AcceptPower' && e.faction === actor) return null;
      return `${name(e.faction)} gain ${e.amount} power`;
    case 'PriestGained':
      if (paid.has(e.priest.owner)) return null;
      if (
        e.priest.owner === actor &&
        (move.$type === 'ConvertPowerToPriest' ||
          move.$type === 'ExchangeWorkersForPriests' ||
          move.$type === 'ChoosePriest')
      ) {
        return null;
      }
      return `${name(e.priest.owner)} gain a priest`;
    case 'SpadesGained':
      if (spadeRewards.has(e.faction)) return null;
      if (
        e.faction === actor &&
        (move.$type === 'BonusSpades' || move.$type === 'TakePowerAction')
      ) {
        return null;
      }
      return `${name(e.faction)} gain ${spadesText(e.count)}`;
    case 'TrackAdvanced':
      if (e.faction === actor && e.track === ownTrack) return null;
      return `${name(e.faction)} +${e.stepsAfter - e.stepsBefore} on ${e.track}`;
    case 'KeySpent':
      return `${name(e.faction)} use a key to reach the top of ${e.track}`;
    case 'KeyReturned':
      return `${name(e.faction)} get their key back from ${e.track}`;
    case 'FavorsEarned':
      return `${name(e.faction)} earn ${e.count === 1 ? 'a favour' : `${e.count} favours`}`;
    case 'CultStepOwed':
      if (move.$type === 'SpendTreasure') return null;
      return `${name(e.faction)} may take a cult step`;
    case 'PowerTokensAdded':
      if (move.$type === 'AnswerTokenOffer') return null;
      return `${name(e.faction)} add ${plural(e.count, 'power token')} to bowl ${e.bowl}`;
    case 'PowerTokensRemoved':
      if (move.$type === 'BonusShapeshift') return null;
      return `${name(e.faction)} remove ${plural(e.count, 'power token')}`;
    case 'IncomeReceived':
      return `${name(e.faction)} income: ${formatIncome(e.income)}`;
    case 'RoundEndRewardReceived':
      return `${name(e.faction)} cult reward: ${rewardText(e.income, e.spades)}`;
    case 'TownFormed':
      return move.$type !== 'FormTown' ? `${name(e.faction)} form a town` : null;
    case 'PowerOffered':
      return `${name(e.faction)} offered ${e.power} power`;
    case 'SpadesForfeited':
      return e.count > 0 && move.$type !== 'FinishSpades'
        ? `${name(e.faction)} lose ${spadesText(e.count)}`
        : null;
    case 'PriestDebtIncurred':
      return `${name(e.faction)} owe a priest`;
    case 'LandscapeBonusOffered':
      return offeredText(e.faction, e.offer);
    case 'TownBonusOwed':
      return `${name(e.faction)} choose 5 VP or 3 cult steps`;
    case 'LandscapePlaced':
      return move.$type !== 'PlaceLandscape' && move.$type !== 'EditLandscape'
        ? `${name(e.landscape.owner)} place their ${officialLandscapeName(e.landscape.owner)}`
        : null;
    case 'PriestDebtPaid':
      return move.$type === 'CancelPriestDebt' ? null : `${name(e.faction)} pay back a priest owed`;
    case 'KeyRemoved':
      return `${name(e.faction)} lose a key`;
    case 'TreasureGained':
      return `${name(e.faction)} gain a treasure`;
    case 'SafeOpened':
      return `${name(e.faction)} open their Safe: ${storedText(e.coins, e.workers, e.priests)}`;
    case 'FreeDwellingOffered':
      return `${name(e.faction)} may place a free dwelling on a Lake hex`;
    case 'IceDwellingsOffered':
      return `${name(e.faction)} may place a free dwelling on each of ${e.masses === 1 ? '1 mass' : `${e.masses} masses`} of Ice`;
    case 'LavaOwed':
      return `${name(e.faction)} owe ${e.count === 1 ? 'a lava tile' : `${e.count} lava tiles`}`;
    case 'PyroMoved':
      return move.$type !== 'AdvancePyro'
        ? `${name(e.faction)} pyro token ${e.from} → ${e.to}`
        : null;
    case 'RockMovesOwed':
      return `${name(e.faction)} may move ${e.count === 1 ? 'a glowing rock' : `${e.count} glowing rocks`}`;
    case 'RocksCleared':
      return `${name(e.faction)} clear every glowing rock`;
    case 'RockMoved':
      return move.$type !== 'MoveRock' && move.$type !== 'BonusMoveRock'
        ? `${name(e.faction)} cover ${e.terrain} with a glowing rock`
        : null;
    case 'StartingTownOwed':
      return `${name(e.faction)} take a key token for their stronghold next`;
    case 'AtlanteansTownReward':
      return `${name(e.faction)}' town reaches a power of ${e.power}`;
    case 'FreeUpgradeOwed':
      return `${name(e.faction)} take a free shipping or spade step`;
    case 'PlanningStarted':
      return 'Free play begins';
    case 'TurnOrderStepBegan':
      return 'the turn order is chosen next';
    case 'RoundEnded':
      return `round ${e.round} ends`;
    case 'RoundStarted':
      return `round ${e.round} begins`;
    case 'GameEnded':
      return `game over: ${e.winners.map((f) => name(f)).join(' and ')} win`;
    default:
      return null;
  }
}

function eventFaction(e: GameEvent): Faction | null {
  switch (e.kind) {
    case 'PriestGained':
      return e.priest.owner;
    case 'LandscapePlaced':
      return e.landscape.owner;
    case 'PlanningStarted':
    case 'TurnOrderStepBegan':
    case 'RoundEnded':
    case 'RoundStarted':
    case 'GameEnded':
      return null;
    default:
      if ('faction' in e) return e.faction;
      if ('player' in e) return e.player;
      return null;
  }
}

function pointsSource(area: PointsArea | null, amount: number): string | null {
  if (area === null) return null;
  switch (area.kind) {
    case 'RoundTile':
      return 'round bonus';
    case 'Favor':
      return 'favour';
    case 'PassTile':
      return 'pass tile';
    case 'Portrait':
      return 'faction ability';
    case 'Shipping':
      return 'shipping upgrade';
    case 'Spades':
      return 'spade upgrade';
    case 'BowlThree':
      return 'power token';
    case 'OnHex':
      return amount < 0 ? OFFER_POINTS_SOURCE : 'stronghold';
    case 'OnBridge':
      return 'bridge';
    case 'KeyOn':
      return 'town';
    case 'Landscape':
      return 'landscape';
    default:
      return null;
  }
}

function offeredText(faction: Faction, offer: LandscapeOffer): string {
  const who = name(faction);
  if (hasOffer(offer, LandscapeOffer.Portal)) {
    return `${who} may place their ${officialLandscapeName(faction)}`;
  }
  if (hasOffer(offer, LandscapeOffer.Shapeshift)) {
    return `${who} may move their home for free`;
  }
  const upgrades: string[] = [];
  if (hasOffer(offer, LandscapeOffer.Shipping)) upgrades.push('shipping');
  if (hasOffer(offer, LandscapeOffer.Spades)) upgrades.push('spades');
  return `${who} may upgrade ${upgrades.join(' and ')} without a priest`;
}

function noPriestText(before: GameState, faction: Faction, offer: LandscapeOffer): string {
  return isInGame(before, faction) && hasOffer(playerOf(before, faction).landscapeOffers, offer)
    ? ` without a priest (${officialLandscapeName(faction)})`
    : '';
}

function rewardText(income: Income, spades: number): string {
  if (isZeroIncome(income)) return spadesText(spades);
  return spades > 0 ? `${formatIncome(income)}, ${spadesText(spades)}` : formatIncome(income);
}

// ---------- Pieces of text ----------

function partFaction(move: Move): Faction | null {
  switch (move.$type) {
    case 'EditBuilding':
      return move.building.owner;
    case 'EditReturnPriest':
    case 'EditPlacePriest':
      return move.priest.owner;
    default:
      return moveActor(move);
  }
}

function moveActor(move: Move): Faction | null {
  switch (move.$type) {
    case 'AddPlayer':
    case 'ChooseTurnOrder':
    case 'UnchooseTurnOrder':
      return move.faction;
    case 'PlaceStartingDwelling':
    case 'BuildDwelling':
    case 'BuildOnSpadedHex':
    case 'PlaceFreeDwelling':
    case 'BonusSelkiesBuild':
      return move.dwelling.owner;
    case 'UpgradeBuilding':
      return move.building.owner;
    case 'PlacePriest':
      return move.priest.owner;
    default:
      return 'player' in move ? move.player : null;
  }
}

function name(faction: Faction): string {
  return factionName(faction);
}

function resourceNoun(resource: Resource): string {
  switch (resource) {
    case 'VictoryPoints':
      return 'VP';
    case 'Coins':
      return 'coins';
    default:
      return 'workers';
  }
}

function resourceValue(player: PlayerState, resource: Resource): number {
  switch (resource) {
    case 'VictoryPoints':
      return player.victoryPoints;
    case 'Coins':
      return player.coins;
    default:
      return player.workers;
  }
}

function placedText(s: GameState, m: EditBuildingMove, hex: (h: number) => string): string {
  const from = s.map.findIndex((p) => p !== null && piecesEqual(p, m.building));
  const kindNoun = buildingNoun(m.building.kind);
  const who = name(m.building.owner);
  if (m.hex === null) {
    return `${who} ${kindNoun} at ${hex(from)} back to the board`;
  }
  if (from >= 0 && from !== m.hex) {
    return `${who} ${kindNoun} moved from ${hex(from)} to ${hex(m.hex)}`;
  }
  const terrainNote = m.terrain !== null && m.terrain !== undefined ? ` on ${m.terrain}` : '';
  return `${who} ${kindNoun} at ${hex(m.hex)}${terrainNote}`;
}

function noun(kind: PieceKind | null): string {
  return kind !== null ? buildingNoun(kind) : 'building';
}

function short(text: string): string {
  return text.replaceAll('\n', '; ');
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function storedText(coins: number, workers: number, priests: number): string {
  const entries: readonly (readonly [number, string])[] = [
    [coins, 'coin'],
    [workers, 'worker'],
    [priests, 'priest'],
  ];
  const parts = entries.filter(([count]) => count > 0).map(([count, word]) => plural(count, word));
  return parts.length === 0 ? 'nothing' : parts.join(', ');
}

function spadesText(count: number): string {
  return count === 1 ? '1 spade' : `${count} spades`;
}

function coinsNote(coins: number | undefined): string {
  return coins !== undefined && coins > 0 ? ` with ${plural(coins, 'coin')}` : '';
}

function sourceText(source: BonusSource): string {
  switch (source) {
    case 'Stronghold':
      return 'stronghold action';
    case 'PassTile':
      return 'pass tile action';
    default:
      return 'favour action';
  }
}

function transformedText(events: readonly GameEvent[]): string {
  const t = firstEvent(events, 'TerrainTransformed');
  return t ? `, turning ${t.from} into ${t.to}` : '';
}

function burnedText(events: readonly GameEvent[]): string {
  let burned = 0;
  for (const e of events) {
    if (e.kind === 'PowerBurned') burned++;
  }
  return burned > 0 ? `, burning ${burned}pw first` : '';
}

function optionsText(options: GameOptions): string {
  const parts: string[] = [];
  if (options.calculator) {
    parts.push(options.calculatorStrict ? 'Calculator (Strict)' : 'Calculator');
  } else {
    parts.push(`${modeName(options.startingMode)} mode`);
  }
  if (options.setUpInProgress) parts.push('a game in progress set up');
  if (options.variableTurnOrder) parts.push('variable turn order');
  if (options.miniExpansion) parts.push('mini-expansions');
  if (options.fireAndIce) parts.push('Fire & Ice');
  if (options.landscapes) parts.push(`special landscapes${landscapeOptionsNote(options)}`);
  if (options.finalScoring !== null) {
    parts.push(`final scoring: ${finalScoringTileName(options.finalScoring)}`);
  }
  return parts.length === 0 ? 'base game' : parts.join(', ');
}

export const GameLog = {
  separator: LOG_SEPARATOR,
  plain: plainLog,
  describe: describeLogEntry,
  describeMove,
  parts: logPartsOfEntry,
  partsOfMove: logPartsOfMove,
  abbreviated: abbreviateLogText,
  lines: logLines,
  noteLines,
  hexName,
  tileName: finalScoringTileName,
} as const;
