import { describe, expect, it } from 'vitest';
import { automaticTheme, displayedTheme } from '../../src/core/theme';

describe('automatic dashboard theme', () => {
  const at = (hour: number, minute = 0) => new Date(2026, 10, 13, hour, minute, 0);

  it('uses the study palette for each part of the day', () => {
    expect(automaticTheme(at(5))).toBe('morning-dew');
    expect(automaticTheme(at(12))).toBe('noon-cafe');
    expect(automaticTheme(at(18))).toBe('dusk-lullaby');
    expect(automaticTheme(at(23))).toBe('nightowl');
    expect(automaticTheme(at(2))).toBe('nightowl');
  });
  it('an unticked slot keeps the nearest earlier ticked palette', () => {
    const noNoon = ['morning-dew', 'dusk-lullaby', 'nightowl'] as const;
    expect(automaticTheme(at(12), noNoon)).toBe('morning-dew');
    expect(automaticTheme(at(17, 59), noNoon)).toBe('morning-dew');
    expect(automaticTheme(at(18), noNoon)).toBe('dusk-lullaby');
  });

  it('wraps past midnight', () => {
    expect(automaticTheme(at(5), ['noon-cafe', 'dusk-lullaby', 'nightowl'])).toBe('nightowl');
    expect(automaticTheme(at(23), ['morning-dew', 'noon-cafe', 'dusk-lullaby'])).toBe('dusk-lullaby');
    expect(automaticTheme(at(2), ['morning-dew', 'noon-cafe', 'dusk-lullaby'])).toBe('dusk-lullaby');
  });

  it('one ticked palette is used all day', () => {
    for (const h of [2, 5, 12, 18, 23]) expect(automaticTheme(at(h), ['noon-cafe'])).toBe('noon-cafe');
  });

  it('ignores the order of the list, and an empty list means all four', () => {
    expect(automaticTheme(at(13), ['nightowl', 'noon-cafe'])).toBe('noon-cafe');
    expect(automaticTheme(at(13), [])).toBe('noon-cafe');
  });

  it('displayedTheme passes the ticked palettes to Automatic and ignores them otherwise', () => {
    expect(displayedTheme('automatic', at(13), ['morning-dew'])).toBe('morning-dew');
    expect(displayedTheme('nightowl', at(13), ['morning-dew'])).toBe('nightowl');
  });
});
