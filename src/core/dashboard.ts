import { foldSnapshots, itemState, termStart as courseStart } from './completion';
import { platformById } from './platformRegistry';
import { findDueMatches } from './dueText';
import { extractCourseCode, isNonHomeworkTitle, normalizeTitle, stripDueSuffix } from './courseCode';
import { BS_BASE, classifyLink } from './links';
import { mergeMeetings, scheduleMeetings } from '../schedule/meetings';
import type {
  Course,
  CourseLink,
  Item,
  ItemType,
  ManualItem,
  Meeting,
  RawCourse,
  RawItem,
  SourceId,
  StoreShape,
  UserState,
} from './types';

export const PALETTE = ['#2563EB', '#EA580C', '#059669', '#7C3AED', '#0891B2', '#CA8A04', '#DB2777', '#4F46E5'];
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MERGE_MS = 60 * 60 * 1000;
const TYPE_RANK: Record<ItemType, number> = { assignment: 4, quiz: 3, exam: 2, event: 1, manual: 0 };

export interface DashboardInput {
  snapshots: StoreShape['snapshots'];
  manualItems: ManualItem[];
  manualLinks: CourseLink[];
  userState: UserState;
  /** Due dates read on platform pages (visits, or pages the student opened). */
  captured?: StoreShape['captured'];
  /** Whether each item was handed in, as learned over syncs (1.5.0). */
  completion?: StoreShape['completion'];
  /** The student's class schedule (calendar only). */
  classSchedule?: StoreShape['classSchedule'];
}
export interface Dashboard {
  courses: Course[];
  items: Item[];
  links: CourseLink[];
  nextDue: Item | null;
  /** Class meetings of visible courses, by start: for the calendar only. */
  meetings: Meeting[];
}

const courseId = (source: SourceId, id: string) => `${source}:${id}`;
const dueMs = (i: { dueAt: string | null }) => (i.dueAt ? Date.parse(i.dueAt) : Number.POSITIVE_INFINITY);

function buildCourses(input: DashboardInput) {
  const { snapshots, userState } = input;
  const byId = new Map<string, Course>();
  /** "<source>:<sourceCourseId>" → Course.id it was folded into */
  const alias = new Map<string, string>();
  /** Course.id → that course's page on Gradescope */
  const gsUrl = new Map<string, string>();
  const codeOf = (c: RawCourse) => c.code ?? extractCourseCode(c.name);

  // Lecture + recitation offerings share a course code: one card, keyed by the LEC offering when there is one.
  const bsCourses = [...(snapshots.brightspace?.courses ?? [])].sort(
    (a, b) => Number(/\bLEC\b/.test(b.name)) - Number(/\bLEC\b/.test(a.name)),
  );
  const primaryByCode = new Map<string, string>();
  for (const c of bsCourses) {
    const id = courseId('brightspace', c.sourceCourseId);
    const code = codeOf(c);
    const primary = code ? primaryByCode.get(code) : undefined;
    if (primary) {
      alias.set(id, primary);
      byId.get(primary)!.partial ||= snapshots.brightspace?.partial.includes(c.sourceCourseId) ?? false;
      continue;
    }
    if (code) primaryByCode.set(code, id);
    const partial = snapshots.brightspace?.partial.includes(c.sourceCourseId) ?? false;
    byId.set(id, { id, code: codeOf(c) ?? c.name, name: c.name, sources: { brightspace: c.sourceCourseId }, color: '', hidden: false, url: c.url, partial, isCourse: codeOf(c) !== null });
    alias.set(id, id);
  }
  for (const c of snapshots.gradescope?.courses ?? []) {
    const key = courseId('gradescope', c.sourceCourseId);
    const code = codeOf(c);
    const forced = userState.merges[key];
    const target =
      (forced && byId.get(forced)) ||
      (code ? [...byId.values()].find((b) => b.sources.brightspace && b.code === code) : undefined);
    const partial = snapshots.gradescope?.partial.includes(c.sourceCourseId) ?? false;
    if (target) {
      target.sources.gradescope = c.sourceCourseId;
      target.partial ||= partial;
      alias.set(key, target.id);
      gsUrl.set(target.id, c.url);
    } else {
      gsUrl.set(key, c.url);
      byId.set(key, { id: key, code: code ?? c.name, name: c.name, sources: { gradescope: c.sourceCourseId }, color: '', hidden: false, url: c.url, partial, isCourse: true }); // every Gradescope course is a class
      alias.set(key, key);
    }
  }

  // MyLab reports only the active course. Count distinct Brightspace cards, not individual
  // links (a lecture and its recitation can both link to the same MyLab course).
  const pearsonLaunch = new Map<string, string>();
  for (const l of snapshots.brightspace?.links ?? []) {
    if (classifyLink(l.title, l.url)?.label !== 'Pearson') continue;
    const source = courseId('brightspace', l.sourceCourseId);
    const cid = alias.get(source) ?? source;
    const url = new URL(l.url, BS_BASE);
    const previous = pearsonLaunch.get(cid);
    if (!previous || (new URL(previous).origin !== BS_BASE && url.origin === BS_BASE)) pearsonLaunch.set(cid, url.href);
  }
  for (const c of snapshots.pearson?.courses ?? []) {
    const key = courseId('pearson', c.sourceCourseId);
    // The parser uses "mylab" when it cannot identify the class. It must not inherit another session's choice.
    const choice = c.sourceCourseId === 'mylab' ? undefined : userState.merges[key];
    const automatic = pearsonLaunch.size === 1 && snapshots.pearson?.courses.length === 1;
    const targetId = choice ? alias.get(choice) : automatic ? pearsonLaunch.keys().next().value : undefined;
    const target = targetId && pearsonLaunch.has(targetId) ? byId.get(targetId) : undefined;
    if (target) {
      target.sources.pearson = c.sourceCourseId;
      alias.set(key, target.id);
    } else {
      byId.set(key, { id: key, code: 'Pearson MyLab', name: c.name, sources: { pearson: c.sourceCourseId }, color: '', hidden: false, url: c.url, partial: false, isCourse: true });
      alias.set(key, key);
    }
  }

  // Settings saved under an id that has since been folded into another course still apply to it.
  const keysOf = (id: string) => [id, ...[...alias].filter(([from, to]) => to === id && from !== id).map(([from]) => from)];
  const stable = [...byId.values()].sort((a, b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id));
  stable.forEach((c, i) => {
    const keys = keysOf(c.id);
    c.color = keys.map((k) => userState.colors[k]).find(Boolean) ?? PALETTE[i % PALETTE.length]!;
    const shown = keys.some((k) => userState.shown?.[k]);
    c.hidden = keys.some((k) => userState.hidden[k]) || (!c.isCourse && !shown);
  });
  return { all: byId, alias, gsUrl, pearsonLaunch };
}

function titlesMatch(a: string, b: string): boolean {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (na === nb) return true;
  return Math.min(na.length, nb.length) >= 4 && (na.includes(nb) || nb.includes(na));
}

const isCalendarOnly = (i: Item) => i.sourceKeys.every((k) => k.startsWith('brightspace:event:'));

/** A kind of graded work and its number: "HW14_due…", "HW 14 due…" and "Homework 14" all name homework 14. */
const NUMBERED_WORK = /\b(hw|homework|assignments?|problem\s*sets?|psets?|labs?|quiz(?:zes)?|projects?|worksheets?|exercises?)\s*[-#:]?\s*(\d+)/i;
const KINDS: [RegExp, string][] = [
  [/^(hw|homework)$/, 'homework'],
  [/^assignments?$/, 'assignment'],
  [/^(problemsets?|psets?)$/, 'problem set'],
  [/^labs?$/, 'lab'],
  [/^quiz(zes)?$/, 'quiz'],
  [/^projects?$/, 'project'],
  [/^worksheets?$/, 'worksheet'],
  [/^exercises?$/, 'exercise'],
];
/** A calendar entry and an assignment for the same numbered work may be dated this far apart (typed by hand). */
const NUMBERED_MERGE_MS = 3 * 24 * 60 * 60 * 1000;

/** "homework 14" for "HW14_due_SAT_Dec_4 (5.3-5.4)", or null when the title names no numbered work. */
function workNumber(title: string): string | null {
  const m = NUMBERED_WORK.exec(title.replace(/_/g, ' '));
  if (!m) return null;
  const word = m[1]!.toLowerCase().replace(/\s+/g, '');
  const kind = KINDS.find(([re]) => re.test(word))?.[1];
  return kind ? `${kind} ${Number(m[2])}` : null;
}

/** Numbered work that exactly one item of its course (not counting calendar entries) carries, as "<course>|<work>". */
function uniqueNumberedWork(items: Item[]): Set<string> {
  const count = new Map<string, number>();
  for (const i of items) {
    const n = isCalendarOnly(i) ? null : workNumber(i.title);
    if (n) count.set(`${i.courseId}|${n}`, (count.get(`${i.courseId}|${n}`) ?? 0) + 1);
  }
  return new Set([...count].filter(([, c]) => c === 1).map(([k]) => k));
}

/**
 * An instructor's calendar entry for numbered work ("HW 14 due Sat. Dec. 5") is the assignment it names
 * ("HW14_due_SAT_Dec_4 (5.3-5.4)"), however differently worded or dated by up to three days, when exactly one
 * assignment of the course carries that number.
 */
function calendarEntryFor(a: Item, b: Item, unique: Set<string>): boolean {
  if (isCalendarOnly(a) === isCalendarOnly(b)) return false;
  const n = workNumber(a.title);
  if (!n || n !== workNumber(b.title) || !unique.has(`${a.courseId}|${n}`)) return false;
  return !a.dueAt || !b.dueAt || datesMeet(a, b, NUMBERED_MERGE_MS);
}

/**
 * Whether two dated items fall within `slackMs` of each other. An all-day calendar event over several days counts as
 * due on any of its days (dueAt to lastDueAt).
 */
function datesMeet(a: Item, b: Item, slackMs: number): boolean {
  const end = (i: Item) => (i.lastDueAt ? Date.parse(i.lastDueAt) : dueMs(i));
  return dueMs(a) <= end(b) + slackMs && dueMs(b) <= end(a) + slackMs;
}

function isSameWork(a: Item, b: Item, unique: Set<string>): boolean {
  if (a.courseId !== b.courseId) return false;
  if (calendarEntryFor(a, b, unique)) return true;
  // Two items from the same platform are different work (e.g. "Homework 3" vs "Homework 3 - Programming"),
  // except a Brightspace calendar event shadowing a real assignment/quiz.
  if (a.sources.some((s) => b.sources.includes(s)) && isCalendarOnly(a) === isCalendarOnly(b)) return false;
  if (a.dueAt && b.dueAt) return titlesMatch(a.title, b.title) && datesMeet(a, b, MERGE_MS);
  // One dated, one not (e.g. a content topic and its calendar event): only an exact title match counts.
  return normalizeTitle(a.title) === normalizeTitle(b.title);
}

function mergeInto(target: Item, incoming: Item): void {
  const incomingWins =
    incoming.sources.includes('gradescope') ||
    (!target.sources.includes('gradescope') && TYPE_RANK[incoming.type] > TYPE_RANK[target.type]);
  if (incomingWins) {
    target.url = incoming.url;
    if (incoming.dueAt) takeDate(target, incoming);
  } else if (!target.dueAt) {
    takeDate(target, incoming);
  }
  if (TYPE_RANK[incoming.type] > TYPE_RANK[target.type]) target.type = incoming.type;
  target.launchUrl ??= incoming.launchUrl;
  if (incoming.nativeLaunch) target.nativeLaunch = true;
  const t1 = stripDueSuffix(target.title);
  const t2 = stripDueSuffix(incoming.title);
  target.title = t2.length > t1.length ? t2 : t1;
  target.sources = [...new Set([...target.sources, ...incoming.sources])];
  target.sourceKeys = [...new Set([...target.sourceKeys, ...incoming.sourceKeys])].sort();
  target.submitted ||= incoming.submitted;
}

/** The incoming item's date, with its range of days when it has one. */
function takeDate(target: Item, incoming: Item): void {
  target.dueAt = incoming.dueAt;
  if (incoming.lastDueAt) target.lastDueAt = incoming.lastDueAt;
  else delete target.lastDueAt;
}

function fromRaw(r: RawItem, cid: string): Item {
  const key = `${r.source}:${r.sourceItemId}`;
  return {
    id: key,
    courseId: cid,
    title: r.title,
    type: r.type,
    dueAt: r.dueAt,
    ...(r.lastDueAt ? { lastDueAt: r.lastDueAt } : {}),
    url: r.url,
    ...(r.launchUrl && { launchUrl: r.launchUrl }),
    ...(r.nativeLaunch && { nativeLaunch: true }),
    sources: [r.source],
    sourceKeys: [key],
    submitted: r.submitted,
    doneByUser: false,
  };
}

function buildLinks(input: DashboardInput, courses: Course[], alias: Map<string, string>, gsUrl: Map<string, string>): CourseLink[] {
  const perCourse = new Map<string, CourseLink[]>(courses.map((c) => [c.id, []]));
  const add = (l: CourseLink) => {
    const list = perCourse.get(l.courseId);
    if (!list) return;
    const dup = list.some((x) => x.url === l.url || (l.category !== 'website' && x.category !== 'website' && x.label === l.label));
    if (!dup) list.push(l);
  };
  // A Gradescope launch in the course's Brightspace content beats the direct gradescope.com page: it signs the student in.
  const gsLaunch = new Map<string, string>();
  for (const r of input.snapshots.brightspace?.links ?? []) {
    const cid = alias.get(courseId('brightspace', r.sourceCourseId));
    const url = new URL(r.url, BS_BASE);
    if (cid && !gsLaunch.has(cid) && url.origin === BS_BASE && classifyLink(r.title, r.url)?.label === 'Gradescope') {
      gsLaunch.set(cid, url.href);
    }
  }
  for (const c of courses) {
    if (c.sources.brightspace) add({ courseId: c.id, label: 'Brightspace', url: c.url, category: 'lms', source: 'brightspace' });
    const gs = gsLaunch.get(c.id) ?? gsUrl.get(c.id);
    if (gs) add({ courseId: c.id, label: 'Gradescope', url: gs, category: 'homework', source: 'brightspace' });
  }
  for (const r of input.snapshots.brightspace?.links ?? []) {
    const cid = alias.get(courseId('brightspace', r.sourceCourseId));
    const kind = classifyLink(r.title, r.url);
    if (cid && kind) add({ courseId: cid, label: kind.label, url: new URL(r.url, BS_BASE).href, category: kind.category, source: 'brightspace' });
  }
  for (const l of input.manualLinks) add({ ...l, courseId: alias.get(l.courseId) ?? l.courseId });
  return courses.flatMap((c) => perCourse.get(c.id) ?? []);
}

/** Use the same grouping for Settings and session renewal as the assignment cards. */
export function pearsonCourseOptions(input: DashboardInput) {
  const { alias, pearsonLaunch, all } = buildCourses(input);
  const choices = [...all.values()].filter(c => pearsonLaunch.has(c.id));
  const courses = input.snapshots.pearson?.courses ?? [];
  // Before the first MyLab sync, a single launch can establish the session.
  const id = courses.length === 1 ? alias.get(courseId('pearson', courses[0]!.sourceCourseId))
    : !courses.length && pearsonLaunch.size === 1 ? pearsonLaunch.keys().next().value : undefined;
  return { choices, launch: id ? pearsonLaunch.get(id) : undefined };
}

/** Instructors sometimes write the deadline into the title: "HW11 (10.3, 12.1)_due_Nov 11". Only with "due". */
export function titleDue(title: string, now: Date) {
  return findDueMatches(title.replace(/_/g, ' '), now).find((x) => x.label === 'due');
}

function fillFromTitle(m: Item, now: Date): void {
  const match = titleDue(m.title, now);
  if (!match) return;
  m.dueAt = match.dueAt;
  m.dueFrom = 'title';
  if (!match.hasTime) m.dueDateOnly = true;
}

/**
 * An undated item takes a date read on a platform page: first the one stored for one of its own source keys (a
 * visit), then one stored under its title (a page the student opened). Items with any other date keep it.
 */
function fillFromCaptured(m: Item, captured: StoreShape['captured'] | undefined, uniqueTitle: boolean): void {
  if (!captured) return;
  const own = m.sourceKeys.map((k) => captured[k]).filter((x) => x !== undefined);
  const byTitle = captured[`title:${normalizeTitle(m.title)}`];
  // A newer opened page can repair an empty visit only when its title identifies this work uniquely, including
  // hidden courses. Existing keyed dates stay authoritative, and another platform's page cannot repair this one.
  const repair = uniqueTitle && byTitle?.via === 'opened' &&
    Date.parse(byTitle.checkedAt) >= Math.max(0, ...own.map(c => Date.parse(c.checkedAt) || 0)) &&
    own.every(c => c.platform === 'unknown' || c.platform === byTitle.platform);
  const c = own.find(x => x.dueAt) ?? (!own.length || repair ? byTitle : undefined);
  if (!c?.dueAt) return;
  m.dueAt = c.dueAt;
  m.dueFrom = 'platform';
  const label = platformById(c.platform)?.label ?? c.platform;
  m.duePlatform = label;
  if (c.evidence) m.dueEvidence = `Read from ${label}: '${c.evidence}'`;
  else m.dueEvidence = `Read from ${label}`;
}

/** Combines per-platform snapshots, manual entries and user state into what the UI shows. Pure. */
export function buildDashboard(input: DashboardInput, now: Date, opts: { includeHidden?: boolean } = {}): Dashboard {
  const { all, alias, gsUrl, pearsonLaunch } = buildCourses(input);
  const visible = new Set([...all.values()].filter((c) => !c.hidden).map((c) => c.id));
  const minDue = now.getTime() - WINDOW_MS;
  // Work to hand in (assignments, quizzes, the student's own entries) stays from the start of its course's term; exams and
  // events leave 7 days after their date.
  const termStart = new Map<string, number>();
  for (const c of input.snapshots.brightspace?.courses ?? []) termStart.set(courseId('brightspace', c.sourceCourseId), courseStart(c, now));
  const guessStart = courseStart({}, now);
  const windowStart = (type: ItemType, cid: string) => (type === 'exam' || type === 'event' ? minDue : Math.min(minDue, termStart.get(cid) ?? guessStart));
  const inWindow = (i: { dueAt: string | null; type: ItemType }, cid: string) => !i.dueAt || Date.parse(i.dueAt) >= windowStart(i.type, cid);

  const raw: Item[] = [];
  const titleOwners = new Map<string, Set<string>>();
  for (const source of ['brightspace', 'gradescope', 'pearson'] as const) {
    for (const r of input.snapshots[source]?.items ?? []) {
      const title = normalizeTitle(r.title);
      const owners = titleOwners.get(title) ?? new Set<string>();
      owners.add(`${source}:${r.sourceItemId}`);
      titleOwners.set(title, owners);
      if (source === 'brightspace' && /^(?:topic|event):/.test(r.sourceItemId) && isNonHomeworkTitle(r.title)) continue;
      const cid = alias.get(courseId(source, r.sourceCourseId));
      if (cid && visible.has(cid) && inWindow(r, cid)) raw.push(fromRaw(r, cid));
    }
  }
  raw.sort((a, b) => dueMs(a) - dueMs(b));

  const merged: Item[] = [];
  const unique = uniqueNumberedWork(raw);
  for (const it of raw) {
    const twin = merged.find((m) => isSameWork(m, it, unique));
    if (twin) mergeInto(twin, it);
    else merged.push(it);
  }
  for (const m of merged) {
    m.id = m.sourceKeys[0]!;
    // A date read from the platform's own data for this very item is exact; the title is the instructor's note.
    const exact = m.sourceKeys.some((k) => input.captured?.[k]?.exact && input.captured[k]!.dueAt);
    if (!m.dueAt && !exact) fillFromTitle(m, now);
    if (!m.dueAt) {
      const owners = titleOwners.get(normalizeTitle(m.title));
      fillFromCaptured(m, input.captured, !!owners && [...owners].every(key => m.sourceKeys.includes(key)));
    }
    // A MyLab session expires; the Brightspace launch link always gets the student back in.
    const launch = m.sources.includes('pearson') ? pearsonLaunch.get(m.courseId) : undefined;
    if (launch) m.url = launch;
  }
  // Dates filled in from titles and platform pages follow the same 7-day limit as the rest.
  merged.splice(0, merged.length, ...merged.filter((m) => inWindow(m, m.courseId)));

  for (const m of input.manualItems) {
    const cid = alias.get(m.courseId) ?? m.courseId;
    if (!visible.has(cid) || !inWindow({ dueAt: m.dueAt, type: 'manual' }, cid)) continue;
    merged.push({ id: m.id, courseId: cid, title: m.title, type: 'manual', dueAt: m.dueAt, url: m.url, sources: ['manual'], sourceKeys: [m.id], submitted: false, doneByUser: false });
  }
  // Whether each item was handed in: the student's choices, then what the sources said (this sync's answers included).
  const completion = foldSnapshots(input.completion ?? {}, input.snapshots, now);
  for (const m of merged) {
    // Calendar deadlines can be publisher homework too; class meetings are in a separate list.
    const st = itemState(m.sourceKeys, completion, input.userState, { requireFullCredit: m.type === 'assignment' || m.type === 'event' });
    m.doneByUser = st.doneBy?.by === 'user';
    m.submitted = st.done && st.doneBy?.by !== 'user';
    if (st.score) m.score = st.score;
    if (st.done && st.doneBy) m.doneBy = st.doneBy;
    if (st.known === 'done') m.sourcesDone = true;
    const pastDue = m.dueAt !== null && Date.parse(m.dueAt) <= now.getTime();
    if (!st.done && pastDue && (m.type === 'assignment' || m.type === 'quiz') && st.known === 'unknown') m.notSure = true;
  }

  const items = merged.sort((a, b) => dueMs(a) - dueMs(b) || a.title.localeCompare(b.title));
  const pending = (i: Item) => !i.doneByUser && !i.submitted;

  // A fixed order (by code): cards keep their place when work is done or dates change.
  const courses = [...all.values()]
    .filter((c) => opts.includeHidden || !c.hidden)
    .sort((a, b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id));

  const links = buildLinks(input, courses, alias, gsUrl);
  const nextDue = items.find((i) => pending(i) && i.dueAt && dueMs(i) > now.getTime()) ?? null;
  const meetings: Meeting[] = [];
  for (const m of input.snapshots.brightspace?.meetings ?? []) {
    const cid = alias.get(courseId('brightspace', m.sourceCourseId));
    if (!cid || !visible.has(cid)) continue;
    meetings.push({ id: `brightspace:${m.sourceId}`, courseId: cid, title: m.title, startAt: m.startAt, endAt: m.endAt, url: m.url });
  }
  meetings.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  return { courses, items, links, nextDue, meetings: mergeMeetings(meetings, scheduleMeetings(input.classSchedule, [...all.values()])) };
}

/**
 * Unfinished work due on each of the next 7 days (today first, local midnights), for the week strip on the dashboard.
 * Today counts only what is still ahead; overdue, done, submitted and undated work is left out.
 */
export function weekLoad(items: Item[], now: Date): { date: Date; count: number }[] {
  const days = Array.from({ length: 7 }, (_, n) => ({ date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + n), count: 0 }));
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7).getTime();
  for (const i of items) {
    if (i.doneByUser || i.submitted || !i.dueAt) continue;
    const t = Date.parse(i.dueAt);
    if (t <= now.getTime() || t >= end) continue;
    for (let n = 6; n >= 0; n--) {
      if (t >= days[n]!.date.getTime()) {
        days[n]!.count++;
        break;
      }
    }
  }
  return days;
}

/** The two windows the dashboard counts: the next 48 hours and the next 7 days. */
export type DueRange = 'within48' | 'week';
const RANGE_MS: Record<DueRange, number> = { within48: 48 * 3600_000, week: 7 * 86400_000 };

/** Unfinished work still ahead (not done, not submitted, dated) due within `ms` of now. */
function dueWithin(i: Item, now: Date, ms: number): boolean {
  if (i.doneByUser || i.submitted || !i.dueAt) return false;
  const diff = Date.parse(i.dueAt) - now.getTime();
  return diff > 0 && diff <= ms;
}

/** Pending (not done, not submitted) items due in the next 48 hours / next 7 days. Overdue items are not counted. */
export function dueCounts(items: Item[], now: Date): { within48: number; week: number } {
  let within48 = 0;
  let week = 0;
  for (const i of items) {
    if (dueWithin(i, now, RANGE_MS.within48)) within48++;
    if (dueWithin(i, now, RANGE_MS.week)) week++;
  }
  return { within48, week };
}

/** The items behind a dueCounts number, soonest first: what opening the "due in 48 h" or "due this week" tile lists. */
export function dueSoon(items: Item[], now: Date, range: DueRange): Item[] {
  return items.filter((i) => dueWithin(i, now, RANGE_MS[range])).sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!));
}
