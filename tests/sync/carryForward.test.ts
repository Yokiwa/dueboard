import { describe, it, expect, beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { runSync } from '../../src/sync/runSync';
import { loadStore, saveSnapshot } from '../../src/storage/store';
import type { Connector, ConnectorResult, RawItem, RawMeeting } from '../../src/core/types';

const it0 = (id: string, course: string): RawItem => ({ source: 'brightspace', sourceItemId: id, sourceCourseId: course, title: id, type: 'assignment', dueAt: null, url: '', submitted: false });

describe('runSync carries partial courses forward (I1)', () => {
  beforeEach(() => fakeBrowser.reset());

  it('keeps the previous items and links of courses that failed this time', async () => {
    await saveSnapshot('brightspace', {
      syncedAt: 'old', courses: [], partial: [],
      items: [it0('old-a', '1'), it0('old-b', '2')],
      links: [{ source: 'brightspace', sourceCourseId: '2', title: 'Ed', url: 'https://edstem.org/x' }],
    });
    const c: Connector = {
      id: 'brightspace',
      fetchAll: async () => ({ ok: true, courses: [], items: [it0('new-a', '1')], links: [], partial: ['2'] }),
    };
    await runSync([c], () => new Date('2026-11-04T17:00:00Z'));
    const snap = (await loadStore()).snapshots.brightspace!;
    expect(snap.items.map((i) => i.sourceItemId).sort()).toEqual(['new-a', 'old-b']);
    expect(snap.links.map((l) => l.title)).toEqual(['Ed']);
    expect(snap.partial).toEqual(['2']);
  });
});

describe('runSync keeps the last good calendar when the calendar read fails', () => {
  beforeEach(() => fakeBrowser.reset());

  const ev = (id: string, course: string): RawItem => ({ ...it0(id, course), type: 'event', dueAt: '2026-11-05T04:59:00.000Z' });
  const meeting: RawMeeting = { source: 'brightspace', sourceId: 'event:50', sourceCourseId: '1', title: 'Lecture', startAt: '2026-11-05T14:30:00.000Z', endAt: '2026-11-05T15:20:00.000Z', url: 'u' };
  const seed = () => saveSnapshot('brightspace', {
    syncedAt: 'old', courses: [], partial: [], links: [],
    items: [it0('dropbox:1', '1'), ev('event:7', '1'), ev('event:8', '2')],
    meetings: [meeting],
  });
  const result = (extra: Partial<Extract<ConnectorResult, { ok: true }>>): Connector => ({
    id: 'brightspace',
    fetchAll: async () => ({ ok: true, courses: [], items: [it0('dropbox:1', '1')], links: [], partial: [], meetings: [], ...extra }),
  });

  it('keeps calendar work and meetings from the last sync when this sync could not read the calendar', async () => {
    await seed();
    await runSync([result({ calendarFailed: true })], () => new Date('2026-11-04T17:00:00Z'));
    const snap = (await loadStore()).snapshots.brightspace!;
    expect(snap.items.map((i) => i.sourceItemId).sort()).toEqual(['dropbox:1', 'event:7', 'event:8']);
    expect(snap.meetings).toEqual([meeting]);
  });

  it('does not keep a calendar entry twice when this sync still read it', async () => {
    await seed();
    await runSync([result({ calendarFailed: true, items: [it0('dropbox:1', '1'), ev('event:7', '1')] })], () => new Date('2026-11-04T17:00:00Z'));
    const snap = (await loadStore()).snapshots.brightspace!;
    expect(snap.items.map((i) => i.sourceItemId).sort()).toEqual(['dropbox:1', 'event:7', 'event:8']);
  });

  it('drops calendar entries that are gone when the calendar was read', async () => {
    await seed();
    await runSync([result({})], () => new Date('2026-11-04T17:00:00Z'));
    const snap = (await loadStore()).snapshots.brightspace!;
    expect(snap.items.map((i) => i.sourceItemId)).toEqual(['dropbox:1']);
    expect(snap.meetings).toEqual([]);
  });

  it('does not advance the calendar timestamp during repeated failures and clears the warning on recovery', async () => {
    const sync = async (hour: number, failed: boolean) => {
      const at = new Date(Date.UTC(2026, 10, 4, hour));
      const report = await runSync([result(failed ? { calendarFailed: true } : { meetings: [meeting], items: [ev('event:7', '1')] })], () => at);
      const store = await loadStore();
      expect(report.brightspace).toBe('ok');
      expect(store.syncMeta.brightspace?.lastSuccess).toBe(at.toISOString());
      return store.snapshots.brightspace!;
    };
    const first = await sync(10, false);
    for (const hour of [11, 12]) {
      const stale = await sync(hour, true);
      expect(stale).toMatchObject({ calendarFailed: true, calendarLastSuccess: first.syncedAt, meetings: [meeting] });
      expect(stale.items.map(i => i.sourceItemId)).toEqual(['dropbox:1', 'event:7']);
    }
    const recovered = await sync(13, false);
    expect(recovered.calendarFailed).toBeUndefined();
    expect(recovered.calendarLastSuccess).toBe(recovered.syncedAt);
  });

  it('does not invent a calendar success when the first two reads both failed', async () => {
    for (const hour of [11, 12]) {
      await runSync([result({ calendarFailed: true })], () => new Date(Date.UTC(2026, 10, 4, hour)));
      const snap = (await loadStore()).snapshots.brightspace!;
      expect(snap.calendarFailed).toBe(true);
      expect(snap.calendarLastSuccess).toBeUndefined();
    }
  });
});
