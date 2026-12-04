import { describe, it, expect, vi } from 'vitest';
import { retryAttempt, retryDelay, scheduleRetry, syncOnStartup, type RetryAlarms } from '../../src/background/autoSync';
import type { StoreShape } from '../../src/core/types';

const now = new Date('2026-12-04T09:00:00Z');
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
const syncedAgo = (m: number): StoreShape['syncMeta'] => ({
  brightspace: { lastSuccess: minutesAgo(m) },
  gradescope: { lastSuccess: minutesAgo(m) },
});

describe('syncOnStartup', () => {
  it('syncs when the browser opens after the last sync is more than 30 minutes old', async () => {
    const sync = vi.fn(async () => ({}));
    await syncOnStartup({ load: async () => ({ syncMeta: syncedAgo(45) }), sync, now: () => now });
    expect(sync).toHaveBeenCalledTimes(1);
  });
  it('does not sync again when the last sync is recent', async () => {
    const sync = vi.fn(async () => ({}));
    await syncOnStartup({ load: async () => ({ syncMeta: syncedAgo(10) }), sync, now: () => now });
    expect(sync).not.toHaveBeenCalled();
  });
});

describe('retryDelay', () => {
  it('retries soon after a sync that could not reach a site (still offline after waking)', () => {
    expect(retryDelay({ brightspace: 'network', gradescope: 'ok' }, 0)).toBe(1);
  });
  it('waits longer each time, then leaves it to the regular schedule', () => {
    const report = { brightspace: 'network' as const };
    expect([0, 1, 2, 3].map((a) => retryDelay(report, a))).toEqual([1, 5, 15, null]);
  });
  it('does not retry when every site was read', () => {
    expect(retryDelay({ brightspace: 'ok', gradescope: 'ok' }, 0)).toBeNull();
  });
  it('does not retry a signed-out or unreadable site: trying again soon would not change it', () => {
    expect(retryDelay({ brightspace: 'not_logged_in', gradescope: 'parse_error' }, 0)).toBeNull();
  });
});

describe('retryAttempt', () => {
  it('reads the attempt number from a retry alarm and ignores other alarms', () => {
    expect(retryAttempt('dueboard-sync-retry:2')).toBe(2);
    expect(retryAttempt('dueboard-sync')).toBeNull();
    expect(retryAttempt('dueboard-sync-retry:x')).toBeNull();
  });
});

describe('scheduleRetry', () => {
  const alarms = (existing: string[] = []): RetryAlarms & { created: [string, number][]; cleared: string[] } => {
    const created: [string, number][] = [];
    const cleared: string[] = [];
    return {
      created,
      cleared,
      names: async () => existing,
      clear: async (name) => void cleared.push(name),
      create: async (name, delay) => void created.push([name, delay]),
    };
  };

  it('sets one retry alarm for the next attempt after a network failure', async () => {
    const a = alarms();
    await scheduleRetry({ brightspace: 'network' }, 1, a);
    expect(a.created).toEqual([['dueboard-sync-retry:2', 5]]);
  });
  it('replaces a pending retry, so there is never more than one', async () => {
    const a = alarms(['dueboard-sync', 'dueboard-sync-retry:2']);
    await scheduleRetry({ brightspace: 'network' }, 0, a);
    expect(a.cleared).toEqual(['dueboard-sync-retry:2']);
    expect(a.created).toEqual([['dueboard-sync-retry:1', 1]]);
  });
  it('cancels a pending retry once a sync reads every site', async () => {
    const a = alarms(['dueboard-sync', 'dueboard-sync-retry:1']);
    await scheduleRetry({ brightspace: 'ok', gradescope: 'ok' }, 0, a);
    expect(a.cleared).toEqual(['dueboard-sync-retry:1']);
    expect(a.created).toEqual([]);
  });
});
