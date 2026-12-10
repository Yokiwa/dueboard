import { describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor, act } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { renderIn } from './render';
import { GradesView } from '../../src/ui/views/GradesView';
import { loadStore, migrate } from '../../src/storage/store';
import type { CourseGradebook } from '../../src/core/grades';
import type { StoreShape } from '../../src/core/types';
import { NOW, course, dash } from './fixtures';

const cs = course('brightspace:1', 'CS 18000', { sources: { brightspace: '1' } });
const ma = course('brightspace:2', 'MA 26100', { sources: { brightspace: '2' } });
const d = dash({ courses: [cs, ma] });
const book: CourseGradebook = { rows: [{ id: 'a', name: 'HW 1', isCategory: false, earned: 18, possible: 20, weightedEarned: null, weightedPossible: null, weight: null }], final: null };

function store(grades?: unknown): StoreShape {
  const s = migrate({ grades });
  s.snapshots.brightspace = {
    syncedAt: 'x', items: [], links: [], partial: [],
    courses: ['1', '2'].map((ou) => ({ source: 'brightspace' as const, sourceCourseId: ou, name: ou, code: null, url: 'u', start: null, end: null })),
    gradebooks: { '1': book },
  };
  return s;
}
const setUp = { credits: { '1': 4, '2': 3 } };

describe('GradesView', () => {
  beforeEach(() => fakeBrowser.reset());

  it('hides every number until "Show grades", and again when the page is hidden', () => {
    renderIn('en', <GradesView dashboard={d} store={store(setUp)} now={NOW} />);
    expect(screen.getByTestId('percent-1').textContent).toBe('•••');
    expect(screen.getByTestId('letter-1').textContent).toBe('•••');
    expect(screen.getByTestId('semester-gpa').textContent).toBe('•••');
    expect(screen.getByText('Brightspace points')).toBeTruthy();
    expect(screen.getByText('No grades yet')).toBeTruthy();
    expect(screen.getByText('Estimate from Brightspace. Your official grade may differ.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Show grades' }));
    expect(screen.getByTestId('percent-1').textContent).toBe('90.0%');
    expect(screen.getByTestId('letter-1').textContent).toBe('A−');
    expect(screen.getByTestId('percent-2').textContent).toBe('—');
    expect(screen.getByTestId('semester-gpa').textContent).toBe('3.70');
    expect(screen.queryByTestId('cumulative-gpa')).toBeNull();

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    expect(screen.getByTestId('percent-1').textContent).toBe('•••');
  });

  it('asks for credits first (prefilled 3) and saves them with a past GPA', async () => {
    renderIn('en', <GradesView dashboard={d} store={store()} now={NOW} />);
    expect(screen.queryByTestId('semester-gpa')).toBeNull();
    const cs = screen.getByLabelText('Credits for CS 18000') as HTMLInputElement;
    expect(cs.value).toBe('3');
    fireEvent.change(cs, { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Past GPA'), { target: { value: '3.5' } });
    fireEvent.change(screen.getByLabelText('Credits completed'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect((await loadStore()).grades.credits).toEqual({ '1': 4, '2': 3 }));
    expect((await loadStore()).grades.prior).toMatchObject({ gpa: 3.5, credits: 30, from: 'typed' });
  });

  it('refuses credits out of range and a past GPA without credits', async () => {
    renderIn('en', <GradesView dashboard={d} store={store()} now={NOW} />);
    fireEvent.change(screen.getByLabelText('Credits for CS 18000'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Credits for CS 18000'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Past GPA'), { target: { value: '3.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect((await loadStore()).grades.credits).toEqual({});
  });

  it('Edit saves a manual % and weights; Reset goes back to automatic', async () => {
    const view = renderIn('en', <GradesView dashboard={d} store={store(setUp)} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show grades' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit MA 26100' }));
    fireEvent.change(screen.getByLabelText('Your grade (%)'), { target: { value: '84' } });
    fireEvent.change(screen.getByLabelText('Exams'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Homework'), { target: { value: '40' } });
    expect(screen.getByText('Total 100%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect((await loadStore()).grades.overrides['2']).toEqual({ percent: 84, weights: { exam: 60, homework: 40 } }));

    const saved = await loadStore();
    view.rerender(<GradesView dashboard={d} store={{ ...store(setUp), grades: saved.grades }} now={NOW} />);
    expect(screen.getByText('Your grade')).toBeTruthy();
    expect(screen.getByTestId('letter-2').textContent).toBe('B');
    fireEvent.click(screen.getByRole('button', { name: 'Edit MA 26100' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset to automatic' }));
    await waitFor(async () => expect((await loadStore()).grades.overrides['2']).toBeUndefined());
  });

  it('Edit saves letter cutoffs that change the letter', async () => {
    const view = renderIn('en', <GradesView dashboard={d} store={store(setUp)} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show grades' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit CS 18000' }));
    const aMinus = screen.getByLabelText('A−') as HTMLInputElement;
    expect(aMinus.value).toBe('');
    expect(aMinus.placeholder).toBe('90');
    fireEvent.change(aMinus, { target: { value: '91' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect((await loadStore()).grades.overrides['1']).toEqual({ cutoffs: { 'A-': 91 } }));
    const saved = await loadStore();
    view.rerender(<GradesView dashboard={d} store={{ ...store(setUp), grades: saved.grades }} now={NOW} />);
    expect(screen.getByTestId('letter-1').textContent).toBe('B+');
  });

  it('refuses letter cutoffs that do not go down from A+ to D−', async () => {
    renderIn('en', <GradesView dashboard={d} store={store(setUp)} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit CS 18000' }));
    fireEvent.change(screen.getByLabelText('A'), { target: { value: '85' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toBe('Each letter needs a lower cutoff than the one above it.');
    fireEvent.change(screen.getByLabelText('A'), { target: { value: '101' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect((await loadStore()).grades.overrides['1']).toBeUndefined();
  });

  it('keeps a typed grade when Show grades is pressed while Edit is open', async () => {
    const s = store({ ...setUp, overrides: { '1': { percent: 95 } } });
    renderIn('en', <GradesView dashboard={d} store={s} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit CS 18000' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show grades' }));
    expect((screen.getByLabelText('Your grade (%)') as HTMLInputElement).value).toBe('95');
    fireEvent.change(screen.getByLabelText('Exams'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect((await loadStore()).grades.overrides['1']).toEqual({ percent: 95, weights: { exam: 50 } }));
  });

  it('hides the typed grade in an open Edit form when grades are hidden', () => {
    const s = store({ ...setUp, overrides: { '1': { percent: 95 } } });
    renderIn('en', <GradesView dashboard={d} store={s} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show grades' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit CS 18000' }));
    expect((screen.getByLabelText('Your grade (%)') as HTMLInputElement).value).toBe('95');
    fireEvent.click(screen.getByRole('button', { name: 'Hide grades' }));
    expect(document.body.textContent).not.toContain('95');
    for (const input of document.querySelectorAll('input')) expect(input.value).not.toBe('95');
  });

  it('does not show the past GPA while grades are hidden, and keeps it when saved hidden', async () => {
    const prior = { gpa: 3.52, credits: 45, from: 'typed' as const, at: 'x' };
    const s = store({ credits: { '1': 4 }, prior });
    renderIn('en', <GradesView dashboard={d} store={s} now={NOW} />);
    const gpa = screen.getByLabelText('Past GPA') as HTMLInputElement;
    expect(gpa.value).toBe('');
    expect(gpa.placeholder).toBe('•••');
    fireEvent.change(screen.getByLabelText('Credits for MA 26100'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect((await loadStore()).grades.credits).toEqual({ '1': 4, '2': 3 }));
    expect((await loadStore()).grades.prior).toMatchObject({ gpa: 3.52, credits: 45 });
  });

  it('keeps Letter cutoffs open while the student clears what they typed', () => {
    renderIn('en', <GradesView dashboard={d} store={store(setUp)} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit CS 18000' }));
    const details = screen.getByText('Letter cutoffs (%)').closest('details')!;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    fireEvent.change(screen.getByLabelText('A−'), { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText('A−'), { target: { value: '' } });
    expect(details.open).toBe(true);
  });

  it('says so when no course has a grade yet', () => {
    const s = store(setUp);
    s.snapshots.brightspace!.gradebooks = {};
    renderIn('en', <GradesView dashboard={d} store={s} now={NOW} />);
    expect(screen.getByText(/Grades appear here once your instructors post them/)).toBeTruthy();
  });
});
