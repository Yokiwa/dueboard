import { TIME_THEMES, type DashboardTheme, type TimeTheme } from './types';

export type { TimeTheme } from './types';

/**
 * The palette Automatic shows at `now`. Each part of the day has its own palette; a part whose palette is not in
 * `allowed` keeps the nearest earlier allowed one, wrapping past midnight. An empty list allows all four.
 */
export function automaticTheme(now: Date, allowed: readonly TimeTheme[] = TIME_THEMES): TimeTheme {
  const hour = now.getHours();
  const slot = hour >= 5 && hour < 12 ? 0 : hour >= 12 && hour < 18 ? 1 : hour >= 18 && hour < 23 ? 2 : 3;
  for (let back = 0; back < TIME_THEMES.length; back++) {
    const theme = TIME_THEMES[(slot - back + TIME_THEMES.length) % TIME_THEMES.length]!;
    if (allowed.includes(theme)) return theme;
  }
  return TIME_THEMES[slot]!;
}

export function displayedTheme(theme: DashboardTheme, now: Date, allowed?: readonly TimeTheme[]): TimeTheme {
  return theme === 'automatic' ? automaticTheme(now, allowed) : theme;
}
