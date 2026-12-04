# Feedback button and read report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Feedback page in the extension that sends a student's message, plus a previewed read report of what DueBoard read and which tools it doesn't know, to a Cloudflare Worker that files it as an issue in the private repo `Yokiwa/dueboard-feedback`.

**Architecture:** A pure report builder (`src/feedback/report.ts`) turns the store and visit log into a scrubbed JSON report. The background answers a `feedbackReport` message with it. A new `feedback.html` entrypoint renders `FeedbackView`, which previews and POSTs the payload. A dependency-free Worker (`src/feedback-worker/`) validates the payload, rate-limits it, and creates the GitHub issue. The payload's types and limits live in one shared module.

**Tech Stack:** TypeScript, React 19, WXT (MV3), Vitest + Testing Library + happy-dom, Cloudflare Workers (deployed with `npx wrangler`, not a dependency), GitHub REST API.

**Spec:** `docs/superpowers/specs/2026-12-04-feedback-report-design.md`

## Global Constraints

- Nothing is sent without the student clicking Send on a preview of exactly what is sent.
- The report never contains: the student's name, username, Brightspace id, any email other than the one typed in the email field, score numbers, page text, URLs with query strings, session tokens.
- No new manifest permission on Chrome. No new dependency in `package.json`.
- Code in `src/`, tests in `tests/` mirroring `src/`. Nothing new in the repository root. All user-facing text in `src/ui/i18n.tsx`.
- Categories (exact ids): `missing`, `wrong-date`, `wrong-done`, `broken`, `idea`.
- Limits: message ≤ 5,000 characters; request body ≤ 64 KB; serialized report ≤ 50,000 characters; client timeout 15 s; Worker rate limit 5 per 10 minutes and 20 per day per IP.
- Issue title `[<category>] <first 70 characters of the message>`. Labels: the category id, `v<version>`, `unknown-platform`, `has-assignment-list`.
- `FEEDBACK_ENDPOINT` empty ⇒ every Feedback entry point is hidden.
- Copy states that a report is sent **only when the student clicks Send**; every "nothing is uploaded / no server" claim is updated to match.

## Review Focus

1. Fresh install, never synced (no snapshots, empty visit log): the report builds with zero courses and the page still sends. Tested in Task 1 and Task 4.
2. Endpoint down, timeout, or non-JSON answer: an error is shown, the form stays filled, the draft survives a reload, and Copy report works. Tested in Task 3 and Task 4.
3. A huge term (hundreds of links and items): the serialized report stays ≤ 50,000 characters, visits are cut before items, and the cut is recorded. Tested in Task 1.
4. A link or assignment title containing the student's name or an email: redacted in the report. Tested in Task 1.
5. Signed out of Brightspace while making a report (`whoami` fails): the report is still built, with an empty scrub list. Tested in Task 2.

---

### Task 1: Read report builder

**Files:**
- Create: `src/feedback/report.ts`
- Test: `tests/feedback/report.test.ts`

**Interfaces:**
- Consumes: `buildDashboard(input, now, { includeHidden: true })` (`src/core/dashboard.ts`), `platformOfLink` (`src/core/platforms.ts`), `platformByHost` (`src/core/platformRegistry.ts`), `scrubJson(value, secrets)` (`src/diagnostics/scrub.ts`), `StoreShape`, `StoredVisitLogEntry`.
- Produces:
  ```ts
  export interface ReportContext { version: string; browser: string; os: string; timeZone: string; utcOffsetMinutes: number; pendingAccess: string[]; now: Date }
  export interface UnknownTool { title: string; kind: 'lti' | 'website'; host?: string; count: number }
  export interface CourseReport {
    code: string; partial: boolean; gradebookFailure?: number | string;
    counts: { items: number; dated: number; undated: number; notSure: number; done: number };
    platforms: { label: string; links: number; visited: number; lastResult?: string }[];
    unknownTools: UnknownTool[];
  }
  export interface ReportItem { course: string; title: string; type: string; dueAt: string | null; dueFrom?: string; duePlatform?: string; dueEvidence?: string; sources: string[]; doneBy?: string; fullScore?: boolean }
  export interface ReadReport {
    about: { version: string; browser: string; os: string; timeZone: string; utcOffsetMinutes: number; madeAt: string; classSchedule: boolean };
    sources: Record<string, { lastSuccess?: string; lastError?: string; partial: boolean }>;
    pendingAccess: string[];
    courses: CourseReport[];
    visits: { at: string; site: string; mode?: string; result: string }[];
    items?: ReportItem[];
    truncated?: ('visits' | 'items')[];
  }
  export const REPORT_MAX_CHARS = 50_000;
  export function buildReadReport(store: StoreShape, visitLog: StoredVisitLogEntry[], ctx: ReportContext, opts: { includeItems: boolean; secrets: string[] }): ReadReport
  ```

Decisions the tests pin:
- Courses are those of `buildDashboard` with `isCourse: true`, keyed by `code` (never `name`). A link belongs to the course whose `sources.brightspace === link.sourceCourseId`.
- **Unknown LTI:** a Brightspace link whose URL is a launch (`/lti/`, or `quickLink` with `type=lti`) and for which `platformOfLink` returns `undefined`. Kind `lti`, no host (resolving the host from the launch form is not done this round). `viewContent/…/View` topics are never counted as unknown tools.
- **Unknown website:** an external link (host ≠ `purdue.brightspace.com`) with no `platformByHost` match and a host not in `COMMON_HOSTS` (`youtube.com`, `youtu.be`, `google.com`, `zoom.us`, `kaltura.com`, `microsoft.com`, `office.com`, `sharepoint.com`, `wikipedia.org`, `purdue.edu`, each matching subdomains). Grouped by host, with `count` and the first title. At most 20 per course.
- Visits: the last 30 entries, mapped to `{ at, site: entry.site ?? host(entry.landed ?? entry.opened), mode, result }`. Nothing else from the entry.
- Items appear only when `includeItems`. `doneBy` is `item.doneBy?.by`. `fullScore` is set only when `item.score` exists. No score numbers.
- The whole report goes through `scrubJson(report, secrets)` before the size check.
- Size: if `JSON.stringify(report).length > REPORT_MAX_CHARS`, drop visits from oldest to none, then items from last to none, and record each cut once in `truncated`.

- [ ] **Step 1: Write the failing tests** in `tests/feedback/report.test.ts`, with a small store built in the test (reuse helpers from `tests/ui/fixtures.ts` where they fit):
  - `empty store gives zero courses and no items` → `courses` is `[]`, `visits` is `[]`, `items` is `undefined`.
  - `counts items per course by code` → for a course with 3 items (2 dated, 1 undated, 1 notSure, 1 done): `counts` equals `{ items: 3, dated: 2, undated: 1, notSure: 1, done: 1 }`, and `code` is `'CHM 11510'`.
  - `lists an unknown LTI launch by title` → a link titled `'Möbius Assignments'` with URL `/d2l/le/lti/123/launch` produces `{ title: 'Möbius Assignments', kind: 'lti', count: 1 }`.
  - `does not list a known platform or a content topic` → a `'WebAssign'` LTI launch and a `viewContent/5/View` topic produce no unknown tools. The WebAssign link counts under `platforms` with label `'WebAssign'`.
  - `groups unknown websites by host and skips common hosts` → two links to `mobius.example.edu` give one entry with `count: 2`. A `youtube.com` link and a `www.purdue.edu` link give none.
  - `keeps only time, site, mode and result of visits, the last 30` → 40 entries in, 30 out, and no key other than `at|site|mode|result`.
  - `adds items only when asked, without score numbers` → `includeItems: true` gives an item with `fullScore: true` for a 10/10 score, and `JSON.stringify(report)` doesn't contain `'"earned"'` or the score value field.
  - `redacts the student's name and emails` → a link title `'Jane Doe – notes'` with secrets `['Jane', 'Doe']` becomes `'[REDACTED]'`. An item title containing `a@purdue.edu` has it replaced with `user@example.com`.
  - `stays under the size limit by cutting visits, then items` → with 2,000 long items and 30 visits: `JSON.stringify(r).length <= REPORT_MAX_CHARS`, `r.visits` is `[]`, and `r.truncated` equals `['visits', 'items']`.

- [ ] **Step 2: Run the tests and check they fail**
  Run: `npx vitest run tests/feedback/report.test.ts`. Expected: FAIL, module `src/feedback/report.ts` not found.

- [ ] **Step 3: Implement `buildReadReport` in `src/feedback/report.ts`** per the decisions above. Use `extractCourseCode` only through `buildDashboard`'s `Course.code`.

- [ ] **Step 4: Run the tests and check they pass**
  Run: `npx vitest run tests/feedback/report.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/feedback/report.ts tests/feedback/report.test.ts
  git commit -m "feat(feedback): build a scrubbed read report from the store"
  ```

### Task 2: Background: student secrets and the `feedbackReport` message

**Files:**
- Create: `src/feedback/identity.ts`
- Modify: `src/entrypoints/background.ts` (add a route next to `probe`, around line 270)
- Test: `tests/feedback/identity.test.ts`

**Interfaces:**
- Consumes: `buildReadReport`, `ReportContext` (Task 1), `loadStore`, `getVisitLog` (`src/storage/store.ts`), `accessToAsk(store, granted, now)` (`src/core/permissions.ts`), `isOwnPageSender` (already used in `background.ts`).
- Produces:
  ```ts
  export async function studentSecrets(fetchImpl?: typeof fetch): Promise<string[]>
  // background message: { type: 'feedbackReport', includeItems: boolean } → ReadReport
  ```

`studentSecrets` follows `confirmedBrightspaceSession` in `src/connectors/brightspace/session.ts`: `GET /d2l/api/versions/` → `lp` → `GET /d2l/api/lp/{lp}/users/whoami` with a 10 s timeout. It returns the non-empty values of `FirstName`, `LastName`, `UniqueName` and `Identifier` as strings. Any failure returns `[]`. The route answers only `isOwnPageSender` senders and builds `ReportContext` from `browser.runtime.getManifest().version`, `navigator.userAgent` (browser name and major version, OS family), `Intl.DateTimeFormat().resolvedOptions().timeZone`, `-new Date().getTimezoneOffset()`, and `accessToAsk(...).map(a => a.label)`.

- [ ] **Step 1: Write the failing tests** in `tests/feedback/identity.test.ts`:
  - `returns name, username and id from whoami` → mocked fetch answers versions `[{ ProductCode: 'lp', LatestVersion: '1.46' }]` and whoami `{ FirstName: 'Jane', LastName: 'Doe', UniqueName: 'jdoe', Identifier: '12345' }`; the result equals `['Jane', 'Doe', 'jdoe', '12345']`.
  - `returns an empty list when signed out` → whoami answers 401 HTML; the result is `[]`.
  - `returns an empty list on a network error` → fetch rejects; the result is `[]`.
- [ ] **Step 2: Run and check they fail.** Run: `npx vitest run tests/feedback/identity.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `studentSecrets`, and add the `feedbackReport` route in `background.ts`.**
- [ ] **Step 4: Run the tests, then the whole suite and the type check.** Run: `npx vitest run tests/feedback && npm run compile`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit**
  ```bash
  git add src/feedback/identity.ts src/entrypoints/background.ts tests/feedback/identity.test.ts
  git commit -m "feat(feedback): background builds the read report on request"
  ```

### Task 3: Payload, sending and draft

**Files:**
- Create: `src/feedback/payload.ts`, `src/feedback/send.ts`
- Test: `tests/feedback/payload.test.ts`, `tests/feedback/send.test.ts`

**Interfaces:**
- Consumes: `ReadReport` (Task 1).
- Produces (`payload.ts` is imported by the Worker too, so it imports nothing from `wxt` or the browser, and only `import type` from `report.ts`):
  ```ts
  export const CATEGORIES = ['missing', 'wrong-date', 'wrong-done', 'broken', 'idea'] as const;
  export type Category = (typeof CATEGORIES)[number];
  export const MAX_MESSAGE = 5_000;
  export const MAX_BODY_BYTES = 64 * 1024;
  export type From = 'dashboard' | 'popup' | 'settings';
  export interface FeedbackPayload { category: Category; message: string; email?: string; from: From; version: string; report?: ReadReport }
  export type PayloadError = 'category' | 'message' | 'email' | 'from' | 'version' | 'size';
  export function validatePayload(raw: unknown): { ok: true; payload: FeedbackPayload } | { ok: false; error: PayloadError }
  export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  export function hasUnknownLti(report: ReadReport | undefined): boolean // any course has an unknown tool of kind 'lti'
  ```
  ```ts
  // send.ts
  export type SendResult = { ok: true; id: number } | { ok: false; error: 'offline' | 'timeout' | 'rate_limited' | 'rejected' | 'unavailable' };
  export async function sendFeedback(endpoint: string, payload: FeedbackPayload, fetchImpl?: typeof fetch, timeoutMs?: number): Promise<SendResult>
  export interface FeedbackDraft { category: Category; message: string; email: string; attachReport: boolean; includeItems: boolean }
  export async function loadDraft(): Promise<FeedbackDraft | null>
  export async function saveDraft(d: FeedbackDraft): Promise<void>
  export async function clearDraft(): Promise<void>
  ```
  Status mapping in `sendFeedback`: 2xx with `{ ok: true, id }` → ok. 429 → `rate_limited`. 400/403 → `rejected`. Other statuses, or a body that isn't that JSON → `unavailable`. Abort after `timeoutMs` (default 15,000) → `timeout`. `TypeError` from fetch → `offline`. The draft is stored under `storage.local` key `feedbackDraft`.

- [ ] **Step 1: Write the failing tests.**
  `payload.test.ts`:
  - `accepts a minimal valid payload` → ok.
  - `rejects an unknown category` → error `'category'`.
  - `rejects an empty or too long message` → `''` and `'x'.repeat(5001)` give error `'message'`.
  - `rejects a malformed email and accepts none` → `'nope'` gives error `'email'`; a missing email is ok.
  - `rejects a body over 64 KB` → a report padded past `MAX_BODY_BYTES` gives error `'size'`.
  - `hasUnknownLti is true only for an lti unknown tool` → a website-only report gives `false`, and one `lti` tool gives `true`.

  `send.test.ts`:
  - `returns the issue id on success` → mocked 200 `{ ok: true, id: 42 }` gives `{ ok: true, id: 42 }`, and the request is `POST`, `content-type: application/json`.
  - `maps 429 to rate_limited and 500 to unavailable`.
  - `maps a non-JSON 200 to unavailable`.
  - `times out` → a fetch that never resolves, with `timeoutMs: 10`, gives `{ ok: false, error: 'timeout' }`.
  - `maps a network TypeError to offline`.
  - `saves, loads and clears the draft` (with the WXT fake browser used by `tests/storage`).
- [ ] **Step 2: Run and check they fail.** Run: `npx vitest run tests/feedback/payload.test.ts tests/feedback/send.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `payload.ts` and `send.ts`.** The size check is `new TextEncoder().encode(JSON.stringify(raw)).length > MAX_BODY_BYTES`.
- [ ] **Step 4: Run and check they pass.**
- [ ] **Step 5: Commit**
  ```bash
  git add src/feedback/payload.ts src/feedback/send.ts tests/feedback/payload.test.ts tests/feedback/send.test.ts
  git commit -m "feat(feedback): payload validation, sending and draft"
  ```

### Task 4: Feedback page

**Files:**
- Create: `src/entrypoints/feedback/index.html` (same shape as `src/entrypoints/diagnostics/index.html`, title "DueBoard feedback"), `src/entrypoints/feedback/main.tsx` (renders `FeedbackView` with the dashboard's theme setup, as `src/entrypoints/options/main.tsx` does), `src/ui/views/FeedbackView.tsx`
- Modify: `src/ui/i18n.tsx` (new `feedback.*` keys), `src/ui/config.ts`
- Test: `tests/ui/feedback.test.tsx`

**Interfaces:**
- Consumes: `sendFeedback`, `loadDraft`, `saveDraft`, `clearDraft`, `CATEGORIES`, `FeedbackPayload` (Task 3), the `feedbackReport` message (Task 2) through `sendToBackground` (`src/ui/messaging.ts`).
- Produces:
  ```ts
  // src/ui/config.ts (replaces FEEDBACK_URL)
  export const FEEDBACK_ENDPOINT = '';
  export function feedbackPageUrl(from: From): string // browser.runtime.getURL(`/feedback.html?from=${from}`)
  // src/ui/views/FeedbackView.tsx
  export function FeedbackView(props: { from: From; endpoint: string; send?: typeof sendFeedback }): JSX.Element
  ```

Behavior (spec, "What the student sees"): category select, message, optional email, "Attach the read report" (default on), "Also attach my assignment list" (default off). A hint under the boxes for `missing`, `wrong-date` and `wrong-done`. "See everything that will be sent" expands to the exact JSON of the payload, re-fetched when `includeItems` changes. Send is disabled while the message is empty, unless the category isn't `idea` and the report is attached. The draft is saved on every change (debounced 300 ms) and cleared on success. Success shows `feedback.sent` with the issue number (and `feedback.sentEmail` when an email was given). Failure shows the error's message key and a "Copy report" button that writes the payload JSON to the clipboard. Styling uses the existing tokens and `src/ui/forms.ts` classes.

Copy (exact, in `i18n.tsx`):
- `feedback.title`: "Send feedback"
- `feedback.category.missing`: "Homework is missing", `wrong-date`: "A date is wrong", `wrong-done`: "Done or not done is wrong", `broken`: "Something else broke", `idea`: "Idea or request"
- `feedback.attachReport`: "Attach the read report (recommended)"
- `feedback.includeItems`: "Also attach my assignment list (titles and dates, no grades)"
- `feedback.hintData`: "Ticking “Also attach my assignment list” and leaving an email helps us fix this."
- `feedback.preview`: "See everything that will be sent"
- `feedback.onlyOnSend`: "Nothing is sent until you click Send."
- `feedback.sent`: "Thanks, we got it (report #{id})."
- `feedback.sentEmail`: "We'll write to you at {email}."
- `feedback.error.offline` / `timeout` / `rate_limited` / `rejected` / `unavailable`: plain one-line explanations, each ending "Your text is saved."

- [ ] **Step 1: Write the failing tests** in `tests/ui/feedback.test.tsx`, with `send` and the background message mocked:
  - `Send is disabled until there is a message or a problem category with the report` → for `idea` with an empty message, disabled. For `missing` with the report attached, enabled.
  - `shows the data hint for missing, wrong-date and wrong-done only`.
  - `preview shows exactly the payload that is sent` → expand preview, tick the assignment list, click Send; the JSON in the preview deep-equals the payload passed to `send`, including `report.items`.
  - `does not include the report when unticked` → the sent payload has no `report`.
  - `shows the issue number after sending and clears the draft`.
  - `keeps the text and offers Copy report when sending fails` → `send` resolves `{ ok: false, error: 'unavailable' }`; the message is still in the textarea, the draft is still stored, and Copy report writes the payload JSON to the mocked clipboard.
  - `restores a saved draft on open`.
  - `works with an empty store` → the background returns a report with `courses: []`; Send succeeds.
- [ ] **Step 2: Run and check they fail.** Run: `npx vitest run tests/ui/feedback.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement `FeedbackView`, the entrypoint, the copy, and `FEEDBACK_ENDPOINT` / `feedbackPageUrl`.** Remove `FEEDBACK_URL` and fix its one use in `Settings.tsx` (Task 5 makes that use point to the new page).
- [ ] **Step 4: Run the tests, `npm run compile`, and `npm run build`.** Check that `.output/chrome-mv3/feedback.html` exists and that the manifest's `permissions` and `host_permissions` are unchanged from `main`.
- [ ] **Step 5: Check it by eye** with `npm run dev`: open `feedback.html` in each of the four themes, and take a screenshot of each for the PR.
- [ ] **Step 6: Commit**
  ```bash
  git add src/entrypoints/feedback src/ui/views/FeedbackView.tsx src/ui/i18n.tsx src/ui/config.ts src/entrypoints/options/Settings.tsx tests/ui/feedback.test.tsx
  git commit -m "feat(feedback): feedback page with a previewed read report"
  ```

### Task 5: Entry points

**Files:**
- Modify: `src/ui/components/Header.tsx` (a Feedback icon button next to Settings, Phosphor `ChatCircleText`), `src/entrypoints/dashboard/App.tsx` (pass `onFeedback`), `src/entrypoints/popup/App.tsx` (a "Send feedback" link in the footer, next to the Settings button), `src/entrypoints/options/Settings.tsx:138-143` (the existing feedback link opens `feedbackPageUrl('settings')`), `src/ui/i18n.tsx` (`header.feedback`, `popup.feedback`)
- Test: `tests/ui/feedbackEntry.test.tsx`

**Interfaces:**
- Consumes: `FEEDBACK_ENDPOINT`, `feedbackPageUrl` (Task 4).
- Produces: `HeaderProps.onFeedback?: () => void`. The button renders only when it is given.

Each entry point opens `feedbackPageUrl(from)` with `browser.tabs.create({ url })`. All of them render only when `FEEDBACK_ENDPOINT !== ''`. To test both states, read the endpoint through a module mock of `src/ui/config.ts`.

- [ ] **Step 1: Write the failing tests:** `dashboard header shows Feedback and opens the page with from=dashboard`, `popup shows Send feedback with from=popup`, `settings feedback link opens from=settings`, `no entry point renders when FEEDBACK_ENDPOINT is empty`.
- [ ] **Step 2: Run and check they fail.** Run: `npx vitest run tests/ui/feedbackEntry.test.tsx`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full suite** (`npm test`). The existing `popup`, `settings`, `shell` and `app` tests must still pass.
- [ ] **Step 5: Commit**
  ```bash
  git commit -am "feat(feedback): Feedback buttons in the dashboard, popup and Settings"
  ```

### Task 6: The Worker

**Files:**
- Create: `src/feedback-worker/index.ts`, `src/feedback-worker/issue.ts`, `src/feedback-worker/wrangler.toml`, `src/feedback-worker/README.md` (deploy steps)
- Test: `tests/feedback-worker/worker.test.ts`, `tests/feedback-worker/issue.test.ts`

**Interfaces:**
- Consumes: `validatePayload`, `FeedbackPayload`, `CATEGORIES` (`src/feedback/payload.ts`), `hasUnknownLti` (all from `src/feedback/payload.ts`, which has no runtime imports from the extension).
- Produces:
  ```ts
  export interface Env { GITHUB_TOKEN: string; GITHUB_REPO: string /* "Yokiwa/dueboard-feedback" */; ALLOWED_EXTENSION_IDS: string /* comma-separated Chrome ids */; RATE_10M?: RateLimit; RATE_DAY?: RateLimit }
  interface RateLimit { limit(o: { key: string }): Promise<{ success: boolean }> }
  export default { fetch(req: Request, env: Env): Promise<Response> }
  // issue.ts
  export function issueFor(p: FeedbackPayload): { title: string; body: string; labels: string[] }
  ```

Rules (spec, "The Worker"):
- `OPTIONS` from an allowed origin → 204 with `Access-Control-Allow-Origin: <origin>`, `-Methods: POST`, `-Headers: content-type`, `Max-Age: 86400`.
- Allowed origins: `chrome-extension://<id>` for each id in `ALLOWED_EXTENSION_IDS`, and any `moz-extension://…`. Anything else → 403.
- Only `POST /report`. Otherwise 404.
- `Content-Length` (or the read body) over `MAX_BODY_BYTES` → 413. Bad JSON or `validatePayload` failure → 400 `{ ok: false, error: 'rejected' }`.
- Rate limit by `CF-Connecting-IP` through both bindings when present. Over the limit → 429 `{ ok: false, error: 'rate_limited' }`.
- `issueFor`: title `[<category>] <message, first 70 chars, newlines → spaces>`. Body sections in order: the message (as a quote), email (if any), `version · browser · from`, an "Unknown tools" table (course, title, kind, host) when there are any, and `<details><summary>Read report</summary>` with the report JSON in a fenced block. Labels: category, `v<version>`, `unknown-platform` when `hasUnknownLti`, `has-assignment-list` when `report.items` is present.
- GitHub call: `POST https://api.github.com/repos/${GITHUB_REPO}/issues`, headers `Authorization: Bearer`, `Accept: application/vnd.github+json`, `User-Agent: dueboard-feedback`. 201 → 200 `{ ok: true, id: number }`. Anything else → 502 `{ ok: false, error: 'unavailable' }`, with nothing from GitHub in the answer.
- `wrangler.toml`: `name = "dueboard-feedback"`, `main = "index.ts"`, a recent `compatibility_date`, `[vars] GITHUB_REPO` and `ALLOWED_EXTENSION_IDS`, two `[[unsafe.bindings]]`/`ratelimits` entries (`RATE_10M`: 5 per 600 s; `RATE_DAY`: 20 per 86,400 s, or the closest period the binding allows). The README says how to set the secret (`npx wrangler secret put GITHUB_TOKEN --config src/feedback-worker/wrangler.toml`) and deploy. Before writing the bindings, check Cloudflare's current rate-limiting binding docs for the syntax, the allowed periods and free-plan availability. If it isn't on the free plan, use a KV namespace with per-IP counters instead, and say so in the README.

- [ ] **Step 1: Write the failing tests** (`fetch` to GitHub mocked with `vi.fn`):
  - `answers preflight for an allowed Chrome origin` and `refuses an unknown origin with 403`.
  - `accepts any moz-extension origin`.
  - `rejects bad JSON and invalid payloads with 400`.
  - `rejects a body over 64 KB with 413`.
  - `returns 429 when a rate limiter says no` (stub binding returns `{ success: false }`).
  - `creates the issue and returns its number` → GitHub is called once, with the token header and `issueFor`'s title, body and labels.
  - `hides GitHub errors behind 502 unavailable` → GitHub 401 gives `{ ok: false, error: 'unavailable' }`, and the answer body doesn't contain GitHub's message.
  - `issueFor`: `labels unknown-platform only for unknown LTI tools`, `labels has-assignment-list when items are attached`, `title is category plus 70 characters on one line`, `body has the unknown tools table and the collapsed report`.
- [ ] **Step 2: Run and check they fail.** Run: `npx vitest run tests/feedback-worker`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and `npm run compile`.** The Worker must type-check under the repo's tsconfig, using only standard Fetch API types. Also run `npm run build` and confirm nothing from `src/feedback-worker` appears in `.output/chrome-mv3`.
- [ ] **Step 5: Commit**
  ```bash
  git add src/feedback-worker tests/feedback-worker
  git commit -m "feat(feedback): Cloudflare Worker that files feedback as private issues"
  ```

### Task 7: Privacy policy, store listings and the Firefox manifest

**Files:**
- Modify: `src/site/privacy.html`, `src/site/index.html:192` and `:211`, `src/ui/i18n.tsx` (`onb.privacy`, `settings.privacy`), `src/storage/store.ts:302` (comment), `store/listing.md` ("Data usage"), `store/firefox-listing.md` (notes for reviewers), `wxt.config.ts` (Firefox `data_collection_permissions`), and `src/ui/views/FeedbackView.tsx` (only if Firefox needs a permission request at Send)
- Test: `tests/core/storeListing.test.ts` (extend), `tests/site/*` (whatever `npm run site:check` covers)

Copy decisions:
- `onb.privacy`: "Everything stays on your computer. Nothing is sent unless you send feedback."
- `settings.privacy`: "All data stays on your computer unless you send feedback. DueBoard is not an official Purdue product."
- `privacy.html`, new section "Feedback": what is sent (message, optional email, version, browser, time zone, and, if attached, the read report: course codes, counts, link titles of tools DueBoard doesn't know, recent visit results, and, if ticked, assignment titles and dates without grades), when (only when you click Send, after seeing it), where (a Cloudflare Worker that files it in a private GitHub repository), who reads it (the DueBoard maintainers), and how to ask for deletion (by email, with the report number). Remove "has no server and sends nothing to its author" and "Never uploads" from the site, replacing them with the "only when you send feedback" version.
- `store/listing.md` Data usage: "Website content" (course codes, link titles and, if the student opts in, assignment titles and dates, only in feedback the student sends) and "Personally identifiable information" (an email address, only if the student types one into feedback). Certifications unchanged.

- [ ] **Step 1: Look up Mozilla's current rules** for `data_collection_permissions` and for data sent through a user-initiated feedback form (MDN `browser_specific_settings` and the AMO data collection policy). Record the finding and the source URL in the PR description. Decide between: (a) feedback is exempt, so `required: ['none']` stays; or (b) declare `optional: [...]` with the right categories, and have `FeedbackView` call `browser.permissions.request({ data_collection: [...] })` on Firefox when Send is clicked. Send must not go out if that request is refused.
- [ ] **Step 2: Write the failing tests:** in `storeListing.test.ts`, `data usage mentions feedback, website content and the optional email`. Add a test that no file in `src/site/*.html` or `src/ui/i18n.tsx` contains `sends nothing to its author`, `Nothing is uploaded` or `Never uploads`. If (b), add a FeedbackView test that a refused data permission blocks sending.
- [ ] **Step 3: Run and check they fail.**
- [ ] **Step 4: Make the copy, listing and manifest changes.**
- [ ] **Step 5: Run** `npm test`, `npm run compile`, `npm run site:build && npm run site:check`, `npm run build:firefox && npm run lint:firefox`. Expected: all pass. The Firefox lint shows no new warnings compared with `main`.
- [ ] **Step 6: Commit**
  ```bash
  git commit -am "docs(privacy): say feedback is sent only when the student clicks Send"
  ```

### Task 8: Set up, connect and hand over (with Raymond)

**Files:**
- Modify: `src/ui/config.ts` (`FEEDBACK_ENDPOINT` set to the Worker URL), `src/feedback-worker/wrangler.toml` (`ALLOWED_EXTENSION_IDS`)

Steps that need Raymond are marked 👤.

- [ ] **Step 1:** With Raymond's OK in chat, create the private repo: `gh api user/repos -f name=dueboard-feedback -F private=true -F has_issues=true`. Then create the labels `missing`, `wrong-date`, `wrong-done`, `broken`, `idea`, `unknown-platform` and `has-assignment-list` with `gh api repos/Yokiwa/dueboard-feedback/labels -f name=…`. Version labels are created by GitHub on first use.
- [ ] **Step 2 👤:** Raymond creates a fine-grained token for `Yokiwa/dueboard-feedback` only (Issues: read and write; everything else none). He also provides the Chrome Web Store extension id from the developer dashboard.
- [ ] **Step 3 👤:** Raymond logs in to Cloudflare. Then he runs `npx wrangler secret put GITHUB_TOKEN --config src/feedback-worker/wrangler.toml` and `npx wrangler deploy --config src/feedback-worker/wrangler.toml` (on his machine, or here if he attaches it), and pastes the Worker URL.
- [ ] **Step 4:** Set `FEEDBACK_ENDPOINT` and `ALLOWED_EXTENSION_IDS`. Run `npm run compile && npm test`.
- [ ] **Step 5: End-to-end check.** Load the built extension unpacked in Chromium (Playwright, with the unpacked id added to `ALLOWED_EXTENSION_IDS`), open `feedback.html?from=dashboard`, send a test report, and confirm a new issue in `Yokiwa/dueboard-feedback` with the expected title and labels (`gh api repos/Yokiwa/dueboard-feedback/issues`). Close the test issue.
- [ ] **Step 6: Final check and PR.** `git fetch origin && git merge origin/main`, then `npm install && npm run compile && npm test`. Push `feat/feedback-report` and open a PR into `main` using the template, with the feedback page screenshots and the Firefox finding. Say it touches `wxt.config.ts` and store and privacy copy. Then add a changelog line to the 1.7.0 release PR (Yokiwa/dueboard#97) after this merges, and rebuild the zip from the updated `main`.
