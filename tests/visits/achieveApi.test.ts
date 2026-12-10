import { describe, it, expect } from 'vitest';
import { achieveDue, achieveResource, readAchieve } from '../../src/visits/achieveApi';
import { readFromData, type DataCache, type DataFetch } from '../../src/visits/platformData';
import type { VisitTarget } from '../../src/visits/schedule';

const B = 'https://purdue.brightspace.com';
const RES = '6e508c37-69e9-479c-abde-5cefe0e42e78';
const ME = '91bde854-a59e-11f1-907b-552f4888c8d6';
const OTHER = '566afc86-a000-11f1-9b66-d35602c98f69';
const now = () => new Date('2026-11-30T12:00:00Z');
const readAchieveDues = (ts: VisitTarget[], deps: { fetch: DataFetch; base: string; now: () => Date; cache?: DataCache }) =>
  readFromData(ts, { cache: {}, ...deps }, [readAchieve]);

const achieveLink = (LinkId: number, resource = RES) => ({
  LinkId,
  URL: 'https://lmslink.bfwpub.com/ltiadvantage',
  CustomParameters: [
    { Name: 'action', Value: 'openItem' },
    { Name: 'course_id', Value: '2adb5db0-c9f2-4baf-acc2-436fe7caacf8' },
    { Name: 'resource_id', Value: resource },
  ],
});
const target = (n: number, extra: Partial<VisitTarget> = {}): VisitTarget => ({
  key: `brightspace:topic:${n}`,
  title: `HW${n}`,
  courseId: 'c',
  launchUrl: `${B}/d2l/common/dialogs/quickLink/quickLink.d2l?ou=1629439&type=lti&rCode=x-${n}`,
  mode: 'due',
  lti: { ou: '1629439', linkId: 4459339 },
  ...extra,
});
const assignment = (extra: Record<string, unknown> = {}) => ({
  id: RES,
  name: 'HW13 (12.6, 13.1, 15.6, 13.5)_due_Dec_2',
  assignment_due_at: '2026-12-03T04:59:00.000Z',
  deleted_at: null,
  exceptions: [{ exception_type: 'due_date', user_ids: [OTHER], exception_value: { due_date: '2026-12-11T04:59:00.000Z' } }],
  ...extra,
});

/** A fake network: each answer by URL prefix; `calls` lists what was asked. */
function net(over: { links?: unknown[]; validate?: unknown; validateStatus?: number; bulk?: unknown } = {}) {
  const calls: { url: string; body?: string }[] = [];
  const reply = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const fetch: DataFetch = async (url, init) => {
    calls.push({ url, ...(typeof init?.body === 'string' && { body: init.body }) });
    if (url === `${B}/d2l/api/versions/`) return reply(200, [{ ProductCode: 'lp', LatestVersion: '1.64' }, { ProductCode: 'le', LatestVersion: '1.100' }]);
    if (url.startsWith(`${B}/d2l/api/le/1.100/ltiadvantage/links/orgunit/`)) return reply(200, { Objects: over.links ?? [achieveLink(4459339)], Next: null });
    if (url.endsWith('/user/validate')) return reply(over.validateStatus ?? 200, over.validate ?? { user: { user_id: ME } });
    if (url.endsWith('/api/v4/assignments/bulk/get')) return reply(200, over.bulk ?? [assignment()]);
    return reply(404, null);
  };
  return { fetch, calls };
}

describe('achieveResource', () => {
  it('takes resource_id from Macmillan launcher links only', () => {
    expect(achieveResource(achieveLink(1))).toBe(RES);
    expect(achieveResource({ ...achieveLink(1), URL: 'https://lti.education.wiley.com/x' })).toBeNull();
    expect(achieveResource({ ...achieveLink(1), CustomParameters: [{ Name: 'resource_id', Value: 'not-a-uuid' }] })).toBeNull();
    expect(achieveResource({ LinkId: 1, URL: 'not a url', CustomParameters: [] })).toBeNull();
  });
});

describe('achieveDue', () => {
  it("uses the student's own due-date exception, not another student's", () => {
    expect(achieveDue(assignment(), ME)).toBe('2026-12-03T04:59:00.000Z');
    expect(achieveDue(assignment(), OTHER)).toBe('2026-12-11T04:59:00.000Z');
    expect(achieveDue(assignment({ assignment_due_at: null, exceptions: [] }), ME)).toBeNull();
  });
});

describe('readAchieveDues', () => {
  it('dates an Achieve link from its assignment and leaves other targets to the frame', async () => {
    const n = net();
    const other = target(2, { lti: undefined });
    const { read, rest } = await readAchieveDues([target(1), other], { fetch: n.fetch, base: B, now });
    expect(rest).toEqual([other]);
    expect(read).toHaveLength(1);
    expect(read[0]!.outcome).toEqual({
      key: 'brightspace:topic:1',
      status: 'found',
      host: 'achieve.macmillanlearning.com',
      exact: true,
      found: { title: 'HW13 (12.6, 13.1, 15.6, 13.5)_due_Dec_2', dueAt: '2026-12-03T04:59:00.000Z', evidence: 'Due Wednesday, Dec 2 at 11:59 PM' },
    });
    expect(read[0]!.log).toMatchObject({ mode: 'api', result: 'found', site: 'achieve.macmillanlearning.com' });
    expect(JSON.parse(n.calls.find((c) => c.url.endsWith('bulk/get'))!.body!).assignmentIds).toEqual([RES]);
  });

  it('asks Achieve nothing when no target is an Achieve link', async () => {
    const n = net({ links: [{ ...achieveLink(4459339), URL: 'https://lti.education.wiley.com/x' }] });
    const ts = [target(1)];
    expect(await readAchieveDues(ts, { fetch: n.fetch, base: B, now })).toEqual({ read: [], rest: ts });
    expect(n.calls.some((c) => c.url.includes('macmillanlearning'))).toBe(false);
  });

  it('leaves everything to the frame without an Achieve session', async () => {
    const n = net({ validateStatus: 401, validate: { message: 'Unauthorized' } });
    const ts = [target(1)];
    expect(await readAchieveDues(ts, { fetch: n.fetch, base: B, now })).toEqual({ read: [], rest: ts });
  });

  it('reports no date for an assignment without one, and frames a deleted or missing assignment', async () => {
    const undated = await readAchieveDues([target(1)], { fetch: net({ bulk: [assignment({ assignment_due_at: null, exceptions: [] })] }).fetch, base: B, now });
    expect(undated.read[0]!.outcome).toEqual({ key: 'brightspace:topic:1', status: 'none', host: 'achieve.macmillanlearning.com' });
    const deleted = await readAchieveDues([target(1)], { fetch: net({ bulk: [assignment({ deleted_at: '2026-11-01T00:00:00Z' })] }).fetch, base: B, now });
    expect(deleted.read).toEqual([]);
    expect(deleted.rest).toHaveLength(1);
  });

  it('remembers the signed-in user, and forgets it when the session stops answering', async () => {
    const cache: DataCache = {};
    const first = net();
    await readAchieveDues([target(1)], { fetch: first.fetch, base: B, now, cache });
    expect(cache.achieveUser?.id).toBe(ME);
    expect(cache.le).toBe('1.100');
    const second = net();
    expect((await readAchieveDues([target(1)], { fetch: second.fetch, base: B, now, cache })).read).toHaveLength(1);
    expect(second.calls.map((c) => c.url).filter((u) => u.endsWith('/user/validate') || u.endsWith('/versions/'))).toEqual([]);
    const ended = net({ bulk: { message: 'Unauthorized' } });
    expect((await readAchieveDues([target(1)], { fetch: ended.fetch, base: B, now, cache })).read).toEqual([]);
    expect(cache.achieveUser).toBeUndefined();
  });

  it('skips check visits', async () => {
    const n = net();
    const ts = [target(1, { mode: 'check' })];
    expect(await readAchieveDues(ts, { fetch: n.fetch, base: B, now })).toEqual({ read: [], rest: ts });
    expect(n.calls).toEqual([]);
  });
});
