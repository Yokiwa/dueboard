import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, render } from '@testing-library/react';
import { renderIn } from './render';
import { Header } from '../../src/ui/components/Header';
import { NextDueBanner } from '../../src/ui/components/NextDueBanner';
import { StatTiles } from '../../src/ui/components/StatTiles';
import { WeekLoad } from '../../src/ui/components/WeekLoad';
import { ViewTabs } from '../../src/ui/components/ViewTabs';
import { failingSources, SourceBanners } from '../../src/ui/components/SourceBanners';
import { DueBadge } from '../../src/ui/components/DueBadge';
import { ErrorBoundary } from '../../src/ui/components/ErrorBoundary';
import { migrate } from '../../src/storage/store';
import type { Course, Item } from '../../src/core/types';

const now = new Date('2026-11-04T12:00:00-05:00');
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
/** Snapshots that make a platform relevant: Brightspace content links to it. */
const linkedTo = (title: string, url: string) => ({
  brightspace: { syncedAt: 'x', partial: [], items: [], courses: [], links: [{ source: 'brightspace' as const, sourceCourseId: '1', title, url }] },
});
const PEARSON_LINK = '/d2l/common/dialogs/quickLink/quickLink.d2l?ou=98&type=lti&rcode=X';

describe('Header', () => {
  it('keeps failures in one compact status with per-platform details', () => {
    const { rerender } = renderIn('en', <Header now={now} pendingWeek={1} lastSynced={minsAgo(5)} syncing={false} failing={[{ name: 'Brightspace', signedOut: true }]} onRefresh={() => {}} />);
    expect(screen.getByText('Saved data · 5 min ago · Sign-in needed').title).toContain('Brightspace signed out');
    rerender(<Header now={now} pendingWeek={1} lastSynced={minsAgo(5)} syncing={false} failing={[{ name: 'Brightspace', signedOut: true }, { name: 'Gradescope', signedOut: false }]} onRefresh={() => {}} />);
    expect(screen.getByText('Saved data · 5 min ago · Sign-in needed').title).toContain('Gradescope failed');
    rerender(<Header now={now} pendingWeek={1} lastSynced={null} syncing={false} failing={[{ name: 'Brightspace', signedOut: true }]} onRefresh={() => {}} />);
    expect(screen.getByText('Not synced yet · Sign-in needed').title).toContain('Brightspace signed out');
  });
  it('says nothing about failures while a sync runs', () => {
    renderIn('en', <Header now={now} pendingWeek={1} lastSynced={minsAgo(5)} syncing failing={[{ name: 'Brightspace', signedOut: true }]} onRefresh={() => {}} />);
    expect(screen.queryByText(/signed out/)).toBeNull();
  });
  it('shows date, greeting with pending count, sync status', () => {
    renderIn('en', <Header now={now} pendingWeek={9} lastSynced={minsAgo(5)} syncing={false} onRefresh={() => {}} />);
    expect(screen.getByText('Wednesday, November 4')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good afternoon, 9 due this week');
    expect(screen.getByText('Synced · 5 min ago')).toBeTruthy();
  });
  it('english greeting and morning/evening boundaries', () => {
    renderIn('en', <Header now={new Date('2026-11-04T08:00:00-05:00')} pendingWeek={9} lastSynced={null} syncing={false} onRefresh={() => {}} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good morning, 9 due this week');
    expect(screen.getByText('Not synced yet')).toBeTruthy();
  });
  it('evening and nothing due', () => {
    renderIn('en', <Header now={new Date('2026-11-04T19:00:00-05:00')} pendingWeek={0} lastSynced={null} syncing={false} onRefresh={() => {}} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good evening, nothing due this week');
  });
  it('refresh button calls onRefresh and is disabled while syncing', () => {
    const onRefresh = vi.fn();
    const { rerender } = renderIn('en', <Header now={now} pendingWeek={1} lastSynced={null} syncing={false} onRefresh={onRefresh} />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(onRefresh).toHaveBeenCalledOnce();
    rerender(<Header now={now} pendingWeek={1} lastSynced={null} syncing onRefresh={onRefresh} />);
    expect((screen.getByRole('button', { name: 'Syncing…' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('says it is reading Brightspace while the sync reads the sources', () => {
    const { rerender } = renderIn('en', <Header now={now} pendingWeek={1} lastSynced={minsAgo(5)} syncing={false} progress={{ done: 0, total: 0, phase: 'sources' }} onRefresh={() => {}} />);
    expect(screen.getByText('Fetching your courses and assignments from Brightspace…')).toBeTruthy();
    // A sync this page started, before the background has said anything.
    rerender(<Header now={now} pendingWeek={1} lastSynced={minsAgo(5)} syncing progress={null} onRefresh={() => {}} />);
    expect(screen.getByText('Fetching your courses and assignments from Brightspace…')).toBeTruthy();
    rerender(<Header now={now} pendingWeek={1} lastSynced={minsAgo(5)} syncing={false} progress={{ done: 0, total: 0, phase: 'syllabus' }} onRefresh={() => {}} />);
    expect(screen.getByText('Reading your course syllabi…')).toBeTruthy();
    rerender(<Header now={now} pendingWeek={1} lastSynced={minsAgo(5)} syncing={false} progress={{ done: 2, total: 9 }} onRefresh={() => {}} />);
    expect(screen.getByText('Reading 2 of 9 platform pages…')).toBeTruthy();
  });
});

const course: Course = { id: 'brightspace:1', code: 'CS 18000', name: 'CS 18000', sources: {}, color: '#EA580C', hidden: false, url: '', partial: false, isCourse: true };
const nextItem: Item = {
  id: 'gradescope:3', courseId: 'brightspace:1', title: 'Project 3', type: 'assignment', dueAt: '2026-11-04T22:42:18.000Z',
  url: 'https://www.gradescope.com/courses/9/assignments/3', sources: ['gradescope'], sourceKeys: ['gradescope:3'], submitted: false, doneByUser: false,
};

describe('NextDueBanner', () => {
  it('hidden when nextDue null', () => {
    const { container } = renderIn('en', <NextDueBanner item={null} course={undefined} now={now} />);
    expect(container.textContent).toBe('');
  });
  it('shows course code · title, source and due, countdown, Open link to item.url', () => {
    renderIn('en', <NextDueBanner item={nextItem} course={course} now={now} />);
    expect(screen.getByText('Next deadline')).toBeTruthy();
    expect(screen.getByText('CS 18000 · Project 3')).toBeTruthy();
    expect(screen.getByText('Gradescope · Today 5:42 PM')).toBeTruthy();
    expect(screen.getByText('05:42:18')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Open' }) as HTMLAnchorElement;
    expect(link.href).toBe(nextItem.url);
    expect(link.target).toBe('_blank');
  });
});

describe('StatTiles', () => {
  it('shows the 48 h count and the week count, each named in full for screen readers', () => {
    renderIn('en', <StatTiles within48={3} week={9} />);
    const hot = screen.getByRole('group', { name: '3 due in 48 h' });
    expect(hot.textContent).toBe('3due in 48 h');
    expect(screen.getByRole('group', { name: '9 this week' }).textContent).toBe('9due this week');
  });

  it('the 48 h tile has a flame of its own color, bigger than the text, so it stands out', () => {
    renderIn('en', <StatTiles within48={3} week={9} />);
    const flame = screen.getByRole('group', { name: '3 due in 48 h' }).querySelector('svg.db-flame');
    expect(flame).toBeTruthy();
    expect(Number(flame!.getAttribute('width'))).toBeGreaterThan(16);
  });

  it('no flame when nothing is due in 48 h', () => {
    const { container } = renderIn('en', <StatTiles within48={0} week={2} />);
    expect(container.querySelector('svg.db-flame')).toBeNull();
    expect(screen.getByRole('group', { name: '0 due in 48 h' })).toBeTruthy();
  });
});

describe('WeekLoad', () => {
  it('names each of the next 7 days with its count, today first', () => {
    const items: Item[] = [
      { ...nextItem, id: 'a', dueAt: '2026-11-04T22:00:00.000Z' },
      { ...nextItem, id: 'b', dueAt: '2026-11-06T16:00:00.000Z' },
      { ...nextItem, id: 'c', dueAt: '2026-11-06T18:00:00.000Z' },
    ];
    renderIn('en', <WeekLoad items={items} now={now} />);
    const days = screen.getAllByRole('listitem');
    expect(days).toHaveLength(7);
    expect(days[0]!.getAttribute('aria-label')).toBe('Today: 1 due');
    expect(days[1]!.getAttribute('aria-label')).toBe('Thursday: 0 due');
    expect(days[2]!.getAttribute('aria-label')).toBe('Friday: 2 due');
  });
});

describe('ViewTabs', () => {
  it('marks the current view and reports changes', () => {
    const onChange = vi.fn();
    renderIn('en', <ViewTabs view="courses" onChange={onChange} />);
    expect(screen.getByRole('tab', { name: 'Courses' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Calendar' }));
    expect(onChange).toHaveBeenCalledWith('calendar');
  });
});

describe('SourceBanners', () => {
  it('Brightspace signed out: the banner says the other platforms wait for it', () => {
    const store = migrate({ syncMeta: { brightspace: { lastError: { at: minsAgo(1), reason: 'not_logged_in' } } } });
    render(<SourceBanners store={store} now={now} />);
    expect(screen.getByText('Brightspace needs you to sign in again')).toBeTruthy();
    expect(screen.getByText('Homework platforms and syllabi update after you sign in.')).toBeTruthy();
  });
  it('Brightspace sign-in button opens the Brightspace sign-in page', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const store = migrate({ syncMeta: { brightspace: { lastError: { at: minsAgo(1), reason: 'not_logged_in' } } } });
    renderIn('en', <SourceBanners store={store} now={now} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(open).toHaveBeenCalledWith('https://purdue.brightspace.com/d2l/login', '_blank', 'noopener');
  });
  it('shows stale notice with age for other errors', () => {
    const store = migrate({
      snapshots: { brightspace: { syncedAt: minsAgo(120), courses: [], items: [], links: [], partial: [] } },
      syncMeta: { brightspace: { lastSuccess: minsAgo(120), lastError: { at: minsAgo(1), reason: 'network' } } },
    });
    renderIn('en', <SourceBanners store={store} now={now} />);
    expect(screen.queryByText('Brightspace sync failed · showing data from 2 h ago')).toBeNull();
    renderIn('en', <Header now={now} pendingWeek={1} lastSynced={minsAgo(120)} syncing={false} failing={[{ name: 'Brightspace', signedOut: false, lastSuccess: minsAgo(120) }]} onRefresh={() => {}} />);
    expect(screen.getByText('Saved data · 2 h ago · Some data needs refreshing').title).toContain('Brightspace failed');
  });
  it('nothing when the last attempt succeeded', () => {
    const store = migrate({ syncMeta: { brightspace: { lastSuccess: minsAgo(1), lastError: { at: minsAgo(30), reason: 'network' } } } });
    const { container } = renderIn('en', <SourceBanners store={store} now={now} />);
    expect(container.textContent).toBe('');
  });
});

describe('DueBadge', () => {
  it('does not count down to a placeholder or report minute-level lateness, and still shows a grade', () => {
    const dueAt = new Date(2026, 10, 4, 23, 59).toISOString();
    const badge = (minute: number, dateOnly: boolean) => (
      <DueBadge now={new Date(2026, 10, 4, 23, minute)} dueAt={dueAt} dueDateOnly={dateOnly} done={false} showLate score={{ text: '6/10', from: 'Gradescope' }} />
    );
    const { rerender } = renderIn('en', badge(53, true));
    expect(screen.getByText('Time unconfirmed · 6/10')).toBeTruthy();
    rerender(badge(59, true));
    expect(screen.getByText('Time unconfirmed · 6/10')).toBeTruthy();
    rerender(badge(53, false));
    expect(screen.getByText('in 6 min · 6/10')).toBeTruthy();
  });

  it.each([
    [{ dueAt: '2026-11-04T23:00:00.000Z', done: false }, 'in 6 h', 'urgent'],
    [{ dueAt: '2026-11-09T17:00:00.000Z', done: false }, 'in 5 days', 'soon'],
    [{ dueAt: '2026-11-20T17:00:00.000Z', done: false }, 'in 16 days', 'normal'],
    [{ dueAt: '2026-11-03T17:00:00.000Z', done: false }, 'Overdue', 'overdue'],
    [{ dueAt: '2026-11-04T23:00:00.000Z', done: true }, 'Done', 'done'],
    [{ dueAt: '2026-11-04T23:00:00.000Z', done: false, submitted: true }, 'Submitted', 'done'],
    [{ dueAt: null, done: false }, 'No due date', 'normal'],
  ])('%o → %s', (props, label, tone) => {
    renderIn('en', <DueBadge now={now} {...props} />);
    const el = screen.getByText(label);
    expect(el.getAttribute('data-tone')).toBe(tone);
  });
});

describe('ErrorBoundary', () => {
  it('renders fallback text', () => {
    const Boom = () => {
      throw new Error('x');
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary fallback="Something broke"><Boom /></ErrorBoundary>);
    expect(screen.getByText('Something broke')).toBeTruthy();
  });
});

describe('SourceBanners: only Brightspace ever asks the student for anything', () => {
  // Every other platform is read through Brightspace by DueBoard itself: the student never signs in to it.
  const gradescope = { ...linkedTo('Gradescope', '/d2l/common/dialogs/quickLink/quickLink.d2l?ou=1&type=lti&rcode=G') };
  it.each([
    ['Gradescope signed out', migrate({ snapshots: gradescope, syncMeta: { gradescope: { lastSuccess: minsAgo(120), lastError: { at: minsAgo(1), reason: 'not_logged_in' } } } })],
    ['Pearson signed out', migrate({ snapshots: linkedTo('Access Pearson', PEARSON_LINK), syncMeta: { pearson: { lastError: { at: minsAgo(1), reason: 'not_logged_in' } } } })],
    ['Pearson failed', migrate({ snapshots: linkedTo('Access Pearson', PEARSON_LINK), syncMeta: { pearson: { lastError: { at: minsAgo(2), reason: 'network', detail: 'TypeError: Failed to fetch' } } } })],
  ])('%s: no banner and nothing next to the sync time', (_, store) => {
    const { container } = renderIn('en', <SourceBanners store={store} now={now} />);
    expect(container.textContent).toBe('');
    expect(failingSources(store)).toEqual([]);
  });
  it('after Brightspace has returned data, the screenshot case creates no sign-in bars', () => {
    const err = { lastError: { at: minsAgo(1), reason: 'not_logged_in' } };
    const store = migrate({ snapshots: linkedTo('Access Pearson', PEARSON_LINK), syncMeta: { brightspace: err, gradescope: err, pearson: err } });
    renderIn('en', <SourceBanners store={store} now={now} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Brightspace needs you to sign in again')).toBeNull();
    expect(failingSources(store).map((f) => f.name)).toEqual(['Brightspace']);
  });
  it.each(['gradescope', 'pearson'] as const)('after %s has returned data, the header owns Brightspace reconnection', (source) => {
    const store = migrate({
      snapshots: { [source]: { syncedAt: minsAgo(120), partial: [], courses: [], items: [], links: [] } },
      syncMeta: { brightspace: { lastError: { at: minsAgo(1), reason: 'not_logged_in' } } },
    });
    const { container } = renderIn('en', <SourceBanners store={store} now={now} />);
    expect(container.textContent).toBe('');
    expect(failingSources(store).map(f => f.name)).toEqual(['Brightspace']);
  });
  it('waits while a sync is running (DueBoard may sign back in by itself)', () => {
    const store = migrate({ syncMeta: { brightspace: { lastError: { at: minsAgo(1), reason: 'not_logged_in' } } } });
    const { container } = renderIn('en', <SourceBanners store={store} now={now} busy />);
    expect(container.textContent).toBe('');
  });
});

describe('SourceBanners error details', () => {
  it('a failed Brightspace sync can be expanded to show what went wrong', () => {
    const store = migrate({ syncMeta: { brightspace: { lastError: { at: minsAgo(2), reason: 'network', detail: 'TypeError: Failed to fetch' } } } });
    renderIn('en', <SourceBanners store={store} now={now} />);
    expect(screen.getByText('Brightspace sync failed')).toBeTruthy();
    const details = screen.getByText('Details').closest('details')!;
    expect(details.textContent).toContain('network');
    expect(details.textContent).toContain('TypeError: Failed to fetch');
  });
});

describe('Settings button', () => {
  it('the header has a Settings button', () => {
    const onSettings = vi.fn();
    renderIn('en', <Header now={now} pendingWeek={1} lastSynced={null} syncing={false} onRefresh={() => {}} onSettings={onSettings} />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onSettings).toHaveBeenCalledOnce();
  });
});
