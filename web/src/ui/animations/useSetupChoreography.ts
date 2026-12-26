import { useEffect, useLayoutEffect, useRef } from 'react';
import type { GameState, Phase } from '@core/index';
import { defaultHistoryStore, useHistoryStore } from '@store/index';
import {
  animAnchorMapArea,
  animAnchorPassTile,
  animAnchorPlayerBoardStack,
  animAnchorRoundTile,
  animAnchorSetupMap,
  animAnchorSetupPassChoice,
  animAnchorSetupRoundChoice,
} from '@ui/anim-anchors';
import { prefersReducedMotion } from './gathering-light-waapi';

const SETUP_ANCHOR_SELECTOR = [
  '[data-anim-anchor^="setup-map:"]',
  '[data-anim-anchor^="setup-round-choice:"]',
  '[data-anim-anchor^="round-tile:"]',
  '[data-anim-anchor^="setup-pass-choice:"]',
  '[data-anim-anchor^="pass-tile:"]',
  '[data-anim-anchor="map-area"]',
].join(', ');

const CLONEABLE_SETUP_PHASES: ReadonlySet<Phase> = new Set<Phase>([
  'ChoosingRoundTiles',
  'ChoosingPassTiles',
  'ChoosingFactions',
]);

const SETUP_NO_BOARDS_PHASES: ReadonlySet<Phase> = new Set<Phase>([
  'ChoosingGame',
  'ChoosingMap',
  'ChoosingRoundTiles',
  'ChoosingPassTiles',
  'ChoosingFactions',
  'ChoosingSpecialTerrain',
]);

const MAP_FLIGHT_MS = 260;
const TILE_FLIGHT_MS = 240;
const BOARDS_FADE_MS = 240;
const SCREEN_FADE_MS = 180;
const FLIGHT_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

interface AnchorSnapshot {
  readonly rect: DOMRect;
  readonly clone: HTMLElement | null;
}

function boardsShown(state: GameState): boolean {
  return state.players.length > 0 && !SETUP_NO_BOARDS_PHASES.has(state.phase);
}

function queryAnchorElement(anchor: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector(`[data-anim-anchor="${CSS.escape(anchor)}"]`);
  return el instanceof HTMLElement ? el : null;
}

function snapshotSetupAnchors(captureClones: boolean): Map<string, AnchorSnapshot> {
  const map = new Map<string, AnchorSnapshot>();
  if (typeof document === 'undefined') return map;

  const nodes = document.querySelectorAll(SETUP_ANCHOR_SELECTOR);
  for (const node of nodes) {
    if (!(node instanceof HTMLElement)) continue;
    const key = node.getAttribute('data-anim-anchor');
    if (!key) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    let clone: HTMLElement | null = null;
    if (captureClones && (key.startsWith('round-tile:') || key.startsWith('pass-tile:'))) {
      clone = node.cloneNode(true) as HTMLElement;
      clone.removeAttribute('data-anim-anchor');
      clone.setAttribute('aria-hidden', 'true');
    }
    map.set(key, { rect, clone });
  }
  return map;
}

/**
 * Setup tile-flight & screen-fade choreography (Godot MainSetupScreens.cs parity):
 * - ChooseMap / ChooseCustomMap: flies map area from miniature rect into final map area
 * - ChooseRoundTile / AddPassTile: FLIPs chosen tile into bank on dispatch/redo,
 *   and flies a temporary visual ghost clone back to the picker on undo
 * - First showing player boards: fades in player board stack and panels
 * - Setup screen phase transitions: gentle opacity fade on setup screen wrapper
 *
 * Uses compositor-only WAAPI (`transform`, `opacity`) and honors `prefers-reduced-motion: reduce`.
 */
export function useSetupChoreography(): void {
  const history = useHistoryStore(defaultHistoryStore);
  const prevSnapshotsRef = useRef<Map<string, AnchorSnapshot>>(new Map());
  const activeAnimsRef = useRef<Set<Animation>>(new Set());
  const ghostNodesRef = useRef<Set<HTMLElement>>(new Set());
  const lastHandledRevRef = useRef<number>(-1);

  const cancelAll = () => {
    for (const anim of activeAnimsRef.current) {
      try {
        anim.cancel();
      } catch {
        // Ignore already-finished animations
      }
    }
    activeAnimsRef.current.clear();

    for (const ghost of ghostNodesRef.current) {
      ghost.remove();
    }
    ghostNodesRef.current.clear();
  };

  useEffect(() => {
    const handleResize = () => {
      const phase = defaultHistoryStore.getSnapshot().state.phase;
      prevSnapshotsRef.current = snapshotSetupAnchors(CLONEABLE_SETUP_PHASES.has(phase));
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAll();
    };
  }, []);

  useLayoutEffect(() => {
    const transition = history.lastTransition;
    const captureClones = CLONEABLE_SETUP_PHASES.has(history.state.phase);

    if (transition && transition.revision === lastHandledRevRef.current) {
      prevSnapshotsRef.current = snapshotSetupAnchors(captureClones);
      return;
    }
    if (transition) {
      lastHandledRevRef.current = transition.revision;
    }

    if (
      transition &&
      (transition.kind === 'jump' || transition.kind === 'load' || transition.kind === 'reset')
    ) {
      cancelAll();
      prevSnapshotsRef.current = snapshotSetupAnchors(captureClones);
      return;
    }

    const prevSnapshots = prevSnapshotsRef.current;

    const trackAnim = (anim: Animation, onDone?: () => void) => {
      activeAnimsRef.current.add(anim);
      const cleanup = () => {
        activeAnimsRef.current.delete(anim);
        onDone?.();
      };
      void anim.finished.then(cleanup, cleanup);
    };

    const flipElementFromRect = (
      el: HTMLElement,
      fromRect: DOMRect,
      duration: number,
      fadeFrom?: number,
    ) => {
      if (typeof el.animate !== 'function') return;
      const toRect = el.getBoundingClientRect();
      if (toRect.width === 0 || toRect.height === 0) return;

      const dx = fromRect.left + fromRect.width / 2 - (toRect.left + toRect.width / 2);
      const dy = fromRect.top + fromRect.height / 2 - (toRect.top + toRect.height / 2);
      const sx = Math.max(0.15, Math.min(4, fromRect.width / toRect.width));
      const sy = Math.max(0.15, Math.min(4, fromRect.height / toRect.height));

      const startFrame: Keyframe = {
        transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
      };
      const endFrame: Keyframe = {
        transform: 'translate3d(0, 0, 0) scale(1, 1)',
      };
      if (fadeFrom !== undefined) {
        startFrame.opacity = fadeFrom;
        endFrame.opacity = 1;
      }

      const anim = el.animate([startFrame, endFrame], {
        duration,
        easing: FLIGHT_EASING,
      });
      trackAnim(anim);
    };

    const flyGhostClone = (snap: AnchorSnapshot, toRect: DOMRect) => {
      if (!snap.clone || typeof document === 'undefined' || !document.body) return;
      const ghost = snap.clone;
      if (typeof ghost.animate !== 'function') return;

      const fromRect = snap.rect;
      ghost.style.position = 'fixed';
      ghost.style.left = `${fromRect.left.toFixed(1)}px`;
      ghost.style.top = `${fromRect.top.toFixed(1)}px`;
      ghost.style.width = `${fromRect.width.toFixed(1)}px`;
      ghost.style.height = `${fromRect.height.toFixed(1)}px`;
      ghost.style.margin = '0';
      ghost.style.pointerEvents = 'none';
      ghost.style.zIndex = '60';
      ghost.style.willChange = 'transform, opacity';

      document.body.appendChild(ghost);
      ghostNodesRef.current.add(ghost);

      const dx = toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2);
      const dy = toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2);
      const sx =
        fromRect.width > 0 ? Math.max(0.15, Math.min(4, toRect.width / fromRect.width)) : 1;
      const sy =
        fromRect.height > 0 ? Math.max(0.15, Math.min(4, toRect.height / fromRect.height)) : 1;

      const anim = ghost.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1, 1)', opacity: 0.95 },
          {
            transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
            opacity: 0.7,
          },
        ],
        { duration: TILE_FLIGHT_MS, easing: FLIGHT_EASING },
      );

      trackAnim(anim, () => {
        ghostNodesRef.current.delete(ghost);
        ghost.remove();
      });
    };

    if (!prefersReducedMotion() && transition !== null) {
      const { kind, before, after, move } = transition;
      const isForward = kind === 'dispatch' || kind === 'redo';

      // (a) ChooseMap / ChooseCustomMap: fly map miniature into map area
      if (isForward && before.phase === 'ChoosingMap' && after.phase === 'ChoosingRoundTiles') {
        const mapKey =
          move?.$type === 'ChooseMap' ? animAnchorSetupMap(move.map) : animAnchorSetupMap('Custom');
        const fromSnap = prevSnapshots.get(mapKey);
        const mapEl = queryAnchorElement(animAnchorMapArea());
        if (fromSnap && mapEl) {
          flipElementFromRect(mapEl, fromSnap.rect, MAP_FLIGHT_MS, 0.4);
        }
      }

      // (b) ChooseRoundTile: forward FLIP from picker -> column; undo ghost clone column -> picker
      if (isForward && after.chosenRoundTiles.length > before.chosenRoundTiles.length) {
        for (let i = before.chosenRoundTiles.length; i < after.chosenRoundTiles.length; i++) {
          const tileId = after.chosenRoundTiles[i];
          if (tileId === undefined) continue;
          const fromSnap = prevSnapshots.get(animAnchorSetupRoundChoice(tileId));
          const targetEl = queryAnchorElement(animAnchorRoundTile(i + 1));
          if (fromSnap && targetEl) {
            flipElementFromRect(targetEl, fromSnap.rect, TILE_FLIGHT_MS);
          }
        }
      } else if (
        kind === 'undo' &&
        before.chosenRoundTiles.length > after.chosenRoundTiles.length
      ) {
        for (let i = after.chosenRoundTiles.length; i < before.chosenRoundTiles.length; i++) {
          const tileId = before.chosenRoundTiles[i];
          if (tileId === undefined) continue;
          const fromSnap = prevSnapshots.get(animAnchorRoundTile(i + 1));
          const toEl = queryAnchorElement(animAnchorSetupRoundChoice(tileId));
          if (fromSnap && toEl) {
            const toRect = toEl.getBoundingClientRect();
            if (toRect.width > 0 && toRect.height > 0) {
              flyGhostClone(fromSnap, toRect);
            }
          }
        }
      }

      // (c) AddPassTile: forward FLIP from picker -> bank; undo ghost clone bank -> picker
      const beforePassSet = new Set(before.passTileBank.filter((id): id is number => id !== null));
      const afterPassSet = new Set(after.passTileBank.filter((id): id is number => id !== null));

      if (isForward && afterPassSet.size > beforePassSet.size) {
        for (const tileId of afterPassSet) {
          if (beforePassSet.has(tileId)) continue;
          const fromSnap = prevSnapshots.get(animAnchorSetupPassChoice(tileId));
          const targetEl = queryAnchorElement(animAnchorPassTile(tileId));
          if (fromSnap && targetEl) {
            flipElementFromRect(targetEl, fromSnap.rect, TILE_FLIGHT_MS);
          }
        }
      } else if (kind === 'undo' && beforePassSet.size > afterPassSet.size) {
        for (const tileId of beforePassSet) {
          if (afterPassSet.has(tileId)) continue;
          const fromSnap = prevSnapshots.get(animAnchorPassTile(tileId));
          const toEl = queryAnchorElement(animAnchorSetupPassChoice(tileId));
          if (fromSnap && toEl) {
            const toRect = toEl.getBoundingClientRect();
            if (toRect.width > 0 && toRect.height > 0) {
              flyGhostClone(fromSnap, toRect);
            }
          }
        }
      }

      // (d) Player boards first showing: fade in stack & panels
      if (isForward && !boardsShown(before) && boardsShown(after)) {
        const stackEl = queryAnchorElement(animAnchorPlayerBoardStack());
        if (stackEl && typeof stackEl.animate === 'function') {
          trackAnim(
            stackEl.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: BOARDS_FADE_MS,
              easing: 'ease-out',
            }),
          );
        }
        const panelNodes = document.querySelectorAll('[data-anim-anchor^="panel:"]');
        for (const node of panelNodes) {
          if (node instanceof HTMLElement && typeof node.animate === 'function') {
            trackAnim(
              node.animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: BOARDS_FADE_MS,
                easing: 'ease-out',
              }),
            );
          }
        }
      }

      // (e) Setup screen phase transitions: gentle fade-in on setup-screen wrapper
      if ((isForward || kind === 'undo') && before.phase !== after.phase) {
        const screenNodes = document.querySelectorAll('[data-anim-anchor^="setup-screen:"]');
        for (const node of screenNodes) {
          if (node instanceof HTMLElement && typeof node.animate === 'function') {
            trackAnim(
              node.animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: SCREEN_FADE_MS,
                easing: 'ease-out',
              }),
            );
          }
        }
      }
    }

    prevSnapshotsRef.current = snapshotSetupAnchors(captureClones);
  }, [history.revision, history.lastTransition, history.state.phase]);
}
