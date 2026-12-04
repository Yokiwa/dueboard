// HW15 regression: isolated Chromium, local HTTPS mocks, no student credentials or live platform requests.
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('node:assert/strict');
const REPO = path.resolve(__dirname, '../..');
const extension = process.env.DUEBOARD_TEST_EXTENSION || path.join(REPO, '.output/chrome-mv3');
const { createMocks, startServer } = require(path.join(REPO, 'scripts/e2e/mock-sites.cjs'));
const B = 'https://purdue.brightspace.com';
const W = 'https://education.wiley.com';
const TITLE = 'PHYS 172H - FA26 - HW15';
const KEY = 'brightspace:topic:15';
const DUE = '2026-12-07T04:59:00.000Z';
const fixtures = createMocks({ scenario: 'background' });
fixtures.state.signedOut = true;
fixtures.state.gradescopeSignedIn = true;
const html = body => ({ status: 200, headers: { 'content-type': 'text/html' }, body });
const json = data => ({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
let continued = 0;
// Add an explicit year only for this browser test's clock independence; unit tests cover the screenshot's omitted year.
const overview = fs.readFileSync(path.join(REPO, 'tests/fixtures/wiley/hw15-overview.html'), 'utf8')
  .replace('<span>Due Sunday, Dec 6 at 11:59 PM (EST)</span>', '<div>Due</div><div>Sunday, Dec 6, 2026</div><div>at 11:59 PM (EST)</div>')
  .replace('<button>CONTINUE ASSIGNMENT</button>', '<button onclick="fetch(\'/must-not-continue\')">CONTINUE ASSIGNMENT</button>');
const mocks = { respond(req, via) {
  const u = new URL(req.url);
  if (u.hostname === 'purdue.brightspace.com' && !fixtures.state.signedOut) {
    if (u.pathname.includes('myenrollments')) return json({ PagingInfo: { HasMoreItems: false }, Items: [{
      OrgUnit: { Id: 103, Name: 'PHYS 17200 Modern Mechanics', Code: 'PHYS-17200' },
      Access: { IsActive: true, CanAccess: true, StartDate: '2026-08-01T00:00:00Z', EndDate: null },
    }] });
    if (u.pathname.endsWith('/103/content/toc')) return json({ Modules: [{ Title: 'Homework', Modules: [], Topics: [{
      TopicId: 15, Title: TITLE, Url: '/d2l/common/dialogs/quickLink/quickLink.d2l?ou=103&type=lti&rcode=W15', TypeIdentifier: 'Link',
    }] }] });
    if (u.pathname.includes('/103/grades/')) return json([]);
    if (u.searchParams.get('rcode') === 'W15') return html(`<h1>Brightspace</h1><iframe src="${W}/was/ui/v2/lti-tool-launcher/index.html"></iframe>`);
  }
  if (u.hostname === 'education.wiley.com') {
    if (u.pathname === '/must-not-continue') { continued++; return html(''); }
    if (u.pathname.includes('lti-tool-launcher')) return html(`<h1>WileyPLUS</h1><button onclick="window.open('${W}/was/ui/v2/assessment-player/index.html?launchId=HW15', '_blank')">Open Assignment</button>`);
    if (u.pathname.includes('assessment-player')) return html(`<div id="root">Loading assignment…</div><script>setTimeout(()=>document.getElementById('root').innerHTML=${JSON.stringify(overview)},500)</script>`);
  }
  return fixtures.respond(req, via);
} };
let server, context, profile;
async function until(read, pass, label, timeout = 120_000) {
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
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dueboard-wiley-hw15-'));
    context = await chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', reducedMotion: 'reduce', timezoneId: 'America/Indiana/Indianapolis', viewport: { width: 1440, height: 1000 }, args: [
      `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      `--host-resolver-rules=MAP * 127.0.0.1:${server.port}, EXCLUDE localhost, EXCLUDE 127.0.0.1`, '--ignore-certificate-errors', '--no-proxy-server',
    ] });
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    const dashboard = await context.newPage();
    const student = await context.newPage(); // Simulates a tab the student already has, never created by the extension.
    await dashboard.goto(`chrome-extension://${id}/dashboard.html`);
    const local = keys => worker.evaluate(keys => chrome.storage.local.get(keys), keys);
    await until(() => local(['syncMeta', 'visitProgress']), s => s.syncMeta?.brightspace?.lastError && !s.visitProgress, 'initial signed-out read');
    await worker.evaluate(async () => {
      await chrome.storage.local.set({ snapshots: {}, captured: {}, completion: {}, syncMeta: {},
        settings: { visits: 'auto', syllabus: false, schedule: false, completed: 'card', windowFallback: false, theme: 'noon-cafe' },
      });
      self.__created = [];
      chrome.tabs.onCreated.addListener(t => self.__created.push(`tab:${t.id}`));
      chrome.windows.onCreated.addListener(w => self.__created.push(`window:${w.id}`));
    });
    fixtures.state.signedOut = false;
    const dashboardUrl = dashboard.url();
    const report = await dashboard.evaluate(() => chrome.runtime.sendMessage({ type: 'sync', trigger: 'auto' }));
    assert.equal(report.brightspace, 'ok');
    const found = await until(() => local(['captured', 'visitProgress', 'completion']), s => s.captured?.[KEY]?.dueAt === DUE && !s.visitProgress, 'automatic HW15 due-date read');
    assert.equal(found.captured[KEY].platform, 'wileyplus');
    assert.equal(found.captured[KEY].via, 'visit');
    assert.ok(found.captured[KEY].evidence.includes('11:59 PM (EST)'));
    await dashboard.getByRole('checkbox', { name: `Mark done: ${TITLE}` }).waitFor();
    assert.equal(await dashboard.getByRole('checkbox', { name: `Mark done: ${TITLE}` }).isChecked(), false);
    assert.equal(await dashboard.getByText(/^No due date(?: ·.*)?$/).count(), 0);
    assert.equal(continued, 0, 'reading the overview did not continue the homework');
    assert.equal(dashboard.url(), dashboardUrl);
    assert.deepEqual(await worker.evaluate(() => self.__created), []);
    console.log('PASS: first automatic sync reads the unbranded Physics launch through nested Wiley frames and a popup handoff; Sunday 11:59 PM EST is stored correctly, partial work stays unchecked, no tabs/windows/navigation.');

    await worker.evaluate(async ({ key, title }) => {
      await chrome.storage.local.set({ captured: { [key]: { itemKey: key, title, dueAt: null, platform: 'wileyplus', via: 'visit', misses: 3, checkedAt: '2026-12-01T20:10:00.000Z' } } });
    }, { key: KEY, title: TITLE });
    // Undated work is intentionally listed only in the course detail, not the weekly course card.
    await dashboard.getByRole('button', { name: 'Open PHYS 17200 details', exact: true }).click();
    const details = dashboard.getByRole('dialog');
    const hw15Checkbox = details.getByRole('checkbox', { name: `Mark done: ${TITLE}` });
    const hw15Row = hw15Checkbox.locator('..');
    await hw15Row.getByText(/^No due date(?: ·.*)?$/).waitFor();
    await student.goto(`${W}/was/ui/v2/assessment-player/index.html?launchId=HW15`);
    await until(() => local('captured'), s => Object.values(s.captured || {}).some(c => c.via === 'opened' && c.dueAt === DUE), 'passive capture from existing student tab');
    await until(() => hw15Row.getByText(/^No due date(?: ·.*)?$/).count(), n => n === 0, 'dashboard repairs the earlier empty visit');
    assert.equal(await hw15Checkbox.isChecked(), false);
    assert.equal(continued, 0);
    assert.equal(dashboard.url(), dashboardUrl);
    assert.deepEqual(await worker.evaluate(() => self.__created), []);
    console.log('PASS: an existing student tab repairs a unique HW15 deadline after three empty reads, without another Refresh, continuing the homework or creating a tab/window.');
  } finally {
    await context?.close();
    await server?.close();
    if (profile) fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
