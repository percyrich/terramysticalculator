import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  FACTIONS,
  FACTION_LIST,
  PLAYER_COLORS,
  Rules,
  TERRAIN_WHEEL,
  createPlayerState,
  createPower,
  factionName,
  isFanFaction,
  playerOf,
  type Faction,
} from '../index';
import {
  G,
  M,
  W,
  WITCHES_START_A,
  WITCHES_START_B,
  choosing,
  concat,
  placing,
  play,
  playFrom,
  solo,
  startAt,
} from './test-helpers';

// The factions: what is printed on their boards, and how they start (Fire & Ice's: fire-and-ice.test.ts).
describe('FactionSetupTests', () => {
  const CM: Faction = 'ChaosMagicians';
  const N: Faction = 'Nomads';

  it('Two_base_factions_share_each_basic_terrain_and_its_colour', () => {
    expect(FACTION_LIST.length).toBe(40);
    for (const fan of [false, true]) {
      // the published factions, then the fan factions: the same shape
      const set = FACTION_LIST.filter((f) => isFanFaction(f) === fan).map((f) => FACTIONS[f]);
      expect(set.length).toBe(20);
      expect(set.filter((faction) => faction.kind === 'Base').length).toBe(14);
      expect(set.filter((faction) => faction.kind === 'Ice').length).toBe(2);
      expect(set.filter((faction) => faction.kind === 'Volcano').length).toBe(2);
      expect(set.filter((faction) => faction.kind === 'Variable').length).toBe(2);
      for (const terrain of TERRAIN_WHEEL) {
        const factions = set.filter(
          (faction) => faction.kind === 'Base' && faction.home === terrain,
        );
        expect(factions.length).toBe(2);
        for (const faction of factions) {
          expect(PLAYER_COLORS.indexOf(faction.color)).toBe(TERRAIN_WHEEL.indexOf(terrain));
        }
      }
    }
  });

  it('Factions_have_names_for_messages', () => {
    expect(factionName(CM)).toBe('Chaos Magicians');
    const s = playFrom(choosing(2), { $type: 'AddPlayer', faction: CM });
    const dup = Rules.apply(s, { $type: 'AddPlayer', faction: CM });
    expect(dup.issues).toHaveLength(1);
    expect(dup.issues[0]!.message).toBe('The Chaos Magicians are already in the game.');
  });

  it('At_most_five_factions_can_play', () => {
    const five = playFrom(
      choosing(5),
      { $type: 'AddPlayer', faction: G },
      { $type: 'AddPlayer', faction: W },
      { $type: 'AddPlayer', faction: M },
      { $type: 'AddPlayer', faction: N },
      { $type: 'AddPlayer', faction: 'Halflings' },
    );
    expect(five.players.length).toBe(5);
    const sixth = Rules.apply(five, { $type: 'AddPlayer', faction: 'Alchemists' });
    expect(sixth.issues).toHaveLength(1);
    expect(sixth.issues[0]!.message).toBe(
      'The pass tiles make this a 5-faction game, and all 5 are chosen.',
    );
    expect(Rules.mostPassTiles).toBe(CONFIG.maxPlayers + CONFIG.extraPassTiles); // no more pass tiles than that
  });

  it('Only_one_faction_of_each_colour_can_play', () => {
    const s = playFrom(choosing(2), { $type: 'AddPlayer', faction: G });
    const dup = Rules.apply(s, { $type: 'AddPlayer', faction: CM });
    expect(dup.issues).toHaveLength(1);
    expect(dup.issues[0]!.message).toBe(
      'The Giants already have Wasteland as their home terrain: only one faction of each colour can play.',
    );
    expect(Rules.apply(choosing(2), { $type: 'AddPlayer', faction: CM }).accepted).toBe(true);
  });

  it.each<[Faction, number, number, number]>([
    ['Auren', 15, 3, 0],
    ['ChaosMagicians', 15, 4, 0],
    ['Nomads', 15, 2, 0],
    ['Darklings', 15, 1, 1],
    ['Swarmlings', 20, 8, 0],
    ['Engineers', 10, 2, 0],
  ])('Starting_resources_vary_by_faction (%s, %i, %i, %i)', (faction, coins, workers, priests) => {
    const s = play(...placing(faction));
    expect(playerOf(s, faction).coins).toBe(coins);
    expect(playerOf(s, faction).workers).toBe(workers);
    expect(playerOf(s, faction).priests.length).toBe(priests);
    expect(playerOf(s, faction).victoryPoints).toBe(20);
  });

  it.each<[Faction, number, number, readonly number[]]>([
    ['Auren', 5, 7, [0, 1, 0, 1]],
    ['Witches', 5, 7, [0, 0, 0, 2]],
    ['Giants', 5, 7, [1, 0, 0, 1]],
    ['ChaosMagicians', 5, 7, [2, 0, 0, 0]],
    ['Nomads', 5, 7, [1, 0, 1, 0]],
    ['Fakirs', 7, 5, [1, 0, 0, 1]],
    ['Halflings', 3, 9, [0, 0, 1, 1]],
    ['Cultists', 5, 7, [1, 0, 1, 0]],
    ['Alchemists', 5, 7, [1, 1, 0, 0]],
    ['Darklings', 5, 7, [0, 1, 1, 0]],
    ['Mermaids', 3, 9, [0, 2, 0, 0]],
    ['Swarmlings', 3, 9, [1, 1, 1, 1]],
    ['Dwarves', 5, 7, [0, 0, 2, 0]],
    ['Engineers', 3, 9, [0, 0, 0, 0]],
    ['IceMaidens', 6, 6, [0, 1, 0, 1]],
    ['Yetis', 0, 12, [0, 0, 1, 1]],
    ['Dragonlords', 4, 4, [2, 0, 0, 0]],
    ['Acolytes', 6, 6, [3, 3, 3, 3]],
    ['Riverwalkers', 10, 2, [1, 0, 0, 1]],
    ['Shapeshifters', 4, 4, [1, 1, 0, 0]],
  ])('Starting_power_and_tracks_vary_by_faction (%s)', (faction, bowl1, bowl2, steps) => {
    const player = createPlayerState(faction);
    expect(player.power).toEqual(createPower(bowl1, bowl2, 0));
    expect(player.trackSteps).toEqual(steps);
  });

  // ---------- Starting dwellings ----------

  it('The_Nomads_place_a_third_dwelling_and_the_Chaos_Magicians_theirs_last', () => {
    const s = play(...placing(CM, W, N));
    expect(s.placementQueue).toEqual([W, N, N, W, N, CM]);
    expect(s.activePlayer).toBe(W);
  });

  it('After_the_last_starting_dwelling_pass_tiles_are_picked_in_reverse_turn_order', () => {
    const placed = play(
      ...concat(placing(CM, W, N), [
        startAt(W, 0, WITCHES_START_A),
        startAt(N, 0, 4),
        startAt(N, 1, 88),
        startAt(W, 1, WITCHES_START_B),
        startAt(N, 2, 106),
        startAt(CM, 0, 5),
      ]),
    );

    expect(placed.phase).toBe('PickingPassTiles');
    expect(placed.placementQueue).toEqual([N, W, CM]);
    expect(playerOf(placed, N).dwellingBank.filter((slot) => slot !== null).length).toBe(5);
    expect(playerOf(placed, CM).dwellingBank.filter((slot) => slot !== null).length).toBe(7);
  });

  it('A_solo_Chaos_Magician_places_one_dwelling', () => {
    const s = play(...solo(CM, 5));
    expect(s.round).toBe(1);
    expect(s.map[5]?.owner).toBe(CM);
    expect(playerOf(s, CM).workers).toBe(6); // 4 starting + 1 base + 1 under the emptied slot
  });

  it('Solo_Nomads_place_three', () => {
    const s = play(...solo(N, 4, 88, 106));
    expect(s.round).toBe(1);
    expect(playerOf(s, N).workers).toBe(6); // 2 starting + 1 base + 3
  });
});
