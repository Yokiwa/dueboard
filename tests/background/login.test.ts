import { describe, it, expect, vi } from 'vitest';
import { loginReturn, beginLogin, beginLoginNewTab, createLoginObserver, onTabUpdated, rememberBrightspaceSso, rememberBrightspaceSsoNavigation } from '../../src/background/login';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { isOwnPageSender } from '../../src/visits/frame/probe';
import { getLoginTab, migrate, setLoginTab } from '../../src/storage/store';

const HOME = 'https://purdue.brightspace.com/d2l/home';
const DASH = 'chrome-extension://abc/dashboard.html?start=1';

describe('remembered Brightspace campus entry', () => {
  const sender = { url: 'https://purdue.brightspace.com/d2l/login?sessionExpired=1', origin: 'https://purdue.brightspace.com', frameId: 0, tab: { id: 7 } };
  it('stores only the public provider choice without changing authentication or snapshots', async () => {
    const save = vi.fn(async () => undefined);
    await expect(rememberBrightspaceSso('purdue', sender, save)).resolves.toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith({ brightspaceSso: 'purdue' });
  });
  it.each([
    undefined, { ...sender, frameId: 1 }, { ...sender, tab: undefined },
    { ...sender, url: 'https://example.org/d2l/login' },
    { ...sender, url: HOME }, { ...sender, origin: 'https://example.org' },
  ])('rejects messages outside the top-level public login page', async from => {
    const save = vi.fn(async () => undefined);
    await expect(rememberBrightspaceSso('purdue', from, save)).resolves.toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
  it('rejects arbitrary provider data', async () => {
    const save = vi.fn(async () => undefined);
    await expect(rememberBrightspaceSso('https://example.org', sender, save)).resolves.toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('campus entry observed by the browser before navigation', () => {
  const entry = (entity: string) => `https://purdue.brightspace.com/d2l/lp/auth/saml/initiate-login?entityId=${encodeURIComponent(entity)}`;
  const navigation = { tabId: 7, frameId: 0, url: entry('https://idp.purdue.edu/idp/shibboleth') };
  it.each([
    ['https://idp.purdue.edu/idp/shibboleth', 'purdue'],
    ['https://casprod.pfw.edu/idp/shibboleth', 'pfw'],
  ])('stores only the public provider for a top-level navigation to %s', async (entity, provider) => {
    const save = vi.fn(async () => undefined);
    await expect(rememberBrightspaceSsoNavigation({ ...navigation, url: entry(entity) }, save)).resolves.toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith({ brightspaceSso: provider });
  });
  it.each([
    { ...navigation, frameId: 1 }, { ...navigation, tabId: -1 }, { ...navigation, tabId: NaN },
    { ...navigation, url: 'https://example.org/d2l/lp/auth/saml/initiate-login?entityId=x' },
    { ...navigation, url: navigation.url + '&SAMLResponse=private' },
    { ...navigation, url: navigation.url + '&entityId=another' },
    { ...navigation, url: entry('https://example.org/idp') },
    { ...navigation, url: navigation.url.replace('https:', 'http:') },
    { ...navigation, url: HOME },
  ])('ignores hidden/embedded requests and anything beyond a public campus entry', async details => {
    const save = vi.fn(async () => undefined);
    await expect(rememberBrightspaceSsoNavigation(details, save)).resolves.toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('observed Brightspace login', () => {
  const store = () => migrate({ syncMeta: { brightspace: { lastError: { at: '2026-12-02T00:00:00Z', reason: 'not_logged_in' } } } });
  it('automatically retries after a verified Brightspace visit, at most once per minute', async () => {
    let now = 0;
    const sync = vi.fn(async () => undefined);
    const signedIn = vi.fn(async () => true);
    const observe = createLoginObserver({ load: async () => store(), signedIn, sync, now: () => now });
    await observe(HOME, true);
    await observe(HOME, true);
    expect(sync).toHaveBeenCalledTimes(1);
    now = 60_001;
    await observe(`${HOME}/123`, true);
    expect(sync).toHaveBeenCalledTimes(2);
  });
  it('does not mistake an unverified page or an incomplete load for authentication', async () => {
    const sync = vi.fn(async () => undefined);
    const observe = createLoginObserver({ load: async () => store(), signedIn: async () => false, sync, now: () => 0 });
    await observe(HOME, true);
    await observe(HOME, false);
    await observe('https://login.microsoftonline.com/', true);
    expect(sync).not.toHaveBeenCalled();
  });
  it('does not lose the successful login event while an earlier probe is still finishing', async () => {
    let finish!: (value: boolean) => void;
    const signedIn = vi.fn<() => Promise<boolean>>().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(true);
    const sync = vi.fn(async () => undefined);
    const observe = createLoginObserver({ load: async () => store(), signedIn, sync, now: () => 0 });
    const first = observe(HOME, true);
    await vi.waitFor(() => expect(signedIn).toHaveBeenCalledTimes(1));
    await observe(HOME, true);
    finish(false);
    await first;
    expect(signedIn).toHaveBeenCalledTimes(2);
    expect(sync).toHaveBeenCalledTimes(1);
  });
});

describe('loginReturn', () => {
  it('is true for Brightspace pages that are not sign-in pages', () => {
    expect(loginReturn(`${HOME}`)).toBe(true);
    expect(loginReturn(`${HOME}/123`)).toBe(true);
  });
  it('is false for sign-in pages, other sites and nothing', () => {
    expect(loginReturn('https://purdue.brightspace.com/d2l/login')).toBe(false);
    for (const path of ['/d2l/lp/auth/login/ProcessLoginActions.d2l', '/d2l/lp/auth/saml/Login', '/d2l/lp/auth/twofactor/Verify', '/d2l/le/content/1/viewContent/2/View', '/d2l/homework'])
      expect(loginReturn(`https://purdue.brightspace.com${path}`)).toBe(false);
    expect(loginReturn('https://login.purdue.edu/idp/profile/SAML2/Redirect/SSO')).toBe(false);
    expect(loginReturn('https://api-1234.duosecurity.com/frame/web/v1/auth')).toBe(false);
    expect(loginReturn('https://example.com/d2l/home')).toBe(false);
    expect(loginReturn(undefined)).toBe(false);
  });
});

describe('beginLogin', () => {
  it('does nothing when already signed in', async () => {
    const deps = { signedIn: vi.fn(async () => true), navigate: vi.fn(async () => undefined), remember: vi.fn(async () => undefined) };
    expect(await beginLogin(5, deps)).toEqual({ signedIn: true });
    expect(deps.navigate).not.toHaveBeenCalled();
    expect(deps.remember).not.toHaveBeenCalled();
  });
  it('navigates and remembers the tab when signed out', async () => {
    const deps = { signedIn: vi.fn(async () => false), navigate: vi.fn(async () => undefined), remember: vi.fn(async () => undefined) };
    expect(await beginLogin(5, deps)).toEqual({ signedIn: false });
    expect(deps.navigate).toHaveBeenCalledWith(5, HOME);
    expect(deps.remember).toHaveBeenCalledWith(5);
  });
});

describe('beginLoginNewTab', () => {
  it('opens no tab when signed in', async () => {
    const deps = { signedIn: vi.fn(async () => true), createTab: vi.fn(async () => ({ id: 9 })), remember: vi.fn(async () => undefined) };
    expect(await beginLoginNewTab(deps)).toEqual({ signedIn: true });
    expect(deps.createTab).not.toHaveBeenCalled();
  });
  it('opens the Brightspace home page and remembers the tab when signed out', async () => {
    const deps = { signedIn: vi.fn(async () => false), createTab: vi.fn(async () => ({ id: 9 })), remember: vi.fn(async () => undefined) };
    expect(await beginLoginNewTab(deps)).toEqual({ signedIn: false });
    expect(deps.createTab).toHaveBeenCalledWith(HOME);
    expect(deps.remember).toHaveBeenCalledWith(9);
  });
});

describe('isOwnPageSender', () => {
  it('accepts a popup sender with no tab', () => {
    expect(isOwnPageSender({ url: 'chrome-extension://abc/popup.html' }, 'chrome-extension://abc/')).toBe(true);
  });
});

describe('onTabUpdated', () => {
  const T0 = 1_000_000;
  const mk = (remembered: { id: number; at: number } | undefined, now = T0) => ({ remembered: vi.fn(async () => remembered), navigate: vi.fn(async () => undefined), remember: vi.fn(async () => undefined), dashboardUrl: DASH, now: () => now });
  it('sends the remembered tab to the dashboard once it lands on a return page', async () => {
    const deps = mk({ id: 5, at: T0 });
    await onTabUpdated(5, `${HOME}/1`, true, deps);
    expect(deps.navigate).toHaveBeenCalledWith(5, DASH);
    expect(deps.remember).toHaveBeenCalledWith(null);
  });
  it('ignores other tabs, incomplete loads and sign-in pages', async () => {
    for (const [id, url, done] of [[6, HOME, true], [5, HOME, false], [5, 'https://purdue.brightspace.com/d2l/login', true], [5, 'https://login.purdue.edu/x', true]] as const) {
      const deps = mk({ id: 5, at: T0 });
      await onTabUpdated(id, url, done, deps);
      expect(deps.navigate).not.toHaveBeenCalled();
      expect(deps.remember).not.toHaveBeenCalled();
    }
  });
  it('still redirects just under 15 minutes', async () => {
    const deps = mk({ id: 5, at: T0 }, T0 + 14 * 60_000);
    await onTabUpdated(5, HOME, true, deps);
    expect(deps.navigate).toHaveBeenCalledWith(5, DASH);
  });
  it('ignores and clears an entry older than 15 minutes', async () => {
    const deps = mk({ id: 5, at: T0 }, T0 + 15 * 60_000 + 1);
    await onTabUpdated(5, HOME, true, deps);
    expect(deps.navigate).not.toHaveBeenCalled();
    expect(deps.remember).toHaveBeenCalledWith(null);
  });
});

describe('login tab storage', () => {
  it('remembers and forgets a tab', async () => {
    fakeBrowser.reset();
    expect(await getLoginTab()).toBeUndefined();
    await setLoginTab(7);
    expect((await getLoginTab())?.id).toBe(7);
    expect(typeof (await getLoginTab())?.at).toBe('number');
    await setLoginTab(null);
    expect(await getLoginTab()).toBeUndefined();
  });
});
