import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { browser } from 'wxt/browser';

vi.mock('../../src/ui/messaging', () => ({ sendToBackground: vi.fn(async () => null) }));
import { PopupApp } from '../../src/entrypoints/popup/App';
import { patchStore, saveSettings, saveSnapshot } from '../../src/storage/store';

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

describe('popup', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    localStorage.clear();
  });

  it('shows next due banner, 5 nearest items, Open full dashboard button', async () => {
    await saveSnapshot('brightspace', {
      syncedAt: new Date().toISOString(),
      courses: [{ source: 'brightspace', sourceCourseId: '1', name: 'CS 18000', code: 'CS 18000', url: 'u' }],
      items: Array.from({ length: 7 }, (_, i) => ({
        source: 'brightspace' as const, sourceItemId: `d${i}`, sourceCourseId: '1', title: `HW ${i}`, type: 'assignment' as const,
        dueAt: inHours(2 + i * 24), url: `https://x/${i}`, submitted: false,
      })),
      links: [],
      partial: [],
    });
    const create = vi.spyOn(browser.tabs, 'create').mockResolvedValue({} as never);
    render(<PopupApp />);
    await waitFor(() => expect(screen.getByText('CS 18000 · HW 0')).toBeTruthy());
    expect(screen.getAllByTestId('popup-item').map((el) => el.querySelector('[data-title]')?.textContent)).toEqual(['HW 1', 'HW 2', 'HW 3', 'HW 4', 'HW 5']);
    fireEvent.click(screen.getByRole('button', { name: 'Open full dashboard' }));
    expect(create).toHaveBeenCalledWith({ url: browser.runtime.getURL('/dashboard.html') });
  });

  it('has no Pomodoro timer (removed)', async () => {
    render(<PopupApp />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open full dashboard' })).toBeTruthy());
    expect(screen.queryByRole('group', { name: 'Timer mode' })).toBeNull();
    expect(screen.queryByText(/Pomodoro/i)).toBeNull();
  });

  it('empty state still offers the full dashboard', async () => {
    render(<PopupApp />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open full dashboard' })).toBeTruthy());
    expect(screen.getByText('Nothing to do. Enjoy the break.')).toBeTruthy();
  });

  it('uses the saved dashboard theme', async () => {
    await saveSettings({ theme: 'noon-cafe' });
    render(<PopupApp />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open full dashboard' })).toBeTruthy());
    await waitFor(() => expect(document.body.dataset.theme).toBe('noon-cafe'));
  });
});

describe('popup visit progress', () => {
  beforeEach(() => fakeBrowser.reset());
  it('says when platform pages are being read', async () => {
    await saveSnapshot('brightspace', { syncedAt: new Date().toISOString(), courses: [], items: [], links: [], partial: [] });
    const { setVisitProgress } = await import('../../src/storage/store');
    render(<PopupApp />);
    await setVisitProgress({ done: 2, total: 5 });
    await waitFor(() => expect(screen.getByText('Reading 2 of 5 platform pages…')).toBeTruthy());
    await setVisitProgress(null);
    await waitFor(() => expect(screen.queryByText(/platform pages/)).toBeNull());
  });
});

describe('popup sync phases', () => {
  beforeEach(() => fakeBrowser.reset());
  it('names the phase instead of "Reading 0 of 0 platform pages"', async () => {
    await saveSnapshot('brightspace', { syncedAt: new Date().toISOString(), courses: [], items: [], links: [], partial: [] });
    const { setVisitProgress } = await import('../../src/storage/store');
    render(<PopupApp />);
    await setVisitProgress({ done: 0, total: 0, phase: 'sources' });
    await waitFor(() => expect(screen.getByText('Fetching your courses and assignments from Brightspace…')).toBeTruthy());
    expect(screen.queryByText(/platform pages/)).toBeNull();
    await setVisitProgress({ done: 0, total: 0, phase: 'session' });
    await waitFor(() => expect(screen.getByText('Reconnecting…')).toBeTruthy());
    await setVisitProgress({ done: 0, total: 0, phase: 'syllabus' });
    await waitFor(() => expect(screen.getByText('Reading your course syllabi…')).toBeTruthy());
  });
});

describe('popup settings', () => {
  beforeEach(() => fakeBrowser.reset());
  it('opens DueBoard settings', async () => {
    await saveSnapshot('brightspace', { syncedAt: new Date().toISOString(), courses: [], items: [], links: [], partial: [] });
    const open = vi.fn(async () => undefined);
    (browser.runtime as unknown as { openOptionsPage: unknown }).openOptionsPage = open;
    render(<PopupApp />);
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(open).toHaveBeenCalledOnce();
  });
});
