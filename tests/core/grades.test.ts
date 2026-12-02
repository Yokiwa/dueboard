import { describe, it, expect } from 'vitest';
import { cumulativeGpa, letterFor, parseLetter, semesterGpa } from '../../src/core/grades';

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
