import { useState, type MouseEvent, type PointerEvent } from 'react';
import {
  BOWL_EDGES,
  BOWL_FILLS,
  factionLandscapeUrl,
  factionPortraitUrl,
  frameEdgeColor,
  PLAYER_COLORS,
  shadeColor,
  type IconId,
} from '@art/index';
import {
  applyMove,
  bonusActionIdsEqual,
  bridgesLeft,
  createPiece,
  describeBonusAction,
  describePassTile,
  factionBaseIncome,
  factionBuildingCost,
  factionHasShipping,
  factionMaxSpadeUpgrades,
  factionMaxShipping,
  factionName,
  factionSlotIncome,
  FACTIONS,
  gameOptionsOf,
  hasLandscape,
  hasPassed,
  landscapeName,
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
  scorePreviewCultPoints,
  spadesPending,
  type BonusActionId,
  type GameState,
  type Income,
  type Move,
  type Piece,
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
import type { SelectionTarget } from '@ui/contracts';
import { IconSvg, PieceSvg } from '@ui/primitives';
import { FavorTileCard } from '@ui/tiles';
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

function resolvePlayerConfirmMove(state: GameState, player: PlayerState): Move | null {
  const candidates: Move[] = [
    { $type: 'EndTurn', player: player.faction },
    { $type: 'DeclineLandscapeBonus', player: player.faction },
    { $type: 'SkipFreeDwelling', player: player.faction },
    { $type: 'FinishSpades', player: player.faction },
    { $type: 'SkipBridges', player: player.faction },
    { $type: 'TakeHeldPower', player: player.faction },
    { $type: 'AnswerTokenOffer', player: player.faction, accept: false },
  ];
  for (const move of candidates) {
    if (applyMove(state, move).accepted) {
      return move;
    }
  }
  return null;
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
  const isChoosingBonus =
    interaction.selection?.kind === 'bonus' && interaction.selection.faction === player.faction;
  const buttonMode = getPlayerButtonMode(state, player.faction, isChoosingBonus);
  const confirmMove = buttonMode === 'confirm' ? resolvePlayerConfirmMove(state, player) : null;

  const factionDef = FACTIONS[player.faction];
  const bonusList = playerBonusActions(player);
  const bridgesAvailable = bridgesLeft(state, player.faction);
  const topPriest = playerTopPriest(player);
  const highlightDwelling =
    isActive && (state.phase === 'PlacingDwellings' || spadesPending(state));

  const cultPreviewPts = scorePreview ? scorePreviewCultPoints(scorePreview) : 0;
  const projectedTotal = scorePreview
    ? player.victoryPoints + cultPreviewPts + scorePreview.networkPoints + scorePreview.tilePoints
    : player.victoryPoints;

  const canUpgradeShipping =
    factionHasShipping(player.faction) &&
    player.shipping < factionMaxShipping(player.faction) &&
    applyMove(state, { $type: 'UpgradeShipping', player: player.faction }).accepted;
  const canUpgradeSpades =
    player.spadeUpgrades < factionMaxSpadeUpgrades(player.faction) &&
    applyMove(state, { $type: 'UpgradeSpades', player: player.faction }).accepted;
  const canBurnPower = applyMove(state, { $type: 'BurnPower', player: player.faction }).accepted;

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
  };

  const handleBookActionClick = () => {
    if (player.faction === 'ChashDallah') {
      historyStore.dispatch({ $type: 'AdvanceIncomeTrack', player: player.faction });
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

  const renderBankRow = (
    kind: 'Dwelling' | 'TradingPost' | 'Temple' | 'Stronghold' | 'Sanctuary',
    label: string,
    extraPiece: Piece | null = null,
  ) => {
    const bank = playerBank(player, kind);
    const slotIncomes = factionSlotIncome(player.faction, kind);
    const cost = factionBuildingCost(player.faction, kind);
    const nextPiece = playerNextBuilding(player, kind);

    return (
      <div className="tm-parchment flex flex-col gap-1 px-1.5 py-1">
        <div className="flex items-center justify-between gap-1 text-[10px] font-bold tracking-wide text-[#3b2c15] uppercase">
          <span>{label}</span>
          <span className="inline-flex items-center gap-1 opacity-85">
            {cost.workers > 0 && <span>{cost.workers}w</span>}
            {cost.coins > 0 && <span>{cost.coins}c</span>}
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
                    <PieceSvg kind={kind} color={color} size={24} />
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
                <PieceSvg kind="Dwelling" color={color} size={24} />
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
          {/* Portrait & Name — click to inspect */}
          <button
            type="button"
            onClick={onInspectToggle}
            className="flex min-w-0 flex-1 items-center gap-2 rounded border-0 bg-transparent p-0 text-left text-[#f2f6f9] hover:opacity-90"
            title={`Inspect ${factionName(player.faction)} board`}
          >
            <img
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
                <span title="Coins">{player.coins}c</span>
                <span title="Workers">{player.workers}w</span>
                <span title="Priests">{player.priests.length}p</span>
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
              onClick={handleVpBadgeClick}
              onContextMenu={handleVpBadgeContextMenu}
              className="flex items-center gap-1 rounded bg-[#23303e] px-1.5 py-0.5 text-xs font-extrabold text-[#f0d27a] hover:bg-[#2d3e4f]"
              title={
                state.phase === 'SettingStartingVictoryPoints'
                  ? 'Click +1, Shift+Click +5, Right-click -1'
                  : `VP: ${player.victoryPoints} (Projected: ${projectedTotal})`
              }
            >
              <IconSvg id="points" size={16} />
              <span>{player.victoryPoints}</span>
              {scorePreview && state.phase !== 'Finished' && (
                <span className="text-[10px] font-medium text-[#9eb1c4]">({projectedTotal})</span>
              )}
            </button>

            <PlayerButton
              mode={buttonMode}
              ringColor={frameHex}
              size={32}
              label={`Confirm ${factionName(player.faction)}`}
              onClick={confirmMove ? () => historyStore.dispatch(confirmMove) : undefined}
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

  const landscapePiece = createPiece(player.faction, 'Landscape', 0);

  return (
    <article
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
        {/* Header Row: Portrait, Name, VP + ScorePreview, Turn Button */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <img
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

          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={handleVpBadgeClick}
              onContextMenu={handleVpBadgeContextMenu}
              className="tm-sunken flex items-center gap-1 px-2 py-1 text-sm font-extrabold text-[#f0d27a] hover:brightness-110"
              title="Toggle projected final score breakdown"
            >
              <IconSvg id="points" size={20} />
              <span>{player.victoryPoints}</span>
              {scorePreview && state.phase !== 'Finished' && (
                <span className="text-[11px] font-medium text-[#a9b9c8]">({projectedTotal})</span>
              )}
            </button>

            {showPreview && scorePreview && (
              <div className="tm-stone-frame absolute top-full right-0 z-40 mt-1 w-52 p-2.5 text-xs text-[#f2f6f9]">
                <div className="mb-1 font-bold text-[#f0d27a]">Projected End Score</div>
                <div className="flex justify-between">
                  <span className="text-[#a9b9c8]">Current VP</span>
                  <span>{player.victoryPoints}</span>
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
              onClick={confirmMove ? () => historyStore.dispatch(confirmMove) : undefined}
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

        {/* Resources, Priests, Keys, Bridges, Shipping, Spades */}
        <div className="tm-sunken grid grid-cols-2 gap-2 p-2 sm:grid-cols-3">
          {/* Coins */}
          <div className="flex items-center gap-1.5" title={`Coins (+${income.coins} income)`}>
            <IconSvg
              id="coin"
              size={24}
              count={player.coins}
              countColor={player.coins < 0 ? '#ff6b6b' : '#ffffff'}
            />
            <span className="text-[11px] text-[#a9b9c8]">+{income.coins}</span>
          </div>

          {/* Workers (click when priest selected to convert priest -> worker) */}
          <button
            type="button"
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
              count={player.workers}
              countColor={player.workers < 0 ? '#ff6b6b' : '#ffffff'}
            />
            <span className="text-[11px] text-[#a9b9c8]">+{income.workers}</span>
          </button>

          {/* Priests in hand + supply */}
          <div className="flex items-center gap-1.5">
            {topPriest ? (
              <button
                type="button"
                onClick={() => toggleSelect({ kind: 'piece', piece: topPriest })}
                onPointerDown={(e) => startPiecePointerDown(e, { kind: 'piece', piece: topPriest })}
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
          </div>

          {/* Keys & Bridges */}
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-0.5" title={`Keys: ${player.keys}`}>
              <IconSvg id="key" size={20} />
              <span className="text-xs font-bold">{player.keys}</span>
            </span>
            <button
              type="button"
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
            onClick={() =>
              historyStore.dispatch({ $type: 'UpgradeShipping', player: player.faction })
            }
            disabled={!canUpgradeShipping}
            className="tm-stone-key justify-between px-1.5 py-0.5 text-[11px] disabled:opacity-75"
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
            onClick={() =>
              historyStore.dispatch({ $type: 'UpgradeSpades', player: player.faction })
            }
            disabled={!canUpgradeSpades}
            className="tm-stone-key justify-between px-1.5 py-0.5 text-[11px] disabled:opacity-75"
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

        {/* Spades Owed Row */}
        {player.spadesOwed > 0 && (
          <div className="tm-sunken tm-glow-yellow flex items-center gap-1.5 px-2 py-1 text-xs font-bold text-[#f0d27a]">
            <span>Spades owed:</span>
            {Array.from({ length: player.spadesOwed }, (_, idx) => (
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
                  onClick: undefined,
                  title: 'Power Bowl I',
                },
                {
                  label: 'II',
                  count: player.power.bowl2,
                  idx: 1,
                  onClick: canBurnPower
                    ? () => historyStore.dispatch({ $type: 'BurnPower', player: player.faction })
                    : undefined,
                  title: canBurnPower ? 'Power Bowl II — click to burn 1 power' : 'Power Bowl II',
                },
                {
                  label: 'III',
                  count: player.power.bowl3,
                  idx: 2,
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
              (() => {
                const landscapeUrl = factionLandscapeUrl(
                  player.faction,
                  player.landscapeIdea,
                  player.landscapeSide,
                );
                return (
                  <div className="tm-parchment flex flex-col items-center justify-center px-1.5 py-1">
                    <span className="text-[9px] font-bold text-[#3b2c15] uppercase">Landscape</span>
                    {!hasLandscape(state, player.faction) && landscapeUrl !== null ? (
                      <button
                        type="button"
                        onClick={() => toggleSelect({ kind: 'piece', piece: landscapePiece })}
                        onPointerDown={(e) =>
                          startPiecePointerDown(e, { kind: 'piece', piece: landscapePiece })
                        }
                        className={`tm-drag-handle mt-0.5 flex h-9 w-9 items-center justify-center rounded-full border border-[#6e5528] bg-[#d8c38a] p-0.5 ${
                          isSamePieceTarget(interaction.selection, landscapePiece)
                            ? 'tm-glow-yellow'
                            : ''
                        }`}
                        title={`${landscapeName(state, player.faction)} — click or drag to place`}
                      >
                        <img
                          src={landscapeUrl}
                          alt={landscapeName(state, player.faction)}
                          loading="lazy"
                          width={32}
                          height={32}
                          className="h-8 w-8 rounded-full object-cover"
                        />
                      </button>
                    ) : (
                      <span className="mt-1 text-[10px] font-semibold text-[#5b4724]">
                        {hasLandscape(state, player.faction) ? 'Placed' : '—'}
                      </span>
                    )}
                  </div>
                );
              })()}
          </div>
        </div>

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
                      onClick={() => handleBonusClick(bonus)}
                      disabled={used}
                      className={`tm-stone-key relative px-2 py-1 text-[11px] ${
                        selected ? 'tm-glow-yellow' : ''
                      }`}
                      title={`${bonus.source}: ${describeBonusAction(bonus.action)}${used ? ' (used)' : ''}`}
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
                    onClick={handleBookActionClick}
                    className="tm-stone-key px-2 py-1 text-[11px]"
                    title="Faction special action"
                  >
                    <IconSvg id="bookAction" size={18} />
                    <span>
                      {player.faction === 'Djinni'
                        ? `Lamps: ${player.lamps}`
                        : player.faction === 'Goblins'
                          ? `Treasures: ${player.treasures}`
                          : player.faction === 'ChashDallah'
                            ? `Track ${player.incomeTrack}`
                            : player.faction === 'Treasurers'
                              ? `Safe: ${player.safeCoins}c/${player.safeWorkers}w`
                              : 'Bridge'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Favors */}
            {player.favorTiles.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {player.favorTiles.map((tile) => (
                  <FavorTileCard key={`${tile.id}-${tile.copy}`} favorId={tile.id} compact />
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
