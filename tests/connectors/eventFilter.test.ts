import { describe, it, expect } from 'vitest';
import { classifyEvent, toEventItem, toMeeting } from '../../src/connectors/brightspace/map';

const ev = (Title: string, Description: string | null = null) => ({
  CalendarEventId: 1,
  OrgUnitId: 2,
  Title,
  Description,
  StartDateTime: '2026-11-06T04:59:00.000Z',
  EndDateTime: null,
  AssociatedEntity: null,
});

describe('calendar deadline filter (word boundaries)', () => {
  it.each(['Lab Section', 'Collaborate session', 'Syllabus review', 'Example problems', 'Lecture 12', 'Office hours'])('skips "%s"', (t) => {
    expect(toEventItem(ev(t), 'https://b')).toBeNull();
  });
  it.each(['WebAssign 14.3 due', 'Lab Report 5', 'Lab 4 due', 'Midterm Exam 2', 'Final exam', 'HW 6', 'Project 2 checkpoint', 'Quiz 3'])('keeps "%s"', (t) => {
    expect(toEventItem(ev(t), 'https://b')).not.toBeNull();
  });
});

// Issue #19: humanities courses post each reading as a plain calendar event titled after the text ("Zarathustra");
// the work is only described in the event's description.
describe('calendar events whose description assigns work', () => {
  const zarathustra =
    "Friedrich Nietzsche, Thus Spoke Zarathustra, 'Zarathustra's Prologue,' pg. 121-139 in The Portable Nietzsche.\n\n" +
    'Reading Questions: Why does Zarathustra leave his mountain solitude to go back down among people?';

  it('keeps a reading posted under the title of the text', () => {
    expect(toEventItem(ev('Zarathustra', zarathustra), 'https://b')).toMatchObject({
      sourceItemId: 'event:1',
      title: 'Zarathustra',
      type: 'event',
      dueAt: '2026-11-06T04:59:00.000Z',
    });
  });

  it.each([
    ['Plato', 'Read the Apology, pp. 23-45.'],
    ['Antigone', '<p>Reading: Sophocles, <em>Antigone</em>, lines 1-500</p>'],
    ['Response 4', 'Write a 300-word response to the prompt and submit it before class.'],
    ['Homer', 'Chapters 1-3 of the Odyssey'],
  ])('keeps "%s"', (title, description) => {
    expect(toEventItem(ev(title, description), 'https://b')).not.toBeNull();
  });

  it.each([
    ['Lecture 12', 'Read chapter 4 before class.'],
    ['Office hours', 'Questions about the reading welcome.'],
    ['Recitation', 'Bring page 12 of your notes.'],
    ['Thanksgiving break', 'No class.'],
    ['Guest speaker', 'Room WALC 1055'],
    ['Zarathustra', null],
    ['Zarathustra', ''],
  ])('skips "%s" (%s)', (title, description) => {
    expect(toEventItem(ev(title, description), 'https://b')).toBeNull();
  });
});

// Issue #29: class meetings posted in the calendar ("Lec21") are not work; they go to the calendar only.
describe('class meetings vs work (issue #29)', () => {
  const B = 'https://purdue.brightspace.com';
  const timed = (Title: string, start: string | null, end: string | null, extra: Record<string, unknown> = {}) => ({
    CalendarEventId: 7,
    OrgUnitId: 2,
    Title,
    Description: null as string | null,
    StartDateTime: start,
    EndDateTime: end,
    AssociatedEntity: null,
    ...extra,
  });
  const S = '2026-11-16T14:30:00.000Z';
  const E = '2026-11-16T15:20:00.000Z';

  it('Lec21 with a reading in its description is a meeting, not work', () => {
    const e = timed('Lec21', S, E, { Description: 'Read Ch. 5 pg. 121-139' });
    expect(classifyEvent(e)).toBe('meeting');
    expect(toEventItem(e, B)).toBeNull();
    expect(toMeeting(e, B)).toEqual({ source: 'brightspace', sourceId: 'event:7', sourceCourseId: '2', title: 'Lec21', startAt: S, endAt: E, url: `${B}/d2l/le/calendar/2` });
  });

  it.each(['LEC 22', 'Lect. 3', 'Lecture', 'Recitation 4', 'Office hours', 'Class meeting', 'Discussion section 2', 'Seminar'])('"%s" is a meeting', (t) => {
    expect(classifyEvent(timed(t, S, E))).toBe('meeting');
  });

  it('Lecture 14: Final Review is a meeting; Lecture: Midterm Exam is an exam; Lecture 5 Quiz is work', () => {
    expect(classifyEvent(timed('Lecture 14: Final Review', S, E))).toBe('meeting');
    expect(toEventItem(timed('Lecture: Midterm Exam', S, E), B)?.type).toBe('exam');
    expect(toEventItem(timed('Lecture 5 Quiz', S, E), B)?.type).toBe('event');
  });

  it('a 50-minute event without a deadline word is a meeting', () => {
    expect(classifyEvent(timed('Zarathustra discussion', S, E))).toBe('meeting');
  });

  it('timed work stays work: an exam evening, a presentation, a deadline at one instant', () => {
    expect(toEventItem(timed('Midterm Exam 2', '2026-11-17T00:00:00.000Z', '2026-11-17T02:00:00.000Z'), B)?.type).toBe('exam');
    expect(toEventItem(timed('Project presentation', '2026-11-16T15:30:00.000Z', '2026-11-16T16:20:00.000Z'), B)).not.toBeNull();
    expect(toEventItem(timed('WebAssign 14.3 due', '2026-11-17T04:59:00.000Z', '2026-11-17T04:59:00.000Z'), B)).not.toBeNull();
  });

  it('an all-day reading event stays work', () => {
    const e = timed('Zarathustra', '2026-11-13T05:00:00.000Z', '2026-11-14T04:59:00.000Z', { IsAllDayEvent: true, Description: 'Read pg. 121-139' });
    expect(classifyEvent(e)).toBe('work');
  });

  it('No class stays dropped; an event linked to a dropbox stays skipped', () => {
    expect(classifyEvent(timed('No class (Thanksgiving)', S, E))).toBe('drop');
    expect(toMeeting(timed('No class (Thanksgiving)', S, E), B)).toBeNull();
    const linked = timed('Lecture', S, E, { AssociatedEntity: { AssociatedEntityType: 'D2L.LE.Dropbox.Dropbox', AssociatedEntityId: 3 } });
    expect(classifyEvent(linked)).toBe('drop');
  });

  it('a lecture without an end lasts 50 minutes', () => {
    expect(toMeeting(timed('Lecture', S, null), B)).toMatchObject({ startAt: S, endAt: E });
  });

  it('an all-day lecture is dropped', () => {
    const e = timed('Lecture', '2026-11-16T05:00:00.000Z', '2026-11-17T04:59:00.000Z', { IsAllDayEvent: true });
    expect(classifyEvent(e)).toBe('drop');
    expect(toMeeting(e, B)).toBeNull();
  });

  it('a lecture linked to a content page (its slides) is a meeting too; linked work stays work', () => {
    const content = { AssociatedEntityType: 'D2L.LE.Content.ContentObject', AssociatedEntityId: 12, Link: 'https://purdue.brightspace.com/d2l/le/content/2/viewContent/12/View' };
    const lec = timed('Lec21', S, E, { AssociatedEntity: content });
    expect(classifyEvent(lec)).toBe('meeting');
    expect(toEventItem(lec, B)).toBeNull();
    expect(toMeeting(lec, B)?.url).toBe(content.Link);
    expect(classifyEvent(timed('Lecture 5 Quiz', S, E, { AssociatedEntity: content }))).toBe('work');
    expect(classifyEvent(timed('Project 3 - Due', S, S, { AssociatedEntity: content }))).toBe('work');
  });
});


// CHM 11510 (Dec 2026): Brightspace returns all-day events with no StartDateTime/EndDateTime, only StartDay/EndDay
// (local dates, EndDay exclusive). Real events from /calendar/events/myEvents/.
describe('all-day events dated only by StartDay and EndDay', () => {
  const allDay = (Title: string, StartDay: string, EndDay: string, Description: string | null = null) => ({
    CalendarEventId: 5240874,
    OrgUnitId: 1629439,
    Title,
    Description,
    StartDateTime: null,
    EndDateTime: null,
    IsAllDayEvent: true,
    StartDay,
    EndDay,
    AssociatedEntity: null,
  });

  it('a one-day event is due at the end of its day', () => {
    const it14 = toEventItem(allDay('HW 14 due Sat. Dec. 5 at 11:59 PM', '2026-12-05T00:00:00.000', '2026-12-06T00:00:00.000', '<p>HW14 is due Sat. Dec. 5 to avoid being due during Quiet Week.</p>'), 'https://b');
    expect(it14).toMatchObject({ dueAt: new Date(2026, 11, 5, 23, 59).toISOString(), type: 'event' });
    expect(it14!.dueAt).toBe('2026-12-06T04:59:00.000Z');
    expect(it14!.lastDueAt).toBeUndefined();
  });

  it('an event over several days is due at the end of its first day, and remembers its last day', () => {
    const preRec = toEventItem(allDay('Wk 15 Pre-Rec Quiz due night before your REC 11:59 PM', '2026-11-30T00:00:00.000', '2026-12-03T00:00:00.000'), 'https://b');
    expect(preRec).toMatchObject({ dueAt: new Date(2026, 10, 30, 23, 59).toISOString(), lastDueAt: new Date(2026, 11, 2, 23, 59).toISOString() });
  });

  it('an event with neither kind of date stays undated', () => {
    expect(toEventItem({ ...allDay('HW 14 due', '', ''), StartDay: null, EndDay: null }, 'https://b')!.dueAt).toBeNull();
  });

  it('distinguishes a calendar-only day from a publisher-provided time at 23:59', () => {
    const event = allDay('HW 14 due', '2026-12-05T00:00:00.000', '2026-12-06T00:00:00.000');
    expect(toEventItem(event, 'https://b')?.dueDateOnly).toBe(true);
    expect(toEventItem({ ...event, EndDateTime: '2026-12-05T23:59:00Z' }, 'https://b')?.dueDateOnly).toBeUndefined();
  });

  it('times, when Brightspace gives them, still win', () => {
    const timedAllDay = { ...allDay('Zarathustra due', '2026-11-13T00:00:00.000', '2026-11-14T00:00:00.000'), StartDateTime: '2026-11-13T05:00:00.000Z', EndDateTime: '2026-11-14T04:59:00.000Z' };
    expect(toEventItem(timedAllDay, 'https://b')).toMatchObject({ dueAt: '2026-11-14T04:59:00.000Z' });
  });
});
