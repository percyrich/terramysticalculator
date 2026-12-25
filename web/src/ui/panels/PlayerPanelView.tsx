import { useEffect, useState, type MouseEvent, type PointerEvent } from 'react';
import {
  BOWL_EDGES,
  BOWL_FILLS,
  factionLandscapeUrl,
  factionPortraitUrl,
  FRAME_COLORS,
  frameEdgeColor,
  PLAYER_COLORS,
  shadeColor,
  TERRAIN_COLORS,
  type IconId,
} from '@art/index';
import {
  applyMove,
  bonusActionIdsEqual,
  bridgeEdges,
  bridgesLeft,
  changelingTerrain,
  CONFIG,
  createPiece,
  describeBonusAction,
  describePassTile,
  factionBaseIncome,
  factionBuildingCost,
  factionHasShipping,
  factionMaxShipping,
  factionMaxSpadeUpgrades,
  factionName,
  factionSlotIncome,
  FACTIONS,
  gameOptionsOf,
  hasLandscape,
  hasLandscapeInGame,
  hasOffer,
  hasPassed,
  isPlanning,
  isTwoSidedLandscape,
  landscapeIdeas,
  landscapeName,
  LandscapeOffer,
  PASS_TILES,
  piecesEqual,
  playerBank,
  playerBonusActions,
  playerColor,
  playerIncome,
  playerNextBuilding,
  playerStrongholdBuilt,
  playerTopPriest,
  playerWorkersPerSpade,
  rockList,
  safePriestList,
  scorePreviewCultPoints,
  spadedLandscapeTargets,
  spadesPending,
  TERRAIN_WHEEL,
  type BonusActionId,
  type GameState,
  type Income,
  type Move,
  type Piece,
  type PieceKind,
  type PlayerState,
  type ScorePreview,
  type Terrain,
} from '@core/index';
import {
  defaultHistoryStore,
  defaultInteractionStore,
  getPlayerButtonMode,
  useInteractionStore,
  type HistoryStore,
  type InteractionSnapshot,
  type InteractionStore,
} from '@store/index';
import {
  animAnchorBook,
  animAnchorBowl1,
  animAnchorBowl3,
  animAnchorFavor,
  animAnchorHolding,
  animAnchorOctagon,
  animAnchorPanel,
  animAnchorPortrait,
  animAnchorShipping,
  animAnchorSpades,
  animAnchorWheelTerrain,
  inFlightKey,
} from '@ui/anim-anchors';
import type { SelectionTarget } from '@ui/contracts';
import { IconSvg, PieceSvg } from '@ui/primitives';
import { FavorTileCard } from '@ui/tiles';
import { LandscapeTooltip } from './LandscapeTooltip';
import { PlayerButton } from './PlayerButton';

export interface PlayerPanelViewProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly mode: 'open' | 'compact' | 'inspected';
  readonly scorePreview?: ScorePreview;
  readonly onInspectToggle?: () => void;
  readonly historyStore?: HistoryStore;
  readonly interactionStore?: InteractionStore;
}

const GOBLIN_TREASURE_ROWS: readonly { readonly kind: PieceKind; readonly label: string }[] = [
  { kind: 'Stronghold', label: 'SH / SA' },
  { kind: 'TradingPost', label: 'Trading Post' },
  { kind: 'Temple', label: 'Temple' },
  { kind: 'Dwelling', label: 'Dwelling' },
];

function bonusIconId(action: BonusActionId['action']): IconId {
  switch (action) {
    case 'CultStep':
    case 'TwoCultSteps':
      return 'anyCultStep';
    case 'OneSpade':
    case 'TwoSpades':
    case 'SelkiesSpade':
      return 'spade';
    case 'BuildOnHomeTerrain':
      return 'whenDwelling';
    case 'FreeTradingPost':
      return 'freeTradingPost';
    case 'DoubleAction':
      return 'doubleAction';
    case 'Sandstorm':
      return 'sandstorm';
    case 'Shapeshift':
      return 'shapeshift';
    case 'MoveBridge':
      return 'bridgeIcon';
    case 'TokensToBowlThree':
    case 'FourPower':
    case 'RiverTokens':
      return 'powerGain';
    case 'CoinsForTradingPosts':
      return 'coin';
    case 'SwapFavor':
      return 'actionOctagon';
    case 'MoveRock':
      return 'rock';
  }
}

function renderMiniIncome(income: Income) {
  const items: { icon: IconId; value: number; key: string }[] = [];
  if (income.coins > 0) items.push({ icon: 'coin', value: income.coins, key: 'c' });
  if (income.workers > 0) items.push({ icon: 'worker', value: income.workers, key: 'w' });
  if (income.priests > 0) items.push({ icon: 'priest', value: income.priests, key: 'p' });
  if (income.power > 0) items.push({ icon: 'powerGain', value: income.power, key: 'pw' });
  if (items.length === 0) return null;

  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-0.5">
      {items.map((item) => (
        <IconSvg
          key={item.key}
          id={item.icon}
          size={16}
          count={
            item.value > 1 || item.icon === 'coin' || item.icon === 'powerGain'
              ? item.value
              : undefined
          }
        />
      ))}
    </span>
  );
}

function countRemaining(bank: readonly (Piece | null)[]): number {
  let n = 0;
  for (const slot of bank) {
    if (slot !== null) n++;
  }
  return n;
}

function isSamePieceTarget(selection: SelectionTarget | null, piece: Piece | null): boolean {
  if (selection === null || selection.kind !== 'piece' || piece === null) return false;
  return piecesEqual(selection.piece, piece);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function resolvePlayerConfirmAction(
  state: GameState,
  player: PlayerState,
  interaction: InteractionSnapshot,
  historyStore: HistoryStore,
  interactionStore: InteractionStore,
): (() => void) | undefined {
  // OrderingTurns: toggle turn order
  if (state.phase === 'OrderingTurns') {
    const chosen = state.startOrder?.includes(player.faction) ?? false;
    const move: Move = chosen
      ? { $type: 'UnchooseTurnOrder', faction: player.faction }
      : { $type: 'ChooseTurnOrder', faction: player.faction };
    return applyMove(state, move).accepted ? () => historyStore.dispatch(move) : undefined;
  }

  // Nafghar SafeTakeOut (Treasurers Emergency Department / Mint)
  if (state.safeTakeOut !== null && player.faction === 'Treasurers') {
    const most = state.safeTakeOut;
    const chosen = interaction.safeTakeOut
      ? {
          coins: clamp(interaction.safeTakeOut.coins, 0, most.coins),
          workers: clamp(interaction.safeTakeOut.workers, 0, most.workers),
        }
      : { coins: most.coins, workers: most.workers };
    const move: Move = {
      $type: 'TakeFromSafe',
      player: 'Treasurers',
      coins: chosen.coins,
      workers: chosen.workers,
    };
    return () => {
      historyStore.dispatch(move);
      interactionStore.setSafeTakeOut(null);
    };
  }

  // Nafghar Mirage Gallery recall skip
  if (
    (state.phase === 'Playing' || state.phase === 'RoundEndSpades') &&
    player.mirageRecallsOwed > 0
  ) {
    return () => historyStore.dispatch({ $type: 'RecallPriest', player: player.faction });
  }

  // Treasurers Safe Offer confirm
  if (state.treasuryOffer !== null && player.faction === 'Treasurers') {
    const chosen = state.treasuryChosen ?? { coins: 0, workers: 0, priests: 0, power: 0 };
    return () =>
      historyStore.dispatch({
        $type: 'StoreInTreasury',
        player: 'Treasurers',
        coins: chosen.coins,
        workers: chosen.workers,
        priests: chosen.priests,
      });
  }

  // Kingdom of Ember lava flow Done
  if (interaction.emberFlow !== null && player.faction === 'KingdomOfEmber') {
    const flow = interaction.emberFlow;
    return () => {
      if (flow.path.length === 0) {
        interactionStore.setEmberFlow(null);
        return;
      }
      if (!flow.bridging) {
        const hasBridges = bridgeEdges(state).some(
          (edge) =>
            applyMove(state, {
              $type: 'LetLavaFlow',
              player: 'KingdomOfEmber',
              from: flow.from,
              path: flow.path,
              bridgeA: edge.hexA,
              bridgeB: edge.hexB,
            }).accepted,
        );
        if (hasBridges) {
          interactionStore.setEmberFlow({ ...flow, bridging: true });
          return;
        }
      }
      historyStore.dispatch({
        $type: 'LetLavaFlow',
        player: 'KingdomOfEmber',
        from: flow.from,
        path: flow.path,
        bridgeA: flow.bridge?.[0] ?? null,
        bridgeB: flow.bridge?.[1] ?? null,
      });
      interactionStore.setEmberFlow(null);
    };
  }

  // Children of the Wyrm RiverTokens confirm
  if (
    interaction.selection?.kind === 'bonus' &&
    interaction.selection.faction === player.faction &&
    interaction.selection.bonus.action === 'RiverTokens'
  ) {
    const move: Move = {
      $type: 'BonusRiverTokens',
      player: player.faction,
      source: interaction.selection.bonus.source,
      hexA: interaction.wyrmRiverFirst,
    };
    if (applyMove(state, move).accepted) {
      return () => {
        historyStore.dispatch(move);
        interactionStore.clearSelection();
      };
    }
  }

  // Standard priority queue matching playStepMove
  const candidates: Move[] = [
    { $type: 'SkipFreeDwelling', player: player.faction },
    { $type: 'SkipBridges', player: player.faction },
    { $type: 'FinishSpades', player: player.faction },
    { $type: 'FinishPriestExchange', player: player.faction },
    { $type: 'DeclineCultStep', player: player.faction },
    { $type: 'AnswerTokenOffer', player: player.faction, accept: false },
    { $type: 'TakeHeldPower', player: player.faction },
    { $type: 'DeclineLandscapeBonus', player: player.faction },
    { $type: 'EndTurn', player: player.faction },
  ];
  for (const move of candidates) {
    if (applyMove(state, move).accepted) {
      return () => historyStore.dispatch(move);
    }
  }
  return undefined;
}

/**
 * Compact 7-terrain wheel rendered on the panel for Geologists, Riverwalkers, and Shapeshifters.
 * Clicking opens the interactive `ColorWheelOverlay` via `interactionStore.setLookWheelFaction`.
 */
function MiniTerrainWheel({
  player,
  highlighted,
  onClick,
}: {
  readonly player: PlayerState;
  readonly highlighted: boolean;
  readonly onClick: () => void;
}) {
  const rocks = rockList(player);
  const lockedTerrains = new Set(player.wheelPriests.map((wp) => wp.terrain));
  const home = player.shapeshifterHome ?? player.startingTerrain;

  const cx = 36;
  const cy = 36;
  const ringR = 24;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Open ${factionName(player.faction)} terrain wheel`}
      title="Click to open terrain wheel"
      className={`tm-sunken flex shrink-0 flex-col items-center justify-center p-1 hover:brightness-110 ${
        highlighted ? 'tm-glow-yellow' : ''
      }`}
    >
      <svg viewBox="0 0 72 72" width={54} height={54} aria-hidden="true">
        <circle cx={cx} cy={cy} r={ringR} fill="none" stroke="#566f86" strokeWidth={1.5} />
        {TERRAIN_WHEEL.map((terrain: Terrain, idx: number) => {
          const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / TERRAIN_WHEEL.length;
          const x = cx + Math.cos(angle) * ringR;
          const y = cy + Math.sin(angle) * ringR;
          const hasRock = rocks.includes(terrain);
          const hasPriest = lockedTerrains.has(terrain);
          const isHome = player.faction === 'Shapeshifters' && home === terrain;

          return (
            <g key={terrain} data-anim-anchor={animAnchorWheelTerrain(player.faction, terrain)}>
              <circle
                cx={x}
                cy={y}
                r={7.5}
                fill={TERRAIN_COLORS[terrain]}
                stroke={isHome ? '#fbba25' : '#141414'}
                strokeWidth={isHome ? 2.4 : 1.2}
              />
              {hasRock && (
                <circle cx={x} cy={y} r={3.8} fill="#d6a3e3" stroke="#1b1b1b" strokeWidth={1} />
              )}
              {hasPriest && (
                <circle cx={x} cy={y} r={3.2} fill="#f1f5f8" stroke="#141414" strokeWidth={1} />
              )}
            </g>
          );
        })}
      </svg>
      <span className="text-[9px] font-bold tracking-wide text-[#c7d4e2] uppercase">Wheel</span>
    </button>
  );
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
  const [showPreview, setShowPreview] = useState(false);
  const [showConversions, setShowConversions] = useState(false);

  const color = playerColor(player);
  const frameHex = PLAYER_COLORS[color];
  const edgeColor = frameEdgeColor(frameHex);
  const frameTop = shadeColor(frameHex, 0.16);
  const frameBottom = shadeColor(frameHex, -0.2);

  const income = playerIncome(player);
  const baseIncome = factionBaseIncome(player.faction);
  const options = gameOptionsOf(state);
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

  const factionDef = FACTIONS[player.faction];
  const bonusList = playerBonusActions(player);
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
      const delta = event.shiftKey ? 5 : 1;
      historyStore.dispatch({
        $type: 'AdjustStartingVictoryPoints',
        player: player.faction,
        delta,
      });
      return;
    }
    setShowPreview((prev) => !prev);
  };

  const handleVpBadgeContextMenu = (event: MouseEvent<HTMLButtonElement>) => {
    if (state.phase !== 'SettingStartingVictoryPoints') return;
    event.preventDefault();
    event.stopPropagation();
    const delta = event.shiftKey ? -5 : -1;
    historyStore.dispatch({
      $type: 'AdjustStartingVictoryPoints',
      player: player.faction,
      delta,
    });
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

  const renderPieceGraphic = (
    kind: 'Dwelling' | 'TradingPost' | 'Temple' | 'Stronghold' | 'Sanctuary',
    piece: Piece,
    size = 24,
  ) => {
    if (player.faction !== 'Changelings') {
      return <PieceSvg kind={kind} color={color} size={size} />;
    }
    const terrainA = player.startingTerrain ?? 'Plains';
    const letterTerrain = changelingTerrain(player, piece) ?? terrainA;
    const fillHex = FRAME_COLORS[letterTerrain];
    const haloHex = FRAME_COLORS[terrainA];
    return (
      <span
        className="relative inline-flex items-center justify-center rounded-full"
        style={{
          filter: `drop-shadow(0 0 2px ${haloHex}) drop-shadow(0 0 1px ${haloHex})`,
        }}
      >
        <PieceSvg kind={kind} fillHex={fillHex} size={size} />
      </span>
    );
  };

  const isGoblinsTreasureRowMode =
    interaction.goblinsChoosing && isActive && player.faction === 'Goblins';

  const renderBankRow = (
    kind: 'Dwelling' | 'TradingPost' | 'Temple' | 'Stronghold' | 'Sanctuary',
    label: string,
    extraPiece: Piece | null = null,
  ) => {
    const bank = playerBank(player, kind);
    const slotIncomes = factionSlotIncome(player.faction, kind);
    const cost = factionBuildingCost(player.faction, kind);
    const nextPiece = playerNextBuilding(player, kind);
    const treasureKind: PieceKind | null = kind === 'Sanctuary' ? null : kind;
    const canSpendTreasureRow =
      isGoblinsTreasureRowMode &&
      treasureKind !== null &&
      applyMove(state, { $type: 'SpendTreasure', player: player.faction, kind: treasureKind })
        .accepted;

    return (
      <div
        className={`tm-parchment flex flex-col gap-1 px-1.5 py-1 ${
          isGoblinsTreasureRowMode && treasureKind !== null ? 'tm-glow-yellow' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-1 text-[10px] font-bold tracking-wide text-[#3b2c15] uppercase">
          <span>{label}</span>
          <span className="inline-flex items-center gap-1 opacity-85">
            {cost.workers > 0 && <span>{cost.workers}w</span>}
            {cost.coins > 0 && <span>{cost.coins}c</span>}
            {isGoblinsTreasureRowMode && treasureKind !== null && (
              <button
                type="button"
                disabled={!canSpendTreasureRow}
                onClick={() => {
                  historyStore.dispatch({
                    $type: 'SpendTreasure',
                    player: player.faction,
                    kind: treasureKind,
                  });
                  interactionStore.setGoblinsChoosing(false);
                }}
                className="tm-stone-key px-1.5 py-0.5 text-[10px] text-[#f0d27a]"
                style={{ minHeight: '22px', minWidth: '22px' }}
              >
                Spend Treasure
              </button>
            )}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {bank.map((piece, idx) => {
            const isNext = piece !== null && nextPiece !== null && piecesEqual(piece, nextPiece);
            const selected = isSamePieceTarget(interaction.selection, piece);
            const isGlow = selected || (kind === 'Dwelling' && highlightDwelling && isNext);
            const slotInc = slotIncomes[idx];

            return (
              <div
                key={`${kind}-${idx}`}
                className={`tm-well relative flex h-8 w-8 items-center justify-center ${
                  isGlow ? 'tm-glow-yellow' : ''
                }`}
              >
                {piece !== null ? (
                  <button
                    type="button"
                    onClick={() => toggleSelect({ kind: 'piece', piece })}
                    onPointerDown={(e) => startPiecePointerDown(e, { kind: 'piece', piece })}
                    title={`${label} #${idx + 1} — click or drag to place`}
                    aria-label={`${factionName(player.faction)} ${label} ${idx + 1}`}
                    className="tm-drag-handle flex h-full w-full items-center justify-center rounded border-0 bg-transparent p-0"
                  >
                    {renderPieceGraphic(kind, piece, 24)}
                  </button>
                ) : (
                  <span className="flex items-center justify-center" title="Unlocked income">
                    {slotInc ? renderMiniIncome(slotInc) : null}
                  </span>
                )}
              </div>
            );
          })}

          {extraPiece !== null && (
            <div
              className={`tm-well relative flex h-8 w-8 items-center justify-center ${
                isSamePieceTarget(interaction.selection, extraPiece) ? 'tm-glow-yellow' : ''
              }`}
              title="Changelings extra dwelling"
            >
              <button
                type="button"
                onClick={() => toggleSelect({ kind: 'piece', piece: extraPiece })}
                onPointerDown={(e) =>
                  startPiecePointerDown(e, { kind: 'piece', piece: extraPiece })
                }
                aria-label={`${factionName(player.faction)} extra dwelling`}
                className="tm-drag-handle flex h-full w-full items-center justify-center rounded border-0 bg-transparent p-0"
              >
                {renderPieceGraphic('Dwelling', extraPiece, 24)}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ---------- Compact Strip Mode ----------
  if (!isFull) {
    const dwellingsLeft = countRemaining(player.dwellingBank) + (player.extraDwelling ? 1 : 0);
    const tpLeft = countRemaining(player.tradingPostBank);
    const templesLeft = countRemaining(player.templeBank);
    const shLeft = countRemaining(player.strongholdBank);
    const saLeft = countRemaining(player.sanctuaryBank);

    return (
      <article
        data-anim-anchor={animAnchorPanel(player.faction)}
        aria-label={`${factionName(player.faction)} compact panel`}
        className={`relative rounded-lg p-[3px] transition-opacity ${passed ? 'opacity-60' : ''}`}
        style={{
          background: `linear-gradient(180deg, ${frameTop} 0%, ${frameHex} 55%, ${frameBottom} 100%)`,
          boxShadow: `0 0 0 1.5px ${edgeColor}, 0 3px 8px rgba(0,0,0,0.45)`,
        }}
      >
        <div
          className="flex flex-wrap items-center gap-2 rounded-[5px] bg-[#18222d] px-2 py-1.5"
          style={{ boxShadow: `inset 0 0 0 1px ${edgeColor}55` }}
        >
          {/* Portrait & Name — click to inspect / select / order */}
          <button
            type="button"
            onClick={onInspectToggle}
            className="flex min-w-0 flex-1 items-center gap-2 rounded border-0 bg-transparent p-0 text-left text-[#f2f6f9] hover:opacity-90"
            title={
              state.phase === 'OrderingTurns'
                ? `Toggle turn order for ${factionName(player.faction)}`
                : isSettingUp || isPlanning(state)
                  ? `Select ${factionName(player.faction)}`
                  : `Inspect ${factionName(player.faction)} board`
            }
          >
            <img
              data-anim-anchor={animAnchorPortrait(player.faction)}
              src={factionPortraitUrl(player.faction)}
              alt=""
              loading="lazy"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-full object-cover"
              style={{
                boxShadow: `0 0 0 1.5px ${edgeColor === '#d6d0c8' ? edgeColor : frameHex}`,
              }}
            />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold leading-tight">
                {factionName(player.faction)}
                {passed && (
                  <span className="ml-1.5 rounded bg-slate-700/80 px-1 py-0.5 text-[10px] font-semibold text-slate-300">
                    Passed
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#c7d4e2]">
                <span data-anim-anchor={animAnchorHolding(player.faction, 'coin')} title="Coins">
                  {shownCoins}c
                </span>
                <span
                  data-anim-anchor={animAnchorHolding(player.faction, 'worker')}
                  title="Workers"
                >
                  {shownWorkers}w
                </span>
                <span
                  data-anim-anchor={animAnchorHolding(player.faction, 'priest')}
                  title="Priests"
                >
                  {player.priests.length}p
                </span>
                <span className="text-[#d6a3e3]" title="Power bowls I / II / III">
                  {player.power.bowl1}/{player.power.bowl2}/{player.power.bowl3}
                </span>
                <span className="text-[10px] text-[#9eb1c4]" title="Buildings left (D/TP/TE/SH/SA)">
                  D{dwellingsLeft} T{tpLeft} Te{templesLeft} S{shLeft}/{saLeft}
                </span>
              </div>
            </div>
          </button>

          {/* Starting VP adjusters in compact mode */}
          {state.phase === 'SettingStartingVictoryPoints' && (
            <div className="flex items-center gap-1">
              {([-5, -1, 1, 5] as const).map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    historyStore.dispatch({
                      $type: 'AdjustStartingVictoryPoints',
                      player: player.faction,
                      delta,
                    });
                  }}
                  className="tm-stone-key px-1.5 py-0.5 text-[11px]"
                >
                  {delta > 0 ? `+${delta}` : String(delta)}
                </button>
              ))}
            </div>
          )}

          {/* Favors & Pass Tile mini badges */}
          <div className="flex items-center gap-1.5">
            {player.favorTiles.length > 0 && (
              <span
                className="rounded bg-[#253342] px-1.5 py-0.5 text-[10px] font-semibold text-[#f0d27a]"
                title={`${player.favorTiles.length} favor tile(s)`}
              >
                ★{player.favorTiles.length}
              </span>
            )}
            {player.passTile !== null && (
              <span
                className="rounded bg-[#253342] px-1.5 py-0.5 text-[10px] font-semibold text-[#b8cde0]"
                title={describePassTile(player.passTile)}
              >
                P{player.passTile + 1}
              </span>
            )}

            {/* VP Badge */}
            <button
              type="button"
              data-anim-anchor={animAnchorHolding(player.faction, 'vp')}
              onClick={handleVpBadgeClick}
              onContextMenu={handleVpBadgeContextMenu}
              className="flex items-center gap-1 rounded bg-[#23303e] px-1.5 py-0.5 text-xs font-extrabold text-[#f0d27a] hover:bg-[#2d3e4f]"
              title={
                state.phase === 'SettingStartingVictoryPoints'
                  ? 'Click +1, Shift+Click +5, Right-click -1'
                  : `VP: ${shownVp} (Projected: ${projectedTotal})`
              }
            >
              <IconSvg id="points" size={16} />
              <span>{shownVp}</span>
              {scorePreview && state.phase !== 'Finished' && (
                <span className="text-[10px] font-medium text-[#9eb1c4]">({projectedTotal})</span>
              )}
            </button>

            <PlayerButton
              mode={buttonMode}
              ringColor={frameHex}
              size={32}
              label={`Confirm ${factionName(player.faction)}`}
              onClick={confirmAction}
            />
          </div>
        </div>
      </article>
    );
  }

  // ---------- Full / Inspected Panel Mode ----------
  const hasBookAction =
    player.faction === 'Engineers' ||
    player.faction === 'Architects' ||
    player.faction === 'Atlanteans' ||
    player.faction === 'ChashDallah' ||
    player.faction === 'Djinni' ||
    player.faction === 'Goblins' ||
    player.faction === 'Treasurers';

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

  const landscapePiece = createPiece(player.faction, 'Landscape', 0);
  const landscapePlaced = hasLandscape(state, player.faction);
  const shownLandscapeSide = landscapePlaced
    ? player.landscapeSide
    : (interaction.landscapeSidesShown[player.faction] ?? 'A');
  const isTwoSided = isTwoSidedLandscape(state, player.faction);
  const isLandscapeLitToLay =
    isActive &&
    state.phase === 'Playing' &&
    !landscapePlaced &&
    ((spadesPending(state) &&
      player.spadesOwed === 0 &&
      spadedLandscapeTargets(state, player.faction).length > 0) ||
      hasOffer(player.landscapeOffers, LandscapeOffer.Portal));

  const isConspiratorsSwapping =
    interaction.selection?.kind === 'bonus' &&
    interaction.selection.faction === player.faction &&
    interaction.selection.bonus.action === 'SwapFavor';

  const bookHighlighted =
    (player.faction === 'Djinni' && interaction.djinniSwap.active) ||
    (player.faction === 'Goblins' && interaction.goblinsChoosing) ||
    (player.faction === 'ChashDallah' &&
      hasOffer(player.landscapeOffers, LandscapeOffer.IncomeSteps)) ||
    (player.faction === 'Treasurers' && isSettingUp && interaction.safeEditorOpen);

  // Treasurers Safe Offer state
  const treasuryOffer = player.faction === 'Treasurers' ? state.treasuryOffer : null;
  const treasuryChosen = state.treasuryChosen ?? { coins: 0, workers: 0, priests: 0, power: 0 };
  const treasuryLeft = treasuryOffer
    ? {
        coins: treasuryOffer.coins - treasuryChosen.coins,
        workers: treasuryOffer.workers - treasuryChosen.workers,
        priests: treasuryOffer.priests - treasuryChosen.priests,
      }
    : null;

  // Treasurers Safe Take Out state (Nafghar Emergency Department / Mint)
  const safeTakeOutMost = player.faction === 'Treasurers' ? state.safeTakeOut : null;
  const safeTakeOutChosen = safeTakeOutMost
    ? {
        coins: clamp(
          interaction.safeTakeOut?.coins ?? safeTakeOutMost.coins,
          0,
          safeTakeOutMost.coins,
        ),
        workers: clamp(
          interaction.safeTakeOut?.workers ?? safeTakeOutMost.workers,
          0,
          safeTakeOutMost.workers,
        ),
      }
    : null;

  const safePriestsCount = safePriestList(player).length;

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
        {/* Header Row: Portrait, Name, Firewalkers Pyro, VP + ScorePreview, Turn Button */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <img
              data-anim-anchor={animAnchorPortrait(player.faction)}
              src={factionPortraitUrl(player.faction)}
              alt={factionName(player.faction)}
              loading="lazy"
              width={44}
              height={44}
              className="h-11 w-11 shrink-0 rounded-full object-cover"
              style={{
                boxShadow: `0 0 0 2px ${edgeColor === '#d6d0c8' ? edgeColor : frameHex}`,
              }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="m-0 truncate text-sm font-extrabold tracking-tight text-[#f2f6f9]">
                  {factionName(player.faction)}
                </h2>
                {passed && (
                  <span className="rounded bg-slate-700/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                    Passed
                  </span>
                )}
                {mode === 'inspected' && onInspectToggle && (
                  <button
                    type="button"
                    onClick={onInspectToggle}
                    className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                    title="Close inspected board"
                  >
                    Close
                  </button>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#a9b9c8]">
                <span>Income:</span>
                <span>+{income.coins}c</span>
                <span>+{income.workers}w</span>
                <span>+{income.priests}p</span>
                <span>+{income.power}pw</span>
              </div>
            </div>
          </div>

          <div className="relative flex items-center gap-1.5">
            {/* Firewalkers Pyro Badge */}
            {player.faction === 'Firewalkers' && (
              <button
                type="button"
                disabled={!canAdvancePyro}
                onClick={() =>
                  historyStore.dispatch({ $type: 'AdvancePyro', player: player.faction })
                }
                className={`tm-stone-key px-2 py-1 text-xs font-extrabold text-[#ff9f5a] ${
                  canAdvancePyro ? 'tm-glow-yellow' : ''
                }`}
                title={`Pyro level: ${player.pyro}${canAdvancePyro ? ' — click to advance Pyro' : ''}`}
              >
                <IconSvg id="flame" size={18} />
                <span>{player.pyro}</span>
              </button>
            )}

            <button
              type="button"
              data-anim-anchor={animAnchorHolding(player.faction, 'vp')}
              onClick={handleVpBadgeClick}
              onContextMenu={handleVpBadgeContextMenu}
              className="tm-sunken flex items-center gap-1 px-2 py-1 text-sm font-extrabold text-[#f0d27a] hover:brightness-110"
              title="Toggle projected final score breakdown"
            >
              <IconSvg id="points" size={20} />
              <span>{shownVp}</span>
              {scorePreview && state.phase !== 'Finished' && (
                <span className="text-[11px] font-medium text-[#a9b9c8]">({projectedTotal})</span>
              )}
            </button>

            {showPreview && scorePreview && (
              <div className="tm-stone-frame absolute top-full right-0 z-40 mt-1 w-52 p-2.5 text-xs text-[#f2f6f9]">
                <div className="mb-1 font-bold text-[#f0d27a]">Projected End Score</div>
                <div className="flex justify-between">
                  <span className="text-[#a9b9c8]">Current VP</span>
                  <span>{shownVp}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a9b9c8]">Cult Tracks</span>
                  <span>+{cultPreviewPts}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#a9b9c8]">Network ({scorePreview.network})</span>
                  <span>+{scorePreview.networkPoints}</span>
                </div>
                {scorePreview.tile !== null && (
                  <div className="flex justify-between">
                    <span className="text-[#a9b9c8]">Final Tile ({scorePreview.tileValue})</span>
                    <span>+{scorePreview.tilePoints}</span>
                  </div>
                )}
                <div className="mt-1 flex justify-between border-t border-[#3f5567] pt-1 font-bold text-[#f0d27a]">
                  <span>Projected</span>
                  <span>{projectedTotal}</span>
                </div>
              </div>
            )}

            <PlayerButton
              mode={buttonMode}
              ringColor={frameHex}
              size={40}
              label={`Confirm ${factionName(player.faction)}`}
              onClick={confirmAction}
            />
          </div>
        </div>

        {/* Starting VP Controls */}
        {state.phase === 'SettingStartingVictoryPoints' && (
          <div className="tm-sunken flex items-center justify-between gap-2 px-2 py-1.5 text-xs">
            <span className="text-[#a9b9c8]">Adjust Starting VP:</span>
            <div className="flex items-center gap-1">
              {([-5, -1, 1, 5] as const).map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'AdjustStartingVictoryPoints',
                      player: player.faction,
                      delta,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  {delta > 0 ? `+${delta}` : String(delta)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Changelings Returning Dwelling Choice Banner */}
        {player.faction === 'Changelings' && interaction.changelingReturnChoice !== null && (
          <div className="tm-sunken tm-glow-yellow flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 text-xs">
            <span className="font-bold text-[#f0d27a]">Return dwelling to:</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const choice = interaction.changelingReturnChoice;
                  if (!choice) return;
                  historyStore.dispatch({
                    $type: 'UpgradeBuilding',
                    building: choice.building,
                    hex: choice.hex,
                    returnBesideStronghold: false,
                  });
                  interactionStore.setChangelingReturnChoice(null);
                }}
                className="tm-stone-key tm-glow-yellow px-2 py-1 text-[11px] text-[#f0d27a]"
              >
                Return to Dwelling row
              </button>
              <button
                type="button"
                onClick={() => {
                  const choice = interaction.changelingReturnChoice;
                  if (!choice) return;
                  historyStore.dispatch({
                    $type: 'UpgradeBuilding',
                    building: choice.building,
                    hex: choice.hex,
                    returnBesideStronghold: true,
                  });
                  interactionStore.setChangelingReturnChoice(null);
                }}
                className="tm-stone-key tm-glow-yellow px-2 py-1 text-[11px] text-[#f0d27a]"
              >
                Return beside Stronghold
              </button>
              <button
                type="button"
                onClick={() => interactionStore.setChangelingReturnChoice(null)}
                className="tm-stone-key px-2 py-1 text-[11px]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Resources, Priests, Keys, Bridges, Shipping, Spades + Mini Wheel */}
        <div className="flex items-stretch gap-2">
          <div className="tm-sunken grid flex-1 grid-cols-2 gap-2 p-2 sm:grid-cols-3">
            {/* Coins */}
            <div
              data-anim-anchor={animAnchorHolding(player.faction, 'coin')}
              className="flex items-center gap-1.5"
              title={`Coins (+${income.coins} income)`}
            >
              <IconSvg
                id="coin"
                size={24}
                count={shownCoins}
                countColor={shownCoins < 0 ? '#ff6b6b' : '#ffffff'}
              />
              <span className="text-[11px] text-[#a9b9c8]">+{income.coins}</span>
            </div>

            {/* Workers (click when priest selected to convert priest -> worker) */}
            <button
              type="button"
              data-anim-anchor={animAnchorHolding(player.faction, 'worker')}
              onClick={() => {
                if (
                  interaction.selection?.kind === 'piece' &&
                  interaction.selection.piece.kind === 'Priest' &&
                  interaction.selection.piece.owner === player.faction
                ) {
                  historyStore.dispatch({
                    $type: 'ConvertPriestToWorker',
                    player: player.faction,
                  });
                  interactionStore.clearSelection();
                }
              }}
              className="flex items-center gap-1.5 rounded border-0 bg-transparent p-0 text-left"
              title={`Workers (+${income.workers} income). Click with a priest selected to convert 1p → 1w.`}
            >
              <IconSvg
                id="worker"
                size={24}
                count={shownWorkers}
                countColor={shownWorkers < 0 ? '#ff6b6b' : '#ffffff'}
              />
              <span className="text-[11px] text-[#a9b9c8]">+{income.workers}</span>
            </button>

            {/* Priests in hand + supply + Priest Debt */}
            <div
              data-anim-anchor={animAnchorHolding(player.faction, 'priest')}
              className="flex flex-wrap items-center gap-1.5"
            >
              {topPriest ? (
                <button
                  type="button"
                  onClick={() => toggleSelect({ kind: 'piece', piece: topPriest })}
                  onPointerDown={(e) =>
                    startPiecePointerDown(e, { kind: 'piece', piece: topPriest })
                  }
                  className={`tm-drag-handle flex items-center gap-1 rounded border-0 bg-transparent p-0 ${
                    isSamePieceTarget(interaction.selection, topPriest) ? 'tm-glow-yellow' : ''
                  }`}
                  title={`Priests in hand (${player.priests.length}). Click or drag to Cult Track or Workers.`}
                >
                  <IconSvg id="priest" size={24} count={player.priests.length} />
                </button>
              ) : (
                <IconSvg id="priest" size={24} count={0} />
              )}
              <span className="text-[10px] text-[#9eb1c4]" title="Priests remaining in supply">
                sup:{player.priestSupply.length}
              </span>
              {player.priestDebt > 0 &&
                (isSettingUp || isPlanning(state) ? (
                  <button
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({ $type: 'CancelPriestDebt', player: player.faction })
                    }
                    className="rounded bg-red-900/80 px-1.5 py-0.5 text-[10px] font-extrabold text-red-200 hover:bg-red-800"
                    style={{ minHeight: '22px', minWidth: '22px' }}
                    title="Priest debt — click to cancel 1 priest debt"
                  >
                    -{player.priestDebt}p
                  </button>
                ) : (
                  <span
                    className="rounded bg-red-900/80 px-1.5 py-0.5 text-[10px] font-extrabold text-red-200"
                    title={`Priest debt: ${player.priestDebt}`}
                  >
                    -{player.priestDebt}p
                  </span>
                ))}
            </div>

            {/* Keys & Bridges */}
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-0.5" title={`Keys: ${player.keys}`}>
                <IconSvg id="key" size={20} />
                <span className="text-xs font-bold">{player.keys}</span>
              </span>
              <button
                type="button"
                data-anim-anchor={animAnchorHolding(player.faction, 'bridge')}
                onClick={() => toggleSelect({ kind: 'bridge', faction: player.faction })}
                onPointerDown={(e) =>
                  startPiecePointerDown(e, { kind: 'bridge', faction: player.faction })
                }
                disabled={bridgesAvailable <= 0}
                className={`tm-drag-handle inline-flex items-center gap-0.5 rounded border-0 bg-transparent p-0 text-xs font-bold text-[#f2f6f9] disabled:opacity-40 ${
                  player.bridgesOwed > 0 ||
                  (interaction.selection?.kind === 'bridge' &&
                    interaction.selection.faction === player.faction)
                    ? 'tm-glow-yellow'
                    : ''
                }`}
                title={`Bridges in supply: ${bridgesAvailable}${player.bridgesOwed > 0 ? ` (${player.bridgesOwed} owed!)` : ''}`}
              >
                <IconSvg id="bridgeIcon" size={20} />
                <span>{bridgesAvailable}</span>
              </button>
            </div>

            {/* Shipping / Carpet / Tunnel */}
            <button
              type="button"
              data-anim-anchor={animAnchorShipping(player.faction)}
              onClick={() =>
                historyStore.dispatch({ $type: 'UpgradeShipping', player: player.faction })
              }
              disabled={!canUpgradeShipping}
              className={`tm-stone-key justify-between px-1.5 py-0.5 text-[11px] disabled:opacity-75 ${
                highlightShipping ? 'tm-glow-yellow' : ''
              }`}
              title={`Shipping level ${player.shipping}${canUpgradeShipping ? ' — click to upgrade' : ''}`}
            >
              <IconSvg
                id={
                  player.faction === 'Fakirs'
                    ? 'carpetFlight'
                    : player.faction === 'Dwarves'
                      ? 'tunnel'
                      : 'shipping'
                }
                size={18}
              />
              <span>Lv.{player.shipping}</span>
            </button>

            {/* Spades */}
            <button
              type="button"
              data-anim-anchor={animAnchorSpades(player.faction)}
              onClick={() =>
                historyStore.dispatch({ $type: 'UpgradeSpades', player: player.faction })
              }
              disabled={!canUpgradeSpades}
              className={`tm-stone-key justify-between px-1.5 py-0.5 text-[11px] disabled:opacity-75 ${
                highlightSpades ? 'tm-glow-yellow' : ''
              }`}
              title={
                player.faction === 'Darklings'
                  ? 'Spade cost: 1 priest'
                  : player.faction === 'Prospectors'
                    ? 'Spade cost: 4 coins'
                    : `Workers per spade: ${playerWorkersPerSpade(player)}${canUpgradeSpades ? ' — click to upgrade' : ''}`
              }
            >
              <IconSvg id="spade" size={18} />
              <span>
                {player.faction === 'Darklings'
                  ? '1p'
                  : player.faction === 'Prospectors'
                    ? '4c'
                    : `${playerWorkersPerSpade(player)}w`}
              </span>
            </button>
          </div>

          {hasMiniWheel && (
            <MiniTerrainWheel
              player={player}
              highlighted={wheelHighlighted}
              onClick={() =>
                interactionStore.setLookWheelFaction(
                  interaction.lookWheelFaction === player.faction ? null : player.faction,
                )
              }
            />
          )}
        </div>

        {/* Spades Owed Row */}
        {shownSpadesOwed > 0 && (
          <div
            data-anim-anchor={animAnchorHolding(player.faction, 'spade')}
            className="tm-sunken tm-glow-yellow flex items-center gap-1.5 px-2 py-1 text-xs font-bold text-[#f0d27a]"
          >
            <span>Spades owed:</span>
            {Array.from({ length: shownSpadesOwed }, (_, idx) => (
              <IconSvg key={idx} id="spade" size={18} />
            ))}
          </div>
        )}

        {/* Power Bowls I / II / III */}
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                {
                  label: 'I',
                  count: player.power.bowl1,
                  idx: 0,
                  anchor: animAnchorBowl1(player.faction),
                  onClick: undefined,
                  title: 'Power Bowl I',
                },
                {
                  label: 'II',
                  count: player.power.bowl2,
                  idx: 1,
                  anchor: undefined,
                  onClick: canBurnPower
                    ? () => historyStore.dispatch({ $type: 'BurnPower', player: player.faction })
                    : undefined,
                  title: canBurnPower ? 'Power Bowl II — click to burn 1 power' : 'Power Bowl II',
                },
                {
                  label: 'III',
                  count: player.power.bowl3,
                  idx: 2,
                  anchor: animAnchorBowl3(player.faction),
                  onClick: () => setShowConversions((prev) => !prev),
                  title: 'Power Bowl III — click to toggle power & resource conversions',
                },
              ] as const
            ).map((bowl) => {
              const isShapeshifterOffer = bowl.idx === 2 && player.tokenOfferOwed;
              return (
                <button
                  key={bowl.label}
                  type="button"
                  data-anim-anchor={bowl.anchor}
                  onClick={bowl.onClick}
                  disabled={bowl.onClick === undefined}
                  title={bowl.title}
                  className={`flex flex-col items-center justify-center rounded-md px-1.5 py-1 text-[#24122a] transition-transform disabled:cursor-default ${
                    isShapeshifterOffer ? 'tm-glow-yellow' : ''
                  }`}
                  style={{
                    backgroundColor: BOWL_FILLS[bowl.idx],
                    border: `2px solid ${BOWL_EDGES[bowl.idx]}`,
                  }}
                >
                  <div className="flex w-full items-center justify-between text-[10px] font-bold">
                    <span>Bowl {bowl.label}</span>
                    <span className="text-sm font-extrabold">{bowl.count}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap justify-center gap-0.5">
                    {Array.from({ length: Math.min(bowl.count, 12) }, (_, i) => (
                      <span
                        key={i}
                        className="inline-block h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: BOWL_EDGES[bowl.idx] }}
                      />
                    ))}
                    {bowl.count > 12 && (
                      <span className="text-[9px] font-bold">+{bowl.count - 12}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Shapeshifters token offer */}
          {player.tokenOfferOwed && (
            <div className="tm-sunken tm-glow-yellow flex items-center justify-between gap-2 px-2 py-1 text-xs">
              <span>Pay 1 VP for Bowl III token?</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'AnswerTokenOffer',
                      player: player.faction,
                      accept: true,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'AnswerTokenOffer',
                      player: player.faction,
                      accept: false,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {/* Inline Conversions Strip */}
          {showConversions && (
            <div className="tm-sunken flex flex-wrap items-center gap-1 p-1.5 text-[11px]">
              {(
                [
                  {
                    label: '1pw→1c',
                    move: { $type: 'ConvertPowerToCoin', player: player.faction } as Move,
                  },
                  {
                    label: '3pw→1w',
                    move: { $type: 'ConvertPowerToWorker', player: player.faction } as Move,
                  },
                  {
                    label: '5pw→1p',
                    move: { $type: 'ConvertPowerToPriest', player: player.faction } as Move,
                  },
                  {
                    label: '1p→1w',
                    move: { $type: 'ConvertPriestToWorker', player: player.faction } as Move,
                  },
                  {
                    label: '1w→1c',
                    move: { $type: 'ConvertWorkerToCoin', player: player.faction } as Move,
                  },
                ] as const
              ).map((conv) => (
                <button
                  key={conv.label}
                  type="button"
                  onClick={() => historyStore.dispatch(conv.move)}
                  disabled={!applyMove(state, conv.move).accepted}
                  className="tm-stone-key px-1.5 py-0.5 text-[11px]"
                >
                  {conv.label}
                </button>
              ))}
              {player.faction === 'Enlightened' && (
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({ $type: 'BuyPowerToken', player: player.faction })
                  }
                  disabled={
                    !applyMove(state, { $type: 'BuyPowerToken', player: player.faction }).accepted
                  }
                  className="tm-stone-key px-1.5 py-0.5 text-[11px] text-[#d6a3e3]"
                  title="Pay 4 coins to add 1 power token to Bowl III"
                >
                  4c→1tok(III)
                </button>
              )}
              {player.faction === 'Alchemists' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'ConvertVictoryPointToCoin',
                        player: player.faction,
                      })
                    }
                    disabled={
                      !applyMove(state, {
                        $type: 'ConvertVictoryPointToCoin',
                        player: player.faction,
                      }).accepted
                    }
                    className="tm-stone-key px-1.5 py-0.5 text-[11px]"
                  >
                    1VP→1c
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'ConvertCoinsToVictoryPoint',
                        player: player.faction,
                      })
                    }
                    disabled={
                      !applyMove(state, {
                        $type: 'ConvertCoinsToVictoryPoint',
                        player: player.faction,
                      }).accepted
                    }
                    className="tm-stone-key px-1.5 py-0.5 text-[11px]"
                  >
                    2c→1VP
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Touch-Friendly Edit Position Toolbar (SettingUp only, open panel) */}
        {isSettingUp && mode === 'open' && (
          <section
            aria-label="Edit position controls"
            className="tm-sunken flex flex-col gap-1.5 border border-[#fbba25]/45 p-2 text-[11px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-extrabold tracking-wide text-[#f0d27a] uppercase">
                Edit Position
              </span>
              <button
                type="button"
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'MarkPassed',
                    player: player.faction,
                    passed: !passed,
                  })
                }
                className="tm-stone-key px-2 py-0.5 text-[11px]"
              >
                {passed ? 'Unmark Passed' : 'Mark Passed'}
              </button>
            </div>

            {/* Resource steppers: VP, Coins, Workers */}
            <div className="grid grid-cols-1 gap-1">
              {(
                [
                  { label: 'VP', resource: 'VictoryPoints' },
                  { label: 'Coins', resource: 'Coins' },
                  { label: 'Workers', resource: 'Workers' },
                ] as const
              ).map((row) => (
                <div
                  key={row.resource}
                  className="flex flex-wrap items-center justify-between gap-1"
                >
                  <span className="font-semibold text-[#c7d4e2]">{row.label}</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {([-10, -1, 1, 10] as const).map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() =>
                          historyStore.dispatch({
                            $type: 'EditResource',
                            player: player.faction,
                            resource: row.resource,
                            delta,
                          })
                        }
                        className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                      >
                        {delta > 0 ? `+${delta}` : String(delta)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Shipping, Spades, Priests */}
            <div className="flex flex-wrap items-center gap-2">
              {factionHasShipping(player.faction) && (
                <div className="flex items-center gap-1">
                  <span className="text-[#c7d4e2]">Ship:</span>
                  {([-1, 1] as const).map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() =>
                        historyStore.dispatch({
                          $type: 'EditLevel',
                          player: player.faction,
                          level: 'Shipping',
                          delta,
                        })
                      }
                      className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                    >
                      {delta > 0 ? '+1' : '-1'}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-1">
                <span className="text-[#c7d4e2]">Spade:</span>
                {([-1, 1] as const).map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'EditLevel',
                        player: player.faction,
                        level: 'Spades',
                        delta,
                      })
                    }
                    className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                  >
                    {delta > 0 ? '+1' : '-1'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[#c7d4e2]">Priests:</span>
                <button
                  type="button"
                  disabled={player.priestSupply.length === 0}
                  onClick={() =>
                    historyStore.dispatch({ $type: 'EditGainPriest', player: player.faction })
                  }
                  className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                >
                  Gain +1
                </button>
                <button
                  type="button"
                  disabled={topPriest === null}
                  onClick={() => {
                    if (topPriest) {
                      historyStore.dispatch({ $type: 'EditReturnPriest', priest: topPriest });
                    }
                  }}
                  className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                >
                  Return -1
                </button>
              </div>
            </div>

            {/* Power Bowls +1/-1 and transfers + Wyrm To River */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[#c7d4e2]">Bowls:</span>
              {([1, 2, 3] as const).map((bowl) => (
                <div key={bowl} className="inline-flex items-center gap-0.5">
                  <span className="text-[10px] font-bold text-[#d6a3e3]">B{bowl}</span>
                  <button
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'EditPowerToken',
                        player: player.faction,
                        fromBowl: bowl,
                        toBowl: null,
                      })
                    }
                    className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                    title={`Remove 1 token from Bowl ${bowl}`}
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'EditPowerToken',
                        player: player.faction,
                        fromBowl: null,
                        toBowl: bowl,
                      })
                    }
                    className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                    title={`Add 1 token to Bowl ${bowl}`}
                  >
                    +1
                  </button>
                </div>
              ))}
              {(
                [
                  { from: 1, to: 2, label: 'I→II' },
                  { from: 2, to: 3, label: 'II→III' },
                  { from: 3, to: 1, label: 'III→I' },
                ] as const
              ).map((x) => (
                <button
                  key={x.label}
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'EditPowerToken',
                      player: player.faction,
                      fromBowl: x.from,
                      toBowl: x.to,
                    })
                  }
                  className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                >
                  {x.label}
                </button>
              ))}
              {player.faction === 'ChildrenOfTheWyrm' &&
                ([1, 2, 3] as const).map((bowl) => {
                  const selected =
                    interaction.selection?.kind === 'powerToken' &&
                    interaction.selection.faction === player.faction &&
                    interaction.selection.fromBowl === bowl;
                  return (
                    <button
                      key={`wyrm-${bowl}`}
                      type="button"
                      onClick={() =>
                        toggleSelect({
                          kind: 'powerToken',
                          faction: player.faction,
                          fromBowl: bowl,
                        })
                      }
                      className={`tm-stone-key px-1.5 py-0.5 text-[10px] ${
                        selected ? 'tm-glow-yellow' : ''
                      }`}
                      title={`Select token from Bowl ${bowl} to place on a river hex`}
                    >
                      B{bowl}→River
                    </button>
                  );
                })}
            </div>
          </section>
        )}

        {/* Full Parchment Building Board */}
        <div className="flex flex-col gap-1.5">
          {/* Row 1: Stronghold & Sanctuary */}
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              {renderBankRow('Stronghold', 'Stronghold')}
              {factionDef.strongholdAction !== null && (
                <div className="mt-0.5 px-1 text-[10px] text-[#a9b9c8]">
                  SH: {describeBonusAction(factionDef.strongholdAction)}
                  {playerStrongholdBuilt(player) ? ' (active)' : ''}
                </div>
              )}
            </div>
            {renderBankRow('Sanctuary', 'Sanctuary')}
          </div>

          {/* Row 2: Trading Posts & Temples */}
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {renderBankRow('TradingPost', 'Trading Posts')}
            {renderBankRow('Temple', 'Temples')}
          </div>

          {/* Row 3: Base Income + Dwellings + Special Landscape */}
          <div className="flex flex-wrap items-stretch gap-1.5">
            <div
              className="tm-parchment flex flex-col items-center justify-center px-1.5 py-1 text-[10px] font-bold text-[#3b2c15]"
              title="Base round income"
            >
              <span>Base</span>
              {renderMiniIncome(baseIncome)}
            </div>

            <div className="min-w-0 flex-1">
              {renderBankRow('Dwelling', 'Dwellings', player.extraDwelling)}
            </div>

            {options.landscapes &&
              hasLandscapeInGame(state, player.faction) &&
              (() => {
                const landscapeUrl = factionLandscapeUrl(
                  player.faction,
                  player.landscapeIdea,
                  shownLandscapeSide,
                );
                const hasMultipleIdeas = landscapeIdeas(state, player.faction).length > 1;
                return (
                  <div
                    className="tm-parchment flex flex-col items-center justify-center gap-0.5 px-1.5 py-1"
                    onContextMenu={(e) => {
                      if (isSettingUp && hasMultipleIdeas) {
                        e.preventDefault();
                        interactionStore.openLandscapePicker(player.faction);
                      }
                    }}
                  >
                    <span className="text-[9px] font-bold text-[#3b2c15] uppercase">Landscape</span>
                    <LandscapeTooltip
                      state={state}
                      faction={player.faction}
                      side={shownLandscapeSide}
                    >
                      {!landscapePlaced ? (
                        <button
                          type="button"
                          onClick={() => toggleSelect({ kind: 'piece', piece: landscapePiece })}
                          onPointerDown={(e) =>
                            startPiecePointerDown(e, { kind: 'piece', piece: landscapePiece })
                          }
                          className={`tm-drag-handle mt-0.5 flex h-9 w-9 items-center justify-center rounded-full border border-[#6e5528] bg-[#d8c38a] p-0.5 ${
                            isSamePieceTarget(interaction.selection, landscapePiece) ||
                            isLandscapeLitToLay
                              ? 'tm-glow-yellow'
                              : ''
                          }`}
                          title={`${landscapeName(state, player.faction)} — click or drag to place`}
                        >
                          {landscapeUrl !== null ? (
                            <img
                              src={landscapeUrl}
                              alt={landscapeName(state, player.faction)}
                              loading="lazy"
                              width={32}
                              height={32}
                              className="h-8 w-8 rounded-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-extrabold text-[#3b2c15]">
                              {isTwoSided ? shownLandscapeSide : 'L'}
                            </span>
                          )}
                        </button>
                      ) : (
                        <div
                          className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-full border border-[#6e5528]/60 bg-[#d8c38a]/70 p-0.5 opacity-30"
                          title={`${landscapeName(state, player.faction)} (placed on map)`}
                        >
                          {landscapeUrl !== null ? (
                            <img
                              src={landscapeUrl}
                              alt={`${landscapeName(state, player.faction)} (placed)`}
                              loading="lazy"
                              width={32}
                              height={32}
                              className="h-8 w-8 rounded-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-extrabold text-[#3b2c15]">
                              {isTwoSided ? shownLandscapeSide : 'L'}
                            </span>
                          )}
                        </div>
                      )}
                    </LandscapeTooltip>

                    {isTwoSided && !landscapePlaced && !isLandscapeLitToLay && (
                      <button
                        type="button"
                        onClick={() => interactionStore.flipLandscapeSide(player.faction)}
                        className="rounded-full border border-[#6e5528] bg-[#2b3949] px-1.5 py-0.5 text-[9px] font-bold text-[#f0d27a] hover:bg-[#3a4f63]"
                        style={{ minHeight: '20px', minWidth: '20px' }}
                        title="Flip two-sided landscape token"
                      >
                        Side {shownLandscapeSide} ↻
                      </button>
                    )}

                    {isSettingUp && hasMultipleIdeas && (
                      <button
                        type="button"
                        onClick={() => interactionStore.openLandscapePicker(player.faction)}
                        className="rounded border border-[#6e5528] bg-[#2b3949] px-1.5 py-0.5 text-[9px] font-bold text-[#f2f6f9] hover:bg-[#3a4f63]"
                        style={{ minHeight: '20px', minWidth: '20px' }}
                      >
                        Change
                      </button>
                    )}
                  </div>
                );
              })()}
          </div>
        </div>

        {/* Treasurers Safe Offer Tray (when treasuryOffer is active) */}
        {treasuryOffer !== null && treasuryLeft !== null && (
          <div className="tm-sunken tm-glow-yellow flex flex-col gap-1.5 p-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#f0d27a]">Safe Offer (click to store)</span>
              <button
                type="button"
                disabled={
                  treasuryLeft.coins <= 0 && treasuryLeft.workers <= 0 && treasuryLeft.priests <= 0
                }
                onClick={() =>
                  historyStore.dispatch({
                    $type: 'ChooseForSafe',
                    player: 'Treasurers',
                    coins: treasuryOffer.coins,
                    workers: treasuryOffer.workers,
                    priests: treasuryOffer.priests,
                  })
                }
                className="tm-stone-key px-2 py-0.5 text-[11px] text-[#f0d27a]"
              >
                All
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {treasuryLeft.coins > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'ChooseForSafe',
                      player: 'Treasurers',
                      coins: treasuryChosen.coins + 1,
                      workers: treasuryChosen.workers,
                      priests: treasuryChosen.priests,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  <IconSvg id="coin" size={16} /> +{treasuryLeft.coins}
                </button>
              )}
              {treasuryLeft.workers > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'ChooseForSafe',
                      player: 'Treasurers',
                      coins: treasuryChosen.coins,
                      workers: treasuryChosen.workers + 1,
                      priests: treasuryChosen.priests,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  <IconSvg id="worker" size={16} /> +{treasuryLeft.workers}
                </button>
              )}
              {treasuryLeft.priests > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    historyStore.dispatch({
                      $type: 'ChooseForSafe',
                      player: 'Treasurers',
                      coins: treasuryChosen.coins,
                      workers: treasuryChosen.workers,
                      priests: treasuryChosen.priests + 1,
                    })
                  }
                  className="tm-stone-key px-2 py-0.5 text-xs"
                >
                  <IconSvg id="priest" size={16} /> +{treasuryLeft.priests}
                </button>
              )}
              {treasuryLeft.coins === 0 &&
                treasuryLeft.workers === 0 &&
                treasuryLeft.priests === 0 && (
                  <span className="text-[11px] text-[#a9b9c8]">All stored — click confirm.</span>
                )}
            </div>

            {(treasuryChosen.coins > 0 ||
              treasuryChosen.workers > 0 ||
              treasuryChosen.priests > 0) && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#3f5567]/60 pt-1">
                <span className="text-[11px] text-[#a9b9c8]">Going in (click to take back):</span>
                {treasuryChosen.coins > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'ChooseForSafe',
                        player: 'Treasurers',
                        coins: treasuryChosen.coins - 1,
                        workers: treasuryChosen.workers,
                        priests: treasuryChosen.priests,
                      })
                    }
                    className="tm-stone-key px-2 py-0.5 text-xs"
                  >
                    <IconSvg id="coin" size={16} /> {treasuryChosen.coins} (-1)
                  </button>
                )}
                {treasuryChosen.workers > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'ChooseForSafe',
                        player: 'Treasurers',
                        coins: treasuryChosen.coins,
                        workers: treasuryChosen.workers - 1,
                        priests: treasuryChosen.priests,
                      })
                    }
                    className="tm-stone-key px-2 py-0.5 text-xs"
                  >
                    <IconSvg id="worker" size={16} /> {treasuryChosen.workers} (-1)
                  </button>
                )}
                {treasuryChosen.priests > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      historyStore.dispatch({
                        $type: 'ChooseForSafe',
                        player: 'Treasurers',
                        coins: treasuryChosen.coins,
                        workers: treasuryChosen.workers,
                        priests: treasuryChosen.priests - 1,
                      })
                    }
                    className="tm-stone-key px-2 py-0.5 text-xs"
                  >
                    <IconSvg id="priest" size={16} /> {treasuryChosen.priests} (-1)
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Treasurers Safe Take Out Controls (Nafghar Emergency Department / Mint) */}
        {safeTakeOutMost !== null && safeTakeOutChosen !== null && (
          <div className="tm-sunken tm-glow-yellow flex flex-wrap items-center justify-between gap-2 p-2 text-xs">
            <span className="font-bold text-[#f0d27a]">Take from Safe (doubled):</span>
            <div className="flex flex-wrap items-center gap-2">
              {safeTakeOutMost.coins > 0 && (
                <div className="flex items-center gap-1">
                  <IconSvg id="coin" size={16} />
                  <button
                    type="button"
                    disabled={safeTakeOutChosen.coins <= 0}
                    onClick={() =>
                      interactionStore.setSafeTakeOut({
                        coins: clamp(safeTakeOutChosen.coins - 1, 0, safeTakeOutMost.coins),
                        workers: safeTakeOutChosen.workers,
                      })
                    }
                    className="tm-stone-key px-2 py-0.5 text-xs"
                  >
                    -
                  </button>
                  <span className="min-w-[2.2rem] text-center font-bold">
                    {safeTakeOutChosen.coins}/{safeTakeOutMost.coins}
                  </span>
                  <button
                    type="button"
                    disabled={safeTakeOutChosen.coins >= safeTakeOutMost.coins}
                    onClick={() =>
                      interactionStore.setSafeTakeOut({
                        coins: clamp(safeTakeOutChosen.coins + 1, 0, safeTakeOutMost.coins),
                        workers: safeTakeOutChosen.workers,
                      })
                    }
                    className="tm-stone-key px-2 py-0.5 text-xs"
                  >
                    +
                  </button>
                </div>
              )}
              {safeTakeOutMost.workers > 0 && (
                <div className="flex items-center gap-1">
                  <IconSvg id="worker" size={16} />
                  <button
                    type="button"
                    disabled={safeTakeOutChosen.workers <= 0}
                    onClick={() =>
                      interactionStore.setSafeTakeOut({
                        coins: safeTakeOutChosen.coins,
                        workers: clamp(safeTakeOutChosen.workers - 1, 0, safeTakeOutMost.workers),
                      })
                    }
                    className="tm-stone-key px-2 py-0.5 text-xs"
                  >
                    -
                  </button>
                  <span className="min-w-[2.2rem] text-center font-bold">
                    {safeTakeOutChosen.workers}/{safeTakeOutMost.workers}
                  </span>
                  <button
                    type="button"
                    disabled={safeTakeOutChosen.workers >= safeTakeOutMost.workers}
                    onClick={() =>
                      interactionStore.setSafeTakeOut({
                        coins: safeTakeOutChosen.coins,
                        workers: clamp(safeTakeOutChosen.workers + 1, 0, safeTakeOutMost.workers),
                      })
                    }
                    className="tm-stone-key px-2 py-0.5 text-xs"
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Treasurers Setup Safe Editor */}
        {player.faction === 'Treasurers' && isSettingUp && interaction.safeEditorOpen && (
          <div className="tm-sunken flex flex-col gap-1.5 border border-[#fbba25]/45 p-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#f0d27a]">Edit Safe</span>
              <span className="text-[#c7d4e2]">
                {player.safeCoins}c · {player.safeWorkers}w · {safePriestsCount}p
              </span>
            </div>
            {(
              [
                { label: 'Coins', key: 'coins' },
                { label: 'Workers', key: 'workers' },
                { label: 'Priests', key: 'priests' },
              ] as const
            ).map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-2">
                <span className="text-[#c7d4e2]">{row.label}</span>
                <div className="flex items-center gap-1">
                  {([-10, -1, 1, 10] as const).map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() =>
                        historyStore.dispatch({
                          $type: 'EditSafe',
                          player: 'Treasurers',
                          coins: row.key === 'coins' ? delta : 0,
                          workers: row.key === 'workers' ? delta : 0,
                          priests: row.key === 'priests' ? delta : 0,
                        })
                      }
                      className="tm-stone-key px-1.5 py-0.5 text-[10px]"
                    >
                      {delta > 0 ? `+${delta}` : String(delta)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Bottom Row: Bonus Actions, Faction Book, Favors, Pass Tile */}
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_auto]">
          {/* Left: Bonus Actions + Favors */}
          <div className="flex flex-col gap-1.5">
            {(bonusList.length > 0 || hasBookAction) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {bonusList.map((bonus) => {
                  const used = player.bonusActionsUsed.some((u) => bonusActionIdsEqual(u, bonus));
                  const selected =
                    interaction.selection?.kind === 'bonus' &&
                    interaction.selection.faction === player.faction &&
                    bonusActionIdsEqual(interaction.selection.bonus, bonus);
                  return (
                    <button
                      key={`${bonus.source}-${bonus.action}`}
                      type="button"
                      data-anim-anchor={animAnchorOctagon(
                        player.faction,
                        bonus.source,
                        bonus.action,
                      )}
                      onClick={() => handleBonusClick(bonus)}
                      disabled={used && !isSettingUp}
                      className={`tm-stone-key relative px-2 py-1 text-[11px] ${
                        selected ? 'tm-glow-yellow' : ''
                      }`}
                      title={`${bonus.source}: ${describeBonusAction(bonus.action)}${
                        used ? (isSettingUp ? ' (used — click to toggle)' : ' (used)') : ''
                      }`}
                    >
                      <IconSvg
                        id={used ? 'actionOctagonUsed' : bonusIconId(bonus.action)}
                        size={18}
                      />
                      <span>{describeBonusAction(bonus.action)}</span>
                    </button>
                  );
                })}

                {hasBookAction && (
                  <button
                    type="button"
                    data-anim-anchor={
                      player.faction === 'Goblins'
                        ? animAnchorHolding(player.faction, 'treasure')
                        : animAnchorBook(player.faction)
                    }
                    onClick={handleBookActionClick}
                    className={`tm-stone-key px-2 py-1 text-[11px] ${
                      bookHighlighted ? 'tm-glow-yellow' : ''
                    }`}
                    title={
                      player.faction === 'Djinni'
                        ? 'Toggle Djinni cult track swap'
                        : player.faction === 'Goblins'
                          ? 'Toggle Goblins treasure spending'
                          : player.faction === 'ChashDallah'
                            ? 'Advance Chash Dallah income track'
                            : player.faction === 'Treasurers'
                              ? isSettingUp
                                ? 'Toggle Treasurers Safe editor'
                                : 'Treasurers Safe'
                              : 'Build bridge'
                    }
                  >
                    <IconSvg
                      id={
                        player.faction === 'Djinni'
                          ? 'lamp'
                          : player.faction === 'Goblins'
                            ? 'treasure'
                            : player.faction === 'Treasurers'
                              ? 'safe'
                              : 'bookAction'
                      }
                      size={18}
                    />
                    <span>
                      {player.faction === 'Djinni'
                        ? `Lamps: ${player.lamps}${interaction.djinniSwap.active ? ' (swapping)' : ''}`
                        : player.faction === 'Goblins'
                          ? `Treasures: ${shownTreasures}${interaction.goblinsChoosing ? ' (choose row)' : ''}`
                          : player.faction === 'ChashDallah'
                            ? `Track ${player.incomeTrack}${hasOffer(player.landscapeOffers, LandscapeOffer.IncomeSteps) ? ` (+${player.flockingStepsLeft})` : ''}`
                            : player.faction === 'Treasurers'
                              ? `Safe: ${player.safeCoins}c/${player.safeWorkers}w/${safePriestsCount}p${isSettingUp ? ' ✎' : ''}`
                              : 'Bridge'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Goblins quick treasure row bar when choosing */}
            {isGoblinsTreasureRowMode && (
              <div className="tm-sunken flex flex-wrap items-center gap-1 p-1.5 text-[11px]">
                <span className="font-semibold text-[#f0d27a]">Spend Treasure on:</span>
                {GOBLIN_TREASURE_ROWS.map((row) => {
                  const ok = applyMove(state, {
                    $type: 'SpendTreasure',
                    player: player.faction,
                    kind: row.kind,
                  }).accepted;
                  return (
                    <button
                      key={row.kind}
                      type="button"
                      disabled={!ok}
                      onClick={() => {
                        historyStore.dispatch({
                          $type: 'SpendTreasure',
                          player: player.faction,
                          kind: row.kind,
                        });
                        interactionStore.setGoblinsChoosing(false);
                      }}
                      className="tm-stone-key px-2 py-0.5 text-[11px]"
                    >
                      {row.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => interactionStore.setGoblinsChoosing(false)}
                  className="tm-stone-key px-2 py-0.5 text-[11px]"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Djinni swap status banner */}
            {player.faction === 'Djinni' && interaction.djinniSwap.active && (
              <div className="tm-sunken tm-glow-yellow flex items-center justify-between gap-2 px-2 py-1 text-[11px]">
                <span className="text-[#f0d27a]">
                  {interaction.djinniSwap.firstTrack
                    ? `Click a second cult track to swap with ${interaction.djinniSwap.firstTrack}.`
                    : 'Click two cult tracks to swap markers.'}
                </span>
                <button
                  type="button"
                  onClick={() => interactionStore.setDjinniSwap(false)}
                  className="tm-stone-key px-2 py-0.5 text-[10px]"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Favors & Blank Favor Placeholders */}
            {(player.favorTiles.length > 0 || player.favorsOwed > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {player.favorTiles.map((tile) => {
                  const isReturnSelected =
                    isConspiratorsSwapping && interaction.conspiratorsSwapReturn === tile.id;
                  return (
                    <div
                      key={`${tile.id}-${tile.copy}`}
                      data-anim-anchor={animAnchorFavor(player.faction, tile.id)}
                      className="relative inline-flex"
                    >
                      <FavorTileCard
                        favorId={tile.id}
                        compact
                        highlighted={isConspiratorsSwapping}
                        selected={isReturnSelected}
                        onClick={
                          isConspiratorsSwapping
                            ? () =>
                                interactionStore.setConspiratorsSwapReturn(
                                  isReturnSelected ? null : tile.id,
                                )
                            : undefined
                        }
                      />
                      {isSettingUp && (
                        <button
                          type="button"
                          onClick={() =>
                            historyStore.dispatch({
                              $type: 'EditFavor',
                              player: player.faction,
                              favor: tile.id,
                              take: false,
                            })
                          }
                          aria-label={`Remove favor ${tile.id}`}
                          title="Remove favor tile"
                          className="absolute -top-1.5 -right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-red-300 bg-red-800 text-[11px] font-extrabold text-white hover:bg-red-700"
                          style={{ minHeight: '20px', minWidth: '20px' }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}

                {Array.from({ length: player.favorsOwed }, (_, idx) => (
                  <div
                    key={`owed-favor-${idx}`}
                    className="tm-glow-yellow flex h-11 w-20 items-center justify-center rounded-md border-2 border-dashed border-[#fbba25] bg-[#23303e]/80 text-[10px] font-bold text-[#f0d27a]"
                    title="Favor tile owed — choose one from the Favor bank"
                  >
                    + Favor
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Pass Tile */}
          {player.passTile !== null && (
            <div
              className="tm-parchment flex flex-col justify-center px-2 py-1 text-[10px] leading-tight text-[#2b1f0e]"
              title={describePassTile(player.passTile)}
            >
              <span className="font-extrabold uppercase">Pass #{player.passTile + 1}</span>
              <span className="max-w-[130px]">{describePassTile(player.passTile)}</span>
              {PASS_TILES[player.passTile]!.shippingBonus > 0 && (
                <span className="font-semibold text-[#1e5a96]">+1 shipping</span>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
