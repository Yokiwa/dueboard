import { MAX_BODY_BYTES, validatePayload } from '../feedback/payload';
import { issueFor } from './issue';

/**
 * DueBoard feedback Worker (Cloudflare). Takes a report the student chose to send from the extension's feedback page and
 * files it as an issue in a private GitHub repository. Deploy: see README.md beside this file.
 */

/** The part of a Workers KV namespace this Worker uses. */
export interface KV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}
export interface Env {
  /** Fine-grained token: Issues read and write on GITHUB_REPO only (a Worker secret). */
  GITHUB_TOKEN: string;
  /** "owner/name" of the private feedback repository. */
  GITHUB_REPO: string;
  /** Chrome extension ids allowed to post, comma-separated. Firefox ids differ per install, so any moz-extension is allowed. */
  ALLOWED_EXTENSION_IDS: string;
  /** Per-address counters. Without it there is no rate limit (local testing only). */
  RATE?: KV;
}

const LIMITS = [
  { name: '10m', windowMs: 10 * 60_000, max: 5 },
  { name: 'day', windowMs: 86_400_000, max: 20 },
];

function allowedOrigin(origin: string | null, env: Env): string | null {
  if (!origin) return null;
  if (/^moz-extension:\/\/[0-9a-f-]+$/i.test(origin)) return origin;
  const ids = env.ALLOWED_EXTENSION_IDS.split(',').map((s) => s.trim()).filter(Boolean);
  return ids.some((id) => origin === `chrome-extension://${id}`) ? origin : null;
}

function json(status: number, body: unknown, origin: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) Object.assign(headers, { 'access-control-allow-origin': origin, vary: 'Origin' });
  return new Response(JSON.stringify(body), { status, headers });
}

/** The address as a salted hash, so the counters never hold an IP address. */
async function addressKey(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`dueboard-feedback:${ip}`));
  return [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Counts this report against each window; false when one is already full. */
async function withinLimits(kv: KV, ip: string, now: number): Promise<boolean> {
  const who = await addressKey(ip);
  const keys = LIMITS.map((l) => ({ ...l, key: `rate:${l.name}:${who}:${Math.floor(now / l.windowMs)}` }));
  const counts = await Promise.all(keys.map(async (k) => Number((await kv.get(k.key)) ?? '0')));
  if (keys.some((k, i) => counts[i]! >= k.max)) return false;
  await Promise.all(keys.map((k, i) => kv.put(k.key, String(counts[i]! + 1), { expirationTtl: Math.max(60, Math.ceil(k.windowMs / 1000)) })));
  return true;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = allowedOrigin(req.headers.get('origin'), env);
    if (!origin) return json(403, { ok: false, error: 'rejected' }, null);
    try {
      const path = new URL(req.url).pathname;

      if (req.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'access-control-allow-origin': origin,
            'access-control-allow-methods': 'POST',
            'access-control-allow-headers': 'content-type',
            'access-control-max-age': '86400',
            vary: 'Origin',
          },
        });
      }
      if (req.method !== 'POST' || path !== '/report') return json(404, { ok: false, error: 'rejected' }, origin);

      const declared = Number(req.headers.get('content-length') ?? '0');
      if (declared > MAX_BODY_BYTES) return json(413, { ok: false, error: 'rejected' }, origin);
      const text = await req.text();
      if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json(413, { ok: false, error: 'rejected' }, origin);
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return json(400, { ok: false, error: 'rejected' }, origin);
      }
      const v = validatePayload(raw);
      if (!v.ok) return json(400, { ok: false, error: 'rejected' }, origin);

      if (env.RATE && !(await withinLimits(env.RATE, req.headers.get('cf-connecting-ip') ?? 'unknown', Date.now()))) {
        return json(429, { ok: false, error: 'rate_limited' }, origin);
      }

      const issue = issueFor(v.payload);
      try {
        const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${env.GITHUB_TOKEN}`,
            accept: 'application/vnd.github+json',
            'user-agent': 'dueboard-feedback',
            'x-github-api-version': '2022-11-28',
            'content-type': 'application/json',
          },
          body: JSON.stringify(issue),
        });
        if (res.status !== 201) return json(502, { ok: false, error: 'unavailable' }, origin);
        const created = (await res.json()) as { number?: unknown };
        if (typeof created.number !== 'number') return json(502, { ok: false, error: 'unavailable' }, origin);
        return json(200, { ok: true, id: created.number }, origin);
      } catch {
        return json(502, { ok: false, error: 'unavailable' }, origin);
      }
    } catch {
      // Every answer carries CORS headers, so the page can tell the student what happened.
      return json(500, { ok: false, error: 'unavailable' }, origin);
    }
  },
};
