import { describe, it, expect } from 'vitest';
import { buildDashboard, dueCounts, dueSoon, PALETTE, weekLoad, type DashboardInput } from '../../src/core/dashboard';
import type { ClassSchedule, RawCourse, RawItem, RawMeeting, Snapshot, UserState } from '../../src/core/types';
import type { IcsEvent } from '../../src/schedule/ics';

const now = new Date('2026-11-04T12:00:00-05:00');
const iso = (s: string) => new Date(s).toISOString();

const bsCourse = (id: string, name: string, code: string | null = null): RawCourse => ({
  source: 'brightspace',
  sourceCourseId: id,
  name,
  code,
  url: `https://purdue.brightspace.com/d2l/home/${id}`,
});
const gsCourse = (id: string, name: string, code: string | null = null): RawCourse => ({
  source: 'gradescope',
  sourceCourseId: id,
  name,
  code,
  url: `https://www.gradescope.com/courses/${id}`,
});
const item = (p: Partial<RawItem> & Pick<RawItem, 'source' | 'sourceItemId' | 'sourceCourseId' | 'title'>): RawItem => ({
  type: 'assignment',
  dueAt: iso('2026-11-06T23:59:00-05:00'),
  url: `https://example.com/${p.source}/${p.sourceItemId}`,
  submitted: false,
  ...p,
});
const snap = (courses: RawCourse[], items: RawItem[] = [], partial: string[] = []): Snapshot => ({
  syncedAt: now.toISOString(),
  courses,
  items,
  links: [],
  partial,
});
const emptyUser = (): UserState => ({ done: {}, notDone: {}, colors: {}, hidden: {}, shown: {}, merges: {}, syllabusHidden: {} });
const input = (p: Partial<DashboardInput>): DashboardInput => ({
  snapshots: {},
  manualItems: [],
  manualLinks: [],
  userState: emptyUser(),
  ...p,
});

describe('buildDashboard — courses', () => {
  it('matches gradescope course to brightspace by code', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap([bsCourse('42', 'CS 18000 - LEC', 'CS 18000')]),
          gradescope: snap([gsCourse('9', 'CS 180', 'CS 18000')]),
        },
      }),
      now,
    );
    expect(d.courses).toHaveLength(1);
    expect(d.courses[0]).toMatchObject({
      id: 'brightspace:42',
      code: 'CS 18000',
      name: 'CS 18000 - LEC',
      sources: { brightspace: '42', gradescope: '9' },
    });
  });

  it('unmatched gradescope course gets own card', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap([bsCourse('42', 'CS 18000', 'CS 18000')]),
          gradescope: snap([gsCourse('9', 'Physics Lab', null)]),
        },
      }),
      now,
    );
    expect(d.courses.map((c) => c.id).sort()).toEqual(['brightspace:42', 'gradescope:9']);
  });

  it('merges rule forces match', () => {
    const userState = { ...emptyUser(), merges: { 'gradescope:9': 'brightspace:42' } };
    const d = buildDashboard(
      input({
        userState,
        snapshots: {
          brightspace: snap([bsCourse('42', 'PHYS 17200', 'PHYS 17200')]),
          gradescope: snap([gsCourse('9', 'Physics Lab', null)], [item({ source: 'gradescope', sourceItemId: '1', sourceCourseId: '9', title: 'Lab 1' })]),
        },
      }),
      now,
    );
    expect(d.courses).toHaveLength(1);
    expect(d.items[0]!.courseId).toBe('brightspace:42');
  });

  it('hidden course excluded with its items', () => {
    const userState = { ...emptyUser(), hidden: { 'brightspace:42': true as const } };
    const d = buildDashboard(
      input({
        userState,
        snapshots: {
          brightspace: snap(
            [bsCourse('42', 'CS 18000', 'CS 18000'), bsCourse('43', 'MA 26100', 'MA 26100')],
            [item({ source: 'brightspace', sourceItemId: '1', sourceCourseId: '42', title: 'P1' })],
          ),
        },
      }),
      now,
    );
    expect(d.courses.map((c) => c.id)).toEqual(['brightspace:43']);
    expect(d.items).toEqual([]);
  });

  it('course.partial true when its sourceCourseId is in snapshot.partial', () => {
    const d = buildDashboard(
      input({ snapshots: { brightspace: snap([bsCourse('42', 'CS 18000', 'CS 18000'), bsCourse('43', 'MA 26100', 'MA 26100')], [], ['42']) } }),
      now,
    );
    expect(d.courses.find((c) => c.id === 'brightspace:42')!.partial).toBe(true);
    expect(d.courses.find((c) => c.id === 'brightspace:43')!.partial).toBe(false);
  });

  it('colors assigned from palette in stable code order unless userState.colors overrides', () => {
    const userState = { ...emptyUser(), colors: { 'brightspace:2': '#000000' } };
    const d = buildDashboard(
      input({
        userState,
        snapshots: {
          brightspace: snap([bsCourse('1', 'MA 26100', 'MA 26100'), bsCourse('2', 'CS 18000', 'CS 18000'), bsCourse('3', 'ENGL 10600', 'ENGL 10600')]),
        },
      }),
      now,
    );
    const color = (id: string) => d.courses.find((c) => c.id === id)!.color;
    expect(color('brightspace:2')).toBe('#000000'); // CS (palette[0]) overridden
    expect(color('brightspace:3')).toBe(PALETTE[1]); // ENGL
    expect(color('brightspace:1')).toBe(PALETTE[2]); // MA
  });

  it('sorts courses by code, so cards keep their place when work is done', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap(
            [bsCourse('1', 'MA 26100', 'MA 26100'), bsCourse('2', 'CS 18000', 'CS 18000'), bsCourse('3', 'ENGL 10600', 'ENGL 10600'), bsCourse('4', 'CHM 11500', 'CHM 11500')],
            [
              item({ source: 'brightspace', sourceItemId: 'a', sourceCourseId: '1', title: 'Quiz', dueAt: iso('2026-11-05T09:00:00-05:00') }),
              item({ source: 'brightspace', sourceItemId: 'b', sourceCourseId: '2', title: 'Proj', dueAt: iso('2026-11-08T09:00:00-05:00') }),
              item({ source: 'brightspace', sourceItemId: 'c', sourceCourseId: '2', title: 'Lab', dueAt: iso('2026-11-04T13:00:00-05:00'), submitted: true }),
            ],
          ),
        },
      }),
      now,
    );
    expect(d.courses.map((c) => c.code)).toEqual(['CHM 11500', 'CS 18000', 'ENGL 10600', 'MA 26100']);
  });
});

describe('buildDashboard — items', () => {
  const twoSides = (gsDue: string, bsTitle = 'Project 3', bsType: RawItem['type'] = 'assignment') =>
    input({
      snapshots: {
        brightspace: snap([bsCourse('42', 'CS 18000', 'CS 18000')], [
          item({ source: 'brightspace', sourceItemId: '7', sourceCourseId: '42', title: bsTitle, type: bsType, dueAt: iso('2026-11-06T23:59:00-05:00') }),
        ]),
        gradescope: snap([gsCourse('9', 'CS 180', 'CS 18000')], [
          item({ source: 'gradescope', sourceItemId: '3', sourceCourseId: '9', title: 'Project 3', dueAt: iso(gsDue), url: 'https://www.gradescope.com/courses/9/assignments/3' }),
        ]),
      },
    });

  it('dedupes same title within 1 hour', () => {
    const d = buildDashboard(twoSides('2026-11-07T00:29:00-05:00'), now);
    expect(d.items).toHaveLength(1);
    expect(d.items[0]!.sources.sort()).toEqual(['brightspace', 'gradescope']);
    expect(d.items[0]!.sourceKeys.sort()).toEqual(['brightspace:7', 'gradescope:3']);
    expect(d.items[0]!.url).toBe('https://www.gradescope.com/courses/9/assignments/3');
  });

  it('keeps both when due times differ by 2 hours', () => {
    expect(buildDashboard(twoSides('2026-11-07T01:59:00-05:00'), now).items).toHaveLength(2);
  });

  it('dedupes calendar "- Due" event against dropbox folder', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap([bsCourse('42', 'CS 18000', 'CS 18000')], [
            item({ source: 'brightspace', sourceItemId: 'event:5', sourceCourseId: '42', title: 'Project 3 - Due', type: 'event' }),
            item({ source: 'brightspace', sourceItemId: 'dropbox:7', sourceCourseId: '42', title: 'Project 3', type: 'assignment' }),
          ]),
        },
      }),
      now,
    );
    expect(d.items).toHaveLength(1);
    expect(d.items[0]!.type).toBe('assignment');
    expect(d.items[0]!.title).toBe('Project 3');
  });

  it('does not merge short titles by containment', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap([bsCourse('42', 'CS 18000', 'CS 18000')], [
            item({ source: 'brightspace', sourceItemId: '1', sourceCourseId: '42', title: 'HW' }),
            item({ source: 'brightspace', sourceItemId: '2', sourceCourseId: '42', title: 'HW 10 Writeup' }),
          ]),
        },
      }),
      now,
    );
    expect(d.items).toHaveLength(2);
  });

  it('does not complete merged homework from an unscored submission', () => {
    const i = twoSides('2026-11-06T23:59:00-05:00');
    i.snapshots.gradescope!.items[0]!.submitted = true;
    i.snapshots.gradescope!.items[0]!.submissionKnown = true;
    expect(buildDashboard(i, now).items[0]!.submitted).toBe(false);
  });

  it('done flag survives resync and merge', () => {
    const i = twoSides('2026-11-06T23:59:00-05:00');
    i.userState.done = { 'brightspace:7': true };
    const it0 = buildDashboard(i, now).items[0]!;
    expect(it0.doneByUser).toBe(true);
    expect(it0.id).toBe('brightspace:7');
  });

  it('window keeps events due after now-7d and items without due (work to hand in stays for the term)', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap([bsCourse('42', 'CS 18000', 'CS 18000')], [
            item({ source: 'brightspace', sourceItemId: 'old', sourceCourseId: '42', title: 'Old', type: 'event', dueAt: iso('2026-10-27T12:00:00-05:00') }),
            item({ source: 'brightspace', sourceItemId: 'late', sourceCourseId: '42', title: 'Late', type: 'event', dueAt: iso('2026-10-30T12:00:00-05:00') }),
            item({ source: 'brightspace', sourceItemId: 'none', sourceCourseId: '42', title: 'Reading', dueAt: null }),
          ]),
        },
      }),
      now,
    );
    expect(d.items.map((x) => x.title)).toEqual(['Late', 'Reading']);
  });

  it('sorts items by due asc, null last', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap([bsCourse('42', 'CS 18000', 'CS 18000')], [
            item({ source: 'brightspace', sourceItemId: '1', sourceCourseId: '42', title: 'C', dueAt: null }),
            item({ source: 'brightspace', sourceItemId: '2', sourceCourseId: '42', title: 'B', dueAt: iso('2026-11-09T12:00:00-05:00') }),
            item({ source: 'brightspace', sourceItemId: '3', sourceCourseId: '42', title: 'A', dueAt: iso('2026-11-05T12:00:00-05:00') }),
          ]),
        },
      }),
      now,
    );
    expect(d.items.map((x) => x.title)).toEqual(['A', 'B', 'C']);
  });

  it('manual items and links attach to course', () => {
    const d = buildDashboard(
      input({
        snapshots: { brightspace: snap([bsCourse('42', 'MA 26100', 'MA 26100')]) },
        manualItems: [{ id: 'manual:u1', courseId: 'brightspace:42', title: 'WebAssign 14.3', dueAt: iso('2026-11-05T23:59:00-05:00'), url: 'https://www.webassign.net/' }],
        manualLinks: [{ courseId: 'brightspace:42', label: 'WebAssign', url: 'https://www.webassign.net/', category: 'homework', source: 'manual' }],
        userState: { ...emptyUser(), done: { 'manual:u1': true } },
      }),
      now,
    );
    expect(d.items[0]).toMatchObject({ id: 'manual:u1', courseId: 'brightspace:42', type: 'manual', sources: ['manual'], sourceKeys: ['manual:u1'], doneByUser: true });
    expect(d.links.some((l) => l.label === 'WebAssign' && l.courseId === 'brightspace:42')).toBe(true);
  });

  it('drops items whose course is unknown', () => {
    const d = buildDashboard(
      input({ snapshots: { brightspace: snap([], [item({ source: 'brightspace', sourceItemId: '1', sourceCourseId: '99', title: 'X' })]) } }),
      now,
    );
    expect(d.items).toEqual([]);
  });

  it('nextDue is earliest not-done not-submitted future item', () => {
    const d = buildDashboard(
      input({
        userState: { ...emptyUser(), done: { 'brightspace:2': true } },
        snapshots: {
          brightspace: snap([bsCourse('42', 'CS 18000', 'CS 18000')], [
            item({ source: 'brightspace', sourceItemId: '1', sourceCourseId: '42', title: 'Past', dueAt: iso('2026-11-03T12:00:00-05:00') }),
            item({ source: 'brightspace', sourceItemId: '2', sourceCourseId: '42', title: 'Done', dueAt: iso('2026-11-04T13:00:00-05:00') }),
            item({ source: 'brightspace', sourceItemId: '3', sourceCourseId: '42', title: 'Sub', dueAt: iso('2026-11-04T14:00:00-05:00'), submitted: true, submissionKnown: true, score: { text: '100%', from: 'Brightspace' } }),
            item({ source: 'brightspace', sourceItemId: '4', sourceCourseId: '42', title: 'Next', dueAt: iso('2026-11-04T23:59:00-05:00') }),
          ]),
        },
      }),
      now,
    );
    expect(d.nextDue?.title).toBe('Next');
  });

  it('nextDue null when nothing pending', () => {
    expect(buildDashboard(input({}), now).nextDue).toBeNull();
  });
});

describe('buildDashboard — links', () => {
  const withLinks = () =>
    input({
      snapshots: {
        brightspace: {
          ...snap([bsCourse('42', 'PHYS 17200', 'PHYS 17200')]),
          links: [
            { source: 'brightspace', sourceCourseId: '42', title: 'Mastering Ch1', url: 'https://purdue.brightspace.com/d2l/le/lti/1/toolLaunch/1' },
            { source: 'brightspace', sourceCourseId: '42', title: 'Mastering Ch2', url: 'https://purdue.brightspace.com/d2l/le/lti/1/toolLaunch/2' },
            { source: 'brightspace', sourceCourseId: '42', title: 'Week 1', url: 'https://purdue.brightspace.com/d2l/le/content/42/viewContent/9' },
            { source: 'brightspace', sourceCourseId: '42', title: 'Course site', url: 'https://www.physics.purdue.edu/phys172' },
            { source: 'brightspace', sourceCourseId: '42', title: 'Course site again', url: 'https://www.physics.purdue.edu/phys172' },
          ],
        },
        gradescope: snap([gsCourse('9', 'PHYS 172', 'PHYS 17200')]),
      },
      manualLinks: [{ courseId: 'brightspace:42', label: 'Piazza', url: 'https://piazza.com/class/x', category: 'discussion', source: 'manual' }],
    });

  it('every course starts with its Brightspace and Gradescope links, then classified, then manual', () => {
    const labels = buildDashboard(withLinks(), now).links.map((l) => l.label);
    expect(labels).toEqual(['Brightspace', 'Gradescope', 'Pearson', 'Course site', 'Piazza']);
  });

  it('platform links keep one per label; website links dedupe by url', () => {
    const links = buildDashboard(withLinks(), now).links;
    expect(links.filter((l) => l.label === 'Pearson')).toHaveLength(1);
    expect(links.filter((l) => l.category === 'website')).toHaveLength(1);
  });

  it('course links point at each platform course page', () => {
    const links = buildDashboard(withLinks(), now).links;
    expect(links[0]).toMatchObject({ courseId: 'brightspace:42', url: 'https://purdue.brightspace.com/d2l/home/42', category: 'lms', source: 'brightspace' });
    expect(links[1]).toMatchObject({ url: 'https://www.gradescope.com/courses/9', category: 'homework' });
  });
});

describe('dueCounts', () => {
  const mk = (id: string, due: string | null, extra: Partial<import('../../src/core/types').Item> = {}) => ({
    id, courseId: 'c', title: id, type: 'assignment' as const, dueAt: due ? iso(due) : null, url: '', sources: ['brightspace' as const],
    sourceKeys: [id], submitted: false, doneByUser: false, ...extra,
  });
  it('counts pending items due within 48h and within 7 days; ignores overdue, done, submitted, undated', () => {
    const items = [
      mk('a', '2026-11-04T20:00:00-05:00'),
      mk('b', '2026-11-06T11:00:00-05:00'),
      mk('c', '2026-11-08T12:00:00-05:00'),
      mk('d', '2026-11-12T12:00:00-05:00'),
      mk('e', '2026-11-03T12:00:00-05:00'),
      mk('f', '2026-11-05T12:00:00-05:00', { doneByUser: true }),
      mk('g', '2026-11-05T12:00:00-05:00', { submitted: true }),
      mk('h', null),
    ];
    expect(dueCounts(items, now)).toEqual({ within48: 2, week: 3 });
  });

  it('dueSoon lists exactly the counted items, soonest first', () => {
    const items = [
      mk('c', '2026-11-08T12:00:00-05:00'),
      mk('a', '2026-11-04T20:00:00-05:00'),
      mk('d', '2026-11-12T12:00:00-05:00'),
      mk('b', '2026-11-06T11:00:00-05:00'),
      mk('e', '2026-11-03T12:00:00-05:00'),
      mk('f', '2026-11-05T12:00:00-05:00', { doneByUser: true }),
      mk('g', '2026-11-05T12:00:00-05:00', { submitted: true }),
      mk('h', null),
    ];
    expect(dueSoon(items, now, 'within48').map((i) => i.id)).toEqual(['a', 'b']);
    expect(dueSoon(items, now, 'week').map((i) => i.id)).toEqual(['a', 'b', 'c']);
    const counts = dueCounts(items, now);
    expect(dueSoon(items, now, 'within48')).toHaveLength(counts.within48);
    expect(dueSoon(items, now, 'week')).toHaveLength(counts.week);
  });
});

describe('weekLoad', () => {
  const mk = (id: string, due: string | null, extra: Partial<import('../../src/core/types').Item> = {}) => ({
    id, courseId: 'c', title: id, type: 'assignment' as const, dueAt: due ? iso(due) : null, url: '', sources: ['brightspace' as const],
    sourceKeys: [id], submitted: false, doneByUser: false, ...extra,
  });
  it('counts unfinished work due on each of the next 7 days, starting today', () => {
    const items = [
      mk('later-today', '2026-11-04T23:59:00-05:00'),
      mk('earlier-today', '2026-11-04T09:00:00-05:00'),
      mk('tomorrow-1', '2026-11-05T08:00:00-05:00'),
      mk('tomorrow-2', '2026-11-05T23:59:00-05:00'),
      mk('done', '2026-11-05T12:00:00-05:00', { doneByUser: true }),
      mk('submitted', '2026-11-06T12:00:00-05:00', { submitted: true }),
      mk('day-7', '2026-11-10T23:59:00-05:00'),
      mk('day-8', '2026-11-11T00:00:00-05:00'),
      mk('undated', null),
    ];
    const load = weekLoad(items, now);
    expect(load).toHaveLength(7);
    expect(load.map((d) => d.count)).toEqual([1, 2, 0, 0, 0, 0, 1]);
    expect(load[0]!.date.getDate()).toBe(4);
    expect(load[0]!.date.getHours()).toBe(0);
    expect(load[6]!.date.getDate()).toBe(10);
  });
});

describe('final review regressions', () => {
  it('never merges two items from the same platform (C1)', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          gradescope: snap([gsCourse('9', 'CS 180', 'CS 18000')], [
            item({ source: 'gradescope', sourceItemId: 'a', sourceCourseId: '9', title: 'Homework 3', submitted: true }),
            item({ source: 'gradescope', sourceItemId: 'b', sourceCourseId: '9', title: 'Homework 3 - Programming' }),
          ]),
        },
      }),
      now,
    );
    expect(d.items).toHaveLength(2);
    expect(d.items.find((i) => i.title === 'Homework 3 - Programming')!.submitted).toBe(false);
  });

  it('manual items, manual links, colors and hidden follow a course after it merges (I4)', () => {
    const userState = { ...emptyUser(), colors: { 'gradescope:9': '#000000' } };
    const d = buildDashboard(
      input({
        userState,
        snapshots: {
          brightspace: snap([bsCourse('42', 'MA 26100', 'MA 26100')]),
          gradescope: snap([gsCourse('9', 'MA 261', 'MA 26100')]),
        },
        manualItems: [{ id: 'manual:1', courseId: 'gradescope:9', title: 'WebAssign 1', dueAt: iso('2026-11-06T23:59:00-05:00'), url: 'https://www.webassign.net/' }],
        manualLinks: [{ courseId: 'gradescope:9', label: 'WebAssign', url: 'https://www.webassign.net/', category: 'homework', source: 'manual' }],
      }),
      now,
    );
    expect(d.courses).toHaveLength(1);
    expect(d.courses[0]!.color).toBe('#000000');
    expect(d.items[0]).toMatchObject({ id: 'manual:1', courseId: 'brightspace:42' });
    expect(d.links.some((l) => l.label === 'WebAssign' && l.courseId === 'brightspace:42')).toBe(true);

    const hidden = buildDashboard(
      input({
        userState: { ...emptyUser(), hidden: { 'gradescope:9': true } },
        snapshots: { brightspace: snap([bsCourse('42', 'MA 26100', 'MA 26100')]), gradescope: snap([gsCourse('9', 'MA 261', 'MA 26100')]) },
      }),
      now,
    );
    expect(hidden.courses).toEqual([]);
  });
});

describe('non-course entries', () => {
  const orgs = () =>
    input({
      snapshots: {
        brightspace: snap([
          bsCourse('42', 'Fall 2026 CHM 11510 - Merge', 'CHM 11510'),
          bsCourse('50', '2026 Orientation Programs / Purdue 101 College of Science', null),
          bsCourse('51', 'Fall 2026 ISS Training WL', null),
        ], [item({ source: 'brightspace', sourceItemId: 'q', sourceCourseId: '51', title: 'Certification Quiz', dueAt: null })]),
      },
    });

  it('entries without a course code are hidden by default, with their items', () => {
    const d = buildDashboard(orgs(), now);
    expect(d.courses.map((c) => c.id)).toEqual(['brightspace:42']);
    expect(d.items).toEqual([]);
  });

  it('userState.shown brings one back; isCourse tells them apart', () => {
    const i = orgs();
    i.userState.shown = { 'brightspace:51': true };
    const d = buildDashboard(i, now);
    expect(d.courses.map((c) => c.id).sort()).toEqual(['brightspace:42', 'brightspace:51']);
    expect(d.courses.find((c) => c.id === 'brightspace:51')!.isCourse).toBe(false);
    expect(d.courses.find((c) => c.id === 'brightspace:42')!.isCourse).toBe(true);
  });
});

describe('same-code Brightspace offerings (lecture + recitation)', () => {
  it('fold into one card, preferring the LEC offering; their items and links come along', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: {
            ...snap(
              [bsCourse('98', 'Fall 2026 MA 261 331 332 333 REC - Merge', 'MA 26100'), bsCourse('14', 'Fall 2026 MA 26100-300 LEC', 'MA 26100')],
              [item({ source: 'brightspace', sourceItemId: 'q', sourceCourseId: '98', title: 'Quiz 7' })],
            ),
            links: [{ source: 'brightspace', sourceCourseId: '98', title: 'Access Pearson', url: '/d2l/common/dialogs/quickLink/quickLink.d2l?ou=98&type=lti&rcode=X' }],
          },
        },
      }),
      now,
    );
    expect(d.courses.map((c) => c.id)).toEqual(['brightspace:14']);
    expect(d.items[0]!.courseId).toBe('brightspace:14');
    expect(d.links.filter((l) => l.courseId === 'brightspace:14').map((l) => l.label)).toEqual(['Brightspace', 'Pearson']);
  });
});

describe('an all-day calendar event over several days', () => {
  // CHM 11510: "night before your REC" is a different day per recitation, so Brightspace gives a range of days.
  const event = item({
    source: 'brightspace', sourceItemId: 'event:5240856', sourceCourseId: '42', title: 'Wk 15 Pre-Rec Quiz due night before your REC 11:59 PM', type: 'event',
    dueAt: iso('2026-11-30T23:59:00-05:00'), lastDueAt: iso('2026-12-02T23:59:00-05:00'), url: 'https://b/event',
  });
  const build = (gsDue: string) =>
    buildDashboard(
      input({
        snapshots: {
          brightspace: snap([bsCourse('42', 'CHM 11510', 'CHM 11510')], [event]),
          gradescope: snap([gsCourse('9', 'CHM 115', 'CHM 11510')], [item({ source: 'gradescope', sourceItemId: 'pr15', sourceCourseId: '9', title: 'Wk 15 Pre-Rec', dueAt: gsDue, url: 'https://gs/pr15' })]),
        },
      }),
      now,
    );

  it('merges with the same work due on any of its days, taking that work date and link', () => {
    const d = build(iso('2026-12-01T23:59:00-05:00'));
    expect(d.items).toHaveLength(1);
    expect(d.items[0]).toMatchObject({ dueAt: iso('2026-12-01T23:59:00-05:00'), url: 'https://gs/pr15' });
  });

  it('stays separate from the same title due after its last day', () => {
    expect(build(iso('2026-12-08T23:59:00-05:00')).items).toHaveLength(2);
  });

  it('shows its first day when nothing else dates it', () => {
    const d = buildDashboard(input({ snapshots: { brightspace: snap([bsCourse('42', 'CHM 11510', 'CHM 11510')], [event]) } }), now);
    expect(d.items).toHaveLength(1);
    expect(d.items[0]!.dueAt).toBe(iso('2026-11-30T23:59:00-05:00'));
  });
});

describe('undated content item vs dated calendar event', () => {
  it('merge when titles match exactly, keeping the date', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap([bsCourse('42', 'CHM 11510', 'CHM 11510')], [
            item({ source: 'brightspace', sourceItemId: 'topic:5', sourceCourseId: '42', title: 'HW11 (10.3, 12.1)_due_Nov 11', dueAt: null, url: 'https://b/topic' }),
            item({ source: 'brightspace', sourceItemId: 'event:9', sourceCourseId: '42', title: 'HW11 (10.3, 12.1)_due_Nov 11', type: 'event', dueAt: iso('2026-11-11T23:59:00-05:00'), url: 'https://b/event' }),
          ]),
        },
      }),
      now,
    );
    expect(d.items).toHaveLength(1);
    expect(d.items[0]).toMatchObject({ dueAt: iso('2026-11-11T23:59:00-05:00'), type: 'assignment', url: 'https://b/topic' });
  });
});

describe('a calendar event naming the same numbered work as an assignment', () => {
  // CHM 11510: the Achieve launch in Content and the instructor's own calendar entry for it, written differently.
  const topic = item({ source: 'brightspace', sourceItemId: 'topic:22914467', sourceCourseId: '42', title: 'HW14_due_SAT_Dec_4 (5.3-5.4)', dueAt: iso('2026-12-04T23:59:00-05:00'), url: 'https://b/topic' });
  const event = (p: Partial<RawItem> = {}) =>
    item({ source: 'brightspace', sourceItemId: 'event:5393539', sourceCourseId: '42', title: 'HW 14 due Sat. Dec. 5', type: 'event', dueAt: null, url: 'https://b/event', ...p });
  const build = (items: RawItem[]) => buildDashboard(input({ snapshots: { brightspace: snap([bsCourse('42', 'CHM 11510', 'CHM 11510')], items) } }), now);

  it('is one item, with the assignment date, title and link, when the event has no date', () => {
    const d = build([topic, event()]);
    expect(d.items).toHaveLength(1);
    expect(d.items[0]).toMatchObject({ title: 'HW14_due_SAT_Dec_4 (5.3-5.4)', type: 'assignment', dueAt: iso('2026-12-04T23:59:00-05:00'), url: 'https://b/topic' });
    expect(d.items[0]!.dueFrom).toBeUndefined();
    expect(d.items[0]!.sourceKeys).toEqual(['brightspace:event:5393539', 'brightspace:topic:22914467']);
  });

  it('is one item, keeping the assignment date, when the event is dated a day later', () => {
    const d = build([topic, event({ dueAt: iso('2026-12-05T23:59:00-05:00') })]);
    expect(d.items).toHaveLength(1);
    expect(d.items[0]).toMatchObject({ type: 'assignment', dueAt: iso('2026-12-04T23:59:00-05:00'), url: 'https://b/topic' });
  });

  it('is one item, keeping the assignment date, when the event is dated a day earlier', () => {
    const d = build([topic, event({ dueAt: iso('2026-12-03T23:59:00-05:00') })]);
    expect(d.items).toHaveLength(1);
    expect(d.items[0]).toMatchObject({ type: 'assignment', dueAt: iso('2026-12-04T23:59:00-05:00'), url: 'https://b/topic' });
  });

  it('stays separate when the numbers differ', () => {
    expect(build([topic, event({ title: 'HW 13 due Sat. Dec. 5' })]).items).toHaveLength(2);
  });

  it('stays separate when the kinds of work differ', () => {
    expect(build([topic, event({ title: 'Quiz 14 on Sat. Dec. 5' })]).items).toHaveLength(2);
  });

  it('stays separate when two assignments carry that number', () => {
    const programming = item({ source: 'brightspace', sourceItemId: 'dropbox:7', sourceCourseId: '42', title: 'HW 14 Programming', dueAt: iso('2026-12-04T23:59:00-05:00') });
    expect(build([topic, programming, event()]).items).toHaveLength(3);
  });

  it('stays separate when the dates are more than three days apart', () => {
    expect(build([topic, event({ dueAt: iso('2026-12-11T23:59:00-05:00') })]).items).toHaveLength(2);
  });

  it('stays separate in another course', () => {
    const d = buildDashboard(
      input({ snapshots: { brightspace: snap([bsCourse('42', 'CHM 11510', 'CHM 11510'), bsCourse('43', 'PHYS 17200', 'PHYS 17200')], [topic, event({ sourceCourseId: '43' })]) } }),
      now,
    );
    expect(d.items).toHaveLength(2);
  });
});

describe('Pearson', () => {
  const pearsonSnap = snap([{ source: 'pearson', sourceCourseId: '14285764', name: 'Pearson MyLab', code: null, url: 'https://mylab.pearson.com/Student/DoAssignments.aspx?view=all' }], [
    item({ source: 'pearson', sourceItemId: '729259669', sourceCourseId: '14285764', title: "Lesson 29- Section 17.4 - Green's Theorem", url: 'https://mylab.pearson.com/Student/DoAssignments.aspx?view=all' }),
  ]);
  const launch = '/d2l/common/dialogs/quickLink/quickLink.d2l?ou=98&type=lti&rcode=X-126';

  it('attaches to the course that has the Pearson link and opens through that launch link', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: { ...snap([bsCourse('14', 'Fall 2026 MA 26100-300 LEC', 'MA 26100'), bsCourse('98', 'Fall 2026 MA 261 331 332 333 REC', 'MA 26100')]), links: [{ source: 'brightspace', sourceCourseId: '98', title: 'Access Pearson', url: launch }] },
          pearson: pearsonSnap,
        },
      }),
      now,
    );
    expect(d.courses.map((c) => c.id)).toEqual(['brightspace:14']);
    expect(d.items[0]).toMatchObject({ courseId: 'brightspace:14', sources: ['pearson'], url: `https://purdue.brightspace.com${launch}` });
    expect(d.courses[0]!.sources.pearson).toBe('14285764');
  });

  it('gets its own card when no course links to Pearson', () => {
    const d = buildDashboard(input({ snapshots: { pearson: pearsonSnap } }), now);
    expect(d.courses).toEqual([expect.objectContaining({ id: 'pearson:14285764', code: 'Pearson MyLab', isCourse: true })]);
    expect(d.items[0]!.courseId).toBe('pearson:14285764');
  });
});

describe('Gradescope homework without an assignment ID', () => {
  const gs = (course: string) => item({ source: 'gradescope', sourceCourseId: course, sourceItemId: 'title:hw1', title: 'HW 1', submissionKnown: true });
  const full = { ...gs('1'), score: { text: '10/10', earned: 10, possible: 10, from: 'Gradescope' }, submitted: true };
  const missing = { ...gs('2'), dueAt: iso('2026-11-05T23:59:00-05:00') };
  const courses = [gsCourse('1', 'MA 16100'), gsCourse('2', 'PHYS 17200')];

  it.each([[full, missing], [missing, full]])('does not copy a grade or a legacy tick between courses (first row %o)', (first, second) => {
    const i = input({ snapshots: { gradescope: snap(courses, [first, second]) } });
    i.userState.done['gradescope:title:hw1'] = true;
    i.completion = { 'gradescope:title:hw1': { state: 'done', by: 'score', score: full.score, checkedAt: now.toISOString() } };
    const d = buildDashboard(i, now);
    expect(d.items.find(x => x.courseId === 'gradescope:1')).toMatchObject({ submitted: true, score: full.score });
    expect(d.nextDue).toMatchObject({ courseId: 'gradescope:2', submitted: false, doneByUser: false });
    expect(d.nextDue?.score).toBeUndefined();
    expect(dueCounts(d.items, now).within48).toBe(1);
  });

  it('keeps manual checks and overrides independent for two pending rows', () => {
    const i = input({ snapshots: { gradescope: snap(courses, [gs('1'), missing]) } });
    const [a, b] = buildDashboard(i, now).items;
    expect(a!.id).not.toEqual(b!.id);
    i.userState.done[a!.id] = true;
    expect(buildDashboard(i, now).nextDue?.id).toEqual(b!.id);
    i.snapshots.gradescope!.items = [full, missing];
    i.userState.notDone[buildDashboard(i, now).items.find(x => x.courseId === 'gradescope:1')!.id] = true;
    expect(buildDashboard(i, now).items.map(x => [x.submitted, x.doneByUser])).toEqual([[false, true], [false, false]]);
  });
});

describe('dates captured on platform pages', () => {
  it('fill in an undated item with the same title; dated items keep their own date', () => {
    const i = input({
      snapshots: {
        brightspace: snap([bsCourse('20', 'Fall 2026 PHYS 17200-H01 LEC', 'PHYS 17200')], [
          item({ source: 'brightspace', sourceItemId: 'topic:501', sourceCourseId: '20', title: 'PHYS 172H - HW11 - FA26', dueAt: null }),
          item({ source: 'brightspace', sourceItemId: 'topic:502', sourceCourseId: '20', title: 'PHYS 172H - HW10 - FA26', dueAt: iso('2026-11-03T23:59:00-05:00') }),
        ]),
      },
    });
    i.captured = {
      'title:phys172hhw11fa26': { title: 'PHYS 172H - HW11 - FA26', dueAt: '2026-11-10T04:59:00.000Z', platform: 'wileyplus', via: 'opened', checkedAt: 'x' },
      'title:phys172hhw10fa26': { title: 'PHYS 172H - HW10 - FA26', dueAt: '2026-12-01T04:59:00.000Z', platform: 'wileyplus', via: 'opened', checkedAt: 'x' },
    };
    const d = buildDashboard(i, now);
    expect(d.items.find((x) => x.title === 'PHYS 172H - HW11 - FA26')!.dueAt).toBe('2026-11-10T04:59:00.000Z');
    expect(d.items.find((x) => x.title === 'PHYS 172H - HW10 - FA26')!.dueAt).toBe(iso('2026-11-03T23:59:00-05:00'));
  });
});

describe('dates read on platform visits', () => {
  const twoCourses = () =>
    input({
      snapshots: {
        brightspace: snap([bsCourse('1', 'MA 16100', 'MA 16100'), bsCourse('2', 'CHM 11500', 'CHM 11500')], [
          item({ source: 'brightspace', sourceItemId: 'topic:1', sourceCourseId: '1', title: 'HW 1', dueAt: null }),
          item({ source: 'brightspace', sourceItemId: 'topic:2', sourceCourseId: '2', title: 'HW 1', dueAt: null }),
          item({ source: 'brightspace', sourceItemId: 'topic:3', sourceCourseId: '2', title: 'HW 2', dueAt: iso('2026-11-05T23:59:00-05:00') }),
        ]),
      },
    });

  it('visited dates are matched by item key, not title', () => {
    const i = twoCourses();
    i.captured = {
      'brightspace:topic:1': { itemKey: 'brightspace:topic:1', title: 'Homework 1', dueAt: '2026-11-10T04:59:00.000Z', platform: 'aleks', via: 'visit', evidence: 'Due: 11/9/2026 11:59 PM', checkedAt: 'x' },
    };
    const d = buildDashboard(i, now);
    const a = d.items.find((x) => x.sourceKeys.includes('brightspace:topic:1'))!;
    const b = d.items.find((x) => x.sourceKeys.includes('brightspace:topic:2'))!;
    expect(a).toMatchObject({ dueAt: '2026-11-10T04:59:00.000Z', dueFrom: 'platform', duePlatform: 'ALEKS', dueEvidence: "Read from ALEKS: 'Due: 11/9/2026 11:59 PM'" });
    expect(b.dueAt).toBeNull();
    expect(b.dueFrom).toBeUndefined();
  });

  it('a Brightspace date wins over a visited one', () => {
    const i = twoCourses();
    i.captured = { 'brightspace:topic:3': { itemKey: 'brightspace:topic:3', title: 'HW 2', dueAt: '2026-12-01T04:59:00.000Z', platform: 'aleks', via: 'visit', checkedAt: 'x' } };
    const d = buildDashboard(i, now);
    const it2 = d.items.find((x) => x.sourceKeys.includes('brightspace:topic:3'))!;
    expect(it2.dueAt).toBe(iso('2026-11-05T23:59:00-05:00'));
    expect(it2.dueFrom).toBeUndefined();
  });

  it('a visit that found no date leaves the item undated', () => {
    const i = twoCourses();
    i.captured = { 'brightspace:topic:1': { itemKey: 'brightspace:topic:1', title: 'HW 1', dueAt: null, platform: 'aleks', via: 'visit', checkedAt: 'x', misses: 1 } };
    expect(buildDashboard(i, now).items.find((x) => x.sourceKeys.includes('brightspace:topic:1'))!.dueAt).toBeNull();
  });

  it("an item visited without finding a date never borrows another course's date by title", () => {
    const i = twoCourses();
    i.captured = {
      'brightspace:topic:2': { itemKey: 'brightspace:topic:2', title: 'HW 1', dueAt: null, platform: 'wileyplus', via: 'visit', checkedAt: 'x', misses: 1 },
      'title:hw1': { title: 'HW 1', dueAt: '2026-11-10T04:59:00.000Z', platform: 'wileyplus', via: 'opened', checkedAt: 'x' },
    };
    const d = buildDashboard(i, now);
    expect(d.items.find((x) => x.sourceKeys.includes('brightspace:topic:2'))!.dueAt).toBeNull();
    expect(d.items.find((x) => x.sourceKeys.includes('brightspace:topic:1'))!.dueAt).toBe('2026-11-10T04:59:00.000Z');
  });

  it.each([
    ['older page capture', 'wileyplus', '2026-11-06T12:00:00Z'],
    ['different platform', 'aleks', '2026-11-07T12:00:00Z'],
  ])('does not recover an empty visit from an %s', (_case, platform, checkedAt) => {
    const i = twoCourses();
    i.snapshots.brightspace!.items = i.snapshots.brightspace!.items.filter(r => r.sourceItemId === 'topic:1');
    i.captured = {
      'brightspace:topic:1': { itemKey: 'brightspace:topic:1', title: 'HW 1', dueAt: null, platform: 'wileyplus', via: 'visit', checkedAt: '2026-11-07T00:00:00Z' },
      'title:hw1': { title: 'HW 1', dueAt: '2026-11-10T04:59:00.000Z', platform, via: 'opened', checkedAt },
    };
    expect(buildDashboard(i, now).items[0]!.dueAt).toBeNull();
  });

  it('keeps a valid keyed deadline when a different page date was opened later', () => {
    const i = twoCourses();
    i.snapshots.brightspace!.items = i.snapshots.brightspace!.items.filter(r => r.sourceItemId === 'topic:1');
    i.captured = {
      'brightspace:topic:1': { itemKey: 'brightspace:topic:1', title: 'HW 1', dueAt: '2026-11-10T04:59:00.000Z', platform: 'wileyplus', via: 'visit', checkedAt: '2026-11-07T00:00:00Z' },
      'title:hw1': { title: 'HW 1', dueAt: '2026-11-12T04:59:00.000Z', platform: 'wileyplus', via: 'opened', checkedAt: now.toISOString() },
    };
    expect(buildDashboard(i, now).items[0]!.dueAt).toBe('2026-11-10T04:59:00.000Z');
  });

  it('counts hidden courses when deciding whether a page title can repair an empty visit', () => {
    const i = twoCourses();
    i.userState.hidden['brightspace:2'] = true;
    i.captured = {
      'brightspace:topic:1': { itemKey: 'brightspace:topic:1', title: 'HW 1', dueAt: null, platform: 'wileyplus', via: 'visit', checkedAt: '2026-11-07T00:00:00Z' },
      'title:hw1': { title: 'HW 1', dueAt: '2026-11-10T04:59:00.000Z', platform: 'wileyplus', via: 'opened', checkedAt: now.toISOString() },
    };
    expect(buildDashboard(i, now).items.find(x => x.sourceKeys.includes('brightspace:topic:1'))!.dueAt).toBeNull();
  });

  it('names an unknown platform by its host', () => {
    const i = twoCourses();
    i.captured = { 'brightspace:topic:1': { itemKey: 'brightspace:topic:1', title: 'HW 1', dueAt: '2026-11-10T04:59:00.000Z', platform: 'learn.example.com', via: 'visit', evidence: 'Due Nov 9', checkedAt: 'x' } };
    expect(buildDashboard(i, now).items.find((x) => x.sourceKeys.includes('brightspace:topic:1'))!.dueEvidence).toBe("Read from learn.example.com: 'Due Nov 9'");
  });
});

describe('course shortcut prefers the Brightspace launch', () => {
  it('a Gradescope launch in the course content replaces the direct gradescope.com link', () => {
    const launch = '/d2l/common/dialogs/quickLink/quickLink.d2l?ou=42&type=lti&rcode=G';
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: { ...snap([bsCourse('42', 'TDM 10100', 'TDM 10100')]), links: [{ source: 'brightspace', sourceCourseId: '42', title: 'Gradescope', url: launch }] },
          gradescope: snap([gsCourse('9', 'TDM 101', 'TDM 10100')]),
        },
      }),
      now,
    );
    const gs = d.links.filter((l) => l.label === 'Gradescope');
    expect(gs).toHaveLength(1);
    expect(gs[0]!.url).toBe(`https://purdue.brightspace.com${launch}`);
  });
});

describe('due dates written in the homework title', () => {
  const chm = (title: string, dueAt: string | null = null) =>
    input({ snapshots: { brightspace: snap([bsCourse('7', 'CHM 11510', 'CHM 11510')], [item({ source: 'brightspace', sourceItemId: 'topic:7', sourceCourseId: '7', title, dueAt })]) } });
  const one = (title: string, dueAt: string | null = null, at = now) => buildDashboard(chm(title, dueAt), at).items[0]!;

  it('reads "_due_Nov 11" in a title (underscores as spaces), at 11:59 PM, and says so', () => {
    const it11 = one('HW11 (10.3, 12.1)_due_Nov 11');
    expect(it11.dueAt).toBe(new Date(2026, 10, 11, 23, 59).toISOString());
    expect(it11.dueFrom).toBe('title');
  });

  it("an exact date from the platform's data wins over the title; a page's reading does not", () => {
    const cap = (exact: boolean) => ({ 'brightspace:topic:7': { itemKey: 'brightspace:topic:7', title: 'HW11', dueAt: '2026-11-12T04:59:00.000Z', platform: 'achieve', via: 'visit' as const, evidence: 'Due Wednesday, Nov 11 at 11:59 PM', checkedAt: now.toISOString(), ...(exact && { exact: true as const }) } });
    const withCap = (exact: boolean) => buildDashboard({ ...chm('HW11 (10.3, 12.1)_due_Nov 10'), captured: cap(exact) }, now).items[0]!;
    expect(withCap(true)).toMatchObject({ dueAt: '2026-11-12T04:59:00.000Z', dueFrom: 'platform', duePlatform: 'Achieve' });
    expect(withCap(false)).toMatchObject({ dueAt: new Date(2026, 10, 10, 23, 59).toISOString(), dueFrom: 'title' });
  });

  it('reads "_due_Oct_21" and "_due_Sept_30"', () => {
    const sept = new Date('2026-09-20T12:00:00-04:00');
    expect(one('HW08_due_Oct_21 (8.3 8.4)', null, sept).dueAt).toBe(new Date(2026, 9, 21, 23, 59).toISOString());
    expect(one('HW05_due_Sept_30 (6.1-6.6)', null, sept).dueAt).toBe(new Date(2026, 8, 30, 23, 59).toISOString());
  });

  it('a title date earlier in the term stays, as overdue work (1.5.0: every overdue item of the term)', () => {
    const items = buildDashboard(chm('HW03_due_Sept_16 (4.1)'), now).items;
    expect(items).toHaveLength(1);
    expect(items[0]!.dueAt).toBe(new Date(2026, 8, 16, 23, 59).toISOString());
  });

  it('only with the word "due": a date alone in a title is not a deadline', () => {
    expect(one('Lecture Nov 10 notes').dueAt).toBeNull();
    expect(one('Exam 2 - Oct 14').dueAt).toBeNull();
  });

  it('a Brightspace date wins over the title', () => {
    const it11 = one('HW11 (10.3, 12.1)_due_Nov 11', iso('2026-11-12T23:59:00-05:00'));
    expect(it11.dueAt).toBe(iso('2026-11-12T23:59:00-05:00'));
    expect(it11.dueFrom).toBeUndefined();
  });
});

describe('buildDashboard — every overdue item of the term (1.5.0)', () => {
  const termCourse = (start: string | null, end: string | null): RawCourse => ({ ...bsCourse('42', 'CS 18000', 'CS 18000'), start, end });
  const due = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
  const run = (items: RawItem[], p: Partial<DashboardInput> = {}, course = termCourse('2026-08-20T04:00:00.000Z', '2026-12-20T04:59:00.000Z')) =>
    buildDashboard(input({ snapshots: { brightspace: snap([course], items) }, ...p }), now).items;

  it('an assignment due 5 weeks ago in a current course is shown; an event 5 weeks ago is not', () => {
    const items = run([
      item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'HW 1', dueAt: due(35) }),
      item({ source: 'brightspace', sourceItemId: 'event:2', sourceCourseId: '42', title: 'Exam review', type: 'event', dueAt: due(35) }),
      item({ source: 'brightspace', sourceItemId: 'quiz:3', sourceCourseId: '42', title: 'Quiz 1', type: 'quiz', dueAt: due(35) }),
    ]);
    expect(items.map((i) => i.id).sort()).toEqual(['brightspace:dropbox:1', 'brightspace:quiz:3']);
  });

  it('work due before the term started is not shown', () => {
    expect(run([item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'HW 0', dueAt: '2026-08-01T04:00:00.000Z' })])).toEqual([]);
  });

  it('course without start date uses the semester guess', () => {
    const course = termCourse(null, null);
    const items = run(
      [
        item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'July work', dueAt: '2026-07-20T04:00:00.000Z' }),
        item({ source: 'brightspace', sourceItemId: 'dropbox:2', sourceCourseId: '42', title: 'September work', dueAt: '2026-09-20T04:00:00.000Z' }),
      ],
      {},
      course,
    );
    expect(items.map((i) => i.title)).toEqual(['September work']);
  });

  it('a course whose Brightspace term spans years shows at most the last 150 days of overdue work', () => {
    const course = termCourse('2024-08-20T04:00:00.000Z', '2027-05-10T04:00:00.000Z');
    const items = run(
      [
        item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'Spring 2025 work', dueAt: '2025-03-20T04:00:00.000Z' }),
        item({ source: 'brightspace', sourceItemId: 'dropbox:2', sourceCourseId: '42', title: 'September work', dueAt: '2026-09-20T04:00:00.000Z' }),
      ],
      {},
      course,
    );
    expect(items.map((i) => i.title)).toEqual(['September work']);
  });

  it('a source that also says done tells the item so, even when the student ticked it (so un-ticking can record notDone)', () => {
    const [it1] = run([item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'HW 1', dueAt: due(20) })], {
      userState: { ...emptyUser(), done: { 'brightspace:dropbox:1': true } },
      completion: { 'brightspace:dropbox:1': { state: 'done', by: 'score', source: 'Brightspace', score: { text: '100%', from: 'Brightspace' }, checkedAt: 'x' } },
    });
    expect(it1).toMatchObject({ doneByUser: true, submitted: false, sourcesDone: true });
    const [it2] = run([item({ source: 'brightspace', sourceItemId: 'dropbox:2', sourceCourseId: '42', title: 'HW 2', dueAt: due(20) })], {
      userState: { ...emptyUser(), done: { 'brightspace:dropbox:2': true } },
    });
    expect(it2!.sourcesDone).toBeFalsy();
  });

  it('a full-credit score makes homework complete', () => {
    const score = { text: '25/25', earned: 25, possible: 25, from: 'Brightspace' };
    const [it1] = run([item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'HW 1', dueAt: due(20) })], {
      completion: { 'brightspace:dropbox:1': { state: 'done', by: 'score', source: 'Brightspace', score, checkedAt: 'x' } },
    });
    expect(it1).toMatchObject({ submitted: true, doneByUser: false, score, doneBy: { by: 'score', source: 'Brightspace' } });
    expect(it1!.notSure).toBeFalsy();
  });

  it("an answer in this sync's snapshot counts before it is folded into the records", () => {
    const [it1] = run([item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'HW 1', dueAt: due(20), submitted: true, submissionKnown: true, score: { text: '100%', from: 'Brightspace' } })]);
    expect(it1).toMatchObject({ submitted: true, doneBy: { by: 'score', source: 'Brightspace' } });
  });

  it('a past-due unknown assignment is notSure; a manual entry is not; a not_done one is not', () => {
    const items = run(
      [
        item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'Unknown', dueAt: due(20) }),
        item({ source: 'brightspace', sourceItemId: 'dropbox:2', sourceCourseId: '42', title: 'Missed', dueAt: due(20), submissionKnown: true }),
      ],
      { manualItems: [{ id: 'manual:1', courseId: 'brightspace:42', title: 'My essay', dueAt: due(20), url: '' }] },
    );
    const by = (t: string) => items.find((i) => i.title === t)!;
    expect(by('Unknown').notSure).toBe(true);
    expect(by('Missed').notSure).toBeFalsy();
    expect(by('My essay').notSure).toBeFalsy();
  });

  it('a Pearson row marked submitted only because it closed is not done', () => {
    const d = buildDashboard(
      input({ snapshots: { brightspace: snap([termCourse('2026-08-20T04:00:00.000Z', '2026-12-20T04:59:00.000Z')]), pearson: snap([{ source: 'pearson', sourceCourseId: 'p', name: 'Pearson MyLab', code: null, url: 'x' }], [item({ source: 'pearson', sourceItemId: '100', sourceCourseId: 'p', title: 'Lesson 1', dueAt: due(20), submitted: true })]) } }),
      now,
      { includeHidden: true },
    );
    const p = d.items.find((i) => i.id === 'pearson:100');
    expect(p?.submitted).toBe(false);
  });

  it('merged items combine their sources', () => {
    const d = buildDashboard(
      input({
        snapshots: {
          brightspace: snap([termCourse('2026-08-20T04:00:00.000Z', '2026-12-20T04:59:00.000Z')], [item({ source: 'brightspace', sourceItemId: 'topic:1', sourceCourseId: '42', title: 'Project 3', dueAt: due(10) })]),
          gradescope: snap([gsCourse('9', 'CS 180', 'CS 18000')], [item({ source: 'gradescope', sourceItemId: '9', sourceCourseId: '9', title: 'Project 3', dueAt: due(10) })]),
        },
        completion: { 'brightspace:topic:1': { state: 'not_done', source: 'Brightspace', checkedAt: 'x' }, 'gradescope:9': { state: 'done', by: 'submitted', source: 'Gradescope', checkedAt: 'x' } },
      }),
      now,
    );
    expect(d.items).toHaveLength(1);
    expect(d.items[0]).toMatchObject({ submitted: false });
  });

  it('a deadline moved into the future leaves Overdue', () => {
    const [it1] = run([item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'HW 1', dueAt: new Date(now.getTime() + 2 * 86_400_000).toISOString() })], {
      completion: { 'brightspace:dropbox:1': { state: 'not_done', source: 'Brightspace', checkedAt: 'x' } },
    });
    expect(it1).toMatchObject({ submitted: false });
    expect(it1!.notSure).toBeFalsy();
  });

  it('un-ticked automatic done work is not done and not "Not sure"', () => {
    const [it1] = run([item({ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '42', title: 'HW 1', dueAt: due(20) })], {
      completion: { 'brightspace:dropbox:1': { state: 'done', by: 'score', source: 'Brightspace', score: { text: '100%', from: 'Brightspace' }, checkedAt: 'x' } },
      userState: { ...emptyUser(), notDone: { 'brightspace:dropbox:1': true } },
    });
    expect(it1).toMatchObject({ submitted: false, doneByUser: false });
    expect(it1!.notSure).toBeFalsy();
  });
});

describe('buildDashboard — class meetings (issue #29)', () => {
  const meeting = (id: string, ou: string, title = 'Lec21'): RawMeeting => ({
    source: 'brightspace', sourceId: `event:${id}`, sourceCourseId: ou, title,
    startAt: '2026-11-05T14:30:00.000Z', endAt: '2026-11-05T15:20:00.000Z', url: `https://purdue.brightspace.com/d2l/le/calendar/${ou}`,
  });
  const withMeetings = (meetings: RawMeeting[], items: RawItem[] = [], userState = emptyUser()) =>
    buildDashboard(input({ snapshots: { brightspace: { ...snap([bsCourse('42', 'CS 18000', 'CS 18000'), bsCourse('43', 'MA 26100', 'MA 26100')], items), meetings } }, userState }), now);

  it('meetings are in Dashboard.meetings and in no item list', () => {
    const d = withMeetings([meeting('9', '42')]);
    expect(d.meetings).toEqual([{ id: 'brightspace:event:9', courseId: 'brightspace:42', title: 'Lec21', startAt: '2026-11-05T14:30:00.000Z', endAt: '2026-11-05T15:20:00.000Z', url: 'https://purdue.brightspace.com/d2l/le/calendar/42' }]);
    expect(d.items.some((i) => i.title === 'Lec21')).toBe(false);
    expect(d.nextDue).toBeNull();
    expect(dueCounts(d.items, now)).toEqual({ within48: 0, week: 0 });
  });

  it('meetings are sorted by start', () => {
    const late = { ...meeting('2', '42', 'Lec22'), startAt: '2026-11-06T14:30:00.000Z', endAt: '2026-11-06T15:20:00.000Z' };
    expect(withMeetings([late, meeting('1', '42')]).meetings.map((m) => m.title)).toEqual(['Lec21', 'Lec22']);
  });

  it('meetings of hidden courses are not in the dashboard', () => {
    const userState = { ...emptyUser(), hidden: { 'brightspace:43': true as const } };
    expect(withMeetings([meeting('1', '42'), meeting('2', '43', 'MA lecture')], [], userState).meetings.map((m) => m.title)).toEqual(['Lec21']);
  });

  it('a store without meetings gives an empty list', () => {
    expect(buildDashboard(input({ snapshots: { brightspace: snap([bsCourse('42', 'CS 18000')]) } }), now).meetings).toEqual([]);
  });
});

describe('buildDashboard — class schedule', () => {
  const EST = 'America/Indiana/Indianapolis';
  const event = (uid: string, summary: string, d: number, h: number, extra: Partial<IcsEvent> = {}): IcsEvent => ({
    uid, summary, start: { wall: { y: 2026, mo: 11, d, h, mi: 30, s: 0 }, tz: EST, allDay: false }, minutes: 50, exdates: [], ...extra,
  });
  const schedule = (events: IcsEvent[]): ClassSchedule => ({ url: 'https://timetable.example.edu/calendar?q=x', events, readAt: now.toISOString() });
  const courses = [bsCourse('42', 'CS 18000', 'CS 18000'), bsCourse('43', 'MA 26100', 'MA 26100')];
  const build = (events: IcsEvent[], p: { meetings?: RawMeeting[]; userState?: UserState } = {}) =>
    buildDashboard(input({ snapshots: { brightspace: { ...snap(courses), meetings: p.meetings ?? [] } }, userState: p.userState ?? emptyUser(), classSchedule: schedule(events) }), now);

  it("shows each class in its course's color, opening the course, with the code taken out of the title", () => {
    const d = build([event('1', 'CS 18000 Lec 001', 5, 9, { location: 'WALC 1055' })]);
    expect(d.meetings).toEqual([
      { id: 'schedule:1:2026-11-05T14:30:00.000Z', courseId: 'brightspace:42', title: 'Lec 001', startAt: '2026-11-05T14:30:00.000Z', endAt: '2026-11-05T15:20:00.000Z', url: 'https://purdue.brightspace.com/d2l/home/42', location: 'WALC 1055' },
    ]);
    expect(d.items).toEqual([]);
  });

  it('leaves out free time the student blocked in the Scheduling Assistant (it has no name)', () => {
    expect(build([event('ft', '', 5, 12)]).meetings).toEqual([]);
  });

  it("matches Purdue's Timetabling names to the course and names each meeting by its kind", () => {
    const d = build([
      event('1', 'MA 26100HDPT 23266-300', 5, 9, { description: 'Recitation\nSmith, Jane' }),
      event('2', 'TDM 10100 32120-LC6*', 5, 13, { description: 'Lecture' }),
    ]);
    expect(d.meetings.map((m) => [m.courseId, m.title, m.instructors])).toEqual([
      ['brightspace:43', 'Recitation', ['Smith, Jane']],
      ['', 'TDM 10100 Lecture', undefined],
    ]);
  });

  it('keeps the instructors', () => {
    expect(build([event('1', 'CS 18000 Lec 001', 5, 9, { instructors: ['Turkstra, Jeffrey'] })]).meetings[0]!.instructors).toEqual(['Turkstra, Jeffrey']);
  });

  it('expands weekly classes', () => {
    const d = build([event('1', 'MA 26100 Rec 012', 2, 13, { rule: { freq: 'WEEKLY', interval: 1, byDay: [1, 3], count: 4 } })]);
    expect(d.meetings.map((m) => m.startAt.slice(0, 10))).toEqual(['2026-11-02', '2026-11-04', '2026-11-09', '2026-11-11']);
    expect(d.meetings.every((m) => m.courseId === 'brightspace:43')).toBe(true);
  });

  it('keeps a class no course matches under its own name, and leaves out classes of hidden courses', () => {
    const userState = { ...emptyUser(), hidden: { 'brightspace:43': true as const } };
    const d = build([event('1', 'EAPS 10000 Lab', 5, 15, { url: 'https://catalog.example.edu/eaps' }), event('2', 'MA 26100 Lec', 5, 11)], { userState });
    expect(d.meetings).toEqual([expect.objectContaining({ courseId: '', title: 'EAPS 10000 Lab', url: 'https://catalog.example.edu/eaps' })]);
  });

  it("drops a Brightspace lecture that is the same class as a scheduled one, and keeps the others", () => {
    const lec = (id: string, ou: string, startAt: string, endAt: string): RawMeeting => ({
      source: 'brightspace', sourceId: `event:${id}`, sourceCourseId: ou, title: `Lec${id}`, startAt, endAt, url: `https://purdue.brightspace.com/d2l/le/calendar/${ou}`,
    });
    const d = build([event('1', 'CS 18000 Lec 001', 5, 9)], {
      meetings: [
        lec('21', '42', '2026-11-05T14:30:00.000Z', '2026-11-05T15:20:00.000Z'), // same class
        lec('22', '42', '2026-11-06T14:30:00.000Z', '2026-11-06T15:20:00.000Z'), // another day
        lec('7', '43', '2026-11-05T14:30:00.000Z', '2026-11-05T15:20:00.000Z'), // another course at the same time
      ],
    });
    expect(d.meetings.map((m) => m.id)).toEqual(['brightspace:event:7', 'schedule:1:2026-11-05T14:30:00.000Z', 'brightspace:event:22']);
  });
});

it('omits old synced recitation and announcement rows while preserving recitation worksheets', () => {
  const rows = [
    item({ source: 'brightspace', sourceCourseId: '42', sourceItemId: 'topic:1', title: 'REC14' }),
    item({ source: 'brightspace', sourceCourseId: '42', sourceItemId: 'event:2', title: 'Announcement: Homework 7 update' }),
    item({ source: 'brightspace', sourceCourseId: '42', sourceItemId: 'topic:3', title: 'Recitation 14 Worksheet' }),
  ];
  const dashboard = buildDashboard(input({ snapshots: { brightspace: snap([bsCourse('42', 'Math', 'MA 26100')], rows) } }), now);
  expect(dashboard.items.map(task => task.title)).toEqual(['Recitation 14 Worksheet']);
});

it('reopens a cached partial WileyPLUS grade, and keeps it when manually completed', () => {
  const key = 'brightspace:topic:15';
  const score = { text: '16.2/50', earned: 16.2, possible: 50, from: 'WileyPLUS' };
  const snapshots = { brightspace: snap([bsCourse('42', 'Physics', 'PHYS 17200')], [
    item({ source: 'brightspace', sourceItemId: 'topic:15', sourceCourseId: '42', title: 'PHYS HW15' }),
  ]) };
  const completion = { [key]: { state: 'done' as const, by: 'score' as const, source: 'WileyPLUS', score, checkedAt: now.toISOString() } };
  expect(buildDashboard(input({ snapshots, completion }), now).items[0])
    .toMatchObject({ submitted: false, doneByUser: false });
  expect(buildDashboard(input({ snapshots, completion, userState: { ...emptyUser(), done: { [key]: true } } }), now).items[0])
    .toMatchObject({ submitted: false, doneByUser: true, score });
});

it.each(['assignment', 'event'] as const)('keeps 19.4/50 Physics homework pending when Brightspace supplies it as %s', (type) => {
  const key = `brightspace:${type === 'event' ? 'event' : 'topic'}:15`;
  const score = { text: '19.4/50', earned: 19.4, possible: 50, from: 'WileyPLUS' };
  const snapshots = { brightspace: snap([bsCourse('42', 'Physics', 'PHYS 17200')], [
    item({ source: 'brightspace', sourceItemId: key.slice('brightspace:'.length), sourceCourseId: '42', title: 'PHYS 172H - HW15', type }),
  ]) };
  const completion = { [key]: { state: 'done' as const, by: 'score' as const, source: 'WileyPLUS', score, checkedAt: now.toISOString() } };
  const dashboard = buildDashboard(input({ snapshots, completion }), now);
  expect(dashboard.items[0]).toMatchObject({ submitted: false, doneByUser: false });
  expect(dashboard.items[0]?.score).toEqual(score);
  expect(dueCounts(dashboard.items, now).week).toBe(1);
  expect(buildDashboard(input({ snapshots, completion, userState: { ...emptyUser(), done: { [key]: true } } }), now).items[0])
    .toMatchObject({ submitted: false, doneByUser: true, score });
});

it('reopens calendar homework when its latest score falls from full credit to zero', () => {
  const key = 'brightspace:event:15';
  const score = { text: '0/50', earned: 0, possible: 50, from: 'WileyPLUS' };
  const snapshots = { brightspace: snap([bsCourse('42', 'Physics', 'PHYS 17200')], [
    item({ source: 'brightspace', sourceItemId: 'event:15', sourceCourseId: '42', title: 'PHYS 172H - HW15', type: 'event', score }),
  ]) };
  const completion = { [key]: { state: 'done' as const, by: 'score' as const, source: 'WileyPLUS', score: { ...score, text: '50/50', earned: 50 }, checkedAt: now.toISOString() } };
  expect(buildDashboard(input({ snapshots, completion }), now).items[0])
    .toMatchObject({ submitted: false, doneByUser: false });
});
