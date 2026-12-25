import type { BonusAction } from './enums';

// Free spades a bonus action gives; 0 for the others.
export function bonusActionSpades(action: BonusAction): number {
  switch (action) {
    case 'OneSpade':
    case 'SelkiesSpade':
      return 1;
    case 'TwoSpades':
      return 2;
    default:
      return 0;
  }
}

export function describeBonusAction(action: BonusAction): string {
  switch (action) {
    case 'CultStep':
      return '+1 on any track';
    case 'OneSpade':
      return '1 free spade';
    case 'TwoSpades':
      return '2 free spades';
    case 'BuildOnHomeTerrain':
      return 'free dwelling on any home terrain';
    case 'FreeTradingPost':
      return 'free trading post';
    default:
      return action;
  }
}
