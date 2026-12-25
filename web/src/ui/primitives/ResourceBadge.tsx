import type { IconId } from '@art/index';
import { IconSvg } from './IconSvg';

export interface ResourceBadgeProps {
  readonly icon: IconId;
  readonly value: number | string;
  readonly size?: number;
  readonly negative?: boolean;
  readonly income?: boolean;
  readonly title?: string;
  readonly className?: string;
}

export function ResourceBadge({
  icon,
  value,
  size = 28,
  negative = false,
  income = false,
  title,
  className,
}: ResourceBadgeProps) {
  const numColor = negative ? '#ff6b6b' : '#ffffff';
  return (
    <span
      title={title}
      className={`inline-flex flex-col items-center select-none ${className ?? ''}`}
    >
      <IconSvg id={icon} size={size} count={value} countColor={numColor} />
      {income && <IconSvg id="incomeHand" size={Math.round(size * 0.72)} className="-mt-1.5" />}
    </span>
  );
}
