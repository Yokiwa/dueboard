import type { StoreShape } from '../core/types';

export interface WindowlessDeps {
  windowCount(): Promise<number>;
  now(): Date;
  save(patch: Partial<StoreShape>): Promise<void>;
}

/**
 * After an automatic sync: with no Chrome window open, save the time as proof that Chrome kept running in the
 * background (Windows quits Chrome with its last window unless it may). Returns whether it saved; never throws.
 */
export async function recordWindowlessSync(deps: WindowlessDeps): Promise<boolean> {
  try {
    if ((await deps.windowCount()) !== 0) return false;
    await deps.save({ keepRunning: { windowlessAt: deps.now().toISOString() } });
    return true;
  } catch {
    return false;
  }
}
