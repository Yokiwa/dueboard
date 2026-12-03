import { it, expect } from 'vitest';
import { AuthError, getJson, NetworkError } from '../../src/connectors/http';
import { confirmedBrightspaceSession } from '../../src/connectors/brightspace/session';
import { isSignInUrl } from '../../src/core/signIn';

it('recognizes a Microsoft sign-in redirect as authentication, rather than a broken JSON response', async () => {
  const response = new Response('<html>Sign in to your account</html>');
  Object.defineProperties(response, { redirected: { value: true }, url: { value: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state=private' } });
  await expect(getJson('https://purdue.brightspace.com/d2l/api/lp/1.49/enrollments/myenrollments/', (async () => response) as typeof fetch))
    .rejects.toBeInstanceOf(AuthError);
});

it('requires an authenticated JSON identity rather than a successful HTML login shell', async () => {
  const versions = [{ ProductCode: 'lp', LatestVersion: '1.49' }];
  const fetcher = (body: string): typeof fetch => (async url => new Response(String(url).endsWith('/versions/') ? JSON.stringify(versions) : body)) as typeof fetch;
  expect(await confirmedBrightspaceSession(fetcher('<html>Sign in</html>'))).toBe(false);
  expect(await confirmedBrightspaceSession(fetcher(JSON.stringify({ Identifier: '1234' })))).toBe(true);
  expect(await confirmedBrightspaceSession(fetcher(JSON.stringify({ Identifier: null })))).toBe(false);
  expect(await confirmedBrightspaceSession((async () => { throw new Error('offline'); }) as typeof fetch)).toBe(false);
});

it('matches identity hosts and paths without trusting a query parameter or lookalike host', () => {
  expect(isSignInUrl('https://login.microsoftonline.com/common/oauth2/authorize')).toBe(true);
  expect(isSignInUrl('https://purdue.brightspace.com/d2l/lp/auth/login/ProcessLoginActions.d2l')).toBe(true);
  expect(isSignInUrl('https://login.microsoftonline.com.example.org/')).toBe(false);
  expect(isSignInUrl('https://example.org/course?next=https://login.microsoftonline.com/')).toBe(false);
});

it('recognizes a real sign-in form without misclassifying ordinary HTML or login navigation links', async () => {
  const url = 'https://purdue.brightspace.com/d2l/api/lp/1.49/users/whoami';
  const html = '<html><form method="post" action="/d2l/lp/auth/login/ProcessLoginActions.d2l"><input name="userName"></form></html>';
  await expect(getJson(url, (async () => new Response(html)) as typeof fetch)).rejects.toBeInstanceOf(AuthError);
  await expect(getJson(url, (async () => new Response('<html>Server maintenance <a href="https://login.microsoftonline.com/">Sign in</a></html>')) as typeof fetch)).rejects.toBeInstanceOf(NetworkError);
});
