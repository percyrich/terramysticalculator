import {
  CUE_DURATION_MS,
  FLIGHT_DURATION_MS,
  ROCK_FLIGHT_DURATION_MS,
  type AnchorRef,
  type PointShot,
  type ShotPalette,
  type ShotStyle,
} from './gathering-light-types';

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function queryAnchorRect(ref: AnchorRef): DOMRect | null {
  if (typeof document === 'undefined') return null;
  const primary = document.querySelector(`[data-anim-anchor="${CSS.escape(ref.anchor)}"]`);
  if (primary) {
    const rect = primary.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) return rect;
  }
  if (ref.fallback) {
    const fallback = document.querySelector(`[data-anim-anchor="${CSS.escape(ref.fallback)}"]`);
    if (fallback) {
      const rect = fallback.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) return rect;
    }
  }
  return null;
}

export function rectCenter(rect: DOMRect): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export function paletteForStyle(style: ShotStyle): ShotPalette {
  switch (style) {
    case 'loss':
      return { core: '#ef4444', glow: 'rgba(239, 68, 68, 0.72)', size: 15 };
    case 'coin':
      return { core: '#f6d155', glow: 'rgba(246, 209, 85, 0.72)', size: 14 };
    case 'worker':
      return { core: '#e2e8f0', glow: 'rgba(226, 232, 240, 0.68)', size: 14 };
    case 'spade':
      return { core: '#93c5fd', glow: 'rgba(147, 197, 253, 0.72)', size: 15 };
    case 'bridge':
      return { core: '#d6b48c', glow: 'rgba(214, 180, 140, 0.72)', size: 15 };
    case 'treasure':
      return { core: '#f59e0b', glow: 'rgba(245, 158, 11, 0.78)', size: 16 };
    case 'priest':
      return { core: '#c084fc', glow: 'rgba(192, 132, 252, 0.72)', size: 14 };
    case 'rock':
      return { core: '#38bdf8', glow: 'rgba(56, 189, 248, 0.85)', size: 18 };
    case 'cue':
      return { core: '#fde68a', glow: 'rgba(251, 186, 37, 0.75)', size: 16 };
    case 'gold':
    default:
      return { core: '#fbba25', glow: 'rgba(251, 186, 37, 0.78)', size: 15 };
  }
}

export function buildArcKeyframes(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  isRock: boolean,
): Keyframe[] {
  const dx = ex - sx;
  const dy = ey - sy;
  const dist = Math.hypot(dx, dy);
  const lift = Math.min(110, Math.max(28, dist * 0.22));
  // Perpendicular normal biased slightly upward for an organic arc
  const nx = dist > 1 ? -dy / dist : 0;
  const ny = dist > 1 ? dx / dist : -1;
  const sign = ny > 0 ? -1 : 1;
  const cx = (sx + ex) / 2 + nx * lift * sign * 0.55;
  const cy = (sy + ey) / 2 + ny * lift * sign * 0.55 - lift * 0.45;

  const steps = 8;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const x = inv * inv * sx + 2 * inv * t * cx + t * t * ex;
    const y = inv * inv * sy + 2 * inv * t * cy + t * t * ey;
    const scale = isRock
      ? 1.35 - 0.55 * t
      : i === 0
        ? 0.55
        : i === steps
          ? 0.75
          : 1 + 0.18 * Math.sin(t * Math.PI);
    const opacity = i === 0 ? 0.35 : i === steps ? 0.92 : 1;
    frames.push({
      transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`,
      opacity,
      offset: t,
    });
  }
  return frames;
}

export function createRingElement(color: string, size: number): HTMLSpanElement {
  const ring = document.createElement('span');
  ring.style.position = 'fixed';
  ring.style.left = '0';
  ring.style.top = '0';
  ring.style.width = `${size}px`;
  ring.style.height = `${size}px`;
  ring.style.borderRadius = '9999px';
  ring.style.border = `2px solid ${color}`;
  ring.style.boxShadow = `0 0 12px ${color}`;
  ring.style.pointerEvents = 'none';
  ring.style.willChange = 'transform, opacity';
  return ring;
}

export function animateRingElement(
  ring: HTMLSpanElement,
  x: number,
  y: number,
  duration: number,
): Animation | null {
  if (typeof ring.animate !== 'function') return null;
  return ring.animate(
    [
      {
        transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.45)`,
        opacity: 0.95,
      },
      {
        transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(1.65)`,
        opacity: 0,
      },
    ],
    { duration, easing: 'ease-out', fill: 'forwards' },
  );
}

export function createOrbElement(shot: PointShot, palette: ShotPalette): HTMLSpanElement {
  const orb = document.createElement('span');
  orb.style.position = 'fixed';
  orb.style.left = '0';
  orb.style.top = '0';
  orb.style.width = `${palette.size}px`;
  orb.style.height = `${palette.size}px`;
  orb.style.borderRadius = shot.style === 'rock' ? '38% 62% 52% 48%' : '9999px';
  orb.style.background =
    shot.style === 'rock'
      ? 'radial-gradient(circle at 35% 30%, #e0f2fe 0%, #38bdf8 48%, #1e3a5f 100%)'
      : `radial-gradient(circle at 35% 35%, #ffffff 0%, ${palette.core} 55%, rgba(0,0,0,0) 100%)`;
  orb.style.boxShadow = `0 0 12px ${palette.glow}, 0 0 4px #ffffff`;
  orb.style.pointerEvents = 'none';
  orb.style.willChange = 'transform, opacity';
  return orb;
}

export function animateOrbElement(
  orb: HTMLSpanElement,
  shot: PointShot,
  start: { x: number; y: number },
  end: { x: number; y: number },
): Animation | null {
  if (typeof orb.animate !== 'function') return null;

  const keyframes: Keyframe[] = shot.isCue
    ? [
        {
          transform: `translate3d(${start.x.toFixed(1)}px, ${start.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.6)`,
          opacity: 0.25,
          offset: 0,
        },
        {
          transform: `translate3d(${start.x.toFixed(1)}px, ${(start.y - 26).toFixed(1)}px, 0) translate(-50%, -50%) scale(1.25)`,
          opacity: 1,
          offset: 0.45,
        },
        {
          transform: `translate3d(${start.x.toFixed(1)}px, ${start.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(0.7)`,
          opacity: 0,
          offset: 1,
        },
      ]
    : buildArcKeyframes(start.x, start.y, end.x, end.y, shot.style === 'rock');

  const duration = shot.isCue
    ? CUE_DURATION_MS
    : shot.style === 'rock'
      ? ROCK_FLIGHT_DURATION_MS
      : FLIGHT_DURATION_MS;

  return orb.animate(keyframes, {
    duration,
    easing: shot.isCue ? 'ease-in-out' : 'cubic-bezier(0.22, 0.85, 0.36, 1)',
    fill: 'forwards',
  });
}
