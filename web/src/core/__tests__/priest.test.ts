import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  History,
  Rules,
  TRACK_INDEX,
  createPiece,
  createPower,
  factionsOnStep,
  playerOf,
  withPlayer,
  type Track,
} from '../index';
import {
  G,
  M,
  SOLO_START,
  TWO_PLAYER_START,
  W,
  build,
  charged,
  choosing,
  end,
  getPriest,
  place,
  play,
  playCharged,
  playFrom,
  ruled,
} from './test-helpers';

// Priests now come from power (5 from bowl 3). Most tests start "charged": everyone at 0/0/12.
describe('PriestTests', () => {
  function setStep(steps: readonly number[], track: Track, value: number): number[] {
    const next = [...steps];
    next[TRACK_INDEX[track]] = value;
    return next;
  }

  it('Top_left_slot_gives_three_steps_and_uses_the_action', () => {
    const s = playCharged(TWO_PLAYER_START, getPriest(W));
    const result = Rules.apply(s, place(W, 0, 'Fire', 0));

    expect(result.accepted).toBe(true);
    const after = result.state;
    expect(playerOf(after, W).trackSteps[TRACK_INDEX.Fire]).toBe(3);
    expect(playerOf(after, W).priests).toEqual([]);
    expect(after.priestZones[TRACK_INDEX.Fire]![0]).toEqual(createPiece(W, 'Priest', 0));
    expect(after.actionTaken).toBe(true);
    expect(after.activePlayer).toBe(W); // still the Witches' turn until End turn
  });

  it.each([1, 2, 3])('Other_slots_give_two_steps (slot %i)', (slot) => {
    const s = playCharged(SOLO_START, getPriest(G), place(G, 0, 'Earth', slot));
    expect(playerOf(s, G).trackSteps[TRACK_INDEX.Earth]).toBe(2);
  });

  it('A_taken_slot_cannot_be_used_by_anyone', () => {
    const s = playCharged(
      TWO_PLAYER_START,
      getPriest(W),
      place(W, 0, 'Fire', 0),
      end(W),
      getPriest(G),
    );
    expect(Rules.apply(s, place(G, 0, 'Fire', 0)).accepted).toBe(false);
  });

  it('Only_the_top_priest_can_be_placed', () => {
    const s = playCharged(SOLO_START, getPriest(G), getPriest(G));
    expect(Rules.apply(s, place(G, 0, 'Fire', 0)).accepted).toBe(false); // bottom of stack
    expect(Rules.apply(s, place(G, 1, 'Fire', 0)).accepted).toBe(true); // top of stack
  });

  it('A_priest_cannot_be_placed_without_being_gained', () => {
    expect(Rules.apply(play(...SOLO_START), place(G, 0, 'Fire', 0)).accepted).toBe(false);
  });

  it('Placing_a_priest_is_the_action_for_the_turn', () => {
    const s = ruled(playCharged(SOLO_START, getPriest(G), place(G, 0, 'Fire', 0)));
    expect(Rules.apply(s, build(G, 2, 4)).accepted).toBe(false);
  });

  it('Priest_numbers_keep_counting_after_placement', () => {
    const s = playCharged(SOLO_START, getPriest(G), place(G, 0, 'Fire', 0), end(G), getPriest(G));
    expect(playerOf(s, G).priests).toEqual([createPiece(G, 'Priest', 1)]);
  });

  it('Steps_are_capped_at_ten', () => {
    // Four priests on one track give at most 3+2+2+2 = 9, so the cap is tested from a prepared state.
    // The top step also needs a key.
    let s = playCharged(SOLO_START, getPriest(G));
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Fire', 9),
      keys: 1,
    });

    const result = Rules.apply(s, place(G, 0, 'Fire', 0));

    expect(playerOf(result.state, G).trackSteps[TRACK_INDEX.Fire]).toBe(10);
    expect(result.events).toContainEqual({
      kind: 'PriestPlaced',
      priest: createPiece(G, 'Priest', 0),
      track: 'Fire',
      slot: 0,
      stepsBefore: 9,
      stepsAfter: 10,
    });
  });

  // ---------- The supply ----------

  it('Priests_in_the_supply_cannot_be_placed', () => {
    const result = Rules.apply(charged(play(...SOLO_START)), place(G, 0, 'Fire', 0));
    expect(result.accepted).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.message).toContain("still in the Giants' supply");
  });

  it('Gaining_a_priest_takes_the_front_of_the_supply', () => {
    const s = playCharged(SOLO_START, getPriest(G));
    expect(playerOf(s, G).priests).toEqual([createPiece(G, 'Priest', 0)]);
    expect(playerOf(s, G).priestSupply[0]).toEqual(createPiece(G, 'Priest', 1));
  });

  it('Gaining_from_an_empty_supply_warns_and_gains_nothing', () => {
    let s = charged(play(...SOLO_START));
    s = withPlayer(s, { ...playerOf(s, G), priestSupply: [] });

    const result = Rules.apply(s, getPriest(G));

    expect(result.accepted).toBe(true); // the move still happens...
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]!.severity).toBe('Note');
    expect(playerOf(result.state, G).priests).toEqual([]); // ...but no priest arrives
    expect(playerOf(result.state, G).power).toEqual(createPower(5, 0, 7)); // and the power is spent
  });

  // ---------- The returning 1-step slot (slot 4) ----------

  it('The_one_step_slot_gives_one_step', () => {
    const s = playCharged(SOLO_START, getPriest(G), place(G, 0, 'Earth', 4));
    expect(playerOf(s, G).trackSteps[TRACK_INDEX.Earth]).toBe(1); // the Giants start with none
    expect(s.priestZones[TRACK_INDEX.Earth]![4]).toEqual(createPiece(G, 'Priest', 0));
  });

  it('A_priest_in_the_one_step_slot_returns_to_the_front_of_the_supply_at_end_of_turn', () => {
    const result = Rules.apply(
      playCharged(SOLO_START, getPriest(G), place(G, 0, 'Earth', 4)),
      end(G),
    );
    const s = result.state;

    expect(s.priestZones[TRACK_INDEX.Earth]![4]).toBeNull();
    expect(playerOf(s, G).priestSupply[0]).toEqual(createPiece(G, 'Priest', 0)); // the next one gained
    expect(playerOf(s, G).priestSupply.length).toBe(CONFIG.priestsPerPlayer);
    expect(playerOf(s, G).trackSteps[TRACK_INDEX.Earth]).toBe(1); // the step is kept
  });

  it('Priests_in_other_slots_stay', () => {
    const s = playCharged(SOLO_START, getPriest(G), place(G, 0, 'Earth', 0), end(G));
    expect(s.priestZones[TRACK_INDEX.Earth]![0]).toEqual(createPiece(G, 'Priest', 0));
    expect(playerOf(s, G).priestSupply.length).toBe(CONFIG.priestsPerPlayer - 1);
  });

  it('The_one_step_slot_can_be_used_at_ten_for_no_steps', () => {
    let s = playCharged(SOLO_START, getPriest(G));
    s = withPlayer(s, {
      ...playerOf(s, G),
      trackSteps: setStep(playerOf(s, G).trackSteps, 'Air', 10),
    });

    const result = Rules.apply(s, place(G, 0, 'Air', 4));

    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, G).trackSteps[TRACK_INDEX.Air]).toBe(10);
  });

  // ---------- Arrival order on a step (for drawing trackers side by side) ----------

  it('Factions_are_listed_in_the_order_they_joined', () => {
    const s = playFrom(
      choosing(3),
      { $type: 'AddPlayer', faction: G },
      { $type: 'AddPlayer', faction: M },
      { $type: 'AddPlayer', faction: W },
    );
    for (const order of s.trackArrivals) {
      expect(order).toEqual([G, M, W]);
    }
  });

  it('A_faction_arriving_on_a_step_comes_after_those_already_there', () => {
    // Witches and Giants both start on Earth 0, Witches listed first.
    let s = playCharged(TWO_PLAYER_START, getPriest(W), place(W, 0, 'Earth', 1)); // Witches: Earth 2
    expect(factionsOnStep(s, 'Earth', 2)).toEqual([W]);
    expect(s.trackArrivals[TRACK_INDEX.Earth]).toEqual([G, W]);

    s = playFrom(s, end(W), getPriest(G), place(G, 0, 'Earth', 2)); // Giants: Earth 2 too
    expect(factionsOnStep(s, 'Earth', 2)).toEqual([W, G]);
  });

  it('Leaving_and_undoing_restores_the_order', () => {
    const both = playCharged(
      TWO_PLAYER_START,
      getPriest(W),
      place(W, 0, 'Earth', 1),
      end(W),
      getPriest(G),
      place(G, 0, 'Earth', 2),
      end(G),
    );
    const history = new History(both);
    history.apply(getPriest(W));
    history.apply(place(W, 1, 'Earth', 3)); // the Witches move on to Earth 4
    expect(factionsOnStep(history.current, 'Earth', 2)).toEqual([G]);

    history.undo();
    expect(factionsOnStep(history.current, 'Earth', 2)).toEqual([W, G]);
  });
});
