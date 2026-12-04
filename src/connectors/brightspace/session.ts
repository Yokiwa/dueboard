import { BS_BASE } from '../../core/links';
import { getJson } from '../http';

/** Positive proof for login actions; redirects, HTML shells, denied access, and offline are not signed in. */
export async function confirmedBrightspaceSession(fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<boolean> {
  const bounded: typeof fetch = (url, init) => fetchImpl(url, { ...init, signal: AbortSignal.timeout(10_000) });
  try {
    const versions = await getJson(`${BS_BASE}/d2l/api/versions/`, bounded);
    if (!Array.isArray(versions)) return false;
    const lp = versions.find(v => v?.ProductCode === 'lp')?.LatestVersion;
    if (typeof lp !== 'string' || !/^\d+\.\d+$/.test(lp)) return false;
    const user = await getJson(`${BS_BASE}/d2l/api/lp/${lp}/users/whoami`, bounded) as { Identifier?: unknown } | null;
    return !!user && /^(?:[1-9]\d*)$/.test(String(user.Identifier ?? ''));
  } catch {
    return false;
  }
}
