import { readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { parseChangelog, renderChangelog } from './src/site/build/changelog.ts';
import { SITE_BASE, siteHtmlPlugin } from './src/site/build/html.ts';

/** The website (https://yokiwa.github.io/dueboard/), built from src/site. See docs/superpowers/specs/2026-12-03-website-relaunch-design.md. */
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const siteRoot = resolve(repoRoot, 'src/site');

/** Every page: each .html under src/site except partials/ and public/. */
function pages(dir: string, out: Record<string, string> = {}): Record<string, string> {
  for (const name of readdirSync(dir)) {
    const path = resolve(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== 'partials' && name !== 'public') pages(path, out);
    } else if (name.endsWith('.html')) {
      out[relative(siteRoot, path).replace(/\.html$/, '')] = path;
    }
  }
  return out;
}

export default defineConfig({
  root: siteRoot,
  base: SITE_BASE,
  publicDir: 'public',
  plugins: [react(), tailwindcss(), siteHtmlPlugin({ repoRoot, changelogHtml: (root) => renderChangelog(parseChangelog(readFileSync(resolve(root, 'CHANGELOG.md'), 'utf8'))) })],
  resolve: {
    // The live demo runs the real dashboard and store on an in-memory browser: no extension, nothing saved.
    alias: [{ find: /^wxt\/browser$/, replacement: resolve(siteRoot, 'demo/shims/browser.ts') }],
  },
  build: {
    outDir: resolve(repoRoot, '.output/site'),
    emptyOutDir: true,
    rollupOptions: { input: pages(siteRoot) },
  },
});
