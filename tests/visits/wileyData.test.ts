import { describe, it, expect } from 'vitest';
import { readWiley, wileyAssessment } from '../../src/visits/wileyData';
import { readAchieve } from '../../src/visits/achieveApi';
import { readFromData, type DataCache, type DataFetch, type DataReader } from '../../src/visits/platformData';
import type { VisitTarget } from '../../src/visits/schedule';

const B = 'https://purdue.brightspace.com';
const W = 'https://education.wiley.com';
const OU = '1642020';
const SECTION = 'a5287320-1361-47b3-ba1c-f9b5a975480f';
const USER = 'cdaae4bb-ab25-4717-bf2b-1f25fc23d4d7_558311';
const now = () => new Date('2026-10-01T12:00:00Z');
const master = (n: number) => `77aaf99a-b4dc-41f4-be47-ff3382fb4e${String(n).padStart(2, '0')}`;
const wileyLink = (LinkId: number, n = LinkId) => ({
  LinkId,
  Name: `PHYS 172H - HW0${n} - FA26`,
  URL: `https://lti.education.wiley.com/wpng/api/v1/lti/products/e8c898f2-1b25-4ecb-8fb1-463f756bdeca/assessments/${master(n)}`,
  CustomParameters: [],
});
const target = (n: number, extra: Partial<VisitTarget> = {}): VisitTarget => ({
  key: `brightspace:topic:${n}`, title: `HW0${n}`, courseId: 'c', launchUrl: `${B}/d2l/common/dialogs/quickLink/quickLink.d2l?ou=${OU}&type=lti&rCode=x-${n}`,
  mode: 'due', lti: { ou: OU, linkId: n }, ...extra,
});

function net(over: { session?: unknown; settings?: (n: number) => { status: number; body: unknown } } = {}) {
  const calls: string[] = [];
  const reply = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const fetch: DataFetch = async (url) => {
    calls.push(url);
    if (url === `${B}/d2l/api/versions/`) return reply(200, [{ ProductCode: 'le', LatestVersion: '1.100' }]);
    if (url.startsWith(`${B}/d2l/api/le/1.100/ltiadvantage/links/orgunit/${OU}/`)) return reply(200, { Objects: [wileyLink(1), wileyLink(2), { LinkId: 3, URL: 'https://lti.education.wiley.com/wpng/api/v1/lti/discoverytool', CustomParameters: [] }], Next: null });
    if (url.startsWith(`${W}/wpng/api/v1/users/session`)) return reply(200, over.session ?? { context: { ltiLaunchId: 'launch-1234' } });
    if (url === `${W}/was/api/v1/launches/launch-1234`) return reply(200, { contextId: OU, sectionKey: SECTION, userId: USER, masterAssessmentId: master(9) });
    const m = /assignment-settings\/master-assessment\/([\w-]+)\/context\/(\d+)\/resource\/(\d+)_(\d+)\/section\/([\w-]+)\/user\/([\w-]+)$/.exec(url);
    if (m) {
      const n = Number(m[3]);
      if (m[1] !== master(n) || m[2] !== OU || m[4] !== OU || m[5] !== SECTION || m[6] !== USER) return reply(404, null);
      const s = over.settings?.(n) ?? { status: 200, body: { data: { dueDate: Date.UTC(2026, 9, 19, 3, 59) + n * 86_400_000, dueDateExtended: false } } };
      return reply(s.status, s.body);
    }
    return reply(404, null);
  };
  return { fetch, calls };
}

const run = (ts: VisitTarget[], fetch: DataFetch, cache: DataCache = {}, readers: DataReader[] = [readWiley]) =>
  readFromData(ts, { fetch, base: B, now, cache }, readers);

describe('wileyAssessment', () => {
  it('takes the master assessment from Wiley assignment links only', () => {
    expect(wileyAssessment(wileyLink(1))).toBe(master(1));
    expect(wileyAssessment({ URL: 'https://lti.education.wiley.com/wpng/api/v1/lti/discoverytool' })).toBeNull();
    expect(wileyAssessment({ URL: `https://evil.example/wpng/api/v1/lti/products/p1234567/assessments/${master(1)}` })).toBeNull();
  });
});

describe('readWiley', () => {
  it("reads each assignment's deadline with the course's section and user from Wiley's latest launch", async () => {
    const n = net();
    const cache: DataCache = {};
    const other = target(5, { lti: undefined });
    const { read, rest } = await run([target(1), target(2), other], n.fetch, cache);
    expect(rest).toEqual([other]);
    expect(read.map((r) => r.outcome)).toEqual([1, 2].map((i) => ({
      key: `brightspace:topic:${i}`, status: 'found', host: 'education.wiley.com', exact: true,
      found: { title: `PHYS 172H - HW0${i} - FA26`, dueAt: new Date(Date.UTC(2026, 9, 19, 3, 59) + i * 86_400_000).toISOString(), evidence: expect.stringMatching(/^Due \w+day, Oct (19|20) at 11:59 PM$/) },
    })));
    expect(read[0]!.log).toMatchObject({ mode: 'api', result: 'found', site: 'education.wiley.com' });
    expect(cache.wiley).toEqual({ [OU]: { section: SECTION, user: USER } });

    // Known course: no session lookup the next time.
    const again = net();
    expect((await run([target(1)], again.fetch, cache)).read).toHaveLength(1);
    expect(again.calls.some((u) => u.includes('/users/session') || u.includes('/launches/'))).toBe(false);
  });

  it("leaves a course Wiley's session doesn't know to the frame", async () => {
    const n = net({ session: { context: {} } });
    const ts = [target(1)];
    expect(await run(ts, n.fetch)).toEqual({ read: [], rest: ts });
    expect(n.calls.some((u) => u.includes('assignment-settings'))).toBe(false);
  });

  it('reports an assignment without a deadline as none, and frames refused reads, forgetting that course', async () => {
    const cache: DataCache = {};
    const n = net({ settings: (i) => (i === 1 ? { status: 200, body: { data: { availability: true } } } : { status: 401, body: null }) });
    const { read, rest } = await run([target(1), target(2)], n.fetch, cache);
    expect(read.map((r) => r.outcome)).toEqual([{ key: 'brightspace:topic:1', status: 'none', host: 'education.wiley.com' }]);
    expect(rest.map((t) => t.key)).toEqual(['brightspace:topic:2']);
    expect(cache.wiley).toEqual({});
  });
});

describe('readFromData', () => {
  it('runs every reader at once and keeps going when one throws', async () => {
    const n = net();
    const boom: DataReader = async () => {
      throw new Error('boom');
    };
    const { read } = await run([target(1)], n.fetch, {}, [boom, readAchieve, readWiley]);
    expect(read.map((r) => r.outcome.key)).toEqual(['brightspace:topic:1']);
  });
});
