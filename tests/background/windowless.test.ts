import { describe, expect, it, vi } from 'vitest';
import { recordWindowlessSync } from '../../src/background/windowless';

const at = new Date('2026-12-10T03:00:00Z');
const deps = (count: () => Promise<number>) => ({ windowCount: count, now: () => at, save: vi.fn(async () => {}) });

describe('recordWindowlessSync', () => {
  it('records the time when the sync ran with no Chrome window open', async () => {
    const d = deps(async () => 0);
    expect(await recordWindowlessSync(d, 'alarm')).toBe(true);
    expect(d.save).toHaveBeenCalledWith({ keepRunning: { windowlessAt: '2026-12-10T03:00:00.000Z' } });
  });
  it('records nothing while a window is open', async () => {
    const d = deps(async () => 1);
    expect(await recordWindowlessSync(d, 'alarm')).toBe(false);
    expect(d.save).not.toHaveBeenCalled();
  });
  it('does not record when the window count fails', async () => {
    const d = deps(async () => {
      throw new Error('shutting down');
    });
    expect(await recordWindowlessSync(d, 'alarm')).toBe(false);
    expect(d.save).not.toHaveBeenCalled();
  });
  it('does not record a sync started by the browser opening: windows may not be restored yet', async () => {
    const d = deps(async () => 0);
    expect(await recordWindowlessSync(d, 'startup')).toBe(false);
    expect(d.save).not.toHaveBeenCalled();
  });
  it('does not throw when saving fails', async () => {
    const d = {
      ...deps(async () => 0),
      save: vi.fn(async () => {
        throw new Error('quota');
      }),
    };
    expect(await recordWindowlessSync(d, 'alarm')).toBe(false);
  });
});
