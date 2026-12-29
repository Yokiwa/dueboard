import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { browser } from 'wxt/browser';

vi.mock('../../src/ui/messaging', () => ({ sendToBackground: vi.fn(async () => null) }));
import { sendToBackground } from '../../src/ui/messaging';
import { ConnectStep } from '../../src/ui/components/setup/ConnectStep';
import { KeepRunningStep } from '../../src/ui/components/setup/KeepRunningStep';
import { AppearanceStep } from '../../src/ui/components/setup/AppearanceStep';
import { SetupDone } from '../../src/ui/components/setup/SetupDone';
import { loadStore, migrate } from '../../src/storage/store';
import { InStep, stepApi } from './setupHarness';

const snap = { syncedAt: 'x', courses: [], items: [], links: [], partial: [] };
const empty = () => migrate({});
const connected = () => migrate({ snapshots: { brightspace: snap } });

describe('Connect step', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.mocked(sendToBackground).mockReset().mockResolvedValue(null);
  });

  it('not connected: the sign-in from the first-run guide, not ready yet', () => {
    const api = stepApi(empty());
    render(<InStep api={api}><ConnectStep /></InStep>);
    expect(screen.getByRole('button', { name: 'Log in to Brightspace' })).toBeTruthy();
    expect(screen.getByText('Everything stays on your computer. Nothing is sent unless you send feedback.')).toBeTruthy();
    expect(api.setReady).toHaveBeenLastCalledWith(false);
  });

  it('signing in sets busy, and a successful first sync advances by itself', async () => {
    vi.mocked(sendToBackground).mockImplementation(async (m: { type: string }) => (m.type === 'beginLogin' ? { signedIn: true } : { brightspace: 'ok' }) as never);
    const api = stepApi(empty());
    const { rerender } = render(<InStep api={api}><ConnectStep /></InStep>);
    fireEvent.click(screen.getByRole('button', { name: 'Log in to Brightspace' }));
    await waitFor(() => expect(api.setBusy).toHaveBeenCalledWith(true));
    await waitFor(() => expect(api.setBusy).toHaveBeenLastCalledWith(false));
    expect(api.next).not.toHaveBeenCalled();
    const after = { ...api, store: connected() };
    rerender(<InStep api={after}><ConnectStep /></InStep>);
    await waitFor(() => expect(api.next).toHaveBeenCalledTimes(1));
  });

  it('signed out of Brightspace since the last sync: offers the sign-in again, and stays ready', () => {
    const store = migrate({
      snapshots: { brightspace: snap },
      syncMeta: { brightspace: { lastSuccess: '2026-12-01T10:00:00Z', lastError: { at: '2026-12-09T10:00:00Z', reason: 'not_logged_in' } } },
    });
    const api = stepApi(store);
    render(<InStep api={api}><ConnectStep /></InStep>);
    expect(screen.queryByText('Connected to Brightspace')).toBeNull();
    expect(screen.getByRole('button', { name: 'Log in to Brightspace' })).toBeTruthy();
    expect(api.setReady).toHaveBeenLastCalledWith(true);
  });

  it('only another platform has synced: offers the Brightspace sign-in', () => {
    const api = stepApi(migrate({ snapshots: { gradescope: snap } }));
    render(<InStep api={api}><ConnectStep /></InStep>);
    expect(screen.queryByText('Connected to Brightspace')).toBeNull();
    expect(screen.getByRole('button', { name: 'Log in to Brightspace' })).toBeTruthy();
  });

  it('already connected: says so and is ready', () => {
    const api = stepApi(connected());
    render(<InStep api={api}><ConnectStep /></InStep>);
    expect(screen.getByText('Connected to Brightspace')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Log in to Brightspace' })).toBeNull();
    expect(api.setReady).toHaveBeenLastCalledWith(true);
    expect(api.next).not.toHaveBeenCalled();
  });

  it('a failed sync offers Try again', async () => {
    vi.mocked(sendToBackground).mockImplementation(async (m: { type: string }) => (m.type === 'beginLogin' ? { signedIn: true } : { brightspace: 'network' }) as never);
    render(<InStep api={stepApi(empty())}><ConnectStep /></InStep>);
    fireEvent.click(screen.getByRole('button', { name: 'Log in to Brightspace' }));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('can restore only Brightspace access and retry without leaving Connect, even after a refusal', async () => {
    const origin = 'https://purdue.brightspace.com/*';
    let granted = false;
    const lookup = vi.spyOn(browser.permissions, 'getAll').mockImplementation(async () => ({ origins: granted ? [origin] : [] }));
    const request = vi.spyOn(browser.permissions, 'request').mockImplementationOnce(async () => false).mockImplementation(async () => {
      granted = true;
      return true;
    });
    vi.mocked(sendToBackground).mockResolvedValue({ brightspace: 'not_logged_in' });
    try {
      const api = stepApi(empty());
      render(<InStep api={api}><ConnectStep /></InStep>);
      const allow = await screen.findByRole('button', { name: 'Allow Brightspace access' });
      expect(request).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: 'Log in to Brightspace' })).toBeNull();
      fireEvent.click(allow);
      expect((await screen.findByRole('alert')).textContent).toContain('purdue.brightspace.com');
      expect(request).toHaveBeenCalledWith({ origins: [origin] });
      expect(sendToBackground).not.toHaveBeenCalled();
      expect(api.next).not.toHaveBeenCalled();
      fireEvent.click(allow);
      await screen.findByText('Brightspace: not signed in yet');
      expect(screen.getByRole('button', { name: 'Log in to Brightspace' })).toBeTruthy();
      expect(sendToBackground).toHaveBeenCalledExactlyOnceWith({ type: 'sync', trigger: 'manual' });
      expect(request).toHaveBeenCalledTimes(2);
      expect(api.next).not.toHaveBeenCalled();
    } finally {
      request.mockRestore();
      lookup.mockRestore();
    }
  });
});

describe('Keep running step', () => {
  beforeEach(() => fakeBrowser.reset());

  it('says it is not confirmed yet until DueBoard has run with Chrome closed', () => {
    render(<InStep api={stepApi(empty())}><KeepRunningStep /></InStep>);
    expect(screen.getByText('Not confirmed yet. Close Chrome tonight and check tomorrow.')).toBeTruthy();
  });

  it('confirms once a sync ran with no window open', () => {
    const store = migrate({ keepRunning: { windowlessAt: '2026-12-10T03:00:00.000Z' } });
    render(<InStep api={stepApi(store)}><KeepRunningStep /></InStep>);
    expect(screen.getByText('DueBoard kept running with Chrome closed.')).toBeTruthy();
  });

  it('opens Chrome settings and counts as a change', async () => {
    const create = vi.spyOn(browser.tabs, 'create').mockResolvedValue({} as never);
    const api = stepApi(empty());
    render(<InStep api={api}><KeepRunningStep /></InStep>);
    fireEvent.click(screen.getByRole('button', { name: 'Open Chrome settings' }));
    expect(create).toHaveBeenCalledWith({ url: 'chrome://settings/system' });
    await waitFor(() => expect(api.markChanged).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });

  it('when Chrome refuses, shows the path with a Copy button', async () => {
    vi.spyOn(browser.tabs, 'create').mockRejectedValue(new Error('Cannot navigate to a chrome:// URL'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<InStep api={stepApi(empty())}><KeepRunningStep /></InStep>);
    fireEvent.click(screen.getByRole('button', { name: 'Open Chrome settings' }));
    const path = 'Settings → System → Continue running background apps when Google Chrome is closed';
    expect(await screen.findByText(path)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith(path);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  });
});

describe('Appearance step', () => {
  beforeEach(() => fakeBrowser.reset());

  it('layout and palette only, no Automatic list', () => {
    render(<InStep api={stepApi(empty())}><AppearanceStep /></InStep>);
    expect(screen.getByRole('radiogroup', { name: 'Layout' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Palette' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Automatic uses' })).toBeNull();
    expect(screen.getByText('Change this any time in Settings → Appearance.')).toBeTruthy();
  });

  it('a choice is saved at once', async () => {
    render(<InStep api={stepApi(empty())}><AppearanceStep /></InStep>);
    fireEvent.click(screen.getByRole('radio', { name: /Bento/ }));
    await waitFor(async () => expect((await loadStore()).settings.layout).toBe('bento'));
  });
});

describe("You're all set", () => {
  it('is a modal with its button focused', () => {
    render(<SetupDone onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: "You're all set" });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open DueBoard' }));
  });

  it('closes on its button, on a click anywhere, and on Escape', () => {
    for (const act of [
      () => fireEvent.click(screen.getByRole('button', { name: 'Open DueBoard' })),
      () => fireEvent.click(screen.getByRole('dialog')),
      () => fireEvent.keyDown(document, { key: 'Escape' }),
    ]) {
      const onClose = vi.fn();
      const { unmount } = render(<SetupDone onClose={onClose} />);
      act();
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount();
    }
  });
});
