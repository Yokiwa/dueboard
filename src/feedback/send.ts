import { CATEGORIES, type Category, type FeedbackPayload } from './payload';

export type SendError = 'offline' | 'timeout' | 'rate_limited' | 'rejected' | 'unavailable';
export type SendResult = { ok: true; id: number } | { ok: false; error: SendError };

/** Posts feedback to the Worker. Never throws: every failure is one of SendError. */
export async function sendFeedback(
  endpoint: string,
  payload: FeedbackPayload,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  timeoutMs = 15_000,
): Promise<SendResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (res.status === 429) return { ok: false, error: 'rate_limited' };
    if (res.status === 400 || res.status === 403 || res.status === 413) return { ok: false, error: 'rejected' };
    if (!res.ok) return { ok: false, error: 'unavailable' };
    const body = (await res.json().catch(() => null)) as { ok?: unknown; id?: unknown } | null;
    return body?.ok === true && typeof body.id === 'number' ? { ok: true, id: body.id } : { ok: false, error: 'unavailable' };
  } catch (e) {
    if (ctrl.signal.aborted) return { ok: false, error: 'timeout' };
    // A TypeError is any failed request (no network, DNS, a refused or unreachable server); only the browser knows which.
    return { ok: false, error: e instanceof TypeError && navigator.onLine === false ? 'offline' : 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export interface FeedbackDraft {
  category: Category;
  message: string;
  email: string;
  attachReport: boolean;
  includeItems: boolean;
}
const KEY = 'feedbackDraft';

export async function loadDraft(): Promise<FeedbackDraft | null> {
  const d = ((await browser.storage.local.get(KEY)) as Record<string, unknown>)[KEY] as Partial<FeedbackDraft> | undefined;
  if (!d || typeof d !== 'object' || !CATEGORIES.includes(d.category as Category) || typeof d.message !== 'string') return null;
  return {
    category: d.category as Category,
    message: d.message,
    email: typeof d.email === 'string' ? d.email : '',
    attachReport: d.attachReport !== false,
    includeItems: d.includeItems === true,
  };
}
export async function saveDraft(d: FeedbackDraft): Promise<void> {
  await browser.storage.local.set({ [KEY]: d });
}
export async function clearDraft(): Promise<void> {
  await browser.storage.local.remove(KEY);
}
