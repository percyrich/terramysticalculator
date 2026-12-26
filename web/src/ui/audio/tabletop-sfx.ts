import { useSyncExternalStore } from 'react';
import type { GameEvent } from '@core/index';
import type { HistoryTransition } from '@ui/contracts';

export const SFX_STORAGE_KEY = 'tmcalc:sfx-enabled';

export type TabletopSfxCue = 'build' | 'chime' | 'burn' | 'town';

type Listener = () => void;

const listeners = new Set<Listener>();
let cachedEnabled: boolean | null = null;
let audioCtx: AudioContext | null = null;

function readStoredSfxEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SFX_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeStoredSfxEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SFX_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getSfxEnabled(): boolean {
  if (cachedEnabled === null) {
    cachedEnabled = readStoredSfxEnabled();
  }
  return cachedEnabled;
}

export function setSfxEnabled(enabled: boolean): void {
  const next = Boolean(enabled);
  const changed = getSfxEnabled() !== next;
  cachedEnabled = next;
  writeStoredSfxEnabled(next);
  if (changed) {
    for (const listener of listeners) {
      listener();
    }
  }
}

export function subscribeSfxEnabled(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSfxEnabled(): boolean {
  return useSyncExternalStore(subscribeSfxEnabled, getSfxEnabled, () => false);
}

/** Reset cached module state for unit tests. */
export function resetSfxCacheForTests(): void {
  cachedEnabled = null;
  if (audioCtx !== null) {
    try {
      void audioCtx.close();
    } catch {
      // Ignore close errors in test environments
    }
    audioCtx = null;
  }
}

type AudioContextConstructor = new () => AudioContext;

function resolveAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  return typeof Ctor === 'function' ? Ctor : null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = resolveAudioContextCtor();
  if (!Ctor) return null;
  if (audioCtx === null || audioCtx.state === 'closed') {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    try {
      void audioCtx.resume().catch(() => undefined);
    } catch {
      // Ignore resume errors without a user gesture
    }
  }
  return audioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  options: {
    readonly type: OscillatorType;
    readonly startFreq: number;
    readonly endFreq?: number;
    readonly startTime: number;
    readonly attackSec: number;
    readonly durationSec: number;
    readonly peakGain: number;
  },
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = options.type;
  osc.frequency.setValueAtTime(options.startFreq, options.startTime);
  if (options.endFreq !== undefined && options.endFreq !== options.startFreq) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, options.endFreq),
      options.startTime + options.durationSec,
    );
  }

  const endTime = options.startTime + options.durationSec;
  gain.gain.setValueAtTime(0.0001, options.startTime);
  gain.gain.linearRampToValueAtTime(options.peakGain, options.startTime + options.attackSec);
  gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(options.startTime);
  osc.stop(endTime + 0.01);
}

function synthesizeCue(ctx: AudioContext, cue: TabletopSfxCue): void {
  const now = ctx.currentTime;

  switch (cue) {
    case 'build': {
      // Soft wooden placement click: warm low body + crisp muted tap
      scheduleTone(ctx, {
        type: 'triangle',
        startFreq: 210,
        endFreq: 98,
        startTime: now,
        attackSec: 0.004,
        durationSec: 0.065,
        peakGain: 0.12,
      });
      scheduleTone(ctx, {
        type: 'sine',
        startFreq: 860,
        endFreq: 420,
        startTime: now,
        attackSec: 0.003,
        durationSec: 0.028,
        peakGain: 0.045,
      });
      break;
    }

    case 'chime': {
      // Subtle coin / power / cult chime: soft fundamental + 5th harmonic
      scheduleTone(ctx, {
        type: 'sine',
        startFreq: 659.25,
        startTime: now,
        attackSec: 0.006,
        durationSec: 0.15,
        peakGain: 0.085,
      });
      scheduleTone(ctx, {
        type: 'sine',
        startFreq: 987.77,
        startTime: now + 0.018,
        attackSec: 0.006,
        durationSec: 0.13,
        peakGain: 0.05,
      });
      break;
    }

    case 'burn': {
      // Subtle warm ember pulse on power burn
      scheduleTone(ctx, {
        type: 'triangle',
        startFreq: 280,
        endFreq: 135,
        startTime: now,
        attackSec: 0.008,
        durationSec: 0.14,
        peakGain: 0.1,
      });
      scheduleTone(ctx, {
        type: 'sine',
        startFreq: 420,
        endFreq: 210,
        startTime: now + 0.015,
        attackSec: 0.008,
        durationSec: 0.11,
        peakGain: 0.05,
      });
      break;
    }

    case 'town': {
      // Warm major triad chord (C5, E5, G5) on town formed / game ended
      const notes = [523.25, 659.25, 783.99] as const;
      notes.forEach((freq, idx) => {
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: freq,
          startTime: now + idx * 0.045,
          attackSec: 0.012,
          durationSec: 0.34,
          peakGain: 0.08,
        });
      });
      break;
    }
  }
}

const TOWN_EVENTS = new Set<GameEvent['kind']>(['TownFormed', 'GameEnded']);
const BUILD_EVENTS = new Set<GameEvent['kind']>([
  'DwellingBuilt',
  'BuildingUpgraded',
  'LandscapePlaced',
  'PriestPlaced',
  'TerrainTransformed',
]);
const BURN_EVENTS = new Set<GameEvent['kind']>(['PowerBurned']);
const CHIME_EVENTS = new Set<GameEvent['kind']>([
  'PowerGained',
  'CoinGained',
  'TrackAdvanced',
  'PassTileTaken',
  'IncomeReceived',
]);

/**
 * Classifies a `HistoryTransition` into the highest-priority tabletop sound cue,
 * or `null` when silent (including `undo`, `jump`, `load`, and `reset`).
 */
export function classifyTransitionSfx(transition: HistoryTransition | null): TabletopSfxCue | null {
  if (!transition || (transition.kind !== 'dispatch' && transition.kind !== 'redo')) {
    return null;
  }

  let hasBuild = false;
  let hasBurn = false;
  let hasChime = false;

  for (const event of transition.events) {
    if (TOWN_EVENTS.has(event.kind)) {
      return 'town';
    }
    if (BUILD_EVENTS.has(event.kind)) {
      hasBuild = true;
    } else if (BURN_EVENTS.has(event.kind)) {
      hasBurn = true;
    } else if (CHIME_EVENTS.has(event.kind)) {
      hasChime = true;
    }
  }

  if (hasBuild) return 'build';
  if (hasBurn) return 'burn';
  if (hasChime) return 'chime';
  return null;
}

/**
 * Synthesizes a single tabletop sound cue if SFX are enabled and Web Audio is available.
 * Returns `true` when audio was scheduled, `false` when muted or unavailable.
 */
export function playSfxCue(cue: TabletopSfxCue, options?: { readonly force?: boolean }): boolean {
  if (!options?.force && !getSfxEnabled()) return false;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  try {
    synthesizeCue(ctx, cue);
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays the appropriate synthesized cue for a history transition when SFX are enabled.
 */
export function playTransitionSfx(transition: HistoryTransition | null): boolean {
  if (!getSfxEnabled()) return false;
  const cue = classifyTransitionSfx(transition);
  if (!cue) return false;
  return playSfxCue(cue);
}
