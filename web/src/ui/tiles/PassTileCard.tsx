import type React from 'react';
import { PARCHMENT_BOTTOM, PARCHMENT_EDGE, PARCHMENT_TOP, type IconId } from '@art/index';
import { describePassTile, PASS_TILES } from '@core/index';
import { animAnchorPassTile } from '@ui/anim-anchors';
import { IconSvg } from '@ui/primitives';

export interface PassTileCardProps {
  readonly tileId: number;
  readonly coins?: number;
  readonly highlighted?: boolean;
  readonly disabled?: boolean;
  readonly compact?: boolean;
  readonly selected?: boolean;
  readonly orderBadge?: number;
  readonly animAnchor?: string;
  readonly onClick?: () => void;
  readonly onContextMenu?: (event: React.MouseEvent<HTMLElement>) => void;
  readonly className?: string;
}

function scoredBuildingIcon(tileId: number): IconId {
  const tile = PASS_TILES[tileId]!;
  if (tile.passScoredBuildings.includes('Stronghold')) return 'whenBigBuilding';
  if (tile.passScoredBuildings.includes('TradingPost')) return 'whenTradingPost';
  if (tile.passScoredBuildings.includes('Temple')) return 'whenTemple';
  return 'whenDwelling';
}

export function PassTileCard({
  tileId,
  coins = 0,
  highlighted = false,
  disabled = false,
  compact = false,
  selected = false,
  orderBadge,
  animAnchor,
  onClick,
  onContextMenu,
  className = '',
}: PassTileCardProps) {
  const tile = PASS_TILES[tileId];
  if (!tile) return null;

  const anchor = animAnchor ?? animAnchorPassTile(tileId);
  const iconSize = compact ? 22 : 26;
  const borderColor = highlighted || selected ? '#fbba25' : PARCHMENT_EDGE;
  const ringClass =
    highlighted || selected
      ? 'ring-2 ring-amber-400 shadow-[0_0_12px_rgba(251,186,37,0.45)]'
      : 'hover:brightness-110';

  const content = (
    <div
      className="relative flex h-full w-full flex-col items-center justify-between rounded-md border-2 px-1 py-1.5"
      style={{
        background: `linear-gradient(180deg, ${PARCHMENT_TOP} 0%, ${PARCHMENT_BOTTOM} 100%)`,
        borderColor,
      }}
    >
      {/* Top: Income */}
      <div className="flex flex-col items-center gap-0.5">
        {tile.income.coins > 0 && <IconSvg id="coin" size={iconSize} count={tile.income.coins} />}
        {tile.income.workers > 0 && (
          <IconSvg id="worker" size={iconSize} count={tile.income.workers} />
        )}
        {tile.income.priests > 0 && (
          <IconSvg id="priest" size={iconSize} count={tile.income.priests} />
        )}
        {tile.income.power > 0 && (
          <IconSvg id="powerGain" size={iconSize} count={tile.income.power} />
        )}
        {tile.shippingBonus > 0 && (
          <IconSvg id="shipping" size={iconSize} count={`+${tile.shippingBonus}`} />
        )}
      </div>

      {/* Bottom: Bonus action or pass scoring */}
      <div className="flex flex-col items-center gap-0.5">
        {tile.bonusAction !== null && (
          <div className="relative flex items-center justify-center">
            <IconSvg id="actionOctagon" size={iconSize + 8} />
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <IconSvg
                id={tile.bonusAction === 'OneSpade' ? 'spade' : 'anyCultStep'}
                size={iconSize - 4}
              />
            </span>
          </div>
        )}
        {tile.passVictoryPointsPerBuilding > 0 && (
          <div className="flex flex-col items-center gap-0.5">
            <IconSvg id={scoredBuildingIcon(tileId)} size={iconSize - 2} />
            <IconSvg id="points" size={iconSize - 4} count={tile.passVictoryPointsPerBuilding} />
          </div>
        )}
        {tile.passVictoryPointsPerShipping > 0 && (
          <div className="flex flex-col items-center gap-0.5">
            <IconSvg id="shipping" size={iconSize - 2} />
            <IconSvg id="points" size={iconSize - 4} count={tile.passVictoryPointsPerShipping} />
          </div>
        )}
      </div>

      {/* Accumulated coins badge */}
      {coins > 0 && (
        <span
          className="pointer-events-none absolute -top-2 -right-2 flex items-center justify-center rounded-full bg-slate-950/90 p-0.5 shadow ring-1 ring-amber-400"
          title={`${coins} bonus coin${coins === 1 ? '' : 's'}`}
        >
          <IconSvg id="coin" size={20} count={coins} />
        </span>
      )}

      {/* Setup order badge */}
      {orderBadge !== undefined && (
        <span className="pointer-events-none absolute -top-2 -left-2 flex h-5 w-5 items-center justify-center rounded-full border border-slate-950 bg-amber-400 text-[11px] font-extrabold text-slate-950 shadow">
          {orderBadge}
        </span>
      )}
    </div>
  );

  const label = `Pass tile ${tileId + 1}${coins > 0 ? ` (${coins} coins)` : ''}: ${describePassTile(tileId).replace(/\n/g, '; ')}`;
  const sizeClass = compact ? 'h-24 w-12' : 'h-32 w-15';
  const stateClass = disabled ? 'opacity-40 cursor-not-allowed' : `${ringClass} cursor-pointer`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        onContextMenu={onContextMenu}
        disabled={disabled}
        data-anim-anchor={anchor}
        title={describePassTile(tileId)}
        aria-label={label}
        aria-pressed={selected || undefined}
        className={`relative block rounded-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${sizeClass} ${stateClass} ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      onContextMenu={onContextMenu}
      data-anim-anchor={anchor}
      title={describePassTile(tileId)}
      aria-label={label}
      className={`relative block ${sizeClass} ${disabled ? 'opacity-40' : ''} ${className}`}
    >
      {content}
    </div>
  );
}
