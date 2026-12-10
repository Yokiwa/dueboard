# First-Run Setup Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the one-screen first-run guide with a multi-step setup flow: Connect, Keep running (Windows Chrome only), Appearance, then a "You're all set" hero. Each completed step is remembered, so a new step shipped later shows only that step to existing students.

**Architecture:**
- A pure module, `src/core/setup.ts`, decides which steps a run shows, from the completed ids and a small context.
- `SetupHost` owns the frame: rail, card, footer, motion and focus. Each step is a lazy-loaded component that talks to the host through context.
- The dashboard `App` decides once per page load whether to show the setup. The hero is an overlay on the real dashboard, so the student sees the chosen appearance behind it.

**Tech Stack:** React 19, TypeScript, WXT, Vitest + Testing Library + `wxt/testing/fake-browser`, plain CSS in `dashboard.css`.

**Spec:** `docs/superpowers/specs/2026-12-10-setup-and-appearance-design.md` §7 (Part 2), plus the Part 0 notes in §5 and V2/V3 in §10.

**Builds on:** the Part 1 branch (`AppearancePicker`, `layout` setting). The branch question is in the handoff.

## Global Constraints

- **Step ids:** `connect_v1`, `keep_running_v1`, `appearance_v1`. The hero is `done` and is never stored. A redesigned step gets a new id.
- **Store:** a new key `setup: { completed: string[] }`.
  - **Migration:** if `setup` is missing and there are any snapshots, `completed` becomes `['connect_v1']`. Otherwise it is `[]`.
  - **Writes:** each id is written when its step is left with Next or Skip, through a queue. A failed write logs a warning and does not block.
- **Never an empty dashboard:** the dashboard is never shown without snapshots (today's guarantee). With no snapshots, `connect_v1` is pending even if it was completed before.
- **Keep running applies** only to the Chrome build (`!IS_FIREFOX`) when `browser.runtime.getPlatformInfo().os === 'win'`. Any error counts as not Windows.
- **Keep running copy:** say "kept running", not "kept working". `windowlessAt` is recorded even when the sync itself failed (Part 0 deferred note).
- **No sleep advice:** nothing about laptop sleep.
- **"Stay signed in?" tip:** left out. V3 is unverified, and the spec says to leave the tip out in that case.
- **Appearance step:** uses `AppearancePicker` without the Automatic checkboxes. Footer note, exactly: `Change this any time in Settings → Appearance.`
- **Hero:** shown at the end of any run that showed at least one card step. Text, exactly: `You're all set`, button `Open DueBoard`. Clicking anywhere or pressing Escape closes it.
- **Motion** (all of it off under `prefers-reduced-motion: reduce`):
  - the card enters with a fade and a 16px rise, 420ms `cubic-bezier(.22,1,.36,1)`;
  - step content slides ±24px in the direction of travel, 300ms;
  - the art cross-fades with a slight scale.
- **Focus** moves to the step heading (`tabindex=-1`) after each step change.
- **Layout and art:**
  - the card is at most 68rem × 44rem, with the art at 0.85fr and the content at 1.15fr;
  - under 720px it is one column and the art is hidden;
  - the art is our own token-built drawings, with no imported artwork.
- **Repo rules:** all new text in `src/ui/i18n.tsx`; code in `src/`, tests in `tests/`; no changes to the `package.json` version or `CHANGELOG.md`; `npm run compile` and `npm test` pass.

## Review Focus

1. **An existing student updates** (snapshots, no `setup` key): Connect is skipped, then they see Appearance (plus Keep running on Windows) and the hero. Once they finish, they never see the setup again. Task 4 App test.
2. **A store whose snapshots were cleared** after setup was completed: Connect shows again, never an empty dashboard. Task 1 `setupRun` test and Task 4 App test.
3. **The first sync lands while Connect is showing** (from this page or from the sign-in tab): Connect advances by itself. The steps after it do not vanish when the store changes mid-run. Task 3 Connect test and Task 4 App test.
4. **Opening Chrome settings is refused** (`tabs.create` rejects): the student still gets the settings path and a Copy button. Task 3 Keep running test.
5. **Two step completions written back to back:** both ids are stored, and neither write overwrites the other. Task 1 store test.

---

### Task 1: Which steps a run shows, and remembering them

**Files:**
- Create: `src/core/setup.ts`
- Modify: `src/core/types.ts` (`SetupState`, and `StoreShape.setup?`)
- Modify: `src/storage/store.ts` (`KEYS`, `migrate`, `markSetupStep`)
- Test: `tests/core/setup.test.ts`, `tests/storage/store.test.ts`

**Interfaces (Produces):**
- `types.ts`: `interface SetupState { completed: string[] }` and `StoreShape.setup?: SetupState`. `migrate` always sets it.
- `setup.ts`:
  - `type SetupStepId = 'connect_v1' | 'keep_running_v1' | 'appearance_v1'`
  - `const SETUP_STEPS: readonly SetupStepId[]`, in display order
  - `interface SetupContext { connected: boolean; windowsChrome: boolean }`
  - `setupRun(completed: readonly string[], ctx: SetupContext, again = false): SetupStepId[]`
- `store.ts`: `markSetupStep(id: string): Promise<void>`. It never rejects.

- [ ] **Step 1: Write the failing tests**

`tests/core/setup.test.ts`:
```ts
const win = { connected: true, windowsChrome: true };
const mac = { connected: true, windowsChrome: false };
it('a new student sees every step that applies, in order', () => {
  expect(setupRun([], { connected: false, windowsChrome: true })).toEqual(['connect_v1', 'keep_running_v1', 'appearance_v1']);
  expect(setupRun([], { connected: false, windowsChrome: false })).toEqual(['connect_v1', 'appearance_v1']);
});
it('skips completed steps and ignores ids it does not know', () => {
  expect(setupRun(['connect_v1', 'appearance_v1', 'grades_v9'], win)).toEqual(['keep_running_v1']);
  expect(setupRun(['connect_v1', 'keep_running_v1', 'appearance_v1'], win)).toEqual([]);
});
it('shows Connect again whenever there is nothing to show on the dashboard', () => {
  expect(setupRun(['connect_v1', 'appearance_v1'], { connected: false, windowsChrome: false })).toEqual(['connect_v1']);
});
it('"Run setup again" shows every step that applies, completed or not', () => {
  expect(setupRun(['connect_v1', 'appearance_v1'], mac, true)).toEqual(['connect_v1', 'appearance_v1']);
});
```
`tests/storage/store.test.ts`:
- `'an existing student has Connect done; a new one has nothing done'`:
  - `migrate({ snapshots: { brightspace: snap } }).setup` equals `{ completed: ['connect_v1'] }`;
  - `migrate({}).setup` equals `{ completed: [] }`;
  - `migrate({ setup: { completed: ['appearance_v1', 3, 'appearance_v1'] }, snapshots: { brightspace: snap } }).setup`
    equals `{ completed: ['appearance_v1'] }`. A stored record is kept as it is, minus non-strings and repeats.
- `'markSetupStep stores back-to-back steps without losing one'`: run
  `await Promise.all([markSetupStep('connect_v1'), markSetupStep('appearance_v1')])`, then expect
  `(await loadStore()).setup!.completed` to equal `['connect_v1', 'appearance_v1']`. Marking `connect_v1` again
  leaves it unchanged.
- `'a failed setup write is logged and does not throw'`: spy on `browser.storage.local.set` and make it reject once.
  `await expect(markSetupStep('x')).resolves.toBeUndefined()`, and `console.warn` was called.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/core/setup.test.ts tests/storage/store.test.ts`
Expected: FAIL. The module is not found, and `setup` is undefined.

- [ ] **Step 3: Implement**

- `setupRun`: a step applies if it is `connect_v1` or `appearance_v1`, or it is `keep_running_v1` and
  `ctx.windowsChrome`. It is pending if `again`, or it is not in `completed`, or it is `connect_v1` and
  `!ctx.connected`.
- `markSetupStep`: chain on a module-level `setupQueue`, the same way `gradesQueue` works. Load the store, append the
  id if it is missing, and `browser.storage.local.set({ setup })`. Catch with
  `console.warn('DueBoard: could not save setup progress', e)`.
- Add `'setup'` to `KEYS`.

- [ ] **Step 4: Run to verify they pass, then compile**

Run: `npx vitest run tests/core/setup.test.ts tests/storage/store.test.ts && npm run compile`
Expected: PASS, and tsc exits 0.

- [ ] **Step 5: Commit** with the message `feat: remember which setup steps a student has done`.

---

### Task 2: The setup frame

**Files:**
- Create: `src/ui/components/setup/SetupHost.tsx`
- Create: `src/ui/components/setup/steps.ts` (the registry: label, title, description and skippable for each step, plus lazy `Component` and `Art`)
- Create: `src/ui/components/setup/StepApi.ts` (the context and `useSetupStep()`)
- Modify: `src/entrypoints/dashboard/dashboard.css` (append the `.setup-*` rules and keyframes)
- Modify: `src/ui/i18n.tsx`
- Test: `tests/ui/setupHost.test.tsx`

**Interfaces:**
- Consumes: `SetupStepId` and `markSetupStep` from Task 1.
- Produces:
  - `SetupHost({ steps, store, onComplete }: { steps: SetupStepId[]; store: StoreShape; onComplete(showedCard: boolean): void })`
  - `useSetupStep(): { store: StoreShape; setBusy(b: boolean): void; setReady(r: boolean): void; markChanged(): void; next(): void }`
  - The registry entry type:
    `{ label: MessageKey; title: MessageKey; description?: MessageKey; skippable: boolean; Component: LazyExoticComponent<() => ReactElement>; Art: LazyExoticComponent<() => ReactElement> }`
  - Until Task 3, the registry may point at placeholder components.

- [ ] **Step 1: Write the failing tests**

Render `SetupHost` with `steps={['keep_running_v1', 'appearance_v1']}`, a migrated store and an `onComplete` spy, and
use `findBy*` for the lazy content.
- `'shows a rail of this run's steps with the current one marked'`: the rail
  `getByRole('list', { name: 'Setup steps' })` lists `Keep running` and `Appearance`, and the first has
  `aria-current="step"`. The rail does not mention Connect.
- `'a skippable step offers Skip until something changes, then Next'`:
  - the primary button is `Skip`;
  - after the step calls `markChanged()` (click `Open Chrome settings`, with `tabs.create` mocked to resolve), the
    button reads `Next`.
- `'leaving a step stores it and moves on, with focus on the new heading'`:
  - click `Skip`, then `waitFor` the store's `setup.completed` to contain `keep_running_v1`;
  - the heading `Pick how DueBoard looks` has focus.
- `'Back returns without storing anything'`: go to step 2, click `Back`. Step 1 shows, and `completed` has no new id
  from Back.
- `'the last step finishes the run'`: on step 2 the button reads `Finish`. Click it. `onComplete` gets `true`, and
  `appearance_v1` is stored.
- `'a busy step disables the footer'`: render with `steps={['connect_v1']}`, mock `sendToBackground` to stay pending
  for `beginLogin`, and click `Log in to Brightspace`. The footer buttons are disabled.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/setupHost.test.tsx`
Expected: FAIL, because the module is not found.

- [ ] **Step 3: Implement**

- **Host state:**
  - `index`, `direction: 1 | -1`, `busy`, `ready` (default `true`) and `changed`. The last three reset on each step
    change.
  - `next()` and the primary button both go through one `leave()`, which calls `void markSetupStep(id)`, then moves to
    the next index or calls `onComplete(true)`.
- **Footer:**
  - `Back` shows when `index > 0`.
  - The primary button reads `Skip` (skippable and not changed), else `Finish` (last step), else `Next`.
  - Every footer button is disabled while `busy`. The primary button is also disabled while `!ready`.
- **Markup:**
  - `<main className="setup-page">`, with two `aria-hidden` glows.
  - The rail is an `<ol aria-label="Setup steps">` of pills, `data-state="done|current|upcoming"`.
  - The card is `<section className="setup-card">`, holding `.setup-art` (Suspense) and `.setup-content`
    (`data-direction`), which holds an `<h1 tabindex={-1}>`, the optional description and the step `Component` in
    Suspense, followed by the footer.
- **Focus:** a `useEffect` on `index` focuses the heading. It skips the first render, where the page's own focus
  stays.
- **CSS:**
  - `.setup-page`: full height, painted with `--theme-page`; two blurred glows in `--theme-accent-soft` /
    `--theme-next-b` with a slow 24s alternate drift.
  - `.setup-card`: the grid from the Global Constraints, `--theme-surface`, 24px radius.
  - The rail pills; the keyframes `setup-card-in`, `setup-slide-next`, `setup-slide-back` and `setup-art-in`; the
    720px rule; and a `prefers-reduced-motion` block setting `animation: none` on all of them.
- **Copy** (`i18n.tsx`):

  | Key | Text |
  |---|---|
  | `setup.steps` | `Setup steps` |
  | `setup.back` | `Back` |
  | `setup.next` | `Next` |
  | `setup.skip` | `Skip` |
  | `setup.finish` | `Finish` |

  Step labels and titles are added in Task 3.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/ui/setupHost.test.tsx && npm run compile`
Expected: PASS, and tsc exits 0.

- [ ] **Step 5: Commit** with the message `feat: setup frame with step rail, footer, motion and focus`.

---

### Task 3: The steps and the hero

**Files:**
- Create: `src/ui/components/setup/ConnectStep.tsx` (named exports `ConnectStep` and `ConnectArt`)
- Create: `src/ui/components/setup/KeepRunningStep.tsx` (`KeepRunningStep` and `KeepRunningArt`)
- Create: `src/ui/components/setup/AppearanceStep.tsx` (`AppearanceStep` and `AppearanceArt`)
- Create: `src/ui/components/setup/SetupDone.tsx`
- Modify: `src/ui/components/AppearancePicker.tsx` (an optional prop `automatic = true`)
- Modify: `src/ui/components/setup/steps.ts`, `src/ui/i18n.tsx` and `dashboard.css` (the art and hero rules)
- Test: create `tests/ui/setupSteps.test.tsx`; modify `tests/ui/appearancePicker.test.tsx`

**Interfaces:**
- Consumes: `useSetupStep()` from Task 2, `AppearancePicker` from Part 1, and `StoreShape.keepRunning?.windowlessAt`.
- Produces:
  - `SetupDone({ onClose }: { onClose(): void })`
  - the `AppearancePicker` prop `automatic?: boolean`

- [ ] **Step 1: Write the failing tests**

Render each step inside a small test provider for the `useSetupStep` context, with spies for `setBusy`, `setReady`,
`markChanged` and `next`. Put the provider in `tests/ui/setupHarness.tsx`.

- **Connect:**
  - `'not connected: the sign-in from the first-run guide, not ready yet'`:
    - `Log in to Brightspace` and the privacy line are there;
    - `setReady(false)` is called.
  - `'signing in sets busy, and a successful first sync advances by itself'`:
    - mock `sendToBackground`: `beginLogin` → `{ signedIn: true }`, `sync` → `{ brightspace: 'ok' }`;
    - click the button: `setBusy(true)`, then `setBusy(false)`;
    - after the store gains a snapshot (rerender with a connected store), `next` is called once.
  - `'already connected: says so and is ready'`: a connected store shows `Connected to Brightspace`,
    `setReady(true)` is called, and `next` is not.
  - `'a failed sync offers Try again'` (moved from the old Onboarding behaviour): `sync` → `{ brightspace: 'network' }`
    shows `Try again`.
- **Keep running:**
  - `'says it is not confirmed yet until DueBoard has run with Chrome closed'`: with no `keepRunning`, the text
    `Not confirmed yet. Close Chrome tonight and check tomorrow.` shows.
  - `'confirms once a sync ran with no window open'`: with `keepRunning: { windowlessAt }`, the text
    `DueBoard kept running with Chrome closed.` shows.
  - `'opens Chrome settings and counts as a change'`: `tabs.create` resolves, so it was called with
    `{ url: 'chrome://settings/system' }`, and `markChanged` was called.
  - `'when Chrome refuses, shows the path with a Copy button'`: `tabs.create` rejects. The path
    `Settings → System → Continue running background apps when Google Chrome is closed` and the `Copy` button show.
    Clicking Copy calls `navigator.clipboard.writeText` with the path.
- **Appearance:**
  - `'layout and palette only, no Automatic list'`: radio groups `Layout` and `Palette` are there, there is no group
    `Automatic uses`, and the note `Change this any time in Settings → Appearance.` shows.
  - `'a choice is saved at once'`: click `Bento`, then `waitFor` the store's `settings.layout` to be `'bento'`.
- **Hero:**
  - `'You're all set closes on its button, on a click anywhere, and on Escape'`: three renders. `onClose` is called
    by each. The button `Open DueBoard` has focus on mount, and the hero is
    `role="dialog"` with `aria-modal="true"`.
- **Picker:** in `appearancePicker.test.tsx`, add `'can leave out the Automatic list'`: with `automatic={false}` and
  theme `automatic`, there is no group `Automatic uses`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/setupSteps.test.tsx tests/ui/appearancePicker.test.tsx`
Expected: FAIL, because the modules are not found and there is no `automatic` prop.

- [ ] **Step 3: Implement**

- **ConnectStep:**
  - It is the old `Onboarding` body without the page frame: sign-in, sync, the per-platform list, retry, feedback,
    the privacy line and the `?start=1` auto-start. The copy is unchanged.
  - `connected = Object.keys(store.snapshots).length > 0`.
  - Effects:
    - `setReady(connected)`;
    - `setBusy(signingIn || syncing)`;
    - when `connected` turns from false to true while mounted, call `next()` once.
  - When connected, show a check line `Connected to Brightspace` instead of the sign-in button.
- **KeepRunningStep:**
  - The text, a status line, and a button `Open Chrome settings`.
  - The button calls `markChanged()` when clicked, whatever happens, and keeps `failed` state for the fallback path.
- **AppearanceStep:** `<AppearancePicker value={store.settings} now={useNow(60_000)} onChange={saveSettings} automatic={false} />`,
  plus the note.
- **SetupDone:**
  - A fixed overlay, `z-index` above the toast (`z-50`), with a `--theme-page` backdrop at 70% and a blur.
  - The BrandMark with a soft accent glow, the title and the button.
  - It closes on a click on the overlay, on Escape, or on the button.
- **Art:** each drawing is built from spans and `--theme-*` tokens:
  - Connect: a calendar card with three due rows;
  - Keep running: a crescent moon above a tray bar with a small DueBoard square;
  - Appearance: the `LayoutSketch` for Workspace and Bento, overlapping.
- **Registry:** `steps.ts` lazy-imports each step's named exports.
- **Copy** (`i18n.tsx`):

  | Key | Text |
  |---|---|
  | `setup.connect.label` | `Connect` |
  | `setup.connect.title` | `Welcome to DueBoard` |
  | `setup.connect.connected` | `Connected to Brightspace` |
  | `setup.keep.label` | `Keep running` |
  | `setup.keep.title` | `Keep DueBoard up to date on Windows` |
  | `setup.keep.body` | `On Windows, closing the last Chrome window quits Chrome, so DueBoard stops checking for new work and your Brightspace sign-in runs out. Chrome can stay running in the system tray instead; it is on unless you turned it off.` |
  | `setup.keep.confirmed` | `DueBoard kept running with Chrome closed.` |
  | `setup.keep.unconfirmed` | `Not confirmed yet. Close Chrome tonight and check tomorrow.` |
  | `setup.keep.open` | `Open Chrome settings` |
  | `setup.keep.path` | `Settings → System → Continue running background apps when Google Chrome is closed` |
  | `setup.keep.copy` | `Copy` |
  | `setup.keep.copied` | `Copied` |
  | `setup.appearance.label` | `Appearance` |
  | `setup.appearance.title` | `Pick how DueBoard looks` |
  | `setup.appearance.note` | `Change this any time in Settings → Appearance.` |
  | `setup.done.title` | `You're all set` |
  | `setup.done.open` | `Open DueBoard` |

  Connect's description is the existing `onb.intro`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/ui && npm run compile`
Expected: PASS, and tsc exits 0. `Onboarding.tsx` stays until Task 4, which removes App's last import of it.

- [ ] **Step 5: Commit** with the message `feat: Connect, Keep running and Appearance setup steps, and the finish hero`.

---

### Task 4: Wire the setup into the dashboard and Settings

**Files:**
- Create: `src/ui/hooks/useWindowsChrome.ts`
- Modify: `src/entrypoints/dashboard/App.tsx`
- Modify: `src/entrypoints/options/Settings.tsx` (the Help section)
- Modify: `src/ui/i18n.tsx`
- Delete: `src/ui/components/Onboarding.tsx` (its content moved into `ConnectStep` in Task 3)
- Test: `tests/ui/app.test.tsx`, `tests/ui/markDone.test.tsx`, `tests/ui/feedbackEntry.test.tsx`, `tests/ui/settings.test.tsx`

**Interfaces:**
- Consumes: `setupRun` and `SETUP_STEPS` (Task 1), `SetupHost` (Task 2), and `SetupDone` (Task 3).
- Produces: `useWindowsChrome(): boolean | null`. It is `null` until `getPlatformInfo` answers, and `false` on any error
  or in the Firefox build.

- [ ] **Step 1: Write the failing tests**

In `tests/ui/app.test.tsx`, the shared `seed()` also stores
`setup: { completed: ['connect_v1', 'keep_running_v1', 'appearance_v1'] }`. Do the same for the App-rendering seeds in
`markDone.test.tsx` and `feedbackEntry.test.tsx`. The existing onboarding tests keep their assertions, because the
Connect step shows the same text.

New tests:
- `'a new student signs in, picks a look, finishes, and lands on the dashboard under the hero'`:
  - Mock `beginLogin` → `{ signedIn: true }` and `sync`: on call, save a snapshot and return `{ brightspace: 'ok' }`.
  - The flow is: click `Log in to Brightspace` → heading `Pick how DueBoard looks` → click `Finish` → dialog
    `You're all set`.
  - Click `Open DueBoard`. The dialog is gone, and the tab `Courses` is there.
  - The store's `setup.completed` equals `['connect_v1', 'appearance_v1']`.
- `'an existing student sees only what is new'`:
  - Seed a snapshot and no `setup`.
  - The rail lists `Appearance` only, with no `Connect`. `Finish` shows the hero.
  - Reload, meaning unmount and render again: the dashboard shows directly.
- `'a snapshot arriving during Connect moves the run on, and later steps stay'`:
  - Render with no snapshots, then `await seed()` without `setup`.
  - The heading `Pick how DueBoard looks` shows. It is still there after another store write
    (`saveSettings({ theme: 'nightowl' })`).
- `'Run setup again shows every step, with Connect already connected'`:
  - Use `history.replaceState(null, '', '/dashboard.html?setup=again')`, then seed a finished setup.
  - The rail lists `Connect` and `Appearance`, and `Connected to Brightspace` shows.
  - The `setup` parameter is removed from the address.
- `'no snapshots means Connect, even after setup was finished'`: store `setup` as all done, with no snapshots. The
  heading `Welcome to DueBoard` shows.
- Replace the existing `'onboarding disappears once a snapshot arrives'` with the test above, which says what the
  behaviour is now.

In `tests/ui/settings.test.tsx`, add `'Help offers Run setup again'`: the link `Run setup again` has an `href` ending
in `/dashboard.html?setup=again`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/app.test.tsx tests/ui/settings.test.tsx`
Expected: the new tests FAIL. The existing ones pass, or fail only where they rendered `Onboarding` directly.

- [ ] **Step 3: Implement**

- **App:**
  - Call `useWindowsChrome()`, and render nothing until the store and that hook are known.
  - Run a one-time decision in an effect, guarded by a ref:
    - `again = new URL(location.href).searchParams.get('setup') === 'again'`, and remove that parameter with
      `history.replaceState`;
    - `setRun(setupRun(store.setup.completed, { connected, windowsChrome }, again))`.
  - A second effect: when the run is finished or empty and `connected` is false, set the run to `['connect_v1']`
    (today's guarantee).
  - While `run.length > 0`, render `<SetupHost steps={run} store={store} onComplete={(showed) => { setRun([]); setCelebrate(showed); }} />`
    in place of the dashboard.
  - When `celebrate` is set, render `<SetupDone onClose={() => setCelebrate(false)} />` inside the dashboard tree.
  - The existing `?start=1` effect returns early while a setup run is showing, instead of using the old
    `onboarding` flag.
  - Remove the `Onboarding` import.
- **Settings Help:** add `<a href={browser.runtime.getURL('/dashboard.html?setup=again')} className={textLink}>` with
  the text `Run setup again` (key `settings.runSetup`).

- [ ] **Step 4: Run the whole suite and compile**

Run: `npm run compile && npm test`
Expected: tsc exits 0, and every test passes.

- [ ] **Step 5: Look at it**

Build, then use the Playwright scripts from Part 1 (seed through the service worker) to screenshot at 1440×900 and
390×844:
- the Connect step: Morning Dew and Nightowl;
- Keep running: force it with `?setup=again` and a stubbed `getPlatformInfo`, or use the Chrome build on Windows;
- Appearance: Morning Dew and Nightowl;
- the hero over the dashboard, in Workspace and in Bento;
- one run with `reducedMotion: 'reduce'`.

Check:
- the card, the rail, the art hidden on a phone, and no horizontal scroll;
- focus is on the heading after Next;
- the hero is above everything else.

V2: in Chromium, `tabs.create({ url: 'chrome://settings/system' })` from the dashboard page opens the settings page.
Record the Chromium version in the ledger.

- [ ] **Step 6: Commit** with the message `feat: show the setup flow on the dashboard, and Run setup again in Settings`.

---

### Task 5: Finish

- [ ] **Step 1:** Run `git fetch origin && git merge origin/main && npm install && npm run compile && npm test`.
  Everything must pass.
- [ ] **Step 2:** A final reviewer, on the most capable model, reads the spec §7, this plan and the diff, and checks the
  Review Focus. Fix Critical and Important findings test-first.
- [ ] **Step 3:** Push and send the screenshots. Open a draft PR (title
  `Multi-step first-run setup: Connect, Keep running, Appearance`) only when the user asks. Use the PR template with
  before/after screenshots. Before is today's single-screen guide.
