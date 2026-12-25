import { describe, expect, it } from 'vitest';

import {
  DEFAULT_GAME_OPTIONS,
  Rules,
  addCost,
  createCost,
  createPiece,
  factionBuildingCost,
  landscapeCountsAs,
  landscapeHex,
  playerOf,
  withPlayer,
  type Faction,
  type GameState,
} from '..';
import { accept, build, decline, play, playFrom, solo, startWith } from './test-helpers';

// 더 IKM's revisions of the special landscapes (rules/landscapes-ikm). Each starts as
// landscape.test.ts does (one faction alone, Calculator, Free play, base map) and switches the game
// to IKM's set (ikm).
// Base map hexes: row 0 is 0 to 12 left to right (4 Desert, 5 Wasteland, 6 Plains, 7 Swamp,
// 9 Forest), each next to the ones beside it. Darklings or Alchemists on Swamp 7 and 17; Chaos
// Magicians on Wasteland 5; Fakirs on Desert 4 and 88.
describe('IkmLandscapeTests', () => {
  const Al: Faction = 'Alchemists';
  const Dk: Faction = 'Darklings';
  const CM: Faction = 'ChaosMagicians';
  const Fk: Faction = 'Fakirs';
  const Sw: Faction = 'Swarmlings';

  const ikm = (s: GameState): GameState => ({
    ...s,
    chosenOptions: { ...(s.chosenOptions ?? DEFAULT_GAME_OPTIONS), landscapeSet: 'Ikm' },
  });

  const rich = (s: GameState, f: Faction): GameState =>
    withPlayer(s, { ...playerOf(s, f), coins: 30, workers: 30 });

  // The faction's landscape put straight onto the hex.
  const landscape = (s: GameState, f: Faction, hex: number): GameState => {
    const map = s.map.slice();
    map[hex] = createPiece(f, 'Landscape', 0);
    return { ...s, map };
  };

  // ---------- Swarmlings ----------

  it("Fire 2 lowers only the first town of the Breeding Ground's city", () => {
    const s = play(...solo(Sw, 3, 10));
    expect([2, 3, 4].map((keys) => Rules.cityPowerNeeded(s, 6, keys))).toEqual([12, 18, 24]);
    expect([2, 3, 4].map((keys) => Rules.cityPowerNeeded(ikm(s), 6, keys))).toEqual([13, 20, 27]);
    expect([2, 3, 4].map((keys) => Rules.cityPowerNeeded(ikm(s), 7, keys))).toEqual([14, 21, 28]);
  });

  // ---------- Alchemists ----------

  it('the Gloomy Workshop offers two spade upgrades without a priest and no shipping', () => {
    let s = ikm(rich(play(...solo(Al, 7, 17)), Al)); // no stronghold needed
    s = playFrom(s, { $type: 'PlaceLandscape', player: Al, hex: 6 }); // Plains to Swamp
    expect(playerOf(s, Al).landscapeOffers).toBe(2 | 16); // Spades | SecondSpades

    const first = playFrom(s, { $type: 'UpgradeSpades', player: Al });
    expect(playerOf(first, Al).spadeUpgrades).toBe(playerOf(s, Al).spadeUpgrades + 1);
    expect(playerOf(first, Al).landscapeOffers).toBe(2); // Spades
    const second = playFrom(first, { $type: 'UpgradeSpades', player: Al });
    expect(playerOf(second, Al).spadeUpgrades).toBe(playerOf(s, Al).spadeUpgrades + 2);
    expect(playerOf(second, Al).landscapeOffers).toBe(0); // None
    expect(playerOf(second, Al).priestDebt).toBe(0);
  });

  // ---------- Darklings ----------

  it('priest spades score only by the Camp and the Camp is not a dwelling', () => {
    const official = landscape(rich(play(...solo(Dk, 7, 17)), Dk), Dk, 6);
    const ikmState = ikm(official);
    const gain = (s: GameState, hex: number): number =>
      playerOf(playFrom(s, { $type: 'TransformTerrain', player: Dk, hex, to: 'Swamp' }), Dk)
        .victoryPoints - playerOf(s, Dk).victoryPoints;

    expect(gain(ikmState, 5)).toBe(gain(official, 5)); // next to the Camp: 2 VP a priest as ever
    expect(gain(ikmState, 8)).toBeLessThan(gain(official, 8)); // away from it (next to their 7): none for the priests
    const noCamp = rich(play(...solo(Dk, 7, 17)), Dk);
    expect(gain(ikm(noCamp), 6)).toBeLessThan(gain(noCamp, 6)); // before the Camp is placed: none either
    const camp = createPiece(Dk, 'Landscape', 0);
    expect(landscapeCountsAs(official, camp)).toBe('Dwelling');
    expect(landscapeCountsAs(ikmState, camp)).toBe('Landscape');
  });

  // ---------- Chaos Magicians ----------

  it('the Chaos Portal is placed like any landscape and gives another action', () => {
    const s = ikm(rich(play(...solo(CM, 5)), CM));
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: CM, hex: 4 }); // Desert to Wasteland, next to their 5
    expect(landscapeHex(placed, CM)).toBe(4);
    expect(placed.actionTaken).toBe(false);
    expect(placed.actionsOwed).toBe(1);
    expect(Rules.upgradeCost(placed, 'Stronghold', CM, 5)).toEqual(
      addCost(factionBuildingCost(CM, 'Stronghold'), createCost(-1, -1)),
    );
    expect(Rules.upgradeCost(placed, 'Stronghold', CM, 7)).toEqual(
      factionBuildingCost(CM, 'Stronghold'),
    ); // not next to it
  });

  it('the Chaos Portal placed in a double action makes three actions', () => {
    const s = ikm(rich(play(...solo(CM, 5)), CM));
    const first = playFrom(
      { ...s, actionsOwed: 2 },
      { $type: 'PlaceLandscape', player: CM, hex: 4 },
    ); // as the double action's first
    expect(first.actionsOwed).toBe(2);
    expect(first.actionTaken).toBe(false);
    expect(first.portalActionAdded).toBe(true);
    const second = playFrom(
      { ...s, actionsOwed: 1 },
      { $type: 'PlaceLandscape', player: CM, hex: 4 },
    ); // as its second
    expect(second.actionsOwed).toBe(1);
    expect(second.actionTaken).toBe(false);
  });

  // ---------- Cultists ----------

  // The Cultists on Plains 6 and 107, the Witches on 9 and 60; the Cult Palace on 8, next to 9;
  // Witches to build on 21 (made Forest), next to their 9 and the Palace. The Witches' turn.
  const palaceGame = (useIkm: boolean): GameState => {
    let s = play(...startWith(['Cultists', 'Witches'], 6, 9, 60, 107));
    const hexTerrain = s.hexTerrain.slice();
    hexTerrain[21] = 'Forest';
    s = { ...landscape(s, 'Cultists', 8), hexTerrain, activePlayer: 'Witches' };
    return useIkm ? ikm(s) : s;
  };

  it('a build next to the Cult Palace brings the builder a step or a power', () => {
    const buildMove = build('Witches', 2, 21);
    expect(playFrom(palaceGame(false), buildMove).powerOffers).toHaveLength(0); // official: 1 free power, taken without asking
    const built = playFrom(palaceGame(true), buildMove);
    expect(built.powerOffers).toHaveLength(1);
    expect(built.powerOffers[0]!.player).toBe('Cultists'); // always asked
    const accepted = playFrom(built, accept('Cultists'));
    expect(playerOf(accepted, 'Witches').cultStepsOwed).toBe(
      playerOf(built, 'Witches').cultStepsOwed + 1,
    );
    const declined = playFrom(built, decline('Cultists'));
    expect(playerOf(declined, 'Witches').cultStepsOwed).toBe(
      playerOf(built, 'Witches').cultStepsOwed,
    );
    expect(playerOf(declined, 'Witches').power).not.toEqual(playerOf(built, 'Witches').power); // 1 power
  });

  // ---------- Fakirs ----------

  it('a carpet flight from the Flight School reaches one further and brings coins', () => {
    const official = landscape(rich(play(...solo(Fk, 4, 88)), Fk), Fk, 6);
    const ikmState = ikm(official);
    expect(Rules.reachOf(official, Fk, 9, true)).toBe('None'); // 3 from the school, 5 from their 4
    expect(Rules.reachOf(ikmState, Fk, 9, true)).toBe('Carpet');
    const flown = playFrom(ikmState, {
      $type: 'TransformTerrain',
      player: Fk,
      hex: 9,
      to: 'Desert',
    });
    expect(playerOf(flown, Fk).coins).toBe(playerOf(ikmState, Fk).coins + 2);
    const near = playFrom(official, {
      $type: 'TransformTerrain',
      player: Fk,
      hex: 8,
      to: 'Desert',
    }); // official: 2 coins every flight
    expect(playerOf(near, Fk).coins).toBe(playerOf(official, Fk).coins + 2);
  });
});
