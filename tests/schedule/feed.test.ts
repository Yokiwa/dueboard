import { describe, expect, it } from 'vitest';
import { isTimetablePage, readFeed, refreshDue, refreshSchedule, SCHEDULE_URL, scheduleCount, scheduleRange, type ScheduleDeps } from '../../src/schedule/feed';
import { migrate } from '../../src/storage/store';
import { DEFAULT_SETTINGS, type ClassSchedule, type StoreShape } from '../../src/core/types';
import { fakeFetch } from '../helpers/fakeFetch';

// What Purdue's Timetabling personal export looks like (UniTime events export): name, kind, instructors, room.
const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//UniTime LLC/UniTime 4.8 Events//EN',
  'BEGIN:VEVENT',
  'UID:1',
  'DTSTART;TZID=America/Indiana/Indianapolis:20260824T093000',
  'DTEND;TZID=America/Indiana/Indianapolis:20260824T102000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20261211T152000Z',
  'SUMMARY:PHIL 11000 15942-034',
  'DESCRIPTION:Lecture',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:1',
  'RECURRENCE-ID;TZID=America/Indiana/Indianapolis:20260826T093000',
  'DTSTART;TZID=America/Indiana/Indianapolis:20260826T113000',
  'DTEND;TZID=America/Indiana/Indianapolis:20260826T122000',
  'SUMMARY:PHIL 11000 15942-034',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:2',
  'DTSTART:20261214T130000Z',
  'DTEND:20261214T150000Z',
  'SUMMARY:PHYS 17200HDPT 26979-H01',
  'DESCRIPTION:Recitation',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');
const EMPTY = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//UniTime LLC/UniTime 4.8 Events//EN\r\nEND:VCALENDAR';

function memory(initial: Partial<StoreShape> = {}, settings: Partial<StoreShape['settings']> = {}) {
  let store = { ...migrate(initial), settings: { ...DEFAULT_SETTINGS, ...settings } };
  return {
    get: () => store,
    deps: (fetchImpl: typeof fetch, over: Partial<ScheduleDeps> = {}): ScheduleDeps => ({
      load: async () => store,
      save: async (patch) => void (store = { ...store, ...patch }),
      fetch: fetchImpl,
      allowed: async () => true,
      now: () => new Date('2026-09-01T12:00:00Z'),
      ...over,
    }),
  };
}

describe('readFeed', () => {
  it('asks Timetabling for the personal schedule of every term', () => {
    expect(SCHEDULE_URL).toBe('https://timetable.mypurdue.purdue.edu/Timetabling/export?output=events.ics&type=person&e:flag=All%20Sessions');
    expect(isTimetablePage('https://timetable.mypurdue.purdue.edu/Timetabling/sectioning#1')).toBe(true);
    expect(isTimetablePage('https://mypurdue.purdue.edu/')).toBe(false);
  });

  it('reads the calendar, and an empty one (not registered yet) too', async () => {
    const r = await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { body: ICS } }).impl);
    expect(r.ok && r.events).toHaveLength(3);
    expect(await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { body: EMPTY } }).impl)).toEqual({ ok: true, events: [] });
  });

  it('tells a sign-in page from a failed request', async () => {
    const sso = await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { body: '<html>Sign in', redirectedTo: 'https://login.microsoftonline.com/x' } }).impl);
    expect(sso).toEqual({ ok: false, error: 'signed_out' });
    expect(await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { body: '<!doctype html><p>Login</p>' } }).impl)).toEqual({ ok: false, error: 'signed_out' });
    expect(await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { status: 403, body: '' } }).impl)).toEqual({ ok: false, error: 'signed_out' });
    // Signed out, Timetabling answers the export with an error text instead of a calendar or a sign-in page.
    expect(await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { body: 'Academic session not provided' } }).impl)).toEqual({ ok: false, error: 'signed_out' });
    expect(await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { status: 400, body: 'No user' } }).impl)).toEqual({ ok: false, error: 'signed_out' });
    expect(await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { status: 500, body: 'java.lang.NullPointerException' } }).impl)).toEqual({ ok: false, error: 'signed_out' });
    // Only an unreachable or overloaded server is a network problem.
    expect(await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { status: 503, body: '' } }).impl)).toEqual({ ok: false, error: 'network' });
    expect(await readFeed(SCHEDULE_URL, fakeFetch({ [SCHEDULE_URL]: { status: 502, body: '<html>Bad gateway' } }).impl)).toEqual({ ok: false, error: 'network' });
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    expect(await readFeed(SCHEDULE_URL, offline)).toEqual({ ok: false, error: 'network' });
  });
});

describe('refreshDue', () => {
  const s = (over: Partial<ClassSchedule> = {}): ClassSchedule => ({ url: SCHEDULE_URL, events: [], readAt: '2026-08-31T00:00:00Z', ...over });
  const at = (iso: string) => new Date(iso);

  it('reads at once without a schedule, then once a day, and 6 hours after a failure', () => {
    expect(refreshDue(undefined, at('2026-09-01T00:00:00Z'))).toBe(true);
    expect(refreshDue(s(), at('2026-08-31T23:00:00Z'))).toBe(false);
    expect(refreshDue(s(), at('2026-09-01T00:00:00Z'))).toBe(true);
    const failed = s({ error: { at: '2026-09-01T01:00:00Z', reason: 'network' } });
    expect(refreshDue(failed, at('2026-09-01T06:00:00Z'))).toBe(false);
    expect(refreshDue(failed, at('2026-09-01T07:00:00Z'))).toBe(true);
  });

  it('signed out: tries to sign back in every 30 minutes, not every 6 hours', () => {
    const failed = s({ error: { at: '2026-09-01T01:00:00Z', reason: 'signed_out' } });
    expect(refreshDue(failed, at('2026-09-01T01:20:00Z'))).toBe(false);
    expect(refreshDue(failed, at('2026-09-01T01:30:00Z'))).toBe(true);
  });

  it('right after a Brightspace sign-in or Refresh: signed out is tried again within minutes; other states as usual', () => {
    const signedOut = s({ error: { at: '2026-09-01T01:00:00Z', reason: 'signed_out' } });
    expect(refreshDue(signedOut, at('2026-09-01T01:01:00Z'), 'signin')).toBe(false);
    expect(refreshDue(signedOut, at('2026-09-01T01:02:00Z'), 'signin')).toBe(true);
    const offline = s({ error: { at: '2026-09-01T01:00:00Z', reason: 'network' } });
    expect(refreshDue(offline, at('2026-09-01T01:30:00Z'), 'signin')).toBe(false);
    expect(refreshDue(s(), at('2026-08-31T12:00:00Z'), 'signin')).toBe(false);
    expect(refreshDue(undefined, at('2026-09-01T00:00:00Z'), 'signin')).toBe(true);
  });

  it('while the student is on Timetabling: after an hour, or minutes after a failure', () => {
    expect(refreshDue(s(), at('2026-08-31T00:30:00Z'), 'visit')).toBe(false);
    expect(refreshDue(s(), at('2026-08-31T01:00:00Z'), 'visit')).toBe(true);
    const failed = s({ error: { at: '2026-09-01T01:00:00Z', reason: 'signed_out' } });
    expect(refreshDue(failed, at('2026-09-01T01:02:00Z'), 'visit')).toBe(true);
    expect(refreshDue(failed, at('2026-09-01T01:05:00Z'), 'visit')).toBe(true);
    const offline = s({ error: { at: '2026-09-01T01:00:00Z', reason: 'network' } });
    expect(refreshDue(offline, at('2026-09-01T01:02:00Z'), 'visit')).toBe(false);
  });
});

describe('refreshSchedule', () => {
  it('reads the schedule in the background and saves it', async () => {
    const m = memory();
    const f = fakeFetch({ [SCHEDULE_URL]: { body: ICS } });
    expect(await refreshSchedule(m.deps(f.impl))).toEqual({ ok: true, count: 2 });
    expect(f.calls).toEqual([SCHEDULE_URL]);
    expect(m.get().classSchedule).toEqual({ url: SCHEDULE_URL, events: expect.any(Array), readAt: '2026-09-01T12:00:00.000Z' });
    expect(scheduleRange(m.get().classSchedule!)).toEqual({ from: '2026-08-24T13:30:00.000Z', to: '2026-12-14T13:00:00.000Z' });
  });

  it('keeps the classes it has and records why when a read fails', async () => {
    const m = memory({ classSchedule: { url: SCHEDULE_URL, events: [], readAt: '2026-08-30T00:00:00Z' } });
    const before = m.get().classSchedule!;
    expect(await refreshSchedule(m.deps(fakeFetch({ [SCHEDULE_URL]: { body: '<html>', redirectedTo: 'https://login.purdue.edu/cas/login' } }).impl))).toEqual({ ok: false, error: 'signed_out' });
    expect(m.get().classSchedule).toEqual({ ...before, error: { at: '2026-09-01T12:00:00.000Z', reason: 'signed_out', since: '2026-09-01T12:00:00.000Z' } });
  });

  it('records a failure before the first read, so Settings can say what to do', async () => {
    const m = memory();
    await refreshSchedule(m.deps(fakeFetch({}).impl, { allowed: async () => false }));
    expect(m.get().classSchedule).toEqual({ url: SCHEDULE_URL, events: [], readAt: '', error: { at: '2026-09-01T12:00:00.000Z', reason: 'no_access', since: '2026-09-01T12:00:00.000Z' } });
  });

  it('does nothing when turned off or not due; Update now reads anyway', async () => {
    const f = fakeFetch({ [SCHEDULE_URL]: { body: ICS } });
    expect(await refreshSchedule(memory({}, { schedule: false }).deps(f.impl), 'now')).toEqual({ skipped: true });
    const fresh = memory({ classSchedule: { url: SCHEDULE_URL, events: [], readAt: '2026-09-01T11:30:00Z' } });
    expect(await refreshSchedule(fresh.deps(f.impl))).toEqual({ skipped: true });
    expect(await refreshSchedule(fresh.deps(f.impl), 'visit')).toEqual({ skipped: true });
    expect(f.calls).toEqual([]);
    expect(await refreshSchedule(fresh.deps(f.impl), 'now')).toEqual({ ok: true, count: 2 });
  });

  it('signs back in to MyPurdue in the background, then reads again', async () => {
    const m = memory();
    let signedIn = false;
    const calls: string[] = [];
    const f = (async () => {
      calls.push('read');
      return new Response(signedIn ? ICS : 'Academic session not provided');
    }) as typeof fetch;
    const renew = async () => {
      calls.push('renew');
      signedIn = true;
    };
    expect(await refreshSchedule(m.deps(f, { renew }))).toEqual({ ok: true, count: 2 });
    expect(calls).toEqual(['read', 'renew', 'read']);
    expect(m.get().classSchedule?.error).toBeUndefined();
  });

  it('asks the student to sign in when the background sign-in does not help or fails', async () => {
    const f = fakeFetch({ [SCHEDULE_URL]: { body: 'Academic session not provided' } });
    const m = memory();
    let renewed = 0;
    expect(await refreshSchedule(m.deps(f.impl, { renew: async () => void renewed++ }), 'now')).toEqual({ ok: false, error: 'signed_out' });
    expect(renewed).toBe(1);
    expect(f.calls).toHaveLength(2);
    expect(m.get().classSchedule?.error?.reason).toBe('signed_out');
    const broken = memory();
    const r = await refreshSchedule(broken.deps(f.impl, { renew: async () => Promise.reject(new Error('frame gone')) }), 'now');
    expect(r).toEqual({ ok: false, error: 'signed_out' });
    expect(broken.get().classSchedule?.error?.reason).toBe('signed_out');
  });

  it('remembers since when it has been signed out, across failed reads, until a read works', async () => {
    const m = memory({ classSchedule: { url: SCHEDULE_URL, events: [], readAt: '2026-08-30T00:00:00Z', error: { at: '2026-08-31T09:00:00Z', reason: 'signed_out', since: '2026-08-31T08:00:00Z' } } });
    const out = fakeFetch({ [SCHEDULE_URL]: { body: 'Academic session not provided' } });
    await refreshSchedule(m.deps(out.impl), 'now');
    expect(m.get().classSchedule?.error).toEqual({ at: '2026-09-01T12:00:00.000Z', reason: 'signed_out', since: '2026-08-31T08:00:00Z' });
    const first = memory({ classSchedule: { url: SCHEDULE_URL, events: [], readAt: '2026-09-01T00:00:00Z', error: { at: '2026-08-31T09:00:00Z', reason: 'signed_out' } } });
    await refreshSchedule(first.deps(out.impl), 'now');
    expect(first.get().classSchedule?.error?.since).toBe('2026-09-01T12:00:00.000Z');
    await refreshSchedule(m.deps(fakeFetch({ [SCHEDULE_URL]: { body: ICS } }).impl), 'now');
    expect(m.get().classSchedule?.error).toBeUndefined();
  });

  it('signs in only when signed out: not on a network error, without access, or while the student is on Timetabling', async () => {
    let renewed = 0;
    const renew = async () => void renewed++;
    await refreshSchedule(memory().deps(fakeFetch({ [SCHEDULE_URL]: { status: 503, body: '' } }).impl, { renew }), 'now');
    await refreshSchedule(memory().deps(fakeFetch({}).impl, { renew, allowed: async () => false }), 'now');
    await refreshSchedule(memory().deps(fakeFetch({ [SCHEDULE_URL]: { body: 'Academic session not provided' } }).impl, { renew }), 'visit');
    expect(renewed).toBe(0);
  });

  it('does not save when the schedule was turned off while it was being read', async () => {
    const m = memory();
    const slow = (async () => {
      await m.deps(fetch).save({ settings: { ...m.get().settings, schedule: false } });
      return new Response(ICS);
    }) as typeof fetch;
    expect(await refreshSchedule(m.deps(slow))).toEqual({ skipped: true });
    expect(m.get().classSchedule).toBeUndefined();
  });
});

describe('store', () => {
  it('keeps since when the signed-out run started', () => {
    const error = { at: '2026-09-01T12:00:00Z', reason: 'signed_out', since: '2026-08-31T08:00:00Z' };
    expect(migrate({ classSchedule: { url: SCHEDULE_URL, events: [], readAt: '', error } }).classSchedule?.error).toEqual(error);
  });
  it('keeps a saved schedule, drops a malformed one, and has the schedule on by default', () => {
    const s: ClassSchedule = { url: SCHEDULE_URL, events: [], readAt: '', error: { at: '2026-08-31T01:00:00Z', reason: 'network' } };
    expect(migrate({ classSchedule: s }).classSchedule).toEqual(s);
    expect(migrate({ classSchedule: { url: SCHEDULE_URL } }).classSchedule).toBeUndefined();
    expect('classSchedule' in migrate({})).toBe(false);
    expect(migrate({}).settings.schedule).toBe(true);
    expect(migrate({ settings: { schedule: false } }).settings.schedule).toBe(false);
    expect(scheduleCount(s)).toBe(0);
  });
});

describe('refresh integrity', () => {
  it('preserves the last complete schedule after a truncated export', async () => {
    const m = memory();
    await refreshSchedule(m.deps(fakeFetch({ [SCHEDULE_URL]: { body: ICS } }).impl));
    const before = m.get().classSchedule!;
    const r = await refreshSchedule(m.deps(fakeFetch({ [SCHEDULE_URL]: { body: ICS.slice(0, ICS.indexOf('END:VEVENT')) } }).impl), 'now');
    expect(r).toEqual({ ok: false, error: 'not_calendar' });
    expect(m.get().classSchedule).toMatchObject({ events: before.events, readAt: before.readAt });
  });

  it('reports a network failure when the response stream breaks after the headers', async () => {
    const response = new Response(new ReadableStream({ start(controller) { controller.error(new Error('connection lost')); } }));
    expect(await readFeed(SCHEDULE_URL, async () => response)).toEqual({ ok: false, error: 'network' });
  });

  it('shares an in-flight read across automatic, tab and manual refreshes', async () => {
    const m = memory();
    const f = fakeFetch({ [SCHEDULE_URL]: { body: ICS } });
    const deps = m.deps(f.impl);
    const results = await Promise.all((['auto', 'visit', 'now'] as const).map(when => refreshSchedule(deps, when)));
    expect(f.calls).toHaveLength(1);
    expect(results).toEqual(Array(3).fill({ ok: true, count: 2 }));
    expect(await refreshSchedule(deps, 'now')).toEqual({ ok: true, count: 2 });
    expect(f.calls).toHaveLength(2);
  });
});

it('reports a sign-in redirect before the browser attempts a cross-origin fetch', async () => {
  const fetchPage: typeof fetch = async (_url, init) => {
    if (init?.redirect !== 'manual') throw new TypeError('Failed to fetch');
    const redirect = new Response(null);
    Object.defineProperty(redirect, 'type', { value: 'opaqueredirect' });
    return redirect;
  };
  const m = memory();
  expect(await refreshSchedule(m.deps(fetchPage), 'now')).toEqual({ ok: false, error: 'signed_out' });
  expect(m.get().classSchedule?.error?.reason).toBe('signed_out');
});
