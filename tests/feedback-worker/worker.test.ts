// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env, type KV } from '../../src/feedback-worker/index';

const CHROME = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const memoryKv = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k) ?? null, put: async (k, v) => void data.set(k, v) };
};
let env: Env;
const github = vi.fn<typeof fetch>();
const post = (body: unknown, origin = CHROME, ip = '203.0.113.9') =>
  worker.fetch(
    new Request('https://w.example/report', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
  );
const valid = { category: 'broken', message: 'It broke', from: 'dashboard', version: '1.7.0' };

beforeEach(() => {
  env = { GITHUB_TOKEN: 'ghp_secret', GITHUB_REPO: 'Yokiwa/dueboard-feedback', ALLOWED_EXTENSION_IDS: 'abcdefghijklmnopabcdefghijklmnop, other', RATE: memoryKv() };
  github.mockReset();
  github.mockImplementation(async () => new Response(JSON.stringify({ number: 17 }), { status: 201 }));
  vi.stubGlobal('fetch', github);
});

describe('feedback worker', () => {
  it('answers preflight for an allowed Chrome origin', async () => {
    const res = await worker.fetch(new Request('https://w.example/report', { method: 'OPTIONS', headers: { origin: CHROME } }), env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(CHROME);
    expect(res.headers.get('access-control-allow-methods')).toBe('POST');
    expect(res.headers.get('access-control-allow-headers')).toBe('content-type');
  });

  it('refuses an unknown origin with 403', async () => {
    expect((await post(valid, 'https://evil.example')).status).toBe(403);
    expect((await post(valid, 'chrome-extension://someoneelse')).status).toBe(403);
    expect(github).not.toHaveBeenCalled();
  });

  it('accepts any moz-extension origin', async () => {
    const res = await post(valid, 'moz-extension://1234-5678');
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('moz-extension://1234-5678');
  });

  it('answers 404 for other paths and methods', async () => {
    const res = await worker.fetch(new Request('https://w.example/other', { method: 'POST', headers: { origin: CHROME }, body: '{}' }), env);
    expect(res.status).toBe(404);
    expect((await worker.fetch(new Request('https://w.example/report', { headers: { origin: CHROME } }), env)).status).toBe(404);
  });

  it('rejects bad JSON and invalid payloads with 400', async () => {
    expect((await post('{nope')).status).toBe(400);
    const res = await post({ ...valid, category: 'spam' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: 'rejected' });
  });

  it('rejects a malformed report with 400, with CORS headers', async () => {
    const res = await post({ ...valid, report: { error: 'Error: boom' } });
    expect(res.status).toBe(400);
    expect(res.headers.get('access-control-allow-origin')).toBe(CHROME);
    expect(github).not.toHaveBeenCalled();
  });

  it('answers 500 with CORS headers when something unexpected fails', async () => {
    const body = new ReadableStream({ start: (c) => c.error(new Error('stream broke')) });
    const req = new Request('https://w.example/report', { method: 'POST', headers: { origin: CHROME }, body, duplex: 'half' } as RequestInit);
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(500);
    expect(res.headers.get('access-control-allow-origin')).toBe(CHROME);
    expect(await res.json()).toEqual({ ok: false, error: 'unavailable' });
  });

  it('rejects a body over 64 KB with 413', async () => {
    expect((await post({ ...valid, message: 'x'.repeat(70_000) })).status).toBe(413);
  });

  it('returns 429 after 5 reports in 10 minutes from one address', async () => {
    for (let i = 0; i < 5; i++) expect((await post(valid)).status).toBe(200);
    const res = await post(valid);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, error: 'rate_limited' });
    expect((await post(valid, CHROME, '198.51.100.1')).status).toBe(200);
  });

  it('does not store the address itself', async () => {
    await post(valid);
    const kv = env.RATE as ReturnType<typeof memoryKv>;
    expect([...kv.data.keys()].join(' ')).not.toContain('203.0.113.9');
  });

  it('creates the issue and returns its number', async () => {
    const res = await post({ ...valid, email: 'a@b.co' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, id: 17 });
    expect(github).toHaveBeenCalledTimes(1);
    const [url, init] = github.mock.calls[0]!;
    expect(url).toBe('https://api.github.com/repos/Yokiwa/dueboard-feedback/issues');
    const h = new Headers(init!.headers);
    expect(h.get('authorization')).toBe('Bearer ghp_secret');
    expect(h.get('user-agent')).toBe('dueboard-feedback');
    const sent = JSON.parse(String(init!.body));
    expect(sent.title).toBe('[broken] It broke');
    expect(sent.labels).toEqual(['broken', 'v1.7.0']);
    expect(sent.body).toContain('a@b.co');
  });

  it('hides GitHub errors behind 502 unavailable', async () => {
    github.mockResolvedValue(new Response('{"message":"Bad credentials ghp_secret"}', { status: 401 }));
    const res = await post(valid);
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: false, error: 'unavailable' });
    expect(text).not.toContain('credentials');
  });
});
