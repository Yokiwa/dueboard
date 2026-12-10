import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';

const cfg = vi.hoisted(() => ({ endpoint: 'https://feedback.example/report' }));
vi.mock('../../src/ui/config', () => ({
  get FEEDBACK_ENDPOINT() {
    return cfg.endpoint;
  },
  feedbackPageUrl: (from: string) => `chrome-extension://test/feedback.html?from=${from}`,
}));
vi.mock('../../src/ui/messaging', () => ({ sendToBackground: vi.fn(async () => null) }));
import { App } from '../../src/entrypoints/dashboard/App';
import { PopupApp } from '../../src/entrypoints/popup/App';
import { Settings } from '../../src/entrypoints/options/Settings';
import { patchStore, saveSnapshot } from '../../src/storage/store';

describe('Feedback entry points', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    localStorage.clear();
    cfg.endpoint = 'https://feedback.example/report';
    vi.spyOn(browser.runtime, 'getManifest').mockReturnValue({ version: '1.7.0' } as never);
    vi.spyOn(browser.tabs, 'create').mockResolvedValue({} as never);
    await saveSnapshot('brightspace', { syncedAt: new Date().toISOString(), courses: [], items: [], links: [], partial: [] });
    await patchStore({ setup: { completed: ['connect_v1', 'keep_running_v1', 'appearance_v1'] } });
  });

  it('dashboard header shows Feedback and opens the page with from=dashboard', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send feedback' }));
    expect(browser.tabs.create).toHaveBeenCalledWith({ url: 'chrome-extension://test/feedback.html?from=dashboard' });
  });

  it('popup shows Send feedback with from=popup', async () => {
    render(<PopupApp />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send feedback' }));
    expect(browser.tabs.create).toHaveBeenCalledWith({ url: 'chrome-extension://test/feedback.html?from=popup' });
  });

  it('settings feedback link opens from=settings', async () => {
    render(<Settings />);
    const a = (await screen.findByRole('link', { name: 'Send feedback' })) as HTMLAnchorElement;
    expect(a.href).toBe('chrome-extension://test/feedback.html?from=settings');
  });

  it('no entry point renders when FEEDBACK_ENDPOINT is empty', async () => {
    cfg.endpoint = '';
    render(<App />);
    await screen.findByRole('button', { name: /settings/i });
    expect(screen.queryByRole('button', { name: 'Send feedback' })).toBeNull();
    render(<PopupApp />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /settings/i }).length).toBeGreaterThan(1));
    expect(screen.queryByRole('button', { name: 'Send feedback' })).toBeNull();
    render(<Settings />);
    await screen.findByRole('link', { name: 'Diagnostics' });
    expect(screen.queryByRole('link', { name: 'Send feedback' })).toBeNull();
  });
});
