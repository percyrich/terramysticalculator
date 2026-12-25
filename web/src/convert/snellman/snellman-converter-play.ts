import {
  CONFIG,
  factionName,
  hexesBuiltOnBy,
  isInGame,
  isSlotTaken,
  PHASES,
  playerBuildTerrain,
  playerOf,
  playerTopPriest,
  Rules,
  spadesPending,
  type BonusSource,
  type Faction,
  type Move,
  type Terrain,
  type Track,
} from '@core/index';
import type { SiteLogEntry } from '../game-converter';
import { MAIN_COMMAND_PATTERN, type SnellmanConverterHost } from './snellman-converter';
import { ANSWER_PATTERN } from './snellman-converter-answers';
import type { Command, LogRow } from './snellman-game';
import {
  favor,
  keyTile,
  passTile,
  powerAction,
  toBuilding,
  toTerrain,
  toTrack,
} from './snellman-tables';

const PLACING_DWELLINGS_INDEX = PHASES.indexOf('PlacingDwellings');

function matchNumber(match: RegExpMatchArray, group: number): number {
  const raw = match[group] ?? '';
  return raw.length === 0 ? 1 : Number.parseInt(raw, 10);
}

// Play: every row of the log, in order, turned into moves.
export function playSnellman(host: SnellmanConverterHost): void {
  for (
    host.rowIndex = 0;
    host.rowIndex < host.game.rows.length && !host.stopped && host.state.phase !== 'Finished';
    host.rowIndex++
  ) {
    const row = host.game.rows[host.rowIndex]!;
    host.commandIndex = 0;
    if (row.comment !== null) {
      handleComment(host, row);
    } else if (PHASES.indexOf(host.state.phase) >= PLACING_DWELLINGS_INDEX) {
      playRow(host, row);
    }
  }
}

export function finishSnellman(host: SnellmanConverterHost): void {
  endOfRound(host, null); // a game in progress: the last turn ends too
  if (host.state.phase !== 'Finished' && !host.inProgress) {
    host.problem(
      null,
      `After the last row of the log the game has not ended here: ${host.state.phase}, ${host.nameOf(host.state.activePlayer)} to act.`,
    );
  }
}

function handleComment(host: SnellmanConverterHost, row: LogRow): void {
  const comment = row.comment!;
  if (/^Round \d+ income/.test(comment)) {
    if (host.state.phase === 'Playing' && host.state.actionTaken) {
      endOfRound(host, row);
    }
    host.incomeRows = true;
    settleRoundEnd(host);
  } else if (/^Round \d+, turn 1$/.test(comment)) {
    host.settle();
    host.incomeRows = false;
  } else if (comment.startsWith('Scoring ') && host.state.phase === 'Playing') {
    endOfRound(host, row); // the last round
  }
}

function hasLaterIncomeRowForFaction(host: SnellmanConverterHost, faction: Faction): boolean {
  for (let i = host.rowIndex + 1; i < host.game.rows.length; i++) {
    const row = host.game.rows[i]!;
    if (row.comment !== null && row.comment.endsWith(', turn 1')) break;
    if (row.faction === faction) return true;
  }
  return false;
}

function playRow(host: SnellmanConverterHost, row: LogRow): void {
  const faction = row.faction!;
  if (!isInGame(host.state, faction)) {
    host.stop(row, `The ${host.nameOf(faction)} are not in the game.`);
    return;
  }
  host.started = false;
  host.lastBuilt = null;
  host.connected = null;
  for (
    host.commandIndex = 0;
    host.commandIndex < row.commands.length && !host.stopped;
    host.commandIndex++
  ) {
    const command = row.commands[host.commandIndex]!;
    if (host.used.has(command)) continue;
    playCommand(host, faction, command, row);
    host.use(command);
  }
  if (host.stopped) return;
  host.settle();
  takeHeldPower(host, faction, row);
  host.flushDeferred();
  // Core gives a round's income at once, before the first of its rows: only each faction's last can agree.
  if (
    !host.stopped &&
    host.state.phase === 'Playing' &&
    (!host.incomeRows || !hasLaterIncomeRowForFaction(host, faction))
  ) {
    host.check(row);
  }
}

// The Alchemists' 12 power for their stronghold, which Core holds until it is asked for.
function takeHeldPower(host: SnellmanConverterHost, faction: Faction, row: LogRow): void {
  if (
    !host.stopped &&
    host.state.activePlayer === faction &&
    playerOf(host.state, faction).powerHeld > 0
  ) {
    host.doMove({ $type: 'TakeHeldPower', player: faction }, row);
  }
}

// The faction's turn, once a row: the turns before it are ended.
function start(host: SnellmanConverterHost, faction: Faction, row: LogRow): void {
  host.settle();
  if (host.started || host.stopped || host.state.phase !== 'Playing') return;
  host.started = true;
  const currentRow = host.game.rows[host.rowIndex]!;
  const hasMain = currentRow.commands
    .slice(host.commandIndex)
    .some((c) => c.is(MAIN_COMMAND_PATTERN));
  ensureActive(host, faction, hasMain, row);
}

// The next part of a turn that is an action of its own: free spades still unspent are given up first.
function startAction(host: SnellmanConverterHost, faction: Faction, row: LogRow): void {
  start(host, faction, row);
  if (
    !host.stopped &&
    host.state.phase === 'Playing' &&
    host.state.activePlayer === faction &&
    spadesPending(host.state)
  ) {
    host.doMove({ $type: 'FinishSpades', player: faction }, row);
  }
}

export function playCommand(
  host: SnellmanConverterHost,
  faction: Faction,
  command: Command,
  row: LogRow,
): void {
  if (
    command.is(
      'setup|wait|dig \\d+|cult_income.*|other_income.*|score_resources|\\+\\d+vp for .*|\\[.*\\]',
    )
  ) {
    // no move of its own: "dig" pays for the transform or dwelling after it; the rest Core does
    return;
  }
  if (command.is(ANSWER_PATTERN)) {
    host.settle();
    // (No offer is made here to a player whose power is all in bowl 3: the log has them take it for nothing.)
    if (
      !host.used.has(command) &&
      command.is('leech .*') &&
      (['VP', 'P1', 'P2', 'P3'] as const).some((key) => row.change(key) !== 0)
    ) {
      host.problem(
        row,
        `the log has the ${host.nameOf(faction)} take power here, but there is no such offer: ${command.text}`,
      );
    }
    return;
  }

  let match: RegExpMatchArray | null;

  if ((match = command.as('build (\\w+)')) !== null) {
    build(host, faction, host.hex(match[1]!), row);
    return;
  }
  if ((match = command.as('upgrade (\\w+) to (\\w+)')) !== null) {
    startAction(host, faction, row);
    host.lastBuilt = host.hex(match[1]!);
    if (!host.stopped) {
      host.doMove(
        {
          $type: 'UpgradeBuilding',
          building: host.nextPiece(faction, toBuilding(match[2]!)),
          hex: host.lastBuilt,
        },
        row,
      );
    }
    return;
  }
  if ((match = command.as('transform (\\w+)(?: to (\\w+))?')) !== null) {
    const to =
      match[2] !== undefined
        ? toTerrain(match[2])
        : playerBuildTerrain(playerOf(host.state, faction));
    if (to !== null) {
      transform(host, faction, host.hex(match[1]!), to, row);
    } else {
      host.stop(row, 'A transform with no terrain named.');
    }
    return;
  }
  if ((match = command.as('action (\\w+)')) !== null) {
    startAction(host, faction, row);
    if (!host.stopped) {
      action(host, faction, match[1]!, row);
    }
    return;
  }
  if ((match = command.as('send p to (\\w+)(?: for (\\d+))?')) !== null) {
    sendPriest(
      host,
      faction,
      toTrack(match[1]!),
      match[2] !== undefined ? matchNumber(match, 2) : null,
      row,
    );
    return;
  }
  if (command.is('advance ship') || command.is('advance dig')) {
    startAction(host, faction, row);
    if (!host.stopped) {
      host.doMove(
        command.is('advance ship')
          ? { $type: 'UpgradeShipping', player: faction }
          : { $type: 'UpgradeSpades', player: faction },
        row,
      );
    }
    return;
  }
  if ((match = command.as('pass(?: bon(\\d+))?')) !== null) {
    const tile = match[1] !== undefined ? passTile(matchNumber(match, 1)) : null;
    if (host.state.phase === 'PickingPassTiles' && tile !== null) {
      host.doMove({ $type: 'PickPassTile', player: faction, tile }, row);
      return;
    }
    startAction(host, faction, row);
    if (!host.stopped) {
      host.doMove({ $type: 'Pass', player: faction, passTile: tile }, row);
    }
    return;
  }
  if ((match = command.as('bridge (\\w+):(\\w+)')) !== null) {
    start(host, faction, row);
    if (!host.stopped) {
      host.doMove(
        {
          $type: 'PlaceBridge',
          player: faction,
          hexA: host.hex(match[1]!),
          hexB: host.hex(match[2]!),
        },
        row,
      );
    }
    return;
  }
  if ((match = command.as('\\+(\\d*)fav(\\d+)')) !== null) {
    start(host, faction, row);
    if (!host.stopped) {
      host.doMove(
        { $type: 'TakeFavor', player: faction, favor: favor(matchNumber(match, 2)) },
        row,
      );
    }
    return;
  }
  if ((match = command.as('\\+(\\d*)tw(\\d+)')) !== null) {
    const count = matchNumber(match, 1);
    const tile = keyTile(matchNumber(match, 2));
    for (let i = 0; i < count && !host.stopped; i++) {
      town(host, faction, tile, row);
    }
    return;
  }
  if ((match = command.as('connect (\\w+)')) !== null) {
    host.connected = host.hex(match[1]!);
    return;
  }
  if ((match = command.as('\\+(\\d*)(fire|water|earth|air)')) !== null) {
    host.settle(); // the Cultists' step
    const count = matchNumber(match, 1);
    const track = toTrack(match[2]!);
    for (let i = 0; i < count && !host.stopped && !host.used.has(command); i++) {
      if (playerOf(host.state, faction).cultStepsOwed > 0) {
        host.doMove({ $type: 'TakeCultStep', player: faction, track }, row);
      } else {
        host.problem(
          row,
          `the log has the ${host.nameOf(faction)} go up a cult, but they have no step to take: ${command.text}`,
        );
      }
    }
    return;
  }
  if (command.is('-\\d*(fire|water|earth|air)')) {
    host.settle(); // normally used already, with the Volcano it pays for
    return;
  }
  if (command.is('-spade')) {
    if (host.incomeRows) return; // a round-end spade not used: given up already (settleRoundEnd)
    start(host, faction, row);
    if (!host.stopped && spadesPending(host.state) && host.state.activePlayer === faction) {
      host.doMove({ $type: 'FinishSpades', player: faction }, row);
    }
    return;
  }
  if ((match = command.as('burn (\\d+)')) !== null) {
    const count = matchNumber(match, 1);
    for (let i = 0; i < count && !host.stopped; i++) {
      conversion(host, faction, { $type: 'BurnPower', player: faction }, row);
    }
    return;
  }
  if ((match = command.as('convert (\\d*) ?(\\w+) to (\\d*) ?(\\w+)')) !== null) {
    convert(host, faction, matchNumber(match, 1), match[2]!, match[4]!, row);
    return;
  }
  if (command.is('gain p3 for vp|unlock-terrain .*')) {
    host.settle();
    if (!host.used.has(command)) {
      host.problem(
        row,
        `the log has the ${host.nameOf(faction)} "${command.text}", but they have no such choice here`,
      );
    }
    return;
  }
  host.stop(row, `"${command.text}" is not known to the converter.`);
}

function build(host: SnellmanConverterHost, faction: Faction, hex: number, row: LogRow): void {
  if (host.state.phase === 'PlacingDwellings') {
    host.doMove(
      {
        $type: 'PlaceStartingDwelling',
        dwelling: host.nextPiece(faction, 'Dwelling'),
        hex,
      },
      row,
    );
    return;
  }
  start(host, faction, row);
  host.lastBuilt = hex;
  if (host.stopped) return;

  // Free spades (a power action's, a pass tile's) with no transform of their own: "action ACT5. build E4".
  const player = playerOf(host.state, faction);
  const home = playerBuildTerrain(player);
  if (
    host.state.activePlayer === faction &&
    player.spadesOwed > 0 &&
    !host.state.spadedHexes.includes(hex) &&
    home !== null &&
    host.state.hexTerrain[hex] !== home &&
    !host.doMove({ $type: 'SpendSpades', player: faction, hex, to: home }, row)
  ) {
    return;
  }
  if (
    host.state.activePlayer === faction &&
    spadesPending(host.state) &&
    host.state.spadedHexes.includes(hex)
  ) {
    if (
      playerOf(host.state, faction).spadesOwed === 0 ||
      host.doMove({ $type: 'FinishSpades', player: faction }, row)
    ) {
      host.doMove(
        {
          $type: 'BuildOnSpadedHex',
          dwelling: host.nextPiece(faction, 'Dwelling'),
          hex,
        },
        row,
      );
    }
    return;
  }
  startAction(host, faction, row);
  if (!host.stopped) {
    host.doMove(
      {
        $type: 'BuildDwelling',
        dwelling: host.nextPiece(faction, 'Dwelling'),
        hex,
      },
      row,
    );
  }
}

function transform(
  host: SnellmanConverterHost,
  faction: Faction,
  hex: number,
  to: Terrain,
  row: LogRow,
): void {
  if (host.state.phase === 'RoundEndSpades') {
    host.doMove({ $type: 'SpendSpades', player: faction, hex, to }, row);
    return;
  }
  start(host, faction, row);
  if (host.stopped) return;
  if (host.state.activePlayer === faction && playerOf(host.state, faction).spadesOwed > 0) {
    host.doMove({ $type: 'SpendSpades', player: faction, hex, to }, row);
    return;
  }
  startAction(host, faction, row);
  // The hex's dwelling follows in the row: transformed and built on as one action.
  if (!host.stopped) {
    host.doMove({ $type: 'TransformTerrain', player: faction, hex, to }, row);
  }
}

// "action ACT4" (a power action), "action BON1", "action FAV6", "action ACTW" (a stronghold's).
function action(host: SnellmanConverterHost, faction: Faction, name: string, row: LogRow): void {
  const power = name.match(/^act(\d)$/);
  if (power !== null) {
    host.doMove(
      { $type: 'TakePowerAction', player: faction, action: powerAction(matchNumber(power, 1)) },
      row,
    );
    return;
  }

  // The command of the row that says what the action is for ("+FIRE", "build E4"), if it needs one.
  const rest = (pattern: string): RegExpMatchArray | null => {
    const found = host.takeFromRow(pattern)?.as(pattern) ?? null;
    if (found === null) {
      host.stop(row, `"${name.toUpperCase()}" without what it is used for.`);
    }
    return found;
  };

  const source: BonusSource = name.startsWith('bon')
    ? 'PassTile'
    : name.startsWith('fav')
      ? 'Favor'
      : 'Stronghold';

  switch (name) {
    case 'bon1':
    case 'actg':
      host.doMove({ $type: 'BonusSpades', player: faction, source }, row);
      break;
    case 'bon2':
    case 'fav6':
    case 'acta': {
      const step = rest('\\+\\d*(fire|water|earth|air)');
      if (step !== null) {
        host.doMove(
          { $type: 'BonusCultStep', player: faction, source, track: toTrack(step[1]!) },
          row,
        );
      }
      break;
    }
    case 'actw': {
      const buildMatch = rest('build (\\w+)');
      if (buildMatch !== null) {
        host.lastBuilt = host.hex(buildMatch[1]!);
        host.doMove({ $type: 'BonusBuild', player: faction, source, hex: host.lastBuilt }, row);
      }
      break;
    }
    case 'acts': {
      const upgrade = rest('upgrade (\\w+) to tp');
      if (upgrade !== null) {
        host.lastBuilt = host.hex(upgrade[1]!);
        host.doMove(
          { $type: 'BonusTradingPost', player: faction, source, hex: host.lastBuilt },
          row,
        );
      }
      break;
    }
    case 'actn': {
      // "transform F6 to yellow", or straight "build F6" (which then builds there).
      let target = host.takeFromRow('transform .*');
      if (target === null) {
        for (const c of host.restOfRow()) {
          if (c.is('build .*')) {
            target = c;
            break;
          }
        }
      }
      const sandstorm = target?.as('\\w+ (\\w+)(?: to \\w+)?') ?? null;
      if (sandstorm !== null) {
        host.doMove(
          { $type: 'BonusSandstorm', player: faction, source, hex: host.hex(sandstorm[1]!) },
          row,
        );
      } else {
        host.stop(row, '"ACTN" without the hex it is used on.');
      }
      break;
    }
    case 'actc':
      host.doMove({ $type: 'BonusDoubleAction', player: faction, source }, row);
      break;
    case 'acte':
      host.doMove({ $type: 'BuildBridge', player: faction }, row); // "bridge E4:F5" follows
      break;
    case 'acth5':
    case 'acth6': {
      const color = rest('pick-color (\\w+)');
      if (color !== null) {
        host.doMove(
          {
            $type: 'BonusShapeshift',
            player: faction,
            source,
            to: toTerrain(color[1]!),
            payWithTokens: name === 'acth6',
          },
          row,
        );
      }
      break;
    }
    default:
      host.stop(row, `The action "${name.toUpperCase()}" is not known to the converter.`);
      break;
  }
}

// "send p to FIRE for 2"; without the steps, the best free slot.
function sendPriest(
  host: SnellmanConverterHost,
  faction: Faction,
  track: Track,
  steps: number | null,
  row: LogRow,
): void {
  startAction(host, faction, row);
  if (host.stopped) return;
  let slot: number | null = null;
  for (let i = 0; i < CONFIG.priestSlotsPerZone; i++) {
    if (
      !isSlotTaken(host.state, track, i) &&
      (steps === null || CONFIG.priestSlots[i]!.steps === steps)
    ) {
      slot = i;
      break;
    }
  }
  const priest = playerTopPriest(playerOf(host.state, faction));
  if (priest === null || slot === null) {
    host.stop(
      row,
      `The ${host.nameOf(faction)} send a priest to ${track}, but ${slot === null ? 'no such place is free' : 'they have none in hand'}.`,
    );
  } else {
    host.doMove({ $type: 'PlacePriest', priest, track, slot }, row);
  }
}

// Snellman doesn't say where a town's key lies: on the hex just built on if it can, else on the
// first hex of the town; the Mermaids' river town on the river hex they named.
function town(host: SnellmanConverterHost, faction: Faction, key: number, row: LogRow): void {
  start(host, faction, row);
  if (host.stopped) return;
  const hexes: number[] = [];
  if (host.connected !== null) hexes.push(host.connected);
  if (host.lastBuilt !== null) hexes.push(host.lastBuilt);
  hexes.push(...hexesBuiltOnBy(host.state, faction));
  const hex =
    hexes.find(
      (h) =>
        Rules.apply(host.state, { $type: 'FormTown', player: faction, token: key, hex: h })
          .accepted,
    ) ?? hexes[0]!;
  host.connected = null;
  host.doMove({ $type: 'FormTown', player: faction, token: key, hex }, row);
}

// "convert 3PW to 1W": as many of Core's conversions, each of one coin, worker or priest.
function convert(
  host: SnellmanConverterHost,
  faction: Faction,
  count: number,
  from: string,
  to: string,
  row: LogRow,
): void {
  if (from === 'w' && to === 'p') {
    // the Darklings' stronghold
    start(host, faction, row);
    host.doMove({ $type: 'ExchangeWorkersForPriests', player: faction, workers: count }, row);
    return;
  }
  if (
    from === 'c' &&
    to === 'vp' &&
    faction !== 'Alchemists' &&
    host.state.round >= CONFIG.rounds
  ) {
    // The end's coins into VP (3 for 1), done by hand on the last turn: Core does it in the final
    // scoring. Until then the counts differ, so this faction's are not compared any more.
    host.ahead.set(faction, Number.MAX_SAFE_INTEGER);
    return;
  }
  let times = 0;
  let moves: Move[] = [];
  const pair = `${from}->${to}`;
  switch (pair) {
    case 'pw->c':
      times = count;
      moves = [{ $type: 'ConvertPowerToCoin', player: faction }];
      break;
    case 'pw->w':
      times = Math.trunc(count / CONFIG.powerPerWorker);
      moves = [{ $type: 'ConvertPowerToWorker', player: faction }];
      break;
    case 'pw->p':
      times = Math.trunc(count / CONFIG.powerPerPriest);
      moves = [{ $type: 'ConvertPowerToPriest', player: faction }];
      break;
    case 'p->w':
      times = count;
      moves = [{ $type: 'ConvertPriestToWorker', player: faction }];
      break;
    case 'p->c':
      times = count;
      moves = [
        { $type: 'ConvertPriestToWorker', player: faction },
        { $type: 'ConvertWorkerToCoin', player: faction },
      ];
      break;
    case 'w->c':
      times = count;
      moves = [{ $type: 'ConvertWorkerToCoin', player: faction }];
      break;
    case 'vp->c':
      times = count;
      moves = [{ $type: 'ConvertVictoryPointToCoin', player: faction }];
      break;
    case 'c->vp':
      times = Math.trunc(count / CONFIG.alchemistsCoinsPerVictoryPoint);
      moves = [{ $type: 'ConvertCoinsToVictoryPoint', player: faction }];
      break;
    default:
      break;
  }
  if (moves.length === 0) {
    host.stop(row, `Converting ${from} to ${to} is not known to the converter.`);
  }
  for (let i = 0; i < times && !host.stopped; i++) {
    for (const move of moves) {
      conversion(host, faction, move, row);
    }
  }
}

function conversion(host: SnellmanConverterHost, faction: Faction, move: Move, row: LogRow): void {
  // After a build of the Cultists or Shapeshifters whose power offers are still open: the power
  // they get if everyone declines comes after the conversion, so it is made before the build if it can be.
  if (
    (faction === 'Cultists' || faction === 'Shapeshifters') &&
    host.state.powerOffers.length > 0 &&
    host.state.powerOffers[0]!.builder === faction &&
    host.moveBeforeAction(faction, move, row)
  ) {
    return;
  }
  start(host, faction, row);
  takeHeldPower(host, faction, row);
  if (!host.stopped) {
    host.free(faction, move, row);
  }
}

// ---------- Turns and rounds ----------

// Before a faction's turn: the turns before it are ended (spades not spent are given up, then End turn).
// `hasMain`: the row takes a turn, so the faction's own turn ends first if it has already acted (everyone else has passed).
function ensureActive(
  host: SnellmanConverterHost,
  faction: Faction,
  hasMain: boolean,
  row: LogRow,
): void {
  for (let guard = 0; guard < 12 && !host.stopped; guard++) {
    host.settle();
    const active = host.state.activePlayer;
    if (
      host.stopped ||
      host.state.phase !== 'Playing' ||
      active === null ||
      (active === faction && !(hasMain && host.state.actionTaken))
    ) {
      return;
    }
    if (!host.state.actionTaken) {
      host.problem(
        row,
        `the log has the ${host.nameOf(faction)} act next, but here it is the ${host.nameOf(active)}' turn and they have not acted`,
      );
      return; // the move itself will be refused and say why
    }
    completeTurn(host, active, row);
  }
}

// One step towards the end of the active faction's turn.
function completeTurn(
  host: SnellmanConverterHost,
  active: Faction,
  note: SiteLogEntry | null,
): void {
  const player = playerOf(host.state, active);
  if (spadesPending(host.state)) {
    host.doMove({ $type: 'FinishSpades', player: active }, note);
  } else if (player.bridgesOwed > 0 && player.bridgesOptional) {
    host.doMove({ $type: 'SkipBridges', player: active }, note);
  } else if (host.deferred.length > 0) {
    host.flushDeferred();
    if (host.deferred.length > 0) {
      host.stop(
        note,
        `Conversions held back from the ${host.nameOf(host.deferred[0]!.player)}' action could not be made before their turn ended.`,
      );
    }
  } else {
    host.doMove({ $type: 'EndTurn', player: active }, note);
  }
}

// The round's last turn ends: everyone has passed.
function endOfRound(host: SnellmanConverterHost, row: LogRow | null): void {
  const round = host.state.round;
  for (let guard = 0; guard < 12 && !host.stopped; guard++) {
    host.settle();
    const active = host.state.activePlayer;
    if (
      host.stopped ||
      host.state.phase !== 'Playing' ||
      active === null ||
      !host.state.actionTaken
    ) {
      break;
    }
    completeTurn(host, active, row);
  }
  if (
    !host.stopped &&
    host.state.phase === 'Playing' &&
    host.state.round === round &&
    !host.inProgress
  ) {
    const passed = host.state.passOrder.map((f) => factionName(f)).join(', ');
    host.problem(
      row,
      `the log ends the round, but here the ${host.nameOf(host.state.activePlayer)} still have a turn (passed so far: ${passed})`,
    );
  }
}

// The spades of the round's end, in Core's order (Snellman's players spend them in any): each
// faction's transforms (the Acolytes' cult steps) before the next round's first turn; those not in
// the log are given up.
function settleRoundEnd(host: SnellmanConverterHost): void {
  for (
    let guard = 0;
    guard < 40 &&
    !host.stopped &&
    host.state.phase === 'RoundEndSpades' &&
    host.state.activePlayer !== null;
    guard++
  ) {
    const active = host.state.activePlayer;
    let spent: Command | null = null;
    outer: for (let i = host.rowIndex; i < host.game.rows.length; i++) {
      const r = host.game.rows[i]!;
      if (r.comment !== null && r.comment.endsWith(', turn 1')) break;
      if (r.faction !== active) continue;
      for (const c of r.commands) {
        if (!host.used.has(c) && c.is('transform .*|\\+\\d*(fire|water|earth|air)')) {
          spent = c;
          break outer;
        }
      }
    }
    if (spent === null && playerOf(host.state, active).cultStepsOwed > 0) {
      host.stop(
        host.current,
        `The ${host.nameOf(active)} have a cult step to take, but the log has none for them here.`,
      );
      return;
    }
    if (spent === null) {
      host.doMove({ $type: 'FinishSpades', player: active }, host.current);
      continue;
    }
    playCommand(host, active, spent, spent.row);
    host.used.add(spent); // (not use: the income rows can be compared all the same)
  }
}
