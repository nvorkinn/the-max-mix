import { describe, expect, it } from 'vitest';
import { cleanBrandName, FRIEND_NAMES, friendName, MAX_BRAND_NAME } from './brand.ts';

describe('friendName', () => {
  it("names a friend's kiosk by the number its host name ends in", () => {
    expect(friendName('the-max-mix-101')).toBe('The Norbeats');
    expect(friendName('THE-MAX-MIX-102')).toBe('Empire State of Mix');
  });

  it('leaves every other host name without one', () => {
    for (const hostname of ['the-max-mix', 'the-max-mix-4', 'the-max-mix-max', 'the-max-mix-101x', 'kitchen-101']) {
      expect(friendName(hostname)).toBeUndefined();
    }
  });

  it('only lists names that fit', () => {
    for (const name of Object.values(FRIEND_NAMES)) {
      expect(cleanBrandName(name)).toBe(name);
      expect(name.length).toBeLessThanOrEqual(MAX_BRAND_NAME);
    }
  });
});

describe('cleanBrandName', () => {
  it('drops control characters and extra spaces, and cuts a long name', () => {
    expect(cleanBrandName('  Lucas\u0007   Loops \n')).toBe('Lucas Loops');
    expect(cleanBrandName('x'.repeat(40))).toHaveLength(MAX_BRAND_NAME);
    expect(cleanBrandName('\n')).toBe('');
  });
});
