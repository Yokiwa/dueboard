import type { ClassSchedule, ScheduleError, StoreShape } from '../core/types';
import { expand, isCalendar, parseIcs, type IcsEvent } from './ics';

/** How often a saved schedule link is read again (room changes, cancellations). */
export const REFRESH_MS = 24 * 3600_000;
/** After a failed read, wait this long before trying again. */
const RETRY_MS = 6 * 3600_000;
const SIGN_IN = /\/d2l\/login|login\.purdue\.edu|\/idp\/profile\/|duosecurity\.com|login\.microsoftonline\.com/i;

/** The pasted link as DueBoard reads it: https only ("webcal://" calendar links become https), or null. */
export function normalizeFeedUrl(input: string): string | null {
  const text = input.trim().replace(/^webcals?:\/\//i, 'https://');
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.hostname ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The site permission needed to read the link. */
export function feedOrigin(url: string): string {
  return `https://${new URL(url).hostname}/*`;
}

export type ReadResult = { ok: true; events: IcsEvent[] } | { ok: false; error: ScheduleError };

/** Reads the calendar at the link. Sends the student's cookies for that site, in case it needs a sign-in. */
export async function readFeed(url: string, fetchImpl: typeof fetch): Promise<ReadResult> {
  let res: Response;
  try {
    res = await fetchImpl(url, { credentials: 'include', cache: 'no-store' });
  } catch {
    return { ok: false, error: 'network' };
  }
  if (SIGN_IN.test(res.url) || res.status === 401 || res.status === 403) return { ok: false, error: 'signed_out' };
  if (!res.ok) return { ok: false, error: 'network' };
  const text = await res.text().catch(() => '');
  if (!isCalendar(text)) return { ok: false, error: 'not_calendar' };
  const events = parseIcs(text);
  if (!events.some((e) => !e.recurrenceId && !e.cancelled && e.summary)) return { ok: false, error: 'empty' };
  return { ok: true, events };
}

/** The number of classes and exams in a schedule (moved single meetings are not counted again). */
export function scheduleCount(s: ClassSchedule): number {
  return new Set(s.events.filter((e) => !e.recurrenceId && e.summary).map((e) => e.uid || e.summary)).size;
}

/** The first and last class of a schedule, or null when it has none. */
export function scheduleRange(s: ClassSchedule): { from: string; to: string } | null {
  const all = expand(s.events).filter((o) => o.summary);
  return all.length ? { from: all[0]!.startAt, to: all.at(-1)!.startAt } : null;
}

/** Whether a saved schedule should be read again now. */
export function refreshDue(s: ClassSchedule | undefined, now: Date): boolean {
  if (!s) return false;
  const read = Date.parse(s.readAt);
  const failed = s.error ? Date.parse(s.error.at) : NaN;
  if (failed > read) return now.getTime() - failed >= RETRY_MS;
  return !(now.getTime() - read < REFRESH_MS);
}

export interface ScheduleDeps {
  load: () => Promise<StoreShape>;
  save: (patch: Partial<StoreShape>) => Promise<void>;
  fetch: typeof fetch;
  now: () => Date;
}

/**
 * Saves a new schedule link once it has been read. A link that can't be read is not saved, and the schedule
 * already there (if any) is kept.
 */
export type SetResult = { ok: true; count: number; from?: string; to?: string } | { ok: false; error: ScheduleError };

export async function setSchedule(deps: ScheduleDeps, input: string): Promise<SetResult> {
  const url = normalizeFeedUrl(input);
  if (!url) return { ok: false, error: 'bad_url' };
  const r = await readFeed(url, deps.fetch);
  if (!r.ok) return r;
  const schedule: ClassSchedule = { url, events: r.events, readAt: deps.now().toISOString() };
  await deps.save({ classSchedule: schedule });
  return { ok: true, count: scheduleCount(schedule), ...scheduleRange(schedule) };
}

/** Reads the saved link again when it is due (once a day). A failed read keeps the last copy and records why. */
export async function refreshSchedule(deps: ScheduleDeps): Promise<void> {
  const before = (await deps.load()).classSchedule;
  if (!refreshDue(before, deps.now())) return;
  const r = await readFeed(before!.url, deps.fetch);
  const latest = (await deps.load()).classSchedule;
  // The student removed or replaced the link while it was being read.
  if (!latest || latest.url !== before!.url) return;
  const at = deps.now().toISOString();
  await deps.save({ classSchedule: r.ok ? { url: latest.url, events: r.events, readAt: at } : { ...latest, error: { at, reason: r.error } } });
}
