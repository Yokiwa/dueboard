import { extractCourseCode } from '../core/courseCode';
import type { ClassSchedule, Course, Meeting } from '../core/types';
import { expand } from './ics';

/** "PHYS 17200HDPT 26979-H01", "CS 18000 Lec 001": subject and number at the start, any letters stuck to the number. */
const LEADING_CODE = /^\s*([A-Za-z]{2,5})\s?(\d{5}|\d{3})(?!\d)[A-Za-z]*\*?[\s\-:·]*/;

/** The course code a schedule entry starts with ("PHYS 17200"), as DueBoard writes course codes. */
export function scheduleCode(summary: string): string | null {
  const m = LEADING_CODE.exec(summary);
  return m ? extractCourseCode(`${m[1]} ${m[2]}`) : null;
}

/** The kind of class from a UniTime description's first line ("Lecture", "Recitation", "Laboratory"), if it is one. */
function kindOf(description: string | undefined): string | null {
  const first = description?.split('\n')[0]?.trim() ?? '';
  return /^[A-Za-z][A-Za-z &/-]{1,29}$/.test(first) ? first : null;
}

/**
 * The class schedule's meetings, for the calendar. Each class is matched to the student's course by its course code
 * ("PHYS 17200HDPT 26979-H01" → PHYS 17200): it then takes the course's color and opens the course, and is left out
 * when the course is hidden. It is named by its kind ("Recitation") when the schedule gives one. A class no course
 * matches is still shown, under its course code.
 */
export function scheduleMeetings(schedule: ClassSchedule | undefined, courses: Course[]): Meeting[] {
  if (!schedule) return [];
  const byCode = new Map<string, Course>();
  // Brightspace courses first: they have the course home to open.
  for (const c of [...courses].sort((a, b) => Number(!a.sources.brightspace) - Number(!b.sources.brightspace))) {
    if (c.isCourse && !byCode.has(c.code)) byCode.set(c.code, c);
  }
  const out: Meeting[] = [];
  for (const o of expand(schedule.events)) {
    // Free time the student blocked in the Scheduling Assistant comes without a name: not a class.
    if (!o.summary) continue;
    const code = scheduleCode(o.summary);
    const course = code ? byCode.get(code) : undefined;
    if (course?.hidden) continue;
    const kind = kindOf(o.description);
    const rest = o.summary.replace(LEADING_CODE, '').trim();
    const title = course ? (kind ?? (rest || o.summary)) : code ? `${code} ${kind ?? rest}`.trim() : o.summary;
    const m: Meeting = {
      id: `schedule:${o.uid || o.summary}:${o.startAt}`,
      courseId: course?.id ?? '',
      title,
      startAt: o.startAt,
      endAt: o.endAt,
      url: course?.url ?? o.url ?? '',
    };
    if (o.location) m.location = o.location;
    // Instructors: the organizer and attendees, else the description's lines after the kind.
    const instructors = o.instructors ?? (kind ? o.description!.split('\n').slice(1).map((l) => l.trim()).filter(Boolean) : []);
    if (instructors.length) m.instructors = instructors;
    out.push(m);
  }
  return out;
}

const overlaps = (a: Meeting, b: Meeting) => Date.parse(a.startAt) < Date.parse(b.endAt) && Date.parse(b.startAt) < Date.parse(a.endAt);

/**
 * Brightspace calendar meetings and class schedule meetings together. A course's Brightspace meeting that overlaps
 * a scheduled meeting of the same course is the same class ("Lec21" posted by the instructor): only the schedule's
 * is kept, so the class shows once.
 */
export function mergeMeetings(brightspace: Meeting[], schedule: Meeting[]): Meeting[] {
  const kept = brightspace.filter((b) => !schedule.some((s) => s.courseId && s.courseId === b.courseId && overlaps(s, b)));
  return [...kept, ...schedule].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt) || a.id.localeCompare(b.id));
}
