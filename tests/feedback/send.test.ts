import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { clearDraft, loadDraft, saveDraft, sendFeedback, type FeedbackDraft } from '../../src/feedback/send';
import type { FeedbackPayload } from '../../src/feedback/payload';

const payload: FeedbackPayload = { category: 'broken', message: 'It broke', from: 'popup', version: '1.7.0' };
const respond = (status: number, body: string) => vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;

describe('sendFeedback', () => {
  it('returns the issue id on success', async () => {
    const f = respond(200, JSON.stringify({ ok: true, id: 42 }));
    expect(await sendFeedback('https://w.example/report', payload, f)).toEqual({ ok: true, id: 42 });
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(url).toBe('https://w.example/report');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual(payload);
  });
  it('maps 429 to rate_limited and 500 to unavailable', async () => {
    expect(await sendFeedback('u', payload, respond(429, '{"ok":false}'))).toEqual({ ok: false, error: 'rate_limited' });
    expect(await sendFeedback('u', payload, respond(500, 'oops'))).toEqual({ ok: false, error: 'unavailable' });
  });
  it('maps 400 and 403 to rejected', async () => {
    expect(await sendFeedback('u', payload, respond(400, '{}'))).toEqual({ ok: false, error: 'rejected' });
    expect(await sendFeedback('u', payload, respond(403, '{}'))).toEqual({ ok: false, error: 'rejected' });
  });
  it('maps a non-JSON 200 to unavailable', async () => {
    expect(await sendFeedback('u', payload, respond(200, '<html>'))).toEqual({ ok: false, error: 'unavailable' });
    expect(await sendFeedback('u', payload, respond(200, '{"ok":true}'))).toEqual({ ok: false, error: 'unavailable' });
  });
  it('times out', async () => {
    const never = ((_u: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch;
    expect(await sendFeedback('u', payload, never, 10)).toEqual({ ok: false, error: 'timeout' });
  });
  it('maps a network TypeError to offline only when the browser is offline', async () => {
    const down = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    const online = vi.spyOn(navigator, 'onLine', 'get');
    online.mockReturnValue(false);
    expect(await sendFeedback('u', payload, down)).toEqual({ ok: false, error: 'offline' });
    // Online, the same TypeError is an unreachable or refusing server, not the student's connection.
    online.mockReturnValue(true);
    expect(await sendFeedback('u', payload, down)).toEqual({ ok: false, error: 'unavailable' });
    online.mockRestore();
  });
});

describe('draft', () => {
  beforeEach(() => fakeBrowser.reset());
  it('saves, loads and clears the draft', async () => {
    expect(await loadDraft()).toBeNull();
    const d: FeedbackDraft = { category: 'missing', message: 'hi', email: '', attachReport: true, includeItems: false };
    await saveDraft(d);
    expect(await loadDraft()).toEqual(d);
    await clearDraft();
    expect(await loadDraft()).toBeNull();
  });
  it('ignores a malformed stored draft', async () => {
    await fakeBrowser.storage.local.set({ feedbackDraft: { category: 'spam', message: 3 } });
    expect(await loadDraft()).toBeNull();
  });
});
