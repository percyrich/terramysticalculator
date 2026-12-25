import { frameEdgeColor, shadeColor } from '@art/index';
import type { PlayerButtonMode } from '@ui/contracts';

export interface PlayerButtonProps {
  readonly mode: PlayerButtonMode;
  readonly ringColor: string;
  readonly size?: number;
  readonly label: string;
  readonly onClick?: () => void;
  readonly className?: string;
}

/**
 * Circular Godot turn/confirm button (colored ring + dark center).
 * Used both in `PlayerPanelView` and in `TopPanelBar`'s left purple socket.
 */
export function PlayerButton({
  mode,
  ringColor,
  size = 44,
  label,
  onClick,
  className = '',
}: PlayerButtonProps) {
  if (mode === 'hidden') return null;

  const clickable = mode === 'confirm' && onClick !== undefined;
  const edge = frameEdgeColor(ringColor);
  const ringTop = shadeColor(ringColor, 0.22);
  const ringBottom = shadeColor(ringColor, -0.22);
  const innerSize = Math.round(size * 0.68);

  return (
    <button
      type="button"
      onClick={clickable ? onClick : undefined}
      disabled={!clickable}
      aria-label={label}
      title={label}
      className={`tm-subtle-pulse relative inline-flex shrink-0 items-center justify-center rounded-full border-0 p-0 select-none ${
        mode === 'confirm' ? 'tm-confirm-pulse cursor-pointer' : 'cursor-default'
      } ${className}`}
      style={{
        width: size,
        height: size,
        minWidth: size,
        minHeight: size,
        background: `linear-gradient(180deg, ${ringTop} 0%, ${ringColor} 50%, ${ringBottom} 100%)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.35), 0 0 0 1.5px ${edge}, 0 2px 6px rgba(0,0,0,0.55)`,
        opacity: mode === 'blank' ? 0.72 : 1,
      }}
    >
      <span
        className="flex items-center justify-center rounded-full"
        style={{
          width: innerSize,
          height: innerSize,
          background:
            mode === 'confirm'
              ? 'radial-gradient(circle at 35% 30%, #2a3c4f 0%, #141e29 100%)'
              : 'radial-gradient(circle at 35% 30%, #1d2834 0%, #0f161f 100%)',
          boxShadow: `inset 0 2px 4px rgba(0,0,0,0.7), 0 0 0 1px ${edge}`,
        }}
      >
        {mode === 'waiting' && (
          <span className="flex items-center gap-[3px]" aria-hidden="true">
            <span
              className="tm-waiting-dot block h-1.5 w-1.5 rounded-full bg-[#d8e3ee]"
              style={{ animationDelay: '0ms' }}
            />
            <span
              className="tm-waiting-dot block h-1.5 w-1.5 rounded-full bg-[#d8e3ee]"
              style={{ animationDelay: '200ms' }}
            />
            <span
              className="tm-waiting-dot block h-1.5 w-1.5 rounded-full bg-[#d8e3ee]"
              style={{ animationDelay: '400ms' }}
            />
          </span>
        )}

        {mode === 'confirm' && (
          <svg
            viewBox="0 0 24 24"
            width={Math.round(innerSize * 0.68)}
            height={Math.round(innerSize * 0.68)}
            aria-hidden="true"
            style={{ display: 'block' }}
          >
            <path
              d="M4.5 12.8 L9.6 17.8 L19.5 6.8"
              fill="none"
              stroke="#fbba25"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
    </button>
  );
}
