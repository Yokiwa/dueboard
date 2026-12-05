// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { issueFor, GITHUB_BODY_MAX } from '../../src/feedback-worker/issue';
import type { FeedbackPayload } from '../../src/feedback/payload';
import type { ReadReport } from '../../src/feedback/report';

const report = (p: Partial<ReadReport> = {}): ReadReport => ({
  about: { version: '1.7.0', browser: 'Chrome 142', os: 'macOS', timeZone: 'UTC', utcOffsetMinutes: 0, madeAt: '2026-12-04T00:00:00Z', classSchedule: true },
  sources: {},
  pendingAccess: [],
  courses: [],
  visits: [],
  ...p,
});
const course = (unknownTools: ReadReport['courses'][number]['unknownTools']) => ({
  code: 'MA 16100', partial: false, counts: { items: 0, dated: 0, undated: 0, notSure: 0, done: 0 }, platforms: [], unknownTools,
});
const base: FeedbackPayload = { category: 'missing', message: 'Möbius homework\nnever shows up in DueBoard, for the whole term, in MA 16100 and others', from: 'popup', version: '1.7.0' };

describe('issueFor', () => {
  it('title is category plus 70 characters on one line', () => {
    const { title } = issueFor(base);
    expect(title).toBe(`[missing] ${'Möbius homework never shows up in DueBoard, for the whole term, in MA 16100 and others'.slice(0, 70)}`);
    expect(title).not.toContain('\n');
    expect(issueFor({ ...base, message: '' }).title).toBe('[missing] (no message)');
  });

  it('labels unknown-platform for any unknown tool, LTI or website', () => {
    expect(issueFor({ ...base, report: report({ courses: [course([{ title: 'Site', kind: 'website', host: 'a.edu', count: 1 }])] }) }).labels).toContain('unknown-platform');
    expect(issueFor({ ...base, report: report({ courses: [course([])] }) }).labels).not.toContain('unknown-platform');
    expect(issueFor({ ...base, report: report({ courses: [course([{ title: 'Möbius', kind: 'lti', count: 2 }])] }) }).labels).toEqual(['missing', 'v1.7.0', 'unknown-platform']);
  });

  it('labels has-assignment-list when items are attached', () => {
    expect(issueFor({ ...base, report: report({ items: [] }) }).labels).toContain('has-assignment-list');
    expect(issueFor(base).labels).toEqual(['missing', 'v1.7.0']);
  });

  it('body has the message, email, the unknown tools table and the collapsed report', () => {
    const { body } = issueFor({ ...base, email: 'a@b.co', report: report({ courses: [course([{ title: 'Möbius | Math', kind: 'lti', count: 2 }])] }) });
    expect(body).toContain('```text\nMöbius homework\nnever shows up');
    expect(body).toContain('a@b.co');
    expect(body).toContain('1.7.0 · Chrome 142 · macOS · from popup');
    expect(body).toContain('| MA 16100 | Möbius \\| Math | lti |  | 2 |');
    expect(body).toMatch(/<details><summary>Read report<\/summary>\n\n```json\n\{/);
  });

  it('escapes every table cell', () => {
    const { body } = issueFor({ ...base, report: report({ courses: [course([{ title: 'T', kind: 'x | y\n# H' as 'lti', count: 1 }])] }) });
    expect(body).toContain('| MA 16100 | T | x \\| y # H |  | 1 |');
  });

  it('a report with backticks cannot break out of its code block', () => {
    const { body } = issueFor({ ...base, report: report({ courses: [course([{ title: 'x ``` y', kind: 'lti', count: 1 }])] }) });
    expect(body).toMatch(/````json\n/);
  });

  it("keeps the issue body under GitHub's limit", () => {
    const items = Array.from({ length: 600 }, (_, i) => ({ course: 'CHM 11510', title: `Problem set ${i} `.padEnd(60, 'x'), type: 'assignment', dueAt: null, sources: ['brightspace'] }));
    const { body } = issueFor({ ...base, message: 'm'.repeat(5000), report: report({ items }) });
    expect(body.length).toBeLessThanOrEqual(GITHUB_BODY_MAX);
  });

  it('keeps the student\'s text inert: no mentions, HTML or links in the message, email or tool table', () => {
    const p: FeedbackPayload = {
      ...base,
      message: 'Hi @octocat <img src=x onerror=alert(1)> [click](https://evil.example) <!-- hidden',
      email: 'me@example.com',
      report: report({ courses: [course([{ title: '@team <b>Lab</b> `x`', kind: 'lti', count: 1 }])] }),
    };
    const { body } = issueFor(p);
    const lines = body.split('\n');
    const fence = lines.findIndex((l) => /^`{3,}text$/.test(l));
    expect(fence).toBeGreaterThanOrEqual(0);
    expect(lines[fence + 1]).toBe(p.message);
    expect(lines[fence + 2]).toBe(lines[fence]!.replace('text', ''));
    expect(body).toContain('**Reply to:** `me@example.com`');
    expect(body).toContain('&#64;team &lt;b&gt;Lab&lt;/b&gt; \\`x\\`');
    expect(body.replace(/^`{3,}text\n[^\n]*\n`{3,}$/m, '').replace(/`me@example\.com`/, '')).not.toMatch(/@octocat|<img|<!--|\]\(https/);
  });
});

describe('siteIssueFor', () => {
  it('files a school request with the school in the title and labels for the learning system', async () => {
    const { siteIssueFor } = await import('../../src/feedback-worker/issue');
    const issue = siteIssueFor({ kind: 'school', school: '  Indiana\nUniversity ', lms: 'canvas', email: 'a@b.edu', message: 'We use @everyone WebAssign' });
    expect(issue.title).toBe('[school] Indiana University (canvas)');
    expect(issue.labels).toEqual(['school-request', 'lms-canvas']);
    expect(issue.body).toContain('| Indiana University | canvas |');
    expect(issue.body).toContain('```text\nWe use @everyone WebAssign\n```');
    expect(issue.body).toContain('**Reply to:** `a@b.edu`');
  });

  it('files an uninstall note with its reasons and version', async () => {
    const { siteIssueFor } = await import('../../src/feedback-worker/issue');
    const issue = siteIssueFor({ kind: 'uninstall', reasons: ['sign-in', 'not-useful'], version: '1.7.6' });
    expect(issue.title).toBe('[uninstall] sign-in, not-useful');
    expect(issue.labels).toEqual(['uninstall', 'v1.7.6']);
    expect(issue.body).toContain('_No message._');
    expect(issue.body).toContain('_No email given._');
    expect(siteIssueFor({ kind: 'uninstall', message: 'Too\nslow' }).title).toBe('[uninstall] Too slow');
  });

  it('keeps a school name from breaking the table or mentioning anyone', async () => {
    const { siteIssueFor } = await import('../../src/feedback-worker/issue');
    expect(siteIssueFor({ kind: 'school', school: 'A | <b>@org</b>' }).body).toContain('| A \\| &lt;b&gt;&#64;org&lt;/b&gt; | not given |');
  });
});
