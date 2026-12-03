/* CHANGELOG.md → the website's "What's new" page, at build time. Only the small Markdown subset the changelog uses. */

export interface Release {
  version: string;
  date: string;
  trial: boolean;
  paragraphs: string[];
  bullets: string[];
}

const HEADING = /^## (\S+) — (\S+)(.*)$/;

export function parseChangelog(md: string): Release[] {
  const releases: Release[] = [];
  let current: Release | null = null;
  let block: 'p' | 'li' | null = null;
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd();
    const h = HEADING.exec(line);
    if (h) {
      current = { version: h[1]!, date: h[2]!, trial: /\(trial build\)/i.test(h[3]!), paragraphs: [], bullets: [] };
      releases.push(current);
      block = null;
      continue;
    }
    if (!current) continue;
    if (line.trim() === '') {
      block = null;
    } else if (/^[-*] /.test(line)) {
      current.bullets.push(line.slice(2).trim());
      block = 'li';
    } else if (block === 'li' && /^\s+/.test(line)) {
      current.bullets[current.bullets.length - 1] += ` ${line.trim()}`;
    } else if (block === 'p') {
      current.paragraphs[current.paragraphs.length - 1] += ` ${line.trim()}`;
    } else {
      current.paragraphs.push(line.trim());
      block = 'p';
    }
  }
  return releases;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Escapes, then **bold**, `code`, [text](http(s) url) and (#41) pull request links. Anything else stays text. */
export function renderInline(md: string): string {
  // Code spans first, so nothing inside them is formatted.
  return md
    .split(/(`[^`]*`)/)
    .map((part) => {
      if (part.length > 1 && part.startsWith('`') && part.endsWith('`')) return `<code>${escape(part.slice(1, -1))}</code>`;
      return escape(part)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, text: string, url: string) =>
          /^https?:\/\//i.test(url) ? `<a href="${url}">${text}</a>` : text,
        )
        .replace(/\(#(\d+)\)/g, '(<a href="https://github.com/Yokiwa/dueboard/pull/$1">#$1</a>)');
    })
    .join('');
}

function renderRelease(r: Release): string {
  const paragraphs = r.paragraphs.map((p) => `<p>${renderInline(p)}</p>`).join('');
  const bullets = r.bullets.length ? `<ul>${r.bullets.map((b) => `<li>${renderInline(b)}</li>`).join('')}</ul>` : '';
  return `<article class="changelog-release" id="v${escape(r.version)}"><header><h2>${escape(r.version)}</h2><span class="changelog-date">${escape(r.date)}</span></header>${paragraphs}${bullets}</article>`;
}

export function renderChangelog(releases: Release[]): string {
  const published = releases.filter((r) => !r.trial).map(renderRelease).join('');
  const trials = releases.filter((r) => r.trial);
  const trialHtml = trials.length
    ? `<details class="changelog-trials"><summary>Trial builds</summary>${trials.map(renderRelease).join('')}</details>`
    : '';
  return published + trialHtml;
}
