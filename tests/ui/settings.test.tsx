import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { browser } from 'wxt/browser';

vi.mock('../../src/ui/config', () => ({ FEEDBACK_URL: 'https://forms.gle/test' }));
import { Settings } from '../../src/entrypoints/options/Settings';
import { loadStore, patchStore, saveSnapshot } from '../../src/storage/store';

async function seed() {
  await saveSnapshot('brightspace', {
    syncedAt: 'x', partial: [], items: [], links: [],
    courses: [
      { source: 'brightspace', sourceCourseId: '1', name: 'CS 18000 Java', code: 'CS 18000', url: 'u1' },
      { source: 'brightspace', sourceCourseId: '2', name: 'PHYS 17200', code: 'PHYS 17200', url: 'u2' },
      { source: 'brightspace', sourceCourseId: '3', name: 'Fall 2026 ISS Training WL', code: null, url: 'u3' },
    ],
  });
  await saveSnapshot('gradescope', {
    syncedAt: 'x', partial: [], items: [], links: [],
    courses: [{ source: 'gradescope', sourceCourseId: '9', name: 'Physics Lab', code: null, url: 'g9' }],
  });
}

const row = (code: string) => screen.getByRole('listitem', { name: code });

describe('Settings', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.spyOn(browser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    await seed();
  });

  it('hide course toggles userState.hidden', async () => {
    render(<Settings />);
    await waitFor(() => row('CS 18000'));
    fireEvent.click(within(row('CS 18000')).getByRole('checkbox', { name: 'Show CS 18000' }));
    await waitFor(async () => expect((await loadStore()).userState.hidden).toEqual({ 'brightspace:1': true }));
    fireEvent.click(within(row('CS 18000')).getByRole('checkbox', { name: 'Show CS 18000' }));
    await waitFor(async () => expect((await loadStore()).userState.hidden).toEqual({}));
  });

  it('has no language or new-tab settings (English-only UI, dashboard opens from the toolbar)', async () => {
    render(<Settings />);
    await waitFor(() => row('CS 18000'));
    expect(screen.queryByLabelText('Language')).toBeNull();
    expect(screen.queryByText('New tab')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('merge gradescope course into brightspace course writes userState.merges', async () => {
    render(<Settings />);
    await waitFor(() => screen.getByLabelText('Merge Physics Lab into'));
    fireEvent.change(screen.getByLabelText('Merge Physics Lab into'), { target: { value: 'brightspace:2' } });
    await waitFor(async () => expect((await loadStore()).userState.merges).toEqual({ 'gradescope:9': 'brightspace:2' }));
    fireEvent.change(screen.getByLabelText('Merge Physics Lab into'), { target: { value: '' } });
    await waitFor(async () => expect((await loadStore()).userState.merges).toEqual({}));
  });

  it('chooses where finished work shows on the Courses page', async () => {
    render(<Settings />);
    const select = (await screen.findByLabelText('Finished work on the Courses page')) as HTMLSelectElement;
    expect(select.value).toBe('card');
    fireEvent.change(select, { target: { value: 'section' } });
    await waitFor(async () => expect((await loadStore()).settings.completed).toBe('section'));
  });

  it('chooses a dashboard theme and links back to the dashboard', async () => {
    render(<Settings />);
    const dusk = await screen.findByRole('button', { name: /Dusk Lullaby/ });
    fireEvent.click(dusk);
    await waitFor(async () => expect((await loadStore()).settings.theme).toBe('dusk-lullaby'));
    expect(screen.getByRole('link', { name: 'Back to dashboard' }).getAttribute('href')).toContain('/dashboard.html');
  });

  it('feedback link points to FEEDBACK_URL constant', async () => {
    render(<Settings />);
    await waitFor(() => screen.getByRole('link', { name: 'Send feedback' }));
    expect((screen.getByRole('link', { name: 'Send feedback' }) as HTMLAnchorElement).href).toBe('https://forms.gle/test');
  });

  it('links to the diagnostics tool and shows the version', async () => {
    render(<Settings />);
    await waitFor(() => screen.getByRole('link', { name: 'Diagnostics' }));
    expect(screen.getByText('Version 1.0.0')).toBeTruthy();
    expect((screen.getByRole('link', { name: 'Diagnostics' }) as HTMLAnchorElement).href).toContain('/diagnostics.html');
  });

  it('non-course entries are listed unchecked; checking one shows it', async () => {
    render(<Settings />);
    await waitFor(() => screen.getByRole('checkbox', { name: 'Show Fall 2026 ISS Training WL' }));
    const box = screen.getByRole('checkbox', { name: 'Show Fall 2026 ISS Training WL' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await waitFor(async () => expect((await loadStore()).userState.shown).toEqual({ 'brightspace:3': true }));
  });

  it('reading platforms: automatic by default with no window option', async () => {
    render(<Settings />);
    await waitFor(() => row('CS 18000'));
    const select = screen.getByRole('combobox', { name: /Read homework pages from your platforms/ }) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Automatically, in the background', 'Only when I click Refresh', 'Never']);
    expect(select.value).toBe('auto');
    expect(screen.queryByRole('checkbox', { name: /minimized window/ })).toBeNull();
    expect(screen.getByText(/without creating tabs or windows/)).toBeTruthy();
    fireEvent.change(select, { target: { value: 'off' } });
    await waitFor(async () => expect((await loadStore()).settings.visits).toBe('off'));
  });
});

describe('Settings: class schedule', () => {
  const FEED = 'https://timetable.example.edu/Timetabling/calendar?q=abc';
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.spyOn(browser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    await seed();
  });

  it('opens the Scheduling Assistant once its site is allowed, for DueBoard to take the schedule from it', async () => {
    const request = vi.spyOn(browser.permissions, 'request').mockResolvedValue(true as never);
    const send = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue(true as never);
    render(<Settings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Get my schedule from MyPurdue' }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'captureSchedule' }));
    expect(request).toHaveBeenCalledWith({ origins: ['https://timetable.mypurdue.purdue.edu/*'] });
    expect(await screen.findByText(/Scheduling Assistant opened in a new tab/)).toBeTruthy();
  });

  it('does not open it without site access', async () => {
    vi.spyOn(browser.permissions, 'request').mockResolvedValue(false as never);
    const send = vi.spyOn(browser.runtime, 'sendMessage');
    render(<Settings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Get my schedule from MyPurdue' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/permission/);
    expect(send).not.toHaveBeenCalled();
  });

  it("asks for a pasted link's site, then has the background read it", async () => {
    const request = vi.spyOn(browser.permissions, 'request').mockResolvedValue(true as never);
    const send = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ ok: true, count: 5 } as never);
    render(<Settings />);
    const input = await screen.findByLabelText('Calendar link');
    fireEvent.change(input, { target: { value: FEED.replace('https://', 'webcal://') } });
    fireEvent.click(screen.getByRole('button', { name: 'Add schedule' }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'setSchedule', url: FEED }));
    expect(request).toHaveBeenCalledWith({ origins: ['https://timetable.example.edu/*'] });
  });

  it('explains why a link was not added', async () => {
    vi.spyOn(browser.permissions, 'request').mockResolvedValue(true as never);
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ ok: false, error: 'not_calendar' } as never);
    render(<Settings />);
    fireEvent.change(await screen.findByLabelText('Calendar link'), { target: { value: FEED } });
    fireEvent.click(screen.getByRole('button', { name: 'Add schedule' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/didn't return a calendar/);
  });

  it('does not read the link when site access is refused, or when it is not a link', async () => {
    vi.spyOn(browser.permissions, 'request').mockResolvedValue(false as never);
    const send = vi.spyOn(browser.runtime, 'sendMessage');
    render(<Settings />);
    const input = await screen.findByLabelText('Calendar link');
    fireEvent.change(input, { target: { value: 'my schedule' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add schedule' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/https:\/\//);
    fireEvent.change(input, { target: { value: FEED } });
    fireEvent.click(screen.getByRole('button', { name: 'Add schedule' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/permission/));
    expect(send).not.toHaveBeenCalled();
  });

  it('shows the saved schedule and removes it', async () => {
    await patchStore({
      classSchedule: {
        url: FEED,
        readAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
        events: [{ uid: '1', summary: 'CS 18000 Lec', start: { wall: { y: 2026, mo: 9, d: 1, h: 9, mi: 30, s: 0 }, tz: null, allDay: false }, minutes: 50, exdates: [] }],
        error: { at: new Date().toISOString(), reason: 'network' },
      },
    });
    render(<Settings />);
    expect(await screen.findByText('1 class · Sep 1 – Sep 1 · updated 2 h ago')).toBeTruthy();
    expect(screen.getByText(/Last update failed: Couldn't reach that link/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove schedule' }));
    await waitFor(async () => expect((await loadStore()).classSchedule).toBeUndefined());
  });
});
