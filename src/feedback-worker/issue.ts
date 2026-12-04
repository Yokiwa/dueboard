import { hasUnknownTool, type FeedbackPayload } from '../feedback/payload';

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
