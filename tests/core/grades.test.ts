import { describe, it, expect } from 'vitest';
import { categoryFor, courseGrade, cumulativeGpa, letterFor, parseLetter, semesterGpa, type CourseGradebook, type GradeRow } from '../../src/core/grades';

describe('letters and GPA', () => {
  it('letterFor uses the default cutoffs at their boundaries', () => {
    expect(letterFor(97)).toBe('A+');
    expect(letterFor(96.99)).toBe('A');
    expect(letterFor(90)).toBe('A-');
    expect(letterFor(89.99)).toBe('B+');
    expect(letterFor(60)).toBe('D-');
    expect(letterFor(59.99)).toBe('F');
  });

  it("letterFor with a course's own cutoffs", () => {
    expect(letterFor(91, { A: 91 })).toBe('A');
    expect(letterFor(88, { A: 91 })).toBe('B+');
  });

  it('Review Focus 1: a percent above 100 is an A+', () => {
    expect(letterFor(104)).toBe('A+');
  });

  it('parseLetter reads a shown letter grade', () => {
    expect(parseLetter('A-')).toBe('A-');
    expect(parseLetter(' b+ ')).toBe('B+');
    expect(parseLetter('Pass')).toBeNull();
    expect(parseLetter('93%')).toBeNull();
  });

  it('semesterGpa weights by credits', () => {
    const g = semesterGpa([
      { credits: 4, letter: 'A' },
      { credits: 3, letter: 'B' },
      { credits: 1, letter: 'A-' },
    ]);
    expect(g.gpa).toBeCloseTo(3.5875, 4);
    expect(g.credits).toBe(8);
    expect(g.qualityPoints).toBeCloseTo(28.7, 6);
  });

  it('Review Focus 3: courses without a grade or credits are left out; none left gives no GPA', () => {
    expect(semesterGpa([{ credits: 3, letter: 'A' }, { credits: 0, letter: 'F' }, { credits: 4, letter: null }])).toEqual({ gpa: 4, credits: 3, qualityPoints: 12 });
    expect(semesterGpa([{ credits: 0, letter: 'A' }, { credits: 3, letter: null }])).toEqual({ gpa: null, credits: 0, qualityPoints: 0 });
  });

  it('cumulativeGpa adds the semester to the official prior GPA', () => {
    const sem = { gpa: 3.5875, credits: 8, qualityPoints: 28.7 };
    expect(cumulativeGpa({ gpa: 3.4, credits: 60 }, sem)).toBeCloseTo(3.4221, 4);
    expect(cumulativeGpa(null, sem)).toBeNull();
    expect(cumulativeGpa({ gpa: 3.4, credits: 60 }, { gpa: null, credits: 0, qualityPoints: 0 })).toBe(3.4);
  });
});

let n = 0;
const row = (p: Partial<GradeRow> = {}): GradeRow => ({
  id: `r${n++}`, name: 'Item', isCategory: false, earned: null, possible: null, weightedEarned: null, weightedPossible: null, weight: null, ...p,
});
const book = (rows: GradeRow[], final: CourseGradebook['final'] = null): CourseGradebook => ({ rows, final });

describe('courseGrade', () => {
  it('manual percent wins over everything', () => {
    const g = courseGrade(book([row({ earned: 5, possible: 10 })], { percent: 99, letter: null }), { percent: 88 });
    expect(g).toEqual({ source: 'manual', percent: 88, letter: 'B+', standing: null });
  });

  it('released final grade, letter only', () => {
    expect(courseGrade(book([], { percent: null, letter: 'A-' }), undefined)).toEqual({ source: 'final', percent: null, letter: 'A-', standing: null });
  });

  it('released final grade with a percent uses the course cutoffs', () => {
    expect(courseGrade(book([], { percent: 91, letter: null }), { cutoffs: { A: 91 } })).toMatchObject({ source: 'final', percent: 91, letter: 'A' });
  });

  const weightedRows = () => [
    row({ earned: 8, possible: 10, weightedEarned: 8, weightedPossible: 10 }),
    row({ earned: 18, possible: 20, weightedEarned: 27, weightedPossible: 30 }),
  ];

  it('weighted: sums weighted values over items', () => {
    const g = courseGrade(book(weightedRows()), undefined);
    expect(g.source).toBe('weighted');
    expect(g.percent).toBeCloseTo(87.5, 6);
    expect(g.standing).toEqual({ percent: 87.5, done: 40 });
  });

  it('Review Focus 2: weighted: a category row is not counted again', () => {
    const g = courseGrade(book([...weightedRows(), row({ isCategory: true, weightedEarned: 35, weightedPossible: 40 })]), undefined);
    expect(g.percent).toBeCloseTo(87.5, 6);
    expect(g.standing?.done).toBe(40);
  });

  it('Review Focus 5: weights: renormalizes over graded categories and counts ungraded ones as remaining', () => {
    const rows = [row({ name: 'Homework 1', earned: 9, possible: 10 }), row({ name: 'Homework 2', earned: 8, possible: 10 })];
    const g = courseGrade(book(rows), { weights: { homework: 20, exam: 80 } }, { homework: 2, exam: 2 });
    expect(g.source).toBe('weights');
    expect(g.percent).toBeCloseTo(85, 6);
    expect(g.standing?.done).toBeCloseTo(10, 6);
  });

  it('weights: categoryFor sends "Midterm 1" to exam and a moved row where the student put it', () => {
    expect(categoryFor('Midterm 1')).toBe('exam');
    expect(categoryFor('WebAssign 14.3')).toBe('homework');
    expect(categoryFor('Lab 3')).toBe('lab');
    expect(categoryFor('Weekly reflection')).toBe('other');
    expect(categoryFor('Midterm 1', { r9: 'project' }, 'r9')).toBe('project');
  });

  it('manual percent with known weights keeps a standing for What-if', () => {
    const rows = [row({ name: 'Homework 1', earned: 9, possible: 10 })];
    const g = courseGrade(book(rows), { percent: 90, weights: { homework: 50, exam: 50 } }, { homework: 1, exam: 1 });
    expect(g.source).toBe('manual');
    expect(g.standing).toEqual({ percent: 90, done: 25 });
  });

  it('points: plain average', () => {
    const g = courseGrade(book([row({ earned: 45, possible: 50 }), row({ earned: 15, possible: 20 })]), undefined);
    expect(g.source).toBe('points');
    expect(g.percent).toBeCloseTo(85.714, 3);
    expect(g.standing?.done).toBe(70);
  });

  it("Review Focus 1: bonus and zero-possible rows don't break points", () => {
    const g = courseGrade(book([row({ earned: 12, possible: 10 }), row({ earned: 0, possible: 0 })]), undefined);
    expect(g.percent).toBe(120);
    expect(g.letter).toBe('A+');
  });

  it('no grades → none', () => {
    expect(courseGrade(book([row()]), undefined)).toEqual({ source: 'none', percent: null, letter: null, standing: null });
    expect(courseGrade(undefined, undefined)).toEqual({ source: 'none', percent: null, letter: null, standing: null });
  });
});
