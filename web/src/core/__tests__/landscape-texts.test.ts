import { describe, expect, it } from 'vitest';

import { FACTION_LIST, isFanFaction, officialLandscapeName, officialLandscapeText } from '..';

// The special landscapes' words for the tooltip (landscape-texts): every base and Fire & Ice
// faction has its landscape's, under the same name as the rules use; no fan faction has any.
describe('LandscapeTextsTests', () => {
  it('every base and Fire & Ice faction has its landscapes text', () => {
    for (const faction of FACTION_LIST.filter((f) => !isFanFaction(f))) {
      const text = officialLandscapeText(faction);
      expect(text).not.toBeNull();
      expect(text!.name).toBe(officialLandscapeName(faction));
      expect(text!.prerequisite.trim()).not.toBe('');
      expect(text!.cost.trim()).not.toBe('');
      expect(text!.effect.trim()).not.toBe('');
    }
  });

  it('no fan faction has a landscape text', () => {
    for (const faction of FACTION_LIST.filter(isFanFaction)) {
      expect(officialLandscapeText(faction)).toBeNull();
    }
  });
});
