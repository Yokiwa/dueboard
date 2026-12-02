import { describe, expect, it } from 'vitest';
import { expand, isCalendar, parseIcs, toMs } from '../../src/schedule/ics';

const cal = (...body: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UniTime LLC/UniTime 4.8 Schedule//EN', ...body, 'END:VCALENDAR'].join('\r\n');
const local = (iso: string) => new Date(iso).toString();

// Fall term in Indiana: classes MWF 9:30–10:20, Aug 24 to Dec 11, no class on Labor Day (Sep 7).
const LECTURE = [
  'BEGIN:VEVENT',
  'DTSTART;TZID=America/Indiana/Indianapolis:20260824T093000',
  'DTEND;TZID=America/Indiana/Indianapolis:20260824T102000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;WKST=MO;UNTIL=20261211T152000Z',
  'EXDATE;TZID=America/Indiana/Indianapolis:20260907T093000',
  'UID:123456',
  'SEQUENCE:0',
  'SUMMARY:CS 18000 Lec 001',
  'DESCRIPTION:Problem Solving And Object-Oriented Programming',
  'LOCATION:WALC 1055',
  'URL:https://catalog.example.edu/cs18000',
  'END:VEVENT',
];

describe('parseIcs', () => {
  it('reads a weekly class with its rule, days off, room and link', () => {
    const [ev] = parseIcs(cal(...LECTURE));
    expect(ev).toMatchObject({
      uid: '123456',
      summary: 'CS 18000 Lec 001',
      location: 'WALC 1055',
      url: 'https://catalog.example.edu/cs18000',
      minutes: 50,
      rule: { freq: 'WEEKLY', interval: 1, byDay: [1, 3, 5] },
      start: { tz: 'America/Indiana/Indianapolis', allDay: false, wall: { y: 2026, mo: 8, d: 24, h: 9, mi: 30, s: 0 } },
    });
    expect(ev!.exdates).toHaveLength(1);
  });

  it('unfolds long lines, unescapes text and ignores alarms inside an event', () => {
    const [ev] = parseIcs(
      cal(
        'BEGIN:VEVENT',
        'UID:1',
        'DTSTART:20261001T140000Z',
        'DURATION:PT1H15M',
        'SUMMARY:MA 26100 Rec 012\\, room',
        '  change',
        'BEGIN:VALARM',
        'SUMMARY:Reminder',
        'END:VALARM',
        'END:VEVENT',
      ),
    );
    expect(ev).toMatchObject({ summary: 'MA 26100 Rec 012, room change', minutes: 75 });
  });

  it('reads the instructors from ORGANIZER and ATTENDEE', () => {
    const [ev] = parseIcs(
      cal(
        'BEGIN:VEVENT',
        'UID:1',
        'DTSTART:20261001T140000Z',
        'DTEND:20261001T145000Z',
        'SUMMARY:CS 18000 Lec 001',
        'ORGANIZER;CN="Turkstra, Jeffrey":mailto:jt@example.edu',
        'ATTENDEE;ROLE=CHAIR;CN="Dunsmore, Buster":mailto:bd@example.edu',
        'END:VEVENT',
      ),
    );
    expect(ev!.instructors).toEqual(['Turkstra, Jeffrey', 'Dunsmore, Buster']);
    expect(expand([ev!])[0]!.instructors).toEqual(['Turkstra, Jeffrey', 'Dunsmore, Buster']);
  });

  it('recognizes a calendar file', () => {
    expect(isCalendar(cal())).toBe(true);
    expect(isCalendar('<!doctype html><title>Purdue Login</title>')).toBe(false);
  });
});

describe('toMs', () => {
  it('converts wall time in a named zone on both sides of daylight saving time', () => {
    const t = (d: number, mo: number) => toMs({ wall: { y: 2026, mo, d, h: 9, mi: 30, s: 0 }, tz: 'America/New_York', allDay: false });
    expect(new Date(t(30, 10)).toISOString()).toBe('2026-10-30T13:30:00.000Z');
    expect(new Date(t(2, 11)).toISOString()).toBe('2026-11-02T14:30:00.000Z');
  });

  it('accepts a zone name with a provider prefix and falls back to local time for unknown zones', () => {
    const wall = { y: 2026, mo: 9, d: 1, h: 8, mi: 0, s: 0 };
    expect(new Date(toMs({ wall, tz: '/tzurl.org/20160519_1/America/Chicago', allDay: false })).toISOString()).toBe('2026-09-01T13:00:00.000Z');
    expect(toMs({ wall, tz: 'Not/AZone', allDay: false })).toBe(new Date(2026, 8, 1, 8, 0).getTime());
  });
});

describe('expand', () => {
  it('lists every meeting of the term at the same local time, skipping days off', () => {
    const all = expand(parseIcs(cal(...LECTURE)));
    // 16 weeks × 3 meetings, minus Labor Day.
    expect(all).toHaveLength(47);
    expect(local(all[0]!.startAt)).toContain('Mon Aug 24 2026 09:30');
    expect(local(all[0]!.endAt)).toContain('Mon Aug 24 2026 10:20');
    expect(all.some((o) => o.startAt.startsWith('2026-09-07'))).toBe(false);
    // After the end of daylight saving time (Nov 1) the class is still at 9:30.
    const nov = all.find((o) => o.startAt.startsWith('2026-11-02'))!;
    expect(local(nov.startAt)).toContain('09:30');
    expect(local(all.at(-1)!.startAt)).toContain('Fri Dec 11 2026 09:30');
    expect(all[0]).toMatchObject({ uid: '123456', summary: 'CS 18000 Lec 001', location: 'WALC 1055' });
  });

  it('moves a meeting that was rescheduled and drops a cancelled one', () => {
    const events = parseIcs(
      cal(
        'BEGIN:VEVENT',
        'UID:9',
        'DTSTART;TZID=America/Indiana/Indianapolis:20260901T150000',
        'DTEND;TZID=America/Indiana/Indianapolis:20260901T161500',
        'RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=3',
        'SUMMARY:PHYS 17200 Lab',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:9',
        'RECURRENCE-ID;TZID=America/Indiana/Indianapolis:20260908T150000',
        'DTSTART;TZID=America/Indiana/Indianapolis:20260910T150000',
        'DTEND;TZID=America/Indiana/Indianapolis:20260910T161500',
        'SUMMARY:PHYS 17200 Lab',
        'LOCATION:PHYS 11',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:9',
        'RECURRENCE-ID;TZID=America/Indiana/Indianapolis:20260915T150000',
        'DTSTART;TZID=America/Indiana/Indianapolis:20260915T150000',
        'STATUS:CANCELLED',
        'SUMMARY:PHYS 17200 Lab',
        'END:VEVENT',
      ),
    );
    const all = expand(events);
    expect(all.map((o) => local(o.startAt).slice(0, 21))).toEqual(['Tue Sep 01 2026 15:00', 'Thu Sep 10 2026 15:00']);
    expect(all[1]!.location).toBe('PHYS 11');
  });

  it('keeps one-off exams and skips all-day entries', () => {
    const all = expand(
      parseIcs(
        cal(
          'BEGIN:VEVENT',
          'UID:77',
          'DTSTART:20261214T130000Z',
          'DTEND:20261214T150000Z',
          'SUMMARY:CS 18000 (Final Exam)',
          'LOCATION:EE 129',
          'END:VEVENT',
          'BEGIN:VEVENT',
          'UID:78',
          'DTSTART;VALUE=DATE:20261125',
          'SUMMARY:Thanksgiving break',
          'END:VEVENT',
        ),
      ),
    );
    expect(all).toEqual([
      { uid: '77', summary: 'CS 18000 (Final Exam)', location: 'EE 129', startAt: '2026-12-14T13:00:00.000Z', endAt: '2026-12-14T15:00:00.000Z' },
    ]);
  });

  it('stops a rule without an end after one semester', () => {
    const all = expand(parseIcs(cal('BEGIN:VEVENT', 'UID:5', 'DTSTART:20260824T130000Z', 'DTEND:20260824T135000Z', 'RRULE:FREQ=WEEKLY', 'SUMMARY:X', 'END:VEVENT')));
    expect(all.length).toBeGreaterThan(25);
    expect(all.length).toBeLessThanOrEqual(29);
  });
});

describe('class weekdays from the export', () => {
  const dates = (start: string, rule: string) => expand(parseIcs(cal(
    'BEGIN:VEVENT', 'UID:lab', 'SUMMARY:Lab', 'DTSTART:' + start + 'T130000Z',
    'DURATION:PT1H', 'RRULE:' + rule, 'END:VEVENT',
  ))).map(o => o.startAt.slice(0, 10));

  it('skips weekends for a daily weekday-only class before counting meetings', () => {
    expect(dates('20260904', 'FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;COUNT=3')).toEqual(['2026-09-04', '2026-09-07', '2026-09-08']);
  });

  it('counts alternate weeks from the declared first weekday', () => {
    expect(dates('20260904', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=FR,SU;WKST=SU;COUNT=3')).toEqual(['2026-09-04', '2026-09-13', '2026-09-18']);
    expect(dates('20260904', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=FR,SU;COUNT=3')).toEqual(['2026-09-04', '2026-09-06', '2026-09-18']);
  });
});
