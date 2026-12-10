import type { Dashboard } from './dashboard';
import { courseGrade, cumulativeGpa, remainingByCategory, semesterGpa, type CourseGrade, type Gpa } from './grades';
import type { Course, RawCourse, StoreShape } from './types';

/** Credits a course gets in the one-time setup before the student corrects them. */
export const DEFAULT_CREDITS = 3;

/** One course on the Grades tab. */
export interface CourseGradeLine {
  course: Course;
  /** The Brightspace course (org unit) id: the key of everything the student set for it. */
  ou: string;
  grade: CourseGrade;
  /** Credit hours the student set; null until set. */
  credits: number | null;
}
export interface GradesOverview {
  courses: CourseGradeLine[];
  semester: Gpa;
  cumulative: number | null;
  /** Some course has no credits yet: the setup is shown and no GPA is worked out until it is saved. */
  needsCredits: boolean;
  /** Any course has a grade from any source. */
  anyGrade: boolean;
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : Number.NaN);

/**
 * The semester's courses: shown Brightspace courses whose term includes today (a course without term dates counts);
 * if none does, the ones of the most recently started term. Gradescope-only courses have no gradebook and are left out.
 */
export function semesterCourses(dashboard: Dashboard, store: StoreShape, now: Date): { course: Course; ou: string }[] {
  const raw = new Map<string, RawCourse>((store.snapshots.brightspace?.courses ?? []).map((c) => [c.sourceCourseId, c]));
  const shown = dashboard.courses
    .filter((c) => c.isCourse && !c.hidden && c.sources.brightspace)
    .map((course) => ({ course, ou: course.sources.brightspace!, raw: raw.get(course.sources.brightspace!) }));
  const t = now.getTime();
  const current = shown.filter(({ raw: r }) => {
    const start = time(r?.start);
    const end = time(r?.end);
    return !(start > t) && !(end < t);
  });
  if (current.length > 0) return current.map(({ course, ou }) => ({ course, ou }));
  const latest = Math.max(...shown.map(({ raw: r }) => time(r?.start)).filter((n) => !Number.isNaN(n)));
  return shown.filter(({ raw: r }) => time(r?.start) === latest).map(({ course, ou }) => ({ course, ou }));
}

/** Each semester course's current grade, and the semester and cumulative GPA. Every number is an estimate. */
export function gradesOverview(dashboard: Dashboard, store: StoreShape, now: Date): GradesOverview {
  const { grades } = store;
  const books = store.snapshots.brightspace?.gradebooks ?? {};
  const courses = semesterCourses(dashboard, store, now).map(({ course, ou }): CourseGradeLine => {
    const book = books[ou];
    const override = grades.overrides[ou];
    const items = dashboard.items.filter((i) => i.courseId === course.id);
    const grade = courseGrade(book, override, remainingByCategory({ book, items, override }));
    const credits = grades.credits[ou];
    return { course, ou, grade, credits: typeof credits === 'number' ? credits : null };
  });
  const needsCredits = courses.some((c) => c.credits === null);
  const semester = semesterGpa(needsCredits ? [] : courses.map((c) => ({ credits: c.credits!, letter: c.grade.letter })));
  return {
    courses,
    semester,
    cumulative: needsCredits ? null : cumulativeGpa(grades.prior ?? null, semester),
    needsCredits,
    anyGrade: courses.some((c) => c.grade.source !== 'none'),
  };
}
