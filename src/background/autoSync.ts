import type { StoreShape } from '../core/types';
import { isStale, type SyncReport } from '../sync/runSync';

/** How old the last sync may be when the browser opens before DueBoard syncs at once (the regular schedule's period). */
const STARTUP_MAX_AGE_MS = 30 * 60_000;

/**
 * runtime.onStartup: the browser was closed, so the 30-minute schedule may have missed runs. Sync now if the last
 * sync is older than one period, so the dashboard is current as soon as the student opens it.
 */
export async function syncOnStartup(deps: {
  load(): Promise<Pick<StoreShape, 'syncMeta'>>;
  sync(): Promise<unknown>;
  now(): Date;
}): Promise<void> {
  const { syncMeta } = await deps.load();
  if (isStale(syncMeta, deps.now(), STARTUP_MAX_AGE_MS)) await deps.sync();
}

const RETRY_PREFIX = 'dueboard-sync-retry:';
/** Minutes before each retry. After the last, the regular 30-minute schedule takes over. */
const RETRY_DELAYS_MIN = [1, 5, 15];

/**
 * After an automatic sync: minutes until the next try, or null. Only a site that could not be reached is retried
 * (e.g. the laptop woke up and the sync ran before Wi-Fi was back); signed out or unreadable would not change soon.
 * `attempt` is the sync that just ran: 0 for a regular one, then 1, 2, … for retries.
 */
export function retryDelay(report: SyncReport, attempt: number): number | null {
  if (!Object.values(report).includes('network')) return null;
  return RETRY_DELAYS_MIN[attempt] ?? null;
}

/** The attempt number of a retry alarm, or null for any other alarm. */
export function retryAttempt(alarmName: string): number | null {
  if (!alarmName.startsWith(RETRY_PREFIX)) return null;
  const n = Number(alarmName.slice(RETRY_PREFIX.length));
  return Number.isInteger(n) && n > 0 ? n : null;
}

export interface RetryAlarms {
  /** Names of every alarm the extension has. */
  names(): Promise<string[]>;
  clear(name: string): Promise<unknown>;
  create(name: string, delayInMinutes: number): Promise<unknown>;
}

/**
 * Keeps at most one retry pending: clears any earlier one, then sets the next if this sync needs it. The attempt
 * lives in the alarm's name, so it survives the service worker being stopped while waiting.
 */
export async function scheduleRetry(report: SyncReport, attempt: number, alarms: RetryAlarms): Promise<void> {
  const pending = (await alarms.names()).filter((n) => retryAttempt(n) !== null);
  await Promise.all(pending.map((n) => alarms.clear(n)));
  const delay = retryDelay(report, attempt);
  if (delay !== null) await alarms.create(`${RETRY_PREFIX}${attempt + 1}`, delay);
}
