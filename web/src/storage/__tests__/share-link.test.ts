import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertGameJson } from '@convert/index';
import {
  createGameOptions,
  createInitialState,
  createPiece,
  History,
  MOVE_TYPES,
  type HistoryData,
  type Move,
} from '@core/index';
import {
  buildShareUrl,
  decodeShareHash,
  encodeShareHash,
  hasAlternateBranches,
  SHARE_FORMAT_VERSION,
  SHARE_HASH_PREFIX,
} from '../share-link';

function buildSetupHistory(): History {
  const history = new History(createInitialState());
  const setupMoves: Move[] = [
    {
      $type: 'ChooseGame',
      game: 'TerraMystica',
      options: createGameOptions({ fireAndIce: false }),
    },
    { $type: 'ChooseMap', map: 'Original' },
    { $type: 'ChooseRoundTile', tile: 1 },
    { $type: 'ChooseRoundTile', tile: 2 },
    { $type: 'ChooseRoundTile', tile: 3 },
    { $type: 'ChooseRoundTile', tile: 4 },
    { $type: 'ChooseRoundTile', tile: 5 },
    { $type: 'ChooseRoundTile', tile: 6 },
    { $type: 'ConfirmRoundTiles' },
    { $type: 'AddPassTile', tile: 1 },
    { $type: 'AddPassTile', tile: 2 },
    { $type: 'AddPassTile', tile: 3 },
    { $type: 'AddPassTile', tile: 4 },
    { $type: 'AddPassTile', tile: 5 },
    { $type: 'ConfirmPassTiles' },
    { $type: 'AddPlayer', faction: 'Witches' },
    { $type: 'AddPlayer', faction: 'Nomads' },
    { $type: 'ConfirmFactions' },
    { $type: 'StartGame' },
  ];

  for (const move of setupMoves) {
    const res = history.apply(move);
    expect(res.accepted, `setup move ${move.$type} rejected`).toBe(true);
  }
  return history;
}

describe('share-link codec', () => {
  it('round-trips a setup phase game losslessly', async () => {
    const history = new History(createInitialState());
    expect(
      history.apply({
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: createGameOptions({ fanFactions: true, finalScoring: 'Clusters' }),
      }).accepted,
    ).toBe(true);
    expect(history.apply({ $type: 'ChooseMap', map: 'Lakes' }).accepted).toBe(true);
    expect(history.apply({ $type: 'ChooseRoundTile', tile: 4 }).accepted).toBe(true);

    const exported = history.export();
    const encoded = await encodeShareHash(exported);
    expect(encoded.hash.startsWith(`${SHARE_HASH_PREFIX}${SHARE_FORMAT_VERSION}.`)).toBe(true);
    expect(encoded.moveCount).toBe(3);
    expect(encoded.includesBranches).toBe(false);

    const decoded = await decodeShareHash(encoded.hash);
    expect(decoded.ok).toBe(true);
    expect(decoded.error).toBeNull();
    expect(decoded.historyData).not.toBeNull();

    const imported = History.import(decoded.historyData!, createInitialState());
    expect(imported.problem).toBeNull();
    expect(imported.history.current).toEqual(history.current);
  });

  it('round-trips mid-game state with cursor NOT at end and manual bookmarks', async () => {
    const history = buildSetupHistory();
    history.markGameLine();

    // Undo several steps and add a manual bookmark before the end
    expect(history.undo()).toBe(true);
    expect(history.undo()).toBe(true);
    const manual = history.addBookmark();
    expect(manual).not.toBeNull();
    history.renameBookmark(manual!, 'Before ConfirmFactions');
    expect(history.undo()).toBe(true);

    const exported = history.export();
    expect(hasAlternateBranches(exported)).toBe(false);

    const encoded = await encodeShareHash(exported);
    const decoded = await decodeShareHash(encoded.hash);
    expect(decoded.ok).toBe(true);

    const imported = History.import(decoded.historyData!, createInitialState());
    expect(imported.problem).toBeNull();
    expect(imported.history.current).toEqual(history.current);
    expect(imported.history.logIndex).toBe(history.logIndex);
    expect(imported.history.canRedo).toBe(true);
    expect(imported.history.activeLineIsGameLine).toBe(true);
    expect(imported.history.log().map((e) => e.bookmark?.name ?? null)).toEqual(
      history.log().map((e) => e.bookmark?.name ?? null),
    );
  });

  it('handles alternate branches: strips when includeBranches is false, preserves when true', async () => {
    const history = buildSetupHistory();
    history.markGameLine();

    // Branch off before AddPlayer('Nomads')
    expect(history.undo()).toBe(true); // StartGame
    expect(history.undo()).toBe(true); // ConfirmFactions
    expect(history.undo()).toBe(true); // AddPlayer Nomads
    expect(history.apply({ $type: 'AddPlayer', faction: 'Fakirs' }).accepted).toBe(true);
    const branchBookmark = history.addBookmark();
    expect(branchBookmark).not.toBeNull();
    history.renameBookmark(branchBookmark!, 'Fakirs branch');

    const exported = history.export();
    expect(hasAlternateBranches(exported)).toBe(true);

    // 1. Default (includeBranches: false) -> active line only, no alternate branches
    const linearEncoded = await encodeShareHash(exported, { includeBranches: false });
    expect(linearEncoded.includesBranches).toBe(false);
    const linearDecoded = await decodeShareHash(linearEncoded.hash);
    expect(linearDecoded.ok).toBe(true);
    expect(hasAlternateBranches(linearDecoded.historyData!)).toBe(false);

    const linearImported = History.import(linearDecoded.historyData!, createInitialState());
    expect(linearImported.problem).toBeNull();
    expect(linearImported.history.current).toEqual(history.current);
    expect(linearImported.history.log().map((e) => e.bookmark?.name ?? null)).toEqual(
      history.log().map((e) => e.bookmark?.name ?? null),
    );

    // 2. includeBranches: true -> preserves full tree including game line & side branch
    const treeEncoded = await encodeShareHash(exported, { includeBranches: true });
    expect(treeEncoded.includesBranches).toBe(true);
    const treeDecoded = await decodeShareHash(treeEncoded.hash);
    expect(treeDecoded.ok).toBe(true);
    expect(hasAlternateBranches(treeDecoded.historyData!)).toBe(true);

    const treeImported = History.import(treeDecoded.historyData!, createInitialState());
    expect(treeImported.problem).toBeNull();
    expect(treeImported.history.current).toEqual(history.current);
    expect(treeImported.history.hasGameLine).toBe(true);
    expect(treeImported.history.gameLineStatus?.onLine).toBe(false);
    expect(treeImported.history.map().vertices.length).toBe(history.map().vertices.length);
  });

  it('round-trips a ChooseCustomMap game compactly', async () => {
    const customRows = [
      'PMFLDWPSWFLWS',
      'DRRPSRRDSRRD',
      'RRPMRRLMRRWRR',
      'FLDWPSWFLWSP',
      'RRDRRPSRRDSRR',
      'WFLWSPMFLDWP',
      'RRDSRRDRRPSRR',
      'PMFLDWPSWFLW',
      'DRRPSRRDSRRDR',
    ].join('/');

    const history = new History(createInitialState());
    expect(history.apply({ $type: 'ChooseGame', game: 'TerraMystica' }).accepted).toBe(true);
    expect(history.apply({ $type: 'ChooseCustomMap', rows: customRows }).accepted).toBe(true);

    const encoded = await encodeShareHash(history.export());
    expect(encoded.length).toBeLessThan(300);

    const decoded = await decodeShareHash(encoded.hash);
    expect(decoded.ok).toBe(true);

    const imported = History.import(decoded.historyData!, createInitialState());
    expect(imported.problem).toBeNull();
    expect(imported.history.current.hexTerrain).toEqual(history.current.hexTerrain);
  });

  it('losslessly round-trips all 129 Move variants', async () => {
    const dwelling = createPiece('Witches', 'Dwelling', 1);
    const tp = createPiece('Nomads', 'TradingPost', 2);
    const priest = createPiece('Darklings', 'Priest', 3);

    const allMoves: Move[] = [
      {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: createGameOptions({
          variableTurnOrder: false,
          miniExpansion: false,
          fireAndIce: true,
          finalScoring: 'Distance',
          startingMode: 'Strict',
          setUpInProgress: true,
          calculator: true,
          landscapes: false,
          fanFactions: true,
          calculatorStrict: true,
          landscapeSet: 'Ikm',
          fanFactionLandscapes: true,
        }),
      },
      { $type: 'ChooseMap', map: 'Fjords' },
      { $type: 'ChooseCustomMap', rows: 'PMFLDWPSWFLWS/DRRPSRRDSRRD' },
      { $type: 'ChooseRoundTile', tile: 3 },
      { $type: 'ConfirmRoundTiles' },
      { $type: 'AddPassTile', tile: 7 },
      { $type: 'ConfirmPassTiles' },
      { $type: 'AddPlayer', faction: 'Treasurers', landscapeIdea: 2 },
      { $type: 'ChooseStartingTerrain', player: 'IceMaidens', terrain: 'Lake' },
      { $type: 'ConfirmFactions' },
      { $type: 'AdjustStartingVictoryPoints', player: 'Witches', delta: -3 },
      { $type: 'StartGame' },
      { $type: 'PlaceStartingDwelling', dwelling, hex: 14 },
      { $type: 'PickPassTile', player: 'Nomads', tile: 5 },
      { $type: 'BuildDwelling', dwelling, hex: 22 },
      { $type: 'UpgradeBuilding', building: tp, hex: 22, returnBesideStronghold: true },
      { $type: 'TransformTerrain', player: 'Halflings', hex: 31, to: 'Plains' },
      { $type: 'PlacePriest', priest, track: 'Earth', slot: 2 },
      { $type: 'Pass', player: 'Witches', passTile: 4, keepTile: true },
      { $type: 'BonusCultStep', player: 'Auren', source: 'Stronghold', track: 'Water' },
      { $type: 'BonusSpades', player: 'Giants', source: 'PassTile' },
      { $type: 'BonusBuild', player: 'Witches', source: 'Stronghold', hex: 18 },
      { $type: 'BonusTradingPost', player: 'Swarmlings', source: 'Stronghold', hex: 19 },
      { $type: 'BonusDoubleAction', player: 'ChaosMagicians', source: 'Stronghold' },
      { $type: 'BonusSandstorm', player: 'Nomads', source: 'Stronghold', hex: 25 },
      {
        $type: 'BonusShapeshift',
        player: 'Shapeshifters',
        source: 'Stronghold',
        to: 'Forest',
        payWithTokens: true,
      },
      { $type: 'BuildBridge', player: 'Engineers' },
      { $type: 'UpgradeShipping', player: 'Mermaids' },
      { $type: 'UpgradeSpades', player: 'Halflings' },
      { $type: 'TakePowerAction', player: 'ChashDallah', action: 3, payWithCoins: true },
      { $type: 'PlaceBridge', player: 'Engineers', hexA: 10, hexB: 23 },
      { $type: 'SkipBridges', player: 'Engineers' },
      { $type: 'FormTown', player: 'Mermaids', token: 6, hex: 40 },
      { $type: 'AcceptPower', player: 'Cultists' },
      { $type: 'DeclinePower', player: 'Cultists' },
      { $type: 'SpendSpades', player: 'Halflings', hex: 41, to: 'Swamp' },
      { $type: 'BuildOnSpadedHex', dwelling, hex: 41 },
      { $type: 'FinishSpades', player: 'Halflings' },
      { $type: 'ConvertPowerToCoin', player: 'Alchemists', burnFirst: true },
      { $type: 'ConvertPowerToWorker', player: 'Alchemists', burnFirst: false },
      { $type: 'ConvertPriestToWorker', player: 'Darklings' },
      { $type: 'ConvertWorkerToCoin', player: 'Dwarves' },
      { $type: 'ConvertPowerToPriest', player: 'Alchemists', burnFirst: true },
      { $type: 'BurnPower', player: 'Yetis' },
      { $type: 'ConvertVictoryPointToCoin', player: 'Alchemists' },
      { $type: 'ConvertCoinsToVictoryPoint', player: 'Alchemists' },
      { $type: 'TakeCultStep', player: 'Cultists', track: 'Fire' },
      { $type: 'DeclineCultStep', player: 'Cultists' },
      { $type: 'TakeHeldPower', player: 'Acolytes' },
      { $type: 'TakeTopStep', player: 'Auren', track: 'Air' },
      { $type: 'ExchangeWorkersForPriests', player: 'Darklings', workers: 2 },
      { $type: 'FinishPriestExchange', player: 'Darklings' },
      { $type: 'PayCultSteps', player: 'Acolytes', track: 'Fire' },
      { $type: 'AnswerTokenOffer', player: 'Shapeshifters', accept: true },
      { $type: 'SwapTracks', player: 'Djinni', a: 'Fire', b: 'Water' },
      { $type: 'SpendTreasure', player: 'Goblins', kind: 'TradingPost' },
      { $type: 'AdvanceIncomeTrack', player: 'ChashDallah' },
      {
        $type: 'BonusMoveBridge',
        player: 'Architects',
        source: 'Stronghold',
        fromA: 1,
        fromB: 2,
        toA: 3,
        toB: 4,
      },
      { $type: 'BonusTokensToBowlThree', player: 'Wisps', source: 'Stronghold', count: 2 },
      { $type: 'BonusCoinsForTradingPosts', player: 'Prospectors', source: 'Stronghold' },
      { $type: 'BonusFourPower', player: 'Enlightened', source: 'Stronghold' },
      {
        $type: 'BonusSwapFavor',
        player: 'Conspirators',
        source: 'Stronghold',
        returnFavor: 2,
        takeFavor: 5,
      },
      { $type: 'BuyPowerToken', player: 'TimeTravellers' },
      { $type: 'StoreInTreasury', player: 'Treasurers', coins: 3, workers: 1, priests: 0 },
      { $type: 'ChooseForSafe', player: 'Treasurers', coins: 2, workers: 1, priests: 1 },
      { $type: 'TakeStartingSteps', player: 'Djinni', track: 'Air' },
      { $type: 'PlaceFreeDwelling', dwelling, hex: 55 },
      { $type: 'SkipFreeDwelling', player: 'Wisps' },
      { $type: 'ChooseChangelingTerrains', player: 'Changelings', b: 'Desert', c: 'Mountain' },
      { $type: 'PlaceLava', player: 'KingdomOfEmber', hex: 12 },
      {
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from: 12,
        path: [13, 26, 27],
        bridgeA: 27,
        bridgeB: 40,
      },
      { $type: 'AdvancePyro', player: 'Firewalkers' },
      { $type: 'MoveRock', player: 'Geologists', terrain: 'Swamp' },
      { $type: 'BonusMoveRock', player: 'Geologists', source: 'Stronghold', terrain: 'Desert' },
      {
        $type: 'BonusRiverTokens',
        player: 'ChildrenOfTheWyrm',
        source: 'Stronghold',
        hexA: 15,
        hexB: 16,
      },
      { $type: 'BonusSelkiesBuild', dwelling, source: 'Stronghold', hex: 20 },
      { $type: 'PlaceLandscape', player: 'Witches', hex: 33, side: 'B' },
      { $type: 'DeclineLandscapeBonus', player: 'Witches' },
      { $type: 'LandscapeShapeshift', player: 'Shapeshifters', to: 'Lake' },
      { $type: 'ChooseTownBonus', player: 'Witches', track: 'Earth' },
      { $type: 'TakeCoinInstead', player: 'Nomads' },
      { $type: 'ChoosePriest', player: 'Riverwalkers', unlock: 'Wasteland' },
      { $type: 'TakeFavor', player: 'Auren', favor: 4 },
      { $type: 'EndTurn', player: 'Witches' },
      { $type: 'PlaceNeutralDwelling', hex: 60 },
      { $type: 'RemoveNeutralDwelling', hex: 60 },
      { $type: 'PlaceNeutralBridge', hexA: 60, hexB: 61 },
      { $type: 'RemoveNeutralBridge', hexA: 60, hexB: 61 },
      { $type: 'PlaceNeutralPriest', track: 'Water', slot: 1 },
      { $type: 'RemoveNeutralPriest', track: 'Water', slot: 1 },
      { $type: 'CalculatorGain', player: 'Nomads', kind: 'Power' },
      { $type: 'TakePassTileCoin', tile: 2 },
      { $type: 'SetMode', mode: 'Free' },
      { $type: 'SelectFaction', faction: 'Dwarves' },
      { $type: 'CancelPriestDebt', player: 'Darklings' },
      { $type: 'EditResource', player: 'Witches', resource: 'Coins', delta: 5 },
      { $type: 'EditPowerToken', player: 'Witches', fromBowl: 1, toBowl: 3 },
      { $type: 'EditGainPriest', player: 'Witches' },
      { $type: 'EditSafe', player: 'Treasurers', coins: 4, workers: 2, priests: 1 },
      { $type: 'EditReturnPriest', priest },
      { $type: 'EditPlacePriest', priest, track: 'Air', slot: 3 },
      { $type: 'EditTrack', player: 'Witches', track: 'Fire', delta: 2 },
      { $type: 'EditFavor', player: 'Witches', favor: 7, take: true },
      { $type: 'EditLevel', player: 'Witches', level: 'Shipping', delta: 1 },
      { $type: 'EditBridge', player: 'Witches', hexA: 5, hexB: 6, place: true },
      { $type: 'EditBuilding', building: tp, hex: 11, terrain: 'Forest' },
      { $type: 'EditLandscape', player: 'Witches', hex: 12, side: 'B' },
      { $type: 'EditTerrain', hex: 12, to: 'Ice' },
      { $type: 'EditPlaceKey', player: 'Witches', token: 2, hex: 12 },
      { $type: 'EditRemoveKey', hex: 12 },
      { $type: 'SetRound', round: 4 },
      { $type: 'EditPassTile', player: 'Witches', tile: 8 },
      { $type: 'EditPassTileCoins', tile: 8, delta: 2 },
      { $type: 'MarkPassed', player: 'Witches', passed: true },
      { $type: 'TogglePowerAction', action: 4 },
      {
        $type: 'ToggleBonusAction',
        player: 'Conspirators',
        bonus: { source: 'Favor', action: 'SwapFavor' },
      },
      { $type: 'EditWheel', player: 'Riverwalkers', terrain: 'Swamp' },
      { $type: 'EditHome', player: 'Shapeshifters', terrain: 'Mountain' },
      { $type: 'EditLava', hex: 70 },
      { $type: 'EditWyrmToken', player: 'ChildrenOfTheWyrm', fromBowl: 2, hex: 71 },
      { $type: 'EditRock', player: 'Geologists', terrain: 'Plains' },
      { $type: 'FinishSetup' },
      { $type: 'ChooseTurnOrder', faction: 'Witches' },
      { $type: 'UnchooseTurnOrder', faction: 'Witches' },
      { $type: 'EditLandscapeIdea', player: 'Treasurers', idea: 1 },
      { $type: 'AltarVolcano', player: 'Acolytes', hex: 44 },
      { $type: 'SpendTreasureAtShrine', player: 'Goblins', track: 'Water' },
      { $type: 'RecallPriest', player: 'Witches', track: 'Earth', slot: 2 },
      { $type: 'TakeFromSafe', player: 'Treasurers', coins: 2, workers: 1 },
    ];

    expect(allMoves.length).toBe(MOVE_TYPES.length);
    expect(new Set(allMoves.map((m) => m.$type)).size).toBe(MOVE_TYPES.length);

    const syntheticData: HistoryData = {
      positions: [
        { id: 0, parent: null, moves: [], bookmark: 'Session start', next: 1 },
        ...allMoves.map((move, i) => ({
          id: i + 1,
          parent: i,
          moves: [move],
          bookmark: null,
          next: i + 1 < allMoves.length ? i + 2 : null,
        })),
      ],
      current: allMoves.length,
      gameEnd: allMoves.length,
      used: {},
    };

    const encoded = await encodeShareHash(syntheticData);
    const decoded = await decodeShareHash(encoded.hash);
    expect(decoded.ok).toBe(true);
    expect(decoded.historyData).not.toBeNull();

    const roundTrippedMoves = decoded.historyData!.positions.slice(1).map((p) => p.moves[0]!);
    expect(roundTrippedMoves).toEqual(allMoves);
  });

  it('compresses a real 500+ move BGA sample game well under 4,000 chars and replays identically', async () => {
    const samplePath = resolve(process.cwd(), '../GameConvert/samples/CC17-555062435.json');
    const json = readFileSync(samplePath, 'utf8');
    const converted = convertGameJson(json);
    expect(converted.result, converted.error ?? 'convert failed').not.toBeNull();

    const originalHistory = converted.result!.history;
    const exported = originalHistory.export();
    const totalMoves = exported.positions.reduce((sum, pos) => sum + pos.moves.length, 0);
    expect(totalMoves).toBeGreaterThanOrEqual(500);

    const encoded = await encodeShareHash(exported);
    expect(encoded.moveCount).toBe(totalMoves);
    expect(encoded.length).toBeLessThan(4000);

    const decoded = await decodeShareHash(encoded.hash);
    expect(decoded.ok).toBe(true);
    expect(decoded.error).toBeNull();

    const replayed = History.import(decoded.historyData!, createInitialState());
    expect(replayed.problem).toBeNull();

    expect(replayed.history.current.phase).toBe(originalHistory.current.phase);
    expect(replayed.history.current.round).toBe(originalHistory.current.round);
    expect(replayed.history.current.players.map((p) => [p.faction, p.victoryPoints])).toEqual(
      originalHistory.current.players.map((p) => [p.faction, p.victoryPoints]),
    );
    expect(replayed.history.log().map((e) => e.bookmark?.name ?? null)).toEqual(
      originalHistory.log().map((e) => e.bookmark?.name ?? null),
    );
    expect(replayed.history.current).toEqual(originalHistory.current);
  });

  it('returns clean errors on malformed or corrupt hashes without throwing', async () => {
    const invalidHashes = [
      '',
      'not-a-hash',
      '#x=v1.abc',
      '#g=',
      '#g=v1',
      '#g=v1.',
      '#g=v99.AAAA',
      '#g=v1.!!!not-base64!!!',
      '#g=v1.AAAAA', // truncated mod-4 === 1
      '#g=v1.YWJjZGVm', // valid base64url, corrupt deflate stream
    ];

    for (const hash of invalidHashes) {
      const result = await decodeShareHash(hash);
      expect(result.ok, `expected failure for "${hash}"`).toBe(false);
      expect(result.historyData).toBeNull();
      expect(result.error).toBeTruthy();
    }
  });

  it('builds share URLs cleanly from hash and LocationLike', () => {
    const url = buildShareUrl('#g=v1.abc', {
      origin: 'https://example.com',
      pathname: '/tm/',
    });
    expect(url).toBe('https://example.com/tm/#g=v1.abc');

    const normalized = buildShareUrl('v1.abc', {
      origin: 'https://example.com',
      pathname: '/tm/',
    });
    expect(normalized).toBe('https://example.com/tm/#g=v1.abc');
  });
});
