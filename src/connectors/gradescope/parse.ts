import { extractCourseCode, normalizeTitle } from '../../core/courseCode';
import { formatPoints } from '../../core/scoreText';
import type { RawCourse, RawItem, Score } from '../../core/types';

export const GS_BASE = 'https://www.gradescope.com';

/** The page loaded but did not have the structure we expect (Gradescope may have changed its design). */
export class GradescopeParseError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'GradescopeParseError';
  }
}

/** Sync in pages and tests (DOMParser available); async when proxied to the offscreen document. */
export interface GradescopeParser {
  home(html: string): RawCourse[] | Promise<RawCourse[]>;
  course(html: string, courseId: string): RawItem[] | Promise<RawItem[]>;
}

// ---------- helpers ----------

/** Cached, pure: identical input → identical output. Cheap map; bounded by HTML size. */
const textCache = new WeakMap<Node, string>();

const text = (el: Element | null | undefined): string => {
  if (!el) return '';
  const hit = textCache.get(el);
  if (hit !== undefined) return hit;
  const out = el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  textCache.set(el, out);
  return out;
};

/** "2026-11-04 23:59:00 -0500" → ISO string in UTC. */
export function parseGsDate(value: string | null): string | null {
  const m = value?.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s*([+-]\d{2}):?(\d{2})$/);
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}${m[3]}:${m[4]}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

// Hoisted selector — avoids re-compiling the selector string per iteration.
const HEADING_SEL = 'h1, h2, .pageHeading';
const INSTRUCTOR_RE = /instructor/i;

function home(html: string): RawCourse[] {
  const doc = parse(html);
  // for…of over NodeList avoids the array allocation
  let studentList: Element | undefined;
  for (const list of doc.querySelectorAll('.courseList')) {
    let prev = list.previousElementSibling;
    while (prev && !prev.matches(HEADING_SEL)) prev = prev.previousElementSibling;
    if (prev && !INSTRUCTOR_RE.test(text(prev))) {
      studentList = list;
      break; // first match wins — matches original `.find`
    }
    // If we hit a list with no heading at all, treat as student (original behavior)
    if (!prev) {
      studentList = list;
      break;
    }
  }
  if (studentList === undefined && doc.querySelector('.courseList') === null) {
    throw new GradescopeParseError('account page has no .courseList');
  }
  if (!studentList) return [];

  const firstTerm = studentList.querySelector('.courseList--coursesForTerm');
  const scope = firstTerm ?? studentList;
  const courses: RawCourse[] = [];
  for (const a of scope.querySelectorAll('a.courseBox')) {
    const href = a.getAttribute('href');
    if (!href) continue;
    const idMatch = href.match(/^\/courses\/(\d+)/);
    if (!idMatch) continue;
    const id = idMatch[1];
    const short = text(a.querySelector('.courseBox--shortname'));
    const long = text(a.querySelector('.courseBox--name'));
    courses.push({
      source: 'gradescope',
      sourceCourseId: id,
      name: [short, long].filter(Boolean).join(' '),
      code: extractCourseCode(short) ?? extractCourseCode(long),
      url: `${GS_BASE}/courses/${id}`,
    });
  }
  return courses;
}

// Hoisted regexes
const SCORE_RE = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/;
const LATE_RE = /^\s*late/i;
const SUBMITTED_RE = /submitted/i;
const NO_SUB_RE = /no submission/i;
const ASSIGNMENT_ID_RE = /\/assignments\/(\d+)/;

function course(html: string, courseId: string): RawItem[] {
  const doc = parse(html);
  const table = doc.querySelector('#assignments-student-table');
  if (!table) throw new GradescopeParseError(`course ${courseId} has no #assignments-student-table`);

  const items: RawItem[] = [];
  const courseUrl = `${GS_BASE}/courses/${courseId}`;

  for (const row of table.querySelectorAll('tbody tr')) {
    const head = row.querySelector('th');
    const title = text(head);
    if (!title) continue;

    // --- URL / assignment id ---
    const link = head?.querySelector('a[href]');
    const href = link?.getAttribute('href') ?? null;
    let assignmentId: string | null = null;
    if (href) {
      const m = href.match(ASSIGNMENT_ID_RE);
      if (m) assignmentId = m[1];
    }
    if (!assignmentId) {
      const dataId = head?.querySelector('[data-assignment-id]')?.getAttribute('data-assignment-id');
      if (dataId) assignmentId = dataId;
    }
    const url = href
      ? new URL(href, GS_BASE).href
      : assignmentId
        ? `${courseUrl}/assignments/${assignmentId}`
        : courseUrl;

    // --- due date: first non-late <time.submissionTimeChart--dueDate> ---
    let dueAt: string | null = null;
    for (const t of row.querySelectorAll('time.submissionTimeChart--dueDate')) {
      if (!LATE_RE.test(t.textContent ?? '')) {
        dueAt = parseGsDate(t.getAttribute('datetime'));
        break;
      }
    }

    // --- status: computed ONCE, reused ---
    const status = row.querySelector('.submissionStatus');
    const statusText = status ? text(status) : ''; // one normalization pass
    const scoreEl = status?.querySelector('.submissionStatus--score');
    const scoreText = scoreEl ? text(scoreEl) : '';
    const sm = scoreText ? SCORE_RE.exec(scoreText) : null;
    const earned = sm ? Number(sm[1]) : NaN;
    const possible = sm ? Number(sm[2]) : NaN;

    let score: Score | undefined;
    if (Number.isFinite(earned) && Number.isFinite(possible) && possible > 0) {
      score = {
        text: formatPoints(earned, possible),
        earned,
        possible,
        from: 'Gradescope',
        evidence: scoreText.slice(0, 120),
      };
    }

    const scored = scoreEl !== null && earned !== 0;
    const hasSubmitted = scored || SUBMITTED_RE.test(statusText);
    const hasNoSub = NO_SUB_RE.test(statusText);
    const answered = scored || hasSubmitted || hasNoSub;

    items.push({
      source: 'gradescope',
      sourceItemId: assignmentId ?? `title:${normalizeTitle(title)}`,
      sourceCourseId: courseId,
      title,
      type: 'assignment',
      dueAt,
      url,
      submitted: hasSubmitted && !hasNoSub,
      ...(answered ? { submissionKnown: true as const } : {}),
      ...(score ? { score } : {}),
    });
  }
  return items;
}

export const domGradescopeParser = { home, course } satisfies GradescopeParser;
