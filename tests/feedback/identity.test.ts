import { describe, expect, it } from 'vitest';
import { describeBrowser, studentSecrets } from '../../src/feedback/identity';
import { fakeFetch } from '../helpers/fakeFetch';

const BS = 'https://purdue.brightspace.com';
const versions = { body: [{ ProductCode: 'lp', LatestVersion: '1.46' }] };

describe('studentSecrets', () => {
  it('returns name, username and id from whoami', async () => {
    const { impl } = fakeFetch({
      [`${BS}/d2l/api/versions/`]: versions,
      [`${BS}/d2l/api/lp/1.46/users/whoami`]: { body: { FirstName: 'Jane', LastName: 'Doe', UniqueName: 'jdoe', Identifier: '12345', ProfileIdentifier: 'p' } },
    });
    expect(await studentSecrets(impl)).toEqual(['Jane', 'Doe', 'jdoe', '12345']);
  });

  it('returns an empty list when signed out', async () => {
    const { impl } = fakeFetch({
      [`${BS}/d2l/api/versions/`]: versions,
      [`${BS}/d2l/api/lp/1.46/users/whoami`]: { status: 401, body: '<html>Sign in</html>' },
    });
    expect(await studentSecrets(impl)).toEqual([]);
  });

  it('bounds the whole lookup by one deadline, not one per request', async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const { impl } = fakeFetch({
      [`${BS}/d2l/api/versions/`]: versions,
      [`${BS}/d2l/api/lp/1.46/users/whoami`]: { body: { FirstName: 'Jane' } },
    });
    const spy = ((url: string, init?: RequestInit) => {
      signals.push(init?.signal);
      return impl(url, init);
    }) as typeof fetch;
    await studentSecrets(spy);
    expect(signals).toHaveLength(2);
    expect(signals[0]).toBeDefined();
    expect(signals[1]).toBe(signals[0]);
  });

  it('returns an empty list on a network error', async () => {
    const impl = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    expect(await studentSecrets(impl)).toEqual([]);
  });
});

describe('describeBrowser', () => {
  it('names Chrome on macOS', () => {
    expect(describeBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36')).toEqual({ browser: 'Chrome 142', os: 'macOS' });
  });
  it('names Edge on Windows', () => {
    expect(describeBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0')).toEqual({ browser: 'Edge 142', os: 'Windows' });
  });
  it('names Firefox on Linux', () => {
    expect(describeBrowser('Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0')).toEqual({ browser: 'Firefox 145', os: 'Linux' });
  });
  it('names ChromeOS and unknown agents', () => {
    expect(describeBrowser('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36').os).toBe('ChromeOS');
    expect(describeBrowser('something')).toEqual({ browser: 'unknown', os: 'unknown' });
  });
});
