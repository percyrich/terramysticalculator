import type { GameState } from '@core/index';

export type ConversionSource = 'bga' | 'snellman' | 'unknown';

export interface ConversionResult {
  readonly ok: boolean;
  readonly source: ConversionSource;
  readonly state: GameState | null;
  readonly error?: string;
}

/**
 * Entrypoint for converting Board Game Arena and Snellman JSON exports into a Core History.
 * Wave 1 replaces this stub with the full BGA & Snellman converters verified by `npm run oracle`.
 */
export function convertGameJson(_rawJson: string): ConversionResult {
  return {
    ok: false,
    source: 'unknown',
    state: null,
    error: 'GameConvert is not implemented yet (Wave 1 deliverable).',
  };
}
