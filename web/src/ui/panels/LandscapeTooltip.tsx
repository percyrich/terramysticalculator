import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  hasLandscape,
  landscapeText,
  type Faction,
  type GameState,
  type LandscapeSide,
} from '@core/index';

export interface LandscapeTooltipProps {
  readonly state: GameState;
  readonly faction: Faction;
  readonly side: LandscapeSide;
  readonly children: ReactNode;
}

const HOVER_DELAY_MS = 350;
const CLOSE_DELAY_MS = 180;
const LONG_PRESS_MS = 500;
const VIEWPORT_MARGIN = 8;

/**
 * Accessible tooltip/toggletip for a faction's Special Landscape (WCAG 1.4.13 compliant).
 * - Desktop: hover or keyboard focus opens; moving pointer into tooltip keeps it open.
 * - Touch & keyboard: visible "i" toggletip button + long-press on the well toggles pinned view.
 * - Dismissible via Escape, outside tap, or the close button; always clamped inside the viewport.
 */
export function LandscapeTooltip({ state, faction, side, children }: LandscapeTooltipProps) {
  const text = landscapeText(state, faction, side);
  const placed = hasLandscape(state, faction);
  const tooltipId = useId();

  const [hoveredOpen, setHoveredOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const isOpen = (hoveredOpen || pinnedOpen) && text !== null;

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const dismiss = useCallback(() => {
    clearTimers();
    setHoveredOpen(false);
    setPinnedOpen(false);
  }, [clearTimers]);

  // Dismiss on Escape or outside pointerdown while open.
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        dismiss();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      dismiss();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [dismiss, isOpen]);

  // Clamp tooltip position inside the viewport whenever opened or resized.
  const updatePosition = useCallback(() => {
    const anchor = containerRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;

    const anchorRect = anchor.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const idealLeft = anchorRect.left + anchorRect.width / 2 - panelRect.width / 2;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(idealLeft, vw - panelRect.width - VIEWPORT_MARGIN),
    );

    const spaceAbove = anchorRect.top - VIEWPORT_MARGIN;
    const spaceBelow = vh - anchorRect.bottom - VIEWPORT_MARGIN;
    let top: number;
    if (spaceAbove >= panelRect.height + 6) {
      top = anchorRect.top - panelRect.height - 6;
    } else if (spaceBelow >= panelRect.height + 6) {
      top = anchorRect.bottom + 6;
    } else {
      top = Math.max(
        VIEWPORT_MARGIN,
        Math.min(anchorRect.top, vh - panelRect.height - VIEWPORT_MARGIN),
      );
    }

    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.visibility = 'visible';
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, updatePosition, side, faction]);

  if (text === null) {
    return <>{children}</>;
  }

  const scheduleHoverOpen = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (hoveredOpen || pinnedOpen) return;
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      setHoveredOpen(true);
    }, HOVER_DELAY_MS);
  };

  const scheduleHoverClose = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (pinnedOpen) return;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setHoveredOpen(false);
    }, CLOSE_DELAY_MS);
  };

  const handleWellPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') return;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      setPinnedOpen(true);
    }, LONG_PRESS_MS);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const rows: readonly { readonly label: string; readonly value: string }[] = [
    { label: 'Prerequisite', value: text.prerequisite },
    { label: 'Cost', value: text.cost },
    ...(text.power !== null ? [{ label: 'Power', value: text.power }] : []),
    ...(text.side !== null
      ? [
          {
            label: 'Side',
            value: placed ? text.side : `${text.side} (click/tap flip to turn over)`,
          },
        ]
      : []),
    { label: 'Effect', value: text.effect },
  ];

  return (
    <div
      ref={containerRef}
      className="relative inline-flex flex-col items-center"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') scheduleHoverOpen();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') scheduleHoverClose();
      }}
      onPointerDown={handleWellPointerDown}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onPointerMove={cancelLongPress}
    >
      <div className="relative flex items-start gap-0.5">
        {children}
        <button
          type="button"
          aria-label={`Inspect ${text.name} special landscape`}
          aria-expanded={isOpen}
          aria-controls={isOpen ? tooltipId : undefined}
          onClick={(event) => {
            event.stopPropagation();
            clearTimers();
            setPinnedOpen((prev) => !prev);
            setHoveredOpen(false);
          }}
          onFocus={() => setHoveredOpen(true)}
          onBlur={(event) => {
            if (!pinnedOpen && !panelRef.current?.contains(event.relatedTarget as Node | null)) {
              setHoveredOpen(false);
            }
          }}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#6e5528] bg-[#2b3949] text-[10px] font-extrabold text-[#f0d27a] hover:bg-[#3a4f63]"
          style={{ minHeight: '20px', minWidth: '20px' }}
          title={`Details: ${text.name}`}
        >
          i
        </button>
      </div>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            id={tooltipId}
            role="dialog"
            aria-label={text.name}
            onPointerEnter={() => {
              if (closeTimerRef.current !== null) {
                window.clearTimeout(closeTimerRef.current);
                closeTimerRef.current = null;
              }
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') scheduleHoverClose();
            }}
            className="tm-stone-frame fixed z-50 w-[min(20rem,calc(100vw-16px))] p-2.5 text-left text-xs text-[#f2f6f9]"
            style={{ left: '-9999px', top: '-9999px', visibility: 'hidden' }}
          >
            <div className="mb-1.5 flex items-start justify-between gap-2 border-b border-[#3f5567] pb-1">
              <span className="font-bold text-[#f0d27a]">{text.name}</span>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  dismiss();
                }}
                aria-label={`Close ${text.name} details`}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#22303b] text-[11px] font-bold text-[#c7d4e2] hover:bg-[#3a4f63]"
                style={{ minHeight: '20px', minWidth: '20px' }}
              >
                ×
              </button>
            </div>
            <dl className="m-0 flex flex-col gap-1">
              {rows.map((row) => (
                <div key={row.label} className="grid grid-cols-[auto_1fr] gap-x-2">
                  <dt className="font-semibold text-[#a9b9c8]">{row.label}:</dt>
                  <dd className="m-0 text-[#f2f6f9]">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>,
          document.body,
        )}
    </div>
  );
}
