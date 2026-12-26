import { useEffect, useLayoutEffect, useRef } from 'react';
import { defaultHistoryStore, useHistoryStore } from '@store/index';

const PIECE_SLIDE_SELECTOR = '[data-anim-anchor^="piece:"], [data-anim-anchor^="bridge:"]';
const SLIDE_DURATION_MS = 220;
const MIN_MOVE_PX = 2;
const MAX_MOVE_PX = 2600;

interface AnchorCenter {
  readonly x: number;
  readonly y: number;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function snapshotAnchors(): {
  rects: Map<string, AnchorCenter>;
  elements: Map<string, Element>;
} {
  const rects = new Map<string, AnchorCenter>();
  const elements = new Map<string, Element>();
  if (typeof document === 'undefined') return { rects, elements };

  const nodes = document.querySelectorAll(PIECE_SLIDE_SELECTOR);
  for (const el of nodes) {
    const key = el.getAttribute('data-anim-anchor');
    if (!key) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    rects.set(key, {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
    elements.set(key, el);
  }
  return { rects, elements };
}

/**
 * Web Animations API FLIP helper that smoothly slides moved pieces and bridges
 * (`[data-anim-anchor^="piece:"]` and `[data-anim-anchor^="bridge:"]`) across
 * `dispatch`, `redo`, and `undo` transitions using compositor-only `transform`.
 */
export function usePieceSlides(): void {
  const history = useHistoryStore(defaultHistoryStore);
  const prevRectsRef = useRef<Map<string, AnchorCenter>>(new Map());
  const activeAnimsRef = useRef<Set<Animation>>(new Set());

  // Reset cached rects on viewport resize so layout reflows do not trigger spurious slides.
  useEffect(() => {
    const handleResize = () => {
      prevRectsRef.current = snapshotAnchors().rects;
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Cancel active slide animations on unmount.
  useEffect(() => {
    const activeAnims = activeAnimsRef.current;
    return () => {
      for (const anim of activeAnims) {
        try {
          anim.cancel();
        } catch {
          // Ignore already-finished animations
        }
      }
      activeAnims.clear();
    };
  }, []);

  useLayoutEffect(() => {
    const transition = history.lastTransition;
    const { rects: nextRects, elements } = snapshotAnchors();

    if (
      transition &&
      (transition.kind === 'jump' || transition.kind === 'load' || transition.kind === 'reset')
    ) {
      for (const anim of activeAnimsRef.current) {
        try {
          anim.cancel();
        } catch {
          // Ignore already-finished animations
        }
      }
      activeAnimsRef.current.clear();
      prevRectsRef.current = nextRects;
      return;
    }

    const shouldAnimate =
      !prefersReducedMotion() &&
      transition !== null &&
      (transition.kind === 'dispatch' || transition.kind === 'redo' || transition.kind === 'undo');

    if (shouldAnimate && prevRectsRef.current.size > 0) {
      for (const [key, next] of nextRects) {
        const prev = prevRectsRef.current.get(key);
        if (!prev) continue;
        const dx = prev.x - next.x;
        const dy = prev.y - next.y;
        const dist = Math.hypot(dx, dy);
        if (dist < MIN_MOVE_PX || dist > MAX_MOVE_PX) continue;

        const el = elements.get(key);
        if (!el || typeof el.animate !== 'function') continue;

        const anim = el.animate(
          [
            { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: SLIDE_DURATION_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        );
        activeAnimsRef.current.add(anim);
        void anim.finished.then(
          () => {
            activeAnimsRef.current.delete(anim);
          },
          () => {
            activeAnimsRef.current.delete(anim);
          },
        );
      }
    }

    prevRectsRef.current = nextRects;
  }, [history.revision, history.lastTransition]);
}
