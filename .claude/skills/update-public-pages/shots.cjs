// Dashboard screenshots for the README and the website, from a built extension, with made-up courses.
// Usage: npm run build && node .claude/skills/update-public-pages/shots.cjs .output/chrome-mv3 docs/assets
// Writes dashboard-<theme>.png (1280x800) for the four themes into the output folder.
// Add `bento` as a third argument for the Bento layout: dashboard-bento-<theme>.png.
const { chromium } = require('playwright');
const fs = require('fs'); const os = require('os'); const path = require('path');
const THEMES = ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'];
(async () => {
  const [extArg, outArg, layout = 'workspace'] = process.argv.slice(2);
  if (!extArg || !outArg || !['workspace', 'bento'].includes(layout)) throw new Error('usage: node shots.cjs <built extension folder> <output folder> [workspace|bento]');
  const ext = path.resolve(extArg); const outDir = path.resolve(outArg);
  for (const theme of THEMES) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'db-shot-'));
    const ctx = await chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const id = new URL(sw.url()).host;
    const page = await ctx.newPage();
    await page.goto(`chrome-extension://${id}/dashboard.html`);
    await page.waitForTimeout(6000);
    const seed = (theme) => page.evaluate(async ([theme, layout]) => {
      const now = Date.now(), H = 3600e3, D = 24 * H;
      const iso = (ms) => new Date(ms).toISOString();
      const B = 'https://purdue.brightspace.com';
      const day = (d, h, m) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, m, 0, 0); return x.getTime(); };
      const C = [['101', 'CS 18000', 'Problem Solving and Object-Oriented Programming'], ['102', 'MA 26100', 'Multivariate Calculus'], ['103', 'PHYS 17200', 'Modern Mechanics'], ['104', 'ENGL 10600', 'First-Year Composition']];
      const courses = C.map(([id, code, name]) => ({ source: 'brightspace', sourceCourseId: id, code, name: `${code} ${name}`, url: `${B}/d2l/home/${id}`, start: '2026-08-20T04:00:00.000Z', end: '2026-12-20T04:59:00.000Z' }));
      const items = []; let k = 0;
      const work = (ou, title, ms, type = 'assignment') => items.push({ source: 'brightspace', sourceItemId: `dropbox:${++k}`, sourceCourseId: ou, title, type, dueAt: iso(ms), url: `${B}/x/${k}`, submitted: false });
      work('101', 'Project 3 milestone', now + 5 * H + 14 * 60e3);
      work('102', 'Homework 11', day(1, 23, 59));
      work('103', 'Lab report 4', day(2, 17, 0));
      work('104', 'Essay 2 draft', day(3, 23, 59));
      work('102', 'Quiz 8', day(4, 23, 59), 'quiz');
      work('101', 'Lab 8', day(5, 23, 59));
      work('103', 'Problem Set 9', day(6, 23, 59));
      work('104', 'Reading response 6', day(9, 23, 59));
      await chrome.storage.local.set({ schemaVersion: 1, snapshots: { brightspace: { syncedAt: iso(now), courses, items, links: [], partial: [], meetings: [] } }, syncMeta: { brightspace: { lastSuccess: iso(now) } }, settings: { visits: 'off', syllabus: false, theme, layout }, onboarded: true,
        // Setup already finished, so the dashboard shows instead of the first-run setup.
        setup: { completed: ['connect_v1', 'keep_running_v1', 'appearance_v1'] } });
    }, [theme, layout]);
    await seed(theme);
    await page.reload();
    await page.waitForTimeout(4000);
    // The page's own sync attempt fails here (no Brightspace session); put back a clean sync record before the picture.
    await page.evaluate(async () => { await chrome.storage.local.set({ syncMeta: { brightspace: { lastSuccess: new Date().toISOString() } }, visitProgress: null }); });
    await page.waitForTimeout(1500);
    const out = path.join(outDir, layout === 'bento' ? `dashboard-bento-${theme}.png` : `dashboard-${theme}.png`);
    await page.screenshot({ path: out });
    await ctx.close(); fs.rmSync(profile, { recursive: true, force: true });
    console.log('saved', out);
  }
})().catch((e) => { console.error(e); process.exit(1); });
