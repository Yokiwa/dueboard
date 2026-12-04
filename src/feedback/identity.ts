import { BS_BASE } from '../core/links';
import { getJson } from '../connectors/http';

/**
 * What identifies the student, asked from Brightspace only while a read report is built and used only to redact it.
 * DueBoard does not store these. Signed out or offline: an empty list, and the report is built without it.
 */
export async function studentSecrets(fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<string[]> {
  // One deadline for the whole lookup, so a slow or signed-out Brightspace delays the report by 10 s at most.
  const deadline = AbortSignal.timeout(10_000);
  const bounded: typeof fetch = (url, init) => fetchImpl(url, { ...init, signal: deadline });
  try {
    const versions = await getJson(`${BS_BASE}/d2l/api/versions/`, bounded);
    if (!Array.isArray(versions)) return [];
    const lp = versions.find((v) => v?.ProductCode === 'lp')?.LatestVersion;
    if (typeof lp !== 'string' || !/^\d+\.\d+$/.test(lp)) return [];
    const who = (await getJson(`${BS_BASE}/d2l/api/lp/${lp}/users/whoami`, bounded)) as Record<string, unknown> | null;
    if (!who || typeof who !== 'object') return [];
    return [who.FirstName, who.LastName, who.UniqueName, who.Identifier].filter((v) => v !== undefined && v !== null && String(v).trim() !== '').map(String);
  } catch {
    return [];
  }
}

/** Browser name with major version, and OS family, from a user agent string. Nothing more specific. */
export function describeBrowser(ua: string): { browser: string; os: string } {
  const pick = (re: RegExp, name: string) => {
    const m = re.exec(ua);
    return m ? `${name} ${m[1]}` : undefined;
  };
  const browser = pick(/Edg\/(\d+)/, 'Edge') ?? pick(/Firefox\/(\d+)/, 'Firefox') ?? pick(/Chrome\/(\d+)/, 'Chrome') ?? 'unknown';
  const os = /CrOS/.test(ua)
    ? 'ChromeOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'unknown';
  return { browser, os };
}
