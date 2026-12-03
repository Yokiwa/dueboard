// Makes the website's share image (src/site/public/og.png, 1200×630) from the built site.
// Run `npm run site:build && npm run site:preview` first, then: node scripts/site-og.mjs [preview URL]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://localhost:4173/dueboard/';
const out = fileURLToPath(new URL('../src/site/public/og.png', import.meta.url));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await page.addInitScript(() => localStorage.setItem('dueboard-site-theme', 'morning-dew'));
await page.goto(`${base}demo/`, { waitUntil: 'networkidle' });
await page.locator('.dashboard-bento').first().waitFor();
// Only the dashboard, without the page header and intro.
await page.addStyleTag({ content: '.site-header, .demo-page-intro, .demo-bar { display: none !important; } .demo-page-stage { margin-top: 12px; }' });
await page.waitForTimeout(500);
await page.screenshot({ path: out });
await browser.close();
console.log(`Saved ${out}`);
