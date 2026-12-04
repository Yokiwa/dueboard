import { isSignInUrl } from '../core/signIn';

/** The platform says we are not logged in (401/403 or a redirect to a login page). */
export class AuthError extends Error {
  constructor(detail: string, readonly status?: number) {
    super(detail);
    this.name = 'AuthError';
  }
}
/** Any other failure: offline, server error, unexpected body. */
export class NetworkError extends Error {
  constructor(detail: string, readonly status?: number | 'not_json') {
    super(detail);
    this.name = 'NetworkError';
  }
}

async function request(url: string, fetchImpl: typeof fetch): Promise<Response> {
  let res: Response;
  try {
    res = await fetchImpl(url, { credentials: 'include', signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new NetworkError(`${url}: ${String(e)}`);
  }
  if (res.status === 401 || res.status === 403) throw new AuthError(`${url}: HTTP ${res.status}`, res.status);
  if (res.redirected && isSignInUrl(res.url)) {
    const destination = new URL(res.url);
    throw new AuthError(`${url}: redirected to ${destination.origin}${destination.pathname}`);
  }
  if (!res.ok) throw new NetworkError(`${url}: HTTP ${res.status}`, res.status);
  return res;
}

export async function getJson(url: string, fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<unknown> {
  const res = await request(url, fetchImpl);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    // An HTML form pointing to an identity endpoint is explicit auth evidence. A generic HTML error is not.
    for (const form of text.matchAll(/<form\b[^>]*\baction\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
      let action: string;
      try {
        action = new URL(form[1]!, res.url || url).href;
      } catch {
        continue;
      }
      if (isSignInUrl(action)) throw new AuthError(`${url}: sign-in form returned instead of JSON`);
    }
    throw new NetworkError(`${url}: response was not JSON`, 'not_json');
  }
}

export async function getHtml(url: string, fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<string> {
  const res = await request(url, fetchImpl);
  return res.text();
}
