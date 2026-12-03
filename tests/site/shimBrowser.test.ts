import { browser } from '../../src/site/demo/shims/browser';

describe('the in-memory browser used by the demo', () => {
  beforeEach(() => browser.storage.local.clear());

  it('stores, reads and removes values', async () => {
    await browser.storage.local.set({ a: 1, b: { c: 2 } });
    expect(await browser.storage.local.get(['a', 'b', 'missing'])).toEqual({ a: 1, b: { c: 2 } });
    expect(await browser.storage.local.get('a')).toEqual({ a: 1 });
    expect(await browser.storage.local.get(null)).toEqual({ a: 1, b: { c: 2 } });
    await browser.storage.local.remove('a');
    expect(await browser.storage.local.get('a')).toEqual({});
  });

  it('returns copies, so callers cannot change stored data by accident', async () => {
    await browser.storage.local.set({ b: { c: 2 } });
    const r = (await browser.storage.local.get('b')) as { b: { c: number } };
    r.b.c = 99;
    expect(await browser.storage.local.get('b')).toEqual({ b: { c: 2 } });
  });

  it('tells onChanged listeners about local changes until they unsubscribe', async () => {
    const seen = vi.fn();
    browser.storage.onChanged.addListener(seen);
    await browser.storage.local.set({ a: 1 });
    expect(seen).toHaveBeenCalledWith({ a: { newValue: 1 } }, 'local');
    browser.storage.onChanged.removeListener(seen);
    await browser.storage.local.set({ a: 2 });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('never reaches an extension', async () => {
    await expect(browser.runtime.sendMessage({ type: 'sync' })).resolves.toBeNull();
    await expect(browser.permissions.contains({ origins: ['https://x/*'] })).resolves.toBe(false);
    expect(browser.runtime.getURL('/options.html')).toBe('/options.html');
  });

  it('answers any other API without throwing', async () => {
    const anyBrowser = browser as unknown as { tabs: { query(q: object): Promise<unknown> }; runtime: { onMessage: { addListener(f: () => void): void } } };
    await expect(anyBrowser.tabs.query({})).resolves.toBeUndefined();
    expect(() => anyBrowser.runtime.onMessage.addListener(() => {})).not.toThrow();
  });
});
