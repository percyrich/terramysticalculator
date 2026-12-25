import { useState, type MouseEvent } from 'react';
import { factionPortraitUrl } from '@art/index';
import {
  factionName,
  scorePreviewCultPoints,
  type GameState,
  type Income,
  type PlayerState,
  type ScorePreview,
} from '@core/index';
import type { HistoryStore } from '@store/index';
import { animAnchorHolding, animAnchorPortrait } from '@ui/anim-anchors';
import type { PlayerButtonMode } from '@ui/contracts';
import { IconSvg } from '@ui/primitives';
import { PlayerButton } from './PlayerButton';

export interface PlayerPanelHeaderProps {
  readonly player: PlayerState;
  readonly state: GameState;
  readonly mode: 'open' | 'inspected';
  readonly frameHex: string;
  readonly edgeColor: string;
  readonly passed: boolean;
  readonly isSettingUp: boolean;
  readonly income: Income;
  readonly shownVp: number;
  readonly projectedTotal: number;
  readonly scorePreview?: ScorePreview;
  readonly canAdvancePyro: boolean;
  readonly buttonMode: PlayerButtonMode;
  readonly confirmAction?: () => void;
  readonly onInspectToggle?: () => void;
  readonly onVpClick: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly onVpContextMenu: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly historyStore: HistoryStore;
}

export function PlayerPanelHeader({
  player,
  state,
  mode,
  frameHex,
  edgeColor,
  passed,
  isSettingUp,
  income,
  shownVp,
  projectedTotal,
  scorePreview,
  canAdvancePyro,
  buttonMode,
  confirmAction,
  onInspectToggle,
  onVpClick,
  onVpContextMenu,
  historyStore,
}: PlayerPanelHeaderProps) {
  const [showPreview, setShowPreview] = useState(false);
  const cultPreviewPts = scorePreview ? scorePreviewCultPoints(scorePreview) : 0;

  const handleVpClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (state.phase === 'SettingStartingVictoryPoints' || isSettingUp) {
      onVpClick(event);
      return;
    }
    event.stopPropagation();
    setShowPreview((prev) => !prev);
  };

  return (
    <>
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
            onClick={handleVpClick}
            onContextMenu={onVpContextMenu}
            className="tm-sunken flex items-center gap-1 px-2 py-1 text-sm font-extrabold text-[#f0d27a] hover:brightness-110"
            title={
              state.phase === 'SettingStartingVictoryPoints' || isSettingUp
                ? 'Click +1, Shift+Click +10, Right-click -1, Shift+Right-click -10'
                : 'Toggle projected final score breakdown'
            }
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
    </>
  );
}
