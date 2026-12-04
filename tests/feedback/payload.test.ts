import { describe, expect, it } from 'vitest';
import { hasUnknownLti, MAX_BODY_BYTES, validatePayload } from '../../src/feedback/payload';
import type { ReadReport } from '../../src/feedback/report';

const base = { category: 'missing', message: 'Sapling homework never shows up', from: 'dashboard', version: '1.7.0' };
const report = (tools: ReadReport['courses'][number]['unknownTools']): ReadReport => ({
  about: { version: '1.7.0', browser: 'Chrome 142', os: 'macOS', timeZone: 'UTC', utcOffsetMinutes: 0, madeAt: '2026-12-04T00:00:00Z', classSchedule: true },
  sources: {},
  pendingAccess: [],
  courses: [{ code: 'CHM 11510', partial: false, counts: { items: 0, dated: 0, undated: 0, notSure: 0, done: 0 }, platforms: [], unknownTools: tools }],
  visits: [],
});

describe('validatePayload', () => {
  it('accepts a minimal valid payload', () => {
    expect(validatePayload(base)).toEqual({ ok: true, payload: base });
  });
  it('rejects an unknown category', () => {
    expect(validatePayload({ ...base, category: 'spam' })).toEqual({ ok: false, error: 'category' });
  });
  it('rejects an empty or too long message', () => {
    expect(validatePayload({ ...base, message: '   ' })).toEqual({ ok: false, error: 'message' });
    expect(validatePayload({ ...base, message: 'x'.repeat(5001) })).toEqual({ ok: false, error: 'message' });
  });
  it('allows an empty message for a problem category with a report, not for an idea', () => {
    expect(validatePayload({ ...base, message: '', report: report([]) }).ok).toBe(true);
    expect(validatePayload({ ...base, category: 'idea', message: '', report: report([]) })).toEqual({ ok: false, error: 'message' });
  });
  it('rejects a malformed email and accepts none', () => {
    expect(validatePayload({ ...base, email: 'nope' })).toEqual({ ok: false, error: 'email' });
    expect(validatePayload({ ...base, email: 'a@b.co' }).ok).toBe(true);
  });
  it('rejects an unknown from and a missing version', () => {
    expect(validatePayload({ ...base, from: 'web' })).toEqual({ ok: false, error: 'from' });
    expect(validatePayload({ ...base, version: '' })).toEqual({ ok: false, error: 'version' });
  });
  it('rejects a body over 64 KB', () => {
    const big = report([{ title: 'x'.repeat(MAX_BODY_BYTES), kind: 'lti', count: 1 }]);
    expect(validatePayload({ ...base, report: big })).toEqual({ ok: false, error: 'size' });
  });
  it('rejects a report without courses or with malformed tools', () => {
    expect(validatePayload({ ...base, report: { error: 'x' } })).toEqual({ ok: false, error: 'report' });
    expect(validatePayload({ ...base, report: [] })).toEqual({ ok: false, error: 'report' });
    const bad = report([{ title: 'T', kind: 'x | y' as 'lti', count: 1 }]);
    expect(validatePayload({ ...base, report: bad })).toEqual({ ok: false, error: 'report' });
    const noCount = report([{ title: 'T', kind: 'lti' } as never]);
    expect(validatePayload({ ...base, report: noCount })).toEqual({ ok: false, error: 'report' });
    expect(validatePayload({ ...base, report: report([{ title: 'T', kind: 'lti', count: 1 }]) }).ok).toBe(true);
  });
  it('rejects a non-object', () => {
    expect(validatePayload('hi')).toEqual({ ok: false, error: 'category' });
  });
});

describe('hasUnknownLti', () => {
  it('is true only for an lti unknown tool', () => {
    expect(hasUnknownLti(undefined)).toBe(false);
    expect(hasUnknownLti(report([{ title: 'Site', kind: 'website', host: 'a.edu', count: 1 }]))).toBe(false);
    expect(hasUnknownLti(report([{ title: 'Möbius', kind: 'lti', count: 1 }]))).toBe(true);
  });
});
