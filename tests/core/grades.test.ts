import { describe, it, expect } from 'vitest';
import { categoryFor, courseGrade, needed, project, remainingByCategory, remainingRows, cumulativeGpa, letterFor, parseLetter, displayLetter, semesterGpa, type CourseGradebook, type GradeRow } from '../../src/core/grades';
import type { Item } from '../../src/core/types';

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

const item = (id: string, title: string, p: Partial<Item> = {}): Item => ({
  id, courseId: 'c', title, type: 'assignment', dueAt: null, url: '', sources: ['brightspace'], sourceKeys: [id], submitted: false, doneByUser: false, ...p,
});

describe('What-if', () => {
  const hwBook = () => book([row({ name: 'Homework 1', earned: 9, possible: 10 }), row({ name: 'Homework 2', earned: 8, possible: 10 })]);
  const hwItems = [item('h3', 'Homework 3'), item('h4', 'Homework 4'), item('e1', 'Exam 1'), item('e2', 'Exam 2')];
  const weights = { weights: { homework: 20, exam: 80 } };

  it('predictions equal to the current average leave the grade unchanged', () => {
    const counts = remainingByCategory({ book: hwBook(), items: hwItems, override: weights });
    expect(counts).toEqual({ homework: 2, exam: 2 });
    const grade = courseGrade(hwBook(), weights, counts);
    const rows = remainingRows({ book: hwBook(), items: hwItems, grade, override: weights });
    expect(rows.map((r) => r.weight)).toEqual([5, 5, 40, 40]);
    expect(project(grade.standing!, rows)).toBeCloseTo(85, 6);
  });

  it('one lower exam lowers the projection', () => {
    expect(project({ percent: 90, done: 60 }, [{ id: 'x', name: 'Exam 2', category: 'exam', weight: 40, predicted: 70 }])).toBeCloseTo(82, 6);
  });

  it('a prediction the student typed replaces the prefilled current percent', () => {
    const grade = courseGrade(hwBook(), weights, { homework: 2, exam: 2 });
    const rows = remainingRows({ book: hwBook(), items: hwItems, grade, override: weights, predictions: { e1: 60 } });
    expect(rows.find((r) => r.id === 'e1')!.predicted).toBe(60);
    expect(rows.find((r) => r.id === 'e2')!.predicted).toBeCloseTo(85, 6);
  });

  it('unfinished DueBoard items become rows, minus ones already graded by title', () => {
    const b = book([row({ name: 'Lab 3', earned: 9, possible: 10 })]);
    const items = [item('a', 'Exam 2'), item('b', 'Lab 3'), item('c', 'Quiz 1', { submitted: true }), item('d', 'Quiz 2', { score: { text: '9/10', from: 'Gradescope' } })];
    const rows = remainingRows({ book: b, items, grade: courseGrade(b, undefined) });
    expect(rows.map((r) => [r.name, r.category])).toEqual([['Exam 2', 'exam']]);
  });

  it("the gradebook's own ungraded rows are used when it has them", () => {
    const b = book([row({ name: 'Quiz 1', earned: 9, possible: 10, weightedEarned: 9, weightedPossible: 10 }), row({ id: 'g2', name: 'Final Exam', weight: 30 })]);
    const rows = remainingRows({ book: b, items: [item('a', 'Homework 9')], grade: courseGrade(b, undefined) });
    expect(rows).toEqual([{ id: 'g2', name: 'Final Exam', category: 'exam', weight: 30, predicted: 90 }]);
  });

  it('an ungraded bonus or 0-point row is not unfinished work', () => {
    const b = book([
      row({ name: 'Quiz 1', earned: 9, possible: 10, weightedEarned: 9, weightedPossible: 10 }),
      row({ id: 'bonus', name: 'Extra credit', possible: 0, weightedPossible: 0 }),
      row({ id: 'g2', name: 'Final Exam', weight: 30 }),
    ]);
    const rows = remainingRows({ book: b, items: [], grade: courseGrade(b, undefined) });
    expect(rows.map((r) => r.id)).toEqual(['g2']);
  });

  it('weighted with no per-item weights: the rest of the course is shared equally', () => {
    const b = book([row({ name: 'Quiz 1', earned: 9, possible: 10, weightedEarned: 9, weightedPossible: 10 })]);
    const rows = remainingRows({ book: b, items: [item('a', 'Exam 1'), item('b', 'Exam 2')], grade: courseGrade(b, undefined) });
    expect(rows.map((r) => r.weight)).toEqual([45, 45]);
  });

  it('points: a remaining row weighs the average possible of graded rows', () => {
    const b = book([row({ earned: 45, possible: 50 }), row({ earned: 15, possible: 20 })]);
    const rows = remainingRows({ book: b, items: [item('a', 'Exam 1')], grade: courseGrade(b, undefined) });
    expect(rows[0]!.weight).toBe(35);
  });

  it('final grade or manual-without-weights: no rows', () => {
    const fin = book([], { percent: null, letter: 'A' });
    expect(remainingRows({ book: fin, items: hwItems, grade: courseGrade(fin, undefined) })).toEqual([]);
    const manual = { percent: 90 };
    expect(remainingRows({ book: hwBook(), items: hwItems, grade: courseGrade(hwBook(), manual), override: manual })).toEqual([]);
  });

  it('an added row with its own weight counts', () => {
    const b = book([row({ name: 'Quiz 1', earned: 9, possible: 10, weightedEarned: 9, weightedPossible: 10 })]);
    const rows = remainingRows({ book: b, items: [], grade: courseGrade(b, undefined), extra: [{ id: 'x', name: 'Final exam', category: 'exam', weight: 25 }] });
    expect(rows).toEqual([{ id: 'x', name: 'Final exam', category: 'exam', weight: 25, predicted: 90 }]);
  });

  it('needed: reachable', () => {
    const r = needed({ percent: 88, done: 70 }, [{ id: 'x', name: 'Final', category: 'exam', weight: 30, predicted: 88 }], 90);
    expect(r.kind).toBe('needs');
    expect(r.kind === 'needs' && r.percent).toBeCloseTo(94.67, 2);
  });

  it('needed: above 100 is out of reach', () => {
    expect(needed({ percent: 88, done: 70 }, [{ id: 'x', name: 'Final', category: 'exam', weight: 30, predicted: 88 }], 93)).toEqual({ kind: 'out_of_reach' });
  });

  it('needed: secured', () => {
    // 95% done at 99% → 94.05 points banked; the last 5% can be zeroed and the course still ends at 94.05 ≥ 90.
    expect(needed({ percent: 99, done: 95 }, [{ id: 'x', name: 'Final', category: 'exam', weight: 5, predicted: 99 }], 90)).toEqual({ kind: 'secured' });
  });

  it('Review Focus 4: needed with nothing remaining', () => {
    expect(needed({ percent: 91, done: 100 }, [], 93)).toEqual({ kind: 'out_of_reach' });
    expect(needed({ percent: 91, done: 100 }, [], 90)).toEqual({ kind: 'secured' });
    expect(project({ percent: 91, done: 0 }, [])).toBe(91);
  });
});

describe('displayLetter', () => {
  it('shows minus letters with a real minus sign', () => {
    expect(displayLetter('B-')).toBe('B−');
    expect(displayLetter('A+')).toBe('A+');
    expect(displayLetter('F')).toBe('F');
  });
});
