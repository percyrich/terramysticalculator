import { factionName, hexName, type Faction } from '@core/index';
import type { BgaConverterHost } from './bga-converter';
import { BgaFormatError, bgaAmount, type BgaNote } from './bga-game';

// BgaConverter, continued: power offered to neighbors.

// The Nomads' Trading Camp: "earns 1 coin instead of taking Power (Special Landscape)".
export function isCoinInstead(note: BgaNote): boolean {
  return note.type === 'updateCounters' && note.log.includes('instead of taking Power');
}

export function isDecision(note: BgaNote): boolean {
  return (
    note.type === 'powerViaStructures' ||
    (note.type === 'justAMessage' && note.log.includes('declines getting Power via Structures')) ||
    isCoinInstead(note)
  );
}

// BGA's names for hexes in notes' "extra" ("E4", river hexes "R~D3"), from the notes giving both it and bts_id.
function shownHex(ctx: BgaConverterHost, shown: string): number | null {
  if (ctx.shownHexes === null) {
    const map = new Map<string, number>();
    for (const m of ctx.game.notes) {
      const bts = m.str('bts_id');
      if (m.hasArg('extra') && bts !== null && m.shown.length > 0) {
        try {
          const hex = ctx.hex(bts);
          if (!map.has(m.shown)) map.set(m.shown, hex);
        } catch (err) {
          if (!(err instanceof BgaFormatError)) throw err;
        }
      }
    }
    ctx.shownHexes = map;
  }
  return ctx.shownHexes.get(shown) ?? null;
}

function findDecision(
  ctx: BgaConverterHost,
  faction: Faction,
  hexLabel: string,
  hex: number,
): number | null {
  // Up to 6 packets on, not counting packets of nothing but messages (chat, timeouts:
  // 855425167 #34-36, five of them between the build and the Conspirators' answer).
  const notes = ctx.game.notes;
  const start = Math.min(ctx.pos, notes.length);
  const counted = new Set<number>();
  for (let i = start; i < notes.length; i++) {
    const n = notes[i]!;
    if (n.type !== 'justAMessage' || n.str('player_id') !== null) {
      counted.add(n.packet);
    }
    if (counted.size > 7) break;
    if (ctx.consumed.has(i) || !isDecision(n) || ctx.playerOf(n) !== faction) continue;
    if (
      n.shown === hexLabel ||
      n.shown.length === 0 || // older logs name no hex: the player's next answer
      shownHex(ctx, n.shown) === hex // a river hex ("R~D3")
    ) {
      return i;
    }
  }
  return null;
}

// Answers every power offer Core is waiting on, in Core's order, with what BGA recorded for that
// player and hex (a little further on in the log, as BGA asks everyone at once).
export function resolveOffers(ctx: BgaConverterHost): void {
  for (let guard = 0; guard < 40 && !ctx.stopped && ctx.state.powerOffers.length > 0; guard++) {
    const offer = ctx.state.powerOffers[0]!;
    const at = hexName(ctx.state, offer.hex);
    const found = findDecision(ctx, offer.player, at, offer.hex);
    const decision = found !== null ? ctx.game.notes[found]! : null;
    if (decision !== null) {
      ctx.consumed.add(decision.index);
    } else {
      const current = ctx.pos < ctx.game.notes.length ? ctx.game.notes[ctx.pos]! : null;
      ctx.problem(
        current,
        `Core offers the ${factionName(offer.player)} ${offer.power} power from the ${factionName(offer.builder)}' build at ${at}; BGA records no answer, so it is declined`,
      );
    }
    const accept = decision?.type === 'powerViaStructures';
    const move = accept
      ? ({ $type: 'AcceptPower', player: offer.player } as const)
      : decision !== null && isCoinInstead(decision)
        ? ({ $type: 'TakeCoinInstead', player: offer.player } as const)
        : ({ $type: 'DeclinePower', player: offer.player } as const);
    ctx.doMove(move, decision);
  }
}

// A BGA power decision as it is reached in the log: answered with Core's offers if one is waiting;
// otherwise it should be one Core settled by itself (1 power for nothing is taken without asking).
export function handleDecision(ctx: BgaConverterHost, note: BgaNote): void {
  resolveOffers(ctx);
  if (ctx.consumed.has(note.index) || ctx.stopped) return;
  const f = ctx.playerOf(note);
  const took = note.type === 'powerViaStructures';
  const free = took && note.amount('vp_price') === 0 && bgaAmount(note.args.power_income) <= 1;
  if (!free) {
    const who = f !== null ? factionName(f) : 'nobody';
    ctx.problem(
      note,
      took
        ? `BGA has the ${who} take power at ${note.shown}, but Core made no such offer then: ${String(note)}`
        : `BGA has the ${who} decline power at ${note.shown}; Core made no offer to answer (Core takes 1 power worth no VP without asking, and offers nothing with bowls 1 and 2 empty): ${String(note)}`,
    );
  }
}
