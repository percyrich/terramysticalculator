import { describe, expect, it } from 'vitest';

import {
  CONFIG,
  DEFAULT_GAME_OPTIONS,
  LANDSCAPES_CONFIG,
  LandscapeOffer,
  Rules,
  TRACK_INDEX,
  createCost,
  createPiece,
  createPower,
  factionBuildingPower,
  factionKind,
  factionSpadeUpgradeCost,
  gainPower,
  layoutHexCount,
  playerBonusActions,
  playerColor,
  playerHome,
  playerOf,
  playerSpadesNeeded,
  powerTotal,
  spadesPending,
  withPlayer,
  type Faction,
  type GameState,
  type Move,
  type Terrain,
} from '..';
import {
  CHOOSE_CALCULATOR,
  CHOOSE_TM,
  G,
  W,
  accept,
  begin,
  build,
  charged,
  choosing,
  concat,
  decline,
  end,
  passAndEnd,
  passKeeping,
  passTileChoice,
  passTilesFor,
  placementOrder,
  play,
  playFrom,
  startAt,
  tilesChosen,
  upgradeTo,
} from './test-helpers';

// Fire & Ice's factions: choosing starting terrains, Ice, Volcano, and each faction's abilities.
// Starts used (base map; see map.test.ts for the neighbors):
//   Ice Maidens or Yetis on Swamp 7 and 101 (both become Ice), Giants on 5 and 112. Next to 7: 6 Plains, 8 Plains, 20 Desert.
//   Dragonlords or Acolytes on Lake 3 and 89 (both become Volcano), Witches on 9 and 60. Next to 3: 2 Forest (the
//   Witches' home), 4 Desert.
//   Riverwalkers on Plains 6 and 90 (both by rivers), Giants on 5 and 112. 7 Swamp is across river 19 from 6;
//   102 Mountain touches 90 by land only.
//   Shapeshifters on Mountain 99 and 1, Giants on 5 and 112. 111 Forest touches 99 and the Giants' 112.
describe('FireAndIceTests', () => {
  const IM: Faction = 'IceMaidens';
  const Ye: Faction = 'Yetis';
  const DL: Faction = 'Dragonlords';
  const Ac: Faction = 'Acolytes';
  const RW: Faction = 'Riverwalkers';
  const SS: Faction = 'Shapeshifters';
  const MAIDENS_FAVOR = 5; // Water +3 (one copy)

  // The game and its tiles (passTileChoice; one faction: Calculator), then the factions added in
  // turn order, each ice or variable faction choosing its starting terrain at once (the Ice
  // Maidens then taking MAIDENS_FAVOR), confirmed, then a volcano faction's terrain: the starting
  // VP are set next (Calculator: the starting dwellings). terrains: the starting terrains of the
  // factions that choose one, in turn order.
  const chosen = (turnOrder: readonly Faction[], ...terrains: readonly Terrain[]): Move[] => {
    const moves: Move[] = [
      ...(turnOrder.length === 1
        ? tilesChosen(CHOOSE_CALCULATOR)
        : tilesChosen(CHOOSE_TM, passTileChoice(turnOrder))),
    ];
    let terrainIdx = 0;
    const volcano: Move[] = [];
    for (const f of turnOrder) {
      moves.push({ $type: 'AddPlayer', faction: f });
      const kind = factionKind(f);
      if (kind === 'Ice' || kind === 'Variable') {
        moves.push({
          $type: 'ChooseStartingTerrain',
          player: f,
          terrain: terrains[terrainIdx++]!,
        });
        if (f === IM) {
          moves.push({ $type: 'TakeFavor', player: f, favor: MAIDENS_FAVOR });
        }
      } else if (kind === 'Volcano') {
        volcano.push({
          $type: 'ChooseStartingTerrain',
          player: f,
          terrain: terrains[terrainIdx++]!,
        });
      }
    }
    moves.push({ $type: 'ConfirmFactions' });
    moves.push(...volcano);
    return moves;
  };

  // As startWith: chosen, set up, starting dwellings on these hexes (placement order), pass tiles picked. Round 1.
  const started = (
    turnOrder: readonly Faction[],
    terrains: readonly Terrain[],
    ...hexes: readonly number[]
  ): Move[] => {
    const order = placementOrder(turnOrder);
    const placed = new Map<Faction, number>();
    const placements: Move[] = [];
    for (let i = 0; i < order.length; i++) {
      const f = order[i]!;
      const number = placed.get(f) ?? 0;
      placed.set(f, number + 1);
      placements.push(startAt(f, number, hexes[i]!));
    }
    const tiles = passTilesFor(turnOrder);
    const tilePicks: Move[] = [];
    for (let i = turnOrder.length - 1; i >= 0; i--) {
      tilePicks.push({ $type: 'PickPassTile', player: turnOrder[i]!, tile: tiles[i]! });
    }
    return concat(chosen(turnOrder, ...terrains), begin(...turnOrder), placements, tilePicks);
  };

  const iceStart = (ice: Faction): Move[] => started([ice, G], ['Swamp'], 7, 5, 112, 101);
  const volcanoStart = (volcano: Faction): Move[] => started([volcano, W], ['Lake'], 3, 9, 60, 89);
  const RIVERWALKERS_START: readonly Move[] = started([RW, G], ['Plains'], 6, 5, 112, 90);
  const SHAPESHIFTERS_START: readonly Move[] = started([SS, G], ['Mountain'], 99, 5, 112, 1);

  const built = (s: GameState, f: Faction): GameState =>
    withPlayer(s, { ...playerOf(s, f), strongholdBank: [null] });

  const refusal = (s: GameState, move: Move): string => {
    const result = Rules.apply(s, move);
    expect(result.issues).toHaveLength(1);
    return result.issues[0]!.message;
  };

  // ---------- Choosing factions and starting terrains ----------

  it('ice factions choose a starting terrain before anything else and take its color', () => {
    let s = playFrom(choosing(2), { $type: 'AddPlayer', faction: IM });
    expect(refusal(s, { $type: 'AddPlayer', faction: G })).toBe(
      'The Ice Maidens choose their starting terrain first.',
    );
    expect(refusal(s, { $type: 'ConfirmFactions' })).toBe(
      'The Ice Maidens choose their starting terrain first.',
    );
    expect(
      Rules.apply(s, { $type: 'ChooseStartingTerrain', player: IM, terrain: 'Ice' }).accepted,
    ).toBe(false); // a basic terrain

    s = playFrom(s, { $type: 'ChooseStartingTerrain', player: IM, terrain: 'Forest' });
    expect(playerOf(s, IM).startingTerrain).toBe('Forest');
    expect(playerHome(playerOf(s, IM))).toBeNull(); // a starting terrain is not a home terrain
    expect(playerColor(playerOf(s, IM))).toBe('White');
    expect(refusal(s, { $type: 'AddPlayer', faction: G })).toBe(
      'The Ice Maidens choose their favour first.',
    );

    s = playFrom(s, { $type: 'TakeFavor', player: IM, favor: MAIDENS_FAVOR });
    expect(refusal(s, { $type: 'AddPlayer', faction: W })).toBe(
      'The Ice Maidens have chosen Forest as their starting terrain: only one faction of each colour can play.',
    );
    expect(refusal(s, { $type: 'AddPlayer', faction: Ye })).toBe(
      'The Ice Maidens are already in the game: only one ice faction can play.',
    );
    expect(Rules.apply(s, { $type: 'AddPlayer', faction: G }).accepted).toBe(true);

    const taken = playFrom(
      choosing(2),
      { $type: 'AddPlayer', faction: W },
      { $type: 'AddPlayer', faction: Ye },
    );
    expect(refusal(taken, { $type: 'ChooseStartingTerrain', player: Ye, terrain: 'Forest' })).toBe(
      'Forest is the home terrain of the Witches: choose another.',
    );
  });

  it('the Ice Maidens take a favor with its steps and power at once', () => {
    const s = playFrom(
      choosing(2),
      { $type: 'AddPlayer', faction: IM },
      { $type: 'ChooseStartingTerrain', player: IM, terrain: 'Swamp' },
    );
    expect(playerOf(s, IM).favorsOwed).toBe(1);

    const taken = playFrom(s, { $type: 'TakeFavor', player: IM, favor: MAIDENS_FAVOR });
    expect(playerOf(taken, IM).trackSteps[TRACK_INDEX.Water]).toBe(4); // 1 + 3
    expect(playerOf(taken, IM).power).toEqual(createPower(5, 7, 0)); // past step 3: 1 power
    expect(taken.favorBank[MAIDENS_FAVOR]).toHaveLength(0);

    // Starting resources later add to that power, not replace it.
    const startedState = playFrom(
      taken,
      { $type: 'AddPlayer', faction: G },
      { $type: 'ConfirmFactions' },
    );
    expect(playerOf(startedState, IM).power).toEqual(createPower(5, 7, 0));
    expect(playerOf(startedState, IM).trackSteps[TRACK_INDEX.Water]).toBe(4);
  });

  it('a volcano faction chooses its terrain once every faction is chosen', () => {
    let s = playFrom(
      choosing(3),
      { $type: 'AddPlayer', faction: DL },
      { $type: 'AddPlayer', faction: W },
    );
    expect(refusal(s, { $type: 'ChooseStartingTerrain', player: DL, terrain: 'Lake' })).toBe(
      'The Dragonlords choose their starting terrain once every faction has been chosen.',
    );
    expect(refusal(s, { $type: 'AddPlayer', faction: Ac })).toBe(
      'The Dragonlords are already in the game: only one volcano faction can play.',
    );

    s = playFrom(s, { $type: 'AddPlayer', faction: G }, { $type: 'ConfirmFactions' });
    expect(s.phase).toBe('ChoosingSpecialTerrain');
    expect(Rules.lateTerrainChooser(s)).toBe(DL);
    expect(playerOf(s, W).coins).toBe(0); // starting resources once every terrain is chosen
    expect(refusal(s, { $type: 'ChooseStartingTerrain', player: DL, terrain: 'Forest' })).toBe(
      'Forest is the home terrain of the Witches: choose another.',
    );

    s = playFrom(s, { $type: 'ChooseStartingTerrain', player: DL, terrain: 'Lake' });
    expect(s.phase).toBe('SettingStartingVictoryPoints');
    expect(playerOf(s, W).coins).toBe(CONFIG.startingCoins);
    expect(playerColor(playerOf(s, DL))).toBe('Orange');
  });

  it('a volcano faction in a game set up in progress chooses no terrain', () => {
    const setup = { ...DEFAULT_GAME_OPTIONS, setUpInProgress: true };
    const s = playFrom(
      choosing(setup, 2),
      { $type: 'AddPlayer', faction: DL },
      { $type: 'AddPlayer', faction: W },
      { $type: 'ConfirmFactions' },
    );
    expect(s.phase).toBe('SettingUp'); // straight on: the map is set directly
    expect(playerOf(s, DL).startingTerrain).toBeNull();
  });

  it('starting dwellings go on the starting terrain and turn into Ice or Volcano', () => {
    const placingState = play(...concat(chosen([IM, G], 'Swamp'), begin(IM, G)));
    expect(refusal(placingState, startAt(IM, 0, 6))).toBe(
      "The Ice Maidens' starting dwellings must be placed on Swamp.",
    );

    const ice = play(...iceStart(IM));
    expect(ice.hexTerrain[7]).toBe('Ice');
    expect(ice.hexTerrain[101]).toBe('Ice');
    expect(ice.hexTerrain[5]).toBe('Wasteland');

    const volcano = play(...volcanoStart(DL));
    expect(volcano.hexTerrain[3]).toBe('Volcano');
    expect(volcano.hexTerrain[89]).toBe('Volcano');
  });

  // ---------- Ice ----------

  it("Ice takes the starting terrain's place on the wheel and never changes again", () => {
    const s = play(...iceStart(IM));
    const maidens = playerOf(s, IM);
    expect(playerSpadesNeeded(maidens, 'Swamp', 'Ice')).toBe(1); // the starting terrain itself
    expect(playerSpadesNeeded(maidens, 'Plains', 'Ice')).toBe(1);
    expect(playerSpadesNeeded(maidens, 'Desert', 'Ice')).toBe(2);
    expect(playerSpadesNeeded(maidens, 'Wasteland', 'Ice')).toBe(3);
    expect(playerSpadesNeeded(maidens, 'Ice', 'Plains')).toBeNull();
    expect(playerSpadesNeeded(playerOf(s, G), 'Plains', 'Ice')).toBeNull();
    expect(
      Rules.transformChoices(s, IM, 6).some((choice) => choice.to === 'Ice' && choice.spades === 1),
    ).toBe(true);

    const iced = playFrom(
      s,
      { $type: 'TransformTerrain', player: IM, hex: 6, to: 'Ice' },
      { $type: 'FinishSpades', player: IM },
      end(IM),
    );
    expect(iced.hexTerrain[6]).toBe('Ice');
    expect(refusal(iced, { $type: 'TransformTerrain', player: G, hex: 6, to: 'Wasteland' })).toBe(
      'Ice cannot be transformed.',
    );
  });

  it('the Ice Maidens stronghold scores their temples when they pass', () => {
    const s = play(...iceStart(IM));
    const map = s.map.slice();
    map[8] = createPiece(IM, 'Temple', 0);
    map[20] = createPiece(IM, 'Temple', 1);
    const temples: GameState = { ...s, map };
    const without = playFrom(temples, passKeeping(IM));
    const withSh = playFrom(built(temples, IM), passKeeping(IM));
    expect(playerOf(withSh, IM).victoryPoints).toBe(
      playerOf(without, IM).victoryPoints + 2 * CONFIG.iceMaidensVictoryPointsPerTemple,
    );
  });

  it('the Yetis pay one power less and with their stronghold take taken power actions', () => {
    const s = charged(play(...iceStart(Ye)));
    expect(Rules.powerActionCost(s, Ye, 1)).toBe(2);
    expect(Rules.powerActionCost(s, G, 1)).toBe(3);
    expect(
      playerOf(playFrom(s, { $type: 'TakePowerAction', player: Ye, action: 1 }), Ye).power.bowl3,
    ).toBe(10);

    const taken: GameState = { ...s, powerActionsTaken: [1] };
    expect(refusal(taken, { $type: 'TakePowerAction', player: Ye, action: 1 })).toBe(
      'That power action has already been taken this round.',
    );
    expect(
      Rules.apply(built(taken, Ye), { $type: 'TakePowerAction', player: Ye, action: 1 }).accepted,
    ).toBe(true);
  });

  it('the Yetis stronghold and sanctuary have a power value of four', () => {
    expect(factionBuildingPower(Ye, 'Stronghold')).toBe(4);
    expect(factionBuildingPower(Ye, 'Sanctuary')).toBe(4);
    expect(factionBuildingPower(Ye, 'Temple')).toBe(2);
    expect(factionBuildingPower(G, 'Stronghold')).toBe(3);
  });

  it.each(['IceMaidens', 'Yetis'] as const)(
    'ice faction %s upgrades spades for a worker and five coins plus a priest',
    (ice) => {
      expect(factionSpadeUpgradeCost(ice)).toEqual(createCost(5, 1));
    },
  );

  // ---------- Volcano ----------

  it('the Dragonlords remove power tokens for Volcano two for a home terrain', () => {
    const start = play(...volcanoStart(DL));
    const s = withPlayer(start, { ...playerOf(start, DL), power: createPower(1, 2, 3) });
    expect(Rules.volcanoPrice(s, DL, 4)).toBe(1); // Desert
    expect(Rules.volcanoPrice(s, DL, 2)).toBe(2); // Forest: the Witches' home

    const made = Rules.apply(s, { $type: 'TransformTerrain', player: DL, hex: 4, to: 'Volcano' });
    expect(made.accepted).toBe(true);
    expect(made.state.hexTerrain[4]).toBe('Volcano');
    expect(playerOf(made.state, DL).power).toEqual(createPower(0, 2, 3)); // lowest bowl first
    expect(
      playerOf(playFrom(s, { $type: 'TransformTerrain', player: DL, hex: 2, to: 'Volcano' }), DL)
        .power,
    ).toEqual(createPower(0, 1, 3));
    expect(refusal(s, { $type: 'TransformTerrain', player: DL, hex: 4, to: 'Plains' })).toBe(
      'The Dragonlords only ever make hexes Volcano.',
    );

    const builtState = playFrom(s, build(DL, 2, 4)); // made Volcano and built on in one move
    expect(builtState.map[4]?.owner).toBe(DL);
    expect(builtState.hexTerrain[4]).toBe('Volcano');

    const empty = withPlayer(s, { ...playerOf(s, DL), power: createPower(0, 0, 0) });
    expect(refusal(empty, { $type: 'TransformTerrain', player: DL, hex: 4, to: 'Volcano' })).toBe(
      'The Dragonlords need 1 power token to remove to make that hex Volcano.',
    );
  });

  it('the Dragonlords gain a token for a spade and a token per player for their stronghold', () => {
    const s = play(...volcanoStart(DL));
    const spade = playFrom(charged(s), { $type: 'TakePowerAction', player: DL, action: 4 });
    expect(playerOf(spade, DL).power).toEqual(createPower(5, 0, 8)); // 4 spent, then the spade's new token in bowl 1
    expect(playerOf(spade, DL).spadesOwed).toBe(0);
    expect(spadesPending(spade)).toBe(false);

    // A trading post on 3, upgraded to the stronghold: 2 players, 2 new tokens in bowl 1.
    const map = s.map.slice();
    map[3] = createPiece(DL, 'TradingPost', 0);
    const tpBank = playerOf(s, DL).tradingPostBank.slice();
    tpBank[0] = null;
    const withPost = withPlayer({ ...s, map }, { ...playerOf(s, DL), tradingPostBank: tpBank });
    const stronghold = playFrom(withPost, upgradeTo(DL, 'Stronghold', 0, 3));
    expect(playerOf(stronghold, DL).power.bowl1).toBe(playerOf(s, DL).power.bowl1 + 2);
  });

  it('the Acolytes pay steps from one track for Volcano', () => {
    const s = play(...volcanoStart(Ac));
    const made = playFrom(s, { $type: 'TransformTerrain', player: Ac, hex: 4, to: 'Volcano' });
    expect(made.hexTerrain[4]).toBe('Volcano');
    expect(playerOf(made, Ac).cultStepsToPay).toBe(3);
    expect(Rules.tracksThatCanPay(made, Ac, 3)).toEqual(['Fire', 'Water', 'Earth', 'Air']);
    expect(refusal(playFrom(made, { $type: 'FinishSpades', player: Ac }), end(Ac))).toBe(
      'The Acolytes must pay their cult steps first.',
    );

    const shortState = withPlayer(made, { ...playerOf(made, Ac), trackSteps: [2, 3, 3, 3] });
    expect(refusal(shortState, { $type: 'PayCultSteps', player: Ac, track: 'Fire' })).toBe(
      'The Acolytes have only 2 steps on Fire: 3 are owed, all from one track.',
    );

    const paid = playFrom(
      made,
      { $type: 'PayCultSteps', player: Ac, track: 'Fire' },
      { $type: 'FinishSpades', player: Ac },
    );
    expect(playerOf(paid, Ac).trackSteps[TRACK_INDEX.Fire]).toBe(0);
    expect(playerOf(paid, Ac).power).toEqual(playerOf(s, Ac).power); // going down gains and costs no power
    expect(Rules.apply(paid, end(Ac)).accepted).toBe(true);

    // The Witches' Forest needs 4 steps: no track has them.
    expect(refusal(s, { $type: 'TransformTerrain', player: Ac, hex: 2, to: 'Volcano' })).toBe(
      'The Acolytes need 4 steps on one track to pay to make that hex Volcano.',
    );
    expect(playerOf(playFrom(s, build(Ac, 2, 4)), Ac).cultStepsToPay).toBe(3); // building there owes them too
  });

  it('Acolytes leaving the top of a track get their key back', () => {
    const start = play(...volcanoStart(Ac));
    const top = withPlayer(start, { ...playerOf(start, Ac), trackSteps: [3, 10, 3, 3] });
    const back = playFrom(
      top,
      { $type: 'TransformTerrain', player: Ac, hex: 4, to: 'Volcano' },
      { $type: 'PayCultSteps', player: Ac, track: 'Water' },
    );
    expect(playerOf(back, Ac).trackSteps[TRACK_INDEX.Water]).toBe(7);
    expect(playerOf(back, Ac).keys).toBe(1);
  });

  it('the Acolytes take a step for a spade and priests go further with their stronghold', () => {
    const s = play(...volcanoStart(Ac));
    const spade = playFrom(charged(s), { $type: 'TakePowerAction', player: Ac, action: 4 });
    expect(playerOf(spade, Ac).cultStepsOwed).toBe(1);
    expect(spadesPending(spade)).toBe(false);
    expect(
      playerOf(playFrom(spade, { $type: 'TakeCultStep', player: Ac, track: 'Air' }), Ac).trackSteps[
        TRACK_INDEX.Air
      ],
    ).toBe(4);

    expect(Rules.priestSlotSteps(s, Ac, 0)).toBe(3);
    expect(Rules.priestSlotSteps(built(s, Ac), Ac, 0)).toBe(4);
    expect(Rules.priestSlotSteps(built(s, Ac), Ac, 4)).toBe(2);
    expect(Rules.priestSlotSteps(built(s, Ac), W, 0)).toBe(3);
  });

  // ---------- Riverwalkers ----------

  it('the Riverwalkers start with one priest the rest locking terrains and build by rivers', () => {
    const chosenState = playFrom(
      choosing(2),
      { $type: 'AddPlayer', faction: RW },
      { $type: 'ChooseStartingTerrain', player: RW, terrain: 'Plains' },
    );
    expect(playerOf(chosenState, RW).priestSupply).toHaveLength(1);
    expect(playerOf(chosenState, RW).wheelPriests).toHaveLength(6);
    expect(
      playerOf(chosenState, RW).wheelPriests.some((locked) => locked.terrain === 'Plains'),
    ).toBe(false);
    expect(playerColor(playerOf(chosenState, RW))).toBe('Brown');
    expect(refusal(chosenState, { $type: 'AddPlayer', faction: SS })).toBe(
      'The Riverwalkers are already in the game: only one variable faction can play.',
    );

    const placingState = play(...concat(chosen([RW, G], 'Plains'), begin(RW, G)));
    expect(refusal(placingState, startAt(RW, 0, 0))).toBe(
      'The Riverwalkers build only next to a river.',
    ); // Plains, no river beside it

    const s = play(...RIVERWALKERS_START);
    expect(Rules.reachOf(s, RW, 102, true)).toBe('None'); // touches 90 by land only
    expect(Rules.reachOf(s, RW, 7, true)).toBe('Shipping'); // across river 19
    expect(refusal(s, build(RW, 2, 7))).toBe(
      "The Riverwalkers can't transform terrain, and haven't unlocked Swamp (a priest still stands on it on their wheel).",
    );
    expect(Rules.transformChoices(s, RW, 7)).toHaveLength(0);
  });

  it('a priest gained by the Riverwalkers may unlock a terrain instead', () => {
    const s = play(...RIVERWALKERS_START);
    const gained = playFrom(charged(s), { $type: 'ConvertPowerToPriest', player: RW });
    expect(playerOf(gained, RW).priestChoicesOwed).toBe(1);
    expect(playerOf(gained, RW).priests).toHaveLength(0);
    expect(refusal(gained, build(RW, 2, 7))).toBe(
      'Waiting for the Riverwalkers to choose what to do with their priest.',
    );
    expect(Rules.unlockCost(gained, RW, 'Swamp')).toBe(1);
    expect(Rules.unlockCost(gained, RW, 'Wasteland')).toBe(2); // the Giants' home

    const unlocked = playFrom(gained, { $type: 'ChoosePriest', player: RW, unlock: 'Swamp' });
    expect(playerOf(unlocked, RW).coins).toBe(playerOf(gained, RW).coins - 1);
    expect(playerOf(unlocked, RW).wheelPriests).toHaveLength(5);
    expect(playerOf(unlocked, RW).priestSupply).toHaveLength(2);
    const builtState = playFrom(unlocked, build(RW, 2, 7));
    expect(builtState.map[7]?.owner).toBe(RW);
    expect(builtState.hexTerrain[7]).toBe('Swamp');

    expect(
      playerOf(playFrom(gained, { $type: 'ChoosePriest', player: RW, unlock: null }), RW).priests,
    ).toHaveLength(1);
    expect(
      Rules.apply(gained, { $type: 'ChoosePriest', player: RW, unlock: 'Plains' }).accepted,
    ).toBe(false); // not locked
  });

  it("the Riverwalkers lose spades and may skip their stronghold's bridges", () => {
    const s = play(...RIVERWALKERS_START);
    const spade = Rules.apply(charged(s), { $type: 'TakePowerAction', player: RW, action: 4 });
    expect(spade.accepted).toBe(true);
    expect(playerOf(spade.state, RW).spadesOwed).toBe(0);
    expect(
      spade.issues.some(
        (issue) => issue.message === "The Riverwalkers can't use spades, so the spade is lost.",
      ),
    ).toBe(true);

    let owed: GameState = { ...s, actionTaken: true };
    owed = withPlayer(owed, { ...playerOf(owed, RW), bridgesOwed: 2, bridgesOptional: true });
    expect(refusal(owed, end(RW))).toBe(
      'The Riverwalkers must place their bridges first (or skip them).',
    );
    expect(
      Rules.apply(withPlayer(owed, { ...playerOf(owed, RW), workers: 1 }), {
        $type: 'ConvertWorkerToCoin',
        player: RW,
      }).accepted,
    ).toBe(true); // a reward after the action
    expect(
      Rules.apply(playFrom(owed, { $type: 'SkipBridges', player: RW }), end(RW)).accepted,
    ).toBe(true);
    expect(
      refusal(withPlayer(owed, { ...playerOf(owed, RW), bridgesOwed: 1, bridgesOptional: false }), {
        $type: 'SkipBridges',
        player: RW,
      }),
    ).toBe('The Riverwalkers have no free bridges to skip.');
  });

  // ---------- Shapeshifters ----------

  it('the Shapeshifters may buy a token when an opponent takes their power', () => {
    const s = play(...SHAPESHIFTERS_START);
    expect(playerHome(playerOf(s, SS))).toBe('Mountain');
    expect(playerColor(playerOf(s, SS))).toBe('Gray');

    const offered = playFrom(s, build(SS, 2, 111));
    expect(offered.powerOffers).toHaveLength(1);
    expect(offered.powerOffers[0]!.player).toBe(G); // 1 power, still asked

    const token = playFrom(offered, accept(G));
    expect(playerOf(token, SS).tokenOfferOwed).toBe(true);
    expect(refusal(token, end(SS))).toBe(
      'The Shapeshifters must answer the power token offer first.',
    );
    const paid = playFrom(token, { $type: 'AnswerTokenOffer', player: SS, accept: true });
    expect(playerOf(paid, SS).power.bowl3).toBe(playerOf(token, SS).power.bowl3 + 1);
    expect(playerOf(paid, SS).victoryPoints).toBe(playerOf(token, SS).victoryPoints - 1);
    expect(Rules.apply(paid, end(SS)).accepted).toBe(true);

    const declined = playFrom(offered, decline(G));
    expect(playerOf(declined, SS).tokenOfferOwed).toBe(false);
    expect(playerOf(declined, SS).power).toEqual(gainPower(playerOf(offered, SS).power, 1));
  });

  it('the Shapeshifters stronghold moves their home for power or tokens', () => {
    const s = charged(built(play(...SHAPESHIFTERS_START), SS));
    expect(playerBonusActions(playerOf(s, SS))).toContainEqual({
      source: 'Stronghold',
      action: 'Shapeshift',
    });
    expect(Rules.shapeshiftTargets(s, SS)).toContain('Plains');
    expect(Rules.shapeshiftTargets(s, SS)).not.toContain('Wasteland');

    const moved = playFrom(s, {
      $type: 'BonusShapeshift',
      player: SS,
      source: 'Stronghold',
      to: 'Plains',
      payWithTokens: false,
    });
    expect(playerHome(playerOf(moved, SS))).toBe('Plains');
    expect(playerColor(playerOf(moved, SS))).toBe('Brown'); // their color follows their home
    expect(playerOf(moved, SS).power).toEqual(createPower(5, 0, 7));
    expect(
      playerOf(
        playFrom(s, {
          $type: 'BonusShapeshift',
          player: SS,
          source: 'Stronghold',
          to: 'Plains',
          payWithTokens: true,
        }),
        SS,
      ).power,
    ).toEqual(createPower(0, 0, 7));

    expect(
      refusal(s, {
        $type: 'BonusShapeshift',
        player: SS,
        source: 'Stronghold',
        to: 'Wasteland',
        payWithTokens: false,
      }),
    ).toBe("Wasteland is the Giants' home terrain.");
    expect(
      refusal(s, {
        $type: 'BonusShapeshift',
        player: SS,
        source: 'Stronghold',
        to: 'Mountain',
        payWithTokens: false,
      }),
    ).toBe("Mountain already is the Shapeshifters' home terrain.");
  });

  it('the Shapeshifters stronghold shapeshift is not once a round', () => {
    const s = charged(built(play(...SHAPESHIFTERS_START), SS));
    const moved = playFrom(s, {
      $type: 'BonusShapeshift',
      player: SS,
      source: 'Stronghold',
      to: 'Plains',
      payWithTokens: false,
    });
    expect(playerOf(moved, SS).bonusActionsUsed).not.toContainEqual({
      source: 'Stronghold',
      action: 'Shapeshift',
    });
    expect(
      refusal(moved, {
        $type: 'BonusShapeshift',
        player: SS,
        source: 'Stronghold',
        to: 'Forest',
        payWithTokens: false,
      }),
    ).toBe('The Shapeshifters have already taken their action this turn. Press End turn.'); // still the action
    const again = playFrom(
      moved,
      end(SS),
      passKeeping(G),
      end(G), // the Shapeshifters' turn again, same round
      {
        $type: 'BonusShapeshift',
        player: SS,
        source: 'Stronghold',
        to: 'Forest',
        payWithTokens: false,
      },
    );
    expect(playerHome(playerOf(again, SS))).toBe('Forest');
  });

  // ---------- Special landscapes (landscape.test.ts has the base game's) ----------

  const withLandscape = (s: GameState, f: Faction, hex: number): GameState => {
    const map = s.map.slice();
    map[hex] = createPiece(f, 'Landscape', 0);
    return { ...s, map };
  };

  const rich = (s: GameState, f: Faction): GameState =>
    withPlayer(s, { ...playerOf(s, f), coins: 30, workers: 30 });

  const ikm = (s: GameState): GameState => ({
    ...s,
    chosenOptions: { ...(s.chosenOptions ?? DEFAULT_GAME_OPTIONS), landscapeSet: 'Ikm' },
  });

  it('the Altar costs the Acolytes 3 steps anywhere and then going down gains power', () => {
    const s = play(...volcanoStart(Ac));
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: Ac, hex: 2 }); // the Witches' Forest: 4 steps as a plain Volcano
    expect(placed.map[2]).toEqual(createPiece(Ac, 'Landscape', 0));
    expect(placed.hexTerrain[2]).toBe('Volcano');
    expect(playerOf(placed, Ac).cultStepsToPay).toBe(LANDSCAPES_CONFIG.acolytesSteps);

    const paid = playFrom(placed, { $type: 'PayCultSteps', player: Ac, track: 'Fire' });
    expect(playerOf(paid, Ac).power).toEqual(playerOf(s, Ac).power); // paying for the Altar itself gains nothing

    const steps = playerOf(paid, Ac).trackSteps.slice();
    steps[TRACK_INDEX.Water] = 5;
    const owing = withPlayer(paid, { ...playerOf(paid, Ac), trackSteps: steps, cultStepsToPay: 3 });
    const result = Rules.apply(owing, { $type: 'PayCultSteps', player: Ac, track: 'Water' }); // 5 to 2: past 5 (2 power) and 3 (1 power)
    expect(result.accepted).toBe(true);
    const totalGained = result.events
      .filter((e) => e.kind === 'PowerGained')
      .reduce((sum, e) => sum + e.amount, 0);
    expect(totalGained).toBe(3);
  });

  it('the Altar on a hex just made Volcano costs only 3 steps', () => {
    let s = play(...volcanoStart(Ac));
    const steps = playerOf(s, Ac).trackSteps.slice();
    steps[TRACK_INDEX.Water] = 5;
    s = withPlayer(s, { ...playerOf(s, Ac), trackSteps: steps });
    const made = playFrom(s, { $type: 'TransformTerrain', player: Ac, hex: 2, to: 'Volcano' }); // the Witches' Forest: 4 steps
    expect(playerOf(made, Ac).cultStepsToPay).toBe(4);

    // Owed still: only 3 are paid, for the Altar.
    const owing = playFrom(made, { $type: 'PlaceLandscape', player: Ac, hex: 2 });
    expect(playerOf(owing, Ac).cultStepsToPay).toBe(LANDSCAPES_CONFIG.acolytesSteps);

    // Paid already: one comes back, with no power.
    const paid = playFrom(made, { $type: 'PayCultSteps', player: Ac, track: 'Water' });
    const placed = playFrom(paid, { $type: 'PlaceLandscape', player: Ac, hex: 2 });
    expect(playerOf(placed, Ac).trackSteps[TRACK_INDEX.Water]).toBe(
      playerOf(paid, Ac).trackSteps[TRACK_INDEX.Water]! + 1,
    );
    expect(playerOf(placed, Ac).power).toEqual(playerOf(paid, Ac).power);
    expect(placed.map[2]).toEqual(createPiece(Ac, 'Landscape', 0));
  });

  it('the Frozen Peak brings the Yetis 2 tokens in bowl 3', () => {
    const s = rich(play(...iceStart(Ye)), Ye);
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: Ye, hex: 6 }); // Plains into Ice: 1 spade
    expect(playerOf(placed, Ye).power.bowl3).toBe(
      playerOf(s, Ye).power.bowl3 + LANDSCAPES_CONFIG.yetisTokens,
    );
    expect(powerTotal(playerOf(placed, Ye).power)).toBe(
      powerTotal(playerOf(s, Ye).power) + LANDSCAPES_CONFIG.yetisTokens,
    );
  });

  it('the Lava Pond adds a Dragonlords token as every round begins', () => {
    const s = play(...volcanoStart(DL));
    const without = playFrom(s, ...passAndEnd(DL, W));
    const landscaped = playFrom(withLandscape(s, DL, 2), ...passAndEnd(DL, W));
    expect(landscaped.round).toBe(2);
    expect(powerTotal(playerOf(landscaped, DL).power)).toBe(
      powerTotal(playerOf(without, DL).power) + LANDSCAPES_CONFIG.dragonlordsTokensPerRound,
    );
  });

  it("IKM's Lava Pond adds a token when the Dragonlords pass with their sanctuary", () => {
    const start = play(...volcanoStart(DL));
    const s = ikm(start);
    const map = s.map.slice();
    map[89] = createPiece(DL, 'Sanctuary', 0);
    const sanctuary: GameState = { ...s, map };
    const without = playFrom(sanctuary, ...passAndEnd(DL, W));
    const landscaped = playFrom(withLandscape(sanctuary, DL, 2), ...passAndEnd(DL, W));
    expect(powerTotal(playerOf(landscaped, DL).power)).toBe(
      powerTotal(playerOf(without, DL).power) + LANDSCAPES_CONFIG.dragonlordsTokensPerRound,
    ); // once, on passing
    const noSanctuary = playFrom(withLandscape(s, DL, 2), ...passAndEnd(DL, W));
    expect(powerTotal(playerOf(noSanctuary, DL).power)).toBe(
      powerTotal(playerOf(playFrom(s, ...passAndEnd(DL, W)), DL).power),
    );
  });

  it('Winterfall gives the Ice Maidens a spade with every temple', () => {
    let s = rich(play(...iceStart(IM)), IM);
    const tpBank = playerOf(s, IM).tradingPostBank.slice();
    tpBank[0] = null;
    const map = s.map.slice();
    map[7] = createPiece(IM, 'TradingPost', 0);
    s = withLandscape(
      { ...withPlayer(s, { ...playerOf(s, IM), tradingPostBank: tpBank }), map },
      IM,
      6,
    );
    const temple = playFrom(s, upgradeTo(IM, 'Temple', 0, 7));
    expect(playerOf(temple, IM).spadesOwed).toBe(LANDSCAPES_CONFIG.iceMaidensSpadesPerTemple);
  });

  it("IKM's Winterfall spade goes next to the new temple or Winterfall", () => {
    let s = ikm(rich(play(...iceStart(IM)), IM));
    const tpBank = playerOf(s, IM).tradingPostBank.slice();
    tpBank[0] = null;
    const map = s.map.slice();
    map[7] = createPiece(IM, 'TradingPost', 0);
    map[10] = createPiece(IM, 'Dwelling', 7);
    s = withLandscape(
      { ...withPlayer(s, { ...playerOf(s, IM), tradingPostBank: tpBank }), map },
      IM,
      6,
    );
    const temple = playFrom(s, upgradeTo(IM, 'Temple', 0, 7));
    expect(playerOf(temple, IM).spadesOwed).toBe(LANDSCAPES_CONFIG.iceMaidensSpadesPerTemple);
    expect(refusal(temple, { $type: 'SpendSpades', player: IM, hex: 11, to: 'Ice' })).toBe(
      "Winterfall's spade goes on a hex next to the new temple or to Winterfall.",
    ); // next to their 10 only
    expect(
      Rules.apply(temple, { $type: 'SpendSpades', player: IM, hex: 8, to: 'Ice' }).accepted,
    ).toBe(true); // next to the temple
    expect(Rules.apply(temple, { $type: 'FinishSpades', player: IM }).accepted).toBe(true); // or given up
  });

  it("IKM's Altar turns a cult bonus spade into Volcano next to it", () => {
    const start = ikm(play(...volcanoStart(Ac)));
    let s: GameState = {
      ...withLandscape(start, Ac, 4),
      phase: 'RoundEndSpades',
      activePlayer: Ac,
    };
    s = withPlayer(s, { ...playerOf(s, Ac), cultStepsOwed: 1 });
    expect(refusal(s, { $type: 'AltarVolcano', player: Ac, hex: 7 })).toBe(
      'The hex must be directly next to the Altar of Sacrifice.',
    );
    const made = playFrom(s, { $type: 'AltarVolcano', player: Ac, hex: 5 }); // Wasteland next to the Altar on 4
    expect(made.hexTerrain[5]).toBe('Volcano');
    expect(playerOf(made, Ac).cultStepsOwed).toBe(0);
    expect(
      refusal(
        {
          ...s,
          chosenOptions: { ...(s.chosenOptions ?? DEFAULT_GAME_OPTIONS), landscapeSet: 'Official' },
        },
        { $type: 'AltarVolcano', player: Ac, hex: 5 },
      ),
    ).toBe(
      "Only the Acolytes, with 더 IKM's Altar of Sacrifice, make Volcano with a cult bonus spade.",
    );
  });

  it("IKM's Polestar moves the home to the hex's old terrain until the next pass", () => {
    const s = ikm(rich(play(...SHAPESHIFTERS_START), SS));
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: SS, hex: 2 }); // Forest into their Mountain, next to their 1
    expect(Rules.landscapeShapeshiftTargets(placed, SS)).toEqual(['Forest']);
    expect(playerOf(placed, SS).landscapeOffers).toBe(LandscapeOffer.Shapeshift);
    expect(
      Rules.apply(placed, { $type: 'LandscapeShapeshift', player: SS, to: 'Lake' }).accepted,
    ).toBe(false);
    const shifted = playFrom(placed, { $type: 'LandscapeShapeshift', player: SS, to: 'Forest' });
    expect(playerHome(playerOf(shifted, SS))).toBe('Forest');
    expect(playerOf(shifted, SS).polestarReturnHome).toBe('Mountain');
    const passed = playFrom(shifted, end(SS), passKeeping(G), end(G), passKeeping(SS));
    expect(playerHome(playerOf(passed, SS))).toBe('Mountain');

    // The hex was the Giants' Wasteland: the nearest free terrain instead (Mountain is their own home).
    const before: (Terrain | null)[] = Array.from({ length: layoutHexCount(s.layout) }, () => null);
    before[2] = 'Wasteland';
    const giants: GameState = { ...withLandscape(s, SS, 2), terrainBeforeChange: before };
    expect(Rules.landscapeShapeshiftTargets(giants, SS)).toEqual(['Desert']);
  });

  it('the Spectral Polestar moves the Shapeshifters home for free', () => {
    const s = rich(play(...SHAPESHIFTERS_START), SS);
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: SS, hex: 111 }); // Forest into their Mountain
    expect(playerOf(placed, SS).landscapeOffers).toBe(LandscapeOffer.Shapeshift);
    const moved = playFrom(placed, { $type: 'LandscapeShapeshift', player: SS, to: 'Lake' });
    expect(playerOf(moved, SS).shapeshifterHome).toBe('Lake');
    expect(playerOf(moved, SS).landscapeOffers).toBe(LandscapeOffer.None);
    expect(playerOf(moved, SS).power).toEqual(playerOf(placed, SS).power); // nothing paid
  });

  it('the Floating Palace goes on a river next to the Riverwalkers for a priest', () => {
    const s = play(...RIVERWALKERS_START);
    const placed = playFrom(s, { $type: 'PlaceLandscape', player: RW, hex: 19 }); // river 19 touches their 6
    expect(placed.map[19]).toEqual(createPiece(RW, 'Landscape', 0));
    expect(
      playerOf(s, RW).priests.length -
        playerOf(placed, RW).priests.length +
        playerOf(placed, RW).priestDebt -
        playerOf(s, RW).priestDebt,
    ).toBe(1);
  });
});
