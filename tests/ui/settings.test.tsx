import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { browser } from 'wxt/browser';

vi.mock('../../src/ui/config', () => ({ FEEDBACK_ENDPOINT: 'https://feedback.example/report', feedbackPageUrl: (from: string) => `chrome-extension://test/feedback.html?from=${from}` }));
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

  it('Help offers Run setup again', async () => {
    render(<Settings />);
    const link = await screen.findByRole('link', { name: 'Run setup again' });
    expect(link.getAttribute('href')).toMatch(/\/dashboard\.html\?setup=again$/);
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
    // The only choices offered as radios are the dashboard's layout and palette.
    expect(screen.getAllByRole('radiogroup')).toEqual([screen.getByRole('radiogroup', { name: 'Layout' }), screen.getByRole('radiogroup', { name: 'Palette' })]);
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

  it('shows a previously hidden course after it is merged into another card', async () => {
    render(<Settings />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Show Physics Lab' }));
    await waitFor(async () => expect((await loadStore()).userState.hidden['gradescope:9']).toBe(true));
    fireEvent.change(screen.getByLabelText('Merge Physics Lab into'), { target: { value: 'brightspace:2' } });
    const show = () => screen.getByRole('checkbox', { name: 'Show PHYS 17200' }) as HTMLInputElement;
    await waitFor(() => expect(show().checked).toBe(false));
    fireEvent.click(show());
    await waitFor(() => expect(show().checked).toBe(true));
    expect((await loadStore()).userState.hidden).toEqual({});
  });

  it('keeps same-code courses separate across reloads and lets the student restore automatic matching', async () => {
    await saveSnapshot('gradescope', {
      syncedAt: 'x', partial: [], items: [], links: [],
      courses: [{ source: 'gradescope', sourceCourseId: '9', name: 'Physics Lab', code: 'PHYS 17200', url: 'g9' }],
    });
    const count = () => screen.getAllByRole('checkbox', { name: 'Show PHYS 17200' }).length;
    const select = () => screen.getByLabelText('Merge Physics Lab into') as HTMLSelectElement;
    const view = render(<Settings />);
    await screen.findByLabelText('Merge Physics Lab into');
    expect(count()).toBe(1);
    fireEvent.change(select(), { target: { value: (screen.getByRole('option', { name: 'Keep separate' }) as HTMLOptionElement).value } });
    await waitFor(() => expect(count()).toBe(2));
    view.unmount();
    render(<Settings />);
    await screen.findByLabelText('Merge Physics Lab into');
    expect(count()).toBe(2);
    expect(select().selectedOptions[0]?.textContent).toBe('Keep separate');
    fireEvent.change(select(), { target: { value: '' } });
    await waitFor(() => expect(count()).toBe(1));
    expect((await loadStore()).userState.merges).toEqual({});
  });

  it('chooses a dashboard theme and links back to the dashboard', async () => {
    render(<Settings />);
    const dusk = await screen.findByRole('radio', { name: /Dusk Lullaby/ });
    fireEvent.click(dusk);
    await waitFor(async () => expect((await loadStore()).settings.theme).toBe('dusk-lullaby'));
    expect(screen.getByRole('link', { name: 'Back to dashboard' }).getAttribute('href')).toContain('/dashboard.html');
  });

  it('chooses the dashboard layout', async () => {
    render(<Settings />);
    fireEvent.click(await screen.findByRole('radio', { name: /Bento/ }));
    await waitFor(async () => expect((await loadStore()).settings.layout).toBe('bento'));
  });

  it('feedback link opens the feedback page from Settings', async () => {
    render(<Settings />);
    await waitFor(() => screen.getByRole('link', { name: 'Send feedback' }));
    expect((screen.getByRole('link', { name: 'Send feedback' }) as HTMLAnchorElement).href).toBe('chrome-extension://test/feedback.html?from=settings');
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
  const FEED = 'https://timetable.mypurdue.purdue.edu/Timetabling/export?output=events.ics&type=person&e:flag=All%20Sessions';
  const ev = { uid: '1', summary: 'CS 18000 Lec', start: { wall: { y: 2026, mo: 9, d: 1, h: 9, mi: 30, s: 0 }, tz: null, allDay: false }, minutes: 50, exdates: [] };
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.spyOn(browser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    await seed();
  });

  it('is on by default and says when the first read will happen', async () => {
    render(<Settings />);
    expect(((await screen.findByRole('checkbox', { name: /class schedule from MyPurdue/ })) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('Your schedule will be read on the next sync.')).toBeTruthy();
  });

  it('shows what was read, and reads again on Update now', async () => {
    await patchStore({ classSchedule: { url: FEED, readAt: new Date(Date.now() - 2 * 3600_000).toISOString(), events: [ev] } });
    const send = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ ok: true, count: 1 } as never);
    render(<Settings />);
    expect(await screen.findByText('1 class · Sep 1 – Sep 1 · updated 2 h ago')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update now' }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'refreshSchedule' }));
  });

  it('offers the Scheduling Assistant immediately after a sign-in error', async () => {
    await patchStore({ classSchedule: { url: FEED, readAt: '', events: [], error: { at: new Date().toISOString(), reason: 'signed_out', since: new Date(Date.now() - 3600_000).toISOString() } } });
    render(<Settings />);
    expect(await screen.findByText(/switch back to that tab to sync/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Scheduling Assistant' })).toBeTruthy();
  });

  it('keeps the classes calm while it signs back in: no "Last update failed"', async () => {
    await patchStore({ classSchedule: { url: FEED, readAt: new Date(Date.now() - 26 * 3600_000).toISOString(), events: [ev], error: { at: new Date().toISOString(), reason: 'signed_out', since: new Date(Date.now() - 2 * 3600_000).toISOString() } } });
    render(<Settings />);
    expect(await screen.findByText(/1 class · Sep 1/)).toBeTruthy();
    expect(screen.getByText(/switch back to that tab to sync/)).toBeTruthy();
    expect(screen.queryByText(/Last update failed/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Open Scheduling Assistant' })).toBeTruthy();
  });

  it('still signed out after 2 days: offers to open the Scheduling Assistant', async () => {
    await patchStore({ classSchedule: { url: FEED, readAt: '', events: [], error: { at: new Date().toISOString(), reason: 'signed_out', since: new Date(Date.now() - 49 * 3600_000).toISOString() } } });
    const create = vi.spyOn(browser.tabs, 'create').mockResolvedValue({} as never);
    render(<Settings />);
    expect(await screen.findByText(/switch back to that tab to sync/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Scheduling Assistant' }));
    expect(create).toHaveBeenCalledWith({ url: 'https://timetable.mypurdue.purdue.edu/Timetabling/sectioning' });
  });

  it('keeps showing the classes when only the last update failed', async () => {
    await patchStore({ classSchedule: { url: FEED, readAt: new Date(Date.now() - 26 * 3600_000).toISOString(), events: [ev], error: { at: new Date().toISOString(), reason: 'network' } } });
    render(<Settings />);
    expect(await screen.findByText(/1 class · Sep 1/)).toBeTruthy();
    expect(screen.getByText(/Last update failed: Couldn't reach MyPurdue/)).toBeTruthy();
  });

  it('turning it off forgets the schedule; turning it on reads it', async () => {
    await patchStore({ classSchedule: { url: FEED, readAt: new Date().toISOString(), events: [ev] } });
    const send = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ skipped: true } as never);
    render(<Settings />);
    const box = await screen.findByRole('checkbox', { name: /class schedule from MyPurdue/ });
    fireEvent.click(box);
    await waitFor(async () => expect((await loadStore()).classSchedule).toBeUndefined());
    expect((await loadStore()).settings.schedule).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'refreshSchedule' }));
    expect((await loadStore()).settings.schedule).toBe(true);
  });
});
