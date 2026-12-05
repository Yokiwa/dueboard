import { hasUnknownTool, type FeedbackPayload } from '../feedback/payload';
import type { SitePayload } from '../feedback/sitePayload';

/** GitHub refuses an issue body longer than this. */
export const GITHUB_BODY_MAX = 65_536;
const TITLE_CHARS = 70;

/** Table cell text that renders as plain text: no HTML, mentions, code spans or column breaks. */
const cell = (s: string | number | undefined) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/@/g, '&#64;')
    .replace(/[|`\\]/g, (c) => `\\${c}`)
    .replace(/\s+/g, ' ')
    .trim();

/** A fenced block whose fence is longer than any run of backticks inside it, so the text can't close it early. */
function fenced(lang: string, text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}${lang}\n${text}\n${fence}`;
}

/** The GitHub issue for one feedback report. */
export function issueFor(p: FeedbackPayload): { title: string; body: string; labels: string[] } {
  const oneLine = p.message.replace(/\s+/g, ' ').trim();
  const title = `[${p.category}] ${oneLine ? oneLine.slice(0, TITLE_CHARS) : '(no message)'}`;

  const about = p.report?.about;
  const head = [
    // In a code block, the student's text can't mention anyone, embed HTML or links, or hide the rest of the issue.
    p.message.trim() ? fenced('text', p.message.trim()) : '_No message._',
    '',
    p.email ? `**Reply to:** \`${p.email.replace(/`/g, '')}\`` : '_No email given._',
    '',
    [p.version, about?.browser, about?.os, `from ${p.from}`].filter(Boolean).join(' · '),
  ];

  const tools = (p.report?.courses ?? []).flatMap((c) => c.unknownTools.map((t) => ({ course: c.code, ...t })));
  if (tools.length > 0) {
    head.push('', '### Unknown tools', '', '| Course | Title | Kind | Host | Links |', '|---|---|---|---|---|');
    for (const t of tools) head.push(`| ${cell(t.course)} | ${cell(t.title)} | ${cell(t.kind)} | ${cell(t.host)} | ${cell(t.count)} |`);
  }
  const top = head.join('\n');

  let body = top;
  if (p.report) {
    const wrap = (json: string) => `${top}\n\n<details><summary>Read report</summary>\n\n${fenced('json', json)}\n\n</details>`;
    body = wrap(JSON.stringify(p.report, null, 2));
    if (body.length > GITHUB_BODY_MAX) body = wrap(JSON.stringify(p.report));
    if (body.length > GITHUB_BODY_MAX) body = `${top}\n\n_The read report was too long for an issue and was left out._`;
  }

  const labels: string[] = [p.category, `v${p.version}`];
  if (hasUnknownTool(p.report)) labels.push('unknown-platform');
  if (p.report?.items) labels.push('has-assignment-list');
  return { title, body: body.slice(0, GITHUB_BODY_MAX), labels };
}

/** The GitHub issue for one website form: a school request, or a note left after removing DueBoard. */
export function siteIssueFor(p: SitePayload): { title: string; body: string; labels: string[] } {
  const message = (p.message ?? '').trim();
  const lines: string[] = [];
  let title: string;
  const labels: string[] = [];
  if (p.kind === 'school') {
    const school = (p.school ?? '').replace(/\s+/g, ' ').trim();
    title = `[school] ${school.slice(0, TITLE_CHARS)}${p.lms ? ` (${p.lms})` : ''}`;
    lines.push(`| School | Learning system |`, `|---|---|`, `| ${cell(school)} | ${cell(p.lms ?? 'not given')} |`, '');
    labels.push('school-request');
    if (p.lms) labels.push(`lms-${p.lms}`);
  } else {
    const reasons = p.reasons ?? [];
    title = `[uninstall] ${reasons.length ? reasons.join(', ') : message.replace(/\s+/g, ' ').slice(0, TITLE_CHARS)}`;
    lines.push(`**Reasons:** ${reasons.length ? reasons.map((r) => cell(r)).join(', ') : '_none ticked_'}`, '');
    labels.push('uninstall');
    if (p.version) labels.push(`v${p.version}`);
  }
  // In a code block, the visitor's text can't mention anyone, embed HTML or links, or hide the rest of the issue.
  lines.push(message ? fenced('text', message) : '_No message._', '');
  lines.push(p.email ? `**Reply to:** \`${p.email.replace(/`/g, '')}\`` : '_No email given._', '', `from the website${p.version ? ` · ${p.version}` : ''}`);
  return { title, body: lines.join('\n').slice(0, GITHUB_BODY_MAX), labels };
}
