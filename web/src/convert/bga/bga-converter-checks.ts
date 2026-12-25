import { isInGame, playerOf, TRACK_INDEX, TRACKS, type Faction } from '@core/index';
import type { SiteScoreEntry } from '../game-converter';
import type { BgaConverterHost } from './bga-converter';
import { bgaInt, bgaPlain, bgaStr, isJsonObject, type JsonObject } from './bga-game';
import { isDecision } from './bga-converter-power-offers';
import { bgaToTrack } from './bga-tables';

// BgaConverter, continued: checking the position against BGA's counts.

export function checkPacket(ctx: BgaConverterHost, from: number, to: number): void {
  const notes = ctx.game.notes;
  const counters = new Map<string, string>();
  let workers: JsonObject | null = null;
  let priests: JsonObject | null = null;
  const vp = new Map<string, number>();
  const steps = new Map<string, number>();

  for (let i = from; i <= to; i++) {
    const n = notes[i]!;
    if (isJsonObject(n.args.counters)) {
      for (const [key, value] of Object.entries(n.args.counters)) {
        if (!isJsonObject(value)) continue;
        if (Object.prototype.hasOwnProperty.call(value, 'counter_value')) {
          // logs.html: {"coins_count_<player id>": {counter_value}}
          const v = bgaStr(value.counter_value);
          if (v !== null && v !== 'null') counters.set(key, v);
        } else {
          // the replay page's g_gamelogs (the bookmarklet): {"<player id>": {"coins_count": ...}}
          for (const [name, count] of Object.entries(value)) {
            const v = bgaStr(count);
            if (v !== null && v !== 'null') counters.set(`${name}_${key}`, v);
          }
        }
      }
    }
    if (isJsonObject(n.args.workers)) workers = n.args.workers;
    if (isJsonObject(n.args.priests)) priests = n.args.priests;
    const id = n.str('player_id');
    if (id !== null) {
      // BGA's running total; shipping and spade upgrades give their points (score_inc) without a new total.
      const score = n.int('newScore');
      if (score !== null) {
        vp.set(id, score);
        ctx.bgaScore.set(id, score);
      } else if (
        (n.type === 'advanceShippingTrack' || n.type === 'advanceExchangeTrack') &&
        n.hasArg('score_inc')
      ) {
        const was = ctx.bgaScore.get(id);
        if (was !== undefined) {
          const updated = was + n.amount('score_inc');
          vp.set(id, updated);
          ctx.bgaScore.set(id, updated);
        }
      }
    }
    if (n.type === 'advanceCultTrack') {
      const who = n.str('player_id');
      const pos = n.int('final_pos');
      if (who !== null && pos !== null) {
        const track = bgaToTrack(n.str('cult_id') ?? n.str('cult_name') ?? '');
        steps.set(`${who}:${track}`, pos);
      }
    }
  }

  ctx.checks++;
  const note = notes[to]!;
  // Players whose answer to a power offer BGA logs in the next few packets: Core may have applied
  // it already (or taken a free 1 power at once), so their counts are compared once BGA has caught up.
  const answering = new Set<Faction>();
  for (let i = to + 1; i < notes.length; i++) {
    const m = notes[i]!;
    if (m.packet > note.packet + 3) break;
    if (isDecision(m)) {
      const f = ctx.playerOf(m);
      if (f !== null) answering.add(f);
    }
  }

  const s = ctx.state;
  for (const [id, f] of ctx.factionById) {
    if (!isInGame(s, f) || s.powerOffers.some((o) => o.player === f) || answering.has(f)) {
      continue; // still being offered power, or answering it later in the log
    }
    const p = playerOf(s, f);
    const compare = (what: string, bga: number | null, core: number): void =>
      ctx.compare(note, f, what, bga, core);
    const counter = (name: string): number | null => {
      const v = counters.get(`${name}_${id}`);
      return v !== undefined ? bgaInt(v) : null;
    };

    compare('coins', counter('coins_count'), p.coins);
    compare('power bowl 1', counter('power1_count'), p.power.bowl1);
    compare('power bowl 2', counter('power2_count'), p.power.bowl2);
    compare('power bowl 3', counter('power3_count'), p.power.bowl3);
    if (s.phase === 'Playing' || s.phase === 'RoundEndSpades') {
      compare('free spades', counter('spades_count'), p.spadesOwed);
    }
    if (workers !== null) {
      let count = 0;
      for (const val of Object.values(workers)) {
        if (isJsonObject(val) && bgaStr(val.player_id) === id) count++;
      }
      if (count > 0) {
        // a list may cover only some players (and not say so): compare those it names
        compare('workers', count, p.workers);
      }
    }
    if (priests !== null) {
      const entries = Object.values(priests).filter(
        (val): val is JsonObject => isJsonObject(val) && bgaStr(val.player_id) === id,
      );
      if (entries.length > 0) {
        let hand = 0;
        for (const val of entries) {
          const inSupply = bgaStr(val.priest_in_supply);
          const cosId = bgaStr(val.cos_id);
          const inTreasury = bgaStr(val.priest_in_treasury);
          if (
            inSupply === '0' &&
            (cosId === null || cosId === 'null') &&
            (inTreasury === null || inTreasury === '0')
          ) {
            hand++;
          }
        }
        compare('priests in hand', hand, p.priests.length);
      }
    }
    const score = vp.get(id);
    if (score !== undefined) {
      const finalScore =
        s.phase === 'Finished' ? s.finalScores.find((fs) => fs.faction === f) : undefined;
      compare('VP', score, finalScore !== undefined ? finalScore.total : p.victoryPoints);
    }
    for (const track of TRACKS) {
      const step = steps.get(`${id}:${track}`);
      if (step !== undefined) {
        compare(`${track} steps`, step, p.trackSteps[TRACK_INDEX[track]] ?? 0);
      }
    }
  }
}

// BGA's final scores and its own final scoring lines, by faction.
export function bgaSiteScores(ctx: BgaConverterHost): SiteScoreEntry[] {
  const lines = new Map<string, string[]>();
  const total = new Map<string, number>();
  for (const n of ctx.game.notes) {
    const id = n.str('player_id');
    const score = n.int('newScore');
    if (id !== null && score !== null) {
      total.set(id, score);
    }
    if (n.type === 'finalScoring' && id !== null) {
      let list = lines.get(id);
      if (list === undefined) {
        list = [];
        lines.set(id, list);
      }
      const playerName = n.str('player_name') ?? '';
      const plain = bgaPlain(n.log, n.args);
      const cleaned =
        playerName.length > 0 ? plain.replaceAll(playerName, '').trim() : plain.trim();
      list.push(cleaned);
    }
  }
  const result: SiteScoreEntry[] = [];
  for (const [id, faction] of ctx.factionById) {
    const list = lines.get(id);
    result.push({
      faction,
      player: ctx.nameById.get(id) ?? id,
      total: total.get(id) ?? null,
      lines: list !== undefined ? list.join('; ') : null,
    });
  }
  return result;
}
