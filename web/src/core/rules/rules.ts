import { hasOffer, LandscapeOffer, type Faction } from '../data/enums';
import { factionName } from '../data/factions';
import { FAVORS, type FavorDefinition } from '../data/favors';
import type { GameEvent, PointsArea } from '../moves/game-events';
import { moveRejected, NO_ISSUES, type Issue, type MoveResult } from '../moves/move-result';
import type { Move } from '../moves/moves';
import {
  anyoneInDebt,
  gameOptionsOf,
  hasPassed,
  isInGame,
  isPlanning,
  playerOf,
  spadesPending,
  townMakersOf,
  withPlayer,
  type GameState,
} from '../state/game-state';
import { bridgesEqual, type TownMaker } from '../state/game-state-parts';
import { piecesEqual } from '../state/piece';
import { playerInDebt, playerOwesResources, type PlayerState } from '../state/player-state';
import {
  applyBonusBuild,
  applyBonusCultStep,
  applyBonusDoubleAction,
  applyBonusSandstorm,
  applyBonusShapeshift,
  applyBonusSpades,
  applyBonusTradingPost,
} from './bonus-actions';
import {
  applyBuildDwelling,
  applyUpgradeBuilding,
  applyUpgradeShipping,
  applyUpgradeSpades,
} from './building';
import {
  applyCalculatorGain,
  applyNeutral,
  applyTakePassTileCoin,
  isCalculatorStrict,
} from './calculator';
import { midAction, phaseIndex } from './checks';
import {
  applyDeclineCultStep,
  applyPayCultSteps,
  applyPlacePriest,
  applyTakeCultStep,
  applyTakeTopStep,
  dropHeldTopSteps,
  returnPriestsFromReturningSlots,
} from './cults';
import {
  applyEditBridge,
  applyEditBuilding,
  applyEditFavor,
  applyEditGainPriest,
  applyEditHome,
  applyEditLava,
  applyEditLevel,
  applyEditPassTile,
  applyEditPassTileCoins,
  applyEditPlaceKey,
  applyEditPlacePriest,
  applyEditPowerToken,
  applyEditRemoveKey,
  applyEditResource,
  applyEditReturnPriest,
  applyEditRock,
  applyEditSafe,
  applyEditTerrain,
  applyEditTrack,
  applyEditWheel,
  applyEditWyrmToken,
  applyFinishSetup,
  applyMarkPassed,
  applySetRound,
  applyToggleBonusAction,
  applyTogglePowerAction,
} from './edit-position';
import {
  applyAdvancePyro,
  applyBonusCoinsForTradingPosts,
  applyBonusFourPower,
  applyBonusMoveBridge,
  applyBonusMoveRock,
  applyBonusRiverTokens,
  applyBonusSelkiesBuild,
  applyBonusSwapFavor,
  applyBonusTokensToBowlThree,
  applyBuyPowerToken,
  applyChooseChangelingTerrains,
  applyChooseForSafe,
  applyLetLavaFlow,
  applyMoveRock,
  applyPlaceFreeDwelling,
  applyPlaceLava,
  applySkipFreeDwelling,
  applySpendTreasure,
  applySwapTracks,
  applyTakeStartingSteps,
  atlanteansTownRewards,
  pyroOvertaken,
  treasurersConverting,
  treasuryOfferAfter,
} from './fan-factions';
import {
  applyBurnPower,
  applyChoosePriest,
  applyConvertCoinsToVictoryPoint,
  applyConvertPowerToCoin,
  applyConvertPowerToPriest,
  applyConvertPowerToWorker,
  applyConvertPriestToWorker,
  applyConvertVictoryPointToCoin,
  applyConvertWorkerToCoin,
  applyExchangeWorkersForPriests,
  applyFinishPriestExchange,
} from './free-actions';
import {
  applyAddPassTile,
  applyAdjustStartingVictoryPoints,
  applyChooseCustomMap,
  applyChooseGame,
  applyChooseMap,
  applyChooseRoundTile,
  applyChooseStartingTerrain,
  applyChooseTurnOrder,
  applyConfirmFactions,
  applyConfirmPassTiles,
  applyConfirmRoundTiles,
  applyPickPassTile,
  applyPlaceStartingDwelling,
  applyStartGame,
  applyUnchooseTurnOrder,
} from './game-setup';
import {
  applyAddPlayerWithLandscape,
  applyEditLandscapeIdea,
  applyEditLandscapeInSet,
  applyPlaceLandscapeInSet,
} from './landscape-sets';
import {
  applyChooseTownBonus,
  applyDeclineLandscapeBonus,
  applyLandscapeShapeshift,
  applyTakeCoinInstead,
} from './landscapes';
import { applyAltarVolcano } from './landscapes-ikm';
import {
  afterMoveWithNafghar,
  applyAdvanceIncomeTrackWithLandscape,
  applyRecallPriest,
  applySpendTreasureAtShrine,
  applyStoreInTreasuryWithLandscape,
  applyTakeFavorWithLandscape,
  applyTakeFromSafe,
  hourglass,
  safeTakeOutRefusal,
} from './landscapes-nafghar';
import { applyCancelPriestDebt, applySelectFaction, applySetMode } from './modes';
import { applyAnswerPower, applyAnswerTokenOffer, applyTakePowerAction } from './power';
import { applyEndTurn, applyPass, applyTakeHeldPower } from './rounds';
import {
  applyBuildOnSpadedHex,
  applyFinishSpades,
  applySpendSpades,
  applyTransformTerrain,
} from './terrain';
import {
  applyBuildBridge,
  applyFormTown,
  applyPlaceBridge,
  applySkipBridges,
  formableTowns,
} from './towns';

// Every move goes through here. Moves are applied one by one (dispatchMove); after the Chaos Magicians' double
// action, the turn's action is taken twice: the first action leaves actionTaken false (one action still owed),
// the second sets it; anything else in between (spending spades, bridges, favours) leaves it as it was.
// Strict refuses any move that leaves somebody in debt (coins, workers, priests); below 0 VP only warns, as in
// Lenient and Free (an auction bid can leave a player there). In Free, every
// faction that takes an action is remembered (FreePlan.acted).
export function applyMove(state: GameState, move: Move): MoveResult {
  // Treasurers: anything they may put in their Safe is settled (StoreInTreasury) before anything else happens
  // (with their stronghold, their conversions may come first: treasurersConverting).
  if (
    state.treasuryOffer !== null &&
    move.$type !== 'StoreInTreasury' &&
    move.$type !== 'ChooseForSafe' &&
    move.$type !== 'SetMode' &&
    move.$type !== 'SelectFaction' &&
    move.$type !== 'SetRound' &&
    !isEdit(move) &&
    !treasurersConverting(state, move)
  ) {
    return moveRejected(
      state,
      `Waiting for the ${name('Treasurers')} to choose what goes into their Safe.`,
    );
  }
  const takeOut = safeTakeOutRefusal(state, move);
  if (takeOut !== null) return takeOut;

  let result = applyCountingActions(state, move);
  if (!result.accepted) return result;

  // Atlanteans: their town's power thresholds pay out as soon as they are reached (fan-factions.ts).
  const rewards: GameEvent[] = [];
  const rewardNotes: Issue[] = [];
  const rewarded = atlanteansTownRewards(result.state, rewards, rewardNotes);
  if (rewards.length > 0) {
    result = {
      ...result,
      state: rewarded,
      events: [...result.events, ...rewards],
      issues: [...result.issues, ...rewardNotes],
    };
  }

  // Firewalkers: their VP never behind their pyro token (Free: only a warning).
  const pyro = pyroOvertaken(state, result.state);
  if (pyro !== null) {
    if ((state.mode !== 'Free' && result.state.mode !== 'Free') || isCalculatorStrict(state)) {
      return moveRejected(state, pyro);
    }
    result = {
      ...result,
      issues: [...result.issues, { severity: 'Warning', message: pyro }],
    };
  }

  let next = dropHeldTopSteps(state, noteTownMakers(state, result.state));
  next = treasuryOfferAfter(state, move, next, result.events);
  next = afterMoveWithNafghar(state, move, next, result.events);
  if (
    state.planning !== null &&
    next.planning !== null &&
    (isAction(state, move) || move.$type === 'BonusDoubleAction') &&
    state.activePlayer !== null &&
    !next.planning.acted.includes(state.activePlayer)
  ) {
    next = {
      ...next,
      planning: {
        ...next.planning,
        acted: [...next.planning.acted, state.activePlayer],
      },
    };
  }

  // Before the starting dwellings (the starting VP included: an auction may take them below 0) no debt counts.
  const nextPhaseIdx = phaseIndex(next.phase);
  if (
    ((state.mode === 'Strict' && next.mode === 'Strict') || isCalculatorStrict(state)) &&
    next.phase !== 'SettingUp' &&
    nextPhaseIdx >= phaseIndex('PlacingDwellings') &&
    next.phase !== 'Finished' &&
    anyoneInDebt(next)
  ) {
    return moveRejected(state, `Strict: ${debtText(next, true, true)}`);
  }

  // Anyone left deeper in debt (or lower below 0 VP) with no warning about it yet gets one. (Not for the move ending
  // the game: final scoring ignores priest debt; it stays shown on the board.)
  if (
    next.phase !== 'SettingUp' &&
    nextPhaseIdx >= phaseIndex('PlacingDwellings') &&
    next.phase !== 'Finished' &&
    !result.issues.some((issue) => issue.severity === 'Warning')
  ) {
    const deeper = next.players.filter(
      (after) =>
        isInGame(state, after.faction) && deeperInDebt(playerOf(state, after.faction), after),
    );
    if (deeper.length > 0) {
      const shown: GameState = { ...next, players: deeper };
      const issues: Issue[] = [
        ...result.issues,
        { severity: 'Warning', message: capitalized(debtText(shown, false)) },
      ];
      return { ...result, state: next, issues };
    }
  }

  return { ...result, state: next };
}

function applyCountingActions(state: GameState, move: Move): MoveResult {
  const original = state;
  // Calculator: the turn never needs ending (only after passing), so a new action after a finished one first does
  // what End turn would: priests in the returning slots go back, the Darklings' exchanges not made are lost.
  let turnEnd: GameEvent[] | null = null;
  if (
    gameOptionsOf(state).calculator &&
    isPlanning(state) &&
    state.actionTaken &&
    isAction(state, move) &&
    state.activePlayer !== null &&
    !hasPassed(state, state.activePlayer) &&
    midAction(state, state.activePlayer, false) === null
  ) {
    const actor = state.activePlayer;
    turnEnd = [];
    const cleaned: GameState = {
      ...withPlayer(state, {
        ...playerOf(state, actor),
        priestExchangesLeft: 0,
        hourglassResting: false,
      }),
      actionTaken: false,
      actionsOwed: 0,
    };
    state = returnPriestsFromReturningSlots(cleaned, turnEnd);
  }
  // A new action: its one carpet flight or tunnel is still to use.
  if (isAction(state, move) && state.skipUsed) {
    state = { ...state, skipUsed: false };
  }
  let result = dispatchMove(state, move);
  if (!result.accepted) {
    return { ...result, state: original };
  }
  if (turnEnd !== null && turnEnd.length > 0) {
    result = { ...result, events: [...turnEnd, ...result.events] };
  }
  if (state.actionsOwed === 0 || move.$type === 'BonusDoubleAction') {
    return result;
  }
  let next = result.state;
  if (isAction(state, move)) {
    const owed = next.actionsOwed - 1; // (as the move left it: IKM's Chaos Portal adds one)
    next = { ...next, actionsOwed: owed, actionTaken: owed === 0 };
  } else if (next.actionsOwed > 0) {
    next = { ...next, actionTaken: state.actionTaken };
  }
  return { ...result, state: next };
}

// The moves that are a turn's one action. A special landscape is one unless it is placed with free spades, on a hex
// just transformed or as the Chaos Magicians' portal; the Alchemists' upgrades it offers are not.
export function isAction(state: GameState, move: Move): boolean {
  switch (move.$type) {
    case 'PlaceLandscape':
      return (
        !isInGame(state, move.player) ||
        !(
          hasOffer(playerOf(state, move.player).landscapeOffers, LandscapeOffer.Portal) ||
          (spadesPending(state) && state.activePlayer === move.player) ||
          playerOf(state, move.player).lakeDwellingOwed
        )
      );
    // The Snow Shamans' free steps after passing are never an action.
    case 'UpgradeShipping':
      return !(
        isInGame(state, move.player) &&
        (hasOffer(playerOf(state, move.player).landscapeOffers, LandscapeOffer.Shipping) ||
          move.player === 'SnowShamans')
      );
    case 'UpgradeSpades':
      return !(
        isInGame(state, move.player) &&
        (hasOffer(playerOf(state, move.player).landscapeOffers, LandscapeOffer.Spades) ||
          move.player === 'SnowShamans')
      );
    // Nafghar's Flocking Office: its income steps are not an action.
    case 'AdvanceIncomeTrack':
      return !(
        isInGame(state, move.player) &&
        hasOffer(playerOf(state, move.player).landscapeOffers, LandscapeOffer.IncomeSteps)
      );
    case 'BuildDwelling':
    case 'UpgradeBuilding':
    case 'TransformTerrain':
    case 'PlacePriest':
    case 'Pass':
    case 'BonusCultStep':
    case 'BonusSpades':
    case 'BonusBuild':
    case 'BonusTradingPost':
    case 'BonusSandstorm':
    case 'TakePowerAction':
    case 'BuildBridge':
    case 'BonusShapeshift':
    case 'SwapTracks':
    case 'SpendTreasure':
    case 'SpendTreasureAtShrine':
    case 'BonusMoveBridge':
    case 'BonusTokensToBowlThree':
    case 'BonusCoinsForTradingPosts':
    case 'BonusFourPower':
    case 'BonusSwapFavor':
    case 'LetLavaFlow':
    case 'BonusRiverTokens':
    case 'BonusMoveRock':
    case 'BonusSelkiesBuild':
      return true;
    default:
      return false;
  }
}

// The moves that set a value directly while a game in progress is set up (edit-position.ts): recognised by
// their name, so every such move's name must begin with Edit.
export function isEdit(move: Move): boolean {
  return move.$type.startsWith('Edit');
}

function dispatchMove(state: GameState, move: Move): MoveResult {
  switch (move.$type) {
    case 'ChooseGame':
      return applyChooseGame(state, move);
    case 'ChooseMap':
      return applyChooseMap(state, move);
    case 'ChooseCustomMap':
      return applyChooseCustomMap(state, move);
    case 'ChooseRoundTile':
      return applyChooseRoundTile(state, move);
    case 'ConfirmRoundTiles':
      return applyConfirmRoundTiles(state);
    case 'AddPassTile':
      return applyAddPassTile(state, move);
    case 'ConfirmPassTiles':
      return applyConfirmPassTiles(state);
    case 'AddPlayer':
      return applyAddPlayerWithLandscape(state, move);
    case 'ChooseStartingTerrain':
      return applyChooseStartingTerrain(state, move);
    case 'ConfirmFactions':
      return applyConfirmFactions(state);
    case 'AdjustStartingVictoryPoints':
      return applyAdjustStartingVictoryPoints(state, move);
    case 'StartGame':
      return applyStartGame(state);
    case 'ChooseTurnOrder':
      return applyChooseTurnOrder(state, move);
    case 'UnchooseTurnOrder':
      return applyUnchooseTurnOrder(state, move);
    case 'PlaceStartingDwelling':
      return applyPlaceStartingDwelling(state, move);
    case 'PickPassTile':
      return applyPickPassTile(state, move);
    case 'BuildDwelling':
      return applyBuildDwelling(state, move);
    case 'UpgradeBuilding':
      return applyUpgradeBuilding(state, move);
    case 'TransformTerrain':
      return applyTransformTerrain(state, move);
    case 'PlacePriest':
      return applyPlacePriest(state, move);
    case 'Pass':
      return applyPass(state, move);
    case 'ConvertPowerToCoin':
      return applyConvertPowerToCoin(state, move);
    case 'ConvertPowerToWorker':
      return applyConvertPowerToWorker(state, move);
    case 'ConvertPriestToWorker':
      return applyConvertPriestToWorker(state, move);
    case 'ConvertWorkerToCoin':
      return applyConvertWorkerToCoin(state, move);
    case 'ConvertPowerToPriest':
      return applyConvertPowerToPriest(state, move);
    case 'BurnPower':
      return applyBurnPower(state, move);
    case 'TakeFavor':
      return applyTakeFavorWithLandscape(state, move);
    case 'BonusCultStep':
      return applyBonusCultStep(state, move);
    case 'BonusSpades':
      return applyBonusSpades(state, move);
    case 'TakePowerAction':
      return applyTakePowerAction(state, move);
    case 'PlaceBridge':
      return applyPlaceBridge(state, move);
    case 'FormTown':
      return applyFormTown(state, move);
    case 'AcceptPower':
      return applyAnswerPower(state, move.player, true);
    case 'DeclinePower':
      return applyAnswerPower(state, move.player, false);
    case 'UpgradeShipping':
      return applyUpgradeShipping(state, move);
    case 'UpgradeSpades':
      return applyUpgradeSpades(state, move);
    case 'SpendSpades':
      return applySpendSpades(state, move);
    case 'BuildOnSpadedHex':
      return applyBuildOnSpadedHex(state, move);
    case 'FinishSpades':
      return applyFinishSpades(state, move);
    case 'BonusBuild':
      return applyBonusBuild(state, move);
    case 'BonusTradingPost':
      return applyBonusTradingPost(state, move);
    case 'BonusDoubleAction':
      return applyBonusDoubleAction(state, move);
    case 'BonusSandstorm':
      return applyBonusSandstorm(state, move);
    case 'BuildBridge':
      return applyBuildBridge(state, move);
    case 'ConvertVictoryPointToCoin':
      return applyConvertVictoryPointToCoin(state, move);
    case 'ConvertCoinsToVictoryPoint':
      return applyConvertCoinsToVictoryPoint(state, move);
    case 'TakeCultStep':
      return applyTakeCultStep(state, move);
    case 'DeclineCultStep':
      return applyDeclineCultStep(state, move);
    case 'TakeHeldPower':
      return applyTakeHeldPower(state, move);
    case 'TakeTopStep':
      return applyTakeTopStep(state, move);
    case 'ExchangeWorkersForPriests':
      return applyExchangeWorkersForPriests(state, move);
    case 'FinishPriestExchange':
      return applyFinishPriestExchange(state, move);
    case 'BonusShapeshift':
      return applyBonusShapeshift(state, move);
    case 'SkipBridges':
      return applySkipBridges(state, move);
    case 'PayCultSteps':
      return applyPayCultSteps(state, move);
    case 'AnswerTokenOffer':
      return applyAnswerTokenOffer(state, move);
    case 'ChoosePriest':
      return applyChoosePriest(state, move);
    case 'PlaceLandscape':
      return applyPlaceLandscapeInSet(state, move);
    case 'ChooseTownBonus':
      return applyChooseTownBonus(state, move);
    case 'SwapTracks':
      return applySwapTracks(state, move);
    case 'SpendTreasure':
      return applySpendTreasure(state, move);
    case 'AdvanceIncomeTrack':
      return applyAdvanceIncomeTrackWithLandscape(state, move);
    case 'SpendTreasureAtShrine':
      return applySpendTreasureAtShrine(state, move);
    case 'RecallPriest':
      return applyRecallPriest(state, move);
    case 'TakeFromSafe':
      return applyTakeFromSafe(state, move);
    case 'BonusMoveBridge':
      return applyBonusMoveBridge(state, move);
    case 'BonusTokensToBowlThree':
      return applyBonusTokensToBowlThree(state, move);
    case 'BonusCoinsForTradingPosts':
      return applyBonusCoinsForTradingPosts(state, move);
    case 'BonusFourPower':
      return applyBonusFourPower(state, move);
    case 'BonusSwapFavor':
      return applyBonusSwapFavor(state, move);
    case 'BuyPowerToken':
      return applyBuyPowerToken(state, move);
    case 'StoreInTreasury':
      return applyStoreInTreasuryWithLandscape(state, move);
    case 'ChooseForSafe':
      return applyChooseForSafe(state, move);
    case 'TakeStartingSteps':
      return applyTakeStartingSteps(state, move);
    case 'PlaceFreeDwelling':
      return applyPlaceFreeDwelling(state, move);
    case 'ChooseChangelingTerrains':
      return applyChooseChangelingTerrains(state, move);
    case 'SkipFreeDwelling':
      return applySkipFreeDwelling(state, move);
    case 'PlaceLava':
      return applyPlaceLava(state, move);
    case 'LetLavaFlow':
      return applyLetLavaFlow(state, move);
    case 'AdvancePyro':
      return applyAdvancePyro(state, move);
    case 'MoveRock':
      return applyMoveRock(state, move);
    case 'BonusMoveRock':
      return applyBonusMoveRock(state, move);
    case 'BonusRiverTokens':
      return applyBonusRiverTokens(state, move);
    case 'BonusSelkiesBuild':
      return applyBonusSelkiesBuild(state, move);
    case 'EditLava':
      return applyEditLava(state, move);
    case 'EditWyrmToken':
      return applyEditWyrmToken(state, move);
    case 'EditRock':
      return applyEditRock(state, move);
    case 'DeclineLandscapeBonus':
      return applyDeclineLandscapeBonus(state, move);
    case 'LandscapeShapeshift':
      return applyLandscapeShapeshift(state, move);
    case 'TakeCoinInstead':
      return applyTakeCoinInstead(state, move);
    case 'EditLandscape':
      return applyEditLandscapeInSet(state, move);
    case 'EditLandscapeIdea':
      return applyEditLandscapeIdea(state, move);
    case 'AltarVolcano':
      return applyAltarVolcano(state, move);
    case 'EndTurn':
      return applyEndTurn(state, move);
    case 'SetMode':
      return applySetMode(state, move);
    case 'PlaceNeutralDwelling':
    case 'RemoveNeutralDwelling':
    case 'PlaceNeutralBridge':
    case 'RemoveNeutralBridge':
    case 'PlaceNeutralPriest':
    case 'RemoveNeutralPriest':
      return applyNeutral(state, move);
    case 'CalculatorGain':
      return applyCalculatorGain(state, move);
    case 'TakePassTileCoin':
      return applyTakePassTileCoin(state, move);
    case 'SelectFaction':
      return applySelectFaction(state, move);
    case 'CancelPriestDebt':
      return applyCancelPriestDebt(state, move);
    case 'EditResource':
      return applyEditResource(state, move);
    case 'EditPowerToken':
      return applyEditPowerToken(state, move);
    case 'EditGainPriest':
      return applyEditGainPriest(state, move);
    case 'EditSafe':
      return applyEditSafe(state, move);
    case 'EditReturnPriest':
      return applyEditReturnPriest(state, move);
    case 'EditPlacePriest':
      return applyEditPlacePriest(state, move);
    case 'EditTrack':
      return applyEditTrack(state, move);
    case 'EditFavor':
      return applyEditFavor(state, move);
    case 'EditLevel':
      return applyEditLevel(state, move);
    case 'EditBridge':
      return applyEditBridge(state, move);
    case 'EditBuilding':
      return applyEditBuilding(state, move);
    case 'EditTerrain':
      return applyEditTerrain(state, move);
    case 'EditPlaceKey':
      return applyEditPlaceKey(state, move);
    case 'EditRemoveKey':
      return applyEditRemoveKey(state, move);
    case 'SetRound':
      return applySetRound(state, move);
    case 'EditPassTile':
      return applyEditPassTile(state, move);
    case 'EditPassTileCoins':
      return applyEditPassTileCoins(state, move);
    case 'MarkPassed':
      return applyMarkPassed(state, move);
    case 'TogglePowerAction':
      return applyTogglePowerAction(state, move);
    case 'ToggleBonusAction':
      return applyToggleBonusAction(state, move);
    case 'EditWheel':
      return applyEditWheel(state, move);
    case 'EditHome':
      return applyEditHome(state, move);
    case 'FinishSetup':
      return applyFinishSetup(state);
    default: {
      const _exhaustive: never = move;
      throw new Error(`Unknown move type: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

// ---------- After every move: towns made formable, debt ----------

function mapsEqual(a: GameState['map'], b: GameState['map']): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i] ?? null;
    const pb = b[i] ?? null;
    if (pa === pb) continue;
    if (pa === null || pb === null || !piecesEqual(pa, pb)) return false;
  }
  return true;
}

function bridgeListsEqual(a: GameState['bridges'], b: GameState['bridges']): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!bridgesEqual(a[i]!, b[i]!)) return false;
  }
  return true;
}

function townMakerListsEqual(a: readonly TownMaker[], b: readonly TownMaker[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ma = a[i]!;
    const mb = b[i]!;
    if (ma.faction !== mb.faction) return false;
    if (ma.hexes.length !== mb.hexes.length) return false;
    for (let j = 0; j < ma.hexes.length; j++) {
      if (ma.hexes[j] !== mb.hexes[j]) return false;
    }
    if (JSON.stringify(ma.trigger) !== JSON.stringify(mb.trigger)) return false;
  }
  return true;
}

// Towns that a building or bridge just made formable remember it (TownMaker), so that forming the town later in
// the turn shows its points set off from there. Towns made formable otherwise (a favour lowering the power
// needed) have none. Forgotten once the turn passes to someone else.
function noteTownMakers(before: GameState, after: GameState): GameState {
  const existing = townMakersOf(after);
  const makers: TownMaker[] = existing.filter((maker) => maker.faction === after.activePlayer);
  if (
    after.phase === 'Playing' &&
    (!mapsEqual(before.map, after.map) || !bridgeListsEqual(before.bridges, after.bridges))
  ) {
    const placed: {
      readonly owner: Faction;
      readonly trigger: PointsArea;
      readonly hexes: readonly number[];
    }[] = [];
    for (let hex = 0; hex < after.map.length; hex++) {
      const piece = after.map[hex] ?? null;
      const beforePiece = hex < before.map.length ? (before.map[hex] ?? null) : null;
      if (piece !== null && (beforePiece === null || !piecesEqual(beforePiece, piece))) {
        placed.push({ owner: piece.owner, trigger: { kind: 'OnHex', hex }, hexes: [hex] });
      }
    }
    for (const bridge of after.bridges) {
      if (!before.bridges.some((b) => bridgesEqual(b, bridge))) {
        placed.push({
          owner: bridge.owner,
          trigger: { kind: 'OnBridge', bridge },
          hexes: [bridge.hexA, bridge.hexB],
        });
      }
    }
    const distinctOwners = new Set<Faction>();
    for (const p of placed) {
      if (isInGame(after, p.owner)) distinctOwners.add(p.owner);
    }
    for (const faction of distinctOwners) {
      const formableBefore = formableTowns(before, faction);
      for (const town of formableTowns(after, faction)) {
        if (
          formableBefore.some((old) => old.some((h) => town.includes(h))) ||
          makers.some(
            (maker) => maker.faction === faction && maker.hexes.some((h) => town.includes(h)),
          )
        ) {
          continue; // already formable: made by something earlier
        }
        const by = placed.find((p) => p.owner === faction && p.hexes.some((h) => town.includes(h)));
        if (by !== undefined) {
          makers.push({ faction, hexes: town, trigger: by.trigger });
        }
      }
    }
  }
  return townMakerListsEqual(makers, existing)
    ? after
    : { ...after, townMakers: makers.length === 0 ? null : makers };
}

function deeperInDebt(before: PlayerState, after: PlayerState): boolean {
  return (
    (after.coins < 0 && after.coins < before.coins) ||
    (after.workers < 0 && after.workers < before.workers) ||
    after.priestDebt > before.priestDebt ||
    (after.victoryPoints < 0 && after.victoryPoints < before.victoryPoints)
  );
}

// Who is in debt or below 0 VP, and by how much ("the Giants would be in debt: -2 coins, 1 priest"). strict: only
// what Strict refuses (VP left out).
export function debtText(state: GameState, would = true, strict = false): string {
  const parts: string[] = [];
  for (const player of state.players) {
    if (!(strict ? playerOwesResources(player) : playerInDebt(player))) continue;
    const debts: string[] = [];
    if (player.coins < 0) debts.push(`${player.coins} coins`);
    if (player.workers < 0) debts.push(`${player.workers} workers`);
    if (player.priestDebt > 0) {
      debts.push(player.priestDebt === 1 ? '1 priest' : `${player.priestDebt} priests`);
    }
    if (player.victoryPoints < 0 && !strict) debts.push(`${player.victoryPoints} VP`);
    parts.push(
      `the ${name(player.faction)} ${would ? 'would be' : 'are'} in debt (${debts.join(', ')})`,
    );
  }
  return `${parts.join('; ')}.`;
}

// A warning naming every resource below zero, or no warning at all.
export function debtWarning(player: PlayerState): readonly Issue[] {
  const debts: string[] = [];
  if (player.coins < 0) debts.push(`${player.coins} coins`);
  if (player.workers < 0) debts.push(`${player.workers} workers`);
  if (player.priestDebt > 0) {
    debts.push(player.priestDebt === 1 ? '1 priest' : `${player.priestDebt} priests`);
  }
  return debts.length === 0
    ? NO_ISSUES
    : [
        {
          severity: 'Warning',
          message: `The ${name(player.faction)} are in debt: ${debts.join(', ')}.`,
        },
      ];
}

// ---------- Victory points ----------

// source and trigger: what scored them and what set that off, for the view (VictoryPointsGained); none: not shown.
export function gainVictoryPoints(
  state: GameState,
  faction: Faction,
  amount: number,
  events: GameEvent[],
  source: PointsArea | null = null,
  trigger: PointsArea | null = null,
): GameState {
  if (source !== null && source.kind === 'RoundTile') {
    state = hourglass(state, faction, amount, trigger, events); // Nafghar's Perpetual Hourglass
  }
  if (amount === 0) return state;
  const player = playerOf(state, faction);
  const gained: PlayerState = { ...player, victoryPoints: player.victoryPoints + amount };
  events.push({
    kind: 'VictoryPointsGained',
    faction,
    amount,
    newTotal: gained.victoryPoints,
    source,
    trigger,
  });
  return withPlayer(state, gained);
}

// A lasting favour effect's VP (per dwelling, per trading post) for building on the hex: each favour held from
// itself, set off from the hex.
export function favorPoints(
  state: GameState,
  faction: Faction,
  effect: (favor: FavorDefinition) => number,
  hex: number,
  events: GameEvent[],
): GameState {
  let next = state;
  for (const favor of playerOf(next, faction).favorTiles) {
    next = gainVictoryPoints(
      next,
      faction,
      effect(FAVORS[favor.id]!),
      events,
      { kind: 'Favor', id: favor.id },
      { kind: 'OnHex', hex },
    );
  }
  return next;
}

// ---------- Wording ----------

// A faction's name for messages ("Chaos Magicians").
export function name(faction: Faction | null): string {
  return faction !== null ? factionName(faction) : 'nobody';
}

export function capitalized(text: string): string {
  return text.length === 0 ? text : text[0]!.toUpperCase() + text.slice(1);
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
