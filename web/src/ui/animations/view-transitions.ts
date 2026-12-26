import { flushSync } from 'react-dom';
import { prefersReducedMotion } from './gathering-light-waapi';

export interface ViewTransitionOptions {
  readonly focusTarget?: () => HTMLElement | null;
  readonly transitionEl?: HTMLElement | null;
  readonly transitionName?: string;
}

/** Tracks active dynamic `view-transition-name` owners so no two elements share a name. */
const activeTransitionOwners = new Map<string, HTMLElement>();

/** Tracks the currently running ViewTransition so rapid consecutive transitions skip cleanly. */
let activeTransition: ViewTransition | null = null;

function clearTransitionName(el: HTMLElement | null | undefined, name: string | undefined): void {
  if (!el || !name) return;
  if (el.style.viewTransitionName === name) {
    el.style.viewTransitionName = '';
  }
  if (activeTransitionOwners.get(name) === el) {
    activeTransitionOwners.delete(name);
  }
}

function assignTransitionName(el: HTMLElement | null | undefined, name: string | undefined): void {
  if (!el || !name) return;
  const previous = activeTransitionOwners.get(name);
  if (previous && previous !== el && previous.style.viewTransitionName === name) {
    previous.style.viewTransitionName = '';
  }
  el.style.viewTransitionName = name;
  activeTransitionOwners.set(name, el);
}

export function supportsViewTransitions(): boolean {
  if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function') {
    return false;
  }
  // Guard against Playwright's emulated iPhone OS 17 WebKit renderer crash on startViewTransition
  // (real iOS <= 17 never shipped View Transitions; real iOS 18+, Desktop Safari, iPad, Chrome, Edge, Firefox 144+ pass).
  if (
    typeof navigator !== 'undefined' &&
    /iPhone|iPod/.test(navigator.userAgent) &&
    /OS 1[0-7]_/.test(navigator.userAgent)
  ) {
    return false;
  }
  return true;
}

export function runViewTransition(update: () => void, options?: ViewTransitionOptions): void {
  const focus = () => {
    options?.focusTarget?.()?.focus();
  };

  if (!supportsViewTransitions() || prefersReducedMotion()) {
    update();
    focus();
    return;
  }

  if (activeTransition !== null) {
    try {
      activeTransition.skipTransition();
    } catch {
      // Ignore already-finished transition
    }
    activeTransition = null;
  }

  const transitionEl = options?.transitionEl ?? null;
  const transitionName = options?.transitionName;
  assignTransitionName(transitionEl, transitionName);

  try {
    const transition = document.startViewTransition(() => {
      try {
        flushSync(() => {
          update();
        });
      } catch {
        // Fallback when invoked inside an active React render/effect
        update();
      }
    });

    activeTransition = transition;

    void transition.finished
      .catch(() => undefined)
      .finally(() => {
        if (activeTransition === transition) {
          activeTransition = null;
        }
        clearTransitionName(transitionEl, transitionName);
        focus();
      });
  } catch {
    activeTransition = null;
    clearTransitionName(transitionEl, transitionName);
    update();
    focus();
  }
}
