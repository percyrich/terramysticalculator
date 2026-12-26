import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, type GameEvent } from '@core/index';
import type { HistoryTransition, TransitionKind } from '@ui/contracts';
import {
  classifyTransitionSfx,
  getSfxEnabled,
  playSfxCue,
  playTransitionSfx,
  resetSfxCacheForTests,
  setSfxEnabled,
  SFX_STORAGE_KEY,
  subscribeSfxEnabled,
} from '../tabletop-sfx';

function makeTransition(
  events: readonly GameEvent[],
  kind: TransitionKind = 'dispatch',
): HistoryTransition {
  const state = createInitialState();
  return {
    revision: 1,
    kind,
    before: state,
    after: state,
    move: null,
    events,
  };
}

describe('tabletop-sfx', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const store = new Map<string, string>();
    const fakeLocalStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      get length() {
        return store.size;
      },
    };
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: { localStorage: fakeLocalStorage },
    });
    resetSfxCacheForTests();
  });

  afterEach(() => {
    resetSfxCacheForTests();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: originalWindow,
    });
  });

  it('defaults to muted (false) when localStorage is empty', () => {
    expect(getSfxEnabled()).toBe(false);
  });

  it('persists preference in localStorage and notifies subscribers', () => {
    const listener = vi.fn();
    const unsub = subscribeSfxEnabled(listener);

    setSfxEnabled(true);
    expect(getSfxEnabled()).toBe(true);
    expect(window.localStorage.getItem(SFX_STORAGE_KEY)).toBe('true');
    expect(listener).toHaveBeenCalledTimes(1);

    // Reloading cache from localStorage preserves persisted value
    resetSfxCacheForTests();
    expect(getSfxEnabled()).toBe(true);

    setSfxEnabled(false);
    expect(getSfxEnabled()).toBe(false);
    expect(window.localStorage.getItem(SFX_STORAGE_KEY)).toBe('false');
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
    setSfxEnabled(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('safely no-ops when AudioContext is absent', () => {
    setSfxEnabled(true);
    expect(() => playSfxCue('build')).not.toThrow();
    expect(playSfxCue('build')).toBe(false);

    const transition = makeTransition([
      {
        kind: 'DwellingBuilt',
        dwelling: { owner: 'Nomads', kind: 'Dwelling', number: 1 },
        fromSlot: 0,
        hex: 10,
      },
    ]);
    expect(playTransitionSfx(transition)).toBe(false);
  });

  it('does not play audio when muted even if AudioContext exists', () => {
    const audioCtor = vi.fn();
    Object.assign(window, { AudioContext: audioCtor });

    expect(getSfxEnabled()).toBe(false);
    expect(playSfxCue('town')).toBe(false);
    expect(audioCtor).not.toHaveBeenCalled();
  });

  it('classifies build, chime, burn, and town transitions accurately', () => {
    const buildTransition = makeTransition([
      {
        kind: 'DwellingBuilt',
        dwelling: { owner: 'Nomads', kind: 'Dwelling', number: 1 },
        fromSlot: 0,
        hex: 4,
      },
    ]);
    expect(classifyTransitionSfx(buildTransition)).toBe('build');

    const terraformTransition = makeTransition([
      {
        kind: 'TerrainTransformed',
        hex: 4,
        from: 'Plains',
        to: 'Desert',
      },
    ]);
    expect(classifyTransitionSfx(terraformTransition)).toBe('build');

    const powerTransition = makeTransition([
      {
        kind: 'PowerGained',
        faction: 'Nomads',
        source: 'Income',
        amount: 2,
        before: { bowl1: 5, bowl2: 7, bowl3: 0 },
        after: { bowl1: 3, bowl2: 9, bowl3: 0 },
      },
    ]);
    expect(classifyTransitionSfx(powerTransition)).toBe('chime');

    const trackTransition = makeTransition([
      {
        kind: 'TrackAdvanced',
        faction: 'Nomads',
        track: 'Fire',
        stepsBefore: 1,
        stepsAfter: 2,
      },
    ]);
    expect(classifyTransitionSfx(trackTransition)).toBe('chime');

    const burnTransition = makeTransition([
      {
        kind: 'PowerBurned',
        faction: 'Nomads',
        after: { bowl1: 3, bowl2: 7, bowl3: 1 },
      },
    ]);
    expect(classifyTransitionSfx(burnTransition)).toBe('burn');

    const townTransition = makeTransition([
      {
        kind: 'DwellingBuilt',
        dwelling: { owner: 'Nomads', kind: 'Dwelling', number: 4 },
        fromSlot: 3,
        hex: 12,
      },
      {
        kind: 'TownFormed',
        faction: 'Nomads',
        tile: { id: 1, copy: 0 },
        hex: 12,
        hexes: [10, 11, 12],
      },
    ]);
    // Town cue takes priority over build cue in the same transition
    expect(classifyTransitionSfx(townTransition)).toBe('town');

    const gameEndTransition = makeTransition([{ kind: 'GameEnded', winners: ['Nomads'] }], 'redo');
    expect(classifyTransitionSfx(gameEndTransition)).toBe('town');
  });

  it('returns null for undo, jump, load, reset, or silent transitions', () => {
    const events: readonly GameEvent[] = [
      {
        kind: 'DwellingBuilt',
        dwelling: { owner: 'Nomads', kind: 'Dwelling', number: 1 },
        fromSlot: 0,
        hex: 4,
      },
    ];
    expect(classifyTransitionSfx(makeTransition(events, 'undo'))).toBeNull();
    expect(classifyTransitionSfx(makeTransition(events, 'jump'))).toBeNull();
    expect(classifyTransitionSfx(makeTransition(events, 'load'))).toBeNull();
    expect(classifyTransitionSfx(makeTransition(events, 'reset'))).toBeNull();
    expect(classifyTransitionSfx(makeTransition([], 'dispatch'))).toBeNull();
    expect(classifyTransitionSfx(null)).toBeNull();
  });
});
