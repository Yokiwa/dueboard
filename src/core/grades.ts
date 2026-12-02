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

const LETTERS = Object.keys(DEFAULT_CUTOFFS) as Exclude<Letter, 'F'>[];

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
