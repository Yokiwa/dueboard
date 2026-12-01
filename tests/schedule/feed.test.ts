import { describe, expect, it } from 'vitest';
import { feedOrigin, normalizeFeedUrl, readFeed, refreshDue, refreshSchedule, scheduleCount, setSchedule, type ScheduleDeps } from '../../src/schedule/feed';
import { migrate } from '../../src/storage/store';
import type { ClassSchedule, StoreShape } from '../../src/core/types';
import { fakeFetch } from '../helpers/fakeFetch';

const FEED = 'https://timetable.example.edu/Timetabling/calendar?q=abc123';
const ICS = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'UID:1',
  'DTSTART;TZID=America/Indiana/Indianapolis:20260824T093000',
  'DTEND;TZID=America/Indiana/Indianapolis:20260824T102000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20261211T152000Z',
  'SUMMARY:CS 18000 Lec 001',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:1',
  'RECURRENCE-ID;TZID=America/Indiana/Indianapolis:20260826T093000',
  'DTSTART;TZID=America/Indiana/Indianapolis:20260826T113000',
  'DTEND;TZID=America/Indiana/Indianapolis:20260826T122000',
  'SUMMARY:CS 18000 Lec 001',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:2',
  'DTSTART:20261214T130000Z',
  'DTEND:20261214T150000Z',
  'SUMMARY:CS 18000 (Final Exam)',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

function memory(initial: Partial<StoreShape> = {}) {
  let store = migrate(initial);
  return {
    get: () => store,
    deps: (fetchImpl: typeof fetch, now = '2026-09-01T12:00:00Z'): ScheduleDeps => ({
      load: async () => store,
      save: async (patch) => void (store = { ...store, ...patch }),
      fetch: fetchImpl,
      now: () => new Date(now),
    }),
  };
}

describe('normalizeFeedUrl', () => {
  it('accepts https and webcal links and rejects everything else', () => {
    expect(normalizeFeedUrl(`  ${FEED} `)).toBe(FEED);
    expect(normalizeFeedUrl('webcal://timetable.example.edu/calendar?q=x')).toBe('https://timetable.example.edu/calendar?q=x');
    expect(normalizeFeedUrl('http://timetable.example.edu/calendar')).toBeNull();
    expect(normalizeFeedUrl('Personal Schedule')).toBeNull();
    expect(feedOrigin(FEED)).toBe('https://timetable.example.edu/*');
  });
});

describe('readFeed', () => {
  it('reads the calendar', async () => {
    const r = await readFeed(FEED, fakeFetch({ [FEED]: { body: ICS } }).impl);
    expect(r.ok && r.events).toHaveLength(3);
  });

  it('tells a sign-in page, a web page, an empty calendar and a failed request apart', async () => {
    const login = await readFeed(FEED, fakeFetch({ [FEED]: { body: '<html>', redirectedTo: 'https://login.microsoftonline.com/x' } }).impl);
    expect(login).toEqual({ ok: false, error: 'signed_out' });
    expect(await readFeed(FEED, fakeFetch({ [FEED]: { body: '<!doctype html><p>UniTime</p>' } }).impl)).toEqual({ ok: false, error: 'not_calendar' });
    expect(await readFeed(FEED, fakeFetch({ [FEED]: { body: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR' } }).impl)).toEqual({ ok: false, error: 'empty' });
    expect(await readFeed(FEED, fakeFetch({ [FEED]: { status: 500, body: '' } }).impl)).toEqual({ ok: false, error: 'network' });
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    expect(await readFeed(FEED, offline)).toEqual({ ok: false, error: 'network' });
  });
});

describe('setSchedule', () => {
  it('saves the link and its classes once it has been read', async () => {
    const m = memory();
    expect(await setSchedule(m.deps(fakeFetch({ [FEED]: { body: ICS } }).impl), FEED)).toEqual({ ok: true, count: 2, from: '2026-08-24T13:30:00.000Z', to: '2026-12-14T13:00:00.000Z' });
    expect(m.get().classSchedule).toMatchObject({ url: FEED, readAt: '2026-09-01T12:00:00.000Z' });
    expect(m.get().classSchedule!.events).toHaveLength(3);
  });

  it('keeps the schedule already there when the new link cannot be read', async () => {
    const old: ClassSchedule = { url: 'https://old.example.edu/c', events: [], readAt: '2026-01-10T00:00:00Z' };
    const m = memory({ classSchedule: old });
    expect(await setSchedule(m.deps(fakeFetch({ [FEED]: { body: '<html>' } }).impl), FEED)).toEqual({ ok: false, error: 'not_calendar' });
    expect(await setSchedule(m.deps(fakeFetch({}).impl), 'not a link')).toEqual({ ok: false, error: 'bad_url' });
    expect(m.get().classSchedule).toEqual(old);
  });
});

describe('refreshSchedule', () => {
  const saved = (over: Partial<ClassSchedule> = {}): ClassSchedule => ({ url: FEED, events: [], readAt: '2026-08-31T00:00:00Z', ...over });

  it('reads the link again once a day', async () => {
    expect(refreshDue(undefined, new Date())).toBe(false);
    expect(refreshDue(saved(), new Date('2026-08-31T23:00:00Z'))).toBe(false);
    expect(refreshDue(saved(), new Date('2026-09-01T00:00:00Z'))).toBe(true);
    // After a failed read: again 6 hours later.
    const failed = saved({ error: { at: '2026-09-01T01:00:00Z', reason: 'network' } });
    expect(refreshDue(failed, new Date('2026-09-01T06:00:00Z'))).toBe(false);
    expect(refreshDue(failed, new Date('2026-09-01T07:00:00Z'))).toBe(true);
  });

  it('replaces the classes with the fresh copy and clears an earlier error', async () => {
    const m = memory({ classSchedule: saved({ error: { at: '2026-08-31T01:00:00Z', reason: 'network' } }) });
    const f = fakeFetch({ [FEED]: { body: ICS } });
    await refreshSchedule(m.deps(f.impl));
    expect(f.calls).toEqual([FEED]);
    expect(m.get().classSchedule).toEqual({ url: FEED, events: expect.any(Array), readAt: '2026-09-01T12:00:00.000Z' });
    expect(scheduleCount(m.get().classSchedule!)).toBe(2);
  });

  it('keeps the last copy and records why when the read fails', async () => {
    const before = saved({ events: [{ uid: 'x', summary: 'CS 18000 Lec', start: { wall: { y: 2026, mo: 9, d: 2, h: 9, mi: 30, s: 0 }, tz: null, allDay: false }, minutes: 50, exdates: [] }] });
    const m = memory({ classSchedule: before });
    await refreshSchedule(m.deps(fakeFetch({ [FEED]: { status: 503, body: '' } }).impl));
    expect(m.get().classSchedule).toEqual({ ...before, error: { at: '2026-09-01T12:00:00.000Z', reason: 'network' } });
  });

  it('does nothing without a schedule or before it is due', async () => {
    const f = fakeFetch({ [FEED]: { body: ICS } });
    await refreshSchedule(memory().deps(f.impl));
    await refreshSchedule(memory({ classSchedule: saved({ readAt: '2026-09-01T11:00:00Z' }) }).deps(f.impl));
    expect(f.calls).toEqual([]);
  });
});

describe('store', () => {
  it('keeps a saved schedule and drops a malformed one', () => {
    const s = withError();
    expect(migrate({ classSchedule: s }).classSchedule).toEqual(s);
    expect(migrate({ classSchedule: { url: FEED } }).classSchedule).toBeUndefined();
    expect('classSchedule' in migrate({})).toBe(false);
  });
});

function withError(): ClassSchedule {
  return { url: FEED, events: [], readAt: '2026-08-31T00:00:00Z', error: { at: '2026-08-31T01:00:00Z', reason: 'network' } };
}
