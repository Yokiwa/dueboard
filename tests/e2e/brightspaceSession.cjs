// Browser regression for campus-choice recovery. Requires Playwright/Chromium; all school/vendor traffic uses local HTTPS mocks.
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('node:assert/strict');
const REPO = path.resolve(__dirname, '../..');
const extension = process.env.DUEBOARD_TEST_EXTENSION || path.join(REPO, '.output/chrome-mv3');
const { createMocks, startServer } = require(path.join(REPO, 'scripts/e2e/mock-sites.cjs'));
const B = 'https://purdue.brightspace.com';
const entities = { purdue: 'https://idp.purdue.edu/idp/shibboleth', pfw: 'https://casprod.pfw.edu/idp/shibboleth' };
const launch = p => `${B}/d2l/lp/auth/saml/initiate-login?entityId=${encodeURIComponent(entities[p])}`;
const html = (body, headers = {}) => ({ status: 200, headers: { 'content-type': 'text/html', ...headers }, body });
const json = body => ({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const redirect = location => ({ status: 302, headers: { location }, body: '' });
const escape = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const choices = `<a href="${launch('purdue')}"><span>Purdue West Lafayette / Indianapolis</span></a><a href="${launch('pfw')}">Purdue Fort Wayne</a>`;
const chooser = `<d2l-html-block html="${escape(choices)}"></d2l-html-block>
<form action="/never-submit" method="post"><label>Username<input name="username"></label><label>Password<input name="password" type="password"></label><button>Log In</button></form>
<script>customElements.define('d2l-html-block',class extends HTMLElement{connectedCallback(){this.attachShadow({mode:'open'}).innerHTML=this.getAttribute('html')}})</script>`;
const fixtures = createMocks({ scenario: 'background' });
fixtures.state.signedOut = true;
let mode = 'sso';
const launches = [];
let idpScripts = 0, submissions = 0;
const mocks = { respond(req, via) {
  const u = new URL(req.url);
  // Count the actual credential/MFA form endpoints, not Chromium's unrelated Google background requests.
  if (req.method === 'POST' && (u.pathname === '/never-submit' || u.pathname === '/never-submit-mfa')) submissions++;
  if (u.hostname === 'sso.purdue.edu') {
    if (u.pathname === '/must-not-execute') { idpScripts++; return html(''); }
    return html('<form action="/never-submit-mfa" method="post"><input type="password"><button>Verify</button></form><script>fetch("/must-not-execute")</script>', { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
  }
  if (u.hostname === 'purdue.brightspace.com') {
    if (u.pathname === '/d2l/login') return html(chooser);
    if (u.pathname === '/d2l/home') return fixtures.state.signedOut ? redirect(`${B}/d2l/login`) : html('<h1>Brightspace home</h1>');
    if (u.pathname === '/d2l/lp/auth/saml/initiate-login') {
      const provider = Object.keys(entities).find(p => entities[p] === u.searchParams.get('entityId'));
      assert.ok(provider, 'only a published provider is requested');
      launches.push(provider);
      if (mode === 'mfa') return redirect('https://sso.purdue.edu/idp/profile/SAML2/Redirect/SSO');
      fixtures.state.signedOut = false;
      return redirect(`${B}/d2l/home`);
    }
    if (!fixtures.state.signedOut && u.pathname.includes('/content/toc')) return json({ Modules: [] });
  }
  return fixtures.respond(req, via);
} };
let context, server, profile;
async function until(read, pass, label, timeout = 90_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await read();
    if (pass(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${label}`);
}
(async () => {
  try {
    server = await startServer(mocks);
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dueboard-campus-check-'));
    context = await chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', args: [
      `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      `--host-resolver-rules=MAP * 127.0.0.1:${server.port}, EXCLUDE localhost, EXCLUDE 127.0.0.1`, '--ignore-certificate-errors', '--no-proxy-server',
    ] });
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    const dashboard = await context.newPage();
    await dashboard.goto(`chrome-extension://${id}/dashboard.html`);
    const local = keys => worker.evaluate(k => chrome.storage.local.get(k), keys);
    const idle = () => until(() => local('visitProgress'), s => !s.visitProgress, 'sync finished');
    const sync = () => dashboard.evaluate(() => chrome.runtime.sendMessage({ type: 'sync', trigger: 'manual' }));
    await until(() => local(['syncMeta', 'visitProgress']), s => s.syncMeta?.brightspace?.lastError && !s.visitProgress, 'initial signed-out read');
    assert.equal((await local('brightspaceSso')).brightspaceSso, undefined);
    assert.deepEqual(launches, [], 'unknown campus was not guessed');
    const student = await context.newPage();
    await student.goto(`${B}/d2l/login`);
    await student.getByRole('link', { name: 'Purdue West Lafayette / Indianapolis' }).click();
    await until(() => local('brightspaceSso'), s => s.brightspaceSso === 'purdue', 'normal campus click remembered', 7_000);
    await student.waitForURL(`${B}/d2l/home`);
    await until(() => local(['syncMeta', 'visitProgress']), s => s.syncMeta?.brightspace?.lastSuccess && !s.syncMeta.brightspace.lastError && !s.visitProgress, 'real login followed by verified source read');
    await student.goto(`chrome-extension://${id}/diagnostics.html`);
    await student.locator('strong').filter({ hasText: 'Purdue (West Lafayette / Indianapolis / Northwest)' }).waitFor();
    await student.goto('about:blank');
    console.log('PASS: a normal user click through the shadow campus chooser records only the public provider and completes the normal source read.');
    await worker.evaluate(() => {
      self.__created = [];
      chrome.tabs.onCreated.addListener(t => self.__created.push(`tab:${t.id}`));
      chrome.windows.onCreated.addListener(w => self.__created.push(`window:${w.id}`));
    });
    const dashboardUrl = dashboard.url();
    fixtures.state.signedOut = true;
    const beforeLaunches = launches.length;
    assert.equal((await sync()).brightspace, 'ok');
    await idle();
    let state = await local(['syncMeta', 'snapshots', 'visitState', 'visitLog']);
    assert.equal(launches.length, beforeLaunches + 1);
    assert.equal(launches.at(-1), 'purdue');
    assert.equal(state.syncMeta.brightspace.lastError, undefined);
    assert.equal(state.visitState.sessions.brightspace.failures, 0);
    assert.ok(state.visitLog.some(v => v.key === 'brightspace:session' && v.result === 'landed' && v.opened.includes('/saml/initiate-login')));
    assert.equal(dashboard.url(), dashboardUrl);
    assert.deepEqual(await worker.evaluate(() => self.__created), []);
    console.log('PASS: expired Brightspace recovers through the remembered campus entry with a verified data read and no tabs/windows/dashboard navigation.');
    const cached = JSON.stringify(state.snapshots);
    const lastSuccess = state.syncMeta.brightspace.lastSuccess;
    mode = 'mfa'; fixtures.state.signedOut = true;
    assert.equal((await sync()).brightspace, 'not_logged_in');
    await idle();
    state = await local(['syncMeta', 'snapshots']);
    assert.equal(JSON.stringify(state.snapshots), cached);
    assert.equal(state.syncMeta.brightspace.lastSuccess, lastSuccess);
    assert.equal(idpScripts, 0, 'identity-page embedding protection remains effective');
    assert.equal(submissions, 0, 'no password, MFA, or default Log In form was submitted');
    assert.deepEqual(await worker.evaluate(() => self.__created), []);
    assert.equal(dashboard.url(), dashboardUrl);
    console.log('PASS: required MFA remains interactive; identity headers are preserved, no forms are submitted, and cached data/freshness stay unchanged.');
    mode = 'sso';
    await student.goto(`${B}/d2l/login`);
    await student.getByRole('link', { name: 'Purdue Fort Wayne' }).click();
    await until(() => local('brightspaceSso'), s => s.brightspaceSso === 'pfw', 'changed campus choice remembered', 7_000);
    await student.waitForURL(`${B}/d2l/home`);
    await student.goto('about:blank');
    await idle();
    fixtures.state.signedOut = true;
    assert.equal((await sync()).brightspace, 'ok');
    await idle();
    assert.equal(launches.at(-1), 'pfw');
    assert.deepEqual(await worker.evaluate(() => self.__created), []);
    console.log('PASS: Fort Wayne uses its own selected entry; the reader does not assume a campus.');
    await worker.evaluate(() => chrome.storage.local.set({ brightspaceSso: 'https://example.org/not-a-provider' }));
    fixtures.state.signedOut = true;
    const prior = launches.length;
    assert.equal((await sync()).brightspace, 'not_logged_in');
    await idle();
    assert.equal(launches.length, prior, 'unrecognized persisted data did not select any provider');
    assert.equal(submissions, 0);
    assert.deepEqual(await worker.evaluate(() => self.__created), []);
    console.log('PASS: unrecognized or missing campus data causes no provider guessing, credential submission, or visible fallback.');
  } finally {
    await context?.close();
    await server?.close();
    if (profile) fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
