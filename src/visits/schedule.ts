import { buildDashboard, titleDue } from '../core/dashboard';
import { syllabusDue } from '../syllabus/sources';
import { launchLinks, platformsInBrightspace } from '../core/platforms';
import { platformByHost, platformById, platformByTitle } from '../core/platformRegistry';
import { originAllowed } from '../core/permissions';
import { brightspaceSsoLaunch } from '../core/brightspaceSso';

export { originAllowed };
import type { CapturedDue, CheckAnswer, CompletionRecord, Item, RawItem, StoreShape } from '../core/types';
import type { FoundDue } from './finders/types';
import type { ListedTitle } from './frame/protocol';
import { SCHOOL } from '../schools';

export { applyOutcomes } from './apply';

export type Trigger = 'auto' | 'manual';
export interface VisitTarget {
  /** 'brightspace:topic:123', 'gradescope:session', 'pearson:session', 'syllabus:<ou>' */
  key: string;
  title: string;
  courseId: string;
  /** The Brightspace launch link the visit opens as a full page. */
  launchUrl: string;
  /** A link to read ahead to learn which site the launch goes to, when it differs from launchUrl. */
  probeUrl?: string;
  /** Registry id guessed from the title or link. */
  platform?: string;
  /** 'check': read whether past-due work was handed in (and its score), not its date. */
  mode: 'due' | 'session' | 'syllabus' | 'check';
  /** Titles to look for on the page, with their keys, for frame visits that list several assignments at once. */
  titles?: ListedTitle[];
  /** The Brightspace LTI link behind the launch: its course (org unit) and link id. */
  lti?: { ou: string; linkId: number };
  /** Read only from the platform's own data, never opened in a frame (its title already gives a date). */
  dataOnly?: true;
}
export type VisitOutcome =
  /** exact: read from the platform's own data, so it wins over a date in the title. */
  | { key: string; status: 'found'; found: FoundDue; host: string; check?: CheckAnswer; exact?: true }
  /** A check visit read the page in full: its answer, or null when the page did not say. */
  | { key: string; status: 'checked'; check: CheckAnswer | null; host: string }
  | { key: string; status: 'none'; host: string }
  | { key: string; status: 'failed'; reason: 'timeout' | 'error' | 'unknown' | 'frame' }
  | { key: string; status: 'needs_permission'; host: string }
  | { key: string; status: 'text'; lines: string[]; host: string }
  | { key: string; status: 'landed'; host: string; via?: 'frame'; sessionHtml?: string }
  | { key: string; status: 'signed_out' };

const H = 3_600_000;
/** Opening these could start a timed or proctored attempt; they are never opened automatically. */
const NEVER_OPEN = /\b(quiz(?:zes)?|exams?|midterms?|tests?)\b/i;
/** The most visits one run plans (frame visits are cheap; the visit window takes WINDOW_MAX of them). */
export const MAX_VISITS = 60;
/** The most visits the visit window opens in one run. */
export const WINDOW_MAX = 25;
/** The most titles one frame visit looks for on a page. */
const MAX_TITLES = 40;
/** How long past its title's date a homework's own data is still read (an extension may move it). */
const DATA_ONLY_PAST_MS = 14 * 24 * H;
/** The most check visits one run plans, after the due-date visits. */
export const MAX_CHECKS = 15;
/** Finished (or not handed in) work due this recently is read again daily: regrades, late hand-ins. */
const RECHECK_DAYS = 14;

/** When a captured entry is due for another visit; null = not now. Lower rank goes first. */
function rank(c: CapturedDue | undefined, now: number, trigger: Trigger, granted: string[]): number | null {
  if (!c) return 0;
  // It landed on a platform DueBoard reads on its own (Gradescope, Pearson), and that page shows no date: its dates
  // come from that platform's own reading, so the link is not opened again.
  if (!c.dueAt && platformById(c.platform)?.reader === 'fetch') return null;
  if (c.blocked) return originAllowed(granted, c.blocked) ? 0 : null;
  if (c.dueAt && Date.parse(c.dueAt) < now) return null;
  const age = now - Date.parse(c.checkedAt);
  const stamp = Date.parse(c.checkedAt) || 0;
  if ((c.failures ?? 0) >= 3) return trigger === 'manual' && age > H ? 1 + stamp : null;
  if ((c.failures ?? 0) >= 1) return age > 6 * H ? 1 + stamp : null;
  if (c.dueAt) {
    // Dates rarely move: one more than 3 days off is read again every 3 days, a nearer one daily.
    const every = Date.parse(c.dueAt) - now > 72 * H ? 72 * H : 24 * H;
    return age > every ? 1 + stamp : null;
  }
  if ((c.misses ?? 0) < 3) return age > 24 * H ? 1 + stamp : null;
  return trigger === 'manual' && age > H ? 1 + stamp : null;
}

/**
 * When an item's page is due for a check of whether it was handed in; null = not now. Lower rank goes first. Unknown
 * work is read daily, and after 3 reads with no answer only on Refresh; known work due in the last 14 days daily
 * (regrades, late hand-ins); older known work never.
 */
function checkRank(rec: CompletionRecord | undefined, dueMs: number, now: number, trigger: Trigger, failed?: { at: string; n: number }): number | null {
  // Launches that never reached a page back off like due-date visits: after 6 h, and after 3 failures only on Refresh.
  if (failed) {
    const since = now - (Date.parse(failed.at) || 0);
    if (failed.n >= 3) {
      if (!(trigger === 'manual' && since > H)) return null;
    } else if (since <= 6 * H) return null;
  }
  if (!rec) return 0;
  const age = now - (Date.parse(rec.checkedAt) || 0);
  const stamp = Date.parse(rec.checkedAt) || 0;
  if (rec.state === 'unknown') {
    if ((rec.tries ?? 0) >= 3) return trigger === 'manual' && age > H ? 1 + stamp : null;
    return age > 24 * H ? 1 + stamp : null;
  }
  if (now - dueMs > RECHECK_DAYS * 24 * H) return null;
  return age > 24 * H ? 1 + stamp : null;
}

/**
 * Past-due platform homework whose page may say whether it was handed in: Brightspace launch topics, not quizzes or
 * exams, not platforms read on their own (Gradescope, Pearson), not work the student ticked or un-ticked.
 */
function checkTargets(dash: { items: Item[] }, raw: Map<string, RawItem>, store: StoreShape, now: Date, trigger: Trigger, granted: string[], skip: Set<string>): VisitTarget[] {
  const ranked: { target: VisitTarget; rank: number; due: number }[] = [];
  const nowMs = now.getTime();
  for (const item of dash.items) {
    if (!item.dueAt || item.doneByUser) continue;
    const due = Date.parse(item.dueAt);
    if (!(due < nowMs)) continue;
    if (item.sourceKeys.some((k) => store.userState.notDone[k] || store.userState.done[k])) continue;
    const key = item.sourceKeys.find((k) => k.startsWith('brightspace:topic:') && raw.get(k)?.launchUrl);
    if (!key || skip.has(key)) continue;
    const r = raw.get(key)!;
    if (NEVER_OPEN.test(r.title)) continue;
    const seen = store.captured[key]?.platform;
    const platform = platformByTitle(r.title) ?? (seen ? platformById(seen) : undefined);
    if (platform && (platform.reader === 'fetch' || platform.reader === 'none' || platform.neverOpen)) continue;
    if (platform && platform.hosts.length > 0 && !platform.hosts.every((h) => originAllowed(granted, h.replace(/^\*\./, '')))) continue;
    const rec = store.completion[key];
    // Done through another source (Brightspace's dropbox or gradebook, a merged platform): nothing to read here.
    if (item.submitted && rec?.state !== 'done') continue;
    const n = checkRank(rec, due, nowMs, trigger, store.visitState.checkFailures?.[key]);
    if (n === null) continue;
    const target: VisitTarget = { key, title: r.title, courseId: item.courseId, launchUrl: r.launchUrl!, mode: 'check' };
    if (platform) target.platform = platform.id;
    ranked.push({ target, rank: n, due });
  }
  ranked.sort((a, b) => a.rank - b.rank || b.due - a.due);
  return ranked.slice(0, MAX_CHECKS).map((r) => r.target);
}

const SESSION_SOURCES = ['brightspace', 'gradescope', 'pearson'] as const;
const LABEL: Record<(typeof SESSION_SOURCES)[number], string> = { brightspace: 'Brightspace', gradescope: 'Gradescope', pearson: 'Pearson' };

/**
 * Platforms DueBoard reads in the background (Gradescope, Pearson) sign the student in through Brightspace. When one
 * reports "signed out" and any course has its Brightspace entry, that entry is opened once to sign back in: at most
 * every 6 h automatically, at once on Refresh; after 3 attempts that didn't help, on Refresh only.
 */
function sessionTargets(store: StoreShape, now: Date, trigger: Trigger): VisitTarget[] {
  const links = launchLinks(store);
  const out: VisitTarget[] = [];
  for (const src of SESSION_SOURCES) {
    const last = store.visitState.sessions?.[src];
    // Back off failed renewals, but renew again immediately if a previously successful session expires.
    if (last && last.failures > 0 && trigger !== 'manual' && now.getTime() - Date.parse(last.at) < 6 * H) continue;
    if (last && last.failures >= 3 && trigger !== 'manual') continue;
    const meta = store.syncMeta[src];
    const err = meta?.lastError;
    if (err?.reason !== 'not_logged_in') continue;
    if (meta?.lastSuccess && Date.parse(meta.lastSuccess) >= Date.parse(err.at)) continue;
    const url = src === 'brightspace' ? brightspaceSsoLaunch(store.brightspaceSso) ?? `${SCHOOL.brightspace}/d2l/home` : links[src] ?? seenLaunch(store, src);
    if (url) out.push({ key: `${src}:session`, title: LABEL[src], courseId: '', launchUrl: url, platform: src, mode: 'session' });
  }
  return out;
}

/**
 * A Brightspace homework launch an earlier visit saw land on `src`, for courses whose launches are titled after the
 * work ("Project #14") rather than the platform. Quizzes and exams are never opened.
 */
function seenLaunch(store: StoreShape, src: (typeof SESSION_SOURCES)[number]): string | undefined {
  // An ambiguous or explicitly separated MyLab course must not fall back to a random homework launch.
  if (src === 'pearson' && platformsInBrightspace(store).includes(src)) return undefined;
  const seen = new Map<string, string>();
  for (const r of store.snapshots.brightspace?.items ?? []) {
    if (!r.launchUrl || NEVER_OPEN.test(r.title)) continue;
    if (store.captured[`brightspace:${r.sourceItemId}`]?.platform !== src) continue;
    if (src !== 'pearson') return r.launchUrl;
    if (!seen.has(r.sourceCourseId)) seen.set(r.sourceCourseId, r.launchUrl);
  }
  return seen.size === 1 ? seen.values().next().value : undefined;
}

/**
 * Which homework launches to open in the visit window this run. Candidates are undated Brightspace launch items (or
 * ones dated by an earlier visit); the captured entry decides when each is due again. See spec 3.2.
 */
export function dueVisits(store: StoreShape, now: Date, trigger: Trigger, granted: string[]): VisitTarget[] {
  const mode = store.settings.visits;
  if (mode === 'off' || (mode === 'manual' && trigger === 'auto')) return [];

  const raw = new Map<string, RawItem>();
  for (const r of store.snapshots.brightspace?.items ?? []) raw.set(`brightspace:${r.sourceItemId}`, r);

  const dash = buildDashboard(
    { snapshots: store.snapshots, manualItems: store.manualItems, manualLinks: store.manualLinks, userState: store.userState, captured: store.captured, completion: store.completion },
    now,
    { includeHidden: true },
  );
  const ranked: { target: VisitTarget; rank: number }[] = [];
  const dataOnly: VisitTarget[] = [];
  for (const item of dash.items) {
    // A score is not a deadline. Backfill missing dates even for automatically completed homework.
    if (item.doneByUser || (item.submitted && item.dueAt)) continue;
    const key = item.sourceKeys.find((k) => k.startsWith('brightspace:topic:') && raw.get(k)?.launchUrl);
    // A homework whose title says when it is due is never opened. Behind an LTI link, its platform's own data (read
    // without opening anything) may still give the exact time or this student's extension: until two weeks past due.
    const titled = key !== undefined && raw.get(key)!.ltiLinkId !== undefined && titleDue(raw.get(key)!.title, now) !== undefined;
    if (titled && item.dueAt && Date.parse(item.dueAt) < now.getTime() - DATA_ONLY_PAST_MS) continue;
    if (item.dueAt && item.dueFrom !== 'platform' && !titled) continue;
    if (!key) continue;
    const r = raw.get(key)!;
    if (NEVER_OPEN.test(r.title)) continue;
    const platform = platformByTitle(r.title);
    if (platform && (platform.reader === 'fetch' || platform.reader === 'none' || platform.neverOpen)) continue;
    // A known platform is visited only with access to its sites; an unknown one (or one with no known host) is
    // visited to learn its site.
    if (platform && platform.hosts.length > 0 && !platform.hosts.every((h) => originAllowed(granted, h.replace(/^\*\./, '')))) continue;
    const n = rank(store.captured[key], now.getTime(), trigger, granted);
    if (n === null) continue;
    // Opened as a full page (like "Open in new window"): platforms refuse to show inside Brightspace's own frame.
    const target: VisitTarget = { key, title: r.title, courseId: item.courseId, launchUrl: r.launchUrl!, mode: 'due' };
    if (platform) target.platform = platform.id;
    if (r.ltiLinkId !== undefined) target.lti = { ou: r.sourceCourseId, linkId: r.ltiLinkId };
    if (titled) {
      target.dataOnly = true;
      dataOnly.push(target);
    } else ranked.push({ target, rank: n });
  }
  ranked.sort((a, b) => a.rank - b.rank);
  const syllabi = syllabusDue(store, now)
    .filter((src) => src.kind === 'visit')
    .map((src): VisitTarget => {
      const t: VisitTarget = { key: `syllabus:${src.ou}`, title: src.title, courseId: `brightspace:${src.ou}`, launchUrl: src.url, mode: 'syllabus' };
      const def = platformByHost(new URL(src.url).hostname);
      if (def) t.platform = def.id;
      return t;
    });
  const dueTargets = [...ranked.map((r) => r.target), ...syllabi];
  const checks = checkTargets(dash, raw, store, now, trigger, granted, new Set(dueTargets.map((t) => t.key)));
  const out = [...dueTargets, ...checks].slice(0, MAX_VISITS);
  // Read without a frame, so not counted against the visit limit. A check of the same item this run goes first.
  const checking = new Set(checks.map((t) => t.key));
  // One visit to a course page can date every assignment it lists: each homework target gets its course's titles.
  const due = out.filter((t) => t.mode === 'due');
  for (const t of due) {
    // The target itself first, so one past the cap still looks for its own title.
    const same = due.filter((o) => o.courseId === t.courseId && o !== t);
    t.titles = [t, ...same.slice(0, MAX_TITLES - 1)].map((o) => ({ key: o.key, title: o.title }));
  }
  return [...sessionTargets(store, now, trigger), ...out, ...dataOnly.filter((t) => !checking.has(t.key))];
}
