import { ALL_SOURCES, SOURCES, type Connector, type ConnectorFailureReason, type ConnectorResult, type RawItem, type SourceId, type StoreShape } from '../core/types';
import { loadStore, recordSyncError, recordSyncSuccess, saveSnapshot } from '../storage/store';

export type SyncReport = Partial<Record<SourceId, 'ok' | ConnectorFailureReason>>;

let inflight: Promise<SyncReport> | null = null;

/**
 * Runs every connector in parallel, then writes results one after another (storage writes are
 * read-modify-write, so parallel writes could drop a snapshot). Concurrent callers share one run.
 */
export function runSync(connectors: Connector[], now: () => Date = () => new Date()): Promise<SyncReport> {
  if (inflight) return inflight;
  inflight = (async () => {
    const results = await Promise.all(
      connectors.map(async (c): Promise<[SourceId, ConnectorResult]> => {
        try {
          return [c.id, await c.fetchAll()];
        } catch (e) {
          return [c.id, { ok: false, reason: 'network', detail: String(e) }];
        }
      }),
    );
    const report: SyncReport = {};
    const at = now().toISOString();
    const { snapshots: previous } = await loadStore();
    for (const [id, r] of results) {
      if (r.ok) {
        // Courses that failed this time keep what the last good sync knew about them.
        const prev = previous[id];
        const keep = new Set(r.partial);
        // A calendar that could not be read keeps its work from the last good sync, so it does not vanish until the next one.
        const kept = (i: RawItem) => keep.has(i.sourceCourseId) || (r.calendarFailed === true && i.sourceItemId.startsWith('event:'));
        const items = [...r.items, ...(prev?.items ?? []).filter((i) => kept(i) && !r.items.some((n) => n.sourceItemId === i.sourceItemId))];
        const meetings = r.calendarFailed && prev?.meetings ? prev.meetings : r.meetings;
        // A gradebook that could not be read this time keeps the last good one, so grades do not blink out.
        const failedBooks = new Set((r.gradebookFailures ?? []).map((f) => f.courseId));
        const gradebooks = { ...Object.fromEntries(Object.entries(prev?.gradebooks ?? {}).filter(([ou]) => failedBooks.has(ou) || keep.has(ou))), ...r.gradebooks };
        const links = [...r.links, ...(prev?.links ?? []).filter((l) => keep.has(l.sourceCourseId) && !r.links.some((n) => n.url === l.url && n.sourceCourseId === l.sourceCourseId))];
        // Never substitute the course sync time for a calendar success. This also covers
        // upgrades where old snapshots may already contain an unmarked stale calendar.
        const calendarLastSuccess = r.calendarFailed ? prev?.calendarLastSuccess : at;
        await saveSnapshot(id, {
          syncedAt: at, courses: r.courses, items, links, partial: r.partial,
          ...(id === 'brightspace' && r.calendarFailed ? { calendarFailed: true } : {}),
          ...(id === 'brightspace' && calendarLastSuccess ? { calendarLastSuccess } : {}),
          ...(r.syllabusSources ? { syllabusSources: r.syllabusSources } : {}),
          ...(meetings ? { meetings } : {}),
          ...(r.gradebookFailures?.length ? { gradebookFailures: r.gradebookFailures } : {}),
          ...(Object.keys(gradebooks).length ? { gradebooks } : {}),
        });
        await recordSyncSuccess(id, at);
        report[id] = 'ok';
      } else {
        await recordSyncError(id, r.reason, r.detail);
        report[id] = r.reason;
      }
    }
    return report;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/** True when any source was never tried, or the least recently tried one is older than maxAgeMs. */
export function isStale(syncMeta: StoreShape['syncMeta'], now: Date, maxAgeMs = 300_000): boolean {
  const sources = ALL_SOURCES.filter((s) => SOURCES.includes(s) || syncMeta[s]);
  for (const s of sources) {
    const meta = syncMeta[s];
    const attempts = [meta?.lastSuccess, meta?.lastError?.at].filter((x): x is string => Boolean(x)).map(Date.parse);
    if (attempts.length === 0) return true;
    if (now.getTime() - Math.max(...attempts) > maxAgeMs) return true;
  }
  return false;
}
