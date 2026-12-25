import {
  CONFIG,
  Rules,
  TRACK_INDEX,
  TRACKS,
  type Faction,
  type GameState,
  type Move,
  type MoveResult,
  type PowerOfferAnsweredEvent,
} from '@core/index';
import type { SiteLogEntry } from '../game-converter';
import { MAIN_COMMAND_PATTERN, type SnellmanConverterHost } from './snellman-converter';
import type { Command } from './snellman-game';
import { toFaction, toTerrain, toTrack } from './snellman-tables';

const ACCEPTED_MARKER = '\\[opponent accepted power\\]';

export const ANSWER_PATTERN = '(leech|decline) (\\d+) from (\\w+)';

// Everything Core is waiting on that Snellman logs elsewhere: power offered to neighbors, the
// Acolytes' payment for a Volcano, the Cultists' step, the Shapeshifters' token, the Riverwalkers'
// priests, where a key goes.
export function settleSnellman(host: SnellmanConverterHost): void {
  for (let guard = 0; guard < 60 && !host.stopped; guard++) {
    if (host.state.powerOffers.length > 0) {
      answerOffer(host);
      continue;
    }

    const acolytes = host.state.players.find((p) => p.cultStepsToPay > 0);
    if (acolytes !== undefined) {
      const payment = '-\\d*(fire|water|earth|air)';
      const paid = host.takeFromRow(payment);
      if (paid === null) {
        host.stop(
          host.current,
          `The ${host.nameOf(acolytes.faction)} owe ${acolytes.cultStepsToPay} cult steps, but the log has none paid here.`,
        );
        return;
      }
      host.doMove(
        {
          $type: 'PayCultSteps',
          player: acolytes.faction,
          track: toTrack(paid.as(payment)![1]!),
        },
        paid.row,
      );
      continue;
    }

    const cultists = host.state.players.find(
      (p) => p.faction === 'Cultists' && p.cultStepsOwed > 0,
    );
    if (cultists !== undefined) {
      const step = afterAccepted(host, 'Cultists', '\\+(fire|water|earth|air)', false);
      if (step !== null) {
        host.doMove(
          { $type: 'TakeCultStep', player: 'Cultists', track: toTrack(step.text.slice(1)) },
          step.row,
        );
      } else {
        host.doMove({ $type: 'DeclineCultStep', player: 'Cultists' }, host.current);
      }
      continue;
    }

    const shapeshifters = host.state.players.find((p) => p.tokenOfferOwed);
    if (shapeshifters !== undefined) {
      const token = afterAccepted(host, shapeshifters.faction, 'gain p3 for vp', true);
      host.doMove(
        { $type: 'AnswerTokenOffer', player: shapeshifters.faction, accept: token !== null },
        token?.row ?? host.current,
      );
      continue;
    }

    const riverwalkers = host.state.players.find((p) => p.priestChoicesOwed > 0);
    if (riverwalkers !== undefined) {
      // Every priest they gain has its own command: "unlock-terrain red", or "unlock-terrain gain-priest".
      let choice: Command | null = null;
      for (const c of host.aheadCommands()) {
        if (c.row.faction === riverwalkers.faction && c.is('unlock-terrain .*')) {
          choice = c;
          break;
        }
      }
      if (choice !== null) {
        host.use(choice);
      }
      const terrain = choice !== null ? choice.text.slice('unlock-terrain '.length) : null;
      host.doMove(
        {
          $type: 'ChoosePriest',
          player: riverwalkers.faction,
          unlock: terrain === null || terrain === 'gain-priest' ? null : toTerrain(terrain),
        },
        choice?.row ?? host.current,
      );
      continue;
    }

    const climber = host.state.players.find((p) => p.topStepChoiceOwed);
    if (climber !== undefined) {
      const row = host.game.rows[host.rowIndex]!;
      const top = TRACKS.find(
        (t) =>
          row.count(t.toUpperCase()) === CONFIG.trackMax &&
          climber.trackSteps[TRACK_INDEX[t]]! < CONFIG.trackMax &&
          Rules.apply(host.state, { $type: 'TakeTopStep', player: climber.faction, track: t })
            .accepted,
      );
      if (top === undefined) {
        host.stop(
          host.current,
          `The ${host.nameOf(climber.faction)} choose which track to finish with their key, but the log shows none on ${CONFIG.trackMax} here.`,
        );
        return;
      }
      host.doMove({ $type: 'TakeTopStep', player: climber.faction, track: top }, host.current);
      continue;
    }

    return;
  }
}

// What a faction did once an opponent took the power from its build: the next command matching the
// pattern after the log's next "[opponent accepted power]" for that faction, both marked used;
// null if there is none. The faction may have taken other turns by then. beforeNext: it must come
// before the marker of a later build. Not the "+FIRE" of an action ("action BON2. +FIRE").
function afterAccepted(
  host: SnellmanConverterHost,
  faction: Faction,
  pattern: string,
  beforeNext: boolean,
): Command | null {
  const after: Command[] = [];
  let seenMarker = false;
  for (const c of host.aheadCommands()) {
    if (c.row.faction !== faction) continue;
    if (!seenMarker) {
      if (!c.is(ACCEPTED_MARKER)) continue;
      seenMarker = true;
    }
    after.push(c);
  }
  if (after.length === 0) return null;

  host.use(after[0]!);
  for (let i = 1; i < after.length; i++) {
    const c = after[i]!;
    if (beforeNext && c.is(ACCEPTED_MARKER)) break;
    const precededByCultAction = c.row.commands
      .slice(0, c.index)
      .some((a) => !host.used.has(a) && a.is('action (bon2|fav6|acta)'));
    if (c.is(pattern) && !precededByCultAction) {
      host.use(c);
      return c;
    }
  }
  return null;
}

// The first power offer Core waits on: the player's next answer to that builder, before a turn of their own.
function answerOffer(host: SnellmanConverterHost): void {
  const offer = host.state.powerOffers[0]!;
  const answer = findAnswer(host, offer.player, offer.builder, offer.power);
  if (answer === null) {
    host.problem(
      host.current,
      `the ${host.nameOf(offer.builder)}' build offers the ${host.nameOf(offer.player)} ${offer.power} power; the log has no answer, so it is declined`,
    );
  } else {
    host.use(answer);
    const amount = answer.as(ANSWER_PATTERN)![2]!;
    if (Number.parseInt(amount, 10) !== offer.power) {
      host.problem(
        answer.row,
        `the ${host.nameOf(offer.builder)}' build offers the ${host.nameOf(offer.player)} ${offer.power} power here; the log says ${amount}`,
      );
    }
  }
  const accepted = answer !== null && answer.as(ANSWER_PATTERN)![1] === 'leech';
  host.doMove(
    accepted
      ? { $type: 'AcceptPower', player: offer.player }
      : { $type: 'DeclinePower', player: offer.player },
    answer?.row ?? host.current,
  );
}

function findAnswer(
  host: SnellmanConverterHost,
  faction: Faction,
  builder: Faction,
  power: number,
): Command | null {
  let other: Command | null = null;
  for (const command of host.aheadCommands()) {
    if (command.row.faction !== faction) continue;
    if (command.is(MAIN_COMMAND_PATTERN)) break;
    const answer = command.as(ANSWER_PATTERN);
    if (answer === null || toFaction(answer[3]!) !== builder) continue;
    if (Number.parseInt(answer[2]!, 10) === power) return command;
    other ??= command;
  }
  return other;
}

// Power Core gave without asking (1, for no VP), at once or after the offers before it: its answer
// in the log is used up. The same for the power the Cultists or the Shapeshifters get when
// everyone declines ("[all opponents declined power]").
export function afterMoveSnellman(
  host: SnellmanConverterHost,
  before: GameState,
  move: Move,
  result: MoveResult,
  note: SiteLogEntry | null,
): void {
  if (before.activePlayer === null || before.phase !== 'Playing') return;
  const answering = move.$type === 'AcceptPower' || move.$type === 'DeclinePower';
  const builder = answering ? before.powerOffers[0]!.builder : before.activePlayer;

  const answeredEvents: PowerOfferAnsweredEvent[] = [];
  for (const event of result.events) {
    if (event.kind === 'PowerOfferAnswered') {
      answeredEvents.push(event);
    }
  }
  for (let i = answering ? 1 : 0; i < answeredEvents.length; i++) {
    const answered = answeredEvents[i]!;
    const answer = findAnswer(host, answered.faction, builder, answered.gained);
    if (answer !== null) {
      host.use(answer);
      if (answer.is('decline .*')) {
        host.problem(
          answer.row,
          `the ${host.nameOf(answered.faction)} decline ${answered.gained} power worth no VP, which is taken without asking here`,
        );
      }
    } else {
      host.problem(
        note,
        `the ${host.nameOf(answered.faction)} gain ${answered.gained} power from the ${host.nameOf(builder)}' build without asking here; the log has no answer`,
      );
    }
  }

  if (
    move.$type === 'DeclinePower' &&
    result.events.some((event) => event.kind === 'PowerGained' && event.faction === builder)
  ) {
    for (const c of host.aheadCommands()) {
      if (c.row.faction === builder && c.is('\\[all opponents declined power\\]')) {
        host.use(c);
        break;
      }
    }
  }
}
