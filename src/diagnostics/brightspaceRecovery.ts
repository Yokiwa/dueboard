import { isBrightspaceSsoProvider } from '../core/brightspaceSso';
import { patchStore } from '../storage/store';
import { sendToBackground } from '../ui/messaging';

export type CampusRecoveryResult = 'connected' | 'sign_in' | 'retry_failed' | 'invalid';

/** An explicit campus choice repairs missing capture without guessing or marking authentication as successful. */
export async function saveCampusAndReconnect(provider: unknown): Promise<CampusRecoveryResult> {
  if (!isBrightspaceSsoProvider(provider)) return 'invalid';
  await patchStore({ brightspaceSso: provider });
  try {
    const report = await sendToBackground<Record<string, string>>({ type: 'sync', trigger: 'manual' });
    if (report?.brightspace === 'ok') return 'connected';
    return report?.brightspace === 'not_logged_in' ? 'sign_in' : 'retry_failed';
  } catch {
    return 'retry_failed'; // The choice was saved even if the background could not finish the retry.
  }
}
