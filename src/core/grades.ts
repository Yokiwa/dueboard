import { normalizeTitle } from './courseCode';
import type { Item } from './types';

/**
 * Course grades, letters and GPA for the Grades tab. Pure functions on DueBoard's own types; every result is an
 * estimate, and missing inputs give null rather than a made-up number. See docs/superpowers/specs/2026-12-02-grades-gpa-design.md.
 */

export type Letter = 'A+' | 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'C-' | 'D+' | 'D' | 'D-' | 'F';
/** The lowest percent that earns each letter; F is everything below D-. */
export type Cutoffs = Partial<Record<Exclude<Letter, 'F'>, number>>;

export const DEFAULT_CUTOFFS: Required<Cutoffs> = {
  'A+': 97, A: 93, 'A-': 90, 'B+': 87, B: 83, 'B-': 80, 'C+': 77, C: 73, 'C-': 70, 'D+': 67, D: 63, 'D-': 60,
};

export const GRADE_POINTS: Record<Letter, number> = {
  'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0,
};

/** The letters that have a cutoff, highest first. */
export const LETTERS = Object.keys(DEFAULT_CUTOFFS) as Exclude<Letter, 'F'>[];

/** A letter as the student reads it: "A-" → "A−" (a real minus sign). */
export function displayLetter(l: Letter): string {
  return l.replace('-', '\u2212');
}

/** The letter for a percent; a course's own cutoffs replace the defaults letter by letter. */
export function letterFor(percent: number, cutoffs?: Cutoffs): Letter {
  for (const l of LETTERS) if (percent >= (cutoffs?.[l] ?? DEFAULT_CUTOFFS[l])) return l;
  return 'F';
}

/** "A-", " b+ " → the letter; anything else (a percent, "Pass") → null. */
export function parseLetter(shown: string): Letter | null {
  const s = shown.trim().toUpperCase();
  return s === 'F' || (LETTERS as string[]).includes(s) ? (s as Letter) : null;
}

export interface GpaInput {
  credits: number;
  letter: Letter | null;
}
export interface Gpa {
  gpa: number | null;
  credits: number;
  qualityPoints: number;
}

/** Credit-weighted GPA over courses that have a letter and credits above 0. */
export function semesterGpa(courses: GpaInput[]): Gpa {
  let credits = 0;
  let qualityPoints = 0;
  for (const c of courses) {
    if (c.letter === null || !(c.credits > 0)) continue;
    credits += c.credits;
    qualityPoints += c.credits * GRADE_POINTS[c.letter];
  }
  return { gpa: credits > 0 ? qualityPoints / credits : null, credits, qualityPoints };
}

/** The official prior GPA with this semester's estimate added; null without a prior GPA. */
export function cumulativeGpa(prior: { gpa: number; credits: number } | null, semester: Gpa): number | null {
  if (!prior) return null;
  const credits = prior.credits + semester.credits;
  if (!(credits > 0)) return null;
  return (prior.gpa * prior.credits + semester.qualityPoints) / credits;
}

/** One row of a course's gradebook, normalized from Brightspace. Category rows sit next to the items they sum up. */
export interface GradeRow {
  id: string;
  name: string;
  isCategory: boolean;
  earned: number | null;
  possible: number | null;
  /** Points after the gradebook's weighting, in percent of the course. */
  weightedEarned: number | null;
  weightedPossible: number | null;
  /** This item's own share of the course in percent, when Brightspace gives it. */
  weight: number | null;
}
export interface CourseGradebook {
  rows: GradeRow[];
  /** The final grade the instructor released, if any. */
  final: { percent: number | null; letter: Letter | null } | null;
}
/** What the student set for one course. Never overwritten by a sync. */
export interface CourseOverride {
  percent?: number;
  /** Category → percent of the course (typed, or accepted from the syllabus). */
  weights?: Record<string, number>;
  cutoffs?: Cutoffs;
  /** Row or item id → category, where the student moved it. */
  categoryOf?: Record<string, string>;
}
export type GradeSource = 'manual' | 'final' | 'weighted' | 'weights' | 'points' | 'none';
/** The current percent and how much of the course it covers, in the units remaining rows use. null: no What-if. */
export interface Standing {
  percent: number;
  done: number;
}
export interface CourseGrade {
  source: GradeSource;
  percent: number | null;
  letter: Letter | null;
  standing: Standing | null;
}

export const CATEGORIES = ['homework', 'quiz', 'exam', 'lab', 'project', 'participation', 'other'] as const;
const KEYWORDS: [string, RegExp][] = [
  ['exam', /\b(exam|midterm|final)s?\b/i],
  ['quiz', /\bquiz(zes)?\b/i],
  ['lab', /\blabs?\b/i],
  ['project', /\bprojects?\b/i],
  ['participation', /\b(participation|attendance|iclicker|reading)\b/i],
  ['homework', /\b(hw\s*\d*|homework|assignments?|problem\s+sets?|psets?|webassign|mylab)\b/i],
];

/** The category of a gradebook row or item by its name; where the student moved it wins. */
export function categoryFor(name: string, moved?: Record<string, string>, id?: string): string {
  if (id !== undefined && moved?.[id]) return moved[id]!;
  return KEYWORDS.find(([, re]) => re.test(name))?.[0] ?? 'other';
}

const NONE: CourseGrade = { source: 'none', percent: null, letter: null, standing: null };
const pos = (n: number | null): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const isGraded = (r: GradeRow) => !r.isCategory && pos(r.possible) && typeof r.earned === 'number';

/** Weighted average over categories that have grades, and how much of the course they cover so far. */
function byWeights(book: CourseGradebook | undefined, o: CourseOverride, remaining: Record<string, number>): Standing | null {
  const weights = o.weights ?? {};
  const cats = new Map<string, { earned: number; possible: number; graded: number }>();
  for (const r of book?.rows ?? []) {
    if (!isGraded(r)) continue;
    const c = categoryFor(r.name, o.categoryOf, r.id);
    if (!(weights[c]! > 0)) continue;
    const s = cats.get(c) ?? { earned: 0, possible: 0, graded: 0 };
    s.earned += r.earned!;
    s.possible += r.possible!;
    s.graded++;
    cats.set(c, s);
  }
  if (cats.size === 0) return null;
  let sum = 0;
  let wsum = 0;
  let done = 0;
  for (const [c, s] of cats) {
    const w = weights[c]!;
    sum += w * (s.earned / s.possible) * 100;
    wsum += w;
    done += (w * s.graded) / (s.graded + (remaining[c] ?? 0));
  }
  return { percent: sum / wsum, done };
}

/**
 * A course's current grade from the best source it has: the student's own %, a released final grade, Brightspace's
 * weighted values, category weights, plain points. `remainingByCategory` counts unfinished work per category, so
 * weights can say how much of the course is graded.
 */
export function courseGrade(book: CourseGradebook | undefined, o: CourseOverride | undefined, remainingByCategory: Record<string, number> = {}): CourseGrade {
  const graded = (percent: number, source: GradeSource, standing: Standing | null): CourseGrade => ({ source, percent, letter: letterFor(percent, o?.cutoffs), standing });
  if (typeof o?.percent === 'number') {
    const w = o.weights ? byWeights(book, o, remainingByCategory) : null;
    return graded(o.percent, 'manual', w ? { percent: o.percent, done: w.done } : null);
  }
  const final = book?.final;
  if (final && (final.percent !== null || final.letter !== null)) {
    return { source: 'final', percent: final.percent, letter: final.letter ?? letterFor(final.percent!, o?.cutoffs), standing: null };
  }
  const items = (book?.rows ?? []).filter((r) => !r.isCategory);
  const weighted = items.filter((r) => pos(r.weightedPossible) && typeof r.weightedEarned === 'number');
  if (weighted.length > 0) {
    const done = weighted.reduce((a, r) => a + r.weightedPossible!, 0);
    const percent = (weighted.reduce((a, r) => a + r.weightedEarned!, 0) / done) * 100;
    return graded(percent, 'weighted', { percent, done });
  }
  const w = o?.weights ? byWeights(book, o, remainingByCategory) : null;
  if (w) return graded(w.percent, 'weights', w);
  const points = items.filter(isGraded);
  if (points.length > 0) {
    const done = points.reduce((a, r) => a + r.possible!, 0);
    const percent = (points.reduce((a, r) => a + r.earned!, 0) / done) * 100;
    return graded(percent, 'points', { percent, done });
  }
  return NONE;
}

/** A piece of unfinished work in What-if: its share of the course (in the standing's units) and the predicted %. */
export interface Remaining {
  id: string;
  name: string;
  category: string;
  weight: number;
  predicted: number;
}
/** A row the student added (e.g. a final exam DueBoard does not know about); weight in percent of the course. */
export interface ExtraRow {
  id: string;
  name: string;
  category: string;
  weight?: number;
}
interface RowsInput {
  book: CourseGradebook | undefined;
  items: Item[];
  override?: CourseOverride;
  extra?: ExtraRow[];
}
interface Candidate {
  id: string;
  name: string;
  category: string;
  own: number | null;
}

const hasGrade = (r: GradeRow) => r.earned !== null || r.weightedEarned !== null;
/** Bonus and 0-point rows: worth nothing toward the course, so never unfinished work. */
const isZero = (r: GradeRow) => r.possible === 0 && (r.weightedPossible ?? 0) === 0 && !pos(r.weight);

/**
 * Unfinished work: the gradebook's own ungraded rows when it has any; otherwise the course's unfinished DueBoard items
 * that no graded row already covers (same title); plus rows the student added.
 */
function candidates({ book, items, override, extra = [] }: RowsInput): Candidate[] {
  const rows = (book?.rows ?? []).filter((r) => !r.isCategory);
  const open = rows.filter((r) => !hasGrade(r) && !isZero(r));
  const cat = (name: string, id: string) => categoryFor(name, override?.categoryOf, id);
  let out: Candidate[];
  if (open.length > 0) {
    out = open.map((r) => ({ id: r.id, name: r.name, category: cat(r.name, r.id), own: r.weight }));
  } else {
    const gradedTitles = new Set(rows.filter(hasGrade).map((r) => normalizeTitle(r.name)));
    out = items
      .filter((i) => !i.submitted && !i.doneByUser && !i.score && !gradedTitles.has(normalizeTitle(i.title)))
      .map((i) => ({ id: i.id, name: i.title, category: cat(i.title, i.id), own: null }));
  }
  return [...out, ...extra.map((e) => ({ id: e.id, name: e.name, category: e.category, own: e.weight ?? null }))];
}

/** How many pieces of unfinished work each category has, for courseGrade's weights. */
export function remainingByCategory(input: RowsInput): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of candidates(input)) counts[c.category] = (counts[c.category] ?? 0) + 1;
  return counts;
}

/** What-if rows for a course; empty when its grade has no standing (final grade posted, or a typed % without weights). */
export function remainingRows(input: RowsInput & { grade: CourseGrade; predictions?: Record<string, number> }): Remaining[] {
  const { book, override, grade, predictions = {} } = input;
  const standing = grade.standing;
  if (!standing) return [];
  const list = candidates(input);
  const graded = (book?.rows ?? []).filter(isGraded);
  let weightOf: (c: Candidate) => number;
  if (grade.source === 'points') {
    const avg = graded.reduce((a, r) => a + r.possible!, 0) / graded.length;
    weightOf = () => avg;
  } else if (override?.weights && (grade.source === 'weights' || grade.source === 'manual')) {
    const w = override.weights;
    const count = (c: string, rows: { category: string }[]) => rows.filter((r) => r.category === c).length;
    const gradedCats = graded.map((r) => ({ category: categoryFor(r.name, override.categoryOf, r.id) }));
    weightOf = (c) => {
      if (c.own !== null) return c.own;
      const n = count(c.category, gradedCats) + count(c.category, list);
      return (w[c.category] ?? 0) / n;
    };
  } else {
    const owned = list.reduce((a, c) => a + (c.own ?? 0), 0);
    const rest = list.filter((c) => c.own === null).length;
    const share = rest > 0 ? Math.max(0, 100 - standing.done - owned) / rest : 0;
    weightOf = (c) => c.own ?? share;
  }
  return list.map((c) => ({ id: c.id, name: c.name, category: c.category, weight: weightOf(c), predicted: predictions[c.id] ?? standing.percent }));
}

/** The course percent if the remaining rows get their predicted scores. */
export function project(standing: Standing, rows: Remaining[]): number {
  const total = standing.done + rows.reduce((a, r) => a + r.weight, 0);
  if (!(total > 0)) return standing.percent;
  return (standing.percent * standing.done + rows.reduce((a, r) => a + r.predicted * r.weight, 0)) / total;
}

export type Needed = { kind: 'needs'; percent: number } | { kind: 'secured' } | { kind: 'out_of_reach' };

/** The one average score on all remaining rows that reaches `targetPercent`. */
export function needed(standing: Standing, rows: Remaining[], targetPercent: number): Needed {
  const w = rows.reduce((a, r) => a + r.weight, 0);
  if (!(w > 0)) return standing.percent >= targetPercent ? { kind: 'secured' } : { kind: 'out_of_reach' };
  const x = (targetPercent * (standing.done + w) - standing.percent * standing.done) / w;
  if (x > 100) return { kind: 'out_of_reach' };
  if (x <= 0) return { kind: 'secured' };
  return { kind: 'needs', percent: x };
}
