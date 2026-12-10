import { stripUrl } from './messages';
import type { VisitLogEntry } from './runner';
import type { VisitOutcome, VisitTarget } from './schedule';

/**
 * Due dates read from a platform's own JSON, with no page opened: a few requests instead of a hidden frame that waits
 * for a launch, redirects and a rendered page (about 12 s for one WileyPLUS assignment).
 *
 * Brightspace lists a course's LTI Advantage links (/d2l/api/le/{v}/ltiadvantage/links/orgunit/{ou}/) with their
 * address and custom parameters; a content topic's ToolItemId is its link's id. Each platform reader recognises its own
 * links there and reads their assignments with the student's session. Targets no reader answered go to frames.
 */
export type DataFetch = (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

export interface LtiLink {
  LinkId?: unknown;
  Name?: unknown;
  URL?: unknown;
  CustomParameters?: unknown;
}

export interface DataRead {
  target: VisitTarget;
  outcome: VisitOutcome;
  log: VisitLogEntry;
}

/** What stays known between passes while the background runs (never stored). */
export interface DataCache {
  le?: string;
  achieveUser?: { id: string; at: number };
  /** Brightspace course → the WileyPLUS section and user its assignments are read with. */
  wiley?: Record<string, { section: string; user: string }>;
}

export interface DataDeps {
  fetch: DataFetch;
  base: string;
  now: () => Date;
  cache?: DataCache;
}

export interface Linked {
  target: VisitTarget;
  link: LtiLink;
}

/** One platform's reader: the dates it could read, for the linked targets it recognises. */
export type DataReader = (linked: Linked[], deps: DataDeps & { cache: DataCache }) => Promise<DataRead[]>;

const MAX_PAGES = 20;

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export async function json(fetchImpl: DataFetch, url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetchImpl(url, { credentials: 'include', signal: AbortSignal.timeout(15_000), ...init });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

/** The log line of a date read from data. */
export function dataLog(t: VisitTarget, outcome: VisitOutcome, at: Date): VisitLogEntry {
  const log: VisitLogEntry = { at: at.toISOString(), key: t.key, title: t.title, opened: stripUrl(t.launchUrl), frames: [], result: outcome.status, mode: 'api' };
  if ('host' in outcome) log.site = outcome.host;
  if (outcome.status === 'found') {
    log.due = outcome.found.dueAt;
    log.evidence = outcome.found.evidence;
  }
  return log;
}

async function leVersion(deps: DataDeps & { cache: DataCache }): Promise<string | null> {
  if (deps.cache.le) return deps.cache.le;
  const versions = await json(deps.fetch, `${deps.base}/d2l/api/versions/`);
  const le = Array.isArray(versions)
    ? (versions.find((v) => isObject(v) && v.ProductCode === 'le') as { LatestVersion?: unknown } | undefined)?.LatestVersion
    : undefined;
  if (typeof le !== 'string' || !/^\d+\.\d+$/.test(le)) return null;
  deps.cache.le = le;
  return le;
}

/** Every LTI Advantage link of one course, by link id. */
async function courseLinks(deps: DataDeps, le: string, ou: string): Promise<Map<number, LtiLink>> {
  const out = new Map<number, LtiLink>();
  let url: string | null = `${deps.base}/d2l/api/le/${le}/ltiadvantage/links/orgunit/${encodeURIComponent(ou)}/`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const body = await json(deps.fetch, url);
    if (!isObject(body) || !Array.isArray(body.Objects)) break;
    for (const l of body.Objects as LtiLink[]) if (isObject(l) && typeof l.LinkId === 'number') out.set(l.LinkId, l);
    url = typeof body.Next === 'string' && body.Next ? new URL(body.Next, deps.base).href : null;
  }
  return out;
}

/**
 * Dates the due-mode targets behind LTI links that a reader knows, all readers at once. Returns what was read and the
 * targets left for hidden frames. Never throws: anything unexpected leaves targets to the frames.
 */
export async function readFromData(targets: VisitTarget[], deps: DataDeps, readers: DataReader[]): Promise<{ read: DataRead[]; rest: VisitTarget[] }> {
  const candidates = targets.filter((t) => t.mode === 'due' && t.lti);
  if (candidates.length === 0 || readers.length === 0) return { read: [], rest: targets };
  const d = { ...deps, cache: deps.cache ?? {} };
  try {
    const le = await leVersion(d);
    if (!le) return { read: [], rest: targets };
    const ous = [...new Set(candidates.map((t) => t.lti!.ou))];
    const byCourse = new Map(await Promise.all(ous.map(async (ou) => [ou, await courseLinks(d, le, ou).catch(() => new Map<number, LtiLink>())] as const)));
    const linked: Linked[] = [];
    for (const t of candidates) {
      const link = byCourse.get(t.lti!.ou)?.get(t.lti!.linkId);
      if (link) linked.push({ target: t, link });
    }
    if (linked.length === 0) return { read: [], rest: targets };
    const results = await Promise.all(
      readers.map((r) =>
        r(linked, d).catch((e: unknown) => {
          console.warn('DueBoard: a platform could not be read from its data', e);
          return [] as DataRead[];
        }),
      ),
    );
    const read: DataRead[] = [];
    const done = new Set<VisitTarget>();
    for (const r of results.flat()) {
      if (done.has(r.target)) continue;
      done.add(r.target);
      read.push(r);
    }
    return { read, rest: targets.filter((t) => !done.has(t)) };
  } catch (e) {
    console.warn('DueBoard: platform data could not be read', e);
    return { read: [], rest: targets };
  }
}
