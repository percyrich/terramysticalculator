import { describe, expect, it } from 'vitest';

import {
  DEFAULT_GAME_OPTIONS,
  FACTION_LIST,
  GameLog,
  INITIAL_GAME_STATE,
  LANDSCAPE_TEXT_NONE,
  Rules,
  hasLandscapeInGame,
  ikmLandscapeText,
  isFanFaction,
  isTwoSidedIdea,
  isTwoSidedLandscape,
  landscapeIdeaText,
  landscapeName,
  landscapeOptionsNote,
  landscapePrerequisite,
  landscapeText,
  nafgharLandscapeIdeas,
  officialLandscapeName,
  officialLandscapeText,
  playerOf,
  withPlayer,
  type Faction,
  type GameOptions,
  type GameState,
  type Move,
} from '..';
import { choosing, play, playFrom, solo } from './test-helpers';

// The landscape sets (landscape-sets, rules/landscape-sets): choosing them with the game, a fan
// faction's choice of landscape as it joins, two-sided landscapes, IKM's missing prerequisites,
// names, words and the log.
// Base map hexes: Witches on Forest 9 and 60, Lake 10 next to 9; Time Travellers on Plains 16 and
// 107, Desert 4 next to 16.
describe('LandscapeSetTests', () => {
  const W: Faction = 'Witches';
  const Au: Faction = 'Auren';
  const Tr: Faction = 'Treasurers';
  const Av: Faction = 'Archivists';
  const TT: Faction = 'TimeTravellers';
  const Fw: Faction = 'Firewalkers';

  const NAFGHAR: GameOptions = {
    ...DEFAULT_GAME_OPTIONS,
    fanFactions: true,
    fanFactionLandscapes: true,
  };

  const rich = (s: GameState, f: Faction): GameState =>
    withPlayer(s, { ...playerOf(s, f), coins: 30, workers: 30 });

  const refusal = (s: GameState, move: Move): string => {
    const result = Rules.apply(s, move);
    expect(result.issues).toHaveLength(1);
    return result.issues[0]!.message;
  };

  // solo (test-helpers) in Calculator with these options, the faction joining with this landscape idea.
  const soloWith = (options: GameOptions, f: Faction, idea: number, ...hexes: number[]): Move[] => {
    const moves = solo(f, ...hexes);
    moves[0] = {
      $type: 'ChooseGame',
      game: 'TerraMystica',
      options: { ...options, calculator: true },
    };
    const join = moves.findIndex((move) => move.$type === 'AddPlayer');
    moves[join] = { $type: 'AddPlayer', faction: f, landscapeIdea: idea };
    return moves;
  };

  // ---------- Choosing the sets ----------

  it('the fan factions and the special landscapes can be played together', () => {
    expect(
      Rules.apply(INITIAL_GAME_STATE, {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: { ...DEFAULT_GAME_OPTIONS, fanFactions: true },
      }).accepted,
    ).toBe(true);
    expect(
      Rules.apply(INITIAL_GAME_STATE, {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: NAFGHAR,
      }).accepted,
    ).toBe(true);
    expect(
      refusal(INITIAL_GAME_STATE, {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: { ...NAFGHAR, landscapes: false },
      }),
    ).toBe("Nafghar's landscapes need both the fan factions and the special landscapes.");
    expect(
      refusal(INITIAL_GAME_STATE, {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: { ...NAFGHAR, fanFactions: false },
      }),
    ).toBe("Nafghar's landscapes need both the fan factions and the special landscapes.");
  });

  it('the log names the sets chosen', () => {
    const options: GameOptions = { ...NAFGHAR, landscapeSet: 'Ikm' };
    const move: Move = { $type: 'ChooseGame', game: 'TerraMystica', options };
    const result = Rules.apply(INITIAL_GAME_STATE, move);
    expect(GameLog.describeMove(INITIAL_GAME_STATE, move, result.events, result.state)).toContain(
      'special landscapes (더 IKM revisions, Nafghar)',
    );
    expect(landscapeOptionsNote(DEFAULT_GAME_OPTIONS)).toBe(''); // the official set alone: as before
  });

  // ---------- A fan faction's choice ----------

  it('a fan faction with a choice picks one of its landscapes as it joins', () => {
    const s = choosing(NAFGHAR, 2);
    expect(refusal(s, { $type: 'AddPlayer', faction: Tr })).toBe(
      'The Treasurers must choose one of their 4 landscapes as they join.',
    );
    expect(refusal(s, { $type: 'AddPlayer', faction: Tr, landscapeIdea: 5 })).toBe(
      'The Treasurers must choose one of their 4 landscapes as they join.',
    );
    const move: Move = { $type: 'AddPlayer', faction: Tr, landscapeIdea: 4 };
    const result = Rules.apply(s, move);
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, Tr).landscapeIdea).toBe(4);
    expect(landscapeName(result.state, Tr)).toBe('Emergency Department / Mint');
    expect(isTwoSidedLandscape(result.state, Tr)).toBe(true);
    expect(
      GameLog.describeMove(s, move, result.events, result.state).endsWith(
        '(landscape: Emergency Department / Mint)',
      ),
    ).toBe(true);
  });

  it('a fan faction with one landscape gets it without choosing', () => {
    const s = choosing(NAFGHAR, 2);
    const joined = playFrom(s, { $type: 'AddPlayer', faction: Av });
    expect(playerOf(joined, Av).landscapeIdea).toBe(1);
    expect(landscapeName(joined, Av)).toBe('Esoteric Vault');
    expect(refusal(s, { $type: 'AddPlayer', faction: Av, landscapeIdea: 1 })).toBe(
      'The Archivists have no landscape to choose in this game.',
    );
  });

  it('without Nafghar or an idea of his a fan faction has no landscape', () => {
    const without = playFrom(choosing({ ...DEFAULT_GAME_OPTIONS, fanFactions: true }, 2), {
      $type: 'AddPlayer',
      faction: Tr,
    });
    expect(hasLandscapeInGame(without, Tr)).toBe(false);
    expect(playerOf(without, Tr).landscapeIdea).toBe(0);
    expect(landscapeText(without, Tr)).toBeNull();

    const firewalkers = playFrom(choosing(NAFGHAR, 2), { $type: 'AddPlayer', faction: Fw }); // Nafghar gave them none
    expect(hasLandscapeInGame(firewalkers, Fw)).toBe(false);
    expect(refusal(firewalkers, { $type: 'PlaceLandscape', player: Fw, hex: 0 })).toBe(
      'The Firewalkers have no special landscape in this game.',
    );
  });

  it('a base faction chooses no landscape', () => {
    expect(
      refusal(choosing(NAFGHAR, 2), { $type: 'AddPlayer', faction: Au, landscapeIdea: 1 }),
    ).toBe('The Auren have no landscape to choose in this game.');
  });

  // ---------- Sides ----------

  it('a two-sided landscape is placed with either side up', () => {
    const s = rich(play(...soloWith(NAFGHAR, TT, 1, 16, 107)), TT);
    const move: Move = { $type: 'PlaceLandscape', player: TT, hex: 4, side: 'B' };
    const result = Rules.apply(s, move);
    expect(result.accepted).toBe(true);
    expect(playerOf(result.state, TT).landscapeSide).toBe('B');
    expect(
      GameLog.describeMove(s, move, result.events, result.state).startsWith(
        'Time Travellers place their Perpetual Hourglass (side B, Sad times) at ',
      ),
    ).toBe(true);
    expect(landscapeText(result.state, TT, 'B')!.side).toBe('B, Sad times');
    expect(
      landscapeText(result.state, TT, 'B')!.effect.startsWith(
        'Every time the Time Travellers build or upgrade',
      ),
    ).toBe(true);
  });

  it('a one-sided landscape has no side B', () => {
    const s = rich(play(...solo(Au, 9, 60)), Au);
    expect(refusal(s, { $type: 'PlaceLandscape', player: Au, hex: 10, side: 'B' })).toBe(
      "The Auren' Tree of Serenity has only one side.",
    );
  });

  // ---------- IKM ----------

  it("IKM's landscapes have no prerequisites", () => {
    const s = rich(play(...solo(W, 9, 60)), W);
    expect(Rules.apply(s, { $type: 'PlaceLandscape', player: W, hex: 10 }).accepted).toBe(false); // official: 2 temples first
    const ikm: GameState = {
      ...s,
      chosenOptions: { ...(s.chosenOptions ?? DEFAULT_GAME_OPTIONS), landscapeSet: 'Ikm' },
    };
    expect(landscapePrerequisite(ikm, W)).toBeNull();
    expect(Rules.apply(ikm, { $type: 'PlaceLandscape', player: W, hex: 10 }).accepted).toBe(true);
    expect(landscapeText(ikm, W)!.prerequisite).toBe(LANDSCAPE_TEXT_NONE);
    expect(landscapeText(ikm, W)!.effect).toBe(officialLandscapeText(W)!.effect); // the Witches' effect unchanged
    expect(ikmLandscapeText('Darklings')!.effect.startsWith('The Darklings gain 2 VP')).toBe(true);
  });

  // ---------- Words ----------

  it('every idea has its words and two-sided ones both sides', () => {
    for (const faction of FACTION_LIST.filter(isFanFaction)) {
      for (const idea of nafgharLandscapeIdeas(faction)) {
        expect(idea.name.trim()).not.toBe('');
        expect(idea.effect.trim()).not.toBe('');
        expect(isTwoSidedIdea(idea)).toBe(idea.sideA !== null && idea.sideB !== null);
      }
    }
    expect(nafgharLandscapeIdeas('KingdomOfEmber')).toHaveLength(0);
    expect(nafgharLandscapeIdeas(Tr)).toHaveLength(4);
    expect(landscapeIdeaText(nafgharLandscapeIdeas('DynionGeifr')[0]!).power).toBe('2');
    for (const faction of FACTION_LIST.filter((f) => !isFanFaction(f))) {
      expect(ikmLandscapeText(faction)!.name).toBe(officialLandscapeName(faction));
    }
  });
});
