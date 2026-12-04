# Feedback button and read report

Date: 2026-12-04. Status: approved by Raymond on 2026-12-04. Decided with Raymond in conversation.

## Why

Students will hit problems we never see: homework that never shows up, a wrong date, work ticked off (or not) by
mistake, a sync that keeps failing. Students don't use GitHub Issues, so today nothing comes back to us. The most
important blind spot is **a homework platform DueBoard doesn't know**. A Brightspace launch whose title names no known
platform is dropped without a trace (`src/core/links.ts:31-33`), so nobody can tell that a course's work was missed.

Two things, built together:

1. A **Feedback** page any student can use: what went wrong, in their words, sent with one click.
2. A **read report** attached to the feedback. It says what DueBoard read, what it could not read, and which tools in
   the student's courses it doesn't know (name and, where possible, domain). The student sees the full text before
   sending.

The name of an unknown tool is usually enough to add it. 22 of the 36 known platforms use the universal "Due …" reader
and were added with only a name, hosts and a title pattern. The maintainer researches the rest from public help pages,
screenshots and open-source code (tried with Möbius on 2026-12-04: hosts `*.mobius.cloud`, reached through LMS links,
dates on the class homepage and calendar). The visit log in a later report confirms whether the new entry reads dates.
A student is asked for a page export (the existing Developer tools) only when that fails.

## Goals

- A student reports a problem in under a minute, without an account, from the dashboard, the popup or Settings.
- Every report arrives as an issue in a **private** GitHub repository, so it can be labeled, triaged and linked to the
  fix. Agents can read it with `gh`.
- The report shows, per course, what was read and what wasn't, and lists unknown tools by name.
- The student sees exactly what will be sent, and nothing is sent until they click Send.

## Non-goals (this round)

- Uploading a platform page's HTML, or screenshots. The existing Developer tools export stays for the rare case where
  name plus research isn't enough; the maintainer asks for it by email.
- Replies inside the extension. If the student left an email, the maintainer writes to them.
- Automatic or background reporting of any kind, including anonymous counts of unknown platforms.
- A public issue tracker.
- Adding any new platform (Möbius included). That is ordinary work after reports come in.

## Anti-goals (a failure even if it works)

- Anything leaves the computer without the student clicking Send on a preview of it.
- A report contains the student's name, their Purdue email (unless they typed it into the email field), grades or
  scores, page text, or session tokens.
- The update asks Chrome for a new permission. The endpoint answers CORS, so an extension page can post to it with no
  host permission.
- Feedback breaks or slows the dashboard when the endpoint is down.
- A flood of junk reports buries real ones.

## Constraints

- **The privacy promise changes.** `src/site/privacy.html` says DueBoard "has no server and sends nothing to its
  author". It must say that DueBoard sends a report only when the student clicks Send, list what is in it, say where it
  goes (a private GitHub repository through a Cloudflare Worker) and who can read it (the maintainers). The Chrome
  store's privacy practices (`store/listing.md`, "Data usage") and the Firefox listing must match. Chrome's data types
  become "Website content" (course codes, link titles, and assignment titles when opted in) and "Personally
  identifiable information" (the email, only if given). Both are user-initiated.
- **Firefox** declares `data_collection_permissions: { required: ['none'] }` (`wxt.config.ts`). The builder must check
  Mozilla's current rules for user-initiated feedback and change the manifest accordingly. If an optional data
  collection permission is required, request it when the student clicks Send on Firefox. Chrome needs no change.
- The repository rules apply (`AGENTS.md`): code in `src/`, tests in `tests/`, all text in `src/ui/i18n.tsx`,
  nothing new in the repository root, no change to `package.json` dependencies unless needed (and said in the PR).
- A GitHub issue body is at most 65,536 characters. The report must fit, with room for the message.
- No remote code: the extension posts JSON and reads a JSON answer, nothing else.

## Approaches considered

1. **Cloudflare Worker → private GitHub repo issues** (chosen). Issues can be labeled and linked to fixes, agents can
   read them, the data stays in Raymond's private repo, and it's free. Costs a one-time Worker deploy and a GitHub token
   that can only write issues in that repo.
2. **Google Form → Google Sheet.** No server and no keys, but the extension can't tell whether a submission arrived,
   a report in one cell is unreadable and hard to triage, and the data passes through Google.
3. **Form-to-email service (Formspree and similar).** Simplest, and replies are easy, but free tiers are tiny (about 50 a
   month), reports scatter across an inbox, and the data passes through a third party.

Also decided in conversation: the student must click Send (no background reporting). The assignment list is opt-in. No
page or screenshot upload this round.

## What the student sees

Entry points: a **Feedback** button in the dashboard header (next to Settings), a "Send feedback" link in the popup
footer, and the existing feedback link in Settings (today hidden behind the empty `FEEDBACK_URL` in `src/ui/config.ts`).
All three open the same extension page, `feedback.html`, in a tab, with `?from=dashboard|popup|settings`.

```
┌ Send feedback ─────────────────────────────────────────┐
│ What happened?  [ Homework is missing ▾ ]                │
│   (Homework is missing / A date is wrong /               │
│    Done or not done is wrong / Something else broke /    │
│    Idea or request)                                      │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ Tell us more… e.g. "CHM 11510's Sapling homework      │ │
│ │ never shows up"                                       │ │
│ └──────────────────────────────────────────────────────┘ │
│ Email (optional, if you'd like a reply) [             ]  │
│ ☑ Attach the read report (recommended)                   │
│ ☐ Also attach my assignment list (titles and dates,      │
│   no grades)                                             │
│ ▸ See everything that will be sent                       │
│                                               [ Send ]   │
└──────────────────────────────────────────────────────────┘
```

- The three "wrong data" categories (missing, wrong date, done/not done) show a hint under the checkboxes: "Ticking
  'Also attach my assignment list' and leaving an email helps us fix this." Nothing is ticked for them.
- "See everything that will be sent" expands to the exact JSON (or a readable rendering of it, plus the raw text) that
  will be posted, and it updates as the boxes change.
- Send is disabled until the message has some text, or until a category other than "Idea or request" is chosen with
  the report attached.
- After sending: "Thanks, we got it (report #123)." With an email: "We'll write to you at …".
- If sending fails (offline, endpoint down, rate-limited): the form stays filled, an error says what happened, and a
  "Copy report" button puts the full text on the clipboard. The draft is kept in `storage.local` until it is sent or
  cleared, so closing the tab loses nothing.

## The read report

Built locally by a pure function, `buildReadReport(store, visitLog, context, { includeItems })`, in `src/feedback/`.
It is tested against stored fixtures. Contents:

- **About:** extension version, browser name and major version, OS family, time zone (IANA name and UTC offset; dates
  depend on it), when the report was made, whether the class schedule is on.
- **Sources:** for each source (Brightspace, Gradescope, Pearson…): last successful sync, last error reason
  (`not_logged_in` / `network` / `parse_error`, no detail text), and whether the last sync was partial.
- **Site access:** platforms DueBoard is waiting on the student to grant access to (from `src/core/permissions.ts`),
  by label.
- **Per course** (by course code, e.g. "CHM 11510", not the full name):
  - counts: items, with a due date, without one, "Not sure", done;
  - partial sync, and gradebook read failure status (number or reason only);
  - links found, grouped by known platform: how many, how many visited, the last visit result for each (dates found /
    no date found / sign-in / failed);
  - **unknown tools:** each Brightspace LTI launch whose title names no known platform, and each external link whose
    host is not in the registry: link title, kind (`lti` or `website`), and host when known. Plain content pages (files,
    HTML topics) are not listed. For an LTI launch the host is not in the Brightspace URL. The builder may resolve it by
    reading the `action` of the launch page's auto-submitting form without submitting it, if that proves safe and
    cheap. Otherwise the title alone is sent. Some platforms appear only as a plain content topic (`viewContent/…/View`);
    the builder decides whether such topics count as unknown tools, without flooding the list with ordinary readings and
    files. Builder's call.
- **Recent visits:** the last 30 visit-log entries, reduced to time, platform or host, mode and result. No page text,
  clicked labels, evidence or URL paths.
- **Assignment list** (only when ticked): per item, course code, title, type, due date, where the date came from
  (`dueFrom` and `duePlatform`; the quoted page text behind a date, `dueEvidence`, is never sent), sources, and how it counts as done (`doneBy`), plus
  `fullScore: true/false` when a score was read. No score numbers.

Every string goes through the existing scrubbers (`src/diagnostics/scrub.ts`): email addresses are removed, and any
string containing the student's first name, last name, username or Brightspace id is redacted. DueBoard doesn't store
these. While building the report, the background asks Brightspace's `users/whoami` for them, as
`src/diagnostics/probe.ts` already does, and uses them only as the scrub list. If that fails (signed out), the report is
built without it. Every string in the report is a title or label, not page text. URLs keep only origin and path, with ids in
the path kept (they identify courses and topics, not students) and query strings dropped. If the whole report would
exceed 45,000 bytes of UTF-8, recent visits are cut first, then the assignment list (with a note saying so).

## Sending

- `src/ui/config.ts`: `FEEDBACK_URL` is replaced by `FEEDBACK_ENDPOINT` (the Worker's URL). When it is empty, the
  Feedback entry points are hidden, as today.
- The feedback page POSTs JSON: `{ category, message, email?, from, version, report? }` to the endpoint, with a
  15-second timeout. The answer is `{ ok: true, id }` or `{ ok: false, error }`.

## The Worker (`src/feedback-worker/`)

A Cloudflare Worker in TypeScript, using only standard `Request`/`Response`/`fetch`, with no runtime dependencies.
`wrangler.toml` lives beside it. It is deployed with `npx wrangler deploy --config src/feedback-worker/wrangler.toml`
(no `wrangler` in `package.json`). The extension build ignores it, since it isn't an entrypoint. Tests in
`tests/feedback-worker/` call its `fetch` handler with a mocked GitHub API.

- **CORS:** answers `OPTIONS` preflight. It allows `Origin: chrome-extension://<the store id>` (configured), the
  unpacked dev id (configured, optional) and `moz-extension://*` (Firefox ids differ per install). Any other origin gets
  403. This only stops casual abuse, since anyone can forge an Origin header.
- **Limits:** body at most 64 KB; `category` from the fixed list; `message` at most 5,000 characters; email, if
  present, must look like an email. Rate limit (as built): 10 reports per 10 minutes and 50 per day per sender (IPv4 address or IPv6 /64), 300 per day
  in all, in Workers KV counters keyed by a salted hash (the rate-limiting binding only allows 10 s or 60 s windows).
- **Issue:** `POST /repos/{owner}/dueboard-feedback/issues` with a fine-grained token (Issues: read and write on that
  repo only), stored as a Worker secret.
  - Title: `[<category>] <first 70 characters of the message>`.
  - Body: the message, the email if given, version, browser and where it came from. Then a summary table of unknown
    tools, then the full report in a collapsed `<details>` JSON block.
  - Labels: the category, `v<version>`, `unknown-platform` when the report lists any unknown tool, and
    `has-assignment-list` when the student opted in.
- Answers `{ ok: true, id: <issue number> }`. GitHub errors become `{ ok: false, error: 'unavailable' }` (status 502),
  with nothing from GitHub passed back to the student.

## One-time setup (Raymond, with help)

1. Create the private repository `Yokiwa/dueboard-feedback` with the labels above (Claude can do this through `gh`).
2. Create a fine-grained GitHub token for that repo only, with Issues read and write.
3. In a Cloudflare account: deploy the Worker, set the token secret and the allowed extension ids, and note its URL.
4. Put the URL in `FEEDBACK_ENDPOINT`, then build.

## Release

This lands on `main` through its own PR before 1.7.0 ships. The 1.7.0 release PR (Yokiwa/dueboard#97) then gets a
changelog line, and the zip is rebuilt from the updated `main`. The store's privacy practices and the privacy page are
updated in the same release. The privacy page must be live on the site before the extension that sends reports is
published.

## Left to the builder

- Exact copy (in `src/ui/i18n.tsx`), within the meaning above.
- The visual design of the feedback page (with the dashboard's tokens and themes) and where the header button sits.
- Whether to read the LTI launch form to find an unknown tool's host (see above).
- How the preview renders the report (raw JSON, or a readable version with the raw JSON behind it).
- The rate-limit mechanism, if the binding isn't available.
- Removing the unknown-link drop in `links.ts` is not required. The report can find unknown tools from
  `snapshot.links`, which already keeps every topic link. Classification for the dashboard stays as it is.
