import type { StoreShape } from '../core/types';
import type { AchieveRead } from '../visits/achieveApi';
import type { FrameRunOptions, FrameVisitDone } from '../visits/frameRunner';
import type { VisitLogEntry } from '../visits/runner';
import { applyOutcomes, type VisitOutcome, type VisitTarget } from '../visits/schedule';

/** Which platform a target belongs to for frame memory and for "one platform at a time". */
export function frameKey(t: VisitTarget, captured: StoreShape['captured']): string {
  return t.platform ?? captured[t.key]?.platform ?? `course:${t.courseId}`;
}

export interface VisitPassDeps {
  load(): Promise<StoreShape>;
  save(patch: Partial<StoreShape>): Promise<void>;
  now(): Date;
  frames(targets: VisitTarget[], opts: FrameRunOptions): Promise<FrameVisitDone[]>;
  /** Reads some targets from a platform's own JSON first; the rest go to hidden frames. */
  direct?(targets: VisitTarget[]): Promise<{ read: AchieveRead[]; rest: VisitTarget[] }>;
  signedIn(): Promise<boolean>;
  progress(done: number, total: number): void;
  log(e: VisitLogEntry): void;
}

/** Read every platform in hidden frames only. Never create tabs or windows, even for legacy settings. */
export async function runVisitPass(deps: VisitPassDeps, targets: VisitTarget[]): Promise<VisitOutcome[]> {
  if (targets.length === 0) return [];
  const start = await deps.load();
  const keys = new Map(targets.map((t) => [t.key, frameKey(t, start.captured)]));
  const final: VisitOutcome[] = [];
  let chain: Promise<void> = Promise.resolve();
  const record = (outcome: VisitOutcome, log: VisitLogEntry) => {
    const save = chain.then(async () => {
      const store = await deps.load();
      await deps.save(applyOutcomes(store, targets, [outcome], deps.now()));
      final.push(outcome);
      deps.log(log);
      deps.progress(final.length, total);
    });
    chain = save.catch(() => undefined);
    return save;
  };
  let rest = targets;
  let total = targets.length;
  if (deps.direct) {
    const direct = await deps.direct(targets).catch(() => ({ read: [], rest: targets }));
    // Targets that may only be read from data and were not: nothing more to try this run.
    rest = direct.rest.filter((t) => !t.dataOnly);
    total = direct.read.length + rest.length;
    for (const r of direct.read) await record(r.outcome, r.log).catch(() => undefined);
  } else {
    rest = targets.filter((t) => !t.dataOnly);
    total = rest.length;
  }
  try {
    if (rest.length > 0)
      await deps.frames(rest, {
        keyOf: (t) => keys.get(t.key) ?? frameKey(t, start.captured),
        signedIn: deps.signedIn,
        // Ignore old skipUntil/session.frame verdicts: they meant "use a window", which is no longer allowed.
        onDone: (d) => record(d.outcome, d.log),
      });
  } catch (e) {
    console.warn('DueBoard: background reading stopped early', e);
  }
  await chain;
  deps.progress(final.length, total);
  return final;
}
