import type { StoreShape } from '../core/types';

export interface WindowlessDeps {
  windowCount(): Promise<number>;
  now(): Date;
  save(patch: Partial<StoreShape>): Promise<void>;
}

/** What started an automatic sync: the regular alarm (or its retries), or the browser opening. */
export type AutoSyncTrigger = 'alarm' | 'startup';

/**
 * After an automatic sync: with no Chrome window open, save the time as proof that Chrome kept running in the
 * background (Windows quits Chrome with its last window unless it may). A sync started by the browser opening proves
 * nothing (its windows may not be restored yet). Returns whether it saved; never throws.
 */
export async function recordWindowlessSync(deps: WindowlessDeps, trigger: AutoSyncTrigger): Promise<boolean> {
  if (trigger === 'startup') return false;
  try {
    if ((await deps.windowCount()) !== 0) return false;
    await deps.save({ keepRunning: { windowlessAt: deps.now().toISOString() } });
    return true;
  } catch {
    return false;
  }
}
