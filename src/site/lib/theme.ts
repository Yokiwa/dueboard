import { displayedTheme } from '../../core/theme';
import type { DashboardTheme } from '../../core/types';

/** The same key the old website used, so returning visitors keep their theme. */
export const THEME_KEY = 'dueboard-site-theme';
const CHOICES: DashboardTheme[] = ['automatic', 'morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'];
/** The header switch's order, as in the dashboard's ThemeSwitcher. */
const CYCLE: DashboardTheme[] = ['nightowl', 'morning-dew', 'noon-cafe', 'dusk-lullaby', 'automatic'];
export const THEME_LABELS: Record<DashboardTheme, string> = {
  automatic: 'Automatic',
  'morning-dew': 'Morning Dew',
  'noon-cafe': 'Noon Cafe',
  'dusk-lullaby': 'Dusk Lullaby',
  nightowl: 'Nightowl',
};

const listeners = new Set<(choice: DashboardTheme) => void>();

export function readThemeChoice(storage: Pick<Storage, 'getItem'>): DashboardTheme {
  try {
    const saved = storage.getItem(THEME_KEY);
    return CHOICES.includes(saved as DashboardTheme) ? (saved as DashboardTheme) : 'automatic';
  } catch {
    return 'automatic';
  }
}

export function getSiteTheme(): DashboardTheme {
  return readThemeChoice(localStorage);
}

export function applySiteTheme(choice: DashboardTheme, now: Date, el: HTMLElement = document.body): void {
  el.dataset.theme = displayedTheme(choice, now);
  el.dataset.themeMode = choice;
}

function syncControls(choice: DashboardTheme): void {
  for (const sw of document.querySelectorAll<HTMLElement>('[data-theme-switch]')) {
    const name = sw.querySelector('[data-theme-name]');
    if (name) name.textContent = THEME_LABELS[choice];
    sw.setAttribute('aria-label', `Theme: ${THEME_LABELS[choice]}. Switch theme`);
  }
  for (const pick of document.querySelectorAll<HTMLElement>('[data-theme-pick]')) {
    pick.setAttribute('aria-pressed', String(pick.dataset.themePick === choice));
  }
}

export function setSiteTheme(choice: DashboardTheme): void {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Storage blocked: the theme still changes for this page.
  }
  const apply = () => applySiteTheme(choice, new Date());
  const doc = document as Document & { startViewTransition?: (update: () => void) => unknown };
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (doc.startViewTransition && !reduce) doc.startViewTransition(apply);
  else apply();
  syncControls(choice);
  for (const l of [...listeners]) l(choice);
}

export function onSiteThemeChange(cb: (choice: DashboardTheme) => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

/** Applies the saved theme, follows the clock on Automatic, and wires the header switch and theme cards. */
export function initSiteTheme(): void {
  const choice = getSiteTheme();
  applySiteTheme(choice, new Date());
  syncControls(choice);
  for (const sw of document.querySelectorAll<HTMLElement>('[data-theme-switch]')) {
    sw.hidden = false;
    sw.addEventListener('click', () => {
      const current = getSiteTheme();
      setSiteTheme(CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length]!);
    });
  }
  for (const pick of document.querySelectorAll<HTMLElement>('[data-theme-pick]')) {
    pick.addEventListener('click', () => setSiteTheme(pick.dataset.themePick as DashboardTheme));
  }
  window.setInterval(() => {
    if (getSiteTheme() === 'automatic') applySiteTheme('automatic', new Date());
  }, 60_000);
}
