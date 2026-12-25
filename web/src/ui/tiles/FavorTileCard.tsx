import { PARCHMENT_BOTTOM, PARCHMENT_EDGE, PARCHMENT_TOP, TRACK_COLORS } from '@art/index';
import { describeFavor, FAVORS, isZeroIncome } from '@core/index';
import { IconSvg } from '@ui/primitives';

export interface FavorTileCardProps {
  readonly favorId: number;
  readonly count?: number;
  readonly highlighted?: boolean;
  readonly disabled?: boolean;
  readonly compact?: boolean;
  readonly selected?: boolean;
  readonly animAnchor?: string;
  readonly onClick?: () => void;
  readonly className?: string;
}

export function FavorTileCard({
  favorId,
  count,
  highlighted = false,
  disabled = false,
  compact = false,
  selected = false,
  animAnchor,
  onClick,
  className = '',
}: FavorTileCardProps) {
  const favor = FAVORS[favorId];
  if (!favor) return null;

  const trackColor = TRACK_COLORS[favor.track];
  const iconSize = compact ? 18 : 22;
  const empty = count !== undefined && count <= 0;
  const isDisabled = disabled || empty;
  const borderColor = highlighted || selected ? '#fbba25' : PARCHMENT_EDGE;

  const inner = (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-md border-2"
      style={{
        background: `linear-gradient(180deg, ${PARCHMENT_TOP} 0%, ${PARCHMENT_BOTTOM} 100%)`,
        borderColor,
      }}
    >
      {/* Colored cult track header bar with step pips */}
      <div
        className="flex items-center justify-between px-1.5 py-0.5"
        style={{ backgroundColor: trackColor }}
      >
        <div className="flex items-center gap-0.5" aria-hidden="true">
          {Array.from({ length: favor.steps }, (_, i) => (
            <span
              key={i}
              className="inline-block h-2 w-2 rounded-full border border-black/60 bg-white/95 shadow-xs"
            />
          ))}
        </div>
        <span className="text-[10px] leading-none font-extrabold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]">
          +{favor.steps}
        </span>
      </div>

      {/* Effect icons */}
      <div className="flex flex-1 items-center justify-center gap-1 px-1 py-0.5">
        {!isZeroIncome(favor.income) && (
          <>
            {favor.income.coins > 0 && (
              <IconSvg id="coin" size={iconSize} count={favor.income.coins} />
            )}
            {favor.income.workers > 0 && (
              <IconSvg id="worker" size={iconSize} count={favor.income.workers} />
            )}
            {favor.income.power > 0 && (
              <IconSvg id="powerGain" size={iconSize} count={favor.income.power} />
            )}
          </>
        )}
        {favor.victoryPointsPerDwelling > 0 && (
          <>
            <IconSvg id="whenDwelling" size={iconSize} />
            <IconSvg id="points" size={iconSize - 2} count={favor.victoryPointsPerDwelling} />
          </>
        )}
        {favor.victoryPointsPerTradingPost > 0 && (
          <>
            <IconSvg id="whenTradingPost" size={iconSize} />
            <IconSvg id="points" size={iconSize - 2} count={favor.victoryPointsPerTradingPost} />
          </>
        )}
        {favor.passVictoryPoints.length > 0 && (
          <div className="flex items-center gap-0.5">
            <IconSvg id="onPass" size={iconSize - 2} />
            <span className="text-[10px] font-extrabold text-amber-950">2/3/3/4</span>
          </div>
        )}
        {favor.townPowerReduction > 0 && (
          <div className="flex items-center gap-0.5">
            <IconSvg id="town" size={iconSize} />
            <span className="text-[11px] font-extrabold text-amber-950">6</span>
          </div>
        )}
        {favor.bonusAction === 'CultStep' && (
          <div className="relative flex items-center justify-center">
            <IconSvg id="actionOctagon" size={iconSize + 4} />
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <IconSvg id="anyCultStep" size={iconSize - 4} />
            </span>
          </div>
        )}
        {isZeroIncome(favor.income) &&
          favor.victoryPointsPerDwelling === 0 &&
          favor.victoryPointsPerTradingPost === 0 &&
          favor.passVictoryPoints.length === 0 &&
          favor.townPowerReduction === 0 &&
          favor.bonusAction === null && (
            <span className="text-[11px] font-extrabold text-amber-950/80">
              {favor.track} +{favor.steps}
            </span>
          )}
      </div>

      {/* Stack count badge */}
      {count !== undefined && (
        <span className="pointer-events-none absolute right-0.5 bottom-0.5 rounded bg-slate-950/85 px-1 text-[9px] leading-tight font-bold text-slate-100">
          ×{count}
        </span>
      )}
    </div>
  );

  const sizeClass = compact ? 'h-11 w-20' : 'h-13 w-24';
  const ringClass =
    highlighted || selected
      ? 'ring-2 ring-amber-400 shadow-[0_0_10px_rgba(251,186,37,0.5)]'
      : 'hover:brightness-110';
  const label = `${describeFavor(favorId).replace(/\n/g, '; ')}${count !== undefined ? ` (${count} left)` : ''}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={isDisabled}
        data-anim-anchor={animAnchor}
        title={describeFavor(favorId)}
        aria-label={label}
        aria-pressed={selected || undefined}
        className={`relative block rounded-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${sizeClass} ${
          empty
            ? 'cursor-not-allowed opacity-30'
            : isDisabled
              ? 'cursor-default opacity-95'
              : `${ringClass} cursor-pointer`
        } ${className}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      data-anim-anchor={animAnchor}
      title={describeFavor(favorId)}
      aria-label={label}
      className={`relative block ${sizeClass} ${empty ? 'opacity-30' : ''} ${className}`}
    >
      {inner}
    </div>
  );
}
