import type { CourseGradebook, GradeRow } from '../../core/grades';
import { DEFAULT_SETTINGS, type RawCourse, type RawItem, type RawLink, type RawMeeting, type StoreShape } from '../../core/types';

/*
 * Made-up courses for the website's live demo. Everything is placed relative to the visitor's clock, so countdowns run
 * and nothing upcoming is ever in the past. Do not import src/storage/store.ts here: the site build aliases it to the
 * demo shim, which imports this file.
 */

const HOUR = 3_600_000;
const BS = 'https://purdue.brightspace.com';

/** A demo gradebook row: points, and Brightspace's weighted share of the course when `w` is given. */
const gr = (id: string, name: string, earned: number | null, possible: number, w?: number): GradeRow => ({
  id, name, isCategory: false, earned, possible,
  weightedEarned: w !== undefined && earned !== null ? (earned / possible) * w : null, weightedPossible: w !== undefined && earned !== null ? w : null, weight: null,
});
const GRADEBOOKS: Record<string, CourseGradebook> = {
  '1801': { rows: [gr('c1', 'Project 1', 96, 100, 10), gr('c2', 'Project 2', 88, 100, 10), gr('c3', 'Exam 1', 86, 100, 20), gr('c4', 'Exam 2', null, 100)], final: null },
  '2611': { rows: [gr('m1', 'Quiz 1', 9, 10), gr('m2', 'Quiz 2', 8, 10), gr('m3', 'Midterm 1', 81, 100), gr('m4', 'Final exam', null, 150)], final: null },
  '1721': { rows: [gr('p1', 'Lab 1', 20, 20), gr('p2', 'Lab 2', 18, 20), gr('p3', 'Exam 1', 74, 100)], final: null },
};

const COURSES = [
  { ou: '1801', code: 'CS 18000', name: 'CS 18000 Problem Solving and Object-Oriented Programming' },
  { ou: '2611', code: 'MA 26100', name: 'MA 26100 Multivariate Calculus' },
  { ou: '1721', code: 'PHYS 17200', name: 'PHYS 17200 Modern Mechanics' },
  { ou: '1061', code: 'ENGL 10600', name: 'ENGL 10600 First-Year Composition' },
] as const;

/** `hours` from now, rounded up to the next quarter hour, so times read like real deadlines (3:15 PM). */
function rel(now: Date, hours: number): string {
  const quarter = 15 * 60_000;
  return new Date(Math.ceil((now.getTime() + hours * HOUR) / quarter) * quarter).toISOString();
}

/** `days` after today, at a local clock time. */
function dayAt(now: Date, days: number, h: number, m: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, h, m);
  return d.toISOString();
}

function item(source: RawItem['source'], ou: string, id: string, title: string, dueAt: string, p: Partial<RawItem> = {}): RawItem {
  const url =
    source === 'gradescope' ? `https://www.gradescope.com/courses/${ou}/assignments/${id}` : source === 'pearson' ? `https://mylab.pearson.com/assignments/${id}` : `${BS}/d2l/lms/dropbox/user/folder_submit_files.d2l?ou=${ou}&db=${id}`;
  return { source, sourceItemId: id, sourceCourseId: ou, title, type: 'assignment', dueAt, url, submitted: false, ...p };
}

/** Monday 00:00 of the week `now` falls in (local time). */
function mondayOf(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** CS 18000 lectures MWF 9:30–10:20 and PHYS 17200 recitations TTh 13:30–14:20, this week and next. */
function meetings(now: Date): RawMeeting[] {
  const out: RawMeeting[] = [];
  const monday = mondayOf(now);
  for (let day = 0; day < 12; day++) {
    if (day === 5 || day === 6) continue;
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + day);
    const weekday = day % 7;
    const at = (h: number, m: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m).toISOString();
    if (weekday === 0 || weekday === 2 || weekday === 4) {
      out.push({ source: 'brightspace', sourceId: `event:lec-${day}`, sourceCourseId: '1801', title: 'CS 18000 Lecture', startAt: at(9, 30), endAt: at(10, 20), url: `${BS}/d2l/le/calendar/1801` });
    } else {
      out.push({ source: 'brightspace', sourceId: `event:rec-${day}`, sourceCourseId: '1721', title: 'PHYS 17200 Recitation', startAt: at(13, 30), endAt: at(14, 20), url: `${BS}/d2l/le/calendar/1721` });
    }
  }
  return out;
}

export function demoStore(now: Date): StoreShape {
  const synced = now.toISOString();
  const termStart = new Date(now.getTime() - 70 * 24 * HOUR).toISOString();
  const termEnd = new Date(now.getTime() + 40 * 24 * HOUR).toISOString();
  const bsCourses: RawCourse[] = COURSES.map((c) => ({ source: 'brightspace', sourceCourseId: c.ou, name: c.name, code: c.code, url: `${BS}/d2l/home/${c.ou}`, start: termStart, end: termEnd }));

  const bsItems: RawItem[] = [
    item('brightspace', '1801', 'q9', 'Quiz 9: Recursion', rel(now, 44), { type: 'quiz' }),
    item('brightspace', '2611', 'exam2', 'Exam 2', dayAt(now, 6, 20, 0), { type: 'exam' }),
    item('brightspace', '1721', 'lab9', 'Lab 9: Projectile Motion', rel(now, 40)),
    item('brightspace', '1721', 'ws12', 'Recitation Worksheet 12', dayAt(now, 3, 23, 59)),
    item('brightspace', '1721', 'wp9', 'WileyPLUS Chapter 9 Homework', dayAt(now, 5, 23, 59)),
    // Past due, and no source has said whether it was handed in: "Not sure".
    item('brightspace', '1721', 'pre8', 'Prelab 8', rel(now, -3 * 24)),
    item('brightspace', '1061', 'essay2', 'Essay 2 draft', dayAt(now, 3, 17, 0)),
    item('brightspace', '1061', 'rr7', 'Reading Response 7', dayAt(now, 5, 23, 59)),
  ];
  const gsItems: RawItem[] = [
    item('gradescope', '1801', 'p3', 'Project 3: Bank Simulator', rel(now, 26), { submissionKnown: true }),
    item('gradescope', '1801', 'lab10', 'Lab 10', dayAt(now, 4, 23, 59), { submissionKnown: true }),
    // Handed in and graded: ticked off with its score.
    item('gradescope', '1801', 'hw8', 'Homework 8', rel(now, -5 * 24), {
      submitted: true,
      submissionKnown: true,
      score: { text: '20/20', earned: 20, possible: 20, from: 'Gradescope' },
    }),
  ];
  const pearsonItems: RawItem[] = [
    item('pearson', 'mylab-261', 'hw11', 'Homework 11', rel(now, 30), { submissionKnown: true }),
    // Past due and the platform says it was not handed in: overdue.
    item('pearson', 'mylab-261', 'hw10', 'Homework 10', rel(now, -2 * 24), { submissionKnown: true }),
  ];
  const links: RawLink[] = [
    { source: 'brightspace', sourceCourseId: '2611', title: 'MyLab Math', url: 'https://mylab.pearson.com/' },
    { source: 'brightspace', sourceCourseId: '1721', title: 'WileyPLUS', url: 'https://www.wileyplus.com/' },
    { source: 'brightspace', sourceCourseId: '1801', title: 'Ed Discussion', url: 'https://edstem.org/us/dashboard' },
  ];

  return {
    schemaVersion: 1,
    snapshots: {
      brightspace: { syncedAt: synced, courses: bsCourses, items: bsItems, links, partial: [], meetings: meetings(now), gradebooks: GRADEBOOKS },
      gradescope: { syncedAt: synced, courses: [{ source: 'gradescope', sourceCourseId: '1801', name: 'CS 18000', code: 'CS 18000', url: 'https://www.gradescope.com/courses/1801' }], items: gsItems, links: [], partial: [] },
      pearson: { syncedAt: synced, courses: [{ source: 'pearson', sourceCourseId: 'mylab-261', name: 'MyLab Math for MA 26100', code: null, url: 'https://mylab.pearson.com/' }], items: pearsonItems, links: [], partial: [] },
    },
    manualItems: [],
    manualLinks: [],
    userState: { done: {}, notDone: {}, colors: {}, hidden: {}, shown: {}, merges: {}, syllabusHidden: {} },
    settings: { ...DEFAULT_SETTINGS },
    syncMeta: { brightspace: { lastSuccess: synced }, gradescope: { lastSuccess: synced }, pearson: { lastSuccess: synced } },
    captured: {},
    visitState: { needsPermission: [], snoozed: {}, frame: {} },
    syllabus: {
      '1061': {
        source: 'Simple Syllabus',
        kind: 'html',
        readAt: synced,
        modified: null,
        rows: [{ title: 'Final Portfolio', dueAt: dayAt(now, 9, 23, 59), allDay: false, excerpt: 'Final Portfolio due by 11:59 PM' }],
      },
    },
    syllabusNav: {},
    completion: {},
    grades: { credits: { '1801': 4, '2611': 4, '1721': 4, '1061': 3 }, overrides: {}, syllabusOffers: {}, whatIf: {} },
  };
}
