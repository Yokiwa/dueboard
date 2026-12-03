import { buildDashboard } from '../../src/core/dashboard';
import { loadStore, onStoreChange, saveSettings, toggleDone } from '../../src/storage/store';
import { resetDemoStore } from '../../src/site/demo/demoStore';

// The demo runs the real store on an in-memory browser (the site build aliases wxt/browser; tests use WXT's fake browser).
const now = new Date('2026-12-02T14:00:00-05:00');

describe('the demo store', () => {
  beforeEach(() => resetDemoStore(now));

  it('starts with the sample courses', async () => {
    expect(buildDashboard(await loadStore(), now).courses).toHaveLength(4);
  });

  it('ticking an item changes the store and notifies listeners', async () => {
    const seen = vi.fn();
    const off = onStoreChange(seen);
    const next = buildDashboard(await loadStore(), now).nextDue!;
    await toggleDone(next.sourceKeys, true);
    expect(buildDashboard(await loadStore(), now).items.find((i) => i.id === next.id)?.doneByUser).toBe(true);
    expect(seen).toHaveBeenCalled();
    off();
  });

  it('resetDemoStore discards changes', async () => {
    const next = buildDashboard(await loadStore(), now).nextDue!;
    await toggleDone(next.sourceKeys, true);
    await resetDemoStore(now);
    expect(buildDashboard(await loadStore(), now).items.find((i) => i.id === next.id)?.doneByUser).toBe(false);
  });

  it('saveSettings changes the theme', async () => {
    await saveSettings({ theme: 'nightowl' });
    expect((await loadStore()).settings.theme).toBe('nightowl');
  });
});
