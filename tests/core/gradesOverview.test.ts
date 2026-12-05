import { describe, it, expect } from 'vitest';
import { migrate } from '../../src/storage/store';
import { gradesOverview, semesterCourses } from '../../src/core/gradesOverview';
import type { CourseGradebook, GradeRow } from '../../src/core/grades';
import type { RawCourse, StoreShape } from '../../src/core/types';
import { course, dash, item } from '../ui/fixtures';

const NOW = new Date('2026-11-04T12:00:00-05:00');
const raw = (ou: string, start: string | null, end: string | null): RawCourse => ({ source: 'brightspace', sourceCourseId: ou, name: ou, code: null, url: 'u', start, end });
const row = (id: string, name: string, earned: number | null, possible: number): GradeRow => ({ id, name, isCategory: false, earned, possible, weightedEarned: null, weightedPossible: null, weight: null });
const book = (...rows: GradeRow[]): CourseGradebook => ({ rows, final: null });
const FALL = ['2026-08-24T00:00:00Z', '2026-12-19T00:00:00Z'] as const;

function store(p: { courses: RawCourse[]; gradebooks?: Record<string, CourseGradebook>; grades?: unknown }): StoreShape {
  const s = migrate({ grades: p.grades });
  s.snapshots.brightspace = { syncedAt: 'x', courses: p.courses, items: [], links: [], partial: [], ...(p.gradebooks && { gradebooks: p.gradebooks }) };
  return s;
}

describe('semesterCourses', () => {
  const cs = course('brightspace:1', 'CS 18000', { sources: { brightspace: '1' } });
  const ma = course('brightspace:2', 'MA 26100', { sources: { brightspace: '2' } });
  const old = course('brightspace:3', 'ENGL 10600', { sources: { brightspace: '3' } });
  const gs = course('gradescope:9', 'CS 18000 GS', { sources: { gradescope: '9' } });
  const hidden = course('brightspace:4', 'HIDDEN', { sources: { brightspace: '4' }, hidden: true });
  const orientation = course('brightspace:5', 'Orientation', { sources: { brightspace: '5' }, isCourse: false });

  it('keeps shown Brightspace courses whose term includes today, or without dates', () => {
    const s = store({ courses: [raw('1', ...FALL), raw('2', null, null), raw('3', '2026-01-10T00:00:00Z', '2026-05-01T00:00:00Z'), raw('4', ...FALL), raw('5', ...FALL)] });
    const d = dash({ courses: [cs, ma, old, gs, hidden, orientation] });
    expect(semesterCourses(d, s, NOW).map((c) => c.ou)).toEqual(['1', '2']);
  });

  it('falls back to the most recently started term when none includes today', () => {
    const s = store({ courses: [raw('1', '2026-08-24T00:00:00Z', '2026-10-01T00:00:00Z'), raw('3', '2026-01-10T00:00:00Z', '2026-05-01T00:00:00Z')] });
    expect(semesterCourses(dash({ courses: [cs, old] }), s, NOW).map((c) => c.ou)).toEqual(['1']);
  });
});

describe('gradesOverview', () => {
  const cs = course('brightspace:1', 'CS 18000', { sources: { brightspace: '1' } });
  const ma = course('brightspace:2', 'MA 26100', { sources: { brightspace: '2' } });
  const d = dash({ courses: [cs, ma], items: [item('i1', 'brightspace:1', 'Exam 2', '2026-11-20T19:00:00-05:00')] });
  const gradebooks = { '1': book(row('a', 'HW 1', 18, 20), row('b', 'Exam 2', null, 100)) };

  it('gives each course its grade and asks for credits before any GPA', () => {
    const o = gradesOverview(d, store({ courses: [raw('1', ...FALL), raw('2', ...FALL)], gradebooks }), NOW);
    expect(o.courses.map((c) => [c.ou, c.grade.source, c.grade.percent, c.grade.letter, c.credits])).toEqual([
      ['1', 'points', 90, 'A-', null],
      ['2', 'none', null, null, null],
    ]);
    expect(o.needsCredits).toBe(true);
    expect(o.semester.gpa).toBeNull();
    expect(o.cumulative).toBeNull();
    expect(o.anyGrade).toBe(true);
  });

  it('works out the semester and cumulative GPA once credits are set; a manual % wins', () => {
    const s = store({
      courses: [raw('1', ...FALL), raw('2', ...FALL)],
      gradebooks,
      grades: { credits: { '1': 4, '2': 3 }, prior: { gpa: 3.5, credits: 30, from: 'typed', at: 'x' }, overrides: { '2': { percent: 84 } } },
    });
    const o = gradesOverview(d, s, NOW);
    expect(o.courses.map((c) => [c.grade.source, c.grade.letter])).toEqual([['points', 'A-'], ['manual', 'B']]);
    expect(o.needsCredits).toBe(false);
    expect(o.semester.gpa).toBeCloseTo((4 * 3.7 + 3 * 3) / 7);
    expect(o.cumulative).toBeCloseTo((3.5 * 30 + 4 * 3.7 + 3 * 3) / 37);
  });

  it('leaves a 0-credit course out of GPA and has no grades for an old snapshot', () => {
    const s = store({ courses: [raw('1', ...FALL)], grades: { credits: { '1': 0 } } });
    const o = gradesOverview(dash({ courses: [cs] }), s, NOW);
    expect(o.anyGrade).toBe(false);
    expect(o.semester.gpa).toBeNull();
  });
});
