import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';

vi.mock('../../src/ui/messaging', () => ({ sendToBackground: vi.fn(async () => null) }));
import { App, lastSynced } from '../../src/entrypoints/dashboard/App';
import type { StoreShape } from '../../src/core/types';
import { sendToBackground } from '../../src/ui/messaging';
import { DEFAULT_SETTINGS } from '../../src/core/types';
import { loadStore, patchStore, saveSettings, saveSnapshot } from '../../src/storage/store';

const soon = () => new Date(Date.now() + 3 * 3600_000).toISOString();

const ALL_DONE = { completed: ['connect_v1', 'keep_running_v1', 'appearance_v1'] };

/** A synced student who has finished setup. */
async function seed() {
  await seedSnapshot();
  await patchStore({ setup: ALL_DONE });
}

/** A synced student, with setup as the store's migration leaves it. */
async function seedSnapshot() {
  await saveSnapshot('brightspace', {
    syncedAt: new Date().toISOString(),
    courses: [{ source: 'brightspace', sourceCourseId: '1', name: 'CS 18000', code: 'CS 18000', url: 'https://purdue.brightspace.com/d2l/home/1' }],
    items: [{ source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '1', title: 'Project 3', type: 'assignment', dueAt: soon(), url: 'https://x/1', submitted: false }],
    links: [],
    partial: [],
  });
  await patchStore({ syncMeta: { brightspace: { lastSuccess: new Date().toISOString() }, gradescope: { lastSuccess: new Date().toISOString() } } });
}

describe('dashboard App', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
  });

  it('renders header, next-due banner, tabs, stat tiles and the 7-day strip from storage', async () => {
    await seed();
    render(<App />);
    await waitFor(() => expect(screen.getByText('CS 18000 · Project 3')).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('1 due this week');
    expect(screen.getByRole('tab', { name: 'Courses' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '1 due in 48 h: show the list' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Next 7 days' })).toBeTruthy();
  });

  it('opens the work behind a count tile as its own page, and goes back to the view', async () => {
    await saveSnapshot('brightspace', {
      syncedAt: new Date().toISOString(),
      courses: [{ source: 'brightspace', sourceCourseId: '1', name: 'CS 18000', code: 'CS 18000', url: 'https://purdue.brightspace.com/d2l/home/1' }],
      items: [
        { source: 'brightspace', sourceItemId: 'dropbox:1', sourceCourseId: '1', title: 'Project 3', type: 'assignment', dueAt: soon(), url: 'https://x/1', submitted: false },
        { source: 'brightspace', sourceItemId: 'dropbox:2', sourceCourseId: '1', title: 'Lab 5', type: 'assignment', dueAt: new Date(Date.now() + 4 * 86400_000).toISOString(), url: 'https://x/2', submitted: false },
        { source: 'brightspace', sourceItemId: 'dropbox:3', sourceCourseId: '1', title: 'Essay', type: 'assignment', dueAt: new Date(Date.now() + 12 * 86400_000).toISOString(), url: 'https://x/3', submitted: false },
      ],
      links: [],
      partial: [],
    });
    await patchStore({ syncMeta: { brightspace: { lastSuccess: new Date().toISOString() } }, setup: ALL_DONE });
    render(<App />);
    const week = await screen.findByRole('button', { name: '2 this week: show the list' });
    fireEvent.click(week);
    const view = () => document.querySelector('[data-view="due-soon"]') as HTMLElement;
    await waitFor(() => expect(view()).toBeTruthy());
    expect(screen.getByRole('heading', { level: 2, name: 'Due in the next 7 days' })).toBeTruthy();
    expect(week.getAttribute('aria-pressed')).toBe('true');
    const titles = () => [...view().querySelectorAll('[data-title]')].map((a) => a.textContent);
    // Work due within the week, soonest first: not the essay due later.
    expect(titles()).toEqual(['Project 3', 'Lab 5']);
    expect(view().textContent).toContain('2 assignments due in the next 7 days');

    fireEvent.click(screen.getByRole('button', { name: 'Next 48 h' }));
    await waitFor(() => expect(titles()).toEqual(['Project 3']));
    expect(screen.getByRole('heading', { level: 2, name: 'Due in the next 48 hours' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '1 due in 48 h: show the list' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Back to Courses' }));
    await waitFor(() => expect(view()).toBeNull());
    expect(screen.getByRole('heading', { level: 2, name: 'Courses' })).toBeTruthy();

    // Picking a tab also closes the list.
    fireEvent.click(screen.getByRole('button', { name: '1 due in 48 h: show the list' }));
    await waitFor(() => expect(view()).toBeTruthy());
    fireEvent.click(screen.getByRole('tab', { name: 'To-do' }));
    await waitFor(() => expect(view()).toBeNull());
    expect(screen.getByRole('heading', { level: 2, name: 'To-do' })).toBeTruthy();
  });

  it('has no Pomodoro timer (removed)', async () => {
    await seed();
    render(<App />);
    await waitFor(() => expect(screen.getByText('CS 18000 · Project 3')).toBeTruthy());
    expect(screen.queryByRole('group', { name: 'Timer mode' })).toBeNull();
    expect(screen.queryByText(/Pomodoro/i)).toBeNull();
  });

  it('after the first login, keeps expired sessions in a compact header action without sign-in banners', async () => {
    await seed();
    const at = new Date().toISOString();
    await patchStore({ syncMeta: {
      brightspace: { lastSuccess: '2026-11-01T00:00:00Z', lastError: { at, reason: 'not_logged_in' } },
      gradescope: { lastError: { at, reason: 'not_logged_in' } },
      pearson: { lastError: { at, reason: 'not_logged_in' } },
    } });
    render(<App />);
    await waitFor(() => screen.getByRole('heading', { level: 1 }));
    expect(screen.queryByText('Brightspace needs you to sign in again')).toBeNull();
    expect(screen.getByRole('button', { name: 'Reconnect Brightspace' })).toBeTruthy();
    expect(screen.getByText('CS 18000 · Project 3')).toBeTruthy();
  });

  it('shows a relevant publisher failure in the compact status even while Brightspace is current', async () => {
    await seed();
    const at = new Date().toISOString();
    await patchStore({ snapshots: { brightspace: { syncedAt: at, partial: [], courses: [{ source: 'brightspace', sourceCourseId: '1', name: 'Math', code: 'MA 26100', url: 'https://purdue.brightspace.com/d2l/home/1' }], items: [], links: [{ source: 'brightspace', sourceCourseId: '1', title: 'Access Pearson', url: '/d2l/common/dialogs/quickLink/quickLink.d2l?ou=1&type=lti&rcode=P' }] } }, syncMeta: { brightspace: { lastSuccess: at }, pearson: { lastError: { at, reason: 'not_logged_in' } } } });
    render(<App />);
    await waitFor(() => expect(screen.getByText(/Some data needs refreshing/).title).toContain('Pearson signed out'));
    expect(screen.queryByRole('button', { name: 'Reconnect Brightspace' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('remembers the chosen view in localStorage', async () => {
    await seed();
    render(<App />);
    await waitFor(() => screen.getByRole('tab', { name: 'Calendar' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Calendar' }));
    expect(localStorage.getItem('dueboard.view')).toBe('calendar');
    expect(screen.getByRole('tab', { name: 'Calendar' }).getAttribute('aria-selected')).toBe('true');
  });

  it('hides the Grades tab while Grades is off', async () => {
    await seed();
    render(<App />);
    await waitFor(() => screen.getByRole('tab', { name: 'Calendar' }));
    expect(screen.queryByRole('tab', { name: /grades/i })).toBeNull();
  });

  it('opens Courses when the remembered view is Grades but Grades is off', async () => {
    await seed();
    localStorage.setItem('dueboard.view', 'grades');
    render(<App />);
    await waitFor(() => screen.getByRole('tab', { name: 'Courses' }));
    expect(screen.getByRole('tab', { name: 'Courses' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('grades')).toBeNull();
  });

  it('shows the Grades tab once Grades is on, and reopens it from the remembered view', async () => {
    await seed();
    await saveSettings({ ...DEFAULT_SETTINGS, grades: { enabled: true } });
    localStorage.setItem('dueboard.view', 'grades');
    render(<App />);
    await waitFor(() => screen.getByTestId('grades'));
    expect(screen.getByRole('tab', { name: /grades/i }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Calendar' }));
    fireEvent.click(screen.getByRole('tab', { name: /grades/i }));
    expect(screen.getByTestId('grades')).toBeTruthy();
  });

  it('onboarding has one Log in button; signed in starts the sync', async () => {
    render(<App />);
    await waitFor(() => screen.getByRole('heading', { name: 'Welcome to DueBoard' }));
    // The step's content loads after the frame.
    await screen.findByRole('button', { name: 'Log in to Brightspace' });
    expect(screen.queryByRole('link', { name: 'Open Brightspace' })).toBeNull();
    expect(screen.queryByText(/may briefly use this tab/)).toBeNull();
    expect(screen.getByText('Already signed in? This starts reading your courses right away.')).toBeTruthy();
    vi.mocked(sendToBackground).mockResolvedValueOnce({ signedIn: true }).mockResolvedValueOnce({ brightspace: 'not_logged_in', gradescope: 'not_logged_in' });
    fireEvent.click(screen.getByRole('button', { name: 'Log in to Brightspace' }));
    expect(sendToBackground).toHaveBeenCalledWith({ type: 'beginLogin' });
    await waitFor(() => expect(sendToBackground).toHaveBeenLastCalledWith({ type: 'sync', trigger: 'manual' }));
    await waitFor(() => expect(screen.getByText('Brightspace: not signed in yet')).toBeTruthy());
    expect(screen.queryByText(/Gradescope/)).toBeNull();
  });

  it('signed out: login starts and nothing more happens in the page', async () => {
    render(<App />);
    await waitFor(() => screen.getByRole('heading', { name: 'Welcome to DueBoard' }));
    vi.mocked(sendToBackground).mockClear();
    vi.mocked(sendToBackground).mockResolvedValueOnce({ signedIn: false });
    fireEvent.click(screen.getByRole('button', { name: 'Log in to Brightspace' }));
    await waitFor(() => expect(sendToBackground).toHaveBeenCalledWith({ type: 'beginLogin' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(sendToBackground).toHaveBeenCalledTimes(1);
  });

  it('?start=1 starts the sync on mount, once, and removes the parameter', async () => {
    history.replaceState(null, '', '/dashboard.html?start=1');
    vi.mocked(sendToBackground).mockClear();
    vi.mocked(sendToBackground).mockImplementation(async (m) => (m.type === 'sync' ? { brightspace: 'ok', gradescope: 'ok' } : null) as never);
    render(<App />);
    await waitFor(() => expect(sendToBackground).toHaveBeenCalledWith({ type: 'sync', trigger: 'manual' }));
    expect(location.search).toBe('');
    expect(vi.mocked(sendToBackground).mock.calls.filter(([m]) => m.type === 'sync')).toHaveLength(1);
    await waitFor(() => expect(screen.getByText('Gradescope: read')).toBeTruthy());
    vi.mocked(sendToBackground).mockImplementation(async () => null);
  });

  it('?start=1: the button reads "Reading your courses…" while syncing, and a failed sync shows an error', async () => {
    history.replaceState(null, '', '/dashboard.html?start=1');
    let reject!: (e: Error) => void;
    vi.mocked(sendToBackground).mockImplementation((m) => (m.type === 'sync' ? new Promise((_, rj) => (reject = rj)) : Promise.resolve(null)) as never);
    render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reading your courses…' })).toBeTruthy());
    reject(new Error('boom'));
    await waitFor(() => expect(screen.getByText("Brightspace: couldn't connect. Check your internet connection, then try again.")).toBeTruthy());
    expect(screen.queryByText(/failed \(/)).toBeNull();
    // Try again runs the sync once more.
    vi.mocked(sendToBackground).mockImplementation(async (m) => (m.type === 'sync' ? { brightspace: 'ok' } : null) as never);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('Brightspace: read')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    vi.mocked(sendToBackground).mockImplementation(async () => null);
  });

  it('onboarding explains an unreadable answer in plain words and links to feedback', async () => {
    render(<App />);
    await waitFor(() => screen.getByRole('heading', { name: 'Welcome to DueBoard' }));
    vi.mocked(sendToBackground).mockResolvedValueOnce({ signedIn: true }).mockResolvedValueOnce({ brightspace: 'parse_error' });
    fireEvent.click(screen.getByRole('button', { name: 'Log in to Brightspace' }));
    await waitFor(() => expect(screen.getByText(/Brightspace: DueBoard couldn't understand what it sent back/)).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Send feedback' }).getAttribute('href')).toContain('feedback.html?from=dashboard');
  });

  it('onboarding offers no retry when Brightspace only needs a sign-in', async () => {
    render(<App />);
    await waitFor(() => screen.getByRole('heading', { name: 'Welcome to DueBoard' }));
    vi.mocked(sendToBackground).mockResolvedValueOnce({ signedIn: true }).mockResolvedValueOnce({ brightspace: 'not_logged_in' });
    fireEvent.click(screen.getByRole('button', { name: 'Log in to Brightspace' }));
    await waitFor(() => expect(screen.getByText('Brightspace: not signed in yet')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('onboarding mentions another platform only when it was found and read', async () => {
    render(<App />);
    await waitFor(() => screen.getByRole('heading', { name: 'Welcome to DueBoard' }));
    vi.mocked(sendToBackground).mockResolvedValueOnce({ signedIn: true }).mockResolvedValueOnce({ brightspace: 'ok', gradescope: 'ok' });
    fireEvent.click(screen.getByRole('button', { name: 'Log in to Brightspace' }));
    await waitFor(() => expect(screen.getByText('Gradescope: read')).toBeTruthy());
  });

  it('a snapshot arriving during Connect moves the run on, and later steps stay', async () => {
    render(<App />);
    await screen.findByRole('button', { name: 'Log in to Brightspace' });
    await seedSnapshot();
    await screen.findByRole('heading', { name: 'Pick how DueBoard looks' });
    await saveSettings({ theme: 'nightowl' });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('heading', { name: 'Pick how DueBoard looks' })).toBeTruthy();
  });

  it('a new student signs in, picks a look, finishes, and lands on the dashboard under the hero', async () => {
    vi.mocked(sendToBackground).mockImplementation(async (m) => {
      if (m.type === 'beginLogin') return { signedIn: true } as never;
      if (m.type === 'sync') {
        await seedSnapshot();
        return { brightspace: 'ok' } as never;
      }
      return null as never;
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log in to Brightspace' }));
    await screen.findByRole('heading', { name: 'Pick how DueBoard looks' });
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await screen.findByRole('dialog', { name: "You're all set" });
    // The dashboard behind the hero cannot be reached by Tab while it shows.
    expect(document.querySelector('.dashboard-shell')?.hasAttribute('inert')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Open DueBoard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('tab', { name: 'Courses' })).toBeTruthy();
    expect(document.querySelector('.dashboard-shell')?.hasAttribute('inert')).toBe(false);
    // Focus lands on the dashboard's heading, not on the page body.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
    await waitFor(async () => expect((await loadStore()).setup?.completed).toEqual(['connect_v1', 'appearance_v1']));
    vi.mocked(sendToBackground).mockImplementation(async () => null);
  });

  it('an existing student sees only what is new', async () => {
    await seedSnapshot();
    const { unmount } = render(<App />);
    const rail = await screen.findByRole('list', { name: 'Setup steps' });
    expect(rail.textContent).toContain('Appearance');
    expect(rail.textContent).not.toContain('Connect');
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await screen.findByRole('dialog', { name: "You're all set" });
    await waitFor(async () => expect((await loadStore()).setup?.completed).toContain('appearance_v1'));
    unmount();
    render(<App />);
    await screen.findByRole('tab', { name: 'Courses' });
    expect(screen.queryByRole('list', { name: 'Setup steps' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Run setup again shows every step, with Connect already connected', async () => {
    history.replaceState(null, '', '/dashboard.html?setup=again');
    await seed();
    render(<App />);
    const rail = await screen.findByRole('list', { name: 'Setup steps' });
    expect(rail.textContent).toContain('Connect');
    expect(rail.textContent).toContain('Appearance');
    await screen.findByText('Connected to Brightspace');
    expect(location.search).toBe('');
  });

  it('no snapshots means Connect, even after setup was finished', async () => {
    await patchStore({ setup: ALL_DONE });
    render(<App />);
    await screen.findByRole('heading', { name: 'Welcome to DueBoard' });
  });
});

describe('dashboard App: site access', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
  });

  it('asks for platforms the courses use, and for missing required access', async () => {
    const { browser } = await import('wxt/browser');
    (browser.permissions as unknown as { getAll: unknown }).getAll = vi.fn(async () => ({ origins: ['https://purdue.brightspace.com/*'], permissions: [] }));
    await seed();
    const { loadStore } = await import('../../src/storage/store');
    const s = await loadStore();
    s.snapshots.brightspace!.links = [{ source: 'brightspace', sourceCourseId: '1', title: 'ALEKS', url: '/d2l/common/dialogs/quickLink/quickLink.d2l?ou=1&type=lti&rcode=A' }];
    await patchStore({ snapshots: s.snapshots });
    render(<App />);
    await waitFor(() => expect(screen.getByText('DueBoard found ALEKS in your courses. Allow it to read their due dates?')).toBeTruthy());
    expect(screen.getByText(/^DueBoard can't reach .*Gradescope.*Pearson.*\. Allow access to keep syncing\.$/)).toBeTruthy();
  });
  it('the sync status names Brightspace when only another platform synced', async () => {
    await saveSnapshot('gradescope', {
      syncedAt: new Date().toISOString(),
      courses: [{ source: 'gradescope', sourceCourseId: '9', name: 'FA26', code: 'CHM 11510', url: 'https://www.gradescope.com/courses/9' }],
      items: [],
      links: [],
      partial: [],
    });
    await patchStore({ syncMeta: { gradescope: { lastSuccess: new Date().toISOString() }, brightspace: { lastError: { at: new Date().toISOString(), reason: 'not_logged_in' } } }, setup: ALL_DONE });
    render(<App />);
    await waitFor(() => expect(screen.getByText('Saved data · just now · Sign-in needed').title).toContain('Brightspace signed out'));
    expect(screen.getAllByRole('button', { name: 'Reconnect Brightspace' })).toHaveLength(1);
    expect(screen.queryByText('Brightspace needs you to sign in again')).toBeNull();
  });

  describe('Brightspace signed out after another platform synced (onboarding no longer shows)', () => {
    async function seedSignedOut() {
      await saveSnapshot('gradescope', {
        syncedAt: new Date().toISOString(),
        courses: [{ source: 'gradescope', sourceCourseId: '9', name: 'FA26', code: 'CHM 11510', url: 'https://www.gradescope.com/courses/9' }],
        items: [],
        links: [],
        partial: [],
      });
      await patchStore({ syncMeta: { gradescope: { lastSuccess: new Date().toISOString() }, brightspace: { lastError: { at: new Date().toISOString(), reason: 'not_logged_in' } } }, setup: ALL_DONE });
    }

    it('has one reconnect action that starts the normal Brightspace login', async () => {
      await seedSignedOut();
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      vi.mocked(sendToBackground).mockClear();
      vi.mocked(sendToBackground).mockImplementation(async (m) => (m.type === 'beginLogin' ? { signedIn: false } : null) as never);
      render(<App />);
      await waitFor(() => screen.getByRole('button', { name: 'Reconnect Brightspace' }));
      expect(screen.queryByText('Brightspace needs you to sign in again')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect Brightspace' }));
      await waitFor(() => expect(sendToBackground).toHaveBeenCalledWith({ type: 'beginLogin' }));
      expect(open).not.toHaveBeenCalled();
      await new Promise((r) => setTimeout(r, 20));
      expect(vi.mocked(sendToBackground).mock.calls.filter(([m]) => m.type === 'sync')).toHaveLength(0);
      open.mockRestore();
      vi.mocked(sendToBackground).mockImplementation(async () => null);
    });

    it('already signed in: reconnect reads the courses right away', async () => {
      await seedSignedOut();
      vi.mocked(sendToBackground).mockClear();
      vi.mocked(sendToBackground).mockImplementation(async (m) => (m.type === 'beginLogin' ? { signedIn: true } : null) as never);
      render(<App />);
      await waitFor(() => screen.getByRole('button', { name: 'Reconnect Brightspace' }));
      expect(screen.queryByText('Brightspace needs you to sign in again')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Reconnect Brightspace' }));
      await waitFor(() => expect(sendToBackground).toHaveBeenCalledWith({ type: 'sync', trigger: 'manual' }));
      vi.mocked(sendToBackground).mockImplementation(async () => null);
    });

    it('back from signing in (?start=1): the dashboard reads the courses at once, once, and removes the parameter', async () => {
      await seedSignedOut();
      history.replaceState(null, '', '/dashboard.html?start=1');
      vi.mocked(sendToBackground).mockClear();
      vi.mocked(sendToBackground).mockImplementation(async () => null);
      render(<App />);
      await waitFor(() => expect(sendToBackground).toHaveBeenCalledWith({ type: 'sync', trigger: 'manual' }));
      expect(location.search).toBe('');
      await new Promise((r) => setTimeout(r, 20));
      const calls = vi.mocked(sendToBackground).mock.calls.map(([m]) => m.type);
      expect(calls.filter((t) => t === 'sync')).toHaveLength(1);
      expect(calls).not.toContain('syncIfStale');
    });
  });
});

describe('the sync time in the header', () => {
  const at = (hoursAgo: number) => new Date(Date.parse('2026-11-30T19:00:00-05:00') - hoursAgo * 3600_000).toISOString();
  const store = (syncMeta: StoreShape['syncMeta']) => ({ syncMeta }) as StoreShape;

  it('is when Brightspace last synced, not a platform that has been failing since', () => {
    // Gradescope signed out 22 h ago; Brightspace (and everything read through it) synced a minute ago.
    const s = store({ brightspace: { lastSuccess: at(0.02) }, gradescope: { lastSuccess: at(22), lastError: { at: at(0.02), reason: 'not_logged_in' } } });
    expect(lastSynced(s)).toBe(at(0.02));
  });

  it('is when Brightspace last synced while Brightspace itself is failing', () => {
    const s = store({ brightspace: { lastSuccess: at(5), lastError: { at: at(0.02), reason: 'not_logged_in' } }, pearson: { lastSuccess: at(0.02) } });
    expect(lastSynced(s)).toBe(at(5));
  });

  it('before Brightspace has ever synced, is when the other platforms synced', () => {
    expect(lastSynced(store({ gradescope: { lastSuccess: at(1) }, pearson: { lastSuccess: at(3) } }))).toBe(at(3));
    expect(lastSynced(store({}))).toBeNull();
  });
});

describe('dashboard App: layout and Automatic palettes', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
    delete document.documentElement.dataset.layout;
  });
  afterEach(() => vi.useRealTimers());

  it('writes the chosen layout on the page and follows a change from Settings', async () => {
    await seed();
    render(<App />);
    await waitFor(() => expect(document.documentElement.dataset.layout).toBe('workspace'));
    await saveSettings({ layout: 'bento' });
    await waitFor(() => expect(document.documentElement.dataset.layout).toBe('bento'));
  });

  it("shows Automatic's fallback palette when the slot's own palette is unticked", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2026, 11, 10, 13) });
    await seed();
    await patchStore({ settings: { ...DEFAULT_SETTINGS, theme: 'automatic', automaticThemes: ['morning-dew', 'nightowl'] } });
    render(<App />);
    await waitFor(() => expect(document.body.dataset.theme).toBe('morning-dew'));
    await saveSettings({ automaticThemes: ['nightowl'] });
    await waitFor(() => expect(document.body.dataset.theme).toBe('nightowl'));
  });

  it('writes the layout during first-run onboarding too', async () => {
    render(<App />);
    await waitFor(() => screen.getByRole('heading', { name: 'Welcome to DueBoard' }));
    expect(document.documentElement.dataset.layout).toBe('workspace');
  });
});
