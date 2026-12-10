# Keep DueBoard running on Windows (Part 0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Windows, Chrome keeps running in the tray after its last window closes. DueBoard's 30-minute sync and
Brightspace session restore therefore keep working, and DueBoard records proof each time it syncs with no window open.

**Architecture:** The Chrome manifest gains the `background` permission. The permission list moves into a small
tested function that `wxt.config.ts` calls. After each automatic sync, the background script counts open windows. If
there are none, it saves the time under a new optional store key, `keepRunning.windowlessAt`. Part 2's setup step and
Settings will read this value.

**Tech Stack:** WXT (MV3), TypeScript, Vitest with `wxt/testing/fake-browser`.

**Spec:** `docs/superpowers/specs/2026-12-10-setup-and-appearance-design.md` §5 (Part 0), §9 item 1, §10 V1.

## Global Constraints

- `background` goes in the **Chrome** build only. The Firefox build's permissions stay exactly as today.
- Every other permission stays exactly as today, in the same order: `storage, alarms, activeTab, scripting,
  webNavigation, declarativeNetRequestWithHostAccess`, plus `offscreen` on Chrome.
- New store data is optional and validated on load, following the `classSchedule` pattern in `migrate()`. Absent or
  invalid data means the key is absent, so existing defaults and tests stay unchanged.
- Store only a timestamp. No window ids, URLs or tab data.
- Touches `wxt.config.ts`: say so in the PR, which needs Raymond's review. Do not change `package.json` `version` or
  `CHANGELOG.md`.
- Branch: `fix/windows-background-running` from the latest `main` (AGENTS.md §1). If the session may only push to a
  fixed branch, use that branch and name it in the PR.
- Finish with `npm install && npm run compile && npm test`, all passing.

## Review Focus

1. **A window-count failure must not break the sync**: `windows.getAll()` can reject, for example while Chrome shuts
   down. The sync result must stay unchanged and nothing is recorded. Covered by the "does not record when the window
   count fails" test in Task 2.
2. **The Firefox manifest gains nothing**: covered by the Firefox assertion in Task 1.
3. **A permission without a store justification**: the Chrome Web Store asks for a reason for every permission, and
   a missing one blocks the submission. Covered by the listing test in Task 1.
4. **Garbage in storage**: a non-string `windowlessAt` (old or hand-edited data) must load as absent, not crash the
   dashboard. Covered by the migrate test in Task 2.
5. **A manual Refresh with all windows closed cannot happen.** Only automatic syncs (alarm, startup, retries) record,
   because Refresh needs a dashboard window. Covered by recording only inside `autoSync` (Task 2, Step 6).

---

### Task 1: `background` permission, from one tested list, with its store justification

**Files:**
- Create: `src/core/manifestPermissions.ts`
- Modify: `wxt.config.ts` (the `permissions:` line)
- Modify: `store/listing.md` (the `### Permission justifications` list)
- Test: `tests/core/manifestPermissions.test.ts` (new), `tests/core/storeListing.test.ts` (one new `it`)

**Interfaces:**
- Produces: `manifestPermissions(browser: string): string[]`. `wxt.config.ts` calls it with WXT's `browser` value
  (`'chrome'`, `'firefox'`, …).

- [ ] **Step 1: Write the failing tests**

`tests/core/manifestPermissions.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { manifestPermissions } from '../../src/core/manifestPermissions';

const BASE = ['storage', 'alarms', 'activeTab', 'scripting', 'webNavigation', 'declarativeNetRequestWithHostAccess'];

describe('manifestPermissions', () => {
  it('keeps Chrome running after its windows close, and keeps the offscreen page', () => {
    expect(manifestPermissions('chrome')).toEqual([...BASE, 'offscreen', 'background']);
  });
  it('leaves the Firefox build as it was', () => {
    expect(manifestPermissions('firefox')).toEqual(BASE);
  });
});
```

Add `import { manifestPermissions } from '../../src/core/manifestPermissions';` to `tests/core/storeListing.test.ts`,
and this test in a new `describe('Chrome Web Store permission justifications')`:

```ts
it('gives a reason for every permission in the Chrome manifest', () => {
  const section = /### Permission justifications\n([\s\S]*?)\n### /.exec(listing)?.[1] ?? '';
  for (const p of manifestPermissions('chrome')) {
    expect(section, p).toMatch(new RegExp(`^- [^:\\n]*\\b${p}\\b[^:\\n]*:`, 'm'));
  }
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/core/manifestPermissions.test.ts tests/core/storeListing.test.ts`
Expected: FAIL. The module cannot be resolved, which also fails the listing test's import.

- [ ] **Step 3: Implement `manifestPermissions(browser: string): string[]`** in `src/core/manifestPermissions.ts`

Return `BASE` for `'firefox'`. Otherwise return `BASE` + `'offscreen'` + `'background'`. Add a one-line comment on
`background` saying why it is there: Windows quits Chrome with its last window, which stops the 30-minute sync. In
`wxt.config.ts`, replace the inline array with `permissions: manifestPermissions(browser)`.

- [ ] **Step 4: Add the justification** to `store/listing.md`, directly after the `- alarms:` line. Use this text
exactly:

```
- background: on Windows, keep Chrome running after its last window is closed, so the 30-minute background sync keeps deadlines current and keeps the student's existing Brightspace session alive. Chrome's own setting "Continue running background apps when Google Chrome is closed" turns this off. It opens no window or tab and reads nothing more than the regular sync.
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run tests/core/manifestPermissions.test.ts tests/core/storeListing.test.ts`
Expected: PASS.

- [ ] **Step 6: Check the built manifests**

Run: `npm run build && node -e "console.log(require('./.output/chrome-mv3/manifest.json').permissions)"`
Expected: the array ends with `'offscreen', 'background'`.

Run: `npm run build:firefox && node -e "console.log(require('./.output/firefox-mv3/manifest.json').permissions)"`
Expected: no `background`, no `offscreen`.

- [ ] **Step 7: Commit**

```bash
git add src/core/manifestPermissions.ts wxt.config.ts store/listing.md tests/core/manifestPermissions.test.ts tests/core/storeListing.test.ts
git commit -m "Keep Chrome running after its last window closes on Windows"
```

### Task 2: Record a sync that ran with no window open

**Files:**
- Create: `src/background/windowless.ts`
- Modify: `src/core/types.ts` (`StoreShape`), `src/storage/store.ts` (`KEYS`, `migrate()`)
- Modify: `src/entrypoints/background.ts` (`autoSync`, about line 177)
- Test: `tests/background/windowless.test.ts` (new), `tests/storage/store.test.ts` (one new `it`)

**Interfaces:**
- Consumes: `SyncReport` from `src/sync/runSync.ts`, used only so the result passes through unchanged.
- Produces:
  - `StoreShape.keepRunning?: { windowlessAt: string }`, an ISO time. Part 2 reads it.
  - `recordWindowlessSync(deps: WindowlessDeps): Promise<boolean>`, where
    `WindowlessDeps = { windowCount(): Promise<number>; now(): Date; save(patch: Partial<StoreShape>): Promise<void> }`.
    It returns whether it recorded. It never throws.

- [ ] **Step 1: Write the failing tests**

`tests/background/windowless.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { recordWindowlessSync } from '../../src/background/windowless';

const at = new Date('2026-12-10T03:00:00Z');
const deps = (count: () => Promise<number>) => ({ windowCount: count, now: () => at, save: vi.fn(async () => {}) });

describe('recordWindowlessSync', () => {
  it('records the time when the sync ran with no Chrome window open', async () => {
    const d = deps(async () => 0);
    expect(await recordWindowlessSync(d)).toBe(true);
    expect(d.save).toHaveBeenCalledWith({ keepRunning: { windowlessAt: '2026-12-10T03:00:00.000Z' } });
  });
  it('records nothing while a window is open', async () => {
    const d = deps(async () => 1);
    expect(await recordWindowlessSync(d)).toBe(false);
    expect(d.save).not.toHaveBeenCalled();
  });
  it('does not record when the window count fails', async () => {
    const d = deps(async () => { throw new Error('shutting down'); });
    expect(await recordWindowlessSync(d)).toBe(false);
    expect(d.save).not.toHaveBeenCalled();
  });
  it('does not throw when saving fails', async () => {
    const d = { ...deps(async () => 0), save: vi.fn(async () => { throw new Error('quota'); }) };
    expect(await recordWindowlessSync(d)).toBe(false);
  });
});
```

In `tests/storage/store.test.ts`:

```ts
it('keeps a valid windowless sync time and drops anything else', () => {
  expect(migrate({ keepRunning: { windowlessAt: '2026-12-10T03:00:00.000Z' } }).keepRunning).toEqual({ windowlessAt: '2026-12-10T03:00:00.000Z' });
  expect(migrate({ keepRunning: { windowlessAt: 42 } }).keepRunning).toBeUndefined();
  expect(migrate({ keepRunning: 'yes' }).keepRunning).toBeUndefined();
  expect(migrate({}).keepRunning).toBeUndefined();
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/background/windowless.test.ts tests/storage/store.test.ts`
Expected: FAIL. The windowless module is missing, and `keepRunning` is undefined for valid data.

- [ ] **Step 3: Add the store key**

- `StoreShape`: add `keepRunning?: { windowlessAt: string }`, with a doc comment: "Last automatic sync that ran with
  no Chrome window open: proof Chrome stays running in the background (Windows)."
- `KEYS`: add `'keepRunning'`.
- `migrate()`: include `keepRunning` only when `obj(r.keepRunning).windowlessAt` is a string, the same way
  `classSchedule` is spread in.

- [ ] **Step 4: Implement `recordWindowlessSync`** in `src/background/windowless.ts`, with the signature from
Interfaces.

It saves `{ keepRunning: { windowlessAt: now().toISOString() } }` when `windowCount()` resolves to 0. Any rejection
→ `false`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run tests/background/windowless.test.ts tests/storage/store.test.ts`
Expected: PASS, including the existing `loadStore on empty storage returns defaults`.

- [ ] **Step 6: Wire it into `autoSync`** in `src/entrypoints/background.ts`

After `syncNow('auto')` resolves, and before `scheduleRetry`, call `recordWindowlessSync` with:
- `windowCount: () => browser.windows.getAll().then((w) => w.length)`
- `now: () => new Date()`
- `save: patchStore`

Pass the report through unchanged. Do not await it in a way that delays the retry decision on failure, since the
function never throws. Do not add it to manual Refresh.

- [ ] **Step 7: Run the full checks**

Run: `npm run compile && npm test`
Expected: both pass.

- [ ] **Step 8: Commit**

```bash
git add src/background/windowless.ts src/core/types.ts src/storage/store.ts src/entrypoints/background.ts tests/background/windowless.test.ts tests/storage/store.test.ts
git commit -m "Record when a sync runs with every Chrome window closed"
```

### Task 3: Verify on Windows (V1) and open the PR

Run this on a real Windows 11 computer with current Chrome. This container cannot do it. If no one can run it yet,
open the PR as a draft and list this task as pending.

- [ ] **Step 1: Check the permission warning.** In Chrome's permission warnings table
  (developer.chrome.com → Extensions → Permission warnings), confirm `background` shows no warning. A warning
  disables the extension on update until the student accepts it. If there is a warning, stop and bring it to
  Raymond before merging.
- [ ] **Step 2: Build and load.** Run `npm run zip`. Load `.output/chrome-mv3` unpacked on Windows. Confirm
  `chrome://settings/system` → "Continue running background apps when Google Chrome is closed" is on.
- [ ] **Step 3: Close every Chrome window.** Expected: the Chrome icon stays in the system tray.
- [ ] **Step 4: Wait at least 35 minutes, then reopen Chrome.** In DueBoard's service worker console, run
  `chrome.storage.local.get('keepRunning')`. Expected: `windowlessAt` is within the last 35 minutes.
- [ ] **Step 5: Turn the Chrome setting off and close every window.** Expected: Chrome quits, with no tray icon.
  This confirms the student keeps control.
- [ ] **Step 6: Open the PR into `main`** using `.github/pull_request_template.md`. Include:
  - the Chrome version and the results of Steps 1–5;
  - that `wxt.config.ts` and `store/listing.md` changed;
  - that the README and store description update follows in the next public-pages `docs/…` PR (spec §5).

  Do not merge. Raymond reviews and merges.
