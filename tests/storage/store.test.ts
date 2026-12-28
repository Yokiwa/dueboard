import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { browser } from 'wxt/browser';
import {
  loadStore,
  migrate,
  patchStore,
  saveSnapshot,
  recordSyncError,
  recordSyncSuccess,
  toggleDone,
  onStoreChange,
  addManualItem,
  setCourseVisible,
  saveCaptured,
  saveSettings,
  markSetupStep,
  patchVisitState,
  removeManualItem,
  addManualLink,
  removeManualLink,
  updateGrades,
} from '../../src/storage/store';
import { DEFAULT_SETTINGS, type Snapshot } from '../../src/core/types';

const snap = (syncedAt: string): Snapshot => ({ syncedAt, courses: [], items: [], links: [], partial: [] });

describe('store', () => {
  beforeEach(() => fakeBrowser.reset());

  it('retains a known campus entry choice without accepting an arbitrary login URL', () => {
    expect(migrate({ brightspaceSso: 'purdue' })).toMatchObject({ brightspaceSso: 'purdue' });
    expect(migrate({ brightspaceSso: 'pfw' })).toMatchObject({ brightspaceSso: 'pfw' });
    expect(migrate({ brightspaceSso: 'https://example.com/login?token=private' })).not.toHaveProperty('brightspaceSso');
  });

  it('loadStore on empty storage returns defaults', async () => {
    const s = await loadStore();
    expect(s.schemaVersion).toBe(1);
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(s.settings.visits).toBe('auto');
    expect(s.visitState).toEqual({ needsPermission: [], snoozed: {}, frame: {} });
    expect(s.snapshots).toEqual({});
    expect(s.manualItems).toEqual([]);
    expect(s.manualLinks).toEqual([]);
    expect(s.userState).toEqual({ done: {}, notDone: {}, colors: {}, hidden: {}, shown: {}, merges: {}, syllabusHidden: {} });
    expect(s.syncMeta).toEqual({});
  });

  it('saveSnapshot keeps other source', async () => {
    await saveSnapshot('gradescope', snap('2026-11-04T10:00:00.000Z'));
    await saveSnapshot('brightspace', snap('2026-11-04T11:00:00.000Z'));
    const s = await loadStore();
    expect(s.snapshots.gradescope?.syncedAt).toBe('2026-11-04T10:00:00.000Z');
    expect(s.snapshots.brightspace?.syncedAt).toBe('2026-11-04T11:00:00.000Z');
  });

  it('toggleDone true then false', async () => {
    await toggleDone(['brightspace:1', 'gradescope:2'], true);
    expect((await loadStore()).userState.done).toEqual({ 'brightspace:1': true, 'gradescope:2': true });
    await toggleDone(['brightspace:1', 'gradescope:2'], false);
    expect((await loadStore()).userState.done).toEqual({});
  });

  it('recordSyncSuccess clears lastError, recordSyncError keeps lastSuccess', async () => {
    await recordSyncSuccess('brightspace', '2026-11-04T10:00:00.000Z');
    await recordSyncError('brightspace', 'network', 'HTTP 500');
    let meta = (await loadStore()).syncMeta.brightspace!;
    expect(meta.lastSuccess).toBe('2026-11-04T10:00:00.000Z');
    expect(meta.lastError).toMatchObject({ reason: 'network', detail: 'HTTP 500' });
    await recordSyncSuccess('brightspace', '2026-11-04T11:00:00.000Z');
    meta = (await loadStore()).syncMeta.brightspace!;
    expect(meta.lastError).toBeUndefined();
  });

  it('patchStore merges top-level keys', async () => {
    await patchStore({ manualLinks: [{ courseId: 'c', label: 'L', url: 'https://x', category: 'other', source: 'manual' }] });
    const s = await loadStore();
    expect(s.manualLinks).toHaveLength(1);
    expect(s.manualItems).toEqual([]);
  });

  it('migrate fills missing keys from partial data', () => {
    const m = migrate({ settings: { language: 'zh', newtabMode: 'blank' }, userState: { done: { 'x:1': true } } });
    expect(m.schemaVersion).toBe(1);
    expect(m.settings).toEqual(DEFAULT_SETTINGS); // old language setting is dropped
    expect(m.userState).toEqual({ done: { 'x:1': true }, notDone: {}, colors: {}, hidden: {}, shown: {}, merges: {}, syllabusHidden: {} });
    expect(m.snapshots).toEqual({});
    // A store from 1.4.9 has no completion records yet.
    expect(m.completion).toEqual({});
  });

  it('keeps a valid windowless sync time and drops anything else', () => {
    expect(migrate({ keepRunning: { windowlessAt: '2026-12-10T03:00:00.000Z' } }).keepRunning).toEqual({ windowlessAt: '2026-12-10T03:00:00.000Z' });
    expect(migrate({ keepRunning: { windowlessAt: 42 } }).keepRunning).toBeUndefined();
    expect(migrate({ keepRunning: 'yes' }).keepRunning).toBeUndefined();
    expect(migrate({}).keepRunning).toBeUndefined();
  });

  it('migrate tolerates garbage', () => {
    expect(migrate(null).settings).toEqual(DEFAULT_SETTINGS);
    expect(migrate({ settings: { visits: 'sometimes', syllabus: 'yes' } }).settings).toEqual(DEFAULT_SETTINGS);
    expect(migrate({ visitState: { needsPermission: 'x', snoozed: [] } }).visitState).toEqual({ needsPermission: [], snoozed: {}, frame: {} });
    expect(migrate('x').manualItems).toEqual([]);
  });

  it('migrates dashboard themes and falls back to automatic', () => {
    expect(migrate({ settings: { theme: 'nightowl' } }).settings.theme).toBe('nightowl');
    expect(migrate({ settings: { theme: 'unknown' } }).settings.theme).toBe('automatic');
  });

  it('onStoreChange fires on local storage changes and can unsubscribe', async () => {
    const cb = vi.fn();
    const off = onStoreChange(cb);
    await browser.storage.local.set({ settings: { language: 'en' } });
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    await browser.storage.local.set({ manualItems: [] });
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('addManualItem assigns a manual: id and removeManualItem deletes it with its done flag', async () => {
    const id = await addManualItem({ courseId: 'brightspace:1', title: 'WebAssign 14.3', dueAt: null, url: 'https://www.webassign.net/' });
    expect(id).toMatch(/^manual:[0-9a-f-]{36}$/);
    await toggleDone([id], true);
    expect((await loadStore()).manualItems).toHaveLength(1);
    await removeManualItem(id);
    const s = await loadStore();
    expect(s.manualItems).toEqual([]);
    expect(s.userState.done).toEqual({});
  });

  it('addManualLink ignores an exact duplicate; removeManualLink removes by course and url', async () => {
    const l = { courseId: 'brightspace:1', label: 'Piazza', url: 'https://piazza.com/x', category: 'discussion' as const, source: 'manual' as const };
    await addManualLink(l);
    await addManualLink(l);
    expect((await loadStore()).manualLinks).toHaveLength(1);
    await removeManualLink('brightspace:1', 'https://piazza.com/x');
    expect((await loadStore()).manualLinks).toEqual([]);
  });

  it('setCourseVisible flips hidden/shown together', async () => {
    await setCourseVisible('brightspace:51', true);
    expect((await loadStore()).userState).toMatchObject({ hidden: {}, shown: { 'brightspace:51': true } });
    await setCourseVisible('brightspace:51', false);
    expect((await loadStore()).userState).toMatchObject({ hidden: { 'brightspace:51': true }, shown: {} });
  });

  it('applies visibility to all aliases, including a recitation, without changing unrelated cards', async () => {
    const bs = (id: string, name: string) => ({ source: 'brightspace' as const, sourceCourseId: id, name, code: 'MA 16100', url: 'u' });
    await saveSnapshot('brightspace', { ...snap('x'), courses: [bs('1', 'REC'), bs('2', 'LEC')] });
    await saveSnapshot('gradescope', { ...snap('x'), courses: [{ ...bs('3', 'Math'), source: 'gradescope' }] });
    const { userState } = await loadStore();
    await patchStore({ userState: { ...userState, hidden: { 'brightspace:1': true, 'gradescope:3': true, 'gradescope:9': true } } });
    await setCourseVisible('brightspace:2', true);
    expect((await loadStore()).userState.hidden).toEqual({ 'gradescope:9': true });
    await setCourseVisible('brightspace:1', false);
    expect((await loadStore()).userState.hidden).toEqual({ 'brightspace:1': true, 'brightspace:2': true, 'gradescope:3': true, 'gradescope:9': true });
  });

  it('migrate: windowFallback is disabled even for legacy opt-ins; visitState.frame and session frame survive', () => {
    expect(migrate({}).settings.windowFallback).toBe(false);
    expect(migrate({ settings: { windowFallback: true } }).settings.windowFallback).toBe(false);
    expect(migrate({ settings: { windowFallback: false } }).settings.windowFallback).toBe(false);
    expect(migrate({ settings: { windowFallback: 'no' } }).settings.windowFallback).toBe(false);
    expect(migrate({}).visitState.frame).toEqual({});
    const v = migrate({ visitState: { frame: { aleks: { blocked: 2, skipUntil: 'x' }, bad: { blocked: 'y' } }, sessions: { pearson: { at: 'a', failures: 1, frame: 'failed' } } } }).visitState;
    expect(v.frame).toEqual({ aleks: { blocked: 2, skipUntil: 'x' } });
    expect(v.sessions?.pearson).toEqual({ at: 'a', failures: 1, frame: 'failed' });
  });

  it('migrate keeps valid settings', () => {
    expect(migrate({ settings: { visits: 'manual', syllabus: false, completed: 'section' } }).settings).toEqual({ visits: 'manual', syllabus: false, completed: 'section', windowFallback: false, theme: 'automatic', schedule: true, layout: 'workspace', automaticThemes: ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'] });
  });

  it('keeps a valid layout and moves anything else to Workspace', () => {
    expect(migrate({ settings: { layout: 'bento' } }).settings.layout).toBe('bento');
    expect(migrate({ settings: {} }).settings.layout).toBe('workspace');
    expect(migrate({ settings: { layout: 'grid' } }).settings.layout).toBe('workspace');
  });

  it('keeps the valid Automatic palettes once each, in day order, and never none', () => {
    expect(migrate({ settings: { automaticThemes: ['nightowl', 'morning-dew', 'nightowl', 'sunset', 3] } }).settings.automaticThemes)
      .toEqual(['morning-dew', 'nightowl']);
    const all = ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'];
    expect(migrate({ settings: { automaticThemes: [] } }).settings.automaticThemes).toEqual(all);
    expect(migrate({ settings: { automaticThemes: 'nightowl' } }).settings.automaticThemes).toEqual(all);
    expect(migrate({ settings: {} }).settings.automaticThemes).toEqual(all);
  });

  it('an existing student has Connect done; a new one has nothing done', () => {
    const snap = { syncedAt: 'x', courses: [], items: [], links: [], partial: [] };
    expect(migrate({ snapshots: { brightspace: snap } }).setup).toEqual({ completed: ['connect_v1'] });
    expect(migrate({}).setup).toEqual({ completed: [] });
    expect(migrate({ setup: { completed: ['appearance_v1', 3, 'appearance_v1'] }, snapshots: { brightspace: snap } }).setup).toEqual({ completed: ['appearance_v1'] });
  });

  it('markSetupStep stores back-to-back steps without losing one', async () => {
    await Promise.all([markSetupStep('connect_v1'), markSetupStep('appearance_v1')]);
    expect((await loadStore()).setup!.completed).toEqual(['connect_v1', 'appearance_v1']);
    await markSetupStep('connect_v1');
    expect((await loadStore()).setup!.completed).toEqual(['connect_v1', 'appearance_v1']);
  });

  it('a failed setup write is logged and does not throw', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(browser.storage.local, 'set').mockRejectedValueOnce(new Error('QUOTA_BYTES quota exceeded'));
    await expect(markSetupStep('x')).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('finished work shows in the course cards unless set to its own section', () => {
    expect(migrate({ settings: { visits: 'manual', syllabus: true } }).settings.completed).toBe('card');
    expect(migrate({ settings: { completed: 'elsewhere' } }).settings.completed).toBe('card');
  });

  it('migrate moves 1.0 page captures to title keys', () => {
    const m = migrate({
      captured: { phys172hhw11fa26: { title: 'PHYS 172H - HW11 - FA26', dueAt: '2026-11-10T04:59:00.000Z', platform: 'wiley', capturedAt: 'b' } },
    });
    expect(m.captured).toEqual({
      'title:phys172hhw11fa26': { title: 'PHYS 172H - HW11 - FA26', dueAt: '2026-11-10T04:59:00.000Z', platform: 'wileyplus', via: 'opened', checkedAt: 'b' },
    });
  });

  it('migrate keeps 1.1 captures as they are', () => {
    const c = { itemKey: 'brightspace:topic:1', title: 'HW 1', dueAt: null, platform: 'aleks', via: 'visit', checkedAt: 'a', misses: 1 };
    expect(migrate({ captured: { 'brightspace:topic:1': c } }).captured).toEqual({ 'brightspace:topic:1': c });
  });

  it('saveCaptured keys by item, else by normalized title, and overwrites with the newest', async () => {
    await saveCaptured([
      { title: 'PHYS 172H - HW11 - FA26', dueAt: '2026-11-10T04:59:00.000Z', platform: 'wileyplus', via: 'opened', checkedAt: 'a' },
      { itemKey: 'brightspace:topic:9', title: 'Homework 7', dueAt: '2026-11-11T04:59:00.000Z', platform: 'aleks', via: 'visit', checkedAt: 'a' },
    ]);
    await saveCaptured([{ title: 'PHYS 172H - HW11 - FA26', dueAt: '2026-11-11T04:59:00.000Z', platform: 'wileyplus', via: 'opened', checkedAt: 'b' }]);
    const { captured } = await loadStore();
    expect(Object.keys(captured).sort()).toEqual(['brightspace:topic:9', 'title:phys172hhw11fa26']);
    expect(captured['title:phys172hhw11fa26']!.checkedAt).toBe('b');
  });

  it('saveSettings merges into the current settings', async () => {
    await saveSettings({ visits: 'off' });
    expect((await loadStore()).settings).toEqual({ visits: 'off', syllabus: true, completed: 'card', windowFallback: false, theme: 'automatic', schedule: true, layout: 'workspace', automaticThemes: ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'] });
  });

  it('patchVisitState merges into the current visit state', async () => {
    await patchVisitState({ windowId: 7 });
    await patchVisitState({ needsPermission: ['learn.example.com'] });
    expect((await loadStore()).visitState).toEqual({ windowId: 7, needsPermission: ['learn.example.com'], snoozed: {}, frame: {} });
  });
});

describe('visit progress', () => {
  beforeEach(() => fakeBrowser.reset());
  it('is stored and cleared', async () => {
    const { setVisitProgress, getVisitProgress } = await import('../../src/storage/store');
    expect(await getVisitProgress()).toBeNull();
    await setVisitProgress({ done: 3, total: 8 });
    expect(await getVisitProgress()).toEqual({ done: 3, total: 8 });
    await setVisitProgress(null);
    expect(await getVisitProgress()).toBeNull();
  });
});

describe('default settings', () => {
  it('a new install reads platform pages automatically, in the background', () => {
    expect(migrate({}).settings.visits).toBe('auto');
  });
  it('a choice the student made is kept', () => {
    expect(migrate({ settings: { visits: 'manual', syllabus: true } }).settings.visits).toBe('manual');
  });
});

describe('visit log', () => {
  beforeEach(() => fakeBrowser.reset());
  it('keeps the latest 100 entries', async () => {
    const { appendVisitLog, getVisitLog } = await import('../../src/storage/store');
    const entry = (n: number) => ({ at: String(n), key: `k${n}`, title: `T${n}`, opened: 'o', frames: [], result: 'none' });
    await appendVisitLog(Array.from({ length: 80 }, (_, i) => entry(i)));
    await appendVisitLog(Array.from({ length: 30 }, (_, i) => entry(80 + i)));
    const log = await getVisitLog();
    expect(log).toHaveLength(100);
    expect(log[0]!.key).toBe('k10');
    expect(log.at(-1)!.key).toBe('k109');
  });
});

describe('sign-in sessions', () => {
  it('1.1 Pearson session attempts carry over', () => {
    expect(migrate({ visitState: { needsPermission: [], snoozed: {}, pearsonSession: { at: 'a', failures: 2 } } }).visitState.sessions).toEqual({ pearson: { at: 'a', failures: 2 } });
  });
});

describe('grades', () => {
  beforeEach(() => fakeBrowser.reset());

  it('starts empty for an old store', () => {
    expect(migrate({}).grades).toEqual({ credits: {}, overrides: {}, syllabusOffers: {}, whatIf: {} });
    expect(migrate({ grades: 'x' }).grades).toEqual({ credits: {}, overrides: {}, syllabusOffers: {}, whatIf: {} });
  });

  it('keeps what the student set and drops anything unreadable', () => {
    const g = migrate({
      grades: {
        credits: { '101': 3, '102': 0, '103': -1, '104': 'four', '105': 99 },
        prior: { gpa: 3.48, credits: 45, from: 'typed', at: '2026-12-01T00:00:00.000Z' },
        overrides: {
          '101': { percent: 91.4, weights: { homework: 20, exam: 'x' }, cutoffs: { A: 92, Z: 1, B: Number.NaN }, categoryOf: { '7': 'quiz', '8': 3 } },
          '102': { percent: 'high' },
        },
        syllabusOffers: {
          '101': { weights: { homework: 20, exam: 80 }, status: 'pending', version: 'v1' },
          '102': { weights: { homework: 20 }, status: 'maybe', version: 'v1' },
        },
        whatIf: {
          '101': { predictions: { '3': 85, '4': null }, extra: [{ id: 'x1', name: 'Final exam', category: 'exam', weight: 30 }, { id: 'x2' }] },
          '102': { predictions: {}, extra: [] },
        },
      },
    }).grades;
    expect(g).toEqual({
      credits: { '101': 3, '102': 0 },
      prior: { gpa: 3.48, credits: 45, from: 'typed', at: '2026-12-01T00:00:00.000Z' },
      overrides: { '101': { percent: 91.4, weights: { homework: 20 }, cutoffs: { A: 92 }, categoryOf: { '7': 'quiz' } } },
      syllabusOffers: { '101': { weights: { homework: 20, exam: 80 }, status: 'pending', version: 'v1' } },
      whatIf: { '101': { predictions: { '3': 85 }, extra: [{ id: 'x1', name: 'Final exam', category: 'exam', weight: 30 }] } },
    });
  });

  it('drops a past GPA that is out of range or of unknown origin', () => {
    expect(migrate({ grades: { prior: { gpa: 5, credits: 45, from: 'typed', at: 'a' } } }).grades.prior).toBeUndefined();
    expect(migrate({ grades: { prior: { gpa: 3, credits: 45, from: 'guess', at: 'a' } } }).grades.prior).toBeUndefined();
  });

  it('applies quick edits in order without losing one', async () => {
    await Promise.all([
      updateGrades((g) => ({ ...g, credits: { ...g.credits, '101': 4 } })),
      updateGrades((g) => ({ ...g, credits: { ...g.credits, '102': 3 } })),
    ]);
    expect((await loadStore()).grades.credits).toEqual({ '101': 4, '102': 3 });
  });

  it('a failed edit does not block the next one', async () => {
    await expect(updateGrades(() => { throw new Error('boom'); })).rejects.toThrow('boom');
    await updateGrades((g) => ({ ...g, credits: { '101': 3 } }));
    expect((await loadStore()).grades.credits).toEqual({ '101': 3 });
  });
});
