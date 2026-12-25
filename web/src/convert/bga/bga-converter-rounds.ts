import { factionName, LandscapeOffer, playerOf, spadesPending, type Faction } from '@core/index';
import type { BgaConverterHost } from './bga-converter';
import type { BgaNote } from './bga-game';
import { resolveOffers } from './bga-converter-power-offers';
import { bgaToTrack } from './bga-tables';

// BgaConverter, continued: turns and rounds.

function nameOf(f: Faction | null): string {
  return f !== null ? factionName(f) : 'nobody';
}

// The Acolytes' spades are cult steps (cultStepsOwed): BGA logs them as advanceCultTrack, read in
// order. False if none are owed.
export function takeOwedCultSteps(
  ctx: BgaConverterHost,
  faction: Faction,
  note: BgaNote | null,
): boolean {
  if (playerOf(ctx.state, faction).cultStepsOwed === 0) return false;
  const notes = ctx.game.notes;
  const at = note?.index ?? Math.min(ctx.pos, notes.length - 1);
  const packet = notes[at]!.packet;
  const id = ctx.idOfFaction(faction);
  const step = notes.find(
    (m) =>
      m.packet >= packet - 1 &&
      m.packet <= packet + 1 &&
      m.type === 'advanceCultTrack' &&
      m.str('player_id') === id &&
      !ctx.usedNotes.has(m.index),
  );
  if (step === undefined) {
    ctx.stop(note, `The ${nameOf(faction)} owe a cult step, but BGA logs none for them here.`);
    return true;
  }
  // One note may hold several steps on one track (inc_value 2: 920031063 #310, 2 round-end spades):
  // used up step by step.
  const taken = (ctx.cultStepsTaken.get(step.index) ?? 0) + 1;
  ctx.cultStepsTaken.set(step.index, taken);
  if (taken >= Math.max(1, step.int('inc_value') ?? 1)) {
    ctx.usedNotes.add(step.index);
  }
  ctx.doMove(
    {
      $type: 'TakeCultStep',
      player: faction,
      track: bgaToTrack(step.str('cult_id') ?? step.str('cult_name') ?? ''),
    },
    step,
  );
  return true;
}

// Round-end spades not used in BGA are given up in Core.
export function finishRoundEndSpades(ctx: BgaConverterHost, note: BgaNote | null): void {
  for (
    let guard = 0;
    guard < 12 &&
    !ctx.stopped &&
    ctx.state.phase === 'RoundEndSpades' &&
    ctx.state.activePlayer !== null;
    guard++
  ) {
    const active = ctx.state.activePlayer;
    if (!takeOwedCultSteps(ctx, active, note)) {
      ctx.doMove({ $type: 'FinishSpades', player: active }, note);
    }
  }
}

export function spenderIs(ctx: BgaConverterHost, faction: Faction, note: BgaNote): void {
  for (
    let guard = 0;
    guard < 12 &&
    !ctx.stopped &&
    ctx.state.phase === 'RoundEndSpades' &&
    ctx.state.activePlayer !== null &&
    ctx.state.activePlayer !== faction;
    guard++
  ) {
    const active = ctx.state.activePlayer;
    if (!takeOwedCultSteps(ctx, active, note)) {
      ctx.doMove({ $type: 'FinishSpades', player: active }, note);
    }
  }
}

// Between rounds: the spenders before this faction are done.
export function roundEndSpender(ctx: BgaConverterHost, faction: Faction, note: BgaNote): void {
  if (ctx.state.phase === 'RoundEndSpades') {
    spenderIs(ctx, faction, note);
  }
}

// Before a move of `faction`'s: the offers are answered, round-end spades given up by those who
// didn't use them, and the turns before `faction`'s ended (spades not spent are given up, then
// End turn). `action`: the move is the turn's action, so `faction`'s own turn ends first if they
// have already acted (`faction` again after everyone else has passed).
export function ensureActive(
  ctx: BgaConverterHost,
  faction: Faction,
  action: boolean,
  note: BgaNote,
): void {
  resolveOffers(ctx); // the offers are part of the action: answered before its rewards and the next move
  if (ctx.state.phase === 'RoundEndSpades') {
    finishRoundEndSpades(ctx, note);
  }
  for (let guard = 0; guard < 12 && !ctx.stopped; guard++) {
    const s = ctx.state;
    if (s.phase !== 'Playing' || s.activePlayer === null) return;
    const active = s.activePlayer;
    if (active === faction && !(action && s.actionTaken)) return;
    if (spadesPending(s)) {
      ctx.doMove({ $type: 'FinishSpades', player: active }, note);
      continue;
    }
    const activePlayer = playerOf(s, active);
    if (activePlayer.tokenOfferOwed) {
      // the Shapeshifters' token: BGA's newPowerTokens would have come by now
      ctx.doMove({ $type: 'AnswerTokenOffer', player: active, accept: false }, note);
      continue;
    }
    if (activePlayer.landscapeOffers !== LandscapeOffer.None) {
      // what the landscape offered, not taken on BGA
      ctx.doMove({ $type: 'DeclineLandscapeBonus', player: active }, note);
      continue;
    }
    if (activePlayer.priestChoicesOwed > 0) {
      // the Riverwalkers keep the priest (an unlock would have come by now)
      ctx.doMove({ $type: 'ChoosePriest', player: active, unlock: null }, note);
      continue;
    }
    if (activePlayer.bridgesOwed > 0 && activePlayer.bridgesOptional) {
      // free bridges not taken
      ctx.doMove({ $type: 'SkipBridges', player: active }, note);
      continue;
    }
    if (ctx.deferred.length > 0) {
      ctx.flushDeferred();
      if (ctx.deferred.length > 0) {
        ctx.stop(
          note,
          `Conversions held back from the ${nameOf(ctx.deferred[0]!.player)}' action could not be made before their turn ended.`,
        );
        return;
      }
      continue;
    }
    if (!s.actionTaken) {
      ctx.problem(
        note,
        `BGA has the ${factionName(faction)} act next, but in Core it is the ${factionName(active)}' turn and they have not acted`,
      );
      return; // the move itself will be refused and say why
    }
    if (!ctx.doMove({ $type: 'EndTurn', player: active }, note)) return;
  }
}

// The round's last turn ends (everyone has passed): spades given up, offers answered, End turn.
export function endOfRound(
  ctx: BgaConverterHost,
  note: BgaNote | null,
  settleTreasury: (ctx: BgaConverterHost, note: BgaNote) => void,
): void {
  const round = ctx.state.round;
  resolveOffers(ctx);
  for (let guard = 0; guard < 12 && !ctx.stopped; guard++) {
    const s = ctx.state;
    if (s.phase !== 'Playing' || s.activePlayer === null || !s.actionTaken) break;
    const active = s.activePlayer;
    const activePlayer = playerOf(s, active);
    if (spadesPending(s)) {
      ctx.doMove({ $type: 'FinishSpades', player: active }, note);
    } else if (activePlayer.tokenOfferOwed) {
      ctx.doMove({ $type: 'AnswerTokenOffer', player: active, accept: false }, note);
    } else if (activePlayer.landscapeOffers !== LandscapeOffer.None) {
      ctx.doMove({ $type: 'DeclineLandscapeBonus', player: active }, note);
    } else if (activePlayer.priestChoicesOwed > 0) {
      ctx.doMove({ $type: 'ChoosePriest', player: active, unlock: null }, note);
    } else if (ctx.deferred.length > 0) {
      ctx.flushDeferred();
      if (ctx.deferred.length > 0) {
        ctx.stop(
          note,
          `Conversions held back from the ${nameOf(ctx.deferred[0]!.player)}' action could not be made before the round ended.`,
        );
      }
    } else {
      ctx.doMove({ $type: 'EndTurn', player: active }, note);
    }
  }
  if (!ctx.stopped && ctx.state.safeOpeningHeld && note !== null) {
    settleTreasury(ctx, note); // the Treasurers' cult reward into the Safe before it opens, then the next round
  }
  if (!ctx.stopped && ctx.state.phase === 'Playing' && ctx.state.round === round && note !== null) {
    ctx.problem(
      note,
      `BGA ends the round, but in Core the ${nameOf(ctx.state.activePlayer)} still have a turn (passed so far: ${ctx.state.passOrder.map(factionName).join(', ')})`,
    );
  }
}

export function finishBga(
  ctx: BgaConverterHost,
  settleTreasury: (ctx: BgaConverterHost, note: BgaNote) => void,
): void {
  endOfRound(ctx, null, settleTreasury); // a game in progress: the last turn ends too (BGA has moved on to the next player by then)
  if (ctx.state.phase !== 'Finished' && !ctx.inProgress) {
    ctx.problem(
      null,
      `After the last BGA notification Core's game has not ended: phase ${ctx.state.phase}, ${nameOf(ctx.state.activePlayer)} to act.`,
    );
  }
}
