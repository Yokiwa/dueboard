// Real-cookie SSO regression. Every school hostname resolves to a local HTTPS mock; no real credentials or tokens.
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const REPO = path.resolve(__dirname, '../..');
const extension = process.env.DUEBOARD_TEST_EXTENSION || path.join(REPO, '.output/chrome-mv3');
const { createMocks, startServer } = require(path.join(REPO, 'scripts/e2e/mock-sites.cjs'));
const sameSite = process.env.SSO_COOKIE_MODE || 'Lax';
const B = 'https://purdue.brightspace.com';
const I = 'https://sso.purdue.edu';
const launch = `${B}/d2l/lp/auth/saml/initiate-login?entityId=${encodeURIComponent('https://idp.purdue.edu/idp/shibboleth')}`;
const fixtures = createMocks({ scenario: 'background' });
fixtures.state.signedOut = true;
const seen = [];
let credentialPosts = 0;
const html = (body, headers = {}) => ({ status: 200, headers: { 'content-type': 'text/html', ...headers }, body });
const redirect = location => ({ status: 302, headers: { location }, body: '' });
const mocks = { respond(req, via) {
  const u = new URL(req.url);
  if (u.hostname === 'sso.purdue.edu') {
    if (req.method === 'POST') credentialPosts++;
    if (u.pathname === '/seed') return html('<h1>Local SSO cookie control</h1>', { 'set-cookie': `DueBoardSsoProbe=valid; Path=/; Secure; HttpOnly; SameSite=${sameSite}` });
    if (u.pathname === '/idp/profile/SAML2/Redirect/SSO') {
      const authenticated = String(req.headers.cookie || '').includes('DueBoardSsoProbe=valid');
      seen.push(authenticated);
      return authenticated ? redirect(`${B}/callback`) : html('<h1>Verification required</h1><form method="post"><input type="password"><button>Verify</button></form>', { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
    }
  }
  if (u.hostname === 'purdue.brightspace.com') {
    if (u.pathname === '/d2l/lp/auth/saml/initiate-login') return redirect(`${I}/idp/profile/SAML2/Redirect/SSO`);
    if (u.pathname === '/callback') { fixtures.state.signedOut = false; return redirect(`${B}/d2l/home`); }
    if (u.pathname === '/d2l/home') return fixtures.state.signedOut ? redirect(`${B}/d2l/login`) : html('<h1>Brightspace home</h1>');
    if (u.pathname === '/d2l/login') return html('<h1>Choose campus</h1>');
    if (!fixtures.state.signedOut && u.pathname.includes('/content/toc')) return { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ Modules: [] }) };
  }
  return fixtures.respond(req, via);
} };
async function until(read, pass, label, timeout = 90_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const state = await read();
    if (pass(state)) return state;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timeout: ${label}`);
}
let context, server, profile;
(async () => {
  try {
    server = await startServer(mocks);
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dueboard-sso-cookie-profile-'));
    context = await chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', viewport: { width: 1280, height: 800 }, args: [
      `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      `--host-resolver-rules=MAP * 127.0.0.1:${server.port}, EXCLUDE localhost, EXCLUDE 127.0.0.1`, '--ignore-certificate-errors', '--no-proxy-server',
    ] });
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    const local = keys => worker.evaluate(keys => chrome.storage.local.get(keys), keys);
    const id = new URL(worker.url()).host;
    const dashboard = await context.newPage();
    const student = await context.newPage();
    await dashboard.goto(`chrome-extension://${id}/dashboard.html`);
    await until(() => local(['syncMeta', 'visitProgress']), s => s.syncMeta?.brightspace?.lastError && !s.visitProgress, 'initial unauthenticated read');
    await student.goto(`${I}/seed`);
    await student.goto('about:blank');
    await worker.evaluate(async () => {
      await chrome.storage.local.set({ brightspaceSso: 'purdue', settings: { visits: 'auto', syllabus: false, schedule: false } });
      self.__created = [];
      chrome.tabs.onCreated.addListener(t => self.__created.push(`tab:${t.id}`));
      chrome.windows.onCreated.addListener(w => self.__created.push(`window:${w.id}`));
    });
    const dashboardUrl = dashboard.url();
    const report = await dashboard.evaluate(() => chrome.runtime.sendMessage({ type: 'sync', trigger: 'manual' }));
    await until(() => local('visitProgress'), s => !s.visitProgress, 'hidden recovery');
    const hiddenCookieReceived = [...seen];
    const state = await local(['visitLog', 'visitState']);
    const outcomes = (state.visitLog || []).filter(v => v.key === 'brightspace:session').map(v => ({ result: v.result, detail: v.detail, host: v.host, landed: v.landed?.split(/[?#]/)[0] }));
    const created = await worker.evaluate(() => self.__created);
    // A normal top-level request proves the cookie is valid in this exact browser profile.
    fixtures.state.signedOut = true;
    const beforeTop = seen.length;
    await student.goto(launch);
    assert.equal(student.url(), `${B}/d2l/home`, 'the same mock SSO cookie works in a normal tab');
    assert.equal(seen[beforeTop], true);
    assert.equal(dashboard.url(), dashboardUrl);
    assert.equal(credentialPosts, 0);
    assert.deepEqual(created, []);
    console.log(JSON.stringify({ sameSite, hiddenResult: report.brightspace, hiddenCookieReceived, normalTabCookieReceived: seen[beforeTop], outcomes, credentialPosts, extensionCreatedTabsOrWindows: created.length }));
    assert.equal(report.brightspace, 'ok', 'a still-valid SSO cookie should recover Brightspace without an interactive sign-in');

    // Repair the reported live state directly: no captured campus, valid identity session, generic home fallback.
    await until(() => local('visitProgress'), s => !s.visitProgress, 'previous run finished');
    await worker.evaluate(() => chrome.storage.local.remove('brightspaceSso'));
    fixtures.state.signedOut = true;
    await student.goto(`chrome-extension://${id}/diagnostics.html`);
    if (process.env.DUEBOARD_BEFORE_SCREENSHOT) await student.screenshot({ path: process.env.DUEBOARD_BEFORE_SCREENSHOT });
    const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
    const campus = student.getByRole('combobox', { name: 'Brightspace campus' });
    await campus.waitFor({ timeout: 5_000 });
    await student.getByText(manifest.version_name ?? manifest.version, { exact: true }).waitFor();
    assert.equal(await campus.inputValue(), '');
    const oldSuccess = (await local('syncMeta')).syncMeta?.brightspace?.lastSuccess;
    const oldVisits = (await local('visitLog')).visitLog?.length || 0;
    await student.getByRole('table').waitFor();
    const oldRows = await student.getByRole('row').count();
    await campus.selectOption('purdue');
    await until(() => local(['brightspaceSso', 'syncMeta', 'visitProgress']), s => s.brightspaceSso === 'purdue' &&
      s.syncMeta?.brightspace?.lastSuccess !== oldSuccess && !s.syncMeta?.brightspace?.lastError && !s.visitProgress, 'direct campus choice automatically reconnects');
    const next = await local('visitLog');
    assert.ok(next.visitLog.length > oldVisits);
    assert.ok(next.visitLog.slice(oldVisits).some(v => v.key === 'brightspace:session' && v.opened.includes('/saml/initiate-login') && v.result === 'landed'));
    await student.getByRole('status').filter({ hasText: 'Campus saved. Brightspace reconnected.' }).waitFor();
    // The visit table was mounted before the retry; the new route must appear without a page reload.
    await until(() => student.getByRole('row').count(), count => count > oldRows, 'new visit displayed without reloading Diagnostics');
    await student.getByRole('cell', { name: /saml\/initiate-login.*d2l\/home/ }).first().waitFor();
    if (process.env.DUEBOARD_AFTER_SCREENSHOT) await student.screenshot({ path: process.env.DUEBOARD_AFTER_SCREENSHOT });
    assert.deepEqual(await worker.evaluate(() => self.__created), []);
    assert.equal(credentialPosts, 0);
    console.log('PASS: a direct campus choice persists, automatically uses its SAML entry, reconnects, and updates the open Diagnostics visit table without creating tabs/windows or submitting forms.');
  } finally {
    await context?.close();
    await server?.close();
    if (profile) fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
