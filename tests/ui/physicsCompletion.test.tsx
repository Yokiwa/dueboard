import { it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { buildDashboard } from '../../src/core/dashboard';
import { CoursesView } from '../../src/ui/views/CoursesView';
import { DoneToastProvider } from '../../src/ui/components/DoneToast';
import { renderIn } from './render';
import { NOW } from './fixtures';

it.each([19.4, 50])('Physics calendar homework at %s/50 renders the correct checkbox and submission label', (earned) => {
  const title = 'PHYS 172H - HW15';
  const key = 'brightspace:event:15';
  const dashboard = buildDashboard({
    snapshots: { brightspace: {
      syncedAt: NOW.toISOString(),
      courses: [{ source: 'brightspace', sourceCourseId: '42', name: 'Physics', code: 'PHYS 17200', url: 'https://purdue.brightspace.com/d2l/home/42' }],
      items: [{ source: 'brightspace', sourceItemId: 'event:15', sourceCourseId: '42', title, type: 'event', dueAt: new Date(NOW.getTime() + 2 * 86400_000).toISOString(), url: 'https://purdue.brightspace.com/d2l/le/calendar/42', submitted: false }],
      links: [], partial: [],
    } },
    completion: { [key]: { state: 'done', by: 'score', source: 'WileyPLUS', score: { text: `${earned}/50`, earned, possible: 50, from: 'WileyPLUS' }, checkedAt: NOW.toISOString() } },
    manualItems: [], manualLinks: [],
    userState: { done: {}, notDone: {}, colors: {}, hidden: {}, shown: {}, merges: {}, syllabusHidden: {} },
  }, NOW);
  renderIn('en', <DoneToastProvider><CoursesView dashboard={dashboard} now={NOW} /></DoneToastProvider>);
  const completed = earned === 50;
  expect((screen.getByRole('checkbox', { name: `Mark done: ${title}` }) as HTMLInputElement).checked).toBe(completed);
  expect(screen.getByRole('link', { name: title }).classList.contains('line-through')).toBe(completed);
  expect(screen.queryByText(/^Submitted/) !== null).toBe(completed);
});
