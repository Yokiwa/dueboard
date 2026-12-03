import { applySiteTheme, getSiteTheme, initSiteTheme, onSiteThemeChange, readThemeChoice, setSiteTheme, THEME_KEY } from '../../src/site/lib/theme';

const storage = (v: string | null) => ({ getItem: () => v });

describe('site theme', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the old site key so returning visitors keep their theme', () => {
    expect(THEME_KEY).toBe('dueboard-site-theme');
  });

  it('reads a saved choice, and Automatic for anything else', () => {
    expect(readThemeChoice(storage('nightowl'))).toBe('nightowl');
    expect(readThemeChoice(storage(null))).toBe('automatic');
    expect(readThemeChoice(storage('bogus'))).toBe('automatic');
    expect(readThemeChoice({ getItem: () => { throw new Error('blocked'); } })).toBe('automatic');
  });

  it('Automatic shows the theme for the time of day', () => {
    const el = document.createElement('body');
    applySiteTheme('automatic', new Date(2026, 11, 2, 23, 30), el);
    expect(el.dataset.theme).toBe('nightowl');
    expect(el.dataset.themeMode).toBe('automatic');
    applySiteTheme('automatic', new Date(2026, 11, 2, 8, 0), el);
    expect(el.dataset.theme).toBe('morning-dew');
  });

  it('a picked theme is shown at any hour', () => {
    const el = document.createElement('body');
    applySiteTheme('noon-cafe', new Date(2026, 11, 2, 23, 30), el);
    expect(el.dataset.theme).toBe('noon-cafe');
  });

  it('setSiteTheme saves, applies and tells listeners', () => {
    const seen = vi.fn();
    const off = onSiteThemeChange(seen);
    setSiteTheme('dusk-lullaby');
    expect(localStorage.getItem(THEME_KEY)).toBe('dusk-lullaby');
    expect(document.body.dataset.themeMode).toBe('dusk-lullaby');
    expect(getSiteTheme()).toBe('dusk-lullaby');
    expect(seen).toHaveBeenCalledWith('dusk-lullaby');
    off();
    setSiteTheme('nightowl');
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('the header switch cycles through the themes and shows the name', () => {
    localStorage.setItem(THEME_KEY, 'automatic');
    document.body.innerHTML = '<button data-theme-switch hidden><span data-theme-name></span></button><button data-theme-pick="nightowl"></button>';
    initSiteTheme();
    const sw = document.querySelector<HTMLButtonElement>('[data-theme-switch]')!;
    expect(sw.hidden).toBe(false);
    expect(sw.querySelector('[data-theme-name]')!.textContent).toBe('Automatic');
    sw.click();
    expect(getSiteTheme()).toBe('nightowl');
    expect(sw.querySelector('[data-theme-name]')!.textContent).toBe('Nightowl');
    expect(document.querySelector('[data-theme-pick="nightowl"]')!.getAttribute('aria-pressed')).toBe('true');
  });
});
