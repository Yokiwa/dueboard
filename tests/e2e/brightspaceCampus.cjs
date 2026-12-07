// Campus selection must survive hidden component internals and immediate redirects. Local mocks only.
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const REPO = path.resolve(__dirname, '../..');
const extension = process.env.DUEBOARD_TEST_EXTENSION || path.join(REPO, '.output/chrome-mv3');
const { createMocks, startServer } = require(path.join(REPO, 'scripts/e2e/mock-sites.cjs'));
const B = 'https://purdue.brightspace.com';
const entries = { purdue: 'https://idp.purdue.edu/idp/shibboleth', pfw: 'https://casprod.pfw.edu/idp/shibboleth' };
const launch = provider => `${B}/d2l/lp/auth/saml/initiate-login?entityId=${encodeURIComponent(entries[provider])}`;
const fixtures = createMocks({ scenario: 'background' });
fixtures.state.signedOut = true;
let chooser = 'closed', posts = 0;
const launches = [];
const html = body => ({ status: 200, headers: { 'content-type': 'text/html' }, body });
const redirect = location => ({ status: 302, headers: { location }, body: '' });
const mocks = { respond(req, via) {
  const u = new URL(req.url);
  if (u.hostname === 'purdue.brightspace.com') {
    if (req.method === 'POST') posts++;
    if (u.pathname === '/d2l/login') {
      if (chooser === 'button') return html(`<button onclick="location.href='${launch('pfw')}'">Purdue Fort Wayne</button>`);
      const content = `<style>a{display:block;height:32px;line-height:32px}</style><a href="${launch('purdue')}">Purdue West Lafayette / Indianapolis</a><a href="${launch('pfw')}">Purdue Fort Wayne</a>`;
      return html(`<d2l-html-block style="display:block;width:500px;height:64px"></d2l-html-block><script>document.querySelector('d2l-html-block').attachShadow({mode:'closed'}).innerHTML=${JSON.stringify(content)}</script>`);
    }
    if (u.pathname === '/d2l/lp/auth/saml/initiate-login') {
      const provider = Object.keys(entries).find(p => entries[p] === u.searchParams.get('entityId'));
      assert.ok(provider, 'only public campus entries are used');
      launches.push(provider);
      fixtures.state.signedOut = false;
      return redirect(`${B}/d2l/home`);
    }
    if (u.pathname === '/d2l/home') return fixtures.state.signedOut ? redirect(`${B}/d2l/login`) : html('<h1>Brightspace home</h1>');
    if (u.pathname === '/nested-campus') return html(`<iframe src="${launch('purdue')}"></iframe>`);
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
  throw new Error(`Timed out: ${label}`);
}
let context, server, profile;
(async () => {
  try {
    server = await startServer(mocks);
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dueboard-campus-navigation-'));
    context = await chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', args: [
      `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      `--host-resolver-rules=MAP * 127.0.0.1:${server.port}, EXCLUDE localhost, EXCLUDE 127.0.0.1`, '--ignore-certificate-errors', '--no-proxy-server',
    ] });
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    const local = keys => worker.evaluate(keys => chrome.storage.local.get(keys), keys);
    const dashboard = await context.newPage();
    const student = await context.newPage(); // Both tabs are created by the test, before recording extension behavior.
    await dashboard.goto(`chrome-extension://${id}/dashboard.html`);
    await until(() => local(['syncMeta', 'visitProgress']), s => s.syncMeta?.brightspace?.lastError && !s.visitProgress, 'initial signed-out read');
    assert.equal((await local('brightspaceSso')).brightspaceSso, undefined);
    assert.deepEqual(launches, [], 'an unknown campus is never guessed');
    await worker.evaluate(async () => {
      await chrome.storage.local.set({ settings: { visits: 'auto', syllabus: false, schedule: false } });
      self.__created = [];
      chrome.tabs.onCreated.addListener(t => self.__created.push(`tab:${t.id}`));
      chrome.windows.onCreated.addListener(w => self.__created.push(`window:${w.id}`));
    });
    const dashboardUrl = dashboard.url();
    await student.goto(`${B}/d2l/login`);
    assert.equal(await student.getByRole('link').count(), 0, 'the closed component does not expose its inner anchor');
    await student.locator('d2l-html-block').click({ position: { x: 20, y: 16 } });
    await student.waitForURL(`${B}/d2l/home`);
    assert.equal(launches.at(-1), 'purdue', 'the user actually navigated through the campus entry');
    await until(() => local('brightspaceSso'), s => s.brightspaceSso === 'purdue', 'campus saved after closed-component click', 7_000);
    await student.goto(`chrome-extension://${id}/diagnostics.html`);
    await student.locator('strong').filter({ hasText: 'Purdue (West Lafayette / Indianapolis / Northwest)' }).waitFor();
    await until(() => local('visitProgress'), s => !s.visitProgress, 'login-triggered sync finished');
    console.log('PASS: a real campus click through a closed component survives an immediate SAML redirect and is shown in Diagnostics.');

    chooser = 'button';
    await student.goto(`${B}/d2l/login`);
    await student.getByRole('button', { name: 'Purdue Fort Wayne' }).press('Enter');
    await student.waitForURL(`${B}/d2l/home`);
    assert.equal(launches.at(-1), 'pfw');
    await until(() => local('brightspaceSso'), s => s.brightspaceSso === 'pfw', 'keyboard button selection saved', 7_000);
    console.log('PASS: a keyboard-selected campus button without an anchor saves the selected provider.');

    await student.goto(`${B}/nested-campus`);
    await student.frameLocator('iframe').getByRole('heading', { name: 'Brightspace home' }).waitFor();
    assert.equal((await local('brightspaceSso')).brightspaceSso, 'pfw', 'an embedded navigation cannot replace the top-level campus choice');
    assert.equal(posts, 0, 'campus observation submits no credentials or forms');
    assert.equal(dashboard.url(), dashboardUrl);
    assert.deepEqual(await worker.evaluate(() => self.__created), []);
    console.log('PASS: embedded campus requests cannot change the choice; observation creates no tabs/windows, navigates no dashboard, and submits no forms.');
  } finally {
    await context?.close();
    await server?.close();
    if (profile) fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
