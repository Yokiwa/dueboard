# First-run setup, layout choice and keeping DueBoard running on Windows

Date: 2026-12-10. Status: approved by Raymond on 2026-12-10. Decisions were made with Raymond in conversation; "my call" marks a
detail settled while writing it up. The setup flow is modeled on a reverse-engineered study of another app's installer and
first-run setup (Axolotl Launcher, GPL-3.0). Only the interaction patterns are borrowed. Do not copy its code, art or
copy text.

## 1. Why

The team disagrees about the dashboard's look. Some prefer the Bento dashboard (2026-12-02), others prefer the
Workspace dashboard that replaced it in #133 (2026-12-07). Raymond's view: different people like different styles,
so DueBoard should offer both and let each student choose, like choosing a theme. That choice, and a few others, belong
in a short first-run setup that walks a new student through making DueBoard theirs. Existing students see only the
steps they have not done.

A second problem came up while discussing this. Windows students are signed out of Brightspace every day and DueBoard
stops refreshing. The likely main cause: on Windows, closing the last Chrome window quits Chrome, so the 30-minute sync
alarm and the existing silent Brightspace session restore stop. On macOS, closing windows leaves Chrome running.

Success:
- A new student installs DueBoard, signs in, picks a layout and a palette, and lands on a dashboard that looks the way
  they chose.
- An existing student who updates sees the appearance step once, and can keep their current look with one click.
- A Windows student who closes Chrome at night still has a refreshed dashboard and a live Brightspace session the
  next day, unless the computer was asleep for longer than the school sign-in lasts.

## 2. Goals, non-goals, anti-goals

Goals
- Two dashboard layouts, Workspace (today's) and Bento (restored), each combinable with any of the five palettes.
- A multi-step first-run setup: Connect → Keep running (Windows only) → Appearance → Done. Later: Grades.
- Steps are tracked one by one, so an update can add a step without replaying the others.
- DueBoard keeps running after Chrome's windows close on Windows, with no action from the student.
- Grades (when the Grades tab ships) can be turned on in setup or Settings, behind a password lock.

Non-goals
- Layout choice for the popup, the Settings page or the website. They keep today's look and follow the palette only.
- Telling students to change how their laptop sleeps.
- Encrypting stored grades (decided: lock only, see 8).
- More languages. The UI is English only, so there is no language step.

Anti-goals (a failure even if it works)
- An existing student's dashboard changing look without them choosing it.
- Setup standing between an existing student and their dashboard for more than one click.
- Advice that costs more than it saves (for example "never sleep when the lid is closed": the laptop overheats in a bag).
- A Grades password that claims more protection than it gives.

## 3. What exists today

- `src/ui/components/Onboarding.tsx`: one page with sign-in and first sync, result list, retry and feedback link.
  `src/entrypoints/dashboard/App.tsx` shows it while `store.snapshots` is empty. `handleInstalled`
  (`src/background/install.ts`) opens the dashboard on first install.
- Palettes: `Settings.theme`, one of `nightowl | morning-dew | noon-cafe | dusk-lullaby | automatic`
  (`src/core/types.ts`). `automaticTheme()` in `src/core/theme.ts` maps hours to palettes: 5–12 morning-dew,
  12–18 noon-cafe, 18–23 dusk-lullaby, otherwise nightowl. The dashboard writes `body.dataset.theme`. The palettes
  live in `src/entrypoints/dashboard/dashboard.css` (`.dueboard-themed[data-theme=…]`). The header `ThemeSwitcher`
  and the Settings page Appearance section both choose palettes.
- Layout: #133 (`ui/dashboard-workspace`, merge 2604873) replaced Bento with Workspace. It changed mostly
  `dashboard.css` (+402/−104), plus `AppShell`, `DashboardPanel`, `CourseCard`, `CourseDetail`, `TodoView`, the new
  `src/ui/dashboardMotion.ts`, and the site demo. Bento is the tree at `2604873^1`. Screenshots are in
  `design/mockups/2026-12-02-bento-*` and `2026-12-07-dashboard-workspace-*`.
- Sync: a 30-minute alarm (`src/entrypoints/background.ts`), plus the `brightspace:session` restore visit
  (`src/background/syncFlow.ts`) that brings a signed-out Brightspace session back without a click while the school
  sign-in is still valid. Missed alarms run on wake. Manifest permissions are in `wxt.config.ts`. `background` is
  not one of them.
- Grades: the tab is unfinished and kept out of the dashboard (#134). Work in progress is on `feat/grades-tab*`.
  The approved Grades design (`2026-12-02-grades-gpa-design.md` §7) decided against a PIN. Part 3 below changes that.

## 4. Approaches considered

Setup flow
1. **Turn the existing first-run page into a step flow (chosen).** A host plus steps. The current sign-in becomes the
   first step, and completed step ids are stored. Resumable, and it lets an update add one step for existing users.
2. Keep today's page and pop up an "appearance" dialog after the first sync. Least work, but two unrelated experiences,
   and each future step needs another popup.
3. Open the Settings page on install. Almost no new UI, but it loses the guided feel that motivated this work.

Layout and palette
1. **Independent choices (chosen):** layout (2) × palette (5). Both layouts already read the same palette tokens.
2. Each layout bundled with fixed colors. Fewer choices, but it removes palettes students already use.

Grades privacy (Raymond chose 1)
1. **Lock screen (chosen):** a password to open the Grades tab, stored as a salted hash.
2. Encrypt stored grades with the password. Background sync would need public-key encryption to write without the
   password. That is several times the work, a forgotten password loses manual edits, and anyone at the computer can
   open Brightspace and see the same grades.

## 5. Part 0: keep DueBoard running after Chrome closes (Windows)

The fix needs no action from the student.

- Add the `background` permission to the Chrome build's manifest (`wxt.config.ts`; not the Firefox build, which does
  not offer it). With it, closing the last window leaves Chrome running in the system tray. The alarms keep firing,
  and the session restore keeps Brightspace signed in. This only holds while Chrome's "Continue running background
  apps when Google Chrome is closed" setting is on, and it is on by default.
- Record proof that it works. When a sync runs while `browser.windows.getAll()` returns no windows, save the time as
  `windowlessAt` (my call on the name; the builder picks where in the store it lives, e.g. next to `visitState`). The Keep running step and Settings read it.
- Store listing and README: say that DueBoard keeps Chrome running in the background on Windows, and why. Do this in
  the next `docs/…` public-pages update.
- Touches `wxt.config.ts` (manifest permissions). Needs Raymond's review. Its own PR (`fix/windows-background-running`).

Verify before merging (V1): on Windows 11 with current Chrome,
- the update adds no permission warning and does not disable the extension;
- Chrome stays in the tray after the last window closes;
- the alarm sync runs and sets `windowlessAt`.
If the update would show a warning, stop and bring it back to Raymond.

Sleep is left alone. Nothing runs while any computer sleeps, macOS included. On wake, the missed alarm and the
session restore run at once. Whether that restore succeeds depends on how long the school sign-in lasts, which
DueBoard cannot change.

## 6. Part 1: two layouts

- New setting `layout: 'workspace' | 'bento'`, default `'workspace'`. Migration: missing or unknown → `'workspace'`,
  so nothing changes for anyone until they choose.
- The dashboard writes `document.documentElement.dataset.layout` (on `<html>`, not `<body>`: the Workspace rules
  style `<body>` itself, so the scope that turns them off has to sit above it).
- Bento is the dashboard at `2604873^1`. Restore its styles under `[data-layout='bento']` and keep Workspace under
  `[data-layout='workspace']`. Prefer CSS-only differences. Where #133 changed markup (rail labels in `AppShell`,
  `CourseCard`, `CourseDetail`, `TodoView`, `DashboardPanel`, `dashboardMotion`), branch on the layout only where
  CSS cannot express the difference. The builder decides per component.
- Both layouts work with all five palettes, at desktop and phone widths, and under reduced motion.
- Out of scope: popup, Settings page, website and site demo.
- New setting `automaticThemes: TimeTheme[]`, default all four. This is Raymond's "multi-select the themes":
  Automatic only uses the palettes ticked here.
  - My call: each time slot keeps its palette when ticked. An unticked slot shows the nearest earlier ticked slot's
    palette, wrapping past midnight. For example, without noon-cafe, morning-dew lasts until 18:00.
  - At least one stays ticked.
  - `automaticTheme(now, allowed)` stays a pure function in `src/core/theme.ts` and is tested there.
- Settings page Appearance section, rebuilt (also used by setup, see 7):
  - **Layout**: two tiles. Each shows a small sketch of that layout (sidebar, hero tile, course tiles) drawn with the
    current palette's tokens.
  - **Palette**: five tiles. Each shows the same sketch in the selected layout, rendered with that palette's tokens.
    The Automatic tile shows the four palettes as slices.
  - When Automatic is selected, a row of four checkboxes: "Automatic uses: Morning Dew, Noon Cafe, Dusk Lullaby,
    Nightowl".
  - Clicking applies at once and saves at once. A failed save shows "Couldn't save. This applies until you reload."
  - Tiles are `role="radio"` in a `radiogroup`, with a visible focus ring.
- The header palette switcher keeps cycling palettes only. Layout changes only in Settings and setup, so a misclick
  cannot change it.
- All new text goes in `src/ui/i18n.tsx`.

## 7. Part 2: first-run setup

### Structure

- `SetupHost` owns the frame: full page, a step rail ("Connect · Keep running · Appearance"), the card, Back and
  Next/Skip/Finish, transitions and focus.
- Each step is a component. Through context it gets `setBusy(bool)`, `setReady(bool)`, `markChanged()` and `next()`.
  - `busy` disables the footer and shows a spinner.
  - A skippable step shows "Skip" until `markChanged()`, then "Next".
  - `next()` lets a step advance itself (for example after a successful sync).
- Steps are declared in one list: `{ id, label, title, description?, layout: 'card' | 'hero', skippable,
  appliesTo?(ctx), component, art }`. Step components and art are lazy-loaded.
- Storage: new store key `setup: { completed: string[] }`. Each step id is written the moment the step is left with
  Next/Skip, in order (writes queued so they do not race). A failed write logs and does not block.
- Pending steps = declared steps that apply (`appliesTo`), minus completed ones. The setup shows when the dashboard
  opens and steps are pending. It replaces today's `snapshots`-empty check, which becomes the condition of the
  Connect step (see below).

### Steps (version suffix on every id; a redesigned step gets a new id)

1. `connect_v1`. Card. Not skippable.
   - Today's `Onboarding` content moves here unchanged: sign in, first sync, per-platform result, retry, feedback,
     privacy line.
   - Ready when Brightspace has a snapshot. Advances by itself after a successful first sync.
2. `keep_running_v1`. Card. Skippable. Applies on the Chrome build when
   `runtime.getPlatformInfo().os === 'win'` (Part 0 is Chrome only).
   - Explains in two sentences why Windows needs this.
   - Shows "✓ DueBoard kept working with Chrome closed" once `windowlessAt` exists; otherwise "Not confirmed yet.
     Close Chrome tonight and check tomorrow."
   - Button "Open Chrome settings" opens `chrome://settings/system` with `tabs.create`. If that is refused (V2),
     show the path "Settings → System → Continue running background apps…" with a Copy button.
   - If V3 confirms Purdue's sign-in offers "Stay signed in?", one more line: "When signing in, choose Yes on
     'Stay signed in?'".
   - Nothing about laptop sleep.
3. `appearance_v1`. Card. Not skippable, but Next keeps the current choices.
   - The Layout and Palette tiles from Part 1 (the shared component). The Automatic checkboxes stay in Settings only,
     to keep this step light (my call).
   - Footer note: "Change this any time in Settings → Appearance."
   - Choices apply immediately to the real dashboard theme and layout, so the student sees the result behind the
     finish step.
4. `done`. Hero. Not stored: it is shown at the end of any run that showed at least one card step (my call, so an
   updater does not see a lone celebration).
   - Brand mark with a soft glow, "You're all set", "Open DueBoard".
   - Clicking anywhere closes it.

Existing students after the update: they have snapshots, so `connect_v1` is marked completed on first load (one-time
migration when `setup` is missing and snapshots exist). They see Keep running (Windows only) and Appearance, then Done.

A Settings → Help button "Run setup again" shows every applicable step, including Connect, which shows
"Connected" when already signed in.

### Look and motion

- Full page on the palette's page color, two large blurred palette-tinted glows drifting slowly (decorative,
  `aria-hidden`).
- Card about 68rem × 44rem max: art panel on the left (≈0.85 fr), content on the right (≈1.15 fr). Phone widths: one
  column, art hidden.
- Rail pills: done = check + accent color, current = accent-tinted pill, upcoming = dot.
- Motion:
  - card enters with fade + 16 px rise (≈420 ms, ease-out `cubic-bezier(.22,1,.36,1)`);
  - content slides ±24 px in the direction of travel (≈300 ms);
  - art cross-fades with a slight scale;
  - the selected tile's check pops (≈260 ms, slight overshoot).
  - All off under `prefers-reduced-motion`.
- Focus moves to the step's heading (`tabindex=-1`) after each transition.
- Art: our own simple illustrations per step (calendar card, moon + tray icon, palette tiles), built from tokens. No
  imported artwork.
- Notifications and banners that would sit over the setup wait until it closes.

## 8. Part 3: Grades lock (ships with the Grades tab)

This changes `2026-12-02-grades-gpa-design.md` §7 (no PIN), by Raymond's decision on 2026-12-10. §7's no-export rule
stays; its masking changes as below.

- New settings: `grades: { enabled: boolean }`, default off. When off, the Grades tab is not shown.
- Turning it on (in setup or Settings) requires setting a password, entered twice, at least 6 characters (my call).
  - Store `gradesLock: { salt, hash, iterations }`: PBKDF2-SHA-256 through WebCrypto, random 16-byte salt,
    600 000 iterations (my call, current OWASP guidance).
  - Never store the password.
- Opening the Grades tab asks for the password.
  - Unlocked state lives in `storage.session`, so it is cleared when the browser closes.
  - It re-locks after 10 minutes away from the Grades tab (my call).
  - After unlock, grades show at once (no second click). The eye button stays, to hide them by hand (for example
    while sharing the screen); hidden stays hidden until the tab re-locks. Decided by Raymond on 2026-12-10.
- Forgot password: "Turn off Grades" clears the lock, the stored grades, manual overrides and what-ifs (said plainly
  before confirming). The next sync reads Brightspace again.
- Wording: call it a lock. It stops someone casually opening the tab on your computer. It does not encrypt.
- Setup step `grades_v1` (card, skippable): an on/off switch, and the password fields when on. Existing students see it
  once when the Grades tab ships.

## 9. Order and pull requests

1. `fix/windows-background-running`: Part 0 (manifest + `windowlessAt`). Needs Raymond's review of `wxt.config.ts`.
2. `ui/layout-choice`: Part 1 (layout setting, Bento restored, Automatic palette choice, Appearance tiles in
   Settings).
3. `feat/setup-flow`: Part 2 (host, steps, `setup` store key and migration, Keep running and Appearance steps, Run
   setup again).
4. With the Grades tab: `feat/grades-lock`: Part 3 and the `grades_v1` step.

Each PR has its own tests (`tests/` mirroring `src/`). UI PRs include before/after screenshots in both layouts and at
least Morning Dew and Nightowl.

## 10. To verify (before or during the PR that needs it)

- V1 (Part 0): see 5.
- V2 (Part 2): `tabs.create({ url: 'chrome://settings/system' })` from an extension page opens Chrome settings on
  current Chrome. Note the version tested.
- V3 (Part 2): whether Purdue's Microsoft sign-in shows "Stay signed in?" and whether choosing Yes lets the session
  restore succeed after a night asleep. Leave the tip out if not.
- V4 (Part 1): the Bento CSS from `2604873^1` still matches today's markup. Components changed after #133 (for example
  calendar and to-do fixes) may need Bento rules that never existed.

## 11. Left to the builder

- Exact component split, file names and props, within `src/ui/` (`components/` for the host, steps and tiles).
- The layout sketch drawing.
- Step copy wording (short, plain, in `i18n.tsx`).
- The art for each step.
- Whether the `setup` key gets a schema bump or tolerant reading (follow `src/storage/store.ts` patterns).
