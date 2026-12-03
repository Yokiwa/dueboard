import { it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { buildDashboard } from '../../src/core/dashboard';
import { CourseDetail } from '../../src/ui/views/CourseDetail';
import { DoneToastProvider } from '../../src/ui/components/DoneToast';
import { renderIn } from './render';
import type { CompletionRecord, RawItem, UserState } from '../../src/core/types';

const now = new Date('2026-12-02T18:40:00-05:00');
const user: UserState = { done: {}, notDone: {}, colors: {}, hidden: {}, shown: {}, merges: {}, syllabusHidden: {} };

function detail(source: 'brightspace' | 'pearson', score: CompletionRecord['score'], overrides: Partial<UserState> = {}) {
  const physics = source === 'brightspace';
  const title = physics ? 'PHYS 172H - HW15' : 'Lesson 30-Section 17.5 - Divergence and Curls';
  const item: RawItem = { source, sourceCourseId: '42', sourceItemId: physics ? 'event:15' : '729259670', title,
    type: physics ? 'event' : 'assignment', dueAt: new Date(now.getTime() - 86400_000).toISOString(), url: 'https://example.com/homework', submitted: false };
  const key = `${source}:${item.sourceItemId}`;
  const dashboard = buildDashboard({
    snapshots: { [source]: { syncedAt: now.toISOString(), courses: [{ source, sourceCourseId: '42', name: physics ? 'Physics' : 'Math', code: physics ? 'PHYS 17200' : 'MA 26100', url: 'https://example.com/course' }], items: [item], links: [], partial: [] } },
    completion: { [key]: { state: 'done', by: 'score', source: score?.from, score, checkedAt: now.toISOString() } },
    manualItems: [], manualLinks: [], userState: { ...user, ...overrides },
  }, now, { includeHidden: true });
  renderIn('en', <DoneToastProvider><CourseDetail course={dashboard.courses[0]!} items={dashboard.items} links={[]} now={now} onClose={() => {}} /></DoneToastProvider>);
  return { title, key };
}

it('shows a cached Physics grade beside Overdue without checking the homework', () => {
  const { title } = detail('brightspace', { text: '19.4/50', earned: 19.4, possible: 50, from: 'WileyPLUS' });
  expect((screen.getByRole('checkbox', { name: `Mark done: ${title}` }) as HTMLInputElement).checked).toBe(false);
  expect(screen.getByText('Overdue · 19.4/50').title).toBe('Score from WileyPLUS');
});

it.each(['92%', '99%', '99.999%', '100%', '105%'])('only automatically completes Pearson math at exactly 100%: %s', (text) => {
  const { title } = detail('pearson', { text, from: 'Pearson' });
  const completed = text === '100%';
  expect((screen.getByRole('checkbox', { name: `Mark done: ${title}` }) as HTMLInputElement).checked).toBe(completed);
  expect(screen.getByText(`${completed ? 'Submitted' : 'Overdue'} · ${text}`).title).toBe('Score from Pearson');
  expect(screen.queryByRole('heading', { name: 'Overdue' }) === null).toBe(completed);
});

it('lets the student complete Pearson work below 100% without hiding its grade', () => {
  const { title } = detail('pearson', { text: '92%', from: 'Pearson' }, { done: { 'pearson:729259670': true } });
  expect((screen.getByRole('checkbox', { name: `Mark done: ${title}` }) as HTMLInputElement).checked).toBe(true);
  expect(screen.getByText('Done · 92%')).toBeTruthy();
});

it('retains the Pearson grade when the student explicitly leaves it unchecked', () => {
  const { title } = detail('pearson', { text: '100%', from: 'Pearson' }, { notDone: { 'pearson:729259670': true } });
  expect((screen.getByRole('checkbox', { name: `Mark done: ${title}` }) as HTMLInputElement).checked).toBe(false);
  expect(screen.getByText('Overdue · 100%')).toBeTruthy();
});
