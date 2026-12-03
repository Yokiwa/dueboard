# Website Relaunch (Phase 1) Implementation Plan

> **For agentic workers (Codex):** Read `AGENTS.md` and the spec below first. Both win over anything in this plan or in
> any skill. Work through the tasks in order and tick the checkboxes (`- [ ]`) as you go. If you have the Superpowers
> skills installed, use `executing-plans`.
>
> **Prompt to start Codex with:** "Execute `docs/superpowers/plans/2026-12-03-website-relaunch.md` task by task. Do
> Task 0 first, including installing the skills it lists. Stop and tell me if a step's expected result does not
> happen."

**Goal:** Replace the hand-written GitHub Pages site with a student-facing product site that has a live, in-browser demo
of the real DueBoard dashboard.

**Architecture:** The pages are static HTML built by Vite in multi-page mode from `src/site/`. Shared header and footer,
the version number and the changelog are injected at build time by a small HTML plugin. Interactive parts (the demo and
the theme switcher) are React islands. The demo renders the real `src/ui` components against an in-memory sample store.
`site.config.ts` aliases `src/storage/store.ts`, `src/ui/messaging.ts` and `wxt/browser` to shims, so no extension code
changes. A GitHub Actions workflow deploys the build to Pages.

**Tech Stack:** Vite, React 19, Tailwind v4, `src/ui/tokens.css` and the dashboard themes, bundled Geist fonts, Vitest
with happy-dom, and Playwright (pre-installed) for visual QA.

**Spec:** `docs/superpowers/specs/2026-12-03-website-relaunch-design.md`. Read all of it before Task 1.

## Global Constraints

- Audience is **students only**. There is no instructor page or section. Professors who read along must see a
  responsible tool: it plans, it never does the work.
- Copy is English only. Every claim must be true of the current release, so use the README's wording when in doubt.
  Platform support follows the README's three tiers, including "tested on sample pages only".
- No made-up testimonials, user counts, ratings or "used by N". No hype words: *revolutionary, supercharge, game-changer,
  hack, cheat, auto-submit, beat your professor*.
- No analytics, pixels, popups, email capture, exit-intent, countdown-urgency or A/B tools. The page makes no
  third-party requests: fonts come from `@fontsource-variable/*`, with no CDNs.
- No Purdue, Brightspace or vendor logos and no Purdue branding colors. Platform names appear as plain text only. The
  footer keeps "not affiliated with Purdue University, D2L Brightspace, Gradescope, Pearson, Wiley or any other platform
  it reads".
- Use the Chrome Web Store URL exactly: `https://chromewebstore.google.com/detail/lbmhglpjaedaijknkngdpoacagdgmoji`.
- The site lives under `https://yokiwa.github.io/dueboard/`, so Vite `base` is `/dueboard/` and nothing links to a bare
  `/`.
- `install.html` and `privacy.html` keep those exact paths, because the store listings link to them. The privacy
  policy's text keeps its meaning word for word; only the styling changes.
- The site theme key in `localStorage` stays `dueboard-site-theme`. The choices are `automatic`, `morning-dew`,
  `noon-cafe`, `dusk-lullaby` and `nightowl`.
- Code goes only in `src/site/`, site tests in `tests/site/`, and scripts in `scripts/`. The only new root file is
  `site.config.ts`. Do not change extension behavior: `npm run build` output must work as before.
- Prefer no new dependencies. If `vite` or `@vitejs/plugin-react` are only transitive, add them as explicit
  `devDependencies` at the versions already in `package-lock.json`. Name every `package.json` and `.github/` change in
  the PR.
- Do not touch `package.json` `version` or `CHANGELOG.md`, and do not delete `docs/*.html`, `docs/site.css` or
  `docs/theme.js`. That cleanup is a follow-up after the maintainer switches Pages over.
- Every interactive element works by keyboard and has a visible focus. Contrast is WCAG AA on all four themes. Motion
  respects `prefers-reduced-motion`.

## Review Focus

1. **Sub-path hosting.** Any root-absolute link or asset (`/demo/`, `/assets/x.png`) breaks under `/dueboard/`.
   `scripts/site-check.mjs` (Task 8) resolves every internal `href` and `src` against the build output.
2. **Old URLs.** `/dueboard/install.html` and `/dueboard/privacy.html` must exist after the build, and the privacy text
   must be unchanged. Covered by the site-check (Task 8) and the privacy parity test (Task 6).
3. **The visitor's clock.** The demo is built from the visitor's `now`. At 23:59, on a Sunday, or near a DST change,
   upcoming items must still be in the future and the week view must have class meetings. Covered by the fixture tests
   at those times (Task 2).
4. **The demo failing or JS disabled.** Every page must still read fully without JavaScript. If the demo throws, the
   visitor sees a static screenshot, not a blank box. Covered by the ErrorBoundary fallback test (Task 3) and the
   `<noscript>`/static-content check (Task 5).
5. **Changelog content.** `CHANGELOG.md` text with `<`, `&`, a `javascript:` link or an unknown markdown construct must
   render as safe text. Covered by the `renderInline` escaping tests (Task 6).

---

### Task 0: Branch, skills and baseline

**Files:** none in the repo. Skills are installed in the user's Codex directory and are **not committed**.

- [ ] **Step 1: Start from the latest `main`** (AGENTS.md §1)

```bash
git fetch origin && git switch main && git pull --ff-only origin main && git switch -c feat/website-relaunch
```

- [ ] **Step 2: Install skills.** Codex loads user skills from `~/.codex/skills/` (`$CODEX_HOME/skills`). If your Codex
  version reads `~/.agents/skills/` instead, copy the folders there. Restart Codex afterwards.

```bash
mkdir -p ~/.codex/skills /tmp/skills-src && cd /tmp/skills-src
git clone --depth 1 https://github.com/anthropics/skills anthropic-skills
cp -r anthropic-skills/skills/frontend-design anthropic-skills/skills/webapp-testing ~/.codex/skills/
git clone --depth 1 https://github.com/coreyhaines31/marketingskills
cp -r marketingskills/skills/{copywriting,copy-editing,cro,seo-audit,launch,marketing-psychology} ~/.codex/skills/
git clone --depth 1 https://github.com/openai/skills openai-skills
cp -r openai-skills/skills/.curated/playwright openai-skills/skills/.curated/screenshot ~/.codex/skills/
```

Before relying on a skill, open its `LICENSE` file. `marketingskills` is MIT. For `anthropic-skills`, check each
folder's license.

| Skill | Source | Use it in | Ignore from it |
|---|---|---|---|
| `frontend-design` | anthropics/skills | Tasks 4, 5 (layout, type and motion of the landing page) | Its push for a new aesthetic. Stay within `tokens.css`, Geist and the four themes. |
| `webapp-testing` | anthropics/skills | Tasks 3, 9 (Playwright checks of the built site) | none |
| `playwright`, `screenshot` | openai/skills (repo deprecated; the files still work) | Task 9 (screenshots at 360/768/1280, before/after for the PR) | none |
| `copywriting`, `copy-editing` | coreyhaines31/marketingskills | Task 5 (hero, problem, features, FAQ, CTA copy) | Anything conflicting with the Global Constraints |
| `cro` | coreyhaines31/marketingskills | Task 5 (section order, one primary action, friction) | Popups, exit-intent, urgency timers, email capture, A/B tools |
| `seo-audit` | coreyhaines31/marketingskills | Task 7 (titles, descriptions, OG, sitemap) | Rating or review schema |
| `launch`, `marketing-psychology` | coreyhaines31/marketingskills | Task 5 (only to sharpen the student's pain and the trust block) | Scarcity, fake social proof, anchoring with invented numbers |

- [ ] **Step 3: Baseline**

```bash
cd <repo> && npm install && npm run compile && npm test
```

Expected: both pass before you change anything. If not, stop and tell the user.

---

### Task 1: Site build skeleton

**Files:**
- Create: `site.config.ts`, `src/site/build/html.ts`, `src/site/index.html` (placeholder), `src/site/partials/header.html`, `src/site/partials/footer.html`
- Modify: `package.json` (scripts only, plus explicit devDependencies if needed per Global Constraints)
- Test: `tests/site/html.test.ts`

**Interfaces:**
- Produces: `renderHtml(html: string, ctx: { version: string; partials: Record<string, string>; changelogHtml: string }): string`
  - replaces every `%DUEBOARD_VERSION%` with `ctx.version`
  - replaces `<!-- @include NAME -->` with `ctx.partials[NAME]`, and resolves includes nested inside partials (it throws past depth 5). **Throws** `Error('Unknown partial: NAME')` if one is missing.
  - replaces `<!-- @changelog -->` with `ctx.changelogHtml`
- Produces: `siteHtmlPlugin(): Plugin` (Vite), exported from the same file. It reads `package.json` version, `src/site/partials/*.html` and (from Task 6) the rendered changelog, and calls `renderHtml` in `transformIndexHtml`.
- Produces: npm scripts `site:dev` (`vite --config site.config.ts`), `site:build` (`vite build --config site.config.ts`), `site:preview` (`vite preview --config site.config.ts`).
- `site.config.ts`: `root: 'src/site'`, `base: '/dueboard/'`, `publicDir: 'public'` (that is, `src/site/public`), `build.outDir: '../../.output/site'`, `emptyOutDir: true`, multi-page `rollupOptions.input` for every `*.html` under `src/site` except `partials/`, plugins `react()`, `tailwindcss()`, `siteHtmlPlugin()`. Aliases come in Task 2.

- [ ] **Step 1: Write the failing tests**

```ts
it('injects the version everywhere', () => {
  expect(renderHtml('<p>v%DUEBOARD_VERSION%</p><i>%DUEBOARD_VERSION%</i>', ctx({ version: '1.6.2' })))
    .toBe('<p>v1.6.2</p><i>1.6.2</i>');
});
it('includes partials, including a partial inside a partial', () => {
  const out = renderHtml('<!-- @include header -->', ctx({ partials: { header: '<h>%DUEBOARD_VERSION%<!-- @include nav --></h>', nav: '<nav/>' }, version: '9' }));
  expect(out).toBe('<h>9<nav/></h>');
});
it('throws on an unknown partial', () => {
  expect(() => renderHtml('<!-- @include nope -->', ctx({}))).toThrow('Unknown partial: nope');
});
it('injects the changelog', () => {
  expect(renderHtml('<main><!-- @changelog --></main>', ctx({ changelogHtml: '<ol></ol>' }))).toBe('<main><ol></ol></main>');
});
```

(`ctx(p)` is a local helper that fills `{ version: '0', partials: {}, changelogHtml: '' }`.)

- [ ] **Step 2:** Run `npx vitest run tests/site/html.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `renderHtml` and `siteHtmlPlugin` in `src/site/build/html.ts`. Then add `site.config.ts`, the scripts, and a placeholder `src/site/index.html` that uses both partials and `%DUEBOARD_VERSION%`.
- [ ] **Step 4:** Run `npx vitest run tests/site/html.test.ts && npm run site:build && npm run compile`. Expected: PASS. `.output/site/index.html` contains the version from `package.json`, and its asset URLs start with `/dueboard/`.
- [ ] **Step 5:** Commit: `git commit -m "feat(site): Vite multi-page build for the website"`

---

### Task 2: Demo sample data and extension shims

**Files:**
- Create: `src/site/demo/fixture.ts`, `src/site/demo/shims/store.ts`, `src/site/demo/shims/messaging.ts`, `src/site/demo/shims/browser.ts`
- Modify: `site.config.ts` (add `resolve.alias`)
- Test: `tests/site/fixture.test.ts`, `tests/site/shimStore.test.ts`

**Interfaces:**
- Produces: `demoStore(now: Date): StoreShape`, written as a typed `StoreShape` literal (with `DEFAULT_SETTINGS` from `src/core/types.ts`). **Do not import `src/storage/store.ts` from the fixture or the shims.** The alias would point that import back at the shim itself. Its contents:
  - Four made-up courses with Brightspace snapshots: `CS 18000`, `MA 26100`, `PHYS 17200`, `ENGL 10600`. Gradescope items for CS 18000 and a Pearson item for MA 26100. A WileyPLUS-style shortcut link on PHYS 17200.
  - The next deadline 26 h after `now`. At least 3 items due within 48 h and at least 8 within 7 days, spread over at least 4 different days.
  - One item 2 days overdue, unsubmitted, with no completion record. One item whose completion state is `unknown` (it lands in "Not sure"). One handed-in item with a score (`completion` `state: 'done', by: 'score'`). One syllabus suggestion.
  - Class meetings (`meetings`) on every weekday of the current week: CS 18000 lecture MWF 9:30–10:20 and PHYS 17200 recitation TTh 13:30–14:20, in the visitor's local time.
  - `syncMeta.brightspace.lastSuccess = now`, and `settings.theme = 'automatic'`.
  - Titles are fictional and plausible ("Project 3: Bank Simulator", "Homework 11", "Lab 9: Projectile Motion", "Essay 2 draft"). No real instructor names.
- Produces (store shim): the same named exports as `src/storage/store.ts` that anything reachable from the demo imports, at least `loadStore`, `onStoreChange`, `toggleDone`, `removeManualItem`, `removeManualLink`, `addManualItem`, `hideSuggestion`, `saveSettings`, `getVisitProgress`, `type VisitProgress`. They work on one in-memory `StoreShape` and notify `onStoreChange` listeners. Also exports `resetDemoStore(now?: Date): void`. Type it with `satisfies Pick<typeof import('../../../storage/store'), …>` so signatures cannot drift. A type-only import is erased at build time, so it does not hit the alias. Write functions that the demo never needs (sync bookkeeping, visit windows) as no-ops that resolve. If `vite build` reports a missing export, add it as a no-op.
- Produces (messaging shim): `sendToBackground<T>(msg): Promise<T>`, which resolves `null` for every message.
- Produces (browser shim): `export const browser`, a recursive `Proxy` whose function calls resolve `undefined`, with `runtime.getURL(p) => p` and `permissions.contains() => Promise<false>`. Also `export default browser`.
- `site.config.ts` `resolve.alias`: map the absolute paths of `src/storage/store.ts` and `src/ui/messaging.ts`, and the bare id `wxt/browser`, to the three shims. Use the regex/`find` form so relative imports (`../../storage/store`) are caught.

- [ ] **Step 1: Write the failing tests**

```ts
// fixture.test.ts, run for each `now` in: Wed 2026-12-02T14:00-05:00, Wed 23:59, Sun 2026-12-06T12:00, and the DST day 2026-11-01T01:30-05:00
const d = buildDashboard(demoStore(now), now);
expect(d.courses.map((c) => c.code)).toEqual(expect.arrayContaining(['CS 18000', 'MA 26100', 'PHYS 17200', 'ENGL 10600']));
expect(new Date(d.nextDue!.dueAt!).getTime()).toBeGreaterThan(now.getTime());
expect(dueCounts(d.items, now).within48).toBeGreaterThanOrEqual(3);
expect(dueCounts(d.items, now).week).toBeGreaterThanOrEqual(8);
expect(d.items.some((i) => i.dueAt && new Date(i.dueAt) < now && !i.submitted && !i.doneByUser)).toBe(true);
expect(d.meetings.length).toBeGreaterThanOrEqual(5);
```

```ts
// shimStore.test.ts
it('toggleDone changes loadStore and notifies listeners', async () => {
  resetDemoStore(now); const seen = vi.fn(); const off = onStoreChange(seen);
  const key = /* sourceKey of the next-due item */;
  await toggleDone([key], true);
  expect((await loadStore()).userState /* done flag for key */).toBeTruthy();
  expect(seen).toHaveBeenCalledTimes(1); off();
});
it('resetDemoStore discards changes', async () => { /* toggle, reset, expect not done */ });
```

Read `toggleDone` in `src/storage/store.ts` to see where the done flag lives, and assert on that same field.

- [ ] **Step 2:** Run `npx vitest run tests/site`. Expected: FAIL.
- [ ] **Step 3:** Implement `fixture.ts` and the three shims, and add the aliases.
- [ ] **Step 4:** Run `npx vitest run tests/site && npm run compile && npm run site:build && npm run build`. Expected: all PASS, and the extension build is unaffected.
- [ ] **Step 5:** Commit: `git commit -m "feat(site): sample store and extension shims for the live demo"`

---

### Task 3: The live demo (`/demo/` and embeddable islands)

**Files:**
- Create: `src/site/demo/DemoApp.tsx`, `src/site/demo/mount.tsx`, `src/site/demo/demo.css`, `src/site/demo/index.html`, `src/site/public/demo-fallback.png` (copy `docs/assets/dashboard-morning-dew.png`)
- Test: `tests/site/demoApp.test.tsx`

**Interfaces:**
- Consumes: the store shim (Task 2) through the real `useStore`/`useDashboard`, which the aliases make work unchanged.
- Produces: `DemoApp({ variant }: { variant: 'full' | 'section' | 'hero' })`
  - `hero`: only the bento row (`NextDueBanner`, `StatTiles`, `WeekLoad`).
  - `section`: the bento row, `ViewTabs`, and the three views. View state is **local** (`useState<View>('courses')`), not `useView`, so it is never persisted.
  - `full`: the same as `section`, inside `AppShell`, with a demo header (brand, `ThemeSwitcher`, "Sample data" chip). No Refresh, no settings, no banners, no onboarding.
  - Every variant: wrapped in `DoneToastProvider` and in `ErrorBoundary` with the fallback `<img src=".../demo-fallback.png" alt="…">`. Root element `<div class="demo-root dueboard-themed" data-theme=…>`.
  - A persistent bar in `section` and `full`: "Sample data · Install DueBoard to see your own courses" with the Chrome Web Store button.
  - A click on any `<a>` inside `.demo-root` whose href is not a page of this site is prevented (capture phase), and a toast appears: "In the extension, this opens the real assignment."
  - `ThemeSwitcher` `onChange` calls the shim `saveSettings` **and** the site theme setter from Task 4, so the whole page changes theme with it.
- Produces: `mountIslands(root: ParentNode = document): void`, which renders `DemoApp` into every `[data-demo="hero|section|full"]`.

- [ ] **Step 1: Write the failing tests.** Mock `../../src/storage/store` and `../../src/ui/messaging` with the shim modules via `vi.mock`.

```tsx
it('shows the sample next deadline with a live countdown', async () => { render(<DemoApp variant="hero" />); expect(await screen.findByText(/Project 3/)).toBeInTheDocument(); });
it('switches to To-do and shows Overdue', async () => { render(<DemoApp variant="section" />); await user.click(screen.getByRole('tab', { name: /to-do/i })); expect(await screen.findByText(/Overdue/)).toBeInTheDocument(); });
it('ticking an item marks it done', async () => { /* click the item's Done checkbox, expect it checked */ });
it('assignment links do not navigate and explain why', async () => { /* click a link, expect toast text */ });
it('shows the install bar with the store link', () => { /* getByRole('link', { name: /add to chrome/i }) has the CWS href */ });
it('falls back to a screenshot when a component throws', () => { /* force a throw in a child; expect img with demo-fallback */ });
it('never calls the extension', async () => { /* spy on fakeBrowser.runtime.sendMessage; interact; expect not called */ });
```

Use the role and label text that the existing views actually render. Check `tests/ui/*.test.tsx` for working queries.

- [ ] **Step 2:** Run `npx vitest run tests/site/demoApp.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement. `demo/index.html` is full-screen (`<div data-demo="full">`) with the header and footer partials and a `<noscript>` holding the fallback image.
- [ ] **Step 4:** Run the tests and `npm run site:build && npm run site:preview`. Open `/dueboard/demo/` with the `webapp-testing` skill: no console errors, tabs work, a tick persists until reload.
- [ ] **Step 5:** Commit: `git commit -m "feat(site): live demo of the dashboard with sample courses"`

---

### Task 4: Site shell: theme, header, footer, base styles

**Files:**
- Create: `src/site/lib/theme.ts`, `src/site/main.ts` (shared entry: fonts, CSS, theme, islands), `src/site/styles/site.css`
- Modify: `src/site/partials/header.html`, `src/site/partials/footer.html`
- Test: `tests/site/theme.test.ts`

**Interfaces:**
- Produces: `THEME_KEY = 'dueboard-site-theme'`, `readThemeChoice(storage: Pick<Storage, 'getItem'>): DashboardTheme` (invalid or throwing storage → `'automatic'`), `applySiteTheme(choice: DashboardTheme, now: Date, el: HTMLElement = document.body): void` (sets `data-theme` to `displayedTheme(choice, now)` and `data-theme-mode` to `choice`), `setSiteTheme(choice: DashboardTheme): void` (saves and applies, with a view transition if available), `initSiteTheme(): void` (applies on load, re-checks Automatic every minute, wires `[data-theme-switch]` and `[data-theme-pick]` as `docs/theme.js` does today).
- Pages use `<body class="dueboard-themed site">` so the dashboard theme variables apply. `site.css` imports `src/ui/tokens.css` and the theme blocks from `src/entrypoints/dashboard/dashboard.css` (import that file directly, not a copy).
- Header nav: Demo (`demo/`), How it works (`./#how`), Privacy (`privacy.html`), Install (`install.html`), GitHub. On phones it collapses to a `<details>` menu (no JS needed).
- Footer: the not-affiliated sentence, "An open-source, student-built project", and links to GitHub, Privacy, Changelog (`changelog/`) and Install.

- [ ] **Step 1: Write the failing tests:** `readThemeChoice` returns `'automatic'` for `null`, `'bogus'` and a throwing storage. It returns `'nightowl'` when saved. `applySiteTheme('automatic', new Date('2026-12-02T23:30'))` sets `data-theme="nightowl"`, and at `08:00` sets `"morning-dew"`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Apply the theme in a tiny inline script in `<head>` (from a partial) before first paint, so there is no flash of the wrong theme.
- [ ] **Step 4:** Run the tests and `npm run site:build`. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -m "feat(site): shared header, footer and study themes"`

---

### Task 5: Home page

**Files:**
- Modify: `src/site/index.html`
- Create: `src/site/styles/home.css`, and section illustrations (inline SVG) if needed
- Test: `tests/site/content.test.ts`

Use the `copywriting`, `cro` and `frontend-design` skills here, within the Global Constraints. Build the sections in the
spec's order (Design → Home page, items 1–11) with these anchors: `#how`, `#demo`, `#features`, `#platforms`, `#trust`,
`#faq`.

Fixed copy (keep it exactly):
- `<h1>`: **Every deadline, one page.**
- Under the hero buttons: `Version %DUEBOARD_VERSION% · Free · Open source · Chrome, Edge and Firefox · Currently for Purdue's Brightspace`
- Trust block heading: **What DueBoard never does**

The FAQ answers at least these questions, as `<details>` elements: *Is it allowed to use? · Is my data safe? · Will it
work for my courses? · What if one of my platforms isn't read? · Does it work on Firefox, Edge or Safari? · What happens
when I uninstall?* The first answer says DueBoard only reads what you can already see when signed in, and never submits
work or opens quizzes, exams or proctoring tools. Safari: not supported.

The hero has `<div data-demo="hero">` and `#demo` has `<div data-demo="section">`. Each has static fallback content
inside (the screenshot `<img>`) that the island replaces, so the page reads fully without JS.

- [ ] **Step 1: Write the failing test** (`content.test.ts` reads the HTML files from `src/site` as text and parses them with happy-dom's `DOMParser`):

```ts
const pages = ['index.html', 'demo/index.html', 'install.html', 'privacy.html', 'changelog/index.html', '404.html'];
it.each(pages)('%s has one h1, a title and a description', (p) => { /* exactly 1 h1; <title> non-empty; meta[name=description] 50–160 chars */ });
it('home links to the store, the demo, install and privacy', () => { /* hrefs include CWS URL, 'demo/', 'install.html', 'privacy.html' */ });
it('home has the trust block and at least 6 FAQ entries', () => { /* #trust h2 text; #faq details count >= 6 */ });
it('demo islands have static fallback content', () => { /* each [data-demo] contains an img with alt */ });
it.each(pages)('%s uses no banned words and no logos', (p) => {
  expect(text(p)).not.toMatch(/revolutionary|supercharge|game.?changer|\bhack\b|\bcheat|auto-?submit|beat your professor|testimonial/i);
  expect(html(p)).not.toMatch(/purdue[^"']*\.(png|svg|jpg)|brightspace[^"']*\.(png|svg|jpg)/i);
});
it.each(pages)('%s has no root-absolute internal links', (p) => { /* no href/src starting with "/" but not "//" */ });
// Source HTML uses relative paths everywhere (`./main.ts`, `../main.ts`, `install.html`). Vite rewrites them under `base`.
```

Until Task 6 creates the other pages, run the per-page checks only on the pages that exist. Remove that guard in Task 6.

- [ ] **Step 2:** Run `npx vitest run tests/site/content.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the page.
- [ ] **Step 4:** Run the tests, then `npm run site:dev`. Check 360 px, 768 px and 1280 px in all four themes plus Automatic, and check with JS disabled.
- [ ] **Step 5:** Commit: `git commit -m "feat(site): student-facing home page"`

---

### Task 6: Install, Privacy, Changelog, 404

**Files:**
- Create: `src/site/install.html`, `src/site/privacy.html`, `src/site/changelog/index.html`, `src/site/404.html`, `src/site/build/changelog.ts`, `src/site/public/install/*` (copy `docs/assets/install/*`), `src/site/public/icon.svg`
- Modify: `src/site/build/html.ts` (`siteHtmlPlugin` reads `CHANGELOG.md` and passes `renderChangelog(parseChangelog(md))`)
- Test: `tests/site/changelog.test.ts`, `tests/site/privacyParity.test.ts`

**Interfaces:**
- Produces: `interface Release { version: string; date: string; trial: boolean; paragraphs: string[]; bullets: string[] }`
- Produces: `parseChangelog(md: string): Release[]`. Splits on `## <version> — <date>`. `trial` is true when the heading contains `(trial build)`.
- Produces: `renderInline(md: string): string`. It HTML-escapes first, then applies `**bold**`, `` `code` ``, `[text](url)` (only for `http:`/`https:` URLs; anything else renders as plain text), and `(#41)`, which becomes a link to `https://github.com/Yokiwa/dueboard/pull/41`.
- Produces: `renderChangelog(releases: Release[]): string`. Newest first. Each release is an `<article>` with an `h2`. Trial builds are grouped inside one closed `<details>` titled "Trial builds".

- [ ] **Step 1: Write the failing tests**

```ts
const releases = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'));
expect(releases[0].version).toMatch(/^\d+\.\d+\.\d+$/);
expect(releases.find((r) => r.version === '1.5.0')?.trial).toBe(true);
expect(renderInline('a <b> & c')).toBe('a &lt;b&gt; &amp; c');
expect(renderInline('[x](javascript:alert(1))')).not.toContain('href');
expect(renderInline('**Open** works (#41)')).toBe('<strong>Open</strong> works (<a href="https://github.com/Yokiwa/dueboard/pull/41">#41</a>)');
expect(renderInline('`code`')).toBe('<code>code</code>');
```

```ts
// privacyParity.test.ts: same words, new styling
const norm = (html: string) => /* parse, take <main> textContent, collapse whitespace */;
expect(norm(read('src/site/privacy.html'))).toBe(norm(read('docs/privacy.html')));
```

- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Port `install.html` content from `docs/install.html`. Keep the steps and screenshots, point image paths at `install/…`, and leave the Firefox note as it is. `404.html` links home and to `demo/`. Remove the "existing pages only" guard from `content.test.ts`.
- [ ] **Step 4:** Run `npx vitest run tests/site && npm run site:build`. Expected: PASS. `.output/site/install.html`, `privacy.html`, `changelog/index.html` and `404.html` exist.
- [ ] **Step 5:** Commit: `git commit -m "feat(site): install, privacy, changelog and 404 pages"`

---

### Task 7: SEO and share images

**Files:**
- Create: `src/site/public/robots.txt`, `src/site/public/sitemap.xml`, `src/site/public/og.png` (1200×630), `scripts/site-og.mjs`
- Modify: every page's `<head>` (through a `head` partial plus per-page title and description)

Use the `seo-audit` skill here.

- [ ] **Step 1:** Add to `content.test.ts`: every page has `link[rel=canonical]` starting with `https://yokiwa.github.io/dueboard/`, `meta[property="og:image"]` ending in `og.png`, `meta[name="twitter:card"]` with the value `summary_large_image`, and `<html lang="en">`. Run it. Expected: FAIL.
- [ ] **Step 2:** Implement the head tags. `sitemap.xml` lists the six page URLs. `robots.txt` allows everything and names the sitemap.
- [ ] **Step 3:** `scripts/site-og.mjs` uses the pre-installed Playwright (`require('playwright')`, `chromium.launch()`, no install). It opens the previewed `/dueboard/demo/` in Morning Dew at 1200×630, `deviceScaleFactor: 1`, and saves `src/site/public/og.png`. Run it once and commit the PNG.
- [ ] **Step 4:** Run the tests and `npm run site:build`. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -m "feat(site): SEO tags, sitemap and share image"`

---

### Task 8: Build check, CI and Pages deploy

**Files:**
- Create: `scripts/site-check.mjs`, `.github/workflows/pages.yml`
- Modify: `.github/workflows/ci.yml`, `package.json` (script `site:check`: `node scripts/site-check.mjs`)

`site-check.mjs` reads `.output/site` and exits 1, listing every problem, if any of these fail:
1. `index.html`, `install.html`, `privacy.html`, `demo/index.html`, `changelog/index.html`, `404.html`, `robots.txt` and `sitemap.xml` exist.
2. Every `href` and `src` in every HTML file that points inside the site (starting with `/dueboard/` or relative) resolves to an existing file. A trailing `/` means `index.html`; a `#fragment` must exist as an `id` on the target page.
3. No `<script src>`, `<link href>` or CSS `url()` points to another origin.
4. No built JS contains `chrome.runtime` or `browser.runtime.sendMessage`. (The shims must have replaced them.)
5. Every HTML page has exactly one `<h1>` and a non-empty `<title>`.

- [ ] **Step 1:** Write `site-check.mjs`. Prove it fails by temporarily renaming `.output/site/privacy.html` and running it (expect exit 1 naming `privacy.html`). Restore, run again, and expect exit 0.
- [ ] **Step 2:** In `ci.yml`, after "Build", add the steps `npm run site:build` and `npm run site:check`.
- [ ] **Step 3:** Create `pages.yml`. It runs on push to `main` and on `workflow_dispatch`, with permissions `contents: read`, `pages: write`, `id-token: write`, and concurrency group `pages`. Steps: checkout, setup-node 22 with npm cache, `npm ci`, `npm run site:build`, `npm run site:check`, `actions/upload-pages-artifact@v3` (path `.output/site`), then a deploy job with `actions/deploy-pages@v4` in environment `github-pages`.
- [ ] **Step 4:** Run `npm run compile && npm test && npm run build && npm run site:build && npm run site:check`. Expected: all pass.
- [ ] **Step 5:** Commit: `git commit -m "ci(site): check the built site and deploy it to GitHub Pages"`

---

### Task 9: Visual QA and before/after screenshots

Use the `webapp-testing`, `playwright` and `screenshot` skills. Nothing goes in the repo except the screenshots in
`design/mockups/`.

- [ ] **Step 1:** Run `npm run site:build && npm run site:preview`. With Playwright, visit every page at 360×800, 768×1024 and 1280×800, in Morning Dew and Nightowl. Fail on any console error or failed request.
- [ ] **Step 2:** Keyboard pass on the home page and `/demo/`. Tab through every link and button, check that focus is visible, and that the view tabs and Done checkboxes work with Enter or Space. Check `prefers-reduced-motion: reduce` (no section-reveal animation).
- [ ] **Step 3:** Contrast. For body text, muted text and buttons in all four themes, compute the contrast from the computed colors and confirm at least 4.5:1 (3:1 for large text). Fix the tokens that fail **in `src/site/styles`** only, never in `src/ui/tokens.css`.
- [ ] **Step 4:** Save before/after screenshots (`deviceScaleFactor: 2`): before is the live https://yokiwa.github.io/dueboard/, after is the preview home page. Name them `design/mockups/2026-12-03-website-before.png` and `…-after.png`, plus `…-after-mobile.png`. Commit them: `git commit -m "docs(site): before/after screenshots"`

---

### Task 10: Pull request

- [ ] **Step 1:** Run `git fetch origin && git merge origin/main`. Re-run `npm run compile && npm test && npm run build && npm run site:build && npm run site:check`. All must pass.
- [ ] **Step 2:** Push: `git push -u origin feat/website-relaunch`.
- [ ] **Step 3:** Open a PR into `main` using `.github/pull_request_template.md`. Type: New feature. Include:
  - Before/after screenshots from Task 9, and a link to `/dueboard/demo/` (after deploy).
  - A **Touched outside `src/`/`tests/`** section: `package.json` (scripts and any explicit devDependencies, named), `.github/workflows/ci.yml`, `.github/workflows/pages.yml`, `site.config.ts`, `scripts/site-check.mjs`, `scripts/site-og.mjs`, and why each was needed.
  - **Maintainer cutover**, after merge: Settings → Pages → Build and deployment → Source: **GitHub Actions**, then re-run the "Pages" workflow. Then open `https://yokiwa.github.io/dueboard/privacy.html` and `/install.html` to confirm. The old `docs/*.html`, `docs/site.css` and `docs/theme.js` are removed in a follow-up PR once this is live.
  - The results of `npm run compile`, `npm test` and `npm run site:check`.
- [ ] **Step 4:** Do **not** merge and do not enable auto-merge. Tell the user the branch name, that it was based on the latest `main`, the test results, and that the PR is waiting for @Yokiwa's review.

---

## After Phase 1 (not in this plan)

1. A follow-up PR deletes `docs/index.html`, `docs/install.html`, `docs/privacy.html`, `docs/site.css` and
   `docs/theme.js` once the new site is live.
2. Phase 2 (`/app/`, the student's own dashboard on the website through `externally_connectable` plus a Firefox
   content-script bridge) gets its own spec, as described in the spec's Phase 2 section.
