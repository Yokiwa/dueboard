import { describe, it, expect, vi } from 'vitest';
import { brightspaceLoginPage, brightspaceSsoLaunch, brightspaceSsoProvider } from '../../src/core/brightspaceSso';
import { selectedBrightspaceSso, watchBrightspaceSso } from '../../src/capture/brightspaceSso';

const B = 'https://purdue.brightspace.com';
const launch = (entity: string) => `${B}/d2l/lp/auth/saml/initiate-login?entityId=${encodeURIComponent(entity)}`;
const purdue = launch('https://idp.purdue.edu/idp/shibboleth');
const pfw = launch('https://casprod.pfw.edu/idp/shibboleth');

describe('public Brightspace campus selection', () => {
  it.each([[purdue, 'purdue'], [pfw, 'pfw']])('recognizes the published entry %s', (url, provider) => {
    expect(brightspaceSsoProvider(url)).toBe(provider);
    expect(brightspaceSsoLaunch(provider)).toBe(url);
  });

  it.each([
    purdue.replace('purdue.brightspace.com', 'purdue.brightspace.com.example.org'),
    purdue.replace('https:', 'http:'),
    purdue.replace('https://purdue.', 'https://user:password@purdue.'),
    launch('https://example.org/idp/shibboleth'),
    purdue + '&entityId=other', purdue + '&SAMLResponse=one-time', purdue + '#fragment',
    purdue.replace('/saml/initiate-login', '/saml/initiate-login/other'),
  ])('rejects alternate destinations and authentication payloads: %s', url => {
    expect(brightspaceSsoProvider(url)).toBeUndefined();
  });

  it('does not guess a provider when none is known', () => {
    expect(brightspaceSsoLaunch(undefined)).toBeUndefined();
    expect(brightspaceSsoLaunch('https://example.org')).toBeUndefined();
    expect(brightspaceLoginPage(undefined)).toBe(false);
    expect(brightspaceLoginPage(`${B}/d2l/login?sessionExpired=1&target=%2Fd2l%2Fhome`)).toBe(true);
    expect(brightspaceLoginPage(`${B}/d2l/login-other`)).toBe(false);
  });

  it('learns a real campus anchor through the public page’s shadow component', () => {
    const component = document.createElement('div');
    const shadow = component.attachShadow({ mode: 'open' });
    const a = document.createElement('a');
    a.href = purdue;
    const span = document.createElement('span');
    a.append(span); shadow.append(a);
    const event = { isTrusted: true, composedPath: () => [span, a, shadow, component, document] };
    expect(selectedBrightspaceSso(event, `${B}/d2l/login`)).toBe('purdue');
    expect(selectedBrightspaceSso({ ...event, isTrusted: false }, `${B}/d2l/login`)).toBeUndefined();
    expect(selectedBrightspaceSso(event, `${B}/d2l/home`)).toBeUndefined();
    expect(selectedBrightspaceSso(event, 'https://example.org/d2l/login')).toBeUndefined();
  });

  it('ignores password/login form controls and never reads their values', () => {
    const input = document.createElement('input');
    input.type = 'password';
    const read = vi.spyOn(input, 'value', 'get');
    expect(selectedBrightspaceSso({ isTrusted: true, composedPath: () => [input, document] }, `${B}/d2l/login`)).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
  });

  it('does not attach a selection listener inside a hidden frame', () => {
    const listen = vi.fn();
    const doc = { defaultView: { top: {} }, location: { href: `${B}/d2l/login` }, addEventListener: listen } as unknown as Document;
    watchBrightspaceSso(doc, vi.fn());
    expect(listen).not.toHaveBeenCalled();
  });
});
