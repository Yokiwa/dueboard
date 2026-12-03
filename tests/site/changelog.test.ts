import { readFileSync } from 'node:fs';
import { parseChangelog, renderChangelog, renderInline } from '../../src/site/build/changelog';

describe('parseChangelog', () => {
  const releases = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'));

  it('reads the real changelog, newest first', () => {
    expect(releases.length).toBeGreaterThan(5);
    expect(releases[0]!.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('marks trial builds', () => {
    expect(releases.find((r) => r.version === '1.5.0')?.trial).toBe(true);
    expect(releases.find((r) => r.version === '1.6.0')?.trial).toBe(false);
  });

  it('splits paragraphs from bullets', () => {
    const [r] = parseChangelog('# Changelog\n\n## 2.0.0 — 2027-01\n\nIntro line.\n\n- **A** first\n- second\n  continued\n');
    expect(r).toEqual({ version: '2.0.0', date: '2027-01', trial: false, paragraphs: ['Intro line.'], bullets: ['**A** first', 'second continued'] });
  });
});

describe('renderInline', () => {
  it('escapes HTML', () => {
    expect(renderInline('a <b> & c "d"')).toBe('a &lt;b&gt; &amp; c &quot;d&quot;');
  });

  it('renders bold, code and http(s) links', () => {
    expect(renderInline('`code`')).toBe('<code>code</code>');
    expect(renderInline('[site](https://example.com/a?b=1&c=2)')).toBe('<a href="https://example.com/a?b=1&amp;c=2">site</a>');
  });

  it('never makes a link out of anything but http(s)', () => {
    expect(renderInline('[x](javascript:alert(1))')).not.toContain('href');
    expect(renderInline('[x](data:text/html,hi)')).not.toContain('href');
  });

  it('links pull request numbers', () => {
    expect(renderInline('**Open** works (#41)')).toBe('<strong>Open</strong> works (<a href="https://github.com/Yokiwa/dueboard/pull/41">#41</a>)');
  });

  it('leaves markup inside code alone', () => {
    expect(renderInline('`**not bold** <i>`')).toBe('<code>**not bold** &lt;i&gt;</code>');
  });
});

describe('renderChangelog', () => {
  const html = renderChangelog(parseChangelog('## 2.0.0 — 2027-01\n\n- new\n\n## 1.9.0 — 2026-12 (trial build)\n\n- tried\n\n## 1.8.0 — 2026-11\n\n- old\n'));

  it('gives each release a heading, newest first', () => {
    expect(html.indexOf('2.0.0')).toBeLessThan(html.indexOf('1.8.0'));
    expect(html).toMatch(/<h2[^>]*>2\.0\.0<\/h2>/);
  });

  it('puts trial builds in one closed section', () => {
    expect(html).toContain('<details class="changelog-trials"><summary>Trial builds</summary>');
    expect(html.indexOf('1.9.0')).toBeGreaterThan(html.indexOf('Trial builds'));
    expect(html.match(/<details/g)).toHaveLength(1);
  });
});
