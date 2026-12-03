import { browser } from 'wxt/browser';
import { demoStore } from './fixture';

/** Replaces whatever the demo holds with the sample courses, placed relative to `now`. */
export async function resetDemoStore(now: Date = new Date()): Promise<void> {
  await browser.storage.local.clear();
  await browser.storage.local.set({ ...demoStore(now) });
}
