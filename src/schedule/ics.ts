/**
 * A small iCalendar (RFC 5545) reader for class schedule feeds, such as Purdue's Timetabling (UniTime)
 * "Export iCalendar" link: weekly class meetings (RRULE with BYDAY and UNTIL, EXDATE for days off, RECURRENCE-ID
 * for moved meetings) and one-off exams. Times are kept as wall-clock values with their time zone, so a weekly
 * 9:30 AM class stays at 9:30 AM across a daylight-saving change.
 */

/** A wall-clock date and time, as written in the feed. */
export interface WallTime {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}
/** A DTSTART/DTEND/EXDATE value: wall time plus its zone ('UTC', an IANA zone name, or null for floating/local). */
export interface IcsTime {
  wall: WallTime;
  tz: string | null;
  allDay: boolean;
}
export interface IcsRule {
  freq: 'DAILY' | 'WEEKLY' | 'OTHER';
  interval: number;
  /** 0 = Sunday … 6 = Saturday. */
  byDay?: number[];
  /** First day of the recurrence week (default Monday). */
  weekStart?: number;
  until?: IcsTime;
  count?: number;
}
export interface IcsEvent {
  uid: string;
  summary: string;
  location?: string;
  url?: string;
  /** UniTime puts the kind of class first ("Lecture", "Recitation"), then the instructors, one per line. */
  description?: string;
  /** Instructor names (ORGANIZER / ATTENDEE common names), "Last, First" in UniTime feeds. */
  instructors?: string[];
  start: IcsTime;
  /** Length in minutes (from DTEND or DURATION). */
  minutes: number;
  rule?: IcsRule;
  exdates: IcsTime[];
  /** Set on an override of one occurrence of a recurring event. */
  recurrenceId?: IcsTime;
  cancelled?: boolean;
}
/** One meeting of an event, in absolute time. */
export interface Occurrence {
  uid: string;
  summary: string;
  location?: string;
  url?: string;
  description?: string;
  instructors?: string[];
  startAt: string;
  endAt: string;
}

/** Whether the text is an iCalendar file at all. */
export function isCalendar(text: string): boolean {
  return /^﻿?\s*BEGIN:VCALENDAR/i.test(text);
}

interface Line {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** Unfolds continuation lines and splits each into name, parameters and value (quoted parameters may hold ':'). */
function lines(text: string): Line[] {
  const out: Line[] = [];
  const raw = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  for (const l of raw) {
    if (!l.trim()) continue;
    let quoted = false;
    let colon = -1;
    for (let i = 0; i < l.length; i++) {
      if (l[i] === '"') quoted = !quoted;
      else if (l[i] === ':' && !quoted) {
        colon = i;
        break;
      }
    }
    if (colon < 0) continue;
    const [name, ...params] = l.slice(0, colon).split(';');
    const p: Record<string, string> = {};
    for (const kv of params) {
      const eq = kv.indexOf('=');
      if (eq > 0) p[kv.slice(0, eq).toUpperCase()] = kv.slice(eq + 1).replace(/^"|"$/g, '');
    }
    out.push({ name: name!.toUpperCase(), params: p, value: l.slice(colon + 1) });
  }
  return out;
}

const unescape = (v: string) => v.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c)).trim();

/** "20260824T093000Z", "20260824T093000" or "20260824" with its TZID/VALUE parameters. */
function parseTime(value: string, params: Record<string, string>): IcsTime | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const wall = { y: +m[1]!, mo: +m[2]!, d: +m[3]!, h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0) };
  const allDay = m[4] === undefined;
  const tz = m[7] ? 'UTC' : allDay ? null : (params.TZID ?? null);
  return { wall, tz, allDay };
}

/** "PT50M", "PT1H15M", "P1D" → minutes. */
function parseDuration(v: string): number | null {
  const m = /^[+]?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return null;
  return (+(m[1] ?? 0)) * 7 * 1440 + (+(m[2] ?? 0)) * 1440 + (+(m[3] ?? 0)) * 60 + (+(m[4] ?? 0)) + Math.floor(+(m[5] ?? 0) / 60);
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function parseRule(v: string, params: Record<string, string>): IcsRule {
  const parts: Record<string, string> = {};
  for (const kv of v.split(';')) {
    const [k, val] = kv.split('=');
    if (k && val !== undefined) parts[k.toUpperCase()] = val;
  }
  const freq = parts.FREQ === 'DAILY' || parts.FREQ === 'WEEKLY' ? parts.FREQ : 'OTHER';
  const rule: IcsRule = { freq, interval: Math.max(1, Number(parts.INTERVAL) || 1) };
  const weekStart = DAYS.indexOf(parts.WKST?.toUpperCase() ?? '');
  if (weekStart >= 0) rule.weekStart = weekStart;
  if (parts.BYDAY) {
    const days = parts.BYDAY.split(',')
      .map((d) => DAYS.indexOf(d.trim().slice(-2).toUpperCase()))
      .filter((d) => d >= 0);
    if (days.length) rule.byDay = [...new Set(days)].sort();
  }
  if (parts.UNTIL) rule.until = parseTime(parts.UNTIL, params) ?? undefined;
  if (parts.COUNT && Number(parts.COUNT) > 0) rule.count = Number(parts.COUNT);
  return rule;
}

/** Every VEVENT in the file. Events without a start are skipped. */
export function parseIcs(text: string): IcsEvent[] {
  const events: IcsEvent[] = [];
  let cur: Partial<IcsEvent> & { end?: IcsTime | null; duration?: number | null; exdates: IcsTime[] } | null = null;
  let depth = 0; // nested components inside a VEVENT (VALARM) are ignored
  for (const { name, params, value } of lines(text)) {
    if (name === 'BEGIN') {
      if (value.toUpperCase() === 'VEVENT' && !cur) cur = { exdates: [] };
      else if (cur) depth++;
      continue;
    }
    if (name === 'END') {
      if (cur && depth > 0) depth--;
      else if (cur && value.toUpperCase() === 'VEVENT') {
        const ev = finish(cur);
        if (ev) events.push(ev);
        cur = null;
      }
      continue;
    }
    if (!cur || depth > 0) continue;
    switch (name) {
      case 'UID':
        cur.uid = value.trim();
        break;
      case 'SUMMARY':
        cur.summary = unescape(value);
        break;
      case 'LOCATION':
        cur.location = unescape(value) || undefined;
        break;
      case 'DESCRIPTION':
        cur.description = unescape(value) || undefined;
        break;
      case 'URL':
        cur.url = value.trim() || undefined;
        break;
      case 'DTSTART':
        cur.start = parseTime(value, params) ?? undefined;
        break;
      case 'DTEND':
        cur.end = parseTime(value, params);
        break;
      case 'DURATION':
        cur.duration = parseDuration(value);
        break;
      case 'RRULE':
        cur.rule = parseRule(value, params);
        break;
      case 'EXDATE':
        for (const v of value.split(',')) {
          const t = parseTime(v, params);
          if (t) cur.exdates.push(t);
        }
        break;
      case 'RECURRENCE-ID':
        cur.recurrenceId = parseTime(value, params) ?? undefined;
        break;
      case 'ORGANIZER':
      case 'ATTENDEE': {
        const name = params.CN ? unescape(params.CN) : '';
        if (name && !(cur.instructors ??= []).includes(name)) cur.instructors.push(name);
        break;
      }
      case 'STATUS':
        if (value.trim().toUpperCase() === 'CANCELLED') cur.cancelled = true;
        break;
    }
  }
  return events;
}

function finish(e: Partial<IcsEvent> & { end?: IcsTime | null; duration?: number | null; exdates: IcsTime[] }): IcsEvent | null {
  if (!e.start) return null;
  let minutes = e.duration ?? null;
  if (minutes === null && e.end) minutes = Math.round((toMs(e.end) - toMs(e.start)) / 60_000);
  if (minutes === null || minutes < 0) minutes = e.start.allDay ? 1440 : 0;
  const ev: IcsEvent = { uid: e.uid ?? '', summary: e.summary ?? '', start: e.start, minutes, exdates: e.exdates };
  if (e.location) ev.location = e.location;
  if (e.url) ev.url = e.url;
  if (e.description) ev.description = e.description;
  if (e.instructors?.length) ev.instructors = e.instructors;
  if (e.rule) ev.rule = e.rule;
  if (e.recurrenceId) ev.recurrenceId = e.recurrenceId;
  if (e.cancelled) ev.cancelled = true;
  return ev;
}

const zoneCache = new Map<string, Intl.DateTimeFormat | null>();
/** The formatter of an IANA zone; also accepts prefixed names such as "/tzurl.org/20160519_1/America/New_York". */
function zone(tz: string): Intl.DateTimeFormat | null {
  if (zoneCache.has(tz)) return zoneCache.get(tz)!;
  let fmt: Intl.DateTimeFormat | null = null;
  const parts = tz.split('/').filter(Boolean);
  for (let i = 0; i < parts.length && !fmt; i++) {
    try {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: parts.slice(i).join('/'),
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      });
    } catch {
      fmt = null;
    }
  }
  zoneCache.set(tz, fmt);
  return fmt;
}

/** The zone's offset from UTC at an instant, in ms. */
function offset(fmt: Intl.DateTimeFormat, ms: number): number {
  const p: Record<string, number> = {};
  for (const { type, value } of fmt.formatToParts(new Date(ms))) p[type] = Number(value);
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour! % 24, p.minute!, p.second!);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** The instant of a wall time in its zone. Unknown zones and floating times use the computer's own zone. */
export function toMs(t: IcsTime): number {
  const { y, mo, d, h, mi, s } = t.wall;
  if (t.tz === 'UTC') return Date.UTC(y, mo - 1, d, h, mi, s);
  const fmt = t.tz ? zone(t.tz) : null;
  if (!fmt) return new Date(y, mo - 1, d, h, mi, s).getTime();
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const first = guess - offset(fmt, guess);
  const second = guess - offset(fmt, first);
  return second;
}

const addDays = (w: WallTime, n: number): WallTime => {
  const dt = new Date(Date.UTC(w.y, w.mo - 1, w.d + n));
  return { ...w, y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
};
const weekday = (w: WallTime) => new Date(Date.UTC(w.y, w.mo - 1, w.d)).getUTCDay();
const dateKey = (w: WallTime) => w.y * 10000 + w.mo * 100 + w.d;

/** Upper bound on the meetings of one event: a daily event for a year, at most. */
const MAX_OCCURRENCES = 400;
/** A rule without UNTIL or COUNT stops after this many days (one semester and some). */
const OPEN_ENDED_DAYS = 200;

/** The start times of an event's meetings, before exceptions. */
function starts(ev: IcsEvent): IcsTime[] {
  const rule = ev.rule;
  if (!rule || rule.freq === 'OTHER') return [ev.start];
  const out: IcsTime[] = [];
  const untilMs = rule.until && !rule.until.allDay ? toMs(rule.until) : null;
  const untilDay = rule.until?.allDay ? dateKey(rule.until.wall) : null;
  const lastDay = dateKey(addDays(ev.start.wall, OPEN_ENDED_DAYS));
  const days = rule.freq === 'WEEKLY' ? (rule.byDay ?? [weekday(ev.start.wall)]) : null;
  const weekStart = addDays(ev.start.wall, -((weekday(ev.start.wall) - (rule.weekStart ?? 1) + 7) % 7));
  for (let i = 0; out.length < MAX_OCCURRENCES; i++) {
    const wall = addDays(ev.start.wall, i);
    const key = dateKey(wall);
    if (untilDay !== null && key > untilDay) break;
    if (untilDay === null && untilMs === null && !rule.count && key > lastDay) break;
    if (i > 3660) break;
    let hit: boolean;
    if (days) {
      const week = Math.floor((Date.UTC(wall.y, wall.mo - 1, wall.d) - Date.UTC(weekStart.y, weekStart.mo - 1, weekStart.d)) / (7 * 86_400_000));
      hit = days.includes(weekday(wall)) && week % rule.interval === 0;
    } else hit = i % rule.interval === 0 && (!rule.byDay || rule.byDay.includes(weekday(wall)));
    if (!hit) continue;
    const t: IcsTime = { ...ev.start, wall };
    if (untilMs !== null && toMs(t) > untilMs) break;
    out.push(t);
    if (rule.count && out.length >= rule.count) break;
  }
  return out;
}

/** Every meeting of the feed's events, with days off removed and moved meetings at their new times; by start. */
export function expand(events: IcsEvent[]): Occurrence[] {
  const overrides = new Map<string, Map<number, IcsEvent>>();
  for (const e of events) {
    if (!e.recurrenceId) continue;
    const m = overrides.get(e.uid) ?? new Map<number, IcsEvent>();
    m.set(toMs(e.recurrenceId), e);
    overrides.set(e.uid, m);
  }
  const out: Occurrence[] = [];
  const push = (e: IcsEvent, start: IcsTime) => {
    if (e.cancelled || start.allDay) return;
    const ms = toMs(start);
    const o: Occurrence = { uid: e.uid, summary: e.summary, startAt: new Date(ms).toISOString(), endAt: new Date(ms + e.minutes * 60_000).toISOString() };
    if (e.location) o.location = e.location;
    if (e.url) o.url = e.url;
    if (e.description) o.description = e.description;
    if (e.instructors) o.instructors = e.instructors;
    out.push(o);
  };
  for (const e of events) {
    if (e.recurrenceId) continue;
    const exMs = new Set(e.exdates.filter((x) => !x.allDay).map(toMs));
    const exDay = new Set(e.exdates.filter((x) => x.allDay).map((x) => dateKey(x.wall)));
    const moved = overrides.get(e.uid);
    for (const start of starts(e)) {
      const ms = toMs(start);
      if (exMs.has(ms) || exDay.has(dateKey(start.wall))) continue;
      const o = moved?.get(ms);
      if (o) {
        moved!.delete(ms);
        push(o, o.start);
      } else push(e, start);
    }
  }
  // Overrides whose original meeting the rule did not produce still describe a real meeting.
  for (const m of overrides.values()) for (const o of m.values()) push(o, o.start);
  out.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt) || a.summary.localeCompare(b.summary));
  return out;
}
