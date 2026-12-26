import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  Rules,
  canMovePiece,
  createPiece,
  layoutHexCount,
  playerOf,
  withPlayer,
  type Faction,
  type Piece,
} from '../index';
import {
  G,
  GIANTS_START_A,
  SOLO_START,
  TWO_PLAYER_START,
  W,
  choosing,
  end,
  getPriest,
  place,
  placing,
  play,
  playCharged,
  playFrom,
} from './test-helpers';

describe('DestinationTests', () => {
  function dwelling(f: Faction, number: number): Piece {
    return createPiece(f, 'Dwelling', number);
  }
  function priest(f: Faction, number: number): Piece {
    return createPiece(f, 'Priest', number);
  }

  it('A_dwelling_is_offered_exactly_the_empty_land_hexes_in_range', () => {
    const s = play(...SOLO_START);
    const options = Rules.legalDestinations(s, dwelling(G, 2));

    expect(canMovePiece(options)).toBe(true);
    expect(options.destinations).toContainEqual({ kind: 'Hex', hex: 4 });
    expect(options.destinations).not.toContainEqual({ kind: 'Hex', hex: 0 }); // out of range
    expect(options.destinations).not.toContainEqual({ kind: 'Hex', hex: 18 }); // river
    expect(options.destinations).not.toContainEqual({ kind: 'Hex', hex: GIANTS_START_A }); // occupied

    let expected = 0;
    const hexCount = layoutHexCount(s.layout);
    for (let hex = 0; hex < hexCount; hex++) {
      if (s.map[hex] === null && s.hexTerrain[hex] !== 'River' && Rules.isInRange(s, G, hex)) {
        expected++;
      }
    }
    expect(options.destinations.length).toBe(expected);
  });

  it('Starting_dwellings_are_offered_every_empty_starting_terrain_hex', () => {
    const s = play(...placing(W));
    const options = Rules.legalDestinations(s, dwelling(W, 0));

    let forests = 0;
    const hexCount = layoutHexCount(s.layout);
    for (let hex = 0; hex < hexCount; hex++) {
      if (s.hexTerrain[hex] === 'Forest') forests++;
    }
    expect(options.destinations.length).toBe(forests);
  });

  it('Being_in_debt_does_not_remove_options', () => {
    const s = play(...SOLO_START);
    const normal = Rules.legalDestinations(s, dwelling(G, 2)).destinations.length;

    const inDebt = withPlayer(s, { ...playerOf(s, G), coins: -2 });
    expect(Rules.legalDestinations(inDebt, dwelling(G, 2)).destinations.length).toBe(normal);
  });

  it('A_piece_that_cannot_move_comes_with_the_reason', () => {
    const s = play(...TWO_PLAYER_START);

    const outOfTurn = Rules.legalDestinations(s, dwelling(G, 2));
    expect(canMovePiece(outOfTurn)).toBe(false);
    expect(outOfTurn.reason).toBe("It is not the Giants' turn.");

    const notLeftmost = Rules.legalDestinations(s, dwelling(W, 3));
    expect(notLeftmost.reason).toBe('Only the leftmost dwelling can be built.');
  });

  it('Before_the_game_starts_nothing_can_move', () => {
    const s = playFrom(choosing(2), { $type: 'AddPlayer', faction: G });
    expect(Rules.legalDestinations(s, dwelling(G, 0)).reason).toBe('The game has not started yet.');
  });

  it('Top_priest_can_go_to_every_empty_slot', () => {
    const s = playCharged(
      TWO_PLAYER_START,
      getPriest(W),
      place(W, 0, 'Earth', 2),
      end(W),
      getPriest(G),
    );
    const options = Rules.legalDestinations(s, priest(G, 0));

    expect(options.destinations.length).toBe(CONFIG.trackCount * CONFIG.priestSlotsPerZone - 1);
    expect(options.destinations).not.toContainEqual({
      kind: 'PriestSlot',
      track: 'Earth',
      slot: 2,
    });
  });

  it('Lower_priest_in_the_stack_cannot_move', () => {
    const s = playCharged(SOLO_START, getPriest(G), getPriest(G));
    const options = Rules.legalDestinations(s, priest(G, 0));

    expect(canMovePiece(options)).toBe(false);
    expect(options.reason).toBe('Only the top priest can be placed.');
  });

  it('Every_offered_destination_is_accepted_by_the_rules', () => {
    const s = playCharged(TWO_PLAYER_START, getPriest(W));
    for (const piece of [priest(W, 0), dwelling(W, 2)]) {
      for (const destination of Rules.legalDestinations(s, piece).destinations) {
        expect(Rules.apply(s, Rules.moveTo(s, piece, destination)).accepted).toBe(true);
      }
    }
  });

  it('MoveTo_builds_the_matching_move_for_the_phase', () => {
    const playing = play(...SOLO_START);
    expect(Rules.moveTo(playing, dwelling(G, 2), { kind: 'Hex', hex: 7 })).toEqual({
      $type: 'BuildDwelling',
      dwelling: dwelling(G, 2),
      hex: 7,
    });
    expect(
      Rules.moveTo(playing, priest(G, 0), { kind: 'PriestSlot', track: 'Air', slot: 1 }),
    ).toEqual({
      $type: 'PlacePriest',
      priest: priest(G, 0),
      track: 'Air',
      slot: 1,
    });

    const placingState = play(...placing(G));
    expect(Rules.moveTo(placingState, dwelling(G, 0), { kind: 'Hex', hex: 5 })).toEqual({
      $type: 'PlaceStartingDwelling',
      dwelling: dwelling(G, 0),
      hex: 5,
    });
  });
});
