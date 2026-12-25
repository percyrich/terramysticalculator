import type { MouseEvent } from 'react';
import { BOWL_EDGES, BOWL_FILLS, factionPortraitUrl } from '@art/index';
import {
  describePassTile,
  factionName,
  isPlanning,
  type GameState,
  type PlayerState,
  type ScorePreview,
} from '@core/index';
import type { HistoryStore } from '@store/index';
import { animAnchorHolding, animAnchorPanel, animAnchorPortrait } from '@ui/anim-anchors';
import type { PlayerButtonMode } from '@ui/contracts';
import { IconSvg } from '@ui/primitives';
import { PlayerButton } from './PlayerButton';
import { countRemaining } from './player-panel-helpers';

export interface CompactPlayerPanelProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly frameHex: string;
  readonly edgeColor: string;
  readonly frameTop: string;
  readonly frameBottom: string;
  readonly passed: boolean;
  readonly isSettingUp: boolean;
  readonly shownVp: number;
  readonly shownCoins: number;
  readonly shownWorkers: number;
  readonly projectedTotal: number;
  readonly scorePreview?: ScorePreview;
  readonly buttonMode: PlayerButtonMode;
  readonly confirmAction?: () => void;
  readonly onInspectToggle?: () => void;
  readonly onVpClick: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly onVpContextMenu: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly historyStore: HistoryStore;
}

export function CompactPlayerPanel({
  player,
  state,
  frameHex,
  edgeColor,
  frameTop,
  frameBottom,
  passed,
  isSettingUp,
  shownVp,
  shownCoins,
  shownWorkers,
  projectedTotal,
  scorePreview,
  buttonMode,
  confirmAction,
  onInspectToggle,
  onVpClick,
  onVpContextMenu,
  historyStore,
}: CompactPlayerPanelProps) {
  const dwellingsLeft = countRemaining(player.dwellingBank) + (player.extraDwelling ? 1 : 0);
  const tpLeft = countRemaining(player.tradingPostBank);
  const templesLeft = countRemaining(player.templeBank);
  const shLeft = countRemaining(player.strongholdBank);
  const saLeft = countRemaining(player.sanctuaryBank);

  const bowlCounts = [player.power.bowl1, player.power.bowl2, player.power.bowl3] as const;
  const bowlLabels = ['I', 'II', 'III'] as const;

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
        className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[5px] bg-[#18222d] px-2 py-1.5"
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
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 truncate text-xs leading-tight font-bold">
              <span className="truncate">{factionName(player.faction)}</span>
              {passed && (
                <span className="shrink-0 rounded bg-slate-700/80 px-1 py-0.5 text-[10px] font-semibold text-slate-300">
                  Passed
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#c7d4e2]">
              <span data-anim-anchor={animAnchorHolding(player.faction, 'coin')} title="Coins">
                {shownCoins}c
              </span>
              <span data-anim-anchor={animAnchorHolding(player.faction, 'worker')} title="Workers">
                {shownWorkers}w
              </span>
              <span data-anim-anchor={animAnchorHolding(player.faction, 'priest')} title="Priests">
                {player.priests.length}p
              </span>

              {/* Compact mini power bowls I/II/III */}
              <span
                className="inline-flex items-center gap-0.5"
                title={`Power bowls I:${player.power.bowl1} / II:${player.power.bowl2} / III:${player.power.bowl3}`}
              >
                {bowlCounts.map((count, idx) => (
                  <span
                    key={bowlLabels[idx]}
                    className="inline-flex items-center rounded px-1 text-[10px] leading-tight font-extrabold text-[#24122a]"
                    style={{
                      backgroundColor: BOWL_FILLS[idx],
                      border: `1px solid ${BOWL_EDGES[idx]}`,
                    }}
                  >
                    {count}
                  </span>
                ))}
              </span>

              {/* Compact building counts */}
              <span
                className="text-[10px] text-[#9eb1c4]"
                title={`Buildings remaining — Dwellings: ${dwellingsLeft}, Trading Posts: ${tpLeft}, Temples: ${templesLeft}, Stronghold: ${shLeft}, Sanctuary: ${saLeft}`}
              >
                D{dwellingsLeft} TP{tpLeft} Te{templesLeft} SH{shLeft} SA{saLeft}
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

        {/* Favors, Pass Tile, VP & Confirm button */}
        <div className="flex shrink-0 items-center gap-1.5">
          {player.favorTiles.length > 0 && (
            <span
              className="rounded border border-[#fbba25]/35 bg-[#253342] px-1.5 py-0.5 text-[10px] font-bold text-[#f0d27a]"
              title={`${player.favorTiles.length} favor tile(s)`}
            >
              ★{player.favorTiles.length}
            </span>
          )}
          {player.passTile !== null && (
            <span
              className="rounded border border-[#7d683a]/70 bg-[#e2cf96]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#f4e9c3]"
              title={describePassTile(player.passTile)}
            >
              P{player.passTile + 1}
            </span>
          )}

          {/* VP Badge */}
          <button
            type="button"
            data-anim-anchor={animAnchorHolding(player.faction, 'vp')}
            onClick={onVpClick}
            onContextMenu={onVpContextMenu}
            className="flex items-center gap-1 rounded bg-[#23303e] px-1.5 py-0.5 text-xs font-extrabold text-[#f0d27a] hover:bg-[#2d3e4f]"
            title={
              state.phase === 'SettingStartingVictoryPoints' || isSettingUp
                ? 'Click +1, Shift+Click +10, Right-click -1, Shift+Right-click -10'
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
