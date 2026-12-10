import { format } from 'date-fns';
import { stripUrl } from './messages';
import type { VisitLogEntry } from './runner';
import type { VisitOutcome, VisitTarget } from './schedule';

/**
 * Macmillan Achieve homework, dated from JSON instead of a hidden frame. Achieve's launcher refuses to stay inside a
 * frame (it opens a new window and then asks to sign in again), so a frame visit never reaches the due date.
 *
 * 1. Brightspace lists a course's LTI Advantage links with their custom parameters
 *    (/d2l/api/le/{v}/ltiadvantage/links/orgunit/{ou}/). A content topic's ToolItemId is its link's id; an Achieve
 *    link carries `resource_id`, the Achieve assignment it opens.
 * 2. Achieve's own pages read the assignment from cw-services-live.macmillanlearning.com with the student's session:
 *    /user/validate (who is signed in) and /api/v4/assignments/bulk/get, whose `assignment_due_at` is the deadline
 *    and whose `exceptions` hold extensions for named students.
 *
 * Both are internal APIs, not published ones. Anything unexpected (no Achieve session, a changed shape) leaves the
 * target to the hidden frame as before.
 */
const ACHIEVE_API = 'https://cw-services-live.macmillanlearning.com';
export const ACHIEVE_HOST = 'achieve.macmillanlearning.com';
/** Hosts of the links that launch Achieve (Macmillan's LTI 1.3 launcher). */
const ACHIEVE_LINK = /(^|\.)(bfwpub\.com|macmillanlearning\.com)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PAGES = 20;
const BATCH = 50;

export type AchieveFetch = (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

export interface AchieveRead {
  target: VisitTarget;
  outcome: VisitOutcome;
  log: VisitLogEntry;
}

interface LtiLink {
  LinkId?: unknown;
  URL?: unknown;
  CustomParameters?: unknown;
}
interface Assignment {
  id?: unknown;
  name?: unknown;
  assignment_due_at?: unknown;
  deleted_at?: unknown;
  exceptions?: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** The Achieve assignment a Brightspace LTI link opens, or null for any other link. */
export function achieveResource(link: LtiLink): string | null {
  if (typeof link.URL !== 'string' || !Array.isArray(link.CustomParameters)) return null;
  try {
    if (!ACHIEVE_LINK.test(new URL(link.URL).hostname)) return null;
  } catch {
    return null;
  }
  const p = link.CustomParameters.find((c) => isObject(c) && c.Name === 'resource_id');
  const id = isObject(p) ? p.Value : undefined;
  return typeof id === 'string' && UUID.test(id) ? id : null;
}

/** The deadline for this student: their own due-date exception if they have one, else the assignment's. */
export function achieveDue(a: Assignment, userId: string): string | null {
  let due = a.assignment_due_at;
  if (Array.isArray(a.exceptions)) {
    for (const e of a.exceptions) {
      if (!isObject(e) || e.exception_type !== 'due_date' || !Array.isArray(e.user_ids) || !e.user_ids.includes(userId)) continue;
      const own = isObject(e.exception_value) ? e.exception_value.due_date : undefined;
      if (typeof own === 'string') due = own;
    }
  }
  if (typeof due !== 'string') return null;
  const ms = Date.parse(due);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

async function json(fetchImpl: AchieveFetch, url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetchImpl(url, { credentials: 'include', signal: AbortSignal.timeout(15_000), ...init });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

/** Link id → Achieve resource id, for every Achieve link of one course. */
async function courseLinks(fetchImpl: AchieveFetch, base: string, le: string, ou: string): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  let url: string | null = `${base}/d2l/api/le/${le}/ltiadvantage/links/orgunit/${encodeURIComponent(ou)}/`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const body = await json(fetchImpl, url);
    if (!isObject(body) || !Array.isArray(body.Objects)) break;
    for (const l of body.Objects as LtiLink[]) {
      const id = isObject(l) ? achieveResource(l) : null;
      if (id && typeof l.LinkId === 'number') out.set(l.LinkId, id);
    }
    url = typeof body.Next === 'string' && body.Next ? new URL(body.Next, base).href : null;
  }
  return out;
}

/**
 * Dates the due-mode targets that are Achieve links. Returns what was read and the targets left for the hidden frame
 * (not Achieve, or Achieve did not answer).
 */
export async function readAchieveDues(
  targets: VisitTarget[],
  deps: { fetch: AchieveFetch; base: string; now: () => Date },
): Promise<{ read: AchieveRead[]; rest: VisitTarget[] }> {
  const candidates = targets.filter((t) => t.mode === 'due' && t.lti);
  if (candidates.length === 0) return { read: [], rest: targets };
  try {
    const versions = await json(deps.fetch, `${deps.base}/d2l/api/versions/`);
    const le = Array.isArray(versions)
      ? (versions.find((v) => isObject(v) && v.ProductCode === 'le') as { LatestVersion?: unknown } | undefined)?.LatestVersion
      : undefined;
    if (typeof le !== 'string' || !/^\d+\.\d+$/.test(le)) return { read: [], rest: targets };

    const resource = new Map<VisitTarget, string>();
    for (const ou of new Set(candidates.map((t) => t.lti!.ou))) {
      const links = await courseLinks(deps.fetch, deps.base, le, ou).catch(() => new Map<number, string>());
      for (const t of candidates) {
        const id = t.lti!.ou === ou ? links.get(t.lti!.linkId) : undefined;
        if (id) resource.set(t, id);
      }
    }
    if (resource.size === 0) return { read: [], rest: targets };

    // Not signed in to Achieve (no session yet, or it ended): leave these to the frame.
    const who = await json(deps.fetch, `${ACHIEVE_API}/user/validate`);
    const userId = isObject(who) && isObject(who.user) ? who.user.user_id : undefined;
    if (typeof userId !== 'string' || !userId) return { read: [], rest: targets };

    const ids = [...new Set(resource.values())];
    const assignments = new Map<string, Assignment>();
    for (let i = 0; i < ids.length; i += BATCH) {
      const body = await json(deps.fetch, `${ACHIEVE_API}/api/v4/assignments/bulk/get`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ includeUnassigned: true, assignmentIds: ids.slice(i, i + BATCH), returnFields: ['id', 'name', 'assignment_due_at', 'deleted_at'] }),
      });
      if (!Array.isArray(body)) continue;
      for (const a of body as Assignment[]) if (isObject(a) && typeof a.id === 'string') assignments.set(a.id, a);
    }

    const read: AchieveRead[] = [];
    const rest: VisitTarget[] = [];
    for (const t of targets) {
      const id = resource.get(t);
      const a = id ? assignments.get(id) : undefined;
      if (!a || a.deleted_at) {
        rest.push(t);
        continue;
      }
      const dueAt = achieveDue(a, userId);
      const log: VisitLogEntry = {
        at: deps.now().toISOString(),
        key: t.key,
        title: t.title,
        site: ACHIEVE_HOST,
        opened: stripUrl(t.launchUrl),
        frames: [],
        result: dueAt ? 'found' : 'none',
        mode: 'api',
      };
      if (!dueAt) {
        read.push({ target: t, outcome: { key: t.key, status: 'none', host: ACHIEVE_HOST }, log });
        continue;
      }
      const evidence = `Due ${format(new Date(dueAt), "EEEE, MMM d 'at' h:mm a")}`;
      const title = typeof a.name === 'string' && a.name.trim() ? a.name.trim() : t.title;
      log.due = dueAt;
      log.evidence = evidence;
      read.push({ target: t, outcome: { key: t.key, status: 'found', found: { title, dueAt, evidence }, host: ACHIEVE_HOST, exact: true }, log });
    }
    return { read, rest };
  } catch (e) {
    console.warn('DueBoard: Achieve dates could not be read', e);
    return { read: [], rest: targets };
  }
}
