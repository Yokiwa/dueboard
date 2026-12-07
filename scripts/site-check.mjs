// Checks the built website (.output/site) before it is deployed. Exits 1 and lists every problem it finds.
// Run after `npm run site:build`:  npm run site:check
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = '/dueboard/';
const root = fileURLToPath(new URL('../.output/site/', import.meta.url));
const problems = [];
const problem = (msg) => problems.push(msg);

if (!existsSync(root)) {
  console.error(`No build at ${root}. Run npm run site:build first.`);
  process.exit(1);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = walk(root);
const rel = (p) => relative(root, p).split('\\').join('/');

// 1. Every page the store listings, the sitemap and the navigation rely on.
for (const f of ['index.html', 'install.html', 'privacy.html', 'school.html', 'goodbye.html', 'demo/index.html', 'changelog/index.html', '404.html', 'robots.txt', 'sitemap.xml', 'og.png']) {
  if (!existsSync(join(root, f))) problem(`missing ${f}`);
}

const html = files.filter((f) => f.endsWith('.html'));
const ids = new Map(html.map((f) => [f, new Set([...readFileSync(f, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));

/** The file a site URL points to, or null for another origin. */
function target(fromFile, url) {
  if (/^(mailto:|tel:|javascript:|data:)/i.test(url)) return null;
  if (/^(https?:)?\/\//i.test(url)) return null;
  const [pathPart, hash] = url.split('#');
  const path = pathPart.split('?')[0];
  let file;
  if (path === '') file = fromFile;
  else if (path.startsWith('/')) {
    if (!path.startsWith(BASE)) return { error: `root-absolute link outside ${BASE}: ${url}` };
    file = join(root, path.slice(BASE.length));
  } else file = join(dirname(fromFile), path);
  if (path.endsWith('/') || (existsSync(file) && statSync(file).isDirectory())) file = join(file, 'index.html');
  return { file, hash };
}

for (const f of html) {
  const src = readFileSync(f, 'utf8');
  const name = rel(f);

  // 5. One h1 and a title.
  const h1s = (src.match(/<h1[\s>]/g) ?? []).length;
  if (h1s !== 1) problem(`${name}: ${h1s} <h1> elements (want 1)`);
  if (!/<title>[^<]+<\/title>/.test(src)) problem(`${name}: empty or missing <title>`);
  if (/%[A-Z_]+%|<!-- @(include|changelog|analytics)/.test(src)) problem(`${name}: an unfilled placeholder is left in the page`);

  // 3. Nothing loads from another origin.
  // The one exception: Cloudflare's cookie-free visit counter (src/site/analytics.ts), when a token is set.
  for (const m of src.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) {
    if (m[1] === 'https://static.cloudflareinsights.com/beacon.min.js') continue;
    if (/^(https?:)?\/\//.test(m[1])) problem(`${name}: script from another origin: ${m[1]}`);
  }
  for (const m of src.matchAll(/<link[^>]*\shref="([^"]+)"[^>]*>/g)) {
    if (/rel="canonical"/.test(m[0])) continue;
    if (/^(https?:)?\/\//.test(m[1])) problem(`${name}: <link> to another origin: ${m[1]}`);
  }

  // 2. Every internal link and asset resolves.
  for (const m of src.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const url = m[1];
    if (/rel="canonical"|property="og:/.test(src.slice(Math.max(0, m.index - 80), m.index))) continue;
    const t = target(f, url);
    if (!t) continue;
    if (t.error) {
      problem(`${name}: ${t.error}`);
      continue;
    }
    if (!existsSync(t.file)) {
      problem(`${name}: broken link ${url}`);
      continue;
    }
    if (t.hash && t.file.endsWith('.html') && !ids.get(t.file)?.has(t.hash)) problem(`${name}: link ${url} points to a missing #${t.hash}`);
  }
}

// 3 and 4. Styles load nothing from elsewhere; scripts never talk to an extension.
for (const f of files) {
  if (f.endsWith('.css')) {
    for (const m of readFileSync(f, 'utf8').matchAll(/url\(\s*['"]?((?:https?:)?\/\/[^'")]+)/g)) problem(`${rel(f)}: CSS loads from another origin: ${m[1]}`);
  }
  if (f.endsWith('.js')) {
    const js = readFileSync(f, 'utf8');
    if (/chrome\.runtime|browser\.runtime\.sendMessage/.test(js)) problem(`${rel(f)}: talks to an extension (chrome.runtime / browser.runtime.sendMessage)`);
  }
}

if (problems.length) {
  console.error(`Site check failed (${problems.length}):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Site check passed: ${html.length} pages, ${files.length} files.`);
