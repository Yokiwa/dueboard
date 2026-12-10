# Grades Tab and Grades Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the Grades tab (restored from draft PR #135) behind a `settings.grades.enabled` switch, then add the
password lock, its Settings controls and the `grades_v1` setup step, so the tab never reaches a student without the lock.

**Architecture:** Two pull requests. PR A finishes the tab and hides it unless `settings.grades.enabled` is true
(nothing in PR A can turn it on). PR B adds `src/core/gradesLock.ts` (PBKDF2 through WebCrypto), an unlock record in
`storage.session`, a lock screen in front of the tab, a Grades section in Settings and the setup step.

**Tech Stack:** WXT (MV3), React 19, Tailwind v4, Vitest + `@webext-core/fake-browser` (has `storage.session`).

**Spec:** `docs/superpowers/specs/2026-12-10-setup-and-appearance-design.md` §8 (lock),
`docs/superpowers/specs/2026-12-02-grades-gpa-design.md` §5–§7 (tab, masking, privacy).

## Global Constraints

- `settings.grades: { enabled: boolean }`, default `false`; when off the Grades tab is not shown.
- Password: entered twice, at least 6 characters. Store `gradesLock: { salt, hash, iterations }`: PBKDF2-SHA-256,
  random 16-byte salt, 600 000 iterations. Never store the password.
- Unlocked state lives in `storage.session`; re-locks after 10 minutes away from the Grades tab.
- After unlock, grades show at once; the eye button only hides them by hand, and hidden stays hidden until re-lock.
  No re-mask on `visibilitychange` once the lock ships (the lock replaces it). PR A keeps #135's masking unchanged.
- "Turn off Grades" clears the lock, the stored grades, manual overrides and what-ifs, said plainly before confirming.
  The next sync reads Brightspace again.
- Wording calls it a lock: it stops someone casually opening the tab. Never "encrypt"/"secure".
- No grade, GPA or score in any copy, share, export, feedback report or diagnostics value.
- All user-facing text in `src/ui/i18n.tsx`. Code in `src/`, tests in `tests/` mirroring `src/`.
- UI PRs include before/after screenshots in Workspace and Bento, at least Morning Dew and Nightowl.
- Do not touch `package.json` version or `CHANGELOG.md`.

## Rulings already taken (from the conversation)

- PR A keeps the tab hidden; the website demo does not show Grades until PR B ships (revert #135's demo changes).
- Turning Grades off removes the whole `grades` store key and the `gradebook` field of every snapshot; sync keeps
  reading gradebooks while Grades is off (the feedback report's `gradebookFailure` status needs them).
- Changing the password requires the current one.
- Re-lock uses a `lastSeen` heartbeat (not a "left at" mark), so a closed or crashed dashboard tab still re-locks.
- The setup step saves the password with its own "Turn on" button; the footer's Next stays disabled while the switch
  is on and nothing is saved, because the frame's Next does not call into the step.
- Setup step order: connect, keep_running, appearance, grades.

## Review Focus

- A student whose stored view (`localStorage dueboard.view`) is `grades` while Grades is off: lands on Courses, no
  blank page.
- Dashboard closed or crashed while on the unlocked Grades tab, reopened 11 minutes later in the same browser session:
  locked.
- Two dashboard tabs open: unlocking in one, the other shows the tab unlocked on its next render (session storage is
  shared); turning Grades off in one hides the tab in the other.
- Wrong password typed fast many times: no crash, no lock-out, the message stays; the field keeps focus.
- Grades turned off and on again: old overrides, credits and prior GPA are gone; GPA reads "—" until a sync.

---

# PR A — `feat/grades-tab` (tab finished, hidden)

Branch base: latest `origin/main` plus the cherry-pick of 9a4597b (already done on the working branch).

### Task 1: `settings.grades` and the hidden tab

**Files:**
- Modify: `src/core/types.ts` (`Settings`, `DEFAULT_SETTINGS`), `src/storage/store.ts` (`migrateSettings`)
- Modify: `src/ui/hooks/useView.ts`, `src/ui/components/ViewTabs.tsx`, `src/entrypoints/dashboard/App.tsx`
- Modify: `src/site/demo/DemoApp.tsx`, `src/site/demo/fixture.ts` (revert to `origin/main`)
- Test: `tests/storage/store.test.ts`, `tests/ui/grades.test.tsx`, `tests/ui/app.test.tsx`

**Interfaces:**
- Produces: `Settings.grades: { enabled: boolean }`; `useView(views: readonly View[]): [View, (v: View) => void]`
  returns the stored view only when it is in `views`, else `'courses'`; `ViewTabs` prop `views: readonly View[]`.
- Produces: `gradesEnabled(store: StoreShape): boolean` in `src/core/gradesOverview.ts`.

- [ ] **Step 1: Write the failing tests**
  - `migrateSettings` on `{}` gives `grades: { enabled: false }`; on `{ grades: { enabled: true } }` keeps `true`;
    on `{ grades: { enabled: 'yes' } }` gives `false`.
  - App with default settings: no tab named "Grades" (`queryByRole('tab', { name: /grades/i })` is null).
  - App with `localStorage['dueboard.view'] = 'grades'` and Grades off: the Courses view renders.
  - App with `settings.grades.enabled: true`: the Grades tab is present and clicking it shows `data-testid="grades"`.
- [ ] **Step 2: Run** `npx vitest run tests/storage/store.test.ts tests/ui/app.test.tsx tests/ui/grades.test.tsx`
  Expected: the new tests FAIL (tab shown to everyone; no `grades` setting).
- [ ] **Step 3: Implement.** App computes `views = gradesEnabled(store) ? ALL : ALL minus 'grades'` and passes it to
  `useView` and `ViewTabs`. Demo files: `git checkout origin/main -- src/site/demo/DemoApp.tsx src/site/demo/fixture.ts`.
- [ ] **Step 4: Run** the same command, then `npm run compile`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(grades): hide the Grades tab unless settings.grades.enabled`.

### Task 2: Letter cutoffs in Edit, and the minus sign

**Files:**
- Modify: `src/ui/views/GradesView.tsx` (`EditCourse`, letter display), `src/ui/i18n.tsx`
- Test: `tests/ui/grades.test.tsx`

**Interfaces:**
- Produces: `displayLetter(l: Letter): string` in `src/core/grades.ts` (`'A-'` → `'A−'`, U+2212).

- [ ] **Step 1: Write the failing tests**
  - `displayLetter('B-') === 'B−'`, `displayLetter('A+') === 'A+'`.
  - GradesView unmasked shows `A−` for a 91.4% course (`letter-<ou>` text).
  - Edit → "Letter cutoffs" fieldset with 12 inputs (A+ … D−) prefilled empty with placeholders from
    `DEFAULT_CUTOFFS`; set A− to 91 and save: `grades.overrides[ou].cutoffs` is `{ 'A-': 91 }` and 91.4% now shows `A−`,
    90.5% shows `B+`.
  - Cutoffs that do not descend (A 85 with A− 90 default) show `grades.invalidCutoffs` and do not save.
  - Reset removes `cutoffs` along with the rest of the override.
- [ ] **Step 2: Run** `npx vitest run tests/ui/grades.test.tsx tests/core/grades.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Cutoffs fieldset collapsed under a `<details>` "Letter cutoffs (%)"; only typed values are
  stored; validation: each effective cutoff 0–100 and strictly below the one above. New i18n keys:
  `grades.cutoffs` "Letter cutoffs (%)", `grades.cutoffsHint` "Leave empty to use the usual scale.",
  `grades.invalidCutoffs` "Each letter needs a lower cutoff than the one above it."
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(grades): edit letter cutoffs per course; show letters with a minus sign`.

### Task 3: PR A check and screenshots

- [ ] `npm install && npm run compile && npm test` — all pass.
- [ ] `npm run build`; screenshots with `settings.grades.enabled: true` seeded: Workspace and Bento × Morning Dew and
  Nightowl × desktop and phone, plus "before" (main: no tab). Save under `design/mockups/2026-12-10-grades-*.png`.
- [ ] Check: no horizontal scroll, no page errors, masked by default.

---

# PR B — `feat/grades-lock` (after PR A merges)

### Task 4: Password hashing and the lock store

**Files:**
- Create: `src/core/gradesLock.ts`; Modify: `src/core/types.ts` (`StoreShape.gradesLock?`), `src/storage/store.ts`
- Test: `tests/core/gradesLock.test.ts`, `tests/storage/store.test.ts`

**Interfaces:**
- Produces in `gradesLock.ts`: `interface GradesLock { salt: string; hash: string; iterations: number }` (base64);
  `MIN_PASSWORD = 6`; `LOCK_ITERATIONS = 600_000`;
  `hashPassword(password: string, iterations = LOCK_ITERATIONS): Promise<GradesLock>`;
  `verifyPassword(password: string, lock: GradesLock): Promise<boolean>` (constant-time compare of the 32-byte hash);
  `passwordProblem(a: string, b: string): 'short' | 'mismatch' | null`.
- Produces in `store.ts`: `KEYS.gradesLock = 'gradesLock'`; `enableGrades(password: string, iterations?: number)`;
  `changeGradesPassword(current: string, next: string, iterations?: number): Promise<boolean>` (false when current is
  wrong); `turnOffGrades(): Promise<void>` (removes `gradesLock`, `grades`, each snapshot's `gradebook`, the session
  unlock record, sets `settings.grades.enabled = false`).

- [ ] **Step 1: Write the failing tests** (pass `iterations: 1000` in tests for speed, plus one test that the default is
  600 000 and the salt decodes to 16 bytes)
  - `verifyPassword('hunter22', await hashPassword('hunter22'))` true; `'hunter23'` false.
  - Two hashes of the same password have different salts and hashes.
  - `passwordProblem('abc12','abc12') === 'short'`, `('abcdef','abcdeg') === 'mismatch'`, `('abcdef','abcdef') === null`.
  - `enableGrades` stores `gradesLock` without the password text anywhere in `chrome.storage.local` (JSON search) and
    sets `settings.grades.enabled`.
  - `changeGradesPassword` with a wrong current returns false and leaves the lock unchanged.
  - `turnOffGrades` leaves no `grades`, no `gradesLock`, no snapshot `gradebook`, and `enabled: false`.
- [ ] **Step 2: Run** `npx vitest run tests/core/gradesLock.test.ts tests/storage/store.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** with `crypto.subtle.importKey('raw', …, 'PBKDF2')` + `deriveBits({ name: 'PBKDF2', hash:
  'SHA-256', salt, iterations }, key, 256)`, `crypto.getRandomValues(new Uint8Array(16))`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(grades): password lock storage (PBKDF2-SHA-256)`.

### Task 5: Unlock record and re-lock

**Files:**
- Create: `src/storage/gradesSession.ts`, `src/ui/hooks/useGradesUnlock.ts`
- Test: `tests/storage/gradesSession.test.ts`, `tests/ui/gradesUnlock.test.tsx`

**Interfaces:**
- Produces: `RELOCK_MS = 10 * 60_000`; `readUnlocked(now: number): Promise<boolean>` (record exists and
  `now - lastSeen < RELOCK_MS`); `unlockGrades(now: number)` (writes `hidden: false`); `setGradesHidden(hidden: boolean)`; `readGradesHidden(): Promise<boolean>`; `touchGrades(now: number)` (updates `lastSeen` only when
  unlocked); `lockGrades()`. Storage: `chrome.storage.session` key `gradesUnlock: { lastSeen: number; hidden: boolean }`.
- Produces: `useGradesUnlock(active: boolean): { unlocked: boolean | null; unlock(pw: string): Promise<boolean> }` —
  `null` while reading; while `active` and visible, touches on mount, every 60 s and on `pagehide`/hidden; listens to
  `storage.session.onChanged` so other tabs follow.

- [ ] **Step 1: Write the failing tests**
  - unlock at t; `readUnlocked(t + 9m59s)` true; `readUnlocked(t + 10m)` false.
  - touch at t+5m extends to t+15m; touch while locked does nothing.
  - hook: inactive for 11 minutes (fake timers) then active → `unlocked === false`.
  - hook: `unlock('wrong')` returns false and stays locked; `unlock(right)` returns true and writes the record.
- [ ] **Step 2: Run** `npx vitest run tests/storage/gradesSession.test.ts tests/ui/gradesUnlock.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(grades): unlock state in session storage with a 10-minute re-lock`.

### Task 6: Lock screen and "Turn off Grades"

**Files:**
- Create: `src/ui/views/GradesLockScreen.tsx`, `src/ui/components/TurnOffGrades.tsx`
- Modify: `src/entrypoints/dashboard/App.tsx`, `src/ui/i18n.tsx`
- Test: `tests/ui/gradesLock.test.tsx`

**Interfaces:**
- Consumes: `useGradesUnlock`, `turnOffGrades`.
- Produces: `<TurnOffGrades onDone?: () => void />` — a button that opens a confirm dialog (reused in Settings).

- [ ] **Step 1: Write the failing tests**
  - Grades on, locked: the Grades tab shows a password field and "Unlock"; no `data-testid="grades"` and no percent
    text in the DOM.
  - Wrong password → `grades.lock.wrong` text, field cleared and focused; right password → GradesView with numbers shown (no `•••`).
  - Unlocked, eye button → `•••`; switching to Courses and back within 10 minutes keeps them hidden; after re-lock and
    unlock they show again. `visibilitychange` no longer masks.
  - "Forgot password? Turn off Grades" → dialog text lists what is removed; Confirm → tab gone, view is Courses,
    `gradesLock` removed. Cancel changes nothing.
- [ ] **Step 2: Run** `npx vitest run tests/ui/gradesLock.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Copy:
  `grades.lock.title` "Grades are locked", `grades.lock.body` "Type your Grades password. The lock stops someone
  casually opening this tab on your computer.", `grades.lock.password` "Password", `grades.lock.unlock` "Unlock",
  `grades.lock.wrong` "That password is not right.", `grades.lock.forgot` "Forgot password? Turn off Grades",
  `grades.off.title` "Turn off Grades?", `grades.off.body` "This removes your Grades password, credits, past GPA,
  grades you typed, cutoffs and what-ifs. Brightspace grades are read again at the next sync if you turn Grades back
  on.", `grades.off.confirm` "Turn off Grades", `grades.off.cancel` "Keep Grades".
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(grades): lock screen and Turn off Grades`.

### Task 7: Settings section

**Files:**
- Create: `src/ui/components/GradesPasswordFields.tsx`; Modify: `src/entrypoints/options/Settings.tsx`, `src/ui/i18n.tsx`
- Test: `tests/ui/settings.test.tsx`

**Interfaces:**
- Produces: `<GradesPasswordFields onValid: (pw: string | null) => void />` — two password inputs with
  `passwordProblem` messages (`grades.pw.short` "Use at least 6 characters.", `grades.pw.mismatch` "The passwords do
  not match."), reused by the setup step.

- [ ] **Step 1: Write the failing tests**
  - Off: a "Grades" switch; turning it on shows the two fields and "Turn on"; mismatched or short → message, nothing
    saved; valid → `enabled: true` and `gradesLock` stored.
  - On: "Change password" (current + new twice); wrong current → `grades.lock.wrong`; right → lock replaced.
  - On: `TurnOffGrades` present; confirming turns it off.
- [ ] **Step 2: Run** `npx vitest run tests/ui/settings.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(grades): Grades section in Settings`.

### Task 8: Setup step `grades_v1`

**Files:**
- Create: `src/ui/components/setup/GradesStep.tsx`; Modify: `src/core/setup.ts`, `src/ui/components/setup/steps.ts`,
  `src/ui/i18n.tsx`
- Test: `tests/core/setup.test.ts`, `tests/ui/setupSteps.test.tsx`, `tests/ui/app.test.tsx` (ALL_DONE seeds)

**Interfaces:**
- Produces: `SetupStepId` gains `'grades_v1'`, last in `SETUP_STEPS`; registry entry skippable, label
  `setup.grades.label` "Grades", title `setup.grades.title` "Lock your grades", description `setup.grades.desc`
  "Turn on the Grades tab to see your GPA. It is locked with a password you choose."

- [ ] **Step 1: Write the failing tests**
  - `setupRun(['connect_v1','keep_running_v1','appearance_v1'], {connected: true, windowsChrome: false})` →
    `['grades_v1']` (existing students see it once).
  - Step: footer shows "Skip"; switch on → fields appear, footer disabled until "Turn on" saves; then footer reads
    "Finish" and is enabled; skip leaves Grades off and marks `grades_v1` done.
  - Step when Grades is already on: shows "Grades is on." and the switch, no password fields.
- [ ] **Step 2: Run** `npx vitest run tests/core/setup.test.ts tests/ui/setupSteps.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement**; add `grades_v1` to every ALL_DONE test seed.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(setup): grades_v1 step`.

### Task 9: Demo, screenshots, full check

- [ ] Re-add Grades to the website demo, unlocked (the demo has no password), per #135's `DemoApp`/`fixture` diff.
- [ ] `npm run compile && npm test && npm run build` — all pass.
- [ ] Screenshots: lock screen, unlocked tab, setup step, Settings section, in both layouts × Morning Dew and Nightowl.
