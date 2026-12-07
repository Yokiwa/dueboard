import { MAX_BODY_BYTES, validatePayload } from '../feedback/payload';
import { issueFor, siteIssueFor } from './issue';
import { SITE_MAX_BYTES, validateSitePayload } from '../feedback/sitePayload';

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
  /** Per-address and daily counters. Without it there is no rate limit (local testing only). */
  RATE?: KV;
  /** Secret salt for hashing addresses (a Worker secret); a fixed default otherwise. */
  RATE_SALT?: string;
  /** Reports per UTC day from everyone together; default 300. */
  DAILY_CAP?: string;
  /** Web origins whose forms may post to /site, comma-separated; default the DueBoard website. */
  SITE_ORIGINS?: string;
  /** Website forms per UTC day from everyone together, counted apart from extension reports; default 100. */
  SITE_DAILY_CAP?: string;
}

// Per sender. Generous, since a campus network can put many students behind one address.
const LIMITS = [
  { name: '10m', windowMs: 10 * 60_000, max: 10 },
  { name: 'day', windowMs: 86_400_000, max: 50 },
];
const DAY_MS = 86_400_000;
const DEFAULT_DAILY_CAP = 300;
const DEFAULT_SITE_DAILY_CAP = 100;
const DEFAULT_SITE_ORIGINS = 'https://yokiwa.github.io';

/** The website's own forms (school requests, the uninstall page) post to /site from the site's origin. */
function allowedSiteOrigin(origin: string | null, env: Env): string | null {
  if (!origin) return null;
  const list = (env.SITE_ORIGINS ?? DEFAULT_SITE_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean);
  return list.includes(origin) ? origin : null;
}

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

/**
 * The body as text, read until it passes `max` bytes (then null), so a body without a Content-Length can't make the
 * Worker read megabytes before refusing it.
 */
async function readCapped(req: Request, max: number): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** One sender: an IPv4 address, or an IPv6 /64 (one home or phone gets a whole /64). */
export function senderOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** The sender as a salted hash, so the counters never hold an address. */
async function senderKey(ip: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${senderOf(ip)}`));
  return [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Counts this report against the sender's windows and the daily cap; false when one is full. If the counters can't be
 * read or written (KV down or out of quota), reports are let through: losing a student's report is worse than a burst.
 */
async function withinLimits(kv: KV, ip: string, now: number, env: Env, scope: 'report' | 'site' = 'report'): Promise<boolean> {
  try {
    const who = await senderKey(ip, env.RATE_SALT || 'dueboard-feedback');
    const site = scope === 'site';
    const capVar = site ? env.SITE_DAILY_CAP : env.DAILY_CAP;
    const cap = Number(capVar) > 0 ? Number(capVar) : site ? DEFAULT_SITE_DAILY_CAP : DEFAULT_DAILY_CAP;
    // Website forms are public, so they get their own daily total: a flood there can't use up students' reports.
    const prefix = site ? 'rate:site' : 'rate';
    const keys = [
      ...LIMITS.map((l) => ({ max: l.max, ttlMs: l.windowMs, key: `${prefix}:${l.name}:${who}:${Math.floor(now / l.windowMs)}` })),
      { max: cap, ttlMs: DAY_MS, key: `${prefix}:all:${Math.floor(now / DAY_MS)}` },
    ];
    const counts = await Promise.all(keys.map(async (k) => Number((await kv.get(k.key)) ?? '0')));
    if (keys.some((k, i) => counts[i]! >= k.max)) return false;
    await Promise.all(keys.map((k, i) => kv.put(k.key, String(counts[i]! + 1), { expirationTtl: Math.max(60, Math.ceil(k.ttlMs / 1000)) })));
    return true;
  } catch {
    return true;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    let path = '';
    try {
      path = new URL(req.url).pathname;
    } catch {
      /* answered as an unknown path below */
    }
    const isSite = path === '/site';
    const origin = isSite ? allowedSiteOrigin(req.headers.get('origin'), env) : allowedOrigin(req.headers.get('origin'), env);
    // A refused origin can still read the refusal, so an extension with the wrong id says "rejected", not "offline".
    if (!origin) return json(403, { ok: false, error: 'rejected' }, req.headers.get('origin'));
    try {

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
      if (req.method === 'POST' && isSite) return await siteForm(req, env, origin);
      if (req.method !== 'POST' || path !== '/report') return json(404, { ok: false, error: 'rejected' }, origin);

      const declared = Number(req.headers.get('content-length') ?? '0');
      if (declared > MAX_BODY_BYTES) return json(413, { ok: false, error: 'rejected' }, origin);
      const text = await readCapped(req, MAX_BODY_BYTES);
      if (text === null) return json(413, { ok: false, error: 'rejected' }, origin);
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return json(400, { ok: false, error: 'rejected' }, origin);
      }
      const v = validatePayload(raw);
      if (!v.ok) return json(400, { ok: false, error: 'rejected' }, origin);

      if (env.RATE && !(await withinLimits(env.RATE, req.headers.get('cf-connecting-ip') ?? 'unknown', Date.now(), env))) {
        return json(429, { ok: false, error: 'rate_limited' }, origin);
      }

      return await fileIssue(issueFor(v.payload), env, origin);
    } catch {
      // Every answer carries CORS headers, so the page can tell the student what happened.
      return json(500, { ok: false, error: 'unavailable' }, origin);
    }
  },
};

/** POST /site: one website form, checked, counted and filed. */
async function siteForm(req: Request, env: Env, origin: string): Promise<Response> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > SITE_MAX_BYTES) return json(413, { ok: false, error: 'rejected' }, origin);
  const text = await readCapped(req, SITE_MAX_BYTES);
  if (text === null) return json(413, { ok: false, error: 'rejected' }, origin);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json(400, { ok: false, error: 'rejected' }, origin);
  }
  const v = validateSitePayload(raw);
  // A filled-in hidden field is a bot: say yes and file nothing, so it has no reason to try again.
  if (!v.ok && v.error === 'bot') return json(200, { ok: true }, origin);
  if (!v.ok) return json(400, { ok: false, error: 'rejected' }, origin);
  if (env.RATE && !(await withinLimits(env.RATE, req.headers.get('cf-connecting-ip') ?? 'unknown', Date.now(), env, 'site'))) {
    return json(429, { ok: false, error: 'rate_limited' }, origin);
  }
  return fileIssue(siteIssueFor(v.payload), env, origin);
}

/** Files the issue in the private repository; 200 with its number, or 502. */
async function fileIssue(issue: { title: string; body: string; labels: string[] }, env: Env, origin: string): Promise<Response> {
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
}
