# Grades tab: live course grades, GPA, What-if

Date: 2026-12-02. Status: approved by Raymond on 2026-12-02. Decided with Raymond in conversation; this replaces the planning spec (Plan my week, Goals and Week
in review were dropped: DueBoard already shows what is due and whether it was handed in, and nobody asked for them).

## 1. Why

A classmate asked to see their GPA live, to manage their studying. Today DueBoard shows deadlines and single scores, but
no course total and no GPA (course totals were explicitly out of scope in the scores design of 2026-11-10).

Success: open DueBoard, click Grades, see each course's current grade and an estimated semester and cumulative GPA, and
answer "what happens if I get 85 on Exam 2?" and "what do I need on the rest to get an A?".

## 2. Goals, non-goals, anti-goals

Goals
- Each course's current grade (%, letter), read from Brightspace automatically, labeled as an estimate with its source.
- Estimated semester GPA and cumulative GPA.
- What-if: type predicted scores for unfinished work, see the course grade and GPAs change.
- Reverse: "to get [A], the rest must average X%".
- Grades stay private on screen.

Non-goals (this round)
- Plan my week, Goals, Week in review (dropped, see above).
- Reading grades from Gradescope, Pearson or other platforms into the course total. Only the Brightspace gradebook
  counts. (Their per-item scores still show on items as today.)
- A PIN or password, encryption of stored grades (see 7).
- Grades anywhere outside the Grades tab: not on the Courses page, the bento row, the popup, or any copy/export.

Anti-goals (would be a failure even if it works)
- A number that looks official. Every grade and GPA says "estimate" and where it came from.
- Silently using a syllabus misread (a "late penalty 10%" taken as a weight).
- A user's manual edit overwritten by a later sync.

## 3. What exists today

- `src/connectors/brightspace/index.ts` already fetches `myGradeValues` for every course on each sync, but only uses it
  to attach `score` to matched items (`attachGrades` in `map.ts`); unmatched grade rows are dropped, and the
  `WeightedNumerator/WeightedDenominator` fields are not read (`GradeValue` in `api.ts` lists only the fields in use).
- Syllabi are downloaded and turned into text lines (`src/syllabus/read.ts`, `pdf.ts`), today used only for due dates.
- Diagnostics page (`src/entrypoints/diagnostics/`, linked from Settings) and `src/diagnostics/probe.ts`.
- Dashboard tabs: `courses | calendar | todo` (`ViewTabs.tsx`, `App.tsx`).
- Courses: `Course.hidden`, `Course.isCourse` decide what is shown.

## 4. Approaches considered

1. **Brightspace API first, in steps (chosen).** Keep the full gradebook and the released final grade from the API,
   pure math in `src/core`, then the UI. Most complete data; each step is a small PR.
2. Manual first: Grades tab and calculator on numbers the student types, Brightspace later. Fastest to something
   usable, but not "live".
3. Read the Brightspace grades web page instead of the API. Sees everything on the page, but breaks when the page
   changes; DueBoard avoids page scraping where an API exists. Fallback only if the API cannot give what is needed.

## 5. Data: where a course's current grade comes from

What Raymond decided: read Brightspace automatically, every course can be corrected by hand, and the source is shown.

Order (first that applies wins; the source label shows which):

1. **Manual** — the student typed a % for this course. Kept across syncs until cleared.
2. **Brightspace final grade** — the course's final grade, when the instructor releases it to students.
3. **Brightspace weighted** — Σ WeightedNumerator / Σ WeightedDenominator over graded items, when the gradebook gives
   weighted values.
4. **Weights** — category weights confirmed from the syllabus, or typed by the student: each category's average % of
   its graded items, weighted, renormalized over categories that have at least one grade.
5. **Points** — Σ earned / Σ possible over graded items.
6. **No grade yet** — shown as "—", not counted in GPA.

Facts found (D2L community and third-party docs; the official docs site could not be reached from the build session):
grade values carry `WeightedNumerator` / `WeightedDenominator` (nullable; reported null on some items); a final grade
route exists (`grades/final/values/...`) but what a student sees depends on the instructor's release setting
(calculated vs adjusted); D2L has a known issue where the final grade only recalculates when someone opens the grades
page in Brightspace, so an API read can be stale.

**Therefore step 1 is a verification gate** (PR 1): what Purdue actually returns decides the exact rules for 2–4
(for example whether category rows must be excluded from the weighted sum to avoid double counting, and whether the
list of grade items with their weights is readable by a student). The builder records the findings in this document
before PR 2.

### Syllabus weights (decided: confirm before use)

- From the syllabus lines DueBoard already reads, find lines that name a graded category and a percentage
  ("Homework 20%", "Exams | 45%"). Offer them only as a set that sums to 100% (±1).
- Shown once per course on the Grades tab: "Found in the syllabus: Homework 20%, Exams 45%, … Use these?"
  [Use] [Edit] [Ignore]. Nothing counts until the student accepts. Ignored stays ignored until the syllabus changes.
- Grade items are put in a category by keywords in their name (homework/hw, quiz, exam/midterm/final, lab, project,
  …); the student can move an item to another category. Builder's call: the exact keyword list.

### Letters and GPA (Claude's proposal, Raymond can change)

- Default scale, editable per course: A+ 97, A 93, A− 90, B+ 87, B 83, B− 80, C+ 77, C 73, C− 70, D+ 67, D 63, D− 60,
  else F. Grade points: A+ 4.0, A 4.0, A− 3.7, B+ 3.3, B 3.0, B− 2.7, C+ 2.3, C 2.0, C− 1.7, D+ 1.3, D 1.0, D− 0.7,
  F 0.
- **Cumulative GPA and credits completed (decided: read automatically from myPurdue, else ask).** DueBoard already
  reads the class schedule with the student's MyPurdue sign-in (Timetabling, `src/schedule/feed.ts`), but not academic
  records. New: read the official overall GPA and credits completed from the myPurdue page that shows them
  (transcript / student profile; exact page and host found in PR 1), in the background with the student's sign-in,
  like the schedule. Refreshed once a day and when a new term's courses appear, so the cumulative GPA always starts
  from the official number, never from DueBoard's own estimates. If it cannot be read (signed out, no access, page
  changed): the student types the two numbers, and when the courses change to a new term the Grades tab says
  "New term: update your cumulative GPA" with a sign-in button.
- **Credits per course**: read from the same myPurdue source (or the schedule) when it shows credit hours; otherwise
  the first time the Grades tab opens, a one-time setup lists the shown courses with credits prefilled 3 and the
  student corrects them (0 = leave out of GPA, e.g. pass/fail). Always editable.
- Without a cumulative GPA (not read, not typed) only the semester GPA shows.
- Semester GPA = Σ(credits × points) / Σ credits over courses with a grade and credits > 0.
  Cumulative = (prior GPA × prior credits + Σ semester credits × points) / (prior credits + Σ semester credits).

## 6. Screens

New fourth tab in the rail, same level as Calendar and To-do:
`Courses | Calendar | To-do | Grades`.

```
Grades                                   [👁 Show]        (numbers masked as ••• until shown)
┌ Semester GPA (estimate) 3.62   Cumulative 3.48           [Credits & past GPA]
├ CS 18000   91.4%  A−   Brightspace weighted              [Edit]
├ MA 26100   84.0%  B    Syllabus weights                  [Edit]
│   Found in the syllabus: Homework 20%, Quizzes 15%, Exams 65%. Use these?  [Use] [Edit] [Ignore]
├ PHYS 17200  —          No grades yet                     [Edit]
│
├ What-if                        course [CS 18000 ▾]                     [Clear]
│   Exam 2       Exams 30%      [ 85 ]%
│   Project 4    Projects 20%   [ 95 ]%
│   + Add (e.g. Final exam)
│   CS 18000 91.4% A− → 89.8% B+     Semester 3.62 → 3.55 ▼   Cumulative 3.48 → 3.46 ▼
└ To get [A ▾] in CS 18000, the rest must average 96%   (or "Out of reach" / "Already secured")
```

- **Edit** on a course: type a %, or edit its category weights, or its letter cutoffs. Edited values show "Manual" and
  are never overwritten by a sync; "Reset" returns to automatic.
- **What-if rows**: the course's unfinished DueBoard items (not submitted, no score) plus rows the student adds
  (name, category, %). Each row is prefilled with the course's current %. Predictions are only for trying things out:
  they never change a real grade; [Clear] removes them. Builder's call: whether predictions persist between visits
  (recommended: yes, in storage, until cleared).
- **Weight of a remaining row**: its own weight when Brightspace gives one (if readable, see PR 1); else its
  category's weight shared equally among that category's graded and remaining items; else (points only) the average
  possible points of graded items in the course.
- **Reverse**: the minimum cutoff of the chosen letter; solve for one score x applied to all remaining rows. x > 100
  → "Out of reach"; x ≤ 0 → "Already secured".
- Empty states: no Brightspace grades anywhere → one line saying grades appear once instructors post them, plus the
  manual Edit.
- All text in `src/ui/i18n.tsx`; short copy; one line under the GPA: "Estimate from Brightspace. Your official grade
  may differ."

## 7. Privacy (decided: 1 + 2 + 3, no PIN)

1. Grades only on the Grades tab (and its diagnostics check shows counts, never values).
2. Masked by default: numbers show as `•••` until the eye button is pressed; masked again when leaving the tab or when
   the page is hidden (`visibilitychange`).
3. No grade, GPA or score in any copy, share or export.

A PIN was considered and left out: the extension stores data locally, anyone using the computer can open Brightspace
itself, so a PIN only stops a casual click. Can be added later as an option if students ask.

## 8. Storage

- Brightspace snapshot keeps the raw gradebook per course: grade rows (id, name, type, points and weighted values,
  displayed grade) and the released final grade if any. Old snapshots without it: treated as "no grades yet" until the
  next sync.
- New store key `grades` (added to `KEYS` and `migrate()` with empty defaults): credits per course, prior GPA and
  credits, per-course overrides (%, weights, cutoffs, item→category moves), syllabus weight offers and their status
  (pending / accepted / ignored, with the syllabus version they came from), What-if predictions and added rows.
- Exact shapes are the builder's call, in `src/core/types.ts`, following existing patterns.

## 9. Sequence (one PR, one thing)

1. **Verify** — diagnostics "Grades check": for each course, counts and field presence only (grade rows, rows with
   weighted values, category rows, final grade released / hidden / error, grade item list with weights readable or
   not). Raymond runs it on his account and reports. Also find the myPurdue page with overall GPA, credits completed
   and per-course credit hours: Raymond names the page and exports it with Settings → developer tools → "Export page"
   (he may blank out his own numbers first; only the page structure is needed). Gate for the rules in 5.
2b. **myPurdue GPA read** (after 2): host permission, background read with the student's sign-in, parser with a
   fixture from that export, signed-out handling like the schedule's. Tests.
2. **Read & store** — keep the gradebook and final grade in the snapshot; `grades` store key + migration. Tests.
3. **Math** — `src/core/grades.ts`: course grade by source order, letters, semester/cumulative GPA, What-if
   projection, reverse. Pure functions, tests in `tests/core/grades.test.ts`.
4. **Grades tab** — tab, course list, credits setup, Edit/Reset, masking. i18n.
5. **Syllabus weights** — extraction from syllabus lines + confirm UI. Tests on real syllabus lines.
6. **What-if & reverse** — UI on top of 3.

Each PR: from latest `main`, `npm run compile` and `npm test` green, screenshots for UI. Raymond (the maintainer,
@Yokiwa) decided Claude merges each PR of this series itself once CI is green; never with red CI.

## 10. Calls made after the builder check (Claude's, Raymond can change)

- **If PR 1 comes back thin** (no weighted values, no final grade, no readable item weights): the series goes ahead
  with sources 4–6 (syllabus/typed weights, points, manual). Reading the Brightspace grades page (approach 3) only
  with Raymond's go-ahead. The PR 1 findings and the resulting rules are written into section 5 and reviewed by
  Raymond in the PR 2 description.
- **Which courses are "the semester"**: Brightspace courses that are shown (`isCourse`, not hidden) and whose term
  (`start`/`end`) includes today; if none does, the most recently started term. Gradescope-only courses are not listed
  (they have no gradebook here; Gradescope courses normally merge into the Brightspace course by code).
- **Remaining work for What-if and Reverse**: the course's ungraded Brightspace grade items when they can be read
  (PR 1); otherwise the course's unfinished DueBoard items, without ones whose title matches an already graded row.
  The student can remove a row or add one.
- **Manual % or released final grade**: a released final grade means the course is finished: it counts in GPA as is,
  and What-if is off for it ("Final grade posted"). A letter-only final grade uses that letter's grade points directly
  and shows no %. A Manual % with no weights known: What-if is off for that course with a one-line hint to add
  weights; with weights known, What-if uses them.

## 11. Left to the builder

Keyword lists, exact storage shapes, component split, wording of short copy within the i18n file, layout details
inside the sketches above, how the diagnostics check is laid out.
