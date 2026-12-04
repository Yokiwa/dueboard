import { describe, expect, it } from 'vitest';
import { buildReadReport, reportFromDashboard, REPORT_MAX_BYTES, type ReportContext } from '../../src/feedback/report';
import { migrate, type StoredVisitLogEntry } from '../../src/storage/store';
import type { RawLink, StoreShape } from '../../src/core/types';
import { course, dash, item, NOW } from '../ui/fixtures';

const ctx: ReportContext = {
  version: '1.7.0',
  browser: 'Chrome 142',
  os: 'macOS',
  timeZone: 'America/Indiana/Indianapolis',
  utcOffsetMinutes: -300,
  pendingAccess: [],
  now: NOW,
};
const opts = { includeItems: false, secrets: [] as string[] };
const BS = 'https://purdue.brightspace.com';

const lnk = (ou: string, title: string, url: string): RawLink => ({ source: 'brightspace', sourceCourseId: ou, title, url });
const storeWith = (links: RawLink[]): StoreShape =>
  migrate({
    snapshots: {
      brightspace: {
        syncedAt: NOW.toISOString(),
        courses: [{ source: 'brightspace', sourceCourseId: '100', name: 'CHM 11510 Gen Chem', code: 'CHM 11510', url: `${BS}/d2l/home/100` }],
        items: [],
        links,
        partial: [],
      },
    },
  });
const visit = (i: number, p: Partial<StoredVisitLogEntry> = {}): StoredVisitLogEntry => ({
  at: new Date(NOW.getTime() - (40 - i) * 60_000).toISOString(),
  key: `brightspace:topic:${i}`,
  title: `HW ${i} for Jane`,
  site: 'www.webassign.net',
  opened: `${BS}/d2l/le/lti/1/launch?secret=x`,
  frames: ['a'],
  pages: [{ url: 'https://www.webassign.net/x', text: 'Jane Doe page text', buttons: [] }],
  evidence: 'Due: 11/10',
  result: 'found',
  mode: 'frame',
  ...p,
});

describe('buildReadReport', () => {
  it('empty store gives zero courses and no items', () => {
    const r = buildReadReport(migrate({}), [], ctx, opts);
    expect(r.courses).toEqual([]);
    expect(r.visits).toEqual([]);
    expect(r.items).toBeUndefined();
    expect(r.about).toMatchObject({ version: '1.7.0', timeZone: 'America/Indiana/Indianapolis', utcOffsetMinutes: -300 });
  });

  it('lists an unknown LTI launch by title', () => {
    const r = buildReadReport(storeWith([lnk('100', 'Möbius Assignments', `${BS}/d2l/le/lti/123/launch`)]), [], ctx, opts);
    expect(r.courses[0]!.code).toBe('CHM 11510');
    expect(r.courses[0]!.unknownTools).toEqual([{ title: 'Möbius Assignments', kind: 'lti', count: 1 }]);
  });

  it('does not list a known platform or a content topic', () => {
    const r = buildReadReport(
      storeWith([lnk('100', 'WebAssign', `${BS}/d2l/le/lti/124/launch`), lnk('100', 'Week 3 notes', `${BS}/d2l/le/content/100/viewContent/5/View`)]),
      [],
      ctx,
      opts,
    );
    expect(r.courses[0]!.unknownTools).toEqual([]);
    expect(r.courses[0]!.platforms).toEqual([expect.objectContaining({ label: 'WebAssign', links: 1 })]);
  });

  it('groups unknown websites by host and skips common hosts', () => {
    const r = buildReadReport(
      storeWith([
        lnk('100', 'Online homework', 'https://mobius.example.edu/a'),
        lnk('100', 'Online homework 2', 'https://mobius.example.edu/b'),
        lnk('100', 'Lecture video', 'https://www.youtube.com/watch?v=1'),
        lnk('100', 'Library', 'https://www.purdue.edu/library'),
      ]),
      [],
      ctx,
      opts,
    );
    expect(r.courses[0]!.unknownTools).toEqual([{ title: 'Online homework', kind: 'website', host: 'mobius.example.edu', count: 2 }]);
  });

  it('keeps only time, site, mode and result of visits, the last 30', () => {
    const log = Array.from({ length: 40 }, (_, i) => visit(i));
    const r = buildReadReport(migrate({}), log, ctx, opts);
    expect(r.visits).toHaveLength(30);
    for (const v of r.visits) expect(Object.keys(v).sort()).toEqual(['at', 'mode', 'result', 'site']);
    expect(r.visits[29]!.at).toBe(log[39]!.at);
    expect(JSON.stringify(r)).not.toContain('page text');
  });

  it('reports source status without error details', () => {
    const s = storeWith([]);
    s.syncMeta = { brightspace: { lastSuccess: NOW.toISOString(), lastError: { at: NOW.toISOString(), reason: 'network', detail: 'GET https://x?token=abc failed' } } };
    const r = buildReadReport(s, [], ctx, opts);
    expect(r.sources.brightspace).toEqual({ lastSuccess: NOW.toISOString(), lastError: 'network', partial: false });
    expect(JSON.stringify(r)).not.toContain('token=abc');
  });

  it('redacts the student name and emails', () => {
    const r = buildReadReport(storeWith([lnk('100', 'Jane Doe – notes tool', `${BS}/d2l/le/lti/9/launch`)]), [], ctx, { includeItems: false, secrets: ['Jane', 'Doe'] });
    expect(r.courses[0]!.unknownTools[0]!.title).toBe('[REDACTED]');
  });
  it('redacts the name in any case and on word boundaries only', () => {
    const r = buildReadReport(
      storeWith([
        lnk('100', 'DOE JANE – Lab 3 tool', `${BS}/d2l/le/lti/10/launch`),
        lnk('100', 'jane_doe project', `${BS}/d2l/le/lti/11/launch`),
        lnk('100', 'Algebra Lab', `${BS}/d2l/le/lti/12/launch`),
      ]),
      [],
      ctx,
      { includeItems: false, secrets: ['Jane', 'Doe', 'Al'] },
    );
    expect(r.courses[0]!.unknownTools.map((t) => t.title)).toEqual(['[REDACTED]', '[REDACTED]', 'Algebra Lab']);
  });

  it('counts visits for a course only from that course\'s links', () => {
    const s = migrate({
      snapshots: {
        brightspace: {
          syncedAt: NOW.toISOString(),
          courses: [
            { source: 'brightspace', sourceCourseId: '100', name: 'CHM 11510', code: 'CHM 11510', url: `${BS}/d2l/home/100` },
            { source: 'brightspace', sourceCourseId: '200', name: 'PHYS 17200', code: 'PHYS 17200', url: `${BS}/d2l/home/200` },
          ],
          items: [],
          links: [lnk('100', 'WebAssign', `${BS}/d2l/le/lti/1/launch`), lnk('200', 'WebAssign', `${BS}/d2l/le/lti/2/launch`)],
          partial: [],
        },
      },
    });
    const log = [visit(1, { opened: `${BS}/d2l/le/lti/1/launch`, result: 'found' }), visit(2, { opened: `${BS}/d2l/le/lti/1/launch`, result: 'none' })];
    const r = buildReadReport(s, log, ctx, opts);
    const by = Object.fromEntries(r.courses.map((c) => [c.code, c.platforms[0]]));
    expect(by['CHM 11510']).toEqual({ label: 'WebAssign', links: 1, visited: 2, lastResult: 'none' });
    expect(by['PHYS 17200']).toEqual({ label: 'WebAssign', links: 1, visited: 0 });
  });
});


describe('reportFromDashboard', () => {
  const c = course('bs:100', 'CHM 11510', { sources: { brightspace: '100' } });
  const past = '2026-11-01T23:59:00-05:00';
  const items = [
    item('a', c.id, 'HW 1', past, { notSure: true }),
    item('b', c.id, 'HW 2 a@purdue.edu', '2026-11-08T23:59:00-05:00', { submitted: true, doneBy: { by: 'score' }, score: { text: '10/10', earned: 10, possible: 10, from: 'WebAssign' } }),
    item('c', c.id, 'Reading', null),
  ];
  const d = dash({ courses: [c], items });

  it('counts items per course by code', () => {
    const r = reportFromDashboard(d, migrate({}), [], ctx, opts);
    expect(r.courses[0]!.code).toBe('CHM 11510');
    expect(r.courses[0]!.counts).toEqual({ items: 3, dated: 2, undated: 1, notSure: 1, done: 1 });
  });

  it('adds items only when asked, without score numbers', () => {
    expect(reportFromDashboard(d, migrate({}), [], ctx, opts).items).toBeUndefined();
    const r = reportFromDashboard(d, migrate({}), [], ctx, { includeItems: true, secrets: [] });
    const hw2 = r.items!.find((i) => i.title.startsWith('HW 2'))!;
    expect(hw2).toMatchObject({ course: 'CHM 11510', doneBy: 'score', fullScore: true });
    expect(hw2.title).toBe('HW 2 user@example.com');
    const text = JSON.stringify(r);
    expect(text).not.toContain('10/10');
    expect(text).not.toContain('"earned"');
  });

  it('never sends the quoted page text behind a date', () => {
    const quoted = item('q', c.id, 'HW 9', past, { dueFrom: 'platform', duePlatform: 'ALEKS', dueEvidence: "Read from ALEKS: 'HW 9 Due 11/01 Score 8/10'" });
    const r = reportFromDashboard(dash({ courses: [c], items: [quoted] }), migrate({}), [], ctx, { includeItems: true, secrets: [] });
    expect(r.items![0]).toMatchObject({ dueFrom: 'platform', duePlatform: 'ALEKS' });
    expect(JSON.stringify(r)).not.toContain('Score 8/10');
  });

  it('measures the size limit in UTF-8 bytes', () => {
    const many = Array.from({ length: 1500 }, (_, i) => item(`u${i}`, c.id, `Problem set ${i} – “chapter” `.padEnd(60, '–'), past));
    const r = reportFromDashboard(dash({ courses: [c], items: many }), migrate({}), [], ctx, { includeItems: true, secrets: [] });
    expect(new TextEncoder().encode(JSON.stringify(r)).length).toBeLessThanOrEqual(REPORT_MAX_BYTES);
    expect(r.truncated).toEqual(['items']);
  });

  it('stays under the size limit by cutting visits, then items', () => {
    const many = Array.from({ length: 2000 }, (_, i) => item(`i${i}`, c.id, `Problem set ${i} `.padEnd(80, 'x'), past));
    const big = dash({ courses: [c], items: many });
    const r = reportFromDashboard(big, migrate({}), Array.from({ length: 30 }, (_, i) => visit(i)), ctx, { includeItems: true, secrets: [] });
    expect(new TextEncoder().encode(JSON.stringify(r)).length).toBeLessThanOrEqual(REPORT_MAX_BYTES);
    expect(r.visits).toEqual([]);
    expect(r.truncated).toEqual(['visits', 'items']);
  });

  it('does not cut anything when it fits', () => {
    const r = reportFromDashboard(d, migrate({}), [visit(1)], ctx, { includeItems: true, secrets: [] });
    expect(r.truncated).toBeUndefined();
    expect(r.visits).toHaveLength(1);
  });

  it('sends a course code, never a full course name standing in for one', () => {
    const gs = course('gs:1', 'Intro Programming LE1 Prof Smith', { name: 'Intro Programming LE1 Prof Smith', sources: { gradescope: '1' } });
    const coded = course('gs:2', 'MA 16100', { name: 'MA 16100 Spring', sources: { gradescope: '2' } });
    const pearson = course('pe:1', 'Pearson MyLab', { name: 'Chem 115 Smith MWF', sources: { pearson: '1' } });
    const r = reportFromDashboard(dash({ courses: [gs, coded, pearson], items: [] }), migrate({}), [], ctx, opts);
    expect(r.courses.map((x) => x.code)).toEqual(['Gradescope course 1', 'MA 16100', 'Pearson MyLab']);
    expect(JSON.stringify(r)).not.toContain('Smith');
  });
});
