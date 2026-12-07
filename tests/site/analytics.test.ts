import { existsSync, readFileSync } from 'node:fs';
import { analyticsTag, BEACON_SRC, CHANNELS, CF_WEB_ANALYTICS_TOKEN } from '../../src/site/analytics';
import { renderHtml } from '../../src/site/build/html';

const TOKEN = '0123456789abcdef0123456789abcdef';

describe('website visit counting', () => {
  it('adds the Cloudflare beacon only with a well-formed token', () => {
    expect(analyticsTag('')).toBe('');
    expect(analyticsTag('"><script>alert(1)</script>')).toBe('');
    expect(analyticsTag(TOKEN)).toBe(`<script defer src="${BEACON_SRC}" data-cf-beacon='{"token": "${TOKEN}", "spa": false}'></script>`);
  });

  it('the head partial has the slot, and renderHtml fills or empties it', () => {
    const head = readFileSync('src/site/partials/head.html', 'utf8');
    expect(head).toContain('<!-- @analytics -->');
    const base = { version: '0', root: './', pageUrl: 'https://yokiwa.github.io/dueboard/', partials: { head }, changelogHtml: '' };
    expect(renderHtml('<!-- @include head -->', { ...base, analytics: analyticsTag(TOKEN) })).toContain(BEACON_SRC);
    expect(renderHtml('<!-- @include head -->', base)).not.toContain('@analytics');
  });

  it('the token, when set, is a Cloudflare site token', () => {
    expect(CF_WEB_ANALYTICS_TOKEN === '' || /^[0-9a-f]{32}$/i.test(CF_WEB_ANALYTICS_TOKEN)).toBe(true);
  });

  it.each(CHANNELS)('go/%s.html counts the visit and opens the home page', (c) => {
    const path = `src/site/go/${c}.html`;
    expect(existsSync(path)).toBe(true);
    const d = new DOMParser().parseFromString(readFileSync(path, 'utf8'), 'text/html');
    expect(d.querySelectorAll('h1')).toHaveLength(1);
    expect(d.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
    expect(d.querySelector('meta[http-equiv="refresh"]')?.getAttribute('content')).toBe('1; url=%ROOT%');
    expect(readFileSync(path, 'utf8')).toContain('<!-- @include head -->');
  });

  it('the privacy policy says the website, not the extension, counts visits', () => {
    expect(readFileSync('src/site/privacy.html', 'utf8')).toMatch(/This website \(not the extension\) counts visits with Cloudflare Web Analytics, which sets no cookies/);
  });
});

it('the extension shares the counted go/share.html link', async () => {
  const { SHARE_URL } = await import('../../src/ui/shareLinks');
  expect(SHARE_URL).toBe('https://yokiwa.github.io/dueboard/go/share.html');
  expect(CHANNELS).toContain('share');
});
