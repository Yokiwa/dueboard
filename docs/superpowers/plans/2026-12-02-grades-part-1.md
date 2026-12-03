# Grades, part 1: verification check + grade math — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the diagnostics "Grades check" that tells us what Purdue's Brightspace returns (spec step 1), and the pure grade/GPA/What-if math (spec step 3) that the later UI uses.

**Architecture:** The check is a background function like `probe()`, wired through the existing message router, rendered on the diagnostics page; it reports counts and statuses only, never values. The math is one pure module `src/core/grades.ts` working on DueBoard's own normalized types (`CourseGradebook`), so it does not depend on raw Brightspace fields; part 2 maps the API into these types once the check has run.

**Tech Stack:** TypeScript, React 19, WXT, Vitest (happy-dom, TZ America/Indiana/Indianapolis), `tests/helpers/fakeFetch.ts`.

**Spec:** `docs/superpowers/specs/2026-12-02-grades-gpa-design.md`

**Not in this plan (part 2, written after Raymond runs the check):** storing the gradebook in the snapshot, the `grades` store key, the Grades tab, masking, myPurdue GPA read, syllabus weights, What-if UI.

## Global Constraints

- Code only in `src/`, tests in `tests/` mirroring `src/`; no `.ts/.tsx/.css` in the repository root.
- All user-facing text in `src/ui/i18n.tsx`.
- No new dependencies; do not change `package.json` version or `CHANGELOG.md`.
- Each PR starts from the latest `main` (branch `claude/serene-cori-i4bmwi`, recreated from `origin/main` after each merge); `npm run compile` and `npm test` green before pushing.
- Raymond (@Yokiwa) decided Claude merges each PR of this series itself once CI is green; never with red CI.
- The diagnostics check shows counts and HTTP statuses only: no grade values, no item names.
- Every grade and GPA is an estimate; the math never invents a number when inputs are missing (returns `null`, not `NaN`/`Infinity`).

## Review Focus

1. Extra credit / bonus rows (earned > possible, possible 0, null values): no division by zero, a percent above 100 is allowed and maps to A+.
2. Category rows in the gradebook next to their items: counted once, not twice, in the weighted sum.
3. No course with both a grade and credits > 0: semester GPA is `null`, not `NaN`; cumulative falls back to the prior GPA.
4. No remaining work (all graded): Reverse answers "secured" or "out of reach", never `Infinity`.
5. Weights that do not sum to 100, or a weighted category with no grades yet: current % renormalizes over graded categories; the ungraded category still counts as remaining work.

Each line has a test in Task 2, 3 or 4 (marked "Review Focus").

---

### Task 1: Diagnostics "Grades check" (PR 1)

**Files:**
- Create: `src/diagnostics/gradesCheck.ts`
- Modify: `src/connectors/brightspace/api.ts` (add `GradeObjectType?: number`, `WeightedNumerator?: number | null`, `WeightedDenominator?: number | null` to `GradeValue`)
- Modify: `src/entrypoints/background.ts:246` (handler `gradesCheck: () => gradesCheck()`)
- Modify: `src/entrypoints/diagnostics/main.tsx` (button "4. Check grades data", report list, "Copy report")
- Modify: `src/ui/i18n.tsx` (keys `diagnostics.grades.*`)
- Test: `tests/diagnostics/gradesCheck.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type Status = number | 'ok' | 'network' | 'not_json';           // 'ok' = 200 with JSON; number = HTTP status
  export interface CourseGradesCheck {
    code: string;                       // course code from enrollments (Code ?? Name), no other identifiers
    values: Status; rows: number; categoryRows: number; graded: number; weighted: number;
    final: Status; finalHasPoints: boolean; finalHasDisplayed: boolean;
    objects: Status; objectsWithWeight: number;
    categories: Status; setup: Status; gradingSystem: string | null; // 'Points' | 'Weighted' | 'Formula' from setup
  }
  export interface GradesCheckReport { checkedAt: string; le: string | null; courses: CourseGradesCheck[]; errors: string[] }
  export async function gradesCheck(fetchImpl?: typeof fetch): Promise<GradesCheckReport>;
  export function gradesReportText(r: GradesCheckReport): string; // one line per course, for "Copy report"
  ```
- Routes read per active course (`le` = LatestVersion of `le` from `/d2l/api/versions/`, `lp` likewise; courses = `myenrollments/?orgUnitTypeId=3` with `IsActive && CanAccess`):
  `…/le/{le}/{ou}/grades/values/myGradeValues/`, `…/le/{le}/{ou}/grades/final/values/myGradeValue`,
  `…/le/{le}/{ou}/grades/`, `…/le/{le}/{ou}/grades/categories/`, `…/le/{le}/{ou}/grades/setup/`.
- Counting rules: `categoryRows` = rows with `GradeObjectType === 9`; `graded` = non-category rows with `PointsNumerator` number or non-empty `DisplayedGrade`; `weighted` = non-category rows with numeric `WeightedDenominator > 0`; `objectsWithWeight` = objects with a numeric `Weight` field.

- [ ] **Step 1: Write the failing tests** in `tests/diagnostics/gradesCheck.test.ts` using `fakeFetch` and the versions fixture shape from `tests/diagnostics/probe.test.ts` (lp 1.47, le 1.80), one active course `{ Id: 101, Code: 'CS 18000' }`:
  - `counts rows, category rows, graded and weighted rows without reading values` — myGradeValues returns 4 rows: one `GradeObjectType: 9` with weighted values, two graded (`PointsNumerator: 8, PointsDenominator: 10, WeightedNumerator: 8, WeightedDenominator: 10`), one ungraded (`PointsNumerator: null, DisplayedGrade: null`). Expect `{ values: 'ok', rows: 4, categoryRows: 1, graded: 2, weighted: 2 }`.
  - `reports each route's status on its own` — final route 403, objects 200 with 3 objects of which 2 have `Weight`, categories 404, setup 200 `{ GradingSystem: 'Weighted' }`. Expect `final: 403, objects: 'ok', objectsWithWeight: 2, categories: 404, setup: 'ok', gradingSystem: 'Weighted'`.
  - `final grade: says which fields are present` — final 200 `{ PointsNumerator: null, DisplayedGrade: 'A-' }` → `finalHasPoints: false, finalHasDisplayed: true`.
  - `report text has no grade values or item names` — with the fixtures above, `gradesReportText(report)` contains none of `'8 / 10'`, `'8/10'`, `'A-'`, or any `GradeObjectName` from the fixtures, and does contain `'CS 18000'` and `'403'`.
  - `signed out: versions or enrollments failing gives an error line and no courses` — enrollments 403 → `courses: []`, `errors.length === 1`.

- [ ] **Step 2: Run** `npx vitest run tests/diagnostics/gradesCheck.test.ts` — expected FAIL (module not found).

- [ ] **Step 3: Implement `gradesCheck` and `gradesReportText`** in `src/diagnostics/gradesCheck.ts`. Use `fetchImpl(url, { credentials: 'include' })` directly (not `getJson`, so a 403 becomes a status instead of a throw); 200 + JSON → `'ok'`, 200 + non-JSON → `'not_json'`, thrown fetch → `'network'`. Courses in parallel through `createLimiter(4)` from `src/connectors/limit.ts`. Add the three optional fields to `GradeValue` in `api.ts`.

- [ ] **Step 4: Run** `npx vitest run tests/diagnostics/gradesCheck.test.ts` — expected PASS.

- [ ] **Step 5: Wire it.** Add `gradesCheck: () => gradesCheck()` next to `probe` in `src/entrypoints/background.ts`. On the diagnostics page add button `4. Check grades data` (sends `{ type: 'gradesCheck' }`), render one `<li>` per course from the report, and a `Copy report` button that writes `gradesReportText(report)` to the clipboard. New strings in `i18n.tsx` under `diagnostics.grades.*` (button labels, a one-line note: "Shows only counts and statuses, never your grades.").

- [ ] **Step 6: Verify** `npm run compile` and `npm test` — both pass; `npm run build` succeeds.

- [ ] **Step 7: Commit, push, open PR, merge when CI is green**

```bash
git add src/diagnostics/gradesCheck.ts src/connectors/brightspace/api.ts src/entrypoints/background.ts src/entrypoints/diagnostics/main.tsx src/ui/i18n.tsx tests/diagnostics/gradesCheck.test.ts
git commit -m "Add a diagnostics check of which Brightspace grade data a student can read"
```
PR body (template headings) asks Raymond to: build or install the zip, sign in to Brightspace, open Settings → diagnostics → "4. Check grades data" → "Copy report", paste it in chat; and to name the myPurdue page showing overall GPA and credits and send it via Settings → developer tools → "Export page" (own numbers may be blanked). Hand Raymond a zip built from the merged `main` (AGENTS.md §5).

---

### Task 2: Letters, grade points, semester and cumulative GPA (PR 2 starts here; Tasks 2–4 are one PR)

**Files:**
- Create: `src/core/grades.ts`
- Test: `tests/core/grades.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Letter = 'A+' | 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'C-' | 'D+' | 'D' | 'D-' | 'F';
  export type Cutoffs = Partial<Record<Exclude<Letter, 'F'>, number>>; // min percent per letter
  export const DEFAULT_CUTOFFS: Required<Cutoffs>;   // A+ 97, A 93, A- 90, B+ 87, B 83, B- 80, C+ 77, C 73, C- 70, D+ 67, D 63, D- 60
  export const GRADE_POINTS: Record<Letter, number>; // A+ 4.0, A 4.0, A- 3.7, B+ 3.3, B 3.0, B- 2.7, C+ 2.3, C 2.0, C- 1.7, D+ 1.3, D 1.0, D- 0.7, F 0
  export function letterFor(percent: number, cutoffs?: Cutoffs): Letter; // per-course cutoffs override defaults letter by letter
  export function parseLetter(shown: string): Letter | null;             // "A-", "a-", " B+ " → Letter; else null
  export interface GpaInput { credits: number; letter: Letter | null }
  export interface Gpa { gpa: number | null; credits: number; qualityPoints: number }
  export function semesterGpa(courses: GpaInput[]): Gpa;  // only letter !== null && credits > 0
  export function cumulativeGpa(prior: { gpa: number; credits: number } | null, semester: Gpa): number | null;
  ```

- [ ] **Step 1: Write the failing tests** (`describe('letters and GPA')`):
  - `letterFor uses the default cutoffs at their boundaries`: `letterFor(97)` → `'A+'`, `96.99` → `'A'`, `90` → `'A-'`, `89.99` → `'B+'`, `60` → `'D-'`, `59.99` → `'F'`.
  - `letterFor with a course's own cutoffs`: `letterFor(91, { A: 91 })` → `'A'`; other letters keep defaults (`letterFor(88, { A: 91 })` → `'B+'`).
  - Review Focus 1: `letterFor(104)` → `'A+'`.
  - `parseLetter`: `'A-'`→`'A-'`, `' b+ '`→`'B+'`, `'Pass'`→`null`, `'93%'`→`null`.
  - `semesterGpa weights by credits`: `[{credits:4,letter:'A'},{credits:3,letter:'B'},{credits:1,letter:'A-'}]` → `gpa` ≈ `(16+9+3.7)/8` = `3.5875` (`toBeCloseTo(3.5875, 4)`), `credits: 8`.
  - Review Focus 3: `semesterGpa` skips `credits: 0` and `letter: null`; all skipped → `{ gpa: null, credits: 0, qualityPoints: 0 }`.
  - `cumulativeGpa`: prior `{gpa: 3.4, credits: 60}` + semester `{gpa: 3.5875, credits: 8, qualityPoints: 28.7}` → `(204 + 28.7)/68` (`toBeCloseTo(3.4221, 4)`); prior `null` → `null`; semester with 0 credits → `3.4`.

- [ ] **Step 2: Run** `npx vitest run tests/core/grades.test.ts` — expected FAIL.
- [ ] **Step 3: Implement** the exports above in `src/core/grades.ts` (pure; no browser imports).
- [ ] **Step 4: Run** the same command — expected PASS.
- [ ] **Step 5: Commit** `git add src/core/grades.ts tests/core/grades.test.ts && git commit -m "Add letter grades and GPA math"`

---

### Task 3: A course's current grade, by source order

**Files:**
- Modify: `src/core/grades.ts`
- Test: `tests/core/grades.test.ts`

**Interfaces:**
- Consumes: Task 2 (`letterFor`, `parseLetter`, `Letter`, `Cutoffs`).
- Produces:
  ```ts
  export interface GradeRow {
    id: string; name: string; isCategory: boolean;
    earned: number | null; possible: number | null;                 // points
    weightedEarned: number | null; weightedPossible: number | null; // course percent units (Σ over a course ≤ 100)
    weight: number | null;                                          // this item's own course weight in percent, when Brightspace gives it
  }
  export interface CourseGradebook { rows: GradeRow[]; final: { percent: number | null; letter: Letter | null } | null }
  export interface CourseOverride {
    percent?: number;                          // Manual
    weights?: Record<string, number>;          // category → percent of course (typed or accepted from syllabus)
    cutoffs?: Cutoffs;
    categoryOf?: Record<string, string>;       // row id or item id → category, the student's moves
  }
  export type GradeSource = 'manual' | 'final' | 'weighted' | 'weights' | 'points' | 'none';
  /** How much of the course is graded so far, in the same units remaining rows use; null = What-if off. */
  export interface Standing { percent: number; done: number }
  export interface CourseGrade { source: GradeSource; percent: number | null; letter: Letter | null; standing: Standing | null }
  export const CATEGORIES: readonly string[]; // 'homework','quiz','exam','lab','project','participation','other'
  export function categoryFor(name: string, moved?: Record<string, string>, id?: string): string;
  export function courseGrade(book: CourseGradebook | undefined, o: CourseOverride | undefined, remainingByCategory?: Record<string, number>): CourseGrade;
  ```
- Rules (from spec §5 and §10; first that applies wins):
  1. `o.percent` set → `manual`; `standing` from rule 4's `done` when `o.weights` given, else `null`.
  2. `book.final` with `percent` or `letter` → `final`; `letter` = `final.letter ?? letterFor(final.percent)`; `standing: null`.
  3. Any non-category row with `weightedPossible > 0` → `weighted`: percent = Σ weightedEarned / Σ weightedPossible × 100 over non-category rows; `standing.done` = Σ weightedPossible.
  4. `o.weights` with at least one category that has a graded row → `weights`: per category avg = Σearned/Σpossible over graded rows (rows with `possible > 0`); percent = Σ w_c·avg_c / Σ w_c over categories with grades; `standing.done` = Σ over categories of w_c × graded_c / (graded_c + remainingByCategory[c] ?? 0).
  5. Any row with `possible > 0` and `earned !== null` → `points`: percent = Σ earned / Σ possible × 100; `standing.done` = Σ possible.
  6. Else `none`, all `null`.
  `letter` = `letterFor(percent, o?.cutoffs)` whenever percent is a number (rule 2 as stated).
- Keyword list for `categoryFor` (builder may extend): homework ← `hw|homework|assignment|problem set|pset|webassign|mylab`; quiz ← `quiz`; exam ← `exam|midterm|final`; lab ← `lab`; project ← `project`; participation ← `participation|attendance|iclicker|reading`; else `other`. A `moved` entry for the id wins.

- [ ] **Step 1: Write the failing tests** (`describe('courseGrade')`), with a helper `row(p: Partial<GradeRow>)` defaulting to an ungraded non-category row:
  - `manual percent wins over everything`: `o.percent = 88` with a final grade present → `{ source: 'manual', percent: 88, letter: 'B+' }`, `standing: null`.
  - `released final grade, letter only`: `final: { percent: null, letter: 'A-' }` → `{ source: 'final', percent: null, letter: 'A-', standing: null }`.
  - `weighted: sums weighted values over items` — rows (8/10 → w 8/10), (18/20 → w 27/30) → percent `35/40×100 = 87.5`, `standing.done: 40`.
  - Review Focus 2: `weighted: a category row is not counted again` — add `row({ isCategory: true, weightedEarned: 35, weightedPossible: 40 })` → still `87.5`, `done: 40`.
  - Review Focus 5: `weights: renormalizes over graded categories and counts ungraded ones as remaining` — weights `{ homework: 20, exam: 80 }`, homework rows 9/10 and 8/10, no exam grades, `remainingByCategory { homework: 2, exam: 2 }` → `percent: 85`, `standing.done` = `20 × 2/4 = 10`.
  - `weights: categoryFor sends "Midterm 1" to exam and a moved row where the student put it`.
  - `points: plain average` — 45/50 and 15/20 → `percent ≈ 85.714`, `done: 70`.
  - Review Focus 1: `bonus and zero-possible rows don't break points` — rows 12/10 and 0/0 → `percent: 120`, `letter: 'A+'`, no `NaN`.
  - `no grades → none`: empty rows, no final → `{ source: 'none', percent: null, letter: null, standing: null }`.

- [ ] **Step 2: Run** `npx vitest run tests/core/grades.test.ts` — expected FAIL on the new tests.
- [ ] **Step 3: Implement** `categoryFor` and `courseGrade` in `src/core/grades.ts` following the rules above.
- [ ] **Step 4: Run** the same command — expected PASS.
- [ ] **Step 5: Commit** `git commit -am "Compute a course's current grade from the best available source"`

---

### Task 4: What-if rows, projection and Reverse

**Files:**
- Modify: `src/core/grades.ts`
- Test: `tests/core/grades.test.ts`

**Interfaces:**
- Consumes: Task 3 (`CourseGradebook`, `CourseOverride`, `CourseGrade`, `Standing`, `categoryFor`); `Item` from `src/core/types.ts`; `normalizeTitle` from `src/core/courseCode.ts`.
- Produces:
  ```ts
  export interface Remaining { id: string; name: string; category: string; weight: number; predicted: number }
  export interface ExtraRow { id: string; name: string; category: string; weight?: number } // added by the student
  export function remainingRows(args: {
    book: CourseGradebook | undefined; items: Item[]; grade: CourseGrade; override?: CourseOverride; extra?: ExtraRow[];
    predictions?: Record<string, number>;
  }): Remaining[];
  export function project(standing: Standing, rows: Remaining[]): number;
  export type Needed = { kind: 'needs'; percent: number } | { kind: 'secured' } | { kind: 'out_of_reach' };
  export function needed(standing: Standing, rows: Remaining[], targetPercent: number): Needed;
  ```
- Rules:
  - `grade.standing === null` → `remainingRows` returns `[]` (What-if off).
  - Candidate rows: the book's ungraded non-category rows (`earned === null && weightedEarned === null`) when the book has any; otherwise the course's `items` with `!submitted && !doneByUser && !score`, minus items whose `normalizeTitle(title)` equals a graded row's `normalizeTitle(name)`; plus `extra`.
  - Weight of a row (units of `standing.done`): its own `weight` (book) or `ExtraRow.weight` if given; else, for `weights` source, `w_c / (graded_c + remaining_c)`; else for `weighted` source with no per-item weight, `(100 − standing.done) / count(rows without own weight)`; else for `points`, the average `possible` of graded rows.
  - `predicted` = `predictions[id] ?? grade.percent`.
  - `project` = `(standing.percent × done + Σ predicted × weight) / (done + Σ weight)`; when `done + Σ weight === 0` returns `standing.percent`.
  - `needed`: `W = Σ weight`; `W === 0` → `secured` if `standing.percent ≥ target` else `out_of_reach`; else `x = (target × (done + W) − standing.percent × done) / W`; `x > 100` → `out_of_reach`; `x ≤ 0` → `secured`; else `{ kind: 'needs', percent: x }`.

- [ ] **Step 1: Write the failing tests** (`describe('What-if')`):
  - `predictions equal to the current average leave the grade unchanged` — weights source from Task 3's Review Focus 5 case; `project(standing, rows)` `toBeCloseTo(85)`.
  - `one lower exam lowers the projection` — weighted standing `{ percent: 90, done: 60 }`, one row weight 40 predicted 70 → `82`.
  - `unfinished DueBoard items become rows, minus ones already graded by title` — items "Exam 2" (pending) and "Lab 3" (pending, title matches graded row "Lab 3") → only "Exam 2", category `'exam'`.
  - `final grade or manual-without-weights: no rows` → `[]`.
  - `needed: reachable` — standing `{ percent: 88, done: 70 }`, one row weight 30, target 90 → `{ kind: 'needs' }` with `percent` `toBeCloseTo(94.67, 2)`.
  - `needed: above 100 is out of reach` — same standing and row, target 93 (x ≈ 104.67) → `{ kind: 'out_of_reach' }`.
  - `needed: secured` — standing `{ percent: 99, done: 90 }`, row weight 10, target 90 → `secured`.
  - Review Focus 4: `needed with nothing remaining` — `rows: []`, standing percent 91, target 93 → `out_of_reach`; target 90 → `secured`.
  - `an added row with its own weight counts` — `extra: [{ id: 'x', name: 'Final exam', category: 'exam', weight: 25 }]` appears with weight 25.

- [ ] **Step 2: Run** `npx vitest run tests/core/grades.test.ts` — expected FAIL on the new tests.
- [ ] **Step 3: Implement** `remainingRows`, `project`, `needed` per the rules.
- [ ] **Step 4: Run** `npx vitest run tests/core/grades.test.ts` — expected PASS; then `npm run compile` and `npm test` — all pass.
- [ ] **Step 5: Commit, push, PR, merge when CI is green**

```bash
git commit -am "Add What-if projection and the score needed for a target grade"
```
PR (template headings, type "New feature") titled "Add grade and GPA math for the Grades tab"; no UI, so no screenshots; say it is used by part 2.
