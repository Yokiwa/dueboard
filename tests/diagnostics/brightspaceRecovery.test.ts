import { beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { browser } from 'wxt/browser';
import { saveCampusAndReconnect } from '../../src/diagnostics/brightspaceRecovery';
import { loadStore, patchStore } from '../../src/storage/store';
import { sendToBackground } from '../../src/ui/messaging';

vi.mock('../../src/ui/messaging', () => ({ sendToBackground: vi.fn() }));
beforeEach(() => { fakeBrowser.reset(); vi.mocked(sendToBackground).mockReset(); });

it('persists the chosen public provider before automatically retrying the existing sync', async () => {
  vi.mocked(sendToBackground).mockImplementation(async () => {
    expect((await loadStore()).brightspaceSso).toBe('purdue');
    return { brightspace: 'ok' };
  });
  expect(await saveCampusAndReconnect('purdue')).toBe('connected');
  expect(sendToBackground).toHaveBeenCalledExactlyOnceWith({ type: 'sync', trigger: 'manual' });
});

it.each([undefined, 'other', 'https://sso.purdue.edu/?token=private'])('rejects an unsupported campus without storing or retrying', async value => {
  expect(await saveCampusAndReconnect(value)).toBe('invalid');
  expect((await loadStore()).brightspaceSso).toBeUndefined();
  expect(sendToBackground).not.toHaveBeenCalled();
});

it('retains the campus choice and existing error/freshness when verification is still required', async () => {
  const meta = { brightspace: { lastSuccess: '2026-12-04T20:00:00Z', lastError: { at: '2026-12-05T20:00:00Z', reason: 'not_logged_in' } } };
  await patchStore({ syncMeta: meta });
  vi.mocked(sendToBackground).mockResolvedValue({ brightspace: 'not_logged_in' });
  expect(await saveCampusAndReconnect('pfw')).toBe('sign_in');
  expect((await loadStore()).brightspaceSso).toBe('pfw');
  expect((await loadStore()).syncMeta).toEqual(meta);
});

it('keeps the saved choice if the background retry fails', async () => {
  vi.mocked(sendToBackground).mockRejectedValue(new Error('worker unavailable'));
  expect(await saveCampusAndReconnect('purdue')).toBe('retry_failed');
  expect((await loadStore()).brightspaceSso).toBe('purdue');
});

it('does not retry when the campus could not be saved', async () => {
  vi.spyOn(browser.storage.local, 'set').mockRejectedValueOnce(new Error('storage unavailable'));
  await expect(saveCampusAndReconnect('purdue')).rejects.toThrow('storage unavailable');
  expect(sendToBackground).not.toHaveBeenCalled();
});
