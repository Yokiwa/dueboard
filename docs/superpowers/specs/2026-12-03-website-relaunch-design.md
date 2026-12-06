# Website relaunch: a product site with a live demo

## Why

The website at https://yokiwa.github.io/dueboard/ is not bringing people in. Today it is one static page plus Install and
Privacy (`docs/index.html`, `docs/install.html`, `docs/privacy.html`, hand-written HTML). A visitor can only look at
screenshots, cannot try anything, and the hero still says "New in 1.6.0" while the extension is at 1.6.2. Nothing on the
page answers the first questions a student asks before installing a browser extension that reads their courses: *does it
work for my courses, is it safe, is it allowed?*

The owner wants the website to become the main face of the product. The extension is one part of it, and the website
gets a real interface of its own.

## Audience

- **Students (the only target).** Every page is written to convince a Purdue student to try DueBoard.
- **Professors who happen to see it.** There is no instructor page and no instructor pitch. However, a professor who
  reads the site over a student's shoulder should come away thinking "this solves a real problem, responsibly." That
  constraint shapes the tone and the trust content: DueBoard helps students plan. It never does their work, never opens
  quizzes or exams, and never talks down to instructors.

## Goals

1. Within five seconds a visitor knows what DueBoard does, who it is for (Purdue Brightspace) and what to click.
2. A visitor can **use the real dashboard in the browser without installing anything** (Phase 1, the live demo).
3. The path to install is one click for Chrome/Edge. The Firefox status is honest.
4. Trust is visible: privacy, read-only behavior, what DueBoard never touches, open source, not affiliated.
5. The site stays current without hand edits. The version comes from `package.json`, "What's new" comes from
   `CHANGELOG.md`, and the demo reuses `src/ui`, so an interface change shows up in the demo automatically.
6. Later (Phase 2), a student who has the extension can open their own real dashboard on the website.

## Non-goals

- An instructor or "for faculty" page or section.
- Accounts, a backend, a database or a mailing list.
- Phase 2 in the first pull request (see the Phase 2 section below).
- Changing how the extension syncs or what it reads.
- A translated (non-English) site.

## Anti-goals (a failure even if it works)

- **Made-up social proof.** No invented testimonials, user counts, ratings or "used by N students". Real numbers may
  only be shown if the owner supplies them.
- **Copy that sells cutting corners.** Nothing like "never do the boring part", "beat your professor" or "auto-submit".
  The pitch is planning and calm, not avoiding work.
- **Overclaiming platform support.** Use the README's three tiers (read directly / hidden-frame reader / recognized
  only) and its wording for platforms tested on sample pages only.
- **Tracking.** No analytics, pixels, third-party fonts or CDNs. Fonts and assets are bundled, matching the extension's
  privacy promise.
- **Using other organizations' logos.** No Purdue, Brightspace or vendor logos and no Purdue colors as branding.
  Platform names appear as plain text. The "not affiliated" line stays in the footer.
- **Breaking existing links.** The Chrome Web Store and Firefox listings link to `privacy.html`, and older posts link to
  `install.html`. Both URLs must keep working.

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| **A. Keep hand-written HTML in `docs/`** and build the demo separately into `docs/demo/` | No CI change, but built files get committed and the demo drifts from the real UI. Copy and version get stale (they already have). | Rejected |
| **B. A small React site in `src/site/`, built by Vite, deployed by GitHub Actions to Pages** | Reuses `src/ui` components, `tokens.css` and themes. The demo cannot drift. It needs one new workflow and a one-time Pages setting change by the maintainer. | **Chosen** (Claude's call; the owner handed over the how) |
| **C. A new site framework (Astro, Next)** | Good static output, but a second framework and many new dependencies for five pages, and it can't import `src/ui` components without extra glue | Rejected |

## Design

### Pages and URLs

| URL | Page | Notes |
|---|---|---|
| `/` (`index.html`) | Home | Sections listed below |
| `/demo/` | Full-screen live demo | The real dashboard with sample courses |
| `/install.html` | Install | Port the current content: Chrome Web Store button, Edge/Brave/Arc/Opera note, Firefox status, hand install for testers with the existing screenshots |
| `/privacy.html` | Privacy policy | **Port the text without changing its meaning.** Restyle only. |
| `/changelog/` | What's new | Rendered at build time from `CHANGELOG.md`, newest first. Trial builds are collapsed. |
| `/404.html` | Not found | A link home and to the demo |

### Home page, top to bottom

1. **Header.** Logo, links (Demo, How it works, Privacy, Install, GitHub) and the existing theme switcher.
2. **Hero.** One-line promise (keep the "Every deadline, one page." idea) and one sentence naming Brightspace,
   Gradescope, Pearson and the other platforms. Two buttons: **Add to Chrome** (Chrome Web Store) and **Try the live
   demo**. A small line: version (from `package.json`), Free, Open source, Chrome/Edge/Firefox, "Currently for Purdue's
   Brightspace". Beside it, an **embedded, interactive slice of the demo** (next-deadline tile with live countdown and the
   week strip) instead of a static mockup.
3. **The problem, in the student's words.** For example "Six courses, five platforms, five lists of due dates." A simple
   illustration: scattered platform names converging into one dashboard. No blame on instructors.
4. **How it works, in three steps.** Install, then sign in to Brightspace as usual, then see everything. Mention the
   30-minute background sync.
5. **Live demo section.** A larger embedded demo with the view tabs (Courses / Calendar / To-do) and a link to
   full-screen `/demo/`.
6. **Feature highlights.** Six at most, from the README: next deadline, handed-in work ticks itself off with its score,
   week view with class times, overdue for the whole term with "Not sure", syllabus suggestions, study themes.
7. **Platforms.** The README's tiers as three plain-text groups, plus "anything else can be added by hand".
8. **What DueBoard never does.** This is the trust block, which also serves professors. Never submits anything. Never
   opens quizzes, exams or proctoring tools (ExamSoft, Respondus, Honorlock, Examity). Never sees your password. Never
   uploads, collects or shares your data. Read-only. Open source, so anyone can check. Link to Privacy and GitHub.
9. **FAQ.** Is it allowed to use? (It only reads what you can already see, the way a planner does.) Is it safe? Does it
   work for my course? What if a platform isn't read? Does it work on Firefox, Edge or Safari? What happens when I
   uninstall? Use `<details>` elements, no JavaScript needed.
10. **Final call to action.** Add to Chrome and Try the demo again. Also "Not at Purdue? Open an issue to tell us your
    school" (a GitHub issue link, no form or backend).
11. **Footer.** Not-affiliated line, GitHub, Privacy, Changelog, and "An open-source, student-built project".

Copy is plain and specific, in second person, with no hype words ("revolutionary", "supercharge"). Every claim must be
true of the current release. When in doubt, use the README's wording.

### Visual direction

- The same design language as the extension: `src/ui/tokens.css`, the bento tiles, Geist and Geist Mono (bundled via
  `@fontsource`), and the four time-of-day themes plus Automatic with the existing switcher behavior.
- The landing page gets more whitespace and larger type than the dashboard. Motion is limited to theme fades and
  section reveals, and all of it respects `prefers-reduced-motion`.
- Responsive from 360 px phones up. The embedded demo becomes a single-column slice on phones.
- Accessibility: WCAG AA contrast on every theme, keyboard reachable, visible focus, alt text, one `h1` per page.
- SEO basics: a title and description for each page, Open Graph and Twitter card image (1200×630, made from a demo
  screenshot), canonical URLs, `sitemap.xml`, `robots.txt`. No structured-data claims about ratings.

### The live demo (Phase 1)

- `src/site/demo/` holds a `DemoApp` that composes the real dashboard pieces: `NextDueBanner`, `StatTiles`, `WeekLoad`,
  `ViewTabs`, `CoursesView`, `CalendarView`, `TodoView`, `ThemeSwitcher` and `DoneToastProvider`. It does not use
  `entrypoints/dashboard/App.tsx`, which is tied to the extension.
- **Sample data.** A fixture of made-up courses (realistic Purdue-style codes such as CS 18000, MA 26100, PHYS 17200 and
  ENGL 10600, with fictional assignment titles) is built **relative to the visitor's current time**, so countdowns are
  always live and dates are never in the past. It covers several platforms (Brightspace, Gradescope, Pearson, WileyPLUS),
  class meetings for the week view, one overdue item, one "Not sure", one item ticked off with a score, and one syllabus
  suggestion.
- **Interactions that work:** switching views, ticking items done or not done (in memory), switching themes, opening
  course details, and Open links (which go to `#` with a "This opens the real assignment in the extension" toast).
- **Hidden or inert:** sync, Refresh, settings, permission and site-access banners, the onboarding guide, and diagnostics.
- A persistent, small **"Sample data · Install DueBoard to see your own courses"** bar with the install button.
- **How it runs without the extension:** the site's Vite config aliases `src/ui/messaging.ts` and `wxt/browser` to demo
  shims in `src/site/demo/`. The shims apply actions to the in-memory store, so the extension's code does not change.
  If a component still reaches the extension some other way, add the smallest seam in `src/ui` with a test, and
  `npm run build` for the extension must stay unchanged in behavior.
- Nothing in the demo is persisted, and it makes no network request.

### Build and deploy

- Site source: `src/site/` (pages, site-only components, demo, public assets copied from `docs/assets/`). Site tests go in
  `tests/site/`. Nothing goes in the repository root except a config file named `*.config.ts`.
- Build: a separate Vite multi-page config (for example `site.config.ts` in the root) using React and Tailwind v4, which
  the project already depends on. Set `base` to `/dueboard/` (the project's Pages URL). Output goes to a git-ignored folder. New npm scripts `site:dev`, `site:build` and
  `site:preview` (this touches `package.json`; say so in the PR). Prefer no new dependencies. Any new one must be vetted
  and named in the PR.
- CI: `ci.yml` also runs `npm run site:build`. A new `.github/workflows/pages.yml` builds the site on push to `main` and
  deploys it with `actions/upload-pages-artifact` and `actions/deploy-pages`. This touches `.github/`; say so in the PR.
- **Manual cutover by the maintainer:** Settings, then Pages, then Source: *GitHub Actions*. Until then the old `docs/`
  site stays live. The old `docs/*.html`, `site.css` and `theme.js` are removed in a follow-up PR after the new site is
  confirmed live. The Markdown docs in `docs/` stay.

### Phase 2 (later, separate spec and PR): your own dashboard on the website

- `/app/` on the website shows the signed-in student's real dashboard, read from the installed extension. Without the
  extension it shows the demo with an install prompt.
- **Chrome/Edge:** `externally_connectable` in the manifest for `https://yokiwa.github.io/*`. The page calls
  `chrome.runtime.sendMessage(EXTENSION_ID, …)` for a read-only snapshot, and later for "mark done" through the
  existing background messages.
- **Firefox** has no `externally_connectable`, so it needs a content script on the site's origin that bridges
  `window.postMessage`.
- Needs a new extension release (manifest change and Chrome Web Store review), a privacy-policy update stating that the
  data still never leaves the browser (the page runs locally and the website has no server), and a strict origin check.
  Write it up as its own spec when Phase 1 is live.

## Left to the builder

- Exact copy within the rules above, section illustrations, and the OG image.
- File and component structure inside `src/site/`, and the config file name.
- Which extra demo fixture items make the views look best.

## Calls Claude made (owner can override)

- Approach B, the GitHub Actions deploy, and the alias-based demo shims.
- English only. No analytics.
- Old `docs/` HTML deleted only after the cutover is confirmed.
- A "Not at Purdue?" link to GitHub issues instead of a waitlist form. (Superseded 2026-12-06: it now goes to the school request page, `school.html`, which posts through the feedback Worker.)
- "Student-built" rather than "Built by Purdue students" until the owner confirms the wording.
