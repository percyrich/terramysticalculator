import { POWER_PURPLE, UI_STONE_DARK, UI_STONE_LIGHT } from '@art/index';
import { describePowerAction, POWER_ACTIONS } from '@core/index';
import { animAnchorPowerAction } from '@ui/anim-anchors';
import { IconSvg } from '@ui/primitives';

export interface PowerActionCardProps {
  readonly actionId: number;
  readonly cost?: number;
  readonly taken?: boolean;
  readonly highlighted?: boolean;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly compact?: boolean;
  readonly onClick?: () => void;
  readonly className?: string;
}

export function PowerActionCard({
  actionId,
  cost,
  taken = false,
  highlighted = false,
  selected = false,
  disabled = false,
  compact = false,
  onClick,
  className = '',
}: PowerActionCardProps) {
  const action = POWER_ACTIONS[actionId];
  if (!action) return null;

  const displayCost = cost ?? action.cost;
  const iconSize = compact ? 22 : 26;
  const isLit = highlighted || selected;
  const anchor = animAnchorPowerAction(actionId);

  const rewardIcon =
    action.bridges > 0 ? (
      <IconSvg id="bridgeIcon" size={iconSize - 2} />
    ) : action.spades > 0 ? (
      <IconSvg
        id="spade"
        size={iconSize - 2}
        count={action.spades > 1 ? action.spades : undefined}
      />
    ) : action.income.priests > 0 ? (
      <IconSvg id="priest" size={iconSize - 2} />
    ) : action.income.workers > 0 ? (
      <IconSvg id="worker" size={iconSize - 2} count={action.income.workers} />
    ) : (
      <IconSvg id="coin" size={iconSize - 2} count={action.income.coins} />
    );

  const inner = (
    <div
      className="relative flex h-full w-full items-center justify-between gap-1 rounded-lg border-2 px-1.5 py-1"
      style={{
        background: `linear-gradient(180deg, ${UI_STONE_LIGHT} 0%, ${UI_STONE_DARK} 100%)`,
        borderColor: isLit ? '#fbba25' : POWER_PURPLE,
      }}
    >
      {/* Purple power cost badge */}
      <IconSvg id="powerSpend" size={iconSize} count={displayCost} />

      {/* Orange action octagon with reward icon */}
      <div className="relative flex items-center justify-center">
        <IconSvg id={taken ? 'actionOctagonUsed' : 'actionOctagon'} size={iconSize + 10} />
        {!taken && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {rewardIcon}
          </span>
        )}
      </div>

      {/* Taken cross overlay */}
      {taken && (
        <span
          className="pointer-events-none absolute inset-0 rounded-md bg-slate-950/40"
          aria-hidden="true"
        />
      )}
    </div>
  );

  const sizeClass = compact ? 'h-11 w-20' : 'h-13 w-26';
  const ringClass = isLit
    ? 'ring-2 ring-amber-400 shadow-[0_0_12px_rgba(251,186,37,0.45)]'
    : 'hover:brightness-110';
  const label = `${describePowerAction(actionId)}${taken ? ' (taken)' : ''}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        data-anim-anchor={anchor}
        title={label}
        aria-label={label}
        aria-pressed={selected || undefined}
        className={`relative block rounded-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${sizeClass} ${
          disabled ? 'cursor-not-allowed opacity-45' : `${ringClass} cursor-pointer`
        } ${className}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      data-anim-anchor={anchor}
      title={label}
      aria-label={label}
      className={`relative block ${sizeClass} ${disabled ? 'opacity-45' : ''} ${className}`}
    >
      {inner}
    </div>
  );
}
