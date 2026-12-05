import { buildDashboard, type Dashboard } from '../core/dashboard';
import { extractCourseCode } from '../core/courseCode';
import { BS_BASE } from '../core/links';
import { platformOfLink } from '../core/platforms';
import { platformByHost } from '../core/platformRegistry';
import { ALL_SOURCES, type Item, type RawLink, type StoreShape } from '../core/types';
import type { StoredVisitLogEntry } from '../storage/store';
import { stripUrl } from '../visits/messages';
import { SCHOOL } from '../schools';

/**
 * The read report attached to feedback: what DueBoard read, what it could not, and which tools in the student's courses
 * it doesn't know. Built locally, scrubbed, and shown to the student in full before it is sent. Holds titles, labels,
 * hosts and counts only: no page text, no scores, no URLs.
 */

export interface ReportContext {
  version: string;
  browser: string;
  os: string;
  timeZone: string;
  utcOffsetMinutes: number;
  /** Platforms waiting for the student to grant site access, by label. */
  pendingAccess: string[];
  now: Date;
}
export interface UnknownTool {
  title: string;
  kind: 'lti' | 'website';
  host?: string;
  count: number;
}
export interface CourseReport {
  code: string;
  partial: boolean;
  gradebookFailure?: number | string;
  counts: { items: number; dated: number; undated: number; notSure: number; done: number };
  platforms: { label: string; links: number; visited: number; lastResult?: string }[];
  unknownTools: UnknownTool[];
}
export interface ReportItem {
  course: string;
  title: string;
  type: string;
  dueAt: string | null;
  dueFrom?: string;
  duePlatform?: string;
  sources: string[];
  doneBy?: string;
  fullScore?: boolean;
}
export interface ReadReport {
  about: { version: string; browser: string; os: string; timeZone: string; utcOffsetMinutes: number; madeAt: string; classSchedule: boolean };
  sources: Record<string, { lastSuccess?: string; lastError?: string; partial: boolean }>;
  pendingAccess: string[];
  courses: CourseReport[];
  visits: { at: string; site: string; mode?: string; result: string }[];
  items?: ReportItem[];
  truncated?: ('visits' | 'items')[];
}
export interface ReportOptions {
  includeItems: boolean;
  /** Strings that identify the student (name, username, id): any string containing one is redacted. */
  secrets: string[];
}

/**
 * UTF-8 bytes. With the 5,000-character message (up to 15,000 bytes) and the envelope, a payload stays under the
 * Worker's 64 KiB limit.
 */
export const REPORT_MAX_BYTES = 45_000;
const MAX_VISITS = 30;
const MAX_UNKNOWN_PER_COURSE = 20;
const BS_HOST = new URL(BS_BASE).hostname;
/** Hosts that hold videos, documents and meetings, not homework: never listed as unknown tools. */
const COMMON_HOSTS = ['youtube.com', 'youtu.be', 'google.com', 'zoom.us', 'kaltura.com', 'microsoft.com', 'office.com', 'sharepoint.com', 'wikipedia.org', SCHOOL.domain];
const LAUNCH = /\/lti\/|quickLink.*[?&]type=lti/i;

const hostOf = (url: string | undefined): string => {
  if (!url) return '';
  try {
    return new URL(url, BS_BASE).hostname;
  } catch {
    return '';
  }
};
const isCommon = (host: string) => COMMON_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));

/** Links whose platform DueBoard doesn't know: unrecognized Brightspace LTI launches, and external sites. */
function unknownTools(links: RawLink[]): UnknownTool[] {
  const out = new Map<string, UnknownTool>();
  for (const l of links) {
    const host = hostOf(l.url);
    if (!host) continue;
    if (host === BS_HOST) {
      let path = '';
      try {
        const u = new URL(l.url, BS_BASE);
        path = u.pathname + u.search;
      } catch {
        continue;
      }
      if (!LAUNCH.test(path) || platformOfLink(l.title, l.url)) continue;
      const key = `lti:${l.title}`;
      const t = out.get(key);
      if (t) t.count++;
      else out.set(key, { title: l.title, kind: 'lti', count: 1 });
    } else {
      if (platformByHost(host) || isCommon(host)) continue;
      const key = `web:${host}`;
      const t = out.get(key);
      if (t) t.count++;
      else out.set(key, { title: l.title, kind: 'website', host, count: 1 });
    }
  }
  return [...out.values()].slice(0, MAX_UNKNOWN_PER_COURSE);
}

/** A launch address as the visit log records it (`opened` is the launch URL without query or fragment). */
const launchKey = (url: string): string => {
  try {
    return stripUrl(new URL(url, BS_BASE).href);
  } catch {
    return '';
  }
};

/** Known platforms among a course's links, with the visits made through those links. */
function platformsOf(links: RawLink[], visits: StoredVisitLogEntry[]): CourseReport['platforms'] {
  const byLabel = new Map<string, { label: string; links: number; visited: number; lastResult?: string }>();
  const labelOfLaunch = new Map<string, string>();
  for (const l of links) {
    const def = platformOfLink(l.title, l.url);
    if (!def) continue;
    const p = byLabel.get(def.label) ?? { label: def.label, links: 0, visited: 0 };
    p.links++;
    byLabel.set(def.label, p);
    labelOfLaunch.set(launchKey(l.url), def.label);
  }
  for (const v of visits) {
    const label = labelOfLaunch.get(launchKey(v.opened));
    const p = label ? byLabel.get(label) : undefined;
    if (!p) continue;
    p.visited++;
    p.lastResult = v.result; // the log is oldest first
  }
  return [...byLabel.values()];
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/**
 * Removes the student's identity from every string: a string naming them (any case, as a whole word, so "Al" doesn't hit
 * "Algebra") becomes [REDACTED], and email addresses become user@example.com. A number equal to their id is redacted too.
 */
function redact<T>(value: T, secrets: string[]): T {
  const live = secrets.map((s) => s.trim()).filter((s) => s.length > 0);
  const words = live.map((s) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(s)}(?=$|[^\\p{L}\\p{N}])`, 'iu'));
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return words.some((re) => re.test(v)) ? '[REDACTED]' : v.replace(EMAIL, 'user@example.com');
    if (typeof v === 'number') return live.includes(String(v)) ? '[REDACTED]' : v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, child]) => [k, walk(child)]));
    return v;
  };
  return walk(value) as T;
}

const isDone = (i: Item) => i.submitted || i.doneByUser;

function reportItem(i: Item, code: string): ReportItem {
  return {
    course: code,
    title: i.title,
    type: i.type,
    dueAt: i.dueAt,
    ...(i.dueFrom && { dueFrom: i.dueFrom }),
    ...(i.duePlatform && { duePlatform: i.duePlatform }),
    sources: [...i.sources],
    ...(i.doneBy && { doneBy: i.doneBy.by }),
    ...(i.score && { fullScore: i.score.possible !== undefined && i.score.earned !== undefined ? i.score.earned >= i.score.possible : /^100(\.0+)?%$/.test(i.score.text.trim()) }),
  };
}

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

/** Cuts visits (oldest first), then items (last first), until the report fits REPORT_MAX_BYTES. */
function fit(r: ReadReport): ReadReport {
  const size = () => bytes(r);
  let over = size() - REPORT_MAX_BYTES;
  if (over <= 0) return r;
  const cut = new Set<'visits' | 'items'>();
  while (over > 0 && r.visits.length > 0) {
    r.visits.shift();
    cut.add('visits');
    r.truncated = [...cut];
    over = size() - REPORT_MAX_BYTES;
  }
  while (over > 0 && r.items && r.items.length > 0) {
    // Drop by measured size so a long list doesn't cost one stringify per item.
    let freed = 0;
    while (freed < over && r.items.length > 0) freed += bytes(r.items.pop()) + 1;
    cut.add('items');
    r.truncated = [...cut];
    over = size() - REPORT_MAX_BYTES;
  }
  return r;
}

/** The report from an already built dashboard (the dashboard decides courses, items and completion). */
export function reportFromDashboard(d: Dashboard, store: StoreShape, visitLog: StoredVisitLogEntry[], ctx: ReportContext, opts: ReportOptions): ReadReport {
  const bs = store.snapshots.brightspace;
  const allLinks = bs?.links ?? [];
  const recent = visitLog.slice(-MAX_VISITS);
  const courses = d.courses.filter((c) => c.isCourse);
  // A course without a code shows its full name as its code (a Gradescope title can name the instructor or section):
  // the report calls it "Gradescope course 1" instead.
  const unnamed = new Map<string, number>();
  const codeOf = new Map(
    courses.map((c) => {
      if (c.code !== c.name || extractCourseCode(c.name) !== null) return [c.id, c.code];
      const src = Object.keys(c.sources)[0] ?? 'other';
      const n = (unnamed.get(src) ?? 0) + 1;
      unnamed.set(src, n);
      return [c.id, `${src.charAt(0).toUpperCase()}${src.slice(1)} course ${n}`];
    }),
  );

  const courseReports: CourseReport[] = courses.map((c) => {
    const ou = c.sources.brightspace;
    const links = ou ? allLinks.filter((l) => l.sourceCourseId === ou) : [];
    const items = d.items.filter((i) => i.courseId === c.id);
    const failure = ou ? bs?.gradebookFailures?.find((g) => g.courseId === ou) : undefined;
    return {
      code: codeOf.get(c.id)!,
      partial: c.partial,
      ...(failure && { gradebookFailure: failure.status }),
      counts: {
        items: items.length,
        dated: items.filter((i) => i.dueAt).length,
        undated: items.filter((i) => !i.dueAt).length,
        notSure: items.filter((i) => i.notSure).length,
        done: items.filter(isDone).length,
      },
      platforms: platformsOf(links, visitLog),
      unknownTools: unknownTools(links),
    };
  });

  const sources: ReadReport['sources'] = {};
  for (const s of ALL_SOURCES) {
    const meta = store.syncMeta[s];
    const snap = store.snapshots[s];
    if (!meta && !snap) continue;
    sources[s] = {
      ...(meta?.lastSuccess && { lastSuccess: meta.lastSuccess }),
      ...(meta?.lastError && { lastError: meta.lastError.reason }),
      partial: (snap?.partial.length ?? 0) > 0,
    };
  }

  const report: ReadReport = {
    about: {
      version: ctx.version,
      browser: ctx.browser,
      os: ctx.os,
      timeZone: ctx.timeZone,
      utcOffsetMinutes: ctx.utcOffsetMinutes,
      madeAt: ctx.now.toISOString(),
      classSchedule: store.settings.schedule,
    },
    sources,
    pendingAccess: [...ctx.pendingAccess],
    courses: courseReports,
    visits: recent.map((v) => ({ at: v.at, site: v.site ?? hostOf(v.landed ?? v.opened), ...(v.mode && { mode: v.mode }), result: v.result })),
    ...(opts.includeItems && { items: d.items.filter((i) => codeOf.has(i.courseId)).map((i) => reportItem(i, codeOf.get(i.courseId)!)) }),
  };
  return fit(redact(report, opts.secrets));
}

/** The read report for the student's current data. */
export function buildReadReport(store: StoreShape, visitLog: StoredVisitLogEntry[], ctx: ReportContext, opts: ReportOptions): ReadReport {
  const d = buildDashboard(store, ctx.now, { includeHidden: true });
  return reportFromDashboard(d, store, visitLog, ctx, opts);
}
