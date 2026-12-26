import type React from 'react';
import { PARCHMENT_BOTTOM, PARCHMENT_EDGE, PARCHMENT_TOP } from '@art/index';
import { describeKeyTile, isZeroIncome, KEY_TILES } from '@core/index';
import { IconSvg } from '@ui/primitives';

export interface KeyTileCardProps {
  readonly tileId: number;
  readonly count?: number;
  readonly highlighted?: boolean;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly compact?: boolean;
  readonly onPointerDown?: (event: React.PointerEvent<HTMLButtonElement>) => void;
  readonly onClick?: () => void;
  readonly className?: string;
}

export function KeyTileCard({
  tileId,
  count,
  highlighted = false,
  selected = false,
  disabled = false,
  compact = false,
  onPointerDown,
  onClick,
  className = '',
}: KeyTileCardProps) {
  const tile = KEY_TILES[tileId];
  if (!tile) return null;

  const empty = count !== undefined && count <= 0;
  const isDisabled = disabled || empty;
  const iconSize = compact ? 18 : 22;
  const borderColor = highlighted || selected ? '#fbba25' : PARCHMENT_EDGE;

  const inner = (
    <div
      className="relative flex h-full w-full flex-col items-center justify-between rounded-md border-2 px-1 py-1"
      style={{
        background: `linear-gradient(180deg, ${PARCHMENT_TOP} 0%, ${PARCHMENT_BOTTOM} 100%)`,
        borderColor,
      }}
    >
      {/* Top row: key(s) + VP */}
      <div className="flex items-center justify-center gap-0.5">
        <IconSvg id="key" size={iconSize - 2} count={tile.keys > 1 ? tile.keys : undefined} />
        <IconSvg id="points" size={iconSize} count={tile.victoryPoints} />
      </div>

      {/* Bottom row: secondary reward */}
      <div className="flex items-center justify-center gap-0.5">
        {!isZeroIncome(tile.income) && (
          <>
            {tile.income.coins > 0 && (
              <IconSvg id="coin" size={iconSize} count={tile.income.coins} />
            )}
            {tile.income.workers > 0 && (
              <IconSvg id="worker" size={iconSize} count={tile.income.workers} />
            )}
            {tile.income.priests > 0 && (
              <IconSvg id="priest" size={iconSize} count={tile.income.priests} />
            )}
            {tile.income.power > 0 && (
              <IconSvg id="powerGain" size={iconSize} count={tile.income.power} />
            )}
          </>
        )}
        {tile.stepsOnEveryTrack > 0 && (
          <IconSvg
            id="everyCultStep"
            size={iconSize}
            count={tile.stepsOnEveryTrack > 1 ? tile.stepsOnEveryTrack : undefined}
          />
        )}
        {tile.shippingUpgrade && <IconSvg id="shipping" size={iconSize} count="+1" />}
      </div>

      {/* Stack count badge */}
      {count !== undefined && (
        <span className="pointer-events-none absolute right-0.5 bottom-0.5 rounded bg-slate-950/85 px-1 text-[9px] leading-tight font-bold text-slate-100">
          ×{count}
        </span>
      )}
    </div>
  );

  const sizeClass = compact ? 'h-14 w-14' : 'h-16 w-16';
  const ringClass =
    highlighted || selected
      ? 'ring-2 ring-amber-400 shadow-[0_0_12px_rgba(251,186,37,0.5)]'
      : 'hover:brightness-110';
  const label = `Town key: ${describeKeyTile(tileId).replace(/\n/g, '; ')}${count !== undefined ? ` (${count} left)` : ''}`;

  if (onClick || onPointerDown) {
    return (
      <button
        type="button"
        onClick={onClick}
        onPointerDown={isDisabled ? undefined : onPointerDown}
        disabled={isDisabled}
        title={describeKeyTile(tileId)}
        aria-label={label}
        aria-pressed={selected || undefined}
        className={`relative block rounded-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${sizeClass} ${
          empty
            ? 'cursor-not-allowed opacity-30'
            : isDisabled
              ? 'cursor-default opacity-95'
              : `${onPointerDown ? 'tm-drag-handle' : 'cursor-pointer'} ${ringClass}`
        } ${className}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      title={describeKeyTile(tileId)}
      aria-label={label}
      className={`relative block ${sizeClass} ${empty ? 'opacity-30' : ''} ${className}`}
    >
      {inner}
    </div>
  );
}
