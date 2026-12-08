import type { ClassSchedule, ScheduleError, StoreShape } from '../core/types';
import { expand, isCalendar, parseIcs, type IcsEvent } from './ics';
import { SCHOOL } from '../schools';

/**
 * Purdue's class schedule, read in the background with the student's own MyPurdue sign-in: the personal schedule
 * export of Purdue's Timetabling (UniTime) — the student's enrolled sections in every term, with times, rooms and
 * instructors, as iCalendar. "All Sessions" means next term's classes appear on their own once registered.
 */
export const TIMETABLE_HOST: string = SCHOOL.timetableHost;
export const SCHEDULE_URL = `https://${TIMETABLE_HOST}/Timetabling/export?output=events.ics&type=person&e:flag=All%20Sessions`;
/** Where the student signs in again when the background read finds them signed out. */
export const SCHEDULING_ASSISTANT_URL = `https://${TIMETABLE_HOST}/Timetabling/sectioning`;

/** How often the schedule is read again (room changes, cancellations, next term's registration). */
export const REFRESH_MS = 24 * 3600_000;
/** After a failed read, wait this long before trying again. */
const RETRY_MS = 6 * 3600_000;
/** Signed out of Timetabling: the background sign-in is tried again this often (the Purdue sign-in may work again). */
const SIGNED_OUT_RETRY_MS = 30 * 60_000;
/** Right after a Brightspace sign-in or Refresh, a signed-out schedule is tried again unless it was tried this recently. */
const SIGN_IN_RETRY_MS = 2 * 60_000;
/** While the student is on a Timetabling page (so signed in): read again if the last read is older than this. */
export const ON_VISIT_MS = 3600_000;
/** …or if the last read failed, at most this often. */
const ON_VISIT_RETRY_MS = 5 * 60_000;

/** Whether a page is on Purdue's Timetabling site. */
export function isTimetablePage(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === TIMETABLE_HOST;
  } catch {
    return false;
  }
}

export type ReadResult = { ok: true; events: IcsEvent[] } | { ok: false; error: ScheduleError };

/**
 * Reads the schedule with the student's cookies. Signed out, Timetabling either sends a sign-in page or answers the export
 * with an error text ("Academic session not provided"), whatever the status: anything but a calendar from a server
 * that answered means signed out. Only no answer, or a gateway saying the server is down, is a network problem.
 */
export async function readFeed(url: string, fetchImpl: typeof fetch): Promise<ReadResult> {
  let res: Response;
  try {
    // A sign-in redirect can leave the permitted host and fail before fetch exposes the response.
    res = await fetchImpl(url, { credentials: 'include', cache: 'no-store', redirect: 'manual' });
  } catch {
    return { ok: false, error: 'network' };
  }
  if (res.type === 'opaqueredirect' || (res.url && !isTimetablePage(res.url))) return { ok: false, error: 'signed_out' };
  if (res.status === 502 || res.status === 503 || res.status === 504) return { ok: false, error: 'network' };
  let text: string;
  try {
    text = await res.text();
  } catch {
    return { ok: false, error: 'network' };
  }
  if (!res.ok || !isCalendar(text)) return { ok: false, error: 'signed_out' };
  // A partial export can have a valid header and even a few complete events.
  if (!/(?:\r\n|[\r\n])END:VCALENDAR\s*$/i.test(text)) return { ok: false, error: 'not_calendar' };
  return { ok: true, events: parseIcs(text) };
}

/** The number of classes and exams in a schedule (moved single meetings and free time are not counted). */
export function scheduleCount(s: ClassSchedule): number {
  return new Set(s.events.filter((e) => !e.recurrenceId && e.summary).map((e) => e.uid || e.summary)).size;
}

/** The first and last class of a schedule, or null when it has none. */
export function scheduleRange(s: ClassSchedule): { from: string; to: string } | null {
  const all = expand(s.events).filter((o) => o.summary);
  return all.length ? { from: all[0]!.startAt, to: all.at(-1)!.startAt } : null;
}

/**
 * Whether the schedule should be read now. Background ('auto'): daily; after a failure, 6 hours later, or 30 minutes
 * when signed out. While the student is on a Timetabling page ('visit'): if the last read is an hour old, or failed
 * (they are signed in now). Right after a Brightspace sign-in or Refresh ('signin'): as 'auto', but a signed-out
 * schedule is tried again at once, since the Purdue sign-in it needs was just used.
 */
export function refreshDue(s: ClassSchedule | undefined, now: Date, when: 'auto' | 'visit' | 'signin' = 'auto'): boolean {
  if (!s) return true;
  const t = now.getTime();
  const read = s.readAt ? Date.parse(s.readAt) : -Infinity;
  const failed = s.error ? Date.parse(s.error.at) : -Infinity;
  if (failed > read) {
    const signedOut = s.error!.reason === 'signed_out';
    // Signing in changes the session immediately, even when a previous retry just failed.
    if (when === 'visit' && signedOut) return true;
    const wait = when === 'visit' ? ON_VISIT_RETRY_MS : !signedOut ? RETRY_MS : when === 'signin' ? SIGN_IN_RETRY_MS : SIGNED_OUT_RETRY_MS;
    return t - failed >= wait;
  }
  return t - read >= (when === 'visit' ? ON_VISIT_MS : REFRESH_MS);
}

export interface ScheduleDeps {
  load: () => Promise<StoreShape>;
  save: (patch: Partial<StoreShape>) => Promise<void>;
  fetch: typeof fetch;
  /** Whether DueBoard may read the Timetabling site (always, unless access was removed; Firefox asks once). */
  allowed: () => Promise<boolean>;
  now: () => Date;
  /**
   * Opens the Scheduling Assistant in the hidden frame, so the student's still-valid Purdue sign-in starts a new
   * Timetabling session without a visible tab. Resolves when the frame is done, whether or not it helped.
   */
  renew?: () => Promise<void>;
}

export type RefreshResult = { ok: true; count: number } | { ok: false; error: ScheduleError } | { skipped: true };

const activeReads = new WeakMap<ScheduleDeps, Promise<RefreshResult>>();

/**
 * Reads the schedule when it is due ('auto' and 'visit', see refreshDue; 'now': the student asked in Settings).
 * A failed read keeps the classes already there and records why.
 */
export async function refreshSchedule(deps: ScheduleDeps, when: 'auto' | 'visit' | 'signin' | 'now' = 'auto'): Promise<RefreshResult> {
  const store = await deps.load();
  if (!store.settings.schedule) return { skipped: true };
  if (when !== 'now' && !refreshDue(store.classSchedule, deps.now(), when)) return { skipped: true };
  const active = activeReads.get(deps);
  if (active) return active;
  const read = readAndSaveSchedule(deps, when);
  activeReads.set(deps, read);
  try {
    return await read;
  } finally {
    activeReads.delete(deps);
  }
}

async function readAndSaveSchedule(deps: ScheduleDeps, when: 'auto' | 'visit' | 'signin' | 'now'): Promise<RefreshResult> {
  let r: ReadResult = (await deps.allowed()) ? await readFeed(SCHEDULE_URL, deps.fetch) : { ok: false, error: 'no_access' };
  // The Timetabling session ends long before the Purdue sign-in does. On a Timetabling page the student is signed in
  // already, so only background and Update reads sign in again; a landing proves nothing, only a new read does.
  if (!r.ok && r.error === 'signed_out' && when !== 'visit' && deps.renew) {
    await deps.renew().catch((e: unknown) => console.warn('DueBoard: could not sign in to MyPurdue in the background', e));
    r = await readFeed(SCHEDULE_URL, deps.fetch);
  }
  const latest = await deps.load();
  // Turned off while it was being read.
  if (!latest.settings.schedule) return { skipped: true };
  const at = deps.now().toISOString();
  if (r.ok) {
    const schedule: ClassSchedule = { url: SCHEDULE_URL, events: r.events, readAt: at };
    await deps.save({ classSchedule: schedule });
    return { ok: true, count: scheduleCount(schedule) };
  }
  const prev = latest.classSchedule ?? { url: SCHEDULE_URL, events: [], readAt: '' };
  // The same failure since the last good read keeps its start, so Settings can tell a short gap from a lasting one.
  const ongoing = prev.error && prev.error.reason === r.error && (!prev.readAt || Date.parse(prev.error.at) > Date.parse(prev.readAt));
  const since = ongoing ? (prev.error!.since ?? prev.error!.at) : at;
  await deps.save({ classSchedule: { ...prev, error: { at, reason: r.error, since } } });
  return r;
}
