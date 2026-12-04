---
name: update-public-pages
description: Bring DueBoard's public pages (the GitHub README and the website in src/site) up to date with what is on main. Use after a release or version bump, after several user-visible changes have merged since the pages were last updated, or when asked to update the README, the GitHub page, the homepage or the website. Not for writing CHANGELOG.md, the store listings, or a single code change's PR description.
---

# Update the public pages

The pages describe what a student gets from the **latest `origin/main`**. Work that is only in an open pull request is not described yet; it goes in the next update after it merges.

## 1. Find what changed

Start from the latest `main` on a new `docs/...` branch (AGENTS.md §1). Then list what the pages don't describe yet:

- `CHANGELOG.md` sections newer than the version named in the README's "What's new in …" heading.
- `git log --merges --oneline <last commit that touched README.md>..origin/main`, for merged changes not yet in the changelog.

Check each claim you write against the code or the changelog, not against memory. Things that change often: what is ticked off automatically, which sites ask the student to sign in, what leaves the browser, the site access the extension asks for, and the platforms in each reading tier.

## 2. Where each thing lives

| Page | Source | What to update |
|---|---|---|
| GitHub README | `README.md` | "What's new in <major.minor>": replace it, 4–6 bullets for the newest minor version, new site access last. Then "What it does", "Platforms DueBoard reads", "Install", "Privacy" and "Feedback" wherever they no longer match. |
| README screenshots | `docs/assets/dashboard-{morning-dew,noon-cafe,dusk-lullaby,nightowl}.png` | Retake when the dashboard looks different (step 3). |
| Website home | `src/site/index.html` | Feature cards, "How it works", the platform tiers, "What DueBoard never does" and the FAQ. |
| Website fallback image | `src/site/public/demo-fallback.png` | Same image as `docs/assets/dashboard-morning-dew.png`. |
| Website share image | `src/site/public/og.png` | When the dashboard looks different: `npm run site:build`, `npm run site:preview`, then `node scripts/site-og.mjs`. |
| Privacy policy | `src/site/privacy.html` **and** `docs/privacy.html` | Only when what DueBoard reads, stores or sends, or its site access, changed. Keep both files saying the same thing, and update "Last updated" to the month and the version. |

These update themselves; don't edit them by hand:

- the version on the website (`%DUEBOARD_VERSION%`, from `package.json`);
- the website's "What's new" page (built from `CHANGELOG.md`);
- the live demo (it runs the real dashboard code).

`docs/index.html` and `docs/install.html` are an older copy of the website that is no longer deployed (`.github/workflows/pages.yml` publishes `src/site`). Don't update them.

## 3. Screenshots

Use made-up courses only, never a real student's data. The script in this folder loads the built extension, fills it with four sample courses and saves one 1280×800 picture per theme:

```bash
npm run build
node .claude/skills/update-public-pages/shots.cjs .output/chrome-mv3 docs/assets
cp docs/assets/dashboard-morning-dew.png src/site/public/demo-fallback.png
```

Look at every picture before committing it. Check that "Synced" is showing (not an error banner), that no element is cut off, and that it shows the current look.

## 4. Check and hand over

```bash
npm run site:build && npm run site:check
```

```bash
npm run compile && npm test
```

Open the built site (`npm run site:preview`) at desktop width and at 390 px. Look for layout gaps (an odd card left alone in a grid), text overflowing, or horizontal scrolling on the phone.

Open the pull request as AGENTS.md §4 says. List each page you changed and include before/after screenshots of the changed sections. Leave `package.json` `version` and `CHANGELOG.md` alone.
