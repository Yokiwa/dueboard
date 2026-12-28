import { describe, it, expect, vi } from 'vitest';
import { frameKey, runVisitPass, type VisitPassDeps } from '../../src/background/visitPass';
import { PLATFORMS } from '../../src/core/platformRegistry';
import { migrate } from '../../src/storage/store';
import type { StoreShape } from '../../src/core/types';
import { type VisitOutcome, type VisitTarget } from '../../src/visits/schedule';
import type { FrameRunOptions, FrameVisitDone } from '../../src/visits/frameRunner';
import type { VisitLogEntry } from '../../src/visits/runner';

const now = new Date('2026-11-07T12:00:00Z');
const B = 'https://purdue.brightspace.com';
const t = (n: number | string, extra: Partial<VisitTarget> = {}): VisitTarget => ({
  key: `brightspace:topic:${n}`, title: `Homework ${n}`, courseId: '1', launchUrl: `${B}/launch/${n}`, mode: 'due', platform: 'aleks', ...extra,
});
const found = (n: number | string): VisitOutcome => ({ key: `brightspace:topic:${n}`, status: 'found', host: 'www.aleks.com', found: { title: `Homework ${n}`, dueAt: '2026-11-10T04:59:00.000Z', evidence: 'Due Nov 9' } });
const none = (n: number | string): VisitOutcome => ({ key: `brightspace:topic:${n}`, status: 'none', host: 'www.aleks.com' });
const blocked = (n: number | string): VisitOutcome => ({ key: `brightspace:topic:${n}`, status: 'failed', reason: 'frame' });
const log = (target: VisitTarget): VisitLogEntry => ({ at: now.toISOString(), key: target.key, title: target.title, opened: 'x', frames: [], result: 'none', mode: 'frame' });
const done = (target: VisitTarget, outcome: VisitOutcome, fallback = false): FrameVisitDone => ({ target, outcome, fallback, listed: [], log: log(target) });

function setup(over: { store?: StoreShape; frames?: VisitPassDeps['frames'] } = {}) {
  let store = over.store ?? migrate({});
  const saves: Partial<StoreShape>[] = [];
  const progress: [number, number][] = [];
  const logs: VisitLogEntry[] = [];
  const deps: VisitPassDeps = {
    load: async () => store,
    save: async (p) => {
      saves.push(p);
      store = { ...store, ...p };
    },
    now: () => now,
    frames: over.frames ?? (async () => []),
    signedIn: async () => true,
    progress: (d, n) => void progress.push([d, n]),
    log: (e) => void logs.push(e),
  };
  return { deps, saves, progress, logs, get store() { return store; } };
}

/** Frames that report the scripted results, in order, each through onDone. */
const scripted = (results: (t: VisitTarget[]) => FrameVisitDone[]): VisitPassDeps['frames'] => async (targets, opts: FrameRunOptions) => {
  const out = results(targets);
  for (const d of out) await opts.onDone(d);
  return out;
};

describe('frameKey', () => {
  it('prefers the target platform, then the captured platform, then the course', () => {
    const captured = { 'brightspace:topic:1': { itemKey: 'brightspace:topic:1', title: 'x', dueAt: null, platform: 'wiley', via: 'visit' as const, checkedAt: now.toISOString() } };
    expect(frameKey(t(1), captured)).toBe('aleks');
    expect(frameKey(t(1, { platform: undefined }), captured)).toBe('wiley');
    expect(frameKey(t(2, { platform: undefined }), captured)).toBe('course:1');
  });
});

describe('hidden-only visit pass', () => {
  it.each(PLATFORMS.filter((p) => p.reader !== 'none'))('never falls back for $label, even with legacy window settings and skip memory', async (platform) => {
    const target = t(1, { platform: platform.id });
    const store = migrate({ settings: { windowFallback: true }, visitState: { frame: { [platform.id]: { blocked: 0, skipUntil: '2099-01-01' } } } });
    // Also guard callers passing an unmigrated store.
    store.settings.windowFallback = true;
    const windows = vi.fn();
    const frames = vi.fn(scripted(() => [done(target, blocked(1), true)]));
    const s = setup({ store, frames });
    Object.assign(s.deps, { windows });
    expect(await runVisitPass(s.deps, [target])).toEqual([blocked(1)]);
    expect(frames.mock.calls[0]![0]).toEqual([target]);
    expect(windows).not.toHaveBeenCalled();
    expect(s.store.captured[target.key]?.failures).toBe(1);
    expect(s.progress.at(-1)).toEqual([1, 1]);
  });

  it('retries a session previously marked as frame-failed without opening a window', async () => {
    const target = t(1, { mode: 'session', platform: 'pearson' });
    const frames = vi.fn(scripted(() => [done(target, blocked(1), true)]));
    const s = setup({ store: migrate({ visitState: { sessions: { pearson: { frame: 'failed' } } } }), frames });
    await runVisitPass(s.deps, [target]);
    expect(frames.mock.calls[0]![0]).toEqual([target]);
  });

  it('serializes concurrent saves and preserves an earlier date when a frame fails', async () => {
    const targets = [t(1), t(2)];
    const s = setup({ frames: async (_ts, opts) => {
      await Promise.all(targets.map((target, i) => opts.onDone(done(target, found(i + 1)))));
      return [];
    } });
    await runVisitPass(s.deps, targets);
    expect(Object.keys(s.store.captured)).toHaveLength(2);
    s.deps.frames = scripted(() => [done(targets[0]!, blocked(1), true)]);
    await runVisitPass(s.deps, [targets[0]!]);
    expect(s.store.captured[targets[0]!.key]?.dueAt).toBe('2026-11-10T04:59:00.000Z');
    expect(s.store.captured[targets[0]!.key]?.failures).toBe(1);
  });

  it('saves results as they arrive, including when a run stops early', async () => {
    const s = setup({ frames: async (_ts, opts) => {
      await opts.onDone(done(t(1), found(1)));
      expect(s.store.captured[t(1).key]?.dueAt).toBeTruthy();
      throw new Error('frame host lost');
    } });
    expect(await runVisitPass(s.deps, [t(1), t(2)])).toEqual([found(1)]);
    expect(s.progress.at(-1)).toEqual([1, 2]);
  });

  it('does not start a frame host when there are no targets', async () => {
    const frames = vi.fn(async () => []);
    const s = setup({ frames });
    expect(await runVisitPass(s.deps, [])).toEqual([]);
    expect(frames).not.toHaveBeenCalled();
  });
});

describe('platform data before frames', () => {
  it.each(['extended', 'unchanged', 'offline'])('keeps the exact date and the submission check independent when the platform is %s', async (result) => {
    const date = t(1, { platform: 'achieve', dataOnly: true, lti: { ou: '1', linkId: 1 } });
    const check = t(1, { platform: 'achieve', mode: 'check' });
    const old = '2026-11-05T04:59:00.000Z';
    const next = result === 'extended' ? '2026-11-10T04:59:00.000Z' : old;
    const store = migrate({ captured: { [date.key]: { title: date.title, dueAt: old, checkedAt: old, exact: true, platform: 'achieve', via: 'visit' } } });
    const host = 'achieve.macmillanlearning.com';
    const frames = vi.fn(scripted(ts => ts.map(x => done(x, { key: x.key, status: 'checked', check: null, host }))));
    const s = setup({ store, frames });
    s.deps.direct = async () => {
      if (result === 'offline') throw new Error('offline');
      const outcome: VisitOutcome = { key: date.key, status: 'found', exact: true, host, found: { title: date.title, dueAt: next, evidence: 'Due' } };
      return { read: [{ target: date, outcome, log: { ...log(date), mode: 'api' } }], rest: [check] };
    };
    await runVisitPass(s.deps, [check, date]);
    expect(s.store.captured[date.key]).toMatchObject({ dueAt: next, exact: true, checkedAt: now.toISOString(), failures: result === 'offline' ? 1 : 0 });
    if (result === 'extended') {
      expect(frames).not.toHaveBeenCalled();
      expect(s.store.completion[date.key]).toBeUndefined();
      expect(s.progress.at(-1)).toEqual([1, 1]);
    } else {
      expect(frames).toHaveBeenCalledWith([check], expect.anything());
      expect(s.store.completion[date.key]?.state).toBe('unknown');
      expect(s.progress.at(-1)).toEqual([2, 2]);
    }
  });

  it('records what was read directly and sends only the rest to hidden frames', async () => {
    const a = t(1, { platform: undefined, lti: { ou: '9', linkId: 41 } });
    const b = t(2);
    const sent: string[] = [];
    const s = setup({ frames: scripted((ts) => { sent.push(...ts.map((x) => x.key)); return ts.map((x) => done(x, found(2))); }) });
    s.deps.direct = async () => ({ read: [{ target: a, outcome: { ...found(1), host: 'achieve.macmillanlearning.com' }, log: { ...log(a), mode: 'api' } }], rest: [b] });
    const out = await runVisitPass(s.deps, [a, b]);
    expect(sent).toEqual([b.key]);
    expect(out.map((o) => o.key)).toEqual([a.key, b.key]);
    expect(s.store.captured[a.key]?.dueAt).toBe('2026-11-10T04:59:00.000Z');
    expect(s.logs[0]?.mode).toBe('api');
  });

  it('never frames a data-only target that the data did not answer', async () => {
    const a = t(1, { dataOnly: true });
    const b = t(2);
    const frames = vi.fn(scripted((ts) => ts.map((x) => done(x, found(2)))));
    const s = setup({ frames });
    s.deps.direct = async (ts) => ({ read: [], rest: ts });
    const out = await runVisitPass(s.deps, [a, b]);
    expect(frames).toHaveBeenCalledWith([b], expect.anything());
    expect(out.map((o) => o.key)).toEqual([b.key]);
    expect(s.progress.at(-1)).toEqual([1, 1]);

    const s2 = setup({ frames: vi.fn(async () => []) });
    await runVisitPass(s2.deps, [a]);
    expect(s2.deps.frames).not.toHaveBeenCalled();
  });

  it('opens no frame when everything was read directly, and frames everything when the direct read throws', async () => {
    const a = t(1);
    const frames = vi.fn(async () => []);
    const s = setup({ frames });
    s.deps.direct = async () => ({ read: [{ target: a, outcome: found(1), log: log(a) }], rest: [] });
    await runVisitPass(s.deps, [a]);
    expect(frames).not.toHaveBeenCalled();

    const s2 = setup({ frames });
    s2.deps.direct = async () => { throw new Error('offline'); };
    await runVisitPass(s2.deps, [a]);
    expect(frames).toHaveBeenCalledWith([a], expect.anything());
  });
});
