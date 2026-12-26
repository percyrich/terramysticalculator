import type { PointerEvent } from 'react';
import { factionLandscapeUrl, FRAME_COLORS, type IconId } from '@art/index';
import {
  applyMove,
  changelingTerrain,
  createPiece,
  describeBonusAction,
  factionBuildingCost,
  factionName,
  factionSlotIncome,
  FACTIONS,
  gameOptionsOf,
  hasLandscape,
  hasLandscapeInGame,
  hasOffer,
  isTwoSidedLandscape,
  landscapeIdeas,
  landscapeName,
  LandscapeOffer,
  piecesEqual,
  playerBank,
  playerNextBuilding,
  playerStrongholdBuilt,
  spadedLandscapeTargets,
  spadesPending,
  type GameState,
  type Income,
  type Piece,
  type PieceKind,
  type PlayerColor,
  type PlayerState,
} from '@core/index';
import type { HistoryStore, InteractionSnapshot, InteractionStore } from '@store/index';
import type { SelectionTarget } from '@ui/contracts';
import { IconSvg, PieceSvg } from '@ui/primitives';
import { LandscapeTooltip } from './LandscapeTooltip';
import { isSamePieceTarget } from './player-panel-helpers';

function MiniIncome({ income }: { readonly income: Income }) {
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

function renderPieceGraphic(
  player: PlayerState,
  color: PlayerColor,
  kind: 'Dwelling' | 'TradingPost' | 'Temple' | 'Stronghold' | 'Sanctuary',
  piece: Piece,
  size = 24,
) {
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
}

export interface PlayerBuildingsBankProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly color: PlayerColor;
  readonly baseIncome: Income;
  readonly isActive: boolean;
  readonly isSettingUp: boolean;
  readonly highlightDwelling: boolean;
  readonly isGoblinsTreasureRowMode: boolean;
  readonly interaction: InteractionSnapshot;
  readonly historyStore: HistoryStore;
  readonly interactionStore: InteractionStore;
  readonly onToggleSelect: (target: SelectionTarget) => void;
  readonly onStartPiecePointerDown: (
    event: PointerEvent<HTMLElement>,
    target: SelectionTarget,
  ) => void;
}

export function PlayerBuildingsBank({
  player,
  state,
  color,
  baseIncome,
  isActive,
  isSettingUp,
  highlightDwelling,
  isGoblinsTreasureRowMode,
  interaction,
  historyStore,
  interactionStore,
  onToggleSelect,
  onStartPiecePointerDown,
}: PlayerBuildingsBankProps) {
  const factionDef = FACTIONS[player.faction];
  const options = gameOptionsOf(state);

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
                {slotInc && (
                  <span
                    className={`flex items-center justify-center ${
                      piece !== null ? 'pointer-events-none absolute inset-0 z-0 opacity-85' : ''
                    }`}
                    title="Unlocked income"
                  >
                    <MiniIncome income={slotInc} />
                  </span>
                )}
                {piece !== null && (
                  <button
                    type="button"
                    onClick={() => onToggleSelect({ kind: 'piece', piece })}
                    onPointerDown={(e) => onStartPiecePointerDown(e, { kind: 'piece', piece })}
                    title={`${label} #${idx + 1} — click or drag to place`}
                    aria-label={`${factionName(player.faction)} ${label} ${idx + 1}`}
                    className="tm-drag-handle tm-bank-building relative z-10 flex h-full w-full items-center justify-center rounded border-0 bg-transparent p-0"
                  >
                    {renderPieceGraphic(player, color, kind, piece, 24)}
                  </button>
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
                onClick={() => onToggleSelect({ kind: 'piece', piece: extraPiece })}
                onPointerDown={(e) =>
                  onStartPiecePointerDown(e, { kind: 'piece', piece: extraPiece })
                }
                aria-label={`${factionName(player.faction)} extra dwelling`}
                className="tm-drag-handle tm-bank-building relative z-10 flex h-full w-full items-center justify-center rounded border-0 bg-transparent p-0"
              >
                {renderPieceGraphic(player, color, 'Dwelling', extraPiece, 24)}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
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
          <MiniIncome income={baseIncome} />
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
                  if (!isSettingUp) return;
                  if (landscapePlaced) {
                    e.preventDefault();
                    historyStore.dispatch({
                      $type: 'EditLandscape',
                      player: player.faction,
                      hex: null,
                    });
                    return;
                  }
                  if (hasMultipleIdeas) {
                    e.preventDefault();
                    interactionStore.openLandscapePicker(player.faction);
                  }
                }}
              >
                <span className="text-[9px] font-bold text-[#3b2c15] uppercase">Landscape</span>
                <LandscapeTooltip state={state} faction={player.faction} side={shownLandscapeSide}>
                  {!landscapePlaced ? (
                    <button
                      type="button"
                      onClick={() => onToggleSelect({ kind: 'piece', piece: landscapePiece })}
                      onPointerDown={(e) =>
                        onStartPiecePointerDown(e, { kind: 'piece', piece: landscapePiece })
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
                      title={
                        isSettingUp
                          ? `${landscapeName(state, player.faction)} (placed on map — right-click to return)`
                          : `${landscapeName(state, player.faction)} (placed on map)`
                      }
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
  );
}
