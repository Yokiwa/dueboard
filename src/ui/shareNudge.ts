/**
 * The one-time "rate it / share it" card on the dashboard. Remembered in the dashboard's localStorage (removed with the
 * extension), never sent anywhere. It appears once DueBoard has been working for a week, and never again once closed.
 */

const KEY = 'dueboard.shareNudge';
export const NUDGE_AFTER_DAYS = 7;
const DAY_MS = 86_400_000;

export interface NudgeState {
  /** The first time the dashboard showed synced work. */
  firstSeen: string;
  /** Closed with ×, or after rating or copying the link. */
  closed?: boolean;
}

export function readNudge(storage: Pick<Storage, 'getItem'> = localStorage): NudgeState | null {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? 'null') as NudgeState | null;
    return v && typeof v.firstSeen === 'string' && !Number.isNaN(Date.parse(v.firstSeen)) ? v : null;
  } catch {
    return null;
  }
}

function write(state: NudgeState, storage: Pick<Storage, 'setItem'>): void {
  try {
    storage.setItem(KEY, JSON.stringify(state));
  } catch {
    // ignore: the card simply comes back next time
  }
}

/** Starts the week on the first dashboard with synced work; returns the state to use. */
export function seenNow(now: Date, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): NudgeState {
  const state = readNudge(storage);
  if (state) return state;
  const fresh = { firstSeen: now.toISOString() };
  write(fresh, storage);
  return fresh;
}

export function closeNudge(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): void {
  const state = readNudge(storage);
  write({ firstSeen: state?.firstSeen ?? new Date(0).toISOString(), closed: true }, storage);
}

/** Show the card: a week after DueBoard first worked, while everything is working, until it is closed. */
export function nudgeDue(state: NudgeState | null, now: Date, healthy: boolean): boolean {
  if (!state || state.closed || !healthy) return false;
  return now.getTime() - Date.parse(state.firstSeen) >= NUDGE_AFTER_DAYS * DAY_MS;
}
