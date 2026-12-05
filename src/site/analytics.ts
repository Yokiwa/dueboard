/**
 * Visit counting for the website only (never the extension): Cloudflare Web Analytics, which sets no cookies and keeps
 * no personal data. It records paths but not query strings, so each promotion channel gets its own short page under
 * go/ (go/reddit.html, …) that counts the visit and then opens the home page. See docs/guide/08-site-analytics.md.
 */

/** The site token from Cloudflare (Web Analytics → Add a site). Empty: no script is added to any page. */
export const CF_WEB_ANALYTICS_TOKEN = '';

/** One page per place DueBoard is shared; links in posts and posters use https://yokiwa.github.io/dueboard/go/<id>.html. */
export const CHANNELS = ['reddit', 'discord', 'wechat', 'instagram', 'poster', 'share', 'store'] as const;

export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

/** The tag that goes in every page's head, or nothing when there is no token. */
export function analyticsTag(token: string = CF_WEB_ANALYTICS_TOKEN): string {
  if (!/^[0-9a-f]{32}$/i.test(token)) return '';
  return `<script defer src="${BEACON_SRC}" data-cf-beacon='{"token": "${token}", "spa": false}'></script>`;
}
