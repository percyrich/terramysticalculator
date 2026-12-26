import { useEffect, useLayoutEffect, useRef } from 'react';
import { factionsOnStep, isInGame, playerOf, TRACKS, type Faction } from '@core/index';
import { defaultHistoryStore, useHistoryStore } from '@store/index';
import {
  animAnchorBowl1,
  animAnchorBowl2,
  animAnchorBowl3,
  animAnchorCultPadlock,
  animAnchorHex,
} from '@ui/anim-anchors';
import { playTransitionSfx } from '@ui/audio/tabletop-sfx';
import {
  buildArcKeyframes,
  createRingElement,
  prefersReducedMotion,
  rectCenter,
} from './gathering-light-waapi';

const MARKER_SELECTOR = '[data-anim-anchor^="marker:"]';
const MARKER_SLIDE_MS = 240;
const MIN_MOVE_PX = 2;
const MAX_MOVE_PX = 2600;

interface AnchorCenter {
  readonly x: number;
  readonly y: number;
}

function queryAnchorElement(anchor: string): Element | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector(`[data-anim-anchor="${CSS.escape(anchor)}"]`);
}

function queryAnchorCenter(anchor: string): AnchorCenter | null {
  const el = queryAnchorElement(anchor);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return rectCenter(rect);
}

function snapshotMarkers(): {
  rects: Map<string, AnchorCenter>;
  elements: Map<string, Element>;
} {
  const rects = new Map<string, AnchorCenter>();
  const elements = new Map<string, Element>();
  if (typeof document === 'undefined') return { rects, elements };

  const nodes = document.querySelectorAll(MARKER_SELECTOR);
  for (const el of nodes) {
    const key = el.getAttribute('data-anim-anchor');
    if (!key) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    rects.set(key, rectCenter(rect));
    elements.set(key, el);
  }
  return { rects, elements };
}

function createPowerOrbElement(): HTMLSpanElement {
  const orb = document.createElement('span');
  orb.style.position = 'fixed';
  orb.style.left = '0';
  orb.style.top = '0';
  orb.style.width = '10px';
  orb.style.height = '10px';
  orb.style.borderRadius = '9999px';
  orb.style.background =
    'radial-gradient(circle at 35% 35%, #f5d0fe 0%, #a855f7 58%, rgba(138, 59, 143, 0) 100%)';
  orb.style.boxShadow = '0 0 10px rgba(192, 132, 252, 0.85), 0 0 3px #ffffff';
  orb.style.pointerEvents = 'none';
  orb.style.willChange = 'transform, opacity';
  return orb;
}

/**
 * Coordinates compositor-only WAAPI board feedback and optional Web Audio cues:
 * - Cult track marker 240ms FLIP slides across dispatch/redo/undo
 * - Power bowl cycle/spend/burn pulses & purple token arcs
 * - Cult step-10 padlock golden unlock shimmer
 * - Town formation golden double-ring burst + constituent hex ripples
 * - Optional synthesized tabletop SFX (muted by default, independent of reduced motion)
 */
export function useBoardFeedback(): void {
  const history = useHistoryStore(defaultHistoryStore);

  const prevMarkerRectsRef = useRef<Map<string, AnchorCenter>>(new Map());
  const markerAnimsRef = useRef<Set<Animation>>(new Set());

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const generationRef = useRef(0);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const feedbackAnimsRef = useRef<Set<Animation>>(new Set());
  const nodesRef = useRef<Set<HTMLElement>>(new Set());
  const lastHandledRevRef = useRef<number>(-1);

  const cancelMarkerAnims = () => {
    for (const anim of markerAnimsRef.current) {
      try {
        anim.cancel();
      } catch {
        // Ignore already-finished animations
      }
    }
    markerAnimsRef.current.clear();
  };

  const cancelFeedback = () => {
    generationRef.current += 1;
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current.clear();

    for (const anim of feedbackAnimsRef.current) {
      try {
        anim.cancel();
      } catch {
        // Ignore already-finished animations
      }
    }
    feedbackAnimsRef.current.clear();

    for (const node of nodesRef.current) {
      node.remove();
    }
    nodesRef.current.clear();
  };

  const ensureOverlay = (): HTMLDivElement | null => {
    if (typeof document === 'undefined' || !document.body) return null;
    if (overlayRef.current && overlayRef.current.isConnected) {
      return overlayRef.current;
    }
    const div = document.createElement('div');
    div.setAttribute('aria-hidden', 'true');
    div.style.position = 'fixed';
    div.style.inset = '0';
    div.style.pointerEvents = 'none';
    div.style.zIndex = '50';
    div.style.overflow = 'hidden';
    document.body.appendChild(div);
    overlayRef.current = div;
    return div;
  };

  // Reset cached marker positions on viewport resize so reflows don't trigger false slides.
  useEffect(() => {
    const handleResize = () => {
      prevMarkerRectsRef.current = snapshotMarkers().rects;
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Cancel all animations and remove overlay on unmount.
  useEffect(() => {
    return () => {
      cancelMarkerAnims();
      cancelFeedback();
      if (overlayRef.current) {
        overlayRef.current.remove();
        overlayRef.current = null;
      }
    };
  }, []);

  // Cult track marker FLIP slides.
  useLayoutEffect(() => {
    const transition = history.lastTransition;
    const { rects: nextRects, elements } = snapshotMarkers();

    if (
      transition &&
      (transition.kind === 'jump' || transition.kind === 'load' || transition.kind === 'reset')
    ) {
      cancelMarkerAnims();
      prevMarkerRectsRef.current = nextRects;
      return;
    }

    const shouldAnimate =
      !prefersReducedMotion() &&
      transition !== null &&
      (transition.kind === 'dispatch' || transition.kind === 'redo' || transition.kind === 'undo');

    if (shouldAnimate && prevMarkerRectsRef.current.size > 0) {
      for (const [key, next] of nextRects) {
        const prev = prevMarkerRectsRef.current.get(key);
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
            duration: MARKER_SLIDE_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        );
        markerAnimsRef.current.add(anim);
        void anim.finished.then(
          () => {
            markerAnimsRef.current.delete(anim);
          },
          () => {
            markerAnimsRef.current.delete(anim);
          },
        );
      }
    }

    prevMarkerRectsRef.current = nextRects;
  }, [history.revision, history.lastTransition]);

  // Power bowl feedback, padlock unlock shimmer, town burst, and tabletop SFX.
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
      cancelFeedback();
      return;
    }

    // Audio cues are independent of prefers-reduced-motion (user opt-in mute toggle).
    playTransitionSfx(transition);

    if (prefersReducedMotion()) return;

    const gen = generationRef.current;

    const scheduleDelayed = (delayMs: number, fn: () => void) => {
      if (delayMs <= 0) {
        fn();
        return;
      }
      const timer = setTimeout(() => {
        timersRef.current.delete(timer);
        if (gen !== generationRef.current) return;
        fn();
      }, delayMs);
      timersRef.current.add(timer);
    };

    const trackAnim = (anim: Animation, onDone?: () => void) => {
      feedbackAnimsRef.current.add(anim);
      void anim.finished.then(
        () => {
          feedbackAnimsRef.current.delete(anim);
          onDone?.();
        },
        () => {
          feedbackAnimsRef.current.delete(anim);
          onDone?.();
        },
      );
    };

    const pulseAnchor = (anchor: string, peakScale = 1.09, duration = 250) => {
      const el = queryAnchorElement(anchor);
      if (!el || typeof el.animate !== 'function') return;
      const anim = el.animate(
        [
          { transform: 'scale(1)' },
          { transform: `scale(${peakScale})`, offset: 0.42 },
          { transform: 'scale(1)' },
        ],
        { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      trackAnim(anim);
    };

    const spawnRing = (
      x: number,
      y: number,
      color: string,
      size: number,
      duration: number,
      maxScale = 1.85,
      borderWidth = 2.5,
    ) => {
      const overlay = ensureOverlay();
      if (!overlay) return;
      const ring = createRingElement(color, size);
      ring.style.borderWidth = `${borderWidth}px`;
      nodesRef.current.add(ring);
      overlay.appendChild(ring);

      if (typeof ring.animate !== 'function') {
        nodesRef.current.delete(ring);
        ring.remove();
        return;
      }

      const anim = ring.animate(
        [
          {
            transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.4)`,
            opacity: 0.95,
          },
          {
            transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${maxScale})`,
            opacity: 0,
          },
        ],
        { duration, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' },
      );

      trackAnim(anim, () => {
        nodesRef.current.delete(ring);
        ring.remove();
      });
    };

    const spawnPowerArc = (fromAnchor: string, toAnchor: string, delayMs: number) => {
      scheduleDelayed(delayMs, () => {
        const start = queryAnchorCenter(fromAnchor);
        const end = queryAnchorCenter(toAnchor);
        const overlay = ensureOverlay();
        if (!start || !end || !overlay) return;

        const orb = createPowerOrbElement();
        nodesRef.current.add(orb);
        overlay.appendChild(orb);

        if (typeof orb.animate !== 'function') {
          nodesRef.current.delete(orb);
          orb.remove();
          return;
        }

        const keyframes = buildArcKeyframes(start.x, start.y, end.x, end.y, false);
        const anim = orb.animate(keyframes, {
          duration: 320,
          easing: 'cubic-bezier(0.22, 0.85, 0.36, 1)',
          fill: 'forwards',
        });

        trackAnim(anim, () => {
          nodesRef.current.delete(orb);
          orb.remove();
        });
      });
    };

    // 1. Power Burned (crimson pulse ring + scale pulse on Bowl II & III)
    const burnedFactions = new Set<Faction>();
    const gainedPowerFactions = new Set<Faction>();

    for (const event of transition.events) {
      if (event.kind === 'PowerBurned') {
        burnedFactions.add(event.faction);
      } else if (event.kind === 'PowerGained') {
        gainedPowerFactions.add(event.faction);
      }
    }

    for (const faction of burnedFactions) {
      const b2Anchor = animAnchorBowl2(faction);
      const b3Anchor = animAnchorBowl3(faction);
      pulseAnchor(b2Anchor, 1.11, 280);
      pulseAnchor(b3Anchor, 1.09, 280);

      const b2Center = queryAnchorCenter(b2Anchor);
      if (b2Center) {
        spawnRing(b2Center.x, b2Center.y, '#ef4444', 36, 400, 1.9, 2.5);
        scheduleDelayed(70, () => {
          spawnRing(b2Center.x, b2Center.y, '#f97316', 24, 340, 1.7, 2);
        });
      }
      const b3Center = queryAnchorCenter(b3Anchor);
      if (b3Center) {
        spawnRing(b3Center.x, b3Center.y, '#f97316', 28, 360, 1.65, 2);
      }
    }

    // 2. Power Bowl Gains / Cycles / Spends
    for (const afterPlayer of transition.after.players) {
      const faction = afterPlayer.faction;
      if (!isInGame(transition.before, faction)) continue;
      const beforePower = playerOf(transition.before, faction).power;
      const afterPower = afterPlayer.power;

      const d1 = afterPower.bowl1 - beforePower.bowl1;
      const d2 = afterPower.bowl2 - beforePower.bowl2;
      const d3 = afterPower.bowl3 - beforePower.bowl3;
      const powerGained = gainedPowerFactions.has(faction);

      if (d1 === 0 && d2 === 0 && d3 === 0 && !powerGained) continue;

      const b1 = animAnchorBowl1(faction);
      const b2 = animAnchorBowl2(faction);
      const b3 = animAnchorBowl3(faction);

      if (!burnedFactions.has(faction)) {
        if (d1 !== 0) pulseAnchor(b1, 1.07, 240);
        if (d2 !== 0) pulseAnchor(b2, 1.08, 240);
        if (d3 !== 0 || powerGained) pulseAnchor(b3, 1.09, 260);
      }

      // Spawn subtle purple arcs showing token direction
      let arcCount = 0;
      const maxArcs = 3;

      if (d3 < 0 && d1 > 0) {
        // Spent power: Bowl III -> Bowl I
        const steps = Math.min(maxArcs, Math.min(-d3, d1));
        for (let i = 0; i < steps; i++) {
          spawnPowerArc(b3, b1, i * 65);
          arcCount += 1;
        }
      } else if (!burnedFactions.has(faction)) {
        // Gained / cycled power: Bowl I -> II and/or II -> III
        if (d1 < 0 && arcCount < maxArcs) {
          const steps = Math.min(2, -d1);
          for (let i = 0; i < steps && arcCount < maxArcs; i++) {
            spawnPowerArc(b1, b2, arcCount * 65);
            arcCount += 1;
          }
        }
        if (d3 > 0 && arcCount < maxArcs) {
          const steps = Math.min(2, d3);
          for (let i = 0; i < steps && arcCount < maxArcs; i++) {
            spawnPowerArc(b2, b3, arcCount * 65);
            arcCount += 1;
          }
        }
      }
    }

    // 3. Cult Track Step-10 Padlock Unlock Shimmer
    for (const track of TRACKS) {
      const beforeTop = factionsOnStep(transition.before, track, 10).length;
      const afterTop = factionsOnStep(transition.after, track, 10).length;
      if (beforeTop === 0 && afterTop >= 1) {
        const center = queryAnchorCenter(animAnchorCultPadlock(track));
        if (center) {
          spawnRing(center.x, center.y, '#fbba25', 42, 520, 2.0, 3);
          scheduleDelayed(85, () => {
            spawnRing(center.x, center.y, '#fef08a', 28, 440, 1.85, 2);
          });
        }
      }
    }

    // 4. Town Formation Golden Burst + Constituent Hex Ripples
    for (const event of transition.events) {
      if (event.kind !== 'TownFormed') continue;

      const townCenter = queryAnchorCenter(animAnchorHex(event.hex));
      if (townCenter) {
        spawnRing(townCenter.x, townCenter.y, '#fbba25', 60, 560, 2.15, 3);
        scheduleDelayed(90, () => {
          spawnRing(townCenter.x, townCenter.y, '#fef08a', 42, 480, 1.9, 2.5);
        });
      }

      let rippleIdx = 0;
      for (const hex of event.hexes) {
        if (hex === event.hex) continue;
        const delayMs = 70 + rippleIdx * 55;
        rippleIdx += 1;
        scheduleDelayed(delayMs, () => {
          const hexCenter = queryAnchorCenter(animAnchorHex(hex));
          if (hexCenter) {
            spawnRing(hexCenter.x, hexCenter.y, '#fde68a', 40, 440, 1.7, 2);
          }
        });
      }
    }
  }, [history.lastTransition]);
}
