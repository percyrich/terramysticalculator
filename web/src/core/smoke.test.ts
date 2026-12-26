import { describe, expect, it } from 'vitest';
import {
  addOffer,
  applyMove,
  areWheelNeighbors,
  colorOfTerrain,
  CONFIG,
  Cost,
  createGameOptions,
  createInitialState,
  createPiece,
  createPlayerState,
  customLayout,
  customShapeOf,
  describeFavor,
  describeKeyTile,
  describePassTile,
  describePowerAction,
  describeRoundTile,
  FACTION_LIST,
  FACTIONS,
  FAVOR_COUNT,
  GameState,
  hasOffer,
  ikmLandscapeText,
  Income,
  isFanFaction,
  KEY_TILE_COUNT,
  LandscapeOffer,
  layoutHexCount,
  layoutNeighbors,
  mapFromRows,
  mapRows,
  MAPS,
  MOVE_TYPES,
  moveFromWire,
  moveOk,
  moveOkWithIssues,
  moveRejected,
  moveToWire,
  nafgharLandscapeIdeas,
  officialLandscapeText,
  PASS_TILE_COUNT,
  playerBonusActions,
  playerCanBuildOn,
  playerIncome,
  playerSpadesNeeded,
  Power,
  POWER_ACTION_COUNT,
  removeOffer,
  rockCanCover,
  rockCanLift,
  ROUND_TILE_COUNT,
  spadesBetween,
  type Move,
} from '@core/index';

describe('core foundation smoke tests', () => {
  it('starts in ChoosingGame phase in Lenient mode matching C# GameState.Initial', () => {
    const state = createInitialState();
    expect(state).toBe(GameState.initial);
    expect(state.phase).toBe('ChoosingGame');
    expect(state.mode).toBe('Lenient');
    expect(state.round).toBe(0);
    expect(layoutHexCount(state.layout)).toBe(113);
    expect(state.map).toHaveLength(113);
    expect(state.passTileCoins).toHaveLength(PASS_TILE_COUNT);
    expect(state.favorBank).toHaveLength(FAVOR_COUNT);
    expect(state.keyBank).toHaveLength(KEY_TILE_COUNT);
    expect(state.priestZones).toHaveLength(CONFIG.trackCount);
  });

  it('applies valid moves immutably and refuses illegal moves without mutating state', () => {
    const state = createInitialState();
    const chosen = applyMove(state, { $type: 'ChooseGame', game: 'TerraMystica' });
    expect(chosen.accepted).toBe(true);
    expect(chosen.state.phase).toBe('ChoosingMap');
    expect(state.phase).toBe('ChoosingGame');

    const refused = applyMove(state, { $type: 'StartGame' });
    expect(refused.accepted).toBe(false);
    expect(refused.state).toBe(state);
    expect(refused.issues).toHaveLength(1);
    expect(refused.issues[0]?.severity).toBe('Error');
  });

  it('provides MoveResult helper constructors', () => {
    const state = createInitialState();
    const ok = moveOk(state, { kind: 'RoundStarted', round: 1 });
    expect(ok.accepted).toBe(true);
    expect(ok.events).toHaveLength(1);
    expect(ok.issues).toHaveLength(0);

    const warn = moveOkWithIssues(state, [], [{ severity: 'Warning', message: 'In debt' }]);
    expect(warn.accepted).toBe(true);

    const err = moveRejected(state, 'Bad move');
    expect(err.accepted).toBe(false);
    expect(err.issues[0]?.message).toBe('Bad move');
  });

  it('defines all 40 factions, tiles, and landscapes faithfully', () => {
    expect(FACTION_LIST).toHaveLength(40);
    expect(Object.keys(FACTIONS)).toHaveLength(40);
    expect(FACTION_LIST.filter((f) => !isFanFaction(f))).toHaveLength(20);
    expect(FACTION_LIST.filter(isFanFaction)).toHaveLength(20);
    expect(FACTIONS.TimeTravellers.name).toBe('Time Travellers');
    expect(FACTIONS.Swarmlings.startingCoins).toBe(20);
    expect(FACTIONS.Swarmlings.startingWorkers).toBe(8);
    expect(FACTIONS.Engineers.baseIncome).toEqual(Income.zero);

    expect(FAVOR_COUNT).toBe(12);
    expect(KEY_TILE_COUNT).toBe(8);
    expect(PASS_TILE_COUNT).toBe(10);
    expect(ROUND_TILE_COUNT).toBe(9);
    expect(POWER_ACTION_COUNT).toBe(6);

    expect(describeFavor(0)).toContain('Fire +1');
    expect(describeKeyTile(0)).toContain('9 VP, 1 key');
    expect(describePassTile(1)).toContain('1 free spade');
    expect(describePowerAction(5)).toBe('6 power: 2 spades');
    expect(describeRoundTile(4)).toContain('Spade: +2 VP');

    expect(officialLandscapeText('Auren')?.name).toBe('Tree of Serenity');
    expect(ikmLandscapeText('Witches')?.prerequisite).toBe('None');
    expect(nafgharLandscapeIdeas('Treasurers')).toHaveLength(4);
    expect(nafgharLandscapeIdeas('KingdomOfEmber')).toHaveLength(0);
  });

  it('computes terrain wheel distances, colors, and map geometry accurately', () => {
    expect(spadesBetween('Wasteland', 'Mountain')).toBe(1);
    expect(spadesBetween('Wasteland', 'Swamp')).toBe(3);
    expect(spadesBetween('Wasteland', 'River')).toBeNull();
    expect(areWheelNeighbors('Wasteland', 'Mountain')).toBe(true);
    expect(areWheelNeighbors('Wasteland', 'Plains')).toBe(false);
    expect(colorOfTerrain('Mountain')).toBe('Gray');
    expect(colorOfTerrain('Ice')).toBe('White');
    expect(colorOfTerrain('Volcano')).toBe('Orange');

    expect(layoutHexCount(MAPS.base.layout)).toBe(113);
    expect(layoutHexCount(MAPS.originalV2.layout)).toBe(113);
    expect(layoutHexCount(MAPS.fireAndIce.layout)).toBe(112);
    expect(layoutHexCount(MAPS.fjords.layout)).toBe(113);
    expect(layoutHexCount(MAPS.lakes.layout)).toBe(112);
    expect(layoutHexCount(MAPS.archipelago.layout)).toBe(113);

    expect(layoutNeighbors(MAPS.base.layout, 0)).toEqual([1, 13]);
    expect(layoutNeighbors(MAPS.base.layout, 13)).toEqual([14, 0, 1, 25, 26]);
    expect(customShapeOf(customLayout('FourteenTop'))).toBe('FourteenTop');
    expect(mapFromRows(mapRows(MAPS.base.layout, MAPS.base.hexTerrain))).toEqual(MAPS.base);
  });

  it('implements immutable Power, Cost, Income, LandscapeOffer, and PlayerState helpers', () => {
    const start = Power.of(5, 7, 0);
    const gained = Power.gainWithMoved(start, 6);
    expect(gained.moved).toBe(6);
    expect(gained.power).toEqual(Power.of(0, 11, 1));
    expect(Power.burnsFor(gained.power, 4, false)).toBe(3);
    expect(Power.burnsFor(gained.power, 4, true)).toBe(2);
    expect(Power.spend(Power.burnTimes(gained.power, 3, false), 4)).toEqual(Power.of(4, 5, 0));
    expect(Power.removeTokens(Power.of(1, 2, 3), 4)).toEqual(Power.of(0, 0, 2));
    expect(Power.tokenBowls(Power.of(1, 2, 1))).toEqual([3, 2, 2, 1]);

    expect(Cost.format(Cost.add(Cost.of(2, 1), Cost.of(1, 0, 1)))).toBe(
      '3 coins, 1 worker, 1 priest',
    );
    expect(Income.format(Income.zero)).toBe('nothing');

    let offers: LandscapeOffer = LandscapeOffer.None;
    offers = addOffer(offers, LandscapeOffer.Shipping);
    offers = addOffer(offers, LandscapeOffer.CovenantFavor);
    expect(hasOffer(offers, LandscapeOffer.Shipping)).toBe(true);
    expect(hasOffer(offers, LandscapeOffer.CovenantFavor)).toBe(true);
    expect(hasOffer(offers, LandscapeOffer.Portal)).toBe(false);
    offers = removeOffer(offers, LandscapeOffer.Shipping);
    expect(hasOffer(offers, LandscapeOffer.Shipping)).toBe(false);

    const auren = createPlayerState('Auren');
    expect(playerIncome(auren)).toEqual(Income.of(0, 1, 0, 0));
    expect(playerBonusActions(auren)).toEqual([]);

    const giants = createPlayerState('Giants');
    expect(playerSpadesNeeded(giants, 'Forest', 'Wasteland')).toBe(2);

    const geologists = {
      ...createPlayerState('Geologists'),
      startingTerrain: 'Wasteland' as const,
      rocks: ['Wasteland' as const],
    };
    expect(rockCanCover(geologists, 'Desert')).toBe(true);
    expect(rockCanCover(geologists, 'Mountain')).toBe(true);
    expect(rockCanCover(geologists, 'Lake')).toBe(false);
    expect(rockCanLift(geologists, 'Wasteland')).toBe(true);
    expect(playerCanBuildOn(geologists, 'Desert')).toBe(true);
  });

  it('round-trips American TS moves <-> British C# .tmcalc wire format losslessly', () => {
    expect(MOVE_TYPES).toHaveLength(129);

    const cases: { ts: Move; expectedWire: Record<string, unknown> }[] = [
      {
        ts: { $type: 'TakeFavor', player: 'Auren', favor: 4 },
        expectedWire: { $type: 'TakeFavour', Player: 'Auren', Favour: 4 },
      },
      {
        ts: { $type: 'EditFavor', player: 'Cultists', favor: 1, take: true },
        expectedWire: { $type: 'EditFavour', Player: 'Cultists', Favour: 1, Take: true },
      },
      {
        ts: {
          $type: 'BonusSwapFavor',
          player: 'Conspirators',
          source: 'Stronghold',
          returnFavor: 0,
          takeFavor: 3,
        },
        expectedWire: {
          $type: 'BonusSwapFavour',
          Player: 'Conspirators',
          Source: 'Stronghold',
          Return: 0,
          Take: 3,
        },
      },
      {
        ts: { $type: 'BonusCultStep', player: 'Auren', source: 'Favor', track: 'Water' },
        expectedWire: {
          $type: 'BonusCultStep',
          Player: 'Auren',
          Source: 'Favour',
          Track: 'Water',
        },
      },
      {
        ts: {
          $type: 'ToggleBonusAction',
          player: 'Conspirators',
          bonus: { source: 'Stronghold', action: 'SwapFavor' },
        },
        expectedWire: {
          $type: 'ToggleBonusAction',
          Player: 'Conspirators',
          Bonus: { Source: 'Stronghold', Action: 'SwapFavour' },
        },
      },
      {
        ts: {
          $type: 'BuildDwelling',
          dwelling: createPiece('Giants', 'Dwelling', 0),
          hex: 42,
        },
        expectedWire: {
          $type: 'BuildDwelling',
          Dwelling: { Owner: 'Giants', Kind: 'Dwelling', Number: 0 },
          Hex: 42,
        },
      },
      {
        ts: {
          $type: 'ChooseGame',
          game: 'TerraMystica',
          options: createGameOptions({ fanFactions: true, landscapeSet: 'Ikm' }),
        },
        expectedWire: {
          $type: 'ChooseGame',
          Game: 'TerraMystica',
          Options: {
            VariableTurnOrder: true,
            MiniExpansion: true,
            FireAndIce: true,
            FinalScoring: null,
            StartingMode: 'Lenient',
            SetUpInProgress: false,
            Calculator: false,
            Landscapes: true,
            FanFactions: true,
            CalculatorStrict: false,
            LandscapeSet: 'Ikm',
            FanFactionLandscapes: false,
          },
        },
      },
    ];

    for (const { ts, expectedWire } of cases) {
      const wire = moveToWire(ts);
      expect(wire).toEqual(expectedWire);
      expect(moveFromWire(wire)).toEqual(ts);
    }
  });
});
