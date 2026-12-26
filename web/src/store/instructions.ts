import {
  applyMove,
  CONFIG,
  customLayout,
  factionName,
  FEWEST_PASS_TILES,
  formableTowns,
  gameOptionsOf,
  hasLandscape,
  hasOffer,
  hasPassed,
  isInGame,
  isMidAction,
  isPlanning,
  isStartingStepsTurn,
  LANDSCAPES_CONFIG,
  landscapeIdeaOf,
  landscapeName,
  LandscapeOffer,
  landscapeHex,
  lateTerrainChooser,
  layoutHexCount,
  layoutNeighbors,
  mapShortfall,
  MOST_PASS_TILES,
  officialLandscapeName,
  playerKind,
  playerOf,
  playerStrongholdBuilt,
  riverTowns,
  setupIssues,
  spadedLandscapeTargets,
  spadesPending,
  turnQueue,
  withPlayer,
  type Faction,
  type GameOptions,
  type GameState,
  type Move,
  type PlayerState,
} from '@core/index';
import {
  DEFAULT_GAME_SETUP_DRAFT,
  type GameSetupDraft,
  type PlayerButtonMode,
} from '@ui/contracts';
import type { InteractionSnapshot } from './interaction-store';

function who(faction: Faction | null): string {
  return faction !== null ? factionName(faction) : 'nobody';
}

function owing(state: GameState, predicate: (player: PlayerState) => boolean): PlayerState | null {
  return state.players.find(predicate) ?? null;
}

function mirageOwing(state: GameState): PlayerState | null {
  if (state.phase !== 'Playing' && state.phase !== 'RoundEndSpades') return null;
  return state.players.find((player) => player.mirageRecallsOwed > 0) ?? null;
}

function owedChoiceWaiting(state: GameState): boolean {
  return state.players.some(
    (player) => player.priestChoicesOwed > 0 || player.tokenOfferOwed || player.cultStepsToPay > 0,
  );
}

function terrainChooser(state: GameState): PlayerState | null {
  if (state.phase === 'ChoosingFactions') {
    return (
      state.players.find((player) => {
        const kind = playerKind(player);
        return (kind === 'Ice' || kind === 'Variable') && player.startingTerrain === null;
      }) ?? null
    );
  }
  if (state.phase === 'ChoosingSpecialTerrain') {
    const late = lateTerrainChooser(state);
    return (
      state.players.find((player) => playerKind(player) === 'Volcano' && player.faction === late) ??
      null
    );
  }
  return null;
}

function landscapeOfferHexes(state: GameState): readonly number[] {
  if (
    state.phase !== 'Playing' ||
    !spadesPending(state) ||
    state.activePlayer === null ||
    playerOf(state, state.activePlayer).spadesOwed !== 0 ||
    owedChoiceWaiting(state)
  ) {
    return [];
  }
  return spadedLandscapeTargets(state, state.activePlayer);
}

function altarVolcanoHexes(state: GameState): readonly number[] {
  if (state.phase !== 'RoundEndSpades' || state.activePlayer !== 'Acolytes') return [];
  if (playerOf(state, 'Acolytes').cultStepsOwed <= 0) return [];
  const altar = landscapeHex(state, 'Acolytes');
  if (altar === null) return [];
  return layoutNeighbors(state.layout, altar).filter(
    (hex) => applyMove(state, { $type: 'AltarVolcano', player: 'Acolytes', hex }).accepted,
  );
}

function riverTownsNow(state: GameState) {
  if (
    state.phase !== 'Playing' ||
    state.activePlayer !== 'Mermaids' ||
    spadesPending(state) ||
    playerOf(state, 'Mermaids').bridgesOwed > 0 ||
    state.powerOffers.length > 0 ||
    formableTowns(state, 'Mermaids').length > 0
  ) {
    return [];
  }
  return riverTowns(state, 'Mermaids');
}

function onlyLandscapeOffersWaiting(state: GameState, faction: Faction): boolean {
  if (state.phase !== 'Playing' || state.activePlayer !== faction || !isInGame(state, faction)) {
    return false;
  }
  const player = playerOf(state, faction);
  if (player.landscapeOffers === LandscapeOffer.None) return false;
  const cleared = withPlayer(state, { ...player, landscapeOffers: LandscapeOffer.None });
  return !isMidAction(cleared, faction);
}

function passTilesInstruction(state: GameState): string {
  const count = state.passTileBank.length;
  if (gameOptionsOf(state).calculator) {
    return count >= FEWEST_PASS_TILES
      ? `Click more pass tiles, or click confirm (${count} chosen)`
      : `Click the pass tiles in this game (${count} chosen, at least ${FEWEST_PASS_TILES})${count === 0 ? ' - or proceed with all' : ''}`;
  }
  if (count < FEWEST_PASS_TILES) {
    return `Click the pass tiles in this game (${count} chosen, at least ${FEWEST_PASS_TILES}: ${CONFIG.extraPassTiles} more than the factions)`;
  }
  return count < MOST_PASS_TILES
    ? `Click more pass tiles, or click confirm for ${count - CONFIG.extraPassTiles} factions (${count} pass tiles)`
    : `Click confirm for ${count - CONFIG.extraPassTiles} factions (${count} pass tiles)`;
}

function winnerText(winners: readonly Faction[]): string {
  if (winners.length === 1) {
    return `The ${who(winners[0]!)} win!`;
  }
  return `Tie between the ${winners.map((winner) => who(winner)).join(' and the ')}.`;
}

function nafgharFanInstruction(state: GameState, interaction?: InteractionSnapshot): string | null {
  if (state.safeTakeOut !== null) {
    const most = state.safeTakeOut;
    const chosen = interaction?.safeTakeOut ?? { coins: most.coins, workers: most.workers };
    return `${who('Treasurers')} may take up to ${most.coins} coin(s) and ${most.workers} worker(s) out of their Safe, doubled (${landscapeName(state, 'Treasurers')}): taking ${chosen.coins} and ${chosen.workers} — adjust under the Safe, then click confirm`;
  }
  const djinni = mirageOwing(state);
  if (djinni !== null) {
    return `${who(djinni.faction)} may take a priest back from the cult board (${landscapeName(state, djinni.faction)}): click a lit priest (or click confirm to leave them)`;
  }
  if (
    state.phase === 'Playing' &&
    state.activePlayer === 'Wisps' &&
    isInGame(state, 'Wisps') &&
    playerOf(state, 'Wisps').lakeDwellingOwed &&
    playerOf(state, 'Wisps').landscapeIdea === 1 &&
    !hasLandscape(state, 'Wisps') &&
    landscapeIdeaOf(state, 'Wisps') !== null
  ) {
    return `${who('Wisps')} may place their free dwelling on a Lake hex, or drag their ${landscapeName(state, 'Wisps')} onto one instead (or click confirm to skip)`;
  }
  return null;
}

function fanInstruction(state: GameState, interaction?: InteractionSnapshot): string | null {
  if (lateTerrainChooser(state) === 'Changelings') {
    return interaction?.changelingB
      ? `${who('Changelings')} must choose their C terrain: click it on the wheel (${interaction.changelingB} again to unchoose)`
      : `${who('Changelings')} must choose their B and C terrains: click B on the wheel`;
  }
  if (state.treasuryOffer !== null && isInGame(state, 'Treasurers')) {
    return playerStrongholdBuilt(playerOf(state, 'Treasurers'))
      ? `${who('Treasurers')} may put what they just received in their Safe (convert first if wanted): click it above the Safe, then click confirm`
      : `${who('Treasurers')} may put what they just received in their Safe: click it above the Safe, then click confirm`;
  }
  const nafghar = nafgharFanInstruction(state, interaction);
  if (nafghar !== null) return nafghar;

  if (isStartingStepsTurn(state) && state.activePlayer !== null) {
    return `${who(state.activePlayer)} must take their starting steps: click a track`;
  }
  if (isInGame(state, 'Atlanteans') && playerOf(state, 'Atlanteans').startingTownOwed) {
    return `${who('Atlanteans')} must take a key token for their starting town: click one`;
  }
  if (state.phase === 'PlacingDwellings' && state.activePlayer === 'Atlanteans') {
    return `${who('Atlanteans')} must place their stronghold`;
  }
  if (
    (state.phase !== 'Playing' && state.phase !== 'RoundEndSpades') ||
    state.activePlayer === null
  ) {
    return null;
  }
  const active = state.activePlayer;
  const me = playerOf(state, active);
  if (interaction?.emberFlow) {
    return interaction.emberFlow.bridging
      ? `${who(active)} may take a free bridge: click a lit spot, then click confirm`
      : `${who(active)}: click lit hexes for the lava's path, then click confirm (click the last hex again to take it back)`;
  }
  if (me.lavaOwed + me.lavaOwedAny > 0) {
    return `${who(active)} must place ${me.lavaOwed + me.lavaOwedAny} lava: click a lit structure`;
  }
  if (me.rockMovesOwed > 0) {
    return `${who(active)} may move a rock: click a lit terrain on their wheel (or click confirm to give it up)`;
  }
  if (me.lakeDwellingOwed) {
    return `${who(active)} may build a free dwelling: click a lit Lake hex (or click confirm to decline)`;
  }
  if (me.iceMassesOwed !== null && me.iceMassesOwed.length > 0) {
    return `${who(active)} may build a free dwelling on each mass of Ice (${me.iceMassesOwed.length} left): click a lit hex (or click confirm to decline)`;
  }
  if (me.freeUpgradeOwed) {
    return `${who(active)} may take a free shipping or spade step: click one`;
  }
  return null;
}

function landscapeInstruction(
  state: GameState,
  me: PlayerState,
  interaction?: InteractionSnapshot,
): string | null {
  const actor = who(me.faction);
  const name = landscapeName(state, me.faction);
  const offers = me.landscapeOffers;

  if (me.witchesTownBonusHex !== null) {
    return interaction?.witchesTownStepsChosen
      ? `${actor}: click a lit track for ${LANDSCAPES_CONFIG.witchesTownSteps} steps (anywhere else: back)`
      : `${actor} must choose their town bonus: click ${CONFIG.witchesTownVictoryPoints} VP or ${LANDSCAPES_CONFIG.witchesTownSteps} cult steps over the key`;
  }
  if (hasOffer(offers, LandscapeOffer.Portal)) {
    return `${actor} may place their ${name} on any free Wasteland: click a lit hex (or click confirm to skip)`;
  }
  if (hasOffer(offers, LandscapeOffer.Shapeshift)) {
    return `${actor} may move their home for free (${name}): click a lit terrain on their wheel (or click confirm to skip)`;
  }
  if (hasOffer(offers, LandscapeOffer.Shipping) || hasOffer(offers, LandscapeOffer.Spades)) {
    const what =
      hasOffer(offers, LandscapeOffer.Shipping) && hasOffer(offers, LandscapeOffer.Spades)
        ? 'shipping and spades'
        : hasOffer(offers, LandscapeOffer.Shipping)
          ? 'shipping'
          : 'spades';
    return `${actor} may upgrade ${what} without a priest (${name}): click a lit box (or click confirm to skip)`;
  }
  if (hasOffer(offers, LandscapeOffer.IncomeSteps)) {
    return `${actor} may take ${me.flockingStepsLeft} more income step(s) without the coins (${name}): click their book (or click confirm to stop)`;
  }
  if (hasOffer(offers, LandscapeOffer.CovenantFavor)) {
    return `${actor} may take a 3-step favor of a cult they are on 0 in (${name}): click a lit favor (or click confirm to skip)`;
  }
  if (landscapeOfferHexes(state).length > 0) {
    return `${actor} may build a dwelling or lay their ${name}: click a highlighted hex, or the lit piece (anywhere else: no)`;
  }
  return null;
}

function baseInstruction(
  state: GameState,
  draft: GameSetupDraft,
  interaction?: InteractionSnapshot,
): string {
  const options = gameOptionsOf(state);
  const me =
    state.activePlayer !== null && isInGame(state, state.activePlayer)
      ? playerOf(state, state.activePlayer)
      : null;
  const round = `Round ${state.round} of ${CONFIG.rounds}`;

  if (state.phase === 'ChoosingMap' && interaction?.customMapEditor.open) {
    const count = layoutHexCount(customLayout(interaction.customMapEditor.shape));
    const missing = mapShortfall(interaction.customMapEditor.terrains.slice(0, count));
    const still =
      missing.length === 0
        ? 'ready: click Proceed'
        : `still needed: ${missing.map((m) => `${m.missing} ${m.terrain}`).join(', ')}`;
    return `Custom map: choose a terrain brush, then click or drag over hexes · ${still}`;
  }

  if (options.fanFactions) {
    const fan = fanInstruction(state, interaction);
    if (fan !== null) return fan;
  }

  switch (state.phase) {
    case 'ChoosingGame':
      return draft.gameSelected ? 'Click confirm to start with these options' : 'Choose a game';
    case 'ChoosingMap':
      return 'Choose a map';
    case 'ChoosingRoundTiles':
      return state.chosenRoundTiles.length === CONFIG.rounds
        ? 'Round tiles set: click confirm'
        : `Click the round tiles in round order (${state.chosenRoundTiles.length} of ${CONFIG.rounds})${
            options.calculator && state.chosenRoundTiles.length === 0 ? ' - or proceed without' : ''
          }`;
    case 'ChoosingPassTiles':
      return passTilesInstruction(state);
    case 'ChoosingFactions': {
      const choosing = terrainChooser(state);
      if (choosing !== null) {
        return `${who(choosing.faction)} must choose their starting terrain`;
      }
      const favorOwing = owing(state, (p) => p.favorsOwed > 0);
      if (favorOwing !== null) {
        return `${who(favorOwing.faction)} must choose a favor: click a lit one`;
      }
      const archivists = owing(state, (p) => p.extraBankTileOwed);
      if (archivists !== null) {
        return `${who(archivists.faction)} must add a pass tile to the bank: click one`;
      }
      return state.players.length >= state.factionCount
        ? 'Factions chosen: click confirm'
        : `Click the factions in turn order (${state.players.length} of ${state.factionCount})`;
    }
    case 'ChoosingSpecialTerrain':
      return `${who(terrainChooser(state)?.faction ?? null)} must choose their starting terrain`;
    case 'SettingStartingVictoryPoints':
      return 'Set starting VPs - (shift) left/right click VP icon to increase/decrease';
    case 'PlacingDwellings':
      return `${who(state.activePlayer)} must place a starting dwelling`;
    case 'PickingPassTiles':
      return `${who(state.activePlayer)} must pick a pass tile`;
    case 'Finished':
      return `Game over. ${winnerText(state.winners)}`;
    case 'RoundEndSpades': {
      const walkers = owing(state, (p) => p.priestChoicesOwed > 0);
      if (walkers !== null) {
        return `${who(walkers.faction)} must unlock a terrain (click a lit one on their wheel) or take the priest (click anywhere else)`;
      }
      if (me !== null && me.cultStepsOwed > 0) {
        const hint =
          altarVolcanoHexes(state).length > 0
            ? `, or a lit hex to make it Volcano (${officialLandscapeName('Acolytes')})`
            : '';
        return `End of round ${state.round}: ${who(me.faction)} must take ${me.cultStepsOwed} cult step(s): click a track${hint}`;
      }
      if (me !== null) {
        return `End of round ${state.round}: ${who(me.faction)} may use ${me.spadesOwed} free spade(s): click a hex (or click confirm to stop)`;
      }
      return '';
    }
    case 'Playing': {
      const walkers = owing(state, (p) => p.priestChoicesOwed > 0);
      if (walkers !== null) {
        return `${who(walkers.faction)} must unlock a terrain (click a lit one on their wheel) or take the priest (click anywhere else)`;
      }
      if (me === null) return '';
      break;
    }
    default:
      return '';
  }

  // Playing: whatever is owed first, then the turn itself.
  const shifters = owing(state, (p) => p.tokenOfferOwed);
  if (shifters !== null) {
    return `${who(shifters.faction)} may pay 1 VP for a new power token in bowl III: click the lit bowl to accept, anywhere else (or confirm) to decline`;
  }
  if (state.powerOffers.length > 0) {
    return `${who(state.powerOffers[0]!.player)} may gain power: click the chip to accept, anywhere else on the map to decline`;
  }
  const favored = owing(state, (p) => p.favorsOwed > 0);
  if (favored !== null) {
    return `${who(favored.faction)} must choose a favor`;
  }
  if (me.cultStepsToPay > 0) {
    return `${who(me.faction)} must pay ${me.cultStepsToPay} steps for the Volcano: click a lit track`;
  }
  const landscape = landscapeInstruction(state, me, interaction);
  if (landscape !== null) return landscape;

  if (spadesPending(state) && me.spadesOwed > 0) {
    return `${who(me.faction)} may use ${me.spadesOwed} free spade(s): click a hex (or click confirm to stop)`;
  }
  if (spadesPending(state)) {
    return `${who(me.faction)} may build a dwelling: click a highlighted hex, or drag their dwelling onto one (anywhere else: no)`;
  }
  if (me.bridgesOwed > 0 && me.bridgesOptional) {
    return `${who(me.faction)} may place ${me.bridgesOwed} free bridge(s): drag one from their supply to a highlighted spot (or click confirm to stop)`;
  }
  if (me.bridgesOwed > 0) {
    return `${who(me.faction)} must place their bridge: drag it from their supply to a highlighted spot`;
  }
  if (formableTowns(state, me.faction).length > 0) {
    return `${who(me.faction)} must form a town: drag a key token onto a highlighted hex`;
  }
  const stepper = owing(state, (p) => p.cultStepsOwed > 0);
  if (stepper !== null) {
    return stepper.faction === 'Cultists'
      ? `${who(stepper.faction)} must take a cult step: click a track (or click confirm to give it up)`
      : `${who(stepper.faction)} must take a cult step: click a track`;
  }
  if (me.topStepChoiceOwed) {
    return `${who(me.faction)} must choose where their key goes: click a track to take to the top`;
  }
  if (me.passTileOwed) {
    return `${who(me.faction)} must pick a new pass tile from the bank`;
  }
  if ((me.powerHeld > 0 || me.tokensHeld > 0) && state.powerOffers.length === 0) {
    return me.powerHeld > 0
      ? `${who(me.faction)} may take their stronghold's ${me.powerHeld} power: click confirm (or it comes when the turn ends)`
      : `${who(me.faction)} may take their stronghold's ${me.tokensHeld} power tokens: click confirm (or they come when the turn ends)`;
  }
  if (me.priestExchangesLeft > 0) {
    return `${who(me.faction)} may exchange up to ${me.priestExchangesLeft} more workers for priests: drag workers onto their priests (or click confirm when done)`;
  }
  if (state.actionsOwed === 2) {
    return `${round}: ${who(me.faction)} take two actions: take the first (or click pass tile)`;
  }
  if (state.actionsOwed === 1 && !state.actionTaken) {
    return `${who(me.faction)} may take their second action (or click confirm to end turn)`;
  }
  if (riverTownsNow(state).length > 0) {
    return `${state.actionTaken ? '' : `${round}: `}${who(me.faction)} may form a river town: drag a key token onto a highlighted river hex`;
  }
  if (state.actionTaken && applyMove(state, { $type: 'EndTurn', player: me.faction }).accepted) {
    return options.calculator && !hasPassed(state, me.faction)
      ? `${round}: Take an action (or click pass tile)`
      : 'Click confirm to end turn';
  }
  if (state.actionTaken) {
    return `${who(me.faction)} must finish their action`;
  }
  return `${round}: Take an action (or click pass tile)`;
}

export function draftToGameOptions(draft: GameSetupDraft): GameOptions {
  return {
    variableTurnOrder: draft.variableTurnOrder,
    miniExpansion: draft.miniExpansion,
    fireAndIce: draft.fireAndIce,
    finalScoring: draft.fireAndIce ? draft.finalScoring : null,
    startingMode: draft.startingMode,
    setUpInProgress: draft.setUpInProgress,
    calculator: draft.calculator,
    landscapes: draft.landscapes,
    fanFactions: draft.fanFactions,
    calculatorStrict: draft.calculator && draft.calculatorStrict,
    landscapeSet: draft.landscapeSet,
    fanFactionLandscapes: draft.fanFactions && draft.landscapes && draft.nafgharLandscapes,
  };
}

/**
 * Top-line instruction for the current game state, matching Godot's `Main.TopLine` + `Instruction`.
 */
export function getInstruction(
  state: GameState,
  draft: GameSetupDraft = DEFAULT_GAME_SETUP_DRAFT,
  interaction?: InteractionSnapshot,
): string {
  if (state.phase === 'SettingUp') {
    return `Setting up: ${who(state.activePlayer)} selected`;
  }
  if (state.phase === 'OrderingTurns') {
    return `Round ${state.round} of ${CONFIG.rounds}: click the boards in turn order, first to act first`;
  }
  const line = baseInstruction(state, draft, interaction);
  if (!isPlanning(state) || state.phase !== 'Playing' || gameOptionsOf(state).calculator) {
    return line;
  }
  return line.startsWith('Round ') ? `Free: ${who(state.activePlayer)} selected` : `Free: ${line}`;
}

/**
 * Whose player panel is expanded in full, matching Godot's `MainPieces.OpenFaction`.
 */
export function getOpenFaction(state: GameState): Faction | null {
  if (
    (state.treasuryOffer !== null || state.safeTakeOut !== null) &&
    state.phase !== 'SettingUp' &&
    isInGame(state, 'Treasurers')
  ) {
    return 'Treasurers';
  }
  if (state.players.some((p) => p.priestChoicesOwed > 0) && state.treasuryOffer === null) {
    return state.players.find((p) => p.priestChoicesOwed > 0)!.faction;
  }
  return state.activePlayer;
}

/**
 * Vertical panel stack order from top to bottom, matching Godot's `MainPieces.RenderPanels`.
 */
export function getPanelStackOrder(state: GameState): readonly Faction[] {
  const fixedStack =
    state.phase === 'SettingUp' || state.phase === 'OrderingTurns' || isPlanning(state);

  const fallbackOrder = (): readonly Faction[] =>
    state.turnOrder.length > 0 ? state.turnOrder : state.players.map((player) => player.faction);

  if (fixedStack) {
    return fallbackOrder();
  }

  let stack: readonly Faction[];
  if (gameOptionsOf(state).variableTurnOrder || state.activePlayer === null) {
    const queue = turnQueue(state);
    const passed = state.passOrder.filter((faction) => !queue.includes(faction));
    stack = [...queue, ...passed];
  } else {
    const idx = state.turnOrder.indexOf(state.activePlayer);
    if (idx < 0) {
      stack = state.turnOrder;
    } else {
      const count = state.turnOrder.length;
      stack = Array.from({ length: count }, (_, i) => state.turnOrder[(idx + i) % count]!);
    }
  }

  if (stack.length === 0) {
    return fallbackOrder();
  }
  return stack;
}

/**
 * What a faction's player button shows, matching Godot's `Main.PlayerButtonMode`.
 */
export function getPlayerButtonMode(
  state: GameState,
  faction: Faction,
  choosingBonus: boolean,
  interaction?: InteractionSnapshot,
): PlayerButtonMode {
  const options = gameOptionsOf(state);

  if (options.fanFactions) {
    if (state.safeTakeOut !== null) {
      return faction === 'Treasurers' ? 'confirm' : 'hidden';
    }
    const mirage = mirageOwing(state);
    if (mirage !== null && mirage.faction === faction) {
      return 'confirm';
    }
    if (state.treasuryOffer !== null) {
      return faction === 'Treasurers' ? 'confirm' : 'hidden';
    }
    if (state.phase === 'Playing' && state.activePlayer === faction && isInGame(state, faction)) {
      const player = playerOf(state, faction);
      if (interaction?.emberFlow && faction === 'KingdomOfEmber') {
        return 'confirm';
      }
      if (
        interaction?.selection?.kind === 'bonus' &&
        interaction.selection.faction === faction &&
        interaction.selection.bonus.action === 'RiverTokens'
      ) {
        return 'confirm';
      }
      if (
        player.lakeDwellingOwed ||
        (player.iceMassesOwed !== null && player.iceMassesOwed.length > 0) ||
        player.rockMovesOwed > 0
      ) {
        return 'confirm';
      }
    }
  }

  if (!choosingBonus && onlyLandscapeOffersWaiting(state, faction)) {
    return 'confirm';
  }

  if (
    options.calculator &&
    state.phase === 'Playing' &&
    state.activePlayer === faction &&
    !hasPassed(state, faction)
  ) {
    return choosingBonus || isMidAction(state, faction) ? 'waiting' : 'blank';
  }

  if (state.phase === 'OrderingTurns') {
    if (hasPassed(state, faction)) return 'hidden';
    return (state.startOrder?.includes(faction) ?? false) ? 'confirm' : 'waiting';
  }

  if (state.phase !== 'Playing' || state.activePlayer !== faction) {
    return 'hidden';
  }

  if (!choosingBonus && applyMove(state, { $type: 'EndTurn', player: faction }).accepted) {
    return 'confirm';
  }

  return state.actionTaken || choosingBonus || isMidAction(state, faction) ? 'waiting' : 'blank';
}

function playStepMove(state: GameState, interaction?: InteractionSnapshot): Move | null {
  if (state.safeTakeOut !== null && isInGame(state, 'Treasurers')) {
    const chosen = interaction?.safeTakeOut ?? {
      coins: state.safeTakeOut.coins,
      workers: state.safeTakeOut.workers,
    };
    return {
      $type: 'TakeFromSafe',
      player: 'Treasurers',
      coins: chosen.coins,
      workers: chosen.workers,
    };
  }
  const mirage = mirageOwing(state);
  if (mirage !== null) {
    return { $type: 'RecallPriest', player: mirage.faction };
  }
  if (state.treasuryOffer !== null && isInGame(state, 'Treasurers')) {
    const chosen = state.treasuryChosen ?? { coins: 0, workers: 0, priests: 0, power: 0 };
    return {
      $type: 'StoreInTreasury',
      player: 'Treasurers',
      coins: chosen.coins,
      workers: chosen.workers,
      priests: chosen.priests,
    };
  }
  if (state.activePlayer === null || !isInGame(state, state.activePlayer)) return null;
  const active = state.activePlayer;
  const player = playerOf(state, active);

  if (
    interaction?.selection?.kind === 'bonus' &&
    interaction.selection.faction === active &&
    interaction.selection.bonus.action === 'RiverTokens'
  ) {
    return {
      $type: 'BonusRiverTokens',
      player: active,
      source: interaction.selection.bonus.source,
      hexA: interaction.wyrmRiverFirst,
    };
  }
  if (
    player.lakeDwellingOwed ||
    (player.iceMassesOwed !== null && player.iceMassesOwed.length > 0)
  ) {
    return { $type: 'SkipFreeDwelling', player: active };
  }
  if (player.bridgesOptional && player.bridgesOwed > 0) {
    return { $type: 'SkipBridges', player: active };
  }
  if (spadesPending(state) || player.rockMovesOwed > 0) {
    return { $type: 'FinishSpades', player: active };
  }
  if (player.priestExchangesLeft > 0) {
    return { $type: 'FinishPriestExchange', player: active };
  }
  if (active === 'Cultists' && player.cultStepsOwed > 0 && state.powerOffers.length === 0) {
    return { $type: 'DeclineCultStep', player: active };
  }
  if (player.tokenOfferOwed) {
    return { $type: 'AnswerTokenOffer', player: active, accept: false };
  }
  if ((player.powerHeld > 0 || player.tokensHeld > 0) && state.powerOffers.length === 0) {
    return { $type: 'TakeHeldPower', player: active };
  }
  if (onlyLandscapeOffersWaiting(state, active)) {
    return { $type: 'DeclineLandscapeBonus', player: active };
  }
  if (
    state.phase === 'Playing' &&
    (!gameOptionsOf(state).calculator || hasPassed(state, active)) &&
    applyMove(state, { $type: 'EndTurn', player: active }).accepted
  ) {
    return { $type: 'EndTurn', player: active };
  }
  return null;
}

/**
 * The move (or `'openEndgame'`) triggered by pressing the top step button, or `null` if disabled.
 */
export function getTopStepAction(
  state: GameState,
  draft: GameSetupDraft = DEFAULT_GAME_SETUP_DRAFT,
  interaction?: InteractionSnapshot,
): Move | 'openEndgame' | null {
  switch (state.phase) {
    case 'ChoosingGame': {
      if (!draft.gameSelected) return null;
      const move: Move = {
        $type: 'ChooseGame',
        game: 'TerraMystica',
        options: draftToGameOptions(draft),
      };
      return applyMove(state, move).accepted ? move : null;
    }
    case 'ChoosingRoundTiles': {
      const move: Move = { $type: 'ConfirmRoundTiles' };
      return applyMove(state, move).accepted ? move : null;
    }
    case 'ChoosingPassTiles': {
      const move: Move = { $type: 'ConfirmPassTiles' };
      return applyMove(state, move).accepted ? move : null;
    }
    case 'ChoosingFactions': {
      const move: Move = { $type: 'ConfirmFactions' };
      return applyMove(state, move).accepted ? move : null;
    }
    case 'SettingStartingVictoryPoints': {
      const move: Move = { $type: 'StartGame' };
      return applyMove(state, move).accepted ? move : null;
    }
    case 'SettingUp': {
      if (setupIssues(state).length > 0) return null;
      const move: Move = { $type: 'FinishSetup' };
      return applyMove(state, move).accepted ? move : null;
    }
    case 'Playing':
    case 'RoundEndSpades': {
      const move = playStepMove(state, interaction);
      return move !== null && applyMove(state, move).accepted ? move : null;
    }
    case 'Finished':
      return 'openEndgame';
    default:
      return null;
  }
}

/**
 * Visual mode for the top bar's step button, matching Godot's `MainStepButton.StepMode`.
 */
export function getTopStepButtonMode(
  state: GameState,
  draft: GameSetupDraft = DEFAULT_GAME_SETUP_DRAFT,
  endgameOpen = false,
  interaction?: InteractionSnapshot,
): PlayerButtonMode {
  switch (state.phase) {
    case 'ChoosingGame':
      return draft.gameSelected ? 'confirm' : 'waiting';
    case 'ChoosingRoundTiles':
    case 'ChoosingPassTiles':
    case 'ChoosingFactions':
      return getTopStepAction(state, draft, interaction) !== null ? 'confirm' : 'waiting';
    case 'SettingStartingVictoryPoints':
      return 'confirm';
    case 'ChoosingSpecialTerrain':
    case 'ChoosingMap':
    case 'PlacingDwellings':
    case 'PickingPassTiles':
    case 'OrderingTurns':
      return 'waiting';
    case 'SettingUp':
      return setupIssues(state).length === 0 ? 'confirm' : 'waiting';
    case 'Playing':
    case 'RoundEndSpades': {
      const action = getTopStepAction(state, draft, interaction);
      if (action !== null && action !== 'openEndgame') {
        return 'confirm';
      }
      return state.phase === 'RoundEndSpades' ? 'waiting' : 'blank';
    }
    case 'Finished':
      return endgameOpen ? 'waiting' : 'confirm';
    default:
      return 'blank';
  }
}
