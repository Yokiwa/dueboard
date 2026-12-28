import { describe, it, expect, beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { runSync, isStale } from '../../src/sync/runSync';
import { loadStore, saveSnapshot } from '../../src/storage/store';
import { buildDashboard } from '../../src/core/dashboard';
import { domGradescopeParser } from '../../src/connectors/gradescope/parse';
import type { Connector, ConnectorResult, SourceId } from '../../src/core/types';

const okResult = (n: number): ConnectorResult => ({
  ok: true,
  courses: [{ source: 'brightspace', sourceCourseId: String(n), name: `C${n}`, code: null, url: 'u' }],
  items: [],
  links: [],
  partial: [],
});
const connector = (id: SourceId, result: ConnectorResult, delayMs = 0, counter?: { n: number }): Connector => ({
  id,
  fetchAll: async () => {
    if (counter) counter.n++;
    await new Promise((r) => setTimeout(r, delayMs));
    return result;
  },
});
const at = () => new Date('2026-11-04T17:00:00.000Z');

describe('runSync', () => {
  beforeEach(() => fakeBrowser.reset());

  it('success saves snapshot and lastSuccess for every source', async () => {
    const report = await runSync([connector('brightspace', okResult(1)), connector('gradescope', okResult(2), 5)], at);
    expect(report).toEqual({ brightspace: 'ok', gradescope: 'ok' });
    const s = await loadStore();
    expect(s.snapshots.brightspace?.courses[0]?.sourceCourseId).toBe('1');
    expect(s.snapshots.gradescope?.courses[0]?.sourceCourseId).toBe('2');
    expect(s.snapshots.brightspace?.syncedAt).toBe('2026-11-04T17:00:00.000Z');
    expect(s.syncMeta.gradescope?.lastSuccess).toBe('2026-11-04T17:00:00.000Z');
  });

  it("the snapshot keeps the connector's meetings", async () => {
    const meetings = [{ source: 'brightspace' as const, sourceId: 'event:5', sourceCourseId: '1', title: 'Lec21', startAt: '2026-11-16T14:30:00.000Z', endAt: '2026-11-16T15:20:00.000Z', url: 'u' }];
    await runSync([connector('brightspace', { ...okResult(1), meetings } as ConnectorResult)], at);
    expect((await loadStore()).snapshots.brightspace?.meetings).toEqual(meetings);
  });

  it('keeps ID-less Gradescope assignments separate during a partial refresh', async () => {
    const courses = ['12', '34'].map(id => ({
      source: 'gradescope' as const, sourceCourseId: id, name: 'Course ' + id, code: null, url: 'https://www.gradescope.com/courses/' + id,
    }));
    const row = (id: string) => domGradescopeParser.course(`
      <table id="assignments-student-table"><tbody><tr><th>HW 1</th>
        <td class="submissionStatus">No Submission</td>
        <td><time class="submissionTimeChart--dueDate" datetime="2026-11-05 23:59:00 -0500"></time></td>
      </tr></tbody></table>`, id)[0]!;
    await saveSnapshot('gradescope', { syncedAt: 'old', courses, items: [row('12'), row('34')], links: [], partial: [] });
    await runSync([connector('gradescope', { ok: true, courses, items: [row('12')], links: [], partial: ['34'] })], at);
    const d = buildDashboard(await loadStore(), at());
    expect(d.items.map(x => x.courseId).sort()).toEqual(['gradescope:12', 'gradescope:34']);
    expect(new Set(d.items.map(x => x.id)).size).toBe(2);
  });

  it('stores a gradebook failure without failing the sync and clears it on a later success', async () => {
    const gradebookFailures = [{ courseId: '1', status: 403 }];
    const report = await runSync([connector('brightspace', { ...okResult(1), gradebookFailures } as ConnectorResult)], at);
    expect(report).toEqual({ brightspace: 'ok' });
    expect((await loadStore()).snapshots.brightspace).toMatchObject({ partial: [], gradebookFailures });
    await runSync([connector('brightspace', okResult(1))], at);
    expect((await loadStore()).snapshots.brightspace?.gradebookFailures).toBeUndefined();
  });

  it('keeps each gradebook, and the last good one of a course whose gradebook could not be read this time', async () => {
    const book = (earned: number) => ({ rows: [{ id: '1', name: 'HW 1', isCategory: false, earned, possible: 10, weightedEarned: null, weightedPossible: null, weight: null }], final: null });
    const course = (n: number) => ({ source: 'brightspace' as const, sourceCourseId: String(n), name: `C${n}`, code: null, url: 'u' });
    const two = { ok: true as const, courses: [course(1), course(2)], items: [], links: [], partial: [] };
    await runSync([connector('brightspace', { ...two, gradebooks: { '1': book(9), '2': book(5) } } as ConnectorResult)], at);
    expect(Object.keys((await loadStore()).snapshots.brightspace?.gradebooks ?? {})).toEqual(['1', '2']);
    await runSync([connector('brightspace', { ...two, gradebooks: { '1': book(10) }, gradebookFailures: [{ courseId: '2', status: 'network' }] } as ConnectorResult)], at);
    const books = (await loadStore()).snapshots.brightspace?.gradebooks;
    expect(books?.['1']?.rows[0]?.earned).toBe(10);
    expect(books?.['2']?.rows[0]?.earned).toBe(5);
    // A course that is gone (term over) and did not fail drops its gradebook.
    await runSync([connector('brightspace', { ...okResult(1), gradebooks: { '1': book(10) } } as ConnectorResult)], at);
    expect(Object.keys((await loadStore()).snapshots.brightspace?.gradebooks ?? {})).toEqual(['1']);
  });

  it('failure keeps previous snapshot and records lastError', async () => {
    await saveSnapshot('gradescope', { syncedAt: 'old', courses: [], items: [], links: [], partial: [] });
    const report = await runSync([connector('gradescope', { ok: false, reason: 'not_logged_in', detail: 'redirect' })], at);
    expect(report).toEqual({ gradescope: 'not_logged_in' });
    const s = await loadStore();
    expect(s.snapshots.gradescope?.syncedAt).toBe('old');
    expect(s.syncMeta.gradescope?.lastError).toMatchObject({ reason: 'not_logged_in', detail: 'redirect' });
  });

  it('a throwing connector is recorded as network failure', async () => {
    const bad: Connector = { id: 'brightspace', fetchAll: async () => { throw new Error('boom'); } };
    expect(await runSync([bad], at)).toEqual({ brightspace: 'network' });
  });

  it('connectors run in parallel', async () => {
    const t0 = Date.now();
    await runSync([connector('brightspace', okResult(1), 50), connector('gradescope', okResult(2), 50)], at);
    expect(Date.now() - t0).toBeLessThan(90);
  });

  it('concurrent calls share one run', async () => {
    const counter = { n: 0 };
    const c = [connector('brightspace', okResult(1), 20, counter)];
    const [a, b] = await Promise.all([runSync(c, at), runSync(c, at)]);
    expect(counter.n).toBe(1);
    expect(a).toEqual(b);
    await runSync(c, at);
    expect(counter.n).toBe(2);
  });
});

describe('isStale', () => {
  const now = new Date('2026-11-04T17:00:00.000Z');
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();

  it('true when a source never synced', () => {
    expect(isStale({}, now)).toBe(true);
    expect(isStale({ brightspace: { lastSuccess: ago(1) } }, now)).toBe(true);
  });
  it('true when the oldest attempt is older than 5 min', () => {
    expect(isStale({ brightspace: { lastSuccess: ago(1) }, gradescope: { lastSuccess: ago(6) } }, now)).toBe(true);
  });
  it('false when every source was attempted recently, even if it failed', () => {
    expect(
      isStale({ brightspace: { lastSuccess: ago(2) }, gradescope: { lastSuccess: ago(90), lastError: { at: ago(1), reason: 'not_logged_in' } } }, now),
    ).toBe(false);
  });
});

describe('isStale with optional sources', () => {
  const now = new Date('2026-11-04T17:00:00.000Z');
  const recent = new Date(now.getTime() - 60_000).toISOString();
  it('ignores a source that was never set up (no meta) and checks it once it has meta', () => {
    const core = { brightspace: { lastSuccess: recent }, gradescope: { lastSuccess: recent } };
    expect(isStale(core, now)).toBe(false);
    expect(isStale({ ...core, pearson: { lastError: { at: new Date(now.getTime() - 3600_000).toISOString(), reason: 'not_logged_in' } } }, now)).toBe(true);
  });
});
