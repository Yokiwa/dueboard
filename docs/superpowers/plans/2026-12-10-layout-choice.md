# Two Layouts and Automatic Palettes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let each student choose the dashboard layout (Workspace or Bento) and the palette on their own, and choose which palettes Automatic rotates through.

**Architecture:** Two new settings (`layout`, `automaticThemes`) with migration. The dashboard writes the layout to
`<html data-layout>`. In `dashboard.css` the Workspace block (#133) is scoped to "not Bento", and the rules #133
removed come back scoped to Bento. The scope selectors are wrapped in `:where()`, so they add no specificity and the
cascade inside each layout stays as it is today. The Settings page Appearance section becomes a reusable
`AppearancePicker` (Part 2 setup reuses it). The tiles in it draw small sketches with the real palette tokens.

**Tech Stack:** React 19, TypeScript, WXT, Vitest + Testing Library + `wxt/testing/fake-browser`, plain CSS with native nesting (Chrome current, Firefox ≥ 140).

**Spec:** `docs/superpowers/specs/2026-12-10-setup-and-appearance-design.md` §6 (Part 1).

## Global Constraints

- `layout: 'workspace' | 'bento'`, default `'workspace'`. A missing or unknown value migrates to `'workspace'`.
- `automaticThemes: TimeTheme[]`, default all four. At least one always stays ticked.
- Automatic time slots stay as they are today: morning-dew 05–12, noon-cafe 12–18, dusk-lullaby 18–23, nightowl 23–05.
  An unticked slot shows the nearest earlier ticked slot's palette, wrapping past midnight.
- Bento is the dashboard at `2604873^1`. Do not restore its View Transitions: both layouts keep today's GSAP motion
  (`DashboardPanel`, `dashboardMotion`).
- Out of scope: the popup, the website and the site demo. They set no `data-layout`, so they stay Workspace.
- The header `ThemeSwitcher` still cycles palettes only.
- All new user-facing text goes in `src/ui/i18n.tsx`. Failed-save copy, exactly: `Couldn't save. This applies until you reload.`
  The Automatic group label, exactly: `Automatic uses`.
- AGENTS.md: code in `src/`, tests in `tests/`. Do not touch the `package.json` version or `CHANGELOG.md`.
  `npm run compile` and `npm test` must pass.
- **Ruling (deviates from spec §6 wording):** the layout goes on `document.documentElement.dataset.layout`, not on
  `body`. The Workspace block styles `body` itself (`.dueboard-dashboard.dueboard-themed`), so the scope must be an
  ancestor of body. Task 2 updates the spec line.

## Review Focus

1. **An older store** (no `layout`, no `automaticThemes`): the dashboard looks exactly as it does today, in
   Workspace with all four palettes. Task 1 migration tests.
2. **Unticking the palette Automatic is showing right now:** the open dashboard switches to the fallback palette
   without a reload. Task 2 App test with a fixed clock.
3. **Changing layout in Settings while a dashboard tab is open:** that tab switches layout without a reload.
   Task 2 App test.
4. **Bento at phone width:** tall course cells collapse to one row under 680px, and Bento entrances stop under
   reduced motion. Task 2 CSS test.
5. **A save that fails** (quota, storage error): the picker keeps the student's choice and shows the failed-save copy.
   Task 3 picker test.

---

### Task 1: Settings and the Automatic palette rule

**Files:**
- Modify: `src/core/types.ts` (Settings, DEFAULT_SETTINGS, new types)
- Modify: `src/core/theme.ts`
- Modify: `src/storage/store.ts` (`migrateSettings`)
- Test: `tests/ui/dashboard-theme.test.ts`, `tests/storage/store.test.ts`
- Update literals: `tests/ui/permissions.test.tsx:111`, `tests/background/install.test.ts:24`, `tests/storage/store.test.ts:160,195`

**Interfaces:**
- Produces (in `src/core/types.ts`):
  - `type DashboardLayout = 'workspace' | 'bento'`
  - `type TimeTheme = Exclude<DashboardTheme, 'automatic'>`, moved here from theme.ts and re-exported there
  - `const TIME_THEMES: readonly TimeTheme[] = ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl']` (day order)
  - `Settings` gains `layout: DashboardLayout; automaticThemes: TimeTheme[]`
  - `DEFAULT_SETTINGS` gains `layout: 'workspace', automaticThemes: [...TIME_THEMES]`
- Produces (in `src/core/theme.ts`):
  - `automaticTheme(now: Date, allowed: readonly TimeTheme[] = TIME_THEMES): TimeTheme`
  - `displayedTheme(theme: DashboardTheme, now: Date, allowed?: readonly TimeTheme[]): TimeTheme`

- [ ] **Step 1: Write the failing tests**

In `tests/ui/dashboard-theme.test.ts` (keep the existing test), add tests using `at(hour, minute = 0)`:
```ts
it('an unticked slot keeps the nearest earlier ticked palette', () => {
  const noNoon = ['morning-dew', 'dusk-lullaby', 'nightowl'] as const;
  expect(automaticTheme(at(12), noNoon)).toBe('morning-dew');
  expect(automaticTheme(at(17, 59), noNoon)).toBe('morning-dew');
  expect(automaticTheme(at(18), noNoon)).toBe('dusk-lullaby');
});
it('wraps past midnight', () => {
  expect(automaticTheme(at(5), ['noon-cafe', 'dusk-lullaby', 'nightowl'])).toBe('nightowl');
  expect(automaticTheme(at(23), ['morning-dew', 'noon-cafe', 'dusk-lullaby'])).toBe('dusk-lullaby');
  expect(automaticTheme(at(2), ['morning-dew', 'noon-cafe', 'dusk-lullaby'])).toBe('dusk-lullaby');
});
it('one ticked palette is used all day', () => {
  for (const h of [2, 5, 12, 18, 23]) expect(automaticTheme(at(h), ['noon-cafe'])).toBe('noon-cafe');
});
it('ignores the order of the list, and an empty list means all four', () => {
  expect(automaticTheme(at(13), ['nightowl', 'noon-cafe'])).toBe('noon-cafe');
  expect(automaticTheme(at(13), [])).toBe('noon-cafe');
});
it('displayedTheme passes the ticked palettes to Automatic and ignores them otherwise', () => {
  expect(displayedTheme('automatic', at(13), ['morning-dew'])).toBe('morning-dew');
  expect(displayedTheme('nightowl', at(13), ['morning-dew'])).toBe('nightowl');
});
```
In `tests/storage/store.test.ts`, add:
```ts
it('keeps a valid layout and moves anything else to Workspace', () => {
  expect(migrate({ settings: { layout: 'bento' } }).settings.layout).toBe('bento');
  expect(migrate({ settings: {} }).settings.layout).toBe('workspace');
  expect(migrate({ settings: { layout: 'grid' } }).settings.layout).toBe('workspace');
});
it('keeps the valid Automatic palettes once each, in day order, and never none', () => {
  expect(migrate({ settings: { automaticThemes: ['nightowl', 'morning-dew', 'nightowl', 'sunset', 3] } }).settings.automaticThemes)
    .toEqual(['morning-dew', 'nightowl']);
  const all = ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'];
  expect(migrate({ settings: { automaticThemes: [] } }).settings.automaticThemes).toEqual(all);
  expect(migrate({ settings: { automaticThemes: 'nightowl' } }).settings.automaticThemes).toEqual(all);
  expect(migrate({ settings: {} }).settings.automaticThemes).toEqual(all);
});
```
Add `layout: 'workspace', automaticThemes: [...all four]` to the `toEqual` objects at store.test.ts:160 and :195.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/dashboard-theme.test.ts tests/storage/store.test.ts`
Expected: FAIL. `automaticTheme` ignores its second argument, and `settings.layout` is undefined.

- [ ] **Step 3: Implement the types, `automaticTheme`, `displayedTheme` and `migrateSettings`**

`automaticTheme`: find today's slot index in `TIME_THEMES` from the hour, as today. Then walk backwards, wrapping, to
the first palette in `allowed`. If none is found (an empty list), return the slot's own palette.
`migrateSettings`: `layout` is `'bento'` only if `r.layout === 'bento'`. `automaticThemes` is
`TIME_THEMES.filter((t) => arr(r.automaticThemes).includes(t))`; if that is empty, it is `[...TIME_THEMES]`.
Add the two fields to the Settings literals in `permissions.test.tsx:111` and `install.test.ts:24`.

- [ ] **Step 4: Run to verify they pass, then compile**

Run: `npx vitest run tests/ui/dashboard-theme.test.ts tests/storage/store.test.ts && npm run compile`
Expected: PASS, and tsc exits 0.

- [ ] **Step 5: Commit**

```bash
git add src/core/types.ts src/core/theme.ts src/storage/store.ts tests
git commit -m "feat: layout and Automatic palette settings"
```

---

### Task 2: Two layouts on the dashboard

**Files:**
- Modify: `src/entrypoints/dashboard/dashboard.css`
- Modify: `src/ui/views/CourseCard.tsx` (the `<article>` element)
- Modify: `src/entrypoints/dashboard/App.tsx:75-80`, `src/entrypoints/popup/App.tsx:80-81`
- Modify: spec §6, the second bullet (`body.dataset.layout` becomes `document.documentElement.dataset.layout`, with the reason)
- Test: `tests/ui/dashboardStyles.test.ts`, `tests/ui/courses.test.tsx`, `tests/ui/app.test.tsx`

**Interfaces:**
- Consumes: `Settings.layout`, `Settings.automaticThemes`, `displayedTheme(theme, now, allowed)` from Task 1.
- Produces: the attribute `<html data-layout="workspace|bento">` on the dashboard page, and the CSS scopes
  `:where(:root:not([data-layout='bento']))` (Workspace, also used when the attribute is absent) and
  `:where(:root[data-layout='bento'])` (Bento).

- [ ] **Step 1: Write the failing tests**

`tests/ui/dashboardStyles.test.ts`: add a `describe('layouts')`. Its tests read the comment-stripped `css`:
```ts
const WORKSPACE = ":where(:root:not([data-layout='bento'])) {";
const BENTO = ":where(:root[data-layout='bento']) {";
it('scopes every Workspace rule away from Bento', () => {
  const at = css.indexOf(WORKSPACE);
  expect(at).toBeGreaterThan(-1);
  expect(css.slice(0, at)).not.toContain('--workspace-');
});
it('restores the Bento grid: dense packing and tall cells for busy courses, one row on phones', () => {
  const bento = css.slice(css.indexOf(BENTO));
  expect(css.indexOf(BENTO)).toBeGreaterThan(-1);
  expect(rules(bento, '.dashboard-courses').join(';')).toMatch(/grid-auto-flow:\s*dense/);
  expect(rules(bento, ".dashboard-course[data-size='tall']").join(';')).toMatch(/grid-row:\s*span 2/);
  expect(bento).toMatch(/max-width: 680px\)\s*\{[\s\S]*?\.dashboard-course\[data-size='tall'\]\s*\{\s*grid-row:\s*auto/);
});
it('Bento tiles enter once and stay still under reduced motion', () => {
  const bento = css.slice(css.indexOf(BENTO));
  expect(rules(bento, '.dashboard-bento > *').join(';')).toMatch(/animation:\s*bento-in/);
  expect(rules(bento, '.bento-week-bar').join(';')).toMatch(/animation:\s*bar-grow/);
  expect(bento).toMatch(/prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.dashboard-bento > \*,\s*\.bento-week-bar\s*\{\s*animation:\s*none/);
  expect(css).toMatch(/@keyframes bento-in/);
  expect(css).toMatch(/@keyframes bar-grow/);
});
```
The existing `rules()` helper already matches rules nested one level inside a scope, so the existing rail test keeps working.

`tests/ui/courses.test.tsx`: add `it('marks a course with three or more rows this week as tall')`. Render a course
with 3 items due this week, and one with 1. Expect `data-size="tall"` on the first `article` and no `data-size` on
the second.

`tests/ui/app.test.tsx`: add three tests. Seed a snapshot the way the existing tests do.
- `'writes the chosen layout on the page and follows a change from Settings'`: expect
  `document.documentElement.dataset.layout` to be `'workspace'`. Then `await saveSettings({ layout: 'bento' })` and
  `waitFor` it to be `'bento'`.
- `'shows Automatic's fallback palette when the slot's own palette is unticked'`: use
  `vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2026, 11, 10, 13) })` and settings
  `{ theme: 'automatic', automaticThemes: ['morning-dew', 'nightowl'] }`. Expect `document.body.dataset.theme` to be
  `'morning-dew'`. Then `saveSettings({ automaticThemes: ['nightowl'] })` and expect it to become `'nightowl'`.
  Call `vi.useRealTimers()` in `afterEach`.
- `'writes the layout during first-run onboarding too'`: with no snapshots, `dataset.layout` is `'workspace'`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/dashboardStyles.test.ts tests/ui/courses.test.tsx tests/ui/app.test.tsx`
Expected: the new tests FAIL (no scopes, no `data-size`, no `data-layout`). The existing tests PASS.

- [ ] **Step 3: Scope the CSS**

1. Wrap everything from the `/* Workspace: one navigation rail, one date band, one reading surface. */` comment to
   the end of the file (it has no `@keyframes`) in `:where(:root:not([data-layout='bento'])) { … }`. Indent it, and
   change nothing inside.
2. After it, add a `:where(:root[data-layout='bento']) { … }` block holding exactly the Bento-only rules from
   `git diff 2604873^1 2604873 -- src/entrypoints/dashboard/dashboard.css`, except the View Transition rules:
   - the 1.4s `background-color, color, border-color` transition on `.dashboard-theme-switcher`;
   - `.dashboard-bento > *` with `bento-in` and its nth-child delays;
   - `animation: bar-grow 700ms var(--ease-db) both 260ms` on `.bento-week-bar`;
   - `.dashboard-courses { grid-auto-flow: dense }` and `.dashboard-course[data-size='tall'] { grid-row: span 2 }`;
   - in `@media (max-width: 680px)`, `.dashboard-course[data-size='tall'] { grid-row: auto }`;
   - in `@media (prefers-reduced-motion: reduce)`, `.dashboard-bento > *, .bento-week-bar { animation: none }`.
3. Put `@keyframes bento-in` and `@keyframes bar-grow` at top level, copied verbatim from `2604873^1`.

- [ ] **Step 4: Restore `data-size` and write the attribute**

- `CourseCard`: put back `data-size={view.pending.length + view.done.length >= 3 ? 'tall' : undefined}` on the
  `<article>`, with the comment `// Bento: a course with three or more rows of work this week takes a taller cell.`
- Dashboard `App`: pass `store?.settings.automaticThemes` to `displayedTheme`. In the existing `useLayoutEffect`, also
  set `document.documentElement.dataset.layout = store?.settings.layout ?? 'workspace'`, and add it to the effect's
  dependencies.
- Popup `App`: pass `store?.settings.automaticThemes` to `displayedTheme`, and nothing else.
- Spec §6: change the bullet to say the layout goes on `document.documentElement.dataset.layout`, because the
  Workspace rules style `body` itself.

- [ ] **Step 5: Run to verify they pass**

Run: `npx vitest run tests/ui && npm run compile`
Expected: PASS, and tsc exits 0.

- [ ] **Step 6: Look at both layouts**

Run `npm run build`. Load `.output/chrome-mv3` with Playwright Chromium (`--load-extension`), seed storage from the
service worker with a store holding several courses, one of them with 3+ items this week, and open `dashboard.html`.
Screenshot each of these at 1440×900 and at 390×844, at deviceScaleFactor 1, into the scratchpad:
- Workspace with Morning Dew;
- Workspace with Nightowl;
- Bento with Morning Dew;
- Bento with Nightowl;
- Bento at 390 width with `reducedMotion: 'reduce'`.

Expected:
- Workspace looks the same as before this branch: compare against a screenshot of main with the same seed.
- Bento shows floating tiles, a busy course two rows tall, no labeled rail, and no Workspace paper.
- At 390 wide, Bento has no overlap or horizontal scroll.

Fix anything that differs.

- [ ] **Step 7: Commit**

```bash
git add src tests docs/superpowers/specs
git commit -m "feat: Bento layout alongside Workspace on the dashboard"
```

---

### Task 3: Appearance picker in Settings

**Files:**
- Create: `src/ui/components/AppearancePicker.tsx` (the picker and `LayoutSketch`)
- Modify: `src/entrypoints/dashboard/dashboard.css` (append the `.layout-sketch` and `.appearance-tile` rules)
- Modify: `src/entrypoints/options/main.tsx` (import `../dashboard/dashboard.css` before `./options.css`)
- Modify: `src/entrypoints/options/Settings.tsx` (replace the Appearance `<section>` and remove the `themes` array)
- Modify: `src/entrypoints/options/options.css` (delete the `.theme-preview*` rules, which nothing uses any more)
- Modify: `src/ui/i18n.tsx`
- Test: create `tests/ui/appearancePicker.test.tsx`; modify `tests/ui/settings.test.tsx:68-74`

**Interfaces:**
- Consumes: `DashboardLayout`, `DashboardTheme`, `TimeTheme`, `TIME_THEMES` and `Settings` from Task 1, plus
  `displayedTheme` and `saveSettings(patch: Partial<Settings>): Promise<void>`.
- Produces (Part 2 setup reuses these):
  - `type Appearance = Pick<Settings, 'layout' | 'theme' | 'automaticThemes'>`
  - `AppearancePicker({ value, now, onChange }: { value: Appearance; now: Date; onChange(patch: Partial<Appearance>): Promise<void> })`
  - `LayoutSketch({ layout, palette }: { layout: DashboardLayout; palette: TimeTheme })`

- [ ] **Step 1: Write the failing tests**

`tests/ui/appearancePicker.test.tsx` renders `AppearancePicker` with
`value = { layout: 'workspace', theme: 'automatic', automaticThemes: [all four] }`, a fixed `now` of
`new Date(2026, 11, 10, 13)`, and `onChange = vi.fn().mockResolvedValue(undefined)`.
- `'offers two layouts and five palettes as radio groups'`:
  - `getByRole('radiogroup', { name: 'Layout' })` holds radios `Workspace` and `Bento`;
  - `getByRole('radiogroup', { name: 'Palette' })` holds 5 radios;
  - `Workspace` and `Automatic` are checked.
- `'choosing applies at once and saves'`: click radio `Bento`. Expect `onChange` to have been called with
  `{ layout: 'bento' }`, and `Bento` to be checked. Click `Nightowl`: `{ theme: 'nightowl' }`.
- `'sketches use the real palette and the chosen layout'`:
  - each palette radio's label contains `[data-sketch="workspace"]`;
  - the Nightowl tile's sketch has `data-theme="nightowl"`;
  - after clicking `Bento`, the palette sketches have `data-sketch="bento"`;
  - the layout tiles' sketches have `data-theme="noon-cafe"`, today's Automatic palette at 13:00.
- `'Automatic shows a slice per ticked palette'`: the Automatic tile holds 4 sketches. Rerender with
  `automaticThemes: ['noon-cafe', 'nightowl']`: 2 sketches.
- `'Automatic's palettes are ticked in a group shown only while Automatic is chosen'`:
  - `getByRole('group', { name: 'Automatic uses' })` has 4 checked checkboxes;
  - uncheck `Noon Cafe`: `onChange` gets `{ automaticThemes: ['morning-dew', 'dusk-lullaby', 'nightowl'] }`, in day order;
  - click radio `Nightowl`: the group is gone.
- `'the last ticked palette cannot be unticked'`: with `automaticThemes: ['nightowl']`, the `Nightowl` checkbox is
  checked and disabled.
- `'a failed save keeps the choice and says so'`: `onChange` rejects. Click `Bento`. `Bento` stays checked, and
  `findByRole('alert')` has the text `Couldn't save. This applies until you reload.` A later successful click
  removes the alert.

`tests/ui/settings.test.tsx:68`: change `getByRole('button', { name: /Dusk Lullaby/ })` to
`getByRole('radio', { name: /Dusk Lullaby/ })`. Add `it('chooses the dashboard layout')`: click radio `Bento`, then
`waitFor` `(await loadStore()).settings.layout` to be `'bento'`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/appearancePicker.test.tsx tests/ui/settings.test.tsx`
Expected: FAIL. The module is not found, and there are no radios.

- [ ] **Step 3: Add the copy to `src/ui/i18n.tsx`**

Keys and English text:

| Key | Text |
|---|---|
| `appearance.title` | `Appearance` |
| `appearance.hint` | `Pick a layout and a palette. Changes apply right away.` |
| `appearance.layout` | `Layout` |
| `appearance.palette` | `Palette` |
| `appearance.automaticUses` | `Automatic uses` |
| `appearance.saveFailed` | `Couldn't save. This applies until you reload.` |
| `layout.workspace` | `Workspace` |
| `layout.workspaceHint` | `A labeled sidebar and one calm reading surface.` |
| `layout.bento` | `Bento` |
| `layout.bentoHint` | `Rounded tiles at a glance. Busy courses get taller cards.` |
| `palette.nightowl` | `Nightowl` |
| `palette.morning-dew` | `Morning Dew` |
| `palette.noon-cafe` | `Noon Cafe` |
| `palette.dusk-lullaby` | `Dusk Lullaby` |
| `palette.automatic` | `Automatic` |

The five palette hints (`palette.<id>Hint`) move verbatim from the `themes` array in `Settings.tsx:26-30`.

- [ ] **Step 4: Implement `AppearancePicker` and `LayoutSketch`**

- Use native inputs, so that arrow keys move within a group and the roles are correct without extra code:
  - each group is a `<div role="radiogroup" aria-labelledby>` holding `<label className="appearance-tile">` elements;
  - each label holds a visually hidden `<input type="radio" name>`, the sketch, the name and the hint;
  - the Automatic list is a `<fieldset>` with `<legend>Automatic uses</legend>` and four checkboxes in `TIME_THEMES`
    order;
  - the last checked checkbox is `disabled`.
- The picker keeps a local `shown: Appearance`, set from `value` whenever `value` changes. On a choice it updates
  `shown` first, then awaits `onChange(patch)`. A rejection sets the alert, and a later success clears it.
- Layout tiles draw `LayoutSketch` with
  `palette = displayedTheme(shown.theme, now, shown.automaticThemes)`. Palette tiles draw it with
  `layout = shown.layout`.
- The Automatic tile stacks one sketch per ticked palette, in day order. Sketch `i` of `n` gets
  `clip-path: inset(0 ${100 - (i + 1) * 100 / n}% 0 ${i * 100 / n}%)`.
- `LayoutSketch` renders
  `<span aria-hidden className="dueboard-themed layout-sketch" data-theme={palette} data-sketch={layout}>`. The
  children are plain spans: a rail, a hero and three course blocks.
- CSS (appended to dashboard.css, outside both layout scopes):
  - `.dueboard-themed.layout-sketch` resets `min-height: 0; padding: 0; transition: none`, has a fixed `aspect-ratio: 16 / 10`,
    and paints `--theme-page`.
  - Workspace sketch: a wide `--theme-rail` column with 3 short `--theme-line` bars, then one `--theme-surface` sheet
    with thin rows.
  - Bento sketch: a slim rail, then a 3-column grid of rounded `--theme-surface` and `--theme-course-*` tiles, one of
    them two rows tall.
  - `.appearance-tile:has(input:checked)` gets a 2px `--color-db-accent` ring, and
    `.appearance-tile:has(input:focus-visible)` gets a visible outline.
- In `Settings.tsx`, the Appearance section renders
  `<AppearancePicker value={store.settings} now={now} onChange={saveSettings} />` under its heading and hint, with
  `now` from `useNow(60_000)`.

- [ ] **Step 5: Run to verify they pass**

Run: `npx vitest run tests/ui && npm run compile`
Expected: PASS, and tsc exits 0.

- [ ] **Step 6: Look at the Settings page**

Using the same Playwright setup as in Task 2, open `options.html` at 1280×900 and at 390×844. Take screenshots with
the layout set to Workspace and Bento, and the palette set to Automatic and Nightowl.

Expected:
- the sketches are clearly different for the two layouts;
- each palette tile shows its own colours;
- the Automatic tile shows slices;
- the focus ring is visible after you Tab into a group;
- at 390 wide, nothing overflows.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat: appearance picker with layout and palette sketches in Settings"
```

---

### Task 4: Finish

- [ ] **Step 1: Update from main and run the full checks**

Run: `git fetch origin && git merge origin/main && npm install && npm run compile && npm test`
Expected: all of them pass.

- [ ] **Step 2: Final review**

A fresh reviewer, on the most capable model, reads the spec §6, this plan and `git diff origin/main...HEAD`.
Fix Critical and Important findings test-first, then run Step 1 again.

- [ ] **Step 3: Push, and hand over**

Push `claude/inspiring-mendel-jttft7`. Send the user the screenshots from Task 2 Step 6 and Task 3 Step 6. Open a
draft PR only when the user asks, using `.github/pull_request_template.md`, with before/after screenshots and a note
on the `<html data-layout>` ruling.
