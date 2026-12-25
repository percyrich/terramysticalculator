import { describe, expect, it } from 'vitest';
import { applyMove, createInitialState } from '@core/index';

describe('core scaffold smoke test', () => {
  it('starts in ChoosingGame phase in Strict mode', () => {
    const state = createInitialState();
    expect(state.phase).toBe('ChoosingGame');
    expect(state.mode).toBe('Strict');
    expect(state.round).toBe(0);
  });

  it('refuses unknown moves without mutating state', () => {
    const state = createInitialState();
    const result = applyMove(state, { $type: 'PlaceholderMove' });
    expect(result.accepted).toBe(false);
    expect(result.state).toBe(state);
    expect(result.issues).toHaveLength(1);
  });
});
