import { describe, expect, it } from 'vitest';
import { CONFIG, Rules, createPiece, createPower, playerOf, withPlayer } from '../index';
import {
  G,
  SOLO_START,
  TWO_PLAYER_START,
  charged,
  getPriest,
  play,
  playCharged,
} from './test-helpers';

// Power to worker, priest to worker, worker to coin. All free actions.
describe('ConversionTests', () => {
  it('Three_power_from_bowl_3_buys_a_worker', () => {
    const result = Rules.apply(charged(play(...SOLO_START)), {
      $type: 'ConvertPowerToWorker',
      player: G,
    }); // 0/0/12, 6 workers

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).workers).toBe(7);
    expect(playerOf(result.state, G).power).toEqual(createPower(3, 0, 9));
  });

  it('A_worker_needs_three_in_bowl_3', () => {
    let s = play(...SOLO_START);
    s = withPlayer(s, { ...playerOf(s, G), power: createPower(6, 4, 2) });
    expect(Rules.apply(s, { $type: 'ConvertPowerToWorker', player: G }).accepted).toBe(false);
  });

  it('A_ready_priest_becomes_a_worker_and_goes_back_to_the_supply', () => {
    const s = playCharged(SOLO_START, getPriest(G));
    const result = Rules.apply(s, { $type: 'ConvertPriestToWorker', player: G });

    expect(result.accepted).toBe(true);
    const after = playerOf(result.state, G);
    expect(after.priests).toEqual([]);
    expect(after.priestSupply[0]).toEqual(createPiece(G, 'Priest', 0));
    expect(after.priestSupply.length).toBe(CONFIG.priestsPerPlayer);
    expect(after.workers).toBe(7);
  });

  it('Without_a_ready_priest_there_is_nothing_to_convert', () => {
    const result = Rules.apply(play(...SOLO_START), {
      $type: 'ConvertPriestToWorker',
      player: G,
    });
    expect(result.accepted).toBe(false);
  });

  it('A_worker_becomes_a_coin', () => {
    const result = Rules.apply(play(...SOLO_START), {
      $type: 'ConvertWorkerToCoin',
      player: G,
    }); // 15 coins, 6 workers

    expect(result.accepted).toBe(true);
    expect(result.issues).toEqual([]);
    expect(playerOf(result.state, G).workers).toBe(5);
    expect(playerOf(result.state, G).coins).toBe(16);
  });

  it('Converting_a_worker_you_do_not_have_goes_into_debt', () => {
    let s = play(...SOLO_START);
    s = withPlayer(s, { ...playerOf(s, G), workers: 0 });
    const result = Rules.apply(s, { $type: 'ConvertWorkerToCoin', player: G });

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).workers).toBe(-1);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toBe('The Giants are in debt: -1 workers.');
  });

  it('Conversions_are_free_actions_on_your_own_turn_only', () => {
    const s = playCharged(
      SOLO_START,
      getPriest(G),
      { $type: 'ConvertPowerToWorker', player: G },
      { $type: 'ConvertPriestToWorker', player: G },
      { $type: 'ConvertWorkerToCoin', player: G },
    );
    expect(s.actionTaken).toBe(false);

    const witchesTurn = charged(play(...TWO_PLAYER_START));
    expect(Rules.apply(witchesTurn, { $type: 'ConvertWorkerToCoin', player: G }).accepted).toBe(
      false,
    );
    expect(Rules.apply(witchesTurn, { $type: 'ConvertPowerToWorker', player: G }).accepted).toBe(
      false,
    );
  });
});
