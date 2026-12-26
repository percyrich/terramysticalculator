import { useEffect, useRef } from 'react';
import { defaultHistoryStore, defaultInteractionStore, useHistoryStore } from '@store/index';
import { extractGains } from './gathering-light-builders';
import {
  BURST_DURATION_MS,
  GATHER_DURATION_MS,
  SHOT_INTERVAL_MS,
  type PointShot,
} from './gathering-light-types';
import {
  animateOrbElement,
  animateRingElement,
  createOrbElement,
  createRingElement,
  paletteForStyle,
  prefersReducedMotion,
  queryAnchorRect,
  rectCenter,
} from './gathering-light-waapi';

export function GatheringLightLayer() {
  const history = useHistoryStore(defaultHistoryStore);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const generationRef = useRef(0);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const animationsRef = useRef<Set<Animation>>(new Set());
  const nodesRef = useRef<Set<HTMLElement>>(new Set());
  const lastHandledRevRef = useRef<number>(-1);

  const cancelAll = () => {
    generationRef.current += 1;
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current.clear();

    for (const anim of animationsRef.current) {
      try {
        anim.cancel();
      } catch {
        // Ignore already-finished animations
      }
    }
    animationsRef.current.clear();

    for (const node of nodesRef.current) {
      node.remove();
    }
    nodesRef.current.clear();

    defaultInteractionStore.clearInFlight();
  };

  useEffect(() => {
    return () => {
      cancelAll();
    };
  }, []);

  useEffect(() => {
    const transition = history.lastTransition;
    if (!transition || transition.revision === lastHandledRevRef.current) return;
    lastHandledRevRef.current = transition.revision;

    if (
      transition.kind === 'undo' ||
      transition.kind === 'jump' ||
      transition.kind === 'load' ||
      transition.kind === 'reset'
    ) {
      cancelAll();
      return;
    }

    if (prefersReducedMotion()) {
      defaultInteractionStore.clearInFlight();
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    const gains = extractGains(transition);
    if (gains.length === 0) return;

    const gen = generationRef.current;
    const shots: PointShot[] = [];

    for (const gain of gains) {
      const sourceRect = queryAnchorRect(gain.source);
      const triggerRect = queryAnchorRect(gain.trigger) ?? sourceRect;
      const targetRect = queryAnchorRect(gain.target);
      if (!sourceRect || !triggerRect || !targetRect) {
        // Anchor is off-screen or hidden (e.g. inactive mobile tab): do not withhold count.
        continue;
      }

      if (gain.kind !== null) {
        defaultInteractionStore.adjustInFlight(gain.faction, gain.kind, gain.amount);
      }

      const sign: 1 | -1 = gain.amount > 0 ? 1 : -1;
      const count = Math.abs(gain.amount);
      for (let i = 0; i < count; i++) {
        shots.push({
          faction: gain.faction,
          kind: gain.kind,
          sign,
          sourceRect,
          triggerRect,
          target: gain.target,
          style: gain.style,
          isCue: gain.isCue === true,
        });
      }
    }

    if (shots.length === 0) return;

    const trackNode = (el: HTMLElement) => {
      nodesRef.current.add(el);
      container.appendChild(el);
    };

    const untrackNode = (el: HTMLElement) => {
      nodesRef.current.delete(el);
      el.remove();
    };

    const spawnRing = (x: number, y: number, color: string, size: number, duration: number) => {
      const ring = createRingElement(color, size);
      trackNode(ring);

      const anim = animateRingElement(ring, x, y, duration);
      if (!anim) {
        untrackNode(ring);
        return;
      }
      animationsRef.current.add(anim);
      void anim.finished.then(
        () => {
          animationsRef.current.delete(anim);
          untrackNode(ring);
        },
        () => {
          animationsRef.current.delete(anim);
          untrackNode(ring);
        },
      );
    };

    shots.forEach((shot, index) => {
      const delayMs = index * SHOT_INTERVAL_MS;
      const timer = setTimeout(() => {
        timersRef.current.delete(timer);
        if (gen !== generationRef.current) return;

        const liveTargetRect = queryAnchorRect(shot.target);
        if (!liveTargetRect) {
          if (shot.kind !== null) {
            defaultInteractionStore.adjustInFlight(shot.faction, shot.kind, -shot.sign);
          }
          return;
        }

        const palette = paletteForStyle(shot.style);
        const start = rectCenter(shot.sourceRect);
        const triggerCenter = rectCenter(shot.triggerRect);
        const end = rectCenter(liveTargetRect);

        spawnRing(start.x, start.y, palette.core, palette.size * 1.4, GATHER_DURATION_MS);
        if (Math.hypot(triggerCenter.x - start.x, triggerCenter.y - start.y) > 12) {
          spawnRing(
            triggerCenter.x,
            triggerCenter.y,
            palette.core,
            palette.size * 1.3,
            GATHER_DURATION_MS,
          );
        }

        const orb = createOrbElement(shot, palette);
        trackNode(orb);

        const settle = () => {
          untrackNode(orb);
          if (gen !== generationRef.current) return;
          if (!shot.isCue) {
            spawnRing(end.x, end.y, palette.core, palette.size * 1.5, BURST_DURATION_MS);
          }
          if (shot.kind !== null) {
            defaultInteractionStore.adjustInFlight(shot.faction, shot.kind, -shot.sign);
          }
        };

        const anim = animateOrbElement(orb, shot, start, end);
        if (!anim) {
          settle();
          return;
        }
        animationsRef.current.add(anim);
        void anim.finished.then(
          () => {
            animationsRef.current.delete(anim);
            settle();
          },
          () => {
            animationsRef.current.delete(anim);
            untrackNode(orb);
          },
        );
      }, delayMs);

      timersRef.current.add(timer);
    });
  }, [history.lastTransition]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    />
  );
}
