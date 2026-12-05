import { readdirSync, readFileSync } from 'node:fs';
import { basename, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import { analyticsTag } from '../analytics';

export interface HtmlContext {
  version: string;
  /** How this page reaches the site root: './', '../', or the absolute base on the 404 page. */
  root: string;
  /** This page's public address, for canonical and share tags. */
  pageUrl: string;
  partials: Record<string, string>;
  changelogHtml: string;
  /** The visit-counting tag for the head (src/site/analytics.ts), or ''. */
  analytics?: string;
}

const INCLUDE = /<!-- @include ([\w-]+) -->/g;
const MAX_DEPTH = 5;

function includePartials(html: string, partials: Record<string, string>, depth: number): string {
  return html.replace(INCLUDE, (_, name: string) => {
    const partial = partials[name];
    if (partial === undefined) throw new Error(`Unknown partial: ${name}`);
    if (depth >= MAX_DEPTH) throw new Error(`Partial includes nested too deep (at "${name}")`);
    return includePartials(partial, partials, depth + 1);
  });
}

/** Fills a site page: shared partials, the current version, and the changelog. */
export function renderHtml(html: string, ctx: HtmlContext): string {
  return includePartials(html, ctx.partials, 0)
    .replaceAll('%DUEBOARD_VERSION%', ctx.version)
    .replaceAll('%ROOT%', ctx.root)
    .replaceAll('%PAGE_URL%', ctx.pageUrl)
    .replaceAll('<!-- @changelog -->', ctx.changelogHtml)
    .replaceAll('<!-- @analytics -->', ctx.analytics ?? '');
}

export const SITE_BASE = '/dueboard/';
export const SITE_ORIGIN = 'https://yokiwa.github.io';

/** The public address of a page, from its path under src/site ("demo/index.html" → ".../dueboard/demo/"). */
export function pageUrl(pagePath: string): string {
  return SITE_ORIGIN + SITE_BASE + pagePath.replace(/(^|\/)index\.html$/, '$1');
}

/** The %ROOT% of a page, from its path under src/site. GitHub Pages serves 404.html at any depth: absolute links there. */
export function pageRoot(pagePath: string): string {
  if (pagePath === '404.html') return SITE_BASE;
  const depth = pagePath.split('/').length - 1;
  return depth === 0 ? './' : '../'.repeat(depth);
}

/** Reads `src/site/partials/*.html` into a name → markup map. */
export function readPartials(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of readdirSync(dir)) {
    if (file.endsWith('.html')) out[basename(file, '.html')] = readFileSync(resolve(dir, file), 'utf8');
  }
  return out;
}

/** Vite plugin applying renderHtml to every page, at dev time and in the build. */
export function siteHtmlPlugin(opts: { repoRoot: string; changelogHtml?: (repoRoot: string) => string }): Plugin {
  const { repoRoot } = opts;
  const pagePath = (file: string) => relative(resolve(repoRoot, 'src/site'), file).split(sep).join('/');
  return {
    name: 'dueboard-site-html',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const version = (JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8')) as { version: string }).version;
        return renderHtml(html, {
          version,
          root: pageRoot(pagePath(ctx.filename)),
          pageUrl: pageUrl(pagePath(ctx.filename)),
          partials: readPartials(resolve(repoRoot, 'src/site/partials')),
          changelogHtml: opts.changelogHtml?.(repoRoot) ?? '',
          analytics: analyticsTag(),
        });
      },
    },
  };
}
