import { useEffect, type MouseEvent, type PointerEvent } from 'react';
import { frameEdgeColor, PLAYER_COLORS, shadeColor } from '@art/index';
import {
  applyMove,
  bridgesLeft,
  CONFIG,
  factionBaseIncome,
  factionHasShipping,
  factionMaxShipping,
  factionMaxSpadeUpgrades,
  factionName,
  hasOffer,
  hasPassed,
  LandscapeOffer,
  playerColor,
  playerIncome,
  playerTopPriest,
  scorePreviewCultPoints,
  spadesPending,
  type BonusActionId,
  type GameState,
  type Move,
  type PlayerState,
  type ScorePreview,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  getPlayerButtonMode,
  useInteractionStore,
  type HistoryStore,
  type InteractionStore,
} from '@store/index';
import { animAnchorPanel, inFlightKey } from '@ui/anim-anchors';
import type { SelectionTarget } from '@ui/contracts';
import { CompactPlayerPanel } from './CompactPlayerPanel';
import { PlayerBuildingsBank } from './PlayerBuildingsBank';
import { PlayerEditPositionSection } from './PlayerEditPositionSection';
import { ChangelingReturnBanner } from './PlayerFanControls';
import { PlayerOwnedTilesRow } from './PlayerOwnedTilesRow';
import { PlayerPanelHeader } from './PlayerPanelHeader';
import { PlayerPowerBowls } from './PlayerPowerBowls';
import { PlayerResourcesRow } from './PlayerResourcesRow';
import { PlayerSafeEditor } from './PlayerSafeEditor';
import { resolvePlayerConfirmAction } from './player-panel-helpers';

export interface PlayerPanelViewProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly mode: 'open' | 'compact' | 'inspected';
  readonly scorePreview?: ScorePreview;
  readonly onInspectToggle?: () => void;
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

export function PlayerPanelView({
  player,
  state,
  mode,
  scorePreview,
  onInspectToggle,
  historyStore = defaultHistoryStore,
  interactionStore = defaultInteractionStore,
}: PlayerPanelViewProps) {
  const interaction = useInteractionStore(interactionStore);

  const color = playerColor(player);
  const frameHex = PLAYER_COLORS[color];
  const edgeColor = frameEdgeColor(frameHex);
  const frameTop = shadeColor(frameHex, 0.16);
  const frameBottom = shadeColor(frameHex, -0.2);

  const income = playerIncome(player);
  const baseIncome = factionBaseIncome(player.faction);
  const passed = hasPassed(state, player.faction) && state.phase !== 'Finished';
  const isActive = state.activePlayer === player.faction;
  const isFull = mode === 'open' || mode === 'inspected';
  const isSettingUp = state.phase === 'SettingUp';
  const isChoosingBonus =
    interaction.selection?.kind === 'bonus' && interaction.selection.faction === player.faction;
  const buttonMode = getPlayerButtonMode(state, player.faction, isChoosingBonus, interaction);
  const confirmAction =
    buttonMode === 'confirm'
      ? resolvePlayerConfirmAction(state, player, interaction, historyStore, interactionStore)
      : undefined;

  // In-flight animation resource offsets
  const inFlightVp = interaction.inFlightResources[inFlightKey(player.faction, 'vp')] ?? 0;
  const inFlightCoin = interaction.inFlightResources[inFlightKey(player.faction, 'coin')] ?? 0;
  const inFlightWorker = interaction.inFlightResources[inFlightKey(player.faction, 'worker')] ?? 0;
  const inFlightSpade = interaction.inFlightResources[inFlightKey(player.faction, 'spade')] ?? 0;
  const inFlightTreasure =
    interaction.inFlightResources[inFlightKey(player.faction, 'treasure')] ?? 0;

  const shownVp = player.victoryPoints - inFlightVp;
  const shownCoins = player.coins - inFlightCoin;
  const shownWorkers = player.workers - inFlightWorker;
  const shownSpadesOwed = Math.max(0, player.spadesOwed - inFlightSpade);
  const shownTreasures = Math.max(0, player.treasures - inFlightTreasure);

  // Auto-open Geologists wheel when rock move is owed or MoveRock bonus selected
  const rockMoveActive =
    player.faction === 'Geologists' &&
    isFull &&
    (player.rockMovesOwed > 0 ||
      (interaction.selection?.kind === 'bonus' &&
        interaction.selection.faction === 'Geologists' &&
        interaction.selection.bonus.action === 'MoveRock'));

  useEffect(() => {
    if (rockMoveActive && interaction.lookWheelFaction !== 'Geologists') {
      interactionStore.setLookWheelFaction('Geologists');
    }
  }, [rockMoveActive, interaction.lookWheelFaction, interactionStore]);

  const bridgesAvailable = bridgesLeft(state, player.faction);
  const topPriest = playerTopPriest(player);
  const highlightDwelling =
    isActive && (state.phase === 'PlacingDwellings' || spadesPending(state));

  const cultPreviewPts = scorePreview ? scorePreviewCultPoints(scorePreview) : 0;
  const projectedTotal = scorePreview
    ? shownVp + cultPreviewPts + scorePreview.networkPoints + scorePreview.tilePoints
    : shownVp;

  const canUpgradeShipping =
    factionHasShipping(player.faction) &&
    player.shipping < factionMaxShipping(player.faction) &&
    applyMove(state, { $type: 'UpgradeShipping', player: player.faction }).accepted;
  const canUpgradeSpades =
    player.spadeUpgrades < factionMaxSpadeUpgrades(player.faction) &&
    applyMove(state, { $type: 'UpgradeSpades', player: player.faction }).accepted;
  const canBurnPower = applyMove(state, { $type: 'BurnPower', player: player.faction }).accepted;

  const highlightShipping =
    canUpgradeShipping &&
    (hasOffer(player.landscapeOffers, LandscapeOffer.Shipping) || player.freeUpgradeOwed);
  const highlightSpades =
    canUpgradeSpades &&
    (hasOffer(player.landscapeOffers, LandscapeOffer.Spades) || player.freeUpgradeOwed);

  const canAdvancePyro =
    player.faction === 'Firewalkers' &&
    applyMove(state, { $type: 'AdvancePyro', player: player.faction }).accepted;

  const startPiecePointerDown = (event: PointerEvent<HTMLElement>, target: SelectionTarget) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    interactionStore.startDrag({
      target,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      isDragging: false,
    });
  };

  const toggleSelect = (target: SelectionTarget) => {
    const cur = interaction.selection;
    if (cur !== null && JSON.stringify(cur) === JSON.stringify(target)) {
      interactionStore.clearSelection();
    } else {
      interactionStore.select(target);
    }
  };

  const handleVpBadgeClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (state.phase === 'SettingStartingVictoryPoints') {
      const delta = event.shiftKey ? 10 : 1;
      historyStore.dispatch({
        $type: 'AdjustStartingVictoryPoints',
        player: player.faction,
        delta,
      });
      return;
    }
    if (isSettingUp) {
      const delta = event.shiftKey ? 10 : 1;
      historyStore.dispatch({
        $type: 'EditResource',
        player: player.faction,
        resource: 'VictoryPoints',
        delta,
      });
    }
  };

  const handleVpBadgeContextMenu = (event: MouseEvent<HTMLButtonElement>) => {
    if (state.phase === 'SettingStartingVictoryPoints') {
      event.preventDefault();
      event.stopPropagation();
      const delta = event.shiftKey ? -10 : -1;
      historyStore.dispatch({
        $type: 'AdjustStartingVictoryPoints',
        player: player.faction,
        delta,
      });
      return;
    }
    if (isSettingUp) {
      event.preventDefault();
      event.stopPropagation();
      const delta = event.shiftKey ? -10 : -1;
      historyStore.dispatch({
        $type: 'EditResource',
        player: player.faction,
        resource: 'VictoryPoints',
        delta,
      });
    }
  };

  const handleBonusClick = (bonus: BonusActionId) => {
    if (isSettingUp) {
      historyStore.dispatch({
        $type: 'ToggleBonusAction',
        player: player.faction,
        bonus,
      });
      return;
    }
    if (bonus.action === 'TokensToBowlThree') {
      const count = Math.min(
        CONFIG.timeTravellersTokensToBowlThree,
        Math.max(1, player.power.bowl1),
      );
      historyStore.dispatch({
        $type: 'BonusTokensToBowlThree',
        player: player.faction,
        source: bonus.source,
        count,
      });
      interactionStore.clearSelection();
      return;
    }
    const immediateMoves: Partial<Record<BonusActionId['action'], Move>> = {
      OneSpade: { $type: 'BonusSpades', player: player.faction, source: bonus.source },
      TwoSpades: { $type: 'BonusSpades', player: player.faction, source: bonus.source },
      DoubleAction: { $type: 'BonusDoubleAction', player: player.faction, source: bonus.source },
      FourPower: { $type: 'BonusFourPower', player: player.faction, source: bonus.source },
      CoinsForTradingPosts: {
        $type: 'BonusCoinsForTradingPosts',
        player: player.faction,
        source: bonus.source,
      },
    };
    const immediate = immediateMoves[bonus.action];
    if (immediate) {
      historyStore.dispatch(immediate);
      interactionStore.clearSelection();
      return;
    }
    toggleSelect({ kind: 'bonus', faction: player.faction, bonus });
    if (bonus.action === 'MoveRock') {
      interactionStore.setLookWheelFaction('Geologists');
    } else if (bonus.action === 'Shapeshift') {
      interactionStore.setLookWheelFaction('Shapeshifters');
    }
  };

  const handleBookActionClick = () => {
    if (player.faction === 'Djinni') {
      interactionStore.setDjinniSwap(!interaction.djinniSwap.active);
      return;
    }
    if (player.faction === 'Goblins') {
      interactionStore.setGoblinsChoosing(!interaction.goblinsChoosing);
      return;
    }
    if (player.faction === 'ChashDallah') {
      historyStore.dispatch({ $type: 'AdvanceIncomeTrack', player: player.faction });
      return;
    }
    if (player.faction === 'Treasurers') {
      if (isSettingUp) {
        interactionStore.setSafeEditorOpen(!interaction.safeEditorOpen);
      }
      return;
    }
    if (
      player.faction === 'Engineers' ||
      player.faction === 'Architects' ||
      player.faction === 'Atlanteans'
    ) {
      historyStore.dispatch({ $type: 'BuildBridge', player: player.faction });
    }
  };

  if (!isFull) {
    return (
      <CompactPlayerPanel
        player={player}
        state={state}
        frameHex={frameHex}
        edgeColor={edgeColor}
        frameTop={frameTop}
        frameBottom={frameBottom}
        passed={passed}
        isSettingUp={isSettingUp}
        shownVp={shownVp}
        shownCoins={shownCoins}
        shownWorkers={shownWorkers}
        projectedTotal={projectedTotal}
        scorePreview={scorePreview}
        buttonMode={buttonMode}
        confirmAction={confirmAction}
        onInspectToggle={onInspectToggle}
        onVpClick={handleVpBadgeClick}
        onVpContextMenu={handleVpBadgeContextMenu}
        historyStore={historyStore}
      />
    );
  }

  const hasMiniWheel =
    player.faction === 'Geologists' ||
    player.faction === 'Riverwalkers' ||
    player.faction === 'Shapeshifters';

  const wheelHighlighted =
    rockMoveActive ||
    (player.faction === 'Riverwalkers' && player.priestChoicesOwed > 0) ||
    (player.faction === 'Shapeshifters' &&
      (hasOffer(player.landscapeOffers, LandscapeOffer.Shapeshift) ||
        (interaction.selection?.kind === 'bonus' &&
          interaction.selection.faction === 'Shapeshifters' &&
          interaction.selection.bonus.action === 'Shapeshift')));

  const isGoblinsTreasureRowMode =
    interaction.goblinsChoosing && isActive && player.faction === 'Goblins';

  return (
    <article
      data-anim-anchor={animAnchorPanel(player.faction)}
      aria-label={`${factionName(player.faction)} player board`}
      className={`relative rounded-[11px] p-[4px] ${
        mode === 'inspected' ? 'z-30 shadow-2xl' : 'z-10'
      } ${passed ? 'opacity-65' : ''}`}
      style={{
        background: `linear-gradient(180deg, ${frameTop} 0%, ${frameHex} 50%, ${frameBottom} 100%)`,
        boxShadow: `0 0 0 1.5px ${edgeColor}, 0 6px 18px rgba(0,0,0,0.6)`,
      }}
    >
      <div
        className="flex flex-col gap-2 rounded-[7px] bg-[#18222d] p-2.5"
        style={{ boxShadow: `inset 0 0 0 1px ${edgeColor}66` }}
      >
        <PlayerPanelHeader
          player={player}
          state={state}
          mode={mode}
          frameHex={frameHex}
          edgeColor={edgeColor}
          passed={passed}
          isSettingUp={isSettingUp}
          income={income}
          shownVp={shownVp}
          projectedTotal={projectedTotal}
          scorePreview={scorePreview}
          canAdvancePyro={canAdvancePyro}
          buttonMode={buttonMode}
          confirmAction={confirmAction}
          onInspectToggle={onInspectToggle}
          onVpClick={handleVpBadgeClick}
          onVpContextMenu={handleVpBadgeContextMenu}
          historyStore={historyStore}
        />

        <ChangelingReturnBanner
          player={player}
          interaction={interaction}
          historyStore={historyStore}
          interactionStore={interactionStore}
        />

        <PlayerResourcesRow
          player={player}
          state={state}
          income={income}
          isSettingUp={isSettingUp}
          shownCoins={shownCoins}
          shownWorkers={shownWorkers}
          shownSpadesOwed={shownSpadesOwed}
          topPriest={topPriest}
          bridgesAvailable={bridgesAvailable}
          canUpgradeShipping={canUpgradeShipping}
          canUpgradeSpades={canUpgradeSpades}
          highlightShipping={highlightShipping}
          highlightSpades={highlightSpades}
          hasMiniWheel={hasMiniWheel}
          wheelHighlighted={wheelHighlighted}
          interaction={interaction}
          historyStore={historyStore}
          interactionStore={interactionStore}
          onToggleSelect={toggleSelect}
          onStartPiecePointerDown={startPiecePointerDown}
        />

        <PlayerPowerBowls
          player={player}
          state={state}
          isSettingUp={isSettingUp}
          canBurnPower={canBurnPower}
          historyStore={historyStore}
        />

        {isSettingUp && mode === 'open' && (
          <PlayerEditPositionSection
            player={player}
            passed={passed}
            topPriest={topPriest}
            interaction={interaction}
            historyStore={historyStore}
            onToggleSelect={toggleSelect}
          />
        )}

        <PlayerBuildingsBank
          player={player}
          state={state}
          color={color}
          baseIncome={baseIncome}
          isActive={isActive}
          isSettingUp={isSettingUp}
          highlightDwelling={highlightDwelling}
          isGoblinsTreasureRowMode={isGoblinsTreasureRowMode}
          interaction={interaction}
          historyStore={historyStore}
          interactionStore={interactionStore}
          onToggleSelect={toggleSelect}
          onStartPiecePointerDown={startPiecePointerDown}
        />

        <PlayerSafeEditor
          player={player}
          state={state}
          isSettingUp={isSettingUp}
          interaction={interaction}
          historyStore={historyStore}
          interactionStore={interactionStore}
        />

        <PlayerOwnedTilesRow
          player={player}
          state={state}
          isSettingUp={isSettingUp}
          shownTreasures={shownTreasures}
          isGoblinsTreasureRowMode={isGoblinsTreasureRowMode}
          interaction={interaction}
          historyStore={historyStore}
          interactionStore={interactionStore}
          onBonusClick={handleBonusClick}
          onBookActionClick={handleBookActionClick}
        />
      </div>
    </article>
  );
}
