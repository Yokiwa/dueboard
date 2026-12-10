import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { findDueWileyApi, wileyLaunchId, type FetchLike } from '../../src/visits/finders/wileyApi';
import { runFinder, type FinderWindow } from '../../src/visits/finders/run';
import type { VisitMessage } from '../../src/visits/messages';

const PLAYER = 'https://education.wiley.com/was/ui/v2/assessment-player/index.html?launchId=3deebb2f-b9ab-4991-bb5b-0ed935775491#/main/overview';
const LAUNCH = {
  lmsAssignmentTitle: 'PHYS 172H - HW08 - FA26',
  masterAssessmentId: '77aaf99a-b4dc-41f4-be47-ff3382fb4ed6',
  contextId: '1642020',
  resourceLinkId: '4372727_1642020',
  sectionKey: 'a5287320-1361-47b3-ba1c-f9b5a975480f',
  userId: 'cdaae4bb-ab25-4717-bf2b-1f25fc23d4d7_558311',
};
const SETTINGS_URL =
  'https://education.wiley.com/was/api/v1/assignment-settings/master-assessment/77aaf99a-b4dc-41f4-be47-ff3382fb4ed6/context/1642020/resource/4372727_1642020/section/a5287320-1361-47b3-ba1c-f9b5a975480f/user/cdaae4bb-ab25-4717-bf2b-1f25fc23d4d7_558311';
/** Oct 18, 2026, 11:59 PM EDT, as Wiley's settings carry it. */
const DUE = 1792382340000;

function wiley(overrides: { launch?: unknown; settings?: unknown; status?: number } = {}) {
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (url: string) => {
    calls.push(url);
    const body = url.includes('/launches/') ? (overrides.launch ?? LAUNCH) : url === SETTINGS_URL ? (overrides.settings ?? { data: { dueDate: DUE, availability: true } }) : null;
    return { ok: (overrides.status ?? 200) === 200 && body !== null, json: async () => body };
  });
  return { fetchImpl: fetchImpl as unknown as FetchLike, calls };
}

describe('wileyLaunchId', () => {
  it('reads the launch id of an assessment player address only', () => {
    expect(wileyLaunchId(PLAYER)).toBe('3deebb2f-b9ab-4991-bb5b-0ed935775491');
    expect(wileyLaunchId('https://education.wiley.com/was/ui/v2/lti-tool-launcher/index.html?launchId=3deebb2f-b9ab')).toBeNull();
    expect(wileyLaunchId('https://evil.example/was/ui/v2/assessment-player/index.html?launchId=3deebb2f-b9ab')).toBeNull();
    expect(wileyLaunchId('https://education.wiley.com/was/ui/v2/assessment-player/index.html')).toBeNull();
  });
});

describe('findDueWileyApi', () => {
  it('reads the title from the launch and the exact due time from the assignment settings', async () => {
    const { fetchImpl, calls } = wiley();
    expect(await findDueWileyApi(PLAYER, fetchImpl)).toEqual({ title: 'PHYS 172H - HW08 - FA26', dueAt: '2026-10-19T03:59:00.000Z', evidence: 'Due Sunday, Oct 18 at 11:59 PM' });
    expect(calls).toEqual(['https://education.wiley.com/was/api/v1/launches/3deebb2f-b9ab-4991-bb5b-0ed935775491', SETTINGS_URL]);
  });

  it('gives null when Wiley answers with an error, another shape, or no due date', async () => {
    expect(await findDueWileyApi(PLAYER, wiley({ status: 401 }).fetchImpl)).toBeNull();
    expect(await findDueWileyApi(PLAYER, wiley({ launch: { ...LAUNCH, sectionKey: undefined } }).fetchImpl)).toBeNull();
    expect(await findDueWileyApi(PLAYER, wiley({ settings: { data: { dueDate: null } } }).fetchImpl)).toBeNull();
    expect(await findDueWileyApi(PLAYER, wiley({ settings: { dueDate: DUE } }).fetchImpl)).toBeNull();
    expect(await findDueWileyApi(PLAYER, async () => { throw new TypeError('Failed to fetch'); })).toBeNull();
  });

  it('never asks anything for other pages', async () => {
    const { fetchImpl, calls } = wiley();
    expect(await findDueWileyApi('https://education.wiley.com/was/ui/v2/lti-tool-launcher/index.html', fetchImpl)).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe('runFinder on the WileyPLUS assessment player', () => {
  const found = (sent: VisitMessage[]) => sent.filter((m) => m.type === 'visitFound');
  const playerWindow = (fetchImpl: FetchLike): FinderWindow => {
    const w = { document, location: { href: PLAYER }, __dueboardMode: 'due', __dueboardAllowOpen: true, fetch: fetchImpl } as FinderWindow;
    w.top = w;
    return w;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T09:00:00-05:00'));
    document.body.innerHTML = '<div id="app"></div>';
  });
  afterEach(() => vi.useRealTimers());

  it('reports the JSON date with the score the page shows', async () => {
    const sent: VisitMessage[] = [];
    runFinder(playerWindow(wiley().fetchImpl), (m) => sent.push(m));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(found(sent)).toEqual([]);
    document.getElementById('app')!.innerHTML = '<h1>PHYS 172H - HW08 - FA26</h1><p>15 questions</p><p>22.5 / 25 points</p>';
    await vi.advanceTimersByTimeAsync(1_000);
    expect(found(sent)).toMatchObject([{ found: { title: 'PHYS 172H - HW08 - FA26', dueAt: '2026-10-19T03:59:00.000Z' }, check: { state: 'done', by: 'score' } }]);
  });

  it('prefers the JSON date over a date on the page, and presses nothing', async () => {
    document.getElementById('app')!.innerHTML = '<h1>PHYS 172H - HW08 - FA26</h1><p>Due Sunday, Oct 11 at 11:59 PM (EDT)</p>';
    const sent: VisitMessage[] = [];
    runFinder(playerWindow(wiley().fetchImpl), (m) => sent.push(m));
    await vi.advanceTimersByTimeAsync(600);
    expect(found(sent)).toMatchObject([{ found: { dueAt: '2026-10-19T03:59:00.000Z' } }]);
    expect(sent.some((m) => m.type === 'visitClick')).toBe(false);
  });

  it('without a page to read, reports the JSON date after a short wait', async () => {
    const sent: VisitMessage[] = [];
    runFinder(playerWindow(wiley().fetchImpl), (m) => sent.push(m));
    await vi.advanceTimersByTimeAsync(7_000);
    expect(found(sent)).toEqual([]);
    expect(sent.some((m) => m.type === 'visitClick')).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(found(sent)).toMatchObject([{ found: { title: 'PHYS 172H - HW08 - FA26', dueAt: '2026-10-19T03:59:00.000Z' } }]);
  });

  it('falls back to the page when the JSON fails', async () => {
    document.getElementById('app')!.innerHTML = '<h1>PHYS 172H - HW08 - FA26</h1><p>Due Sunday, Oct 18 at 11:59 PM (EDT)</p>';
    const sent: VisitMessage[] = [];
    runFinder(playerWindow(wiley({ status: 500 }).fetchImpl), (m) => sent.push(m));
    await vi.advanceTimersByTimeAsync(600);
    expect(found(sent)).toMatchObject([{ found: { dueAt: '2026-10-19T03:59:00.000Z', evidence: expect.stringContaining('Oct 18') } }]);
  });
});
