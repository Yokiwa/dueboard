import { format } from 'date-fns';
import { dataLog, isObject, json, type DataRead, type DataReader, type LtiLink } from './platformData';
import type { VisitOutcome } from './schedule';

/**
 * WileyPLUS homework, dated from JSON instead of a hidden frame (a frame visit takes about 12 s: Wiley's launch goes
 * through several redirects and a rendered player).
 *
 * A Wiley assignment link in Brightspace is …/lti/products/{product}/assessments/{masterAssessment}. Wiley's player
 * reads the deadline from /was/api/v1/assignment-settings/master-assessment/{m}/context/{ou}/resource/{link}_{ou}/
 * section/{section}/user/{user} (`data.dueDate`, epoch ms, already including an extension for this student). Section
 * and user are the same for every assignment of a course: Wiley's session (/wpng/api/v1/users/session) names its
 * latest launch, and that launch (/was/api/v1/launches/{id}) gives its course's section and user. A course Wiley's
 * session doesn't know yet is read once in a hidden frame, which launches it and so makes it known.
 */
const ORIGIN = 'https://education.wiley.com';
export const WILEY_HOST = 'education.wiley.com';
const WILEY_LINK = /^https:\/\/lti\.education\.wiley\.com\/wpng\/api\/v1\/lti\/products\/[\w-]{8,100}\/assessments\/([\w-]{8,100})\/?(?:[?#]|$)/i;
const ID = /^[\w-]{1,200}$/;
const PARALLEL = 6;

/** The master assessment a Brightspace LTI link opens on WileyPLUS, or null for any other link. */
export function wileyAssessment(link: LtiLink): string | null {
  return typeof link.URL === 'string' ? (WILEY_LINK.exec(link.URL)?.[1] ?? null) : null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && ID.test(v) ? v : null);

/** The course, section and user of Wiley's latest launch, or null without a Wiley session. */
async function latestContext(deps: Parameters<DataReader>[1]): Promise<{ ou: string; section: string; user: string } | null> {
  const session = await json(deps.fetch, `${ORIGIN}/wpng/api/v1/users/session?extended=true&includeContext=true`).catch(() => null);
  const launchId = isObject(session) && isObject(session.context) ? str(session.context.ltiLaunchId) : null;
  if (!launchId) return null;
  const launch = await json(deps.fetch, `${ORIGIN}/was/api/v1/launches/${encodeURIComponent(launchId)}`).catch(() => null);
  if (!isObject(launch)) return null;
  const [ou, section, user] = [launch.contextId, launch.sectionKey, launch.userId].map(str);
  return ou && section && user ? { ou, section, user } : null;
}

/** Reads the WileyPLUS links among `linked`, for courses whose section and user are known. */
export const readWiley: DataReader = async (linked, deps) => {
  const mine = linked.map((l) => ({ ...l, master: wileyAssessment(l.link) })).filter((l) => l.master !== null);
  if (mine.length === 0) return [];
  const known = (deps.cache.wiley ??= {});
  if (mine.some((l) => !known[l.target.lti!.ou])) {
    const latest = await latestContext(deps);
    if (latest) known[latest.ou] = { section: latest.section, user: latest.user };
  }

  const at = deps.now();
  const read: DataRead[] = [];
  const failed = new Set<string>();
  const queue = mine.filter((l) => known[l.target.lti!.ou]);
  const worker = async () => {
    for (let l = queue.shift(); l; l = queue.shift()) {
      const { ou, linkId } = l.target.lti!;
      const ctx = known[ou]!;
      const path = [`master-assessment/${l.master}`, `context/${ou}`, `resource/${linkId}_${ou}`, `section/${ctx.section}`, `user/${ctx.user}`].map((p) => p.split('/').map(encodeURIComponent).join('/')).join('/');
      const body = await json(deps.fetch, `${ORIGIN}/was/api/v1/assignment-settings/${path}`, { headers: { accept: 'application/json' } }).catch(() => null);
      if (!isObject(body)) {
        failed.add(ou);
        continue;
      }
      const due = isObject(body.data) ? body.data.dueDate : undefined;
      let outcome: VisitOutcome;
      if (typeof due === 'number' && Number.isFinite(due) && due > 0) {
        const date = new Date(due);
        const title = typeof l.link.Name === 'string' && l.link.Name.trim() ? l.link.Name.trim().slice(0, 300) : l.target.title;
        // Worded like Wiley's own page ("Due Sunday, Oct 18 at 11:59 PM"), in the student's time zone.
        outcome = { key: l.target.key, status: 'found', found: { title, dueAt: date.toISOString(), evidence: `Due ${format(date, "EEEE, MMM d 'at' h:mm a")}` }, host: WILEY_HOST, exact: true };
      } else if (isObject(body.data)) {
        outcome = { key: l.target.key, status: 'none', host: WILEY_HOST };
      } else {
        failed.add(ou);
        continue;
      }
      read.push({ target: l.target, outcome, log: dataLog(l.target, outcome, at) });
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
  // A course whose reads were refused (its section changed, or the session ended) is looked up again next time.
  for (const ou of failed) delete known[ou];
  return read;
};
