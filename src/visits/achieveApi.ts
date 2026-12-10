import { format } from 'date-fns';
import { dataLog, isObject, json, type DataRead, type DataReader, type LtiLink } from './platformData';
import type { VisitOutcome } from './schedule';

/**
 * Macmillan Achieve homework, dated from JSON instead of a hidden frame. Achieve's launcher refuses to stay inside a
 * frame (it opens a new window and then asks to sign in again), so a frame visit never reaches the due date.
 *
 * An Achieve link in Brightspace carries `resource_id`, the Achieve assignment it opens. Achieve's own pages read that
 * assignment from cw-services-live.macmillanlearning.com with the student's session: /user/validate (who is signed
 * in) and /api/v4/assignments/bulk/get, whose `assignment_due_at` is the deadline and whose `exceptions` hold
 * extensions for named students. Both are internal APIs: anything unexpected leaves the target to the hidden frame.
 */
const ACHIEVE_API = 'https://cw-services-live.macmillanlearning.com';
export const ACHIEVE_HOST = 'achieve.macmillanlearning.com';
/** Hosts of the links that launch Achieve (Macmillan's LTI 1.3 launcher). */
const ACHIEVE_LINK = /(^|\.)(bfwpub\.com|macmillanlearning\.com)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BATCH = 50;
/** How long the signed-in Achieve user is remembered (validate is the slowest call, about 0.3 s). */
const USER_MS = 30 * 60_000;

interface Assignment {
  id?: unknown;
  name?: unknown;
  assignment_due_at?: unknown;
  deleted_at?: unknown;
  exceptions?: unknown;
}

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

/** Reads the Achieve links among `linked`. Not signed in to Achieve (no session, or it ended): reads nothing. */
export const readAchieve: DataReader = async (linked, deps) => {
  const mine = linked.map((l) => ({ ...l, resource: achieveResource(l.link) })).filter((l) => l.resource !== null);
  if (mine.length === 0) return [];

  const now = deps.now().getTime();
  const remembered = deps.cache.achieveUser && now - deps.cache.achieveUser.at < USER_MS ? deps.cache.achieveUser.id : undefined;
  const ids = [...new Set(mine.map((l) => l.resource!))];
  const batches = Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) => ids.slice(i * BATCH, (i + 1) * BATCH));
  // Who is signed in and the assignments at once; a remembered user skips the first.
  const [who, bodies] = await Promise.all([
    remembered ? Promise.resolve(undefined) : json(deps.fetch, `${ACHIEVE_API}/user/validate`).catch(() => undefined),
    Promise.all(
      batches.map((b) =>
        json(deps.fetch, `${ACHIEVE_API}/api/v4/assignments/bulk/get`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ includeUnassigned: true, assignmentIds: b, returnFields: ['id', 'name', 'assignment_due_at', 'deleted_at'] }),
        }).catch(() => undefined),
      ),
    ),
  ]);
  const fresh = isObject(who) && isObject(who.user) ? who.user.user_id : undefined;
  const userId = remembered ?? (typeof fresh === 'string' && fresh ? fresh : undefined);
  const assignments = new Map<string, Assignment>();
  for (const body of bodies) {
    if (!Array.isArray(body)) continue;
    for (const a of body as Assignment[]) if (isObject(a) && typeof a.id === 'string') assignments.set(a.id, a);
  }
  // No session (or it ended): forget the remembered user, so the next pass asks again.
  if (!userId || assignments.size === 0) {
    delete deps.cache.achieveUser;
    return [];
  }
  if (!remembered) deps.cache.achieveUser = { id: userId, at: now };

  const at = deps.now();
  const read: DataRead[] = [];
  for (const { target: t, resource } of mine) {
    const a = assignments.get(resource!);
    if (!a || a.deleted_at) continue;
    const dueAt = achieveDue(a, userId);
    let outcome: VisitOutcome;
    if (!dueAt) outcome = { key: t.key, status: 'none', host: ACHIEVE_HOST };
    else {
      const title = typeof a.name === 'string' && a.name.trim() ? a.name.trim() : t.title;
      const evidence = `Due ${format(new Date(dueAt), "EEEE, MMM d 'at' h:mm a")}`;
      outcome = { key: t.key, status: 'found', found: { title, dueAt, evidence }, host: ACHIEVE_HOST, exact: true };
    }
    read.push({ target: t, outcome, log: dataLog(t, outcome, at) });
  }
  return read;
};
