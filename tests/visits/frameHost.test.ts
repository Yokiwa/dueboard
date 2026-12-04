import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFrameHost } from '../../src/visits/frame/host';
import type { FrameResult, FrameVisitRequest } from '../../src/visits/frame/protocol';

const ORIGIN = 'chrome-extension://abc123';
const n = (i: number) => i.toString(16).padStart(32, '0');
const found = { title: 'HW 7', dueAt: '2026-11-10T23:59:00.000Z', evidence: 'Due 11/10' };
const req = (o: Partial<FrameVisitRequest> = {}): FrameVisitRequest => ({ token: 't1', url: 'https://www.aleks.com/hw', mode: 'due', platform: 'aleks', titles: [{ key: 'k', title: 'HW 7' }], ...o });

type Win = { parent: unknown; postMessage: ReturnType<typeof vi.fn> };
const win = (parent: unknown): Win => ({ parent, postMessage: vi.fn() });

/**
 * The host's iframes live in a detached element: happy-dom prints a DOMException for every iframe it is asked to load
 * into the document, and these tests never need a page to load.
 */
const holder = document.createElement('div');
const fakeDoc = { createElement: (t: string) => document.createElement(t), body: holder, querySelectorAll: (s: string) => holder.querySelectorAll(s) } as unknown as Document;

function setup() {
  const host = createFrameHost(fakeDoc);
  const iframes = () => [...holder.querySelectorAll('iframe')] as HTMLIFrameElement[];
  /** Gives the iframe of the visit a fake window whose parent is the host window. */
  const child = (i = 0): Win => {
    const f = iframes()[i]!;
    const w = win(window);
    Object.defineProperty(f, 'contentWindow', { value: w, configurable: true });
    return w;
  };
  const hello = (source: unknown, nonce: string, origin = ORIGIN) => host.onPost({ data: { dueboard: 'hello', nonce }, source, origin });
  const send = (nonce: string, message: unknown) => host.onMessage({ type: 'frameMessage', nonce, message });
  const frame = (nonce: string, url: string, top = false) => send(nonce, { type: 'visitFrame', frameUrl: url, top });
  return { host, iframes, child, hello, send, frame };
}

describe('frame host', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 7, 12, 0));
    holder.innerHTML = '';
  });
  afterEach(() => vi.useRealTimers());

  it.each(['available', 'closed'] as const)('resolves a Pearson homework that is %s from the exact MyLab row', async (access) => {
    const { host, child, hello, iframes } = setup();
    const origin = 'https://mylab.pearson.com';
    const result = host.visit(req({ mode: 'launch', launch: { title: 'Lesson 29', pearsonId: '729260160' } }));
    hello(child(), n(1), origin);
    const sendAccess = (path: string) => host.onMessage({ type: 'framePearsonHomework', nonce: n(1), frameUrl: origin + path, access });
    expect(sendAccess('/Student/Home.aspx')).toBe(false);
    expect(sendAccess('/Student/DoAssignments.aspx?view=all')).toBe(true);
    await expect(result).resolves.toMatchObject(access === 'closed' ? { status: 'assignment_closed' } : {
      status: 'assignment', assignmentUrl: origin + '/Student/IntegratedAssignmentOverview.aspx?homeworkId=729260160',
    });
    expect(iframes()).toHaveLength(0);
  });

  it('hands off a Wiley assignment only after its launcher was followed in the same frame or a child', async () => {
    const { host, child, hello, iframes } = setup();
    const origin = 'https://education.wiley.com';
    const start = origin + '/was/ui/v2/lti-tool-launcher/index.html';
    const player = origin + '/was/ui/v2/assessment-player-launcher/index.html';
    const finish = origin + '/was/homework/15';
    const result = host.visit(req({ mode: 'launch', launch: { title: 'HW 15' } }));
    const root = child();
    const launcher = win(root);
    hello(launcher, n(1), origin);
    hello(win(root), n(2), origin);
    hello(win(launcher), n(3), origin);
    const ready = (nonce: string, url: string) => host.onMessage({ type: 'frameLaunchReady', nonce, url });
    expect(host.onMessage({ type: 'frameLaunchStep', nonce: n(3), step: 'open-assignment-player', frameUrl: player })).toBe(false);
    expect(host.onMessage({ type: 'frameLaunchStep', nonce: n(1), step: 'open-assignment', frameUrl: start })).toBe(true);
    expect(ready(n(2), finish)).toBe(false);
    expect(host.onMessage({ type: 'frameLaunchStep', nonce: n(3), step: 'open-assignment-player', frameUrl: player })).toBe(true);
    expect(ready(n(3), finish + '?launchToken=opaque')).toBe(false);
    expect(ready(n(3), finish)).toBe(true);
    await expect(result).resolves.toMatchObject({ status: 'assignment', assignmentUrl: finish });
    expect(iframes()).toHaveLength(0);
  });

  it('hands off a direct publisher assignment when the trusted reader verifies it without a launcher button', async () => {
    const { host, child, hello } = setup();
    const origin = 'https://digital.wwnorton.com';
    const result = host.visit(req({ mode: 'launch', launch: { title: 'InQuizitive: Chapter 4' } }));
    hello(child(), n(1), origin);
    expect(host.onMessage({ type: 'frameLaunchReady', nonce: n(1), url: 'https://example.org/chapter4' })).toBe(false);
    expect(host.onMessage({ type: 'frameLaunchReady', nonce: n(1), url: origin + '/activities/chapter4' })).toBe(true);
    await expect(result).resolves.toMatchObject({ status: 'assignment', assignmentUrl: origin + '/activities/chapter4' });
  });

  it('hands off a unique same-origin assignment link without reading the destination in a frame', async () => {
    const { host, child, hello } = setup();
    const origin = 'https://digital.wwnorton.com';
    const result = host.visit(req({ mode: 'launch', launch: { title: 'InQuizitive: Chapter 4' } }));
    hello(child(), n(1), origin);
    const link = { type: 'frameLaunchLink', nonce: n(1), via: 'anchor', frameUrl: origin + '/course' };
    expect(host.onMessage({ ...link, url: 'https://www.aleks.com/assignment/4' })).toBe(false);
    expect(host.onMessage({ ...link, url: origin + '/activity/4?token=one-time' })).toBe(false);
    expect(host.onMessage({ ...link, url: origin + '/activity/4' })).toBe(true);
    await expect(result).resolves.toMatchObject({ status: 'assignment', assignmentUrl: origin + '/activity/4' });
  });

  it('accepts a Wiley popup destination only from the approved launcher frame', async () => {
    const { host, child, hello } = setup();
    const origin = 'https://education.wiley.com';
    const frameUrl = origin + '/was/ui/v2/lti-tool-launcher/index.html';
    const url = origin + '/was/homework/15';
    const result = host.visit(req({ mode: 'launch', launch: { title: 'HW15' } }));
    const root = child();
    hello(root, n(1), origin);
    const popup = { type: 'frameLaunchLink', nonce: n(1), via: 'wiley-popup', frameUrl };
    expect(host.onMessage({ ...popup, url })).toBe(false);
    expect(host.onMessage({ type: 'frameLaunchStep', nonce: n(1), step: 'open-assignment', frameUrl })).toBe(true);
    expect(host.onMessage({ ...popup, url: origin + '/was/assessment-player-launcher/index.html' })).toBe(false);
    expect(host.onMessage({ ...popup, url })).toBe(true);
    await expect(result).resolves.toMatchObject({ status: 'assignment', assignmentUrl: url });
  });

  it('adds one iframe with the url and a name, and removes it when the visit ends', async () => {
    const { host, iframes, child, hello, send } = setup();
    let result: FrameResult | undefined;
    const p = host.visit(req()).then((r) => (result = r));
    expect(iframes().length).toBe(1);
    expect(iframes()[0]!.src).toBe('https://www.aleks.com/hw');
    expect(iframes()[0]!.name).toBe('dueboard-t1');
    expect(iframes()[0]!.width).toBe('1280');
    expect(iframes()[0]!.height).toBe('900');
    // Sandboxed so that no page in it can open a tab or window, whatever way it tries; it keeps its own origin
    // (scripts, forms and cookies work as usual) and may not navigate the extension page.
    expect(iframes()[0]!.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-forms');
    hello(child(), n(1));
    send(n(1), { type: 'visitFound', found, frameUrl: 'https://www.aleks.com/hw', top: false });
    await p;
    expect(result!.status).toBe('found');
    expect(iframes().length).toBe(0);
  });

  it('binds a hello from the iframe window or a nested frame, answers with an ack, and ignores everything else', async () => {
    const { host, child, hello } = setup();
    void host.visit(req());
    const direct = child();
    const nested = win(win(direct));
    const stranger = win(win(window));
    hello(direct, n(1), ORIGIN);
    hello(nested, n(2), ORIGIN);
    hello(stranger, n(3));
    host.onPost({ data: { dueboard: 'hello', nonce: 'short' }, source: direct, origin: ORIGIN });
    host.onPost({ data: { dueboard: 'hi', nonce: n(4) }, source: direct, origin: ORIGIN });
    host.onPost({ data: null, source: direct, origin: ORIGIN });
    host.onPost({ data: { dueboard: 'hello', nonce: n(5) }, source: undefined, origin: ORIGIN });
    expect(direct.postMessage).toHaveBeenCalledWith({ dueboard: 'ack', nonce: n(1) }, ORIGIN);
    expect(nested.postMessage).toHaveBeenCalledWith({ dueboard: 'ack', nonce: n(2) }, ORIGIN);
    expect(stranger.postMessage).not.toHaveBeenCalled();
    expect(direct.postMessage).toHaveBeenCalledTimes(1);
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).not.toBeNull();
    expect(host.onMessage({ type: 'frameConfig', nonce: n(2) })).not.toBeNull();
    for (const nonce of [n(3), n(4), n(5), n(6), 'unknown']) expect(host.onMessage({ type: 'frameConfig', nonce })).toBeNull();
  });

  it('does not walk more than 10 levels to find the iframe', () => {
    const { host, child, hello } = setup();
    void host.visit(req());
    let w: Win = child();
    for (let i = 0; i < 10; i++) w = win(w);
    hello(w, n(1));
    expect(w.postMessage).not.toHaveBeenCalled();
    hello(win(win(child())), n(2));
  });

  it('does not rebind a nonce that is already bound', () => {
    const { host, child, hello } = setup();
    void host.visit(req());
    const w = child();
    hello(w, n(1));
    hello(w, n(1));
    expect(w.postMessage).toHaveBeenCalledTimes(1);
  });

  it('answers frameConfig for a bound nonce, undefined for other messages', () => {
    const { host, child, hello } = setup();
    void host.visit(req({ mode: 'due' }));
    hello(child(), n(1));
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).toEqual({ mode: 'due', platform: 'aleks', allowOpen: true, titles: [{ key: 'k', title: 'HW 7' }] });
    expect(host.onMessage({ type: 'sync' })).toBeUndefined();
    expect(host.onMessage('x')).toBeUndefined();
    expect(host.onMessage(null)).toBeUndefined();
  });

  it('allowOpen is false outside due mode', async () => {
    const { host, child, hello } = setup();
    void host.visit(req({ mode: 'syllabus', titles: undefined }));
    hello(child(), n(1));
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).toMatchObject({ mode: 'syllabus', allowOpen: false, titles: [] });
  });

  it('allowOpen is true on sign-in visits (Pearson opens MyLab from a link meant for a new tab)', () => {
    const { host, child, hello } = setup();
    void host.visit(req({ mode: 'session', platform: 'pearson', titles: undefined }));
    hello(child(), n(1));
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).toMatchObject({ mode: 'session', allowOpen: true });
  });

  it('ends blocked when no hello arrives in 20 s', async () => {
    const { host, iframes } = setup();
    const p = host.visit(req());
    await vi.advanceTimersByTimeAsync(19_999);
    expect(iframes().length).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toEqual({ status: 'blocked', listed: [], frames: [], clicked: [], pages: [] });
    expect(iframes().length).toBe(0);
  });

  it('honours helloMs and readMs from the request', async () => {
    const { host } = setup();
    const p = host.visit(req({ helloMs: 1_000 }));
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(p).resolves.toMatchObject({ status: 'blocked' });
  });

  it('ends blocked when only Brightspace pages answer, helloMs + readMs after the start', async () => {
    const { host, child, hello, frame } = setup();
    const p = host.visit(req());
    hello(child(), n(1));
    frame(n(1), 'https://purdue.brightspace.com/d2l/le/content/1');
    await vi.advanceTimersByTimeAsync(41_999);
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toMatchObject({ status: 'blocked', frames: [{ url: 'https://purdue.brightspace.com/d2l/le/content/1', top: false }] });
  });

  it('ends signed_out when the direct child shows a sign-in page', async () => {
    const { host, child, hello, frame } = setup();
    const p = host.visit(req());
    hello(child(), n(1));
    frame(n(1), 'https://login.purdue.edu/idp/profile/SAML2');
    await expect(p).resolves.toMatchObject({ status: 'signed_out' });
  });

  it('allows the hidden Brightspace recovery target to reach its home page', async () => {
    const { host, child, hello, frame } = setup();
    const p = host.visit(req({ mode: 'session', platform: 'brightspace', url: 'https://purdue.brightspace.com/d2l/home', helloMs: 5, readMs: 5 }));
    hello(child(), n(1));
    frame(n(1), 'https://purdue.brightspace.com/d2l/home');
    await vi.advanceTimersByTimeAsync(11);
    await expect(p).resolves.toMatchObject({ status: 'landed', host: 'purdue.brightspace.com' });
  });

  it('ignores a sign-in page in a nested frame', async () => {
    const { host, child, hello, frame } = setup();
    const p = host.visit(req());
    hello(win(child()), n(1));
    frame(n(1), 'https://login.purdue.edu/idp/profile/SAML2');
    await vi.advanceTimersByTimeAsync(42_000);
    await expect(p).resolves.toMatchObject({ status: 'blocked' });
  });

  it('found: ends at once with host and landed from the latest non-Brightspace direct frame', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req());
    hello(child(), n(1));
    frame(n(1), 'https://purdue.brightspace.com/d2l/x');
    frame(n(1), 'https://www.aleks.com/a/b');
    frame(n(1), 'https://www.aleks.com/hw7');
    send(n(1), { type: 'visitFound', found, frameUrl: 'https://www.aleks.com/hw7', top: false });
    await expect(p).resolves.toMatchObject({ status: 'found', found, host: 'www.aleks.com', landed: 'https://www.aleks.com/hw7' });
  });

  it('found from a nested frame counts too, host from the direct child', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req());
    const direct = child();
    hello(direct, n(1));
    hello(win(direct), n(2));
    frame(n(1), 'https://www.aleks.com/outer');
    send(n(2), { type: 'visitFound', found, frameUrl: 'https://cdn.aleks.com/inner', top: false });
    await expect(p).resolves.toMatchObject({ status: 'found', host: 'www.aleks.com', landed: 'https://www.aleks.com/outer' });
  });

  it('none: no answer at all, readMs after the first non-Brightspace hello', async () => {
    const { host, child, hello, frame } = setup();
    const p = host.visit(req());
    hello(child(), n(1));
    await vi.advanceTimersByTimeAsync(5_000);
    frame(n(1), 'https://www.aleks.com/hw7');
    await vi.advanceTimersByTimeAsync(21_999);
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toMatchObject({ status: 'none', host: 'www.aleks.com' });
  });

  it('session mode ends landed at the first non-Brightspace direct frame', async () => {
    const { host, child, hello, frame } = setup();
    const p = host.visit(req({ mode: 'session' }));
    hello(child(), n(1));
    frame(n(1), 'https://purdue.brightspace.com/d2l/x');
    frame(n(1), 'https://www.aleks.com/hw7');
    await expect(p).resolves.toMatchObject({ status: 'landed', host: 'www.aleks.com', landed: 'https://www.aleks.com/hw7' });
  });

  it('reads the platform page Brightspace embeds in its launch page (a nested frame)', async () => {
    const { host, child, hello, frame } = setup();
    const p = host.visit(req());
    const direct = child();
    hello(direct, n(1));
    hello(win(direct), n(2));
    frame(n(1), 'https://purdue.brightspace.com/d2l/lti/orgUnit/1/link/2/componentLaunch');
    frame(n(2), 'https://www.gradescope.com/courses/1');
    // The read window starts at the nested landing: readMs later the visit ends none, not blocked.
    await vi.advanceTimersByTimeAsync(22_000);
    await expect(p).resolves.toMatchObject({ status: 'none', host: 'www.gradescope.com', landed: 'https://www.gradescope.com/courses/1' });
  });

  it('a nested landing follows the embedded tool from page to page', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req());
    const direct = child();
    hello(direct, n(1));
    hello(win(direct), n(2));
    hello(win(win(direct)), n(3));
    frame(n(1), 'https://purdue.brightspace.com/d2l/lti/x/componentLaunch');
    frame(n(2), 'https://lti.education.wiley.com/oidc/return');
    frame(n(3), 'https://education.wiley.com/was/player');
    send(n(3), { type: 'visitFound', found, frameUrl: 'https://education.wiley.com/was/player', top: false });
    await expect(p).resolves.toMatchObject({ status: 'found', host: 'education.wiley.com', landed: 'https://education.wiley.com/was/player' });
  });

  it('a platform page in the iframe itself wins over frames nested in it', async () => {
    const { host, child, hello, frame } = setup();
    const p = host.visit(req());
    const direct = child();
    hello(direct, n(1));
    hello(win(direct), n(2));
    frame(n(1), 'https://www.aleks.com/hw7');
    frame(n(2), 'https://ads.example.com/banner');
    await vi.advanceTimersByTimeAsync(22_000);
    await expect(p).resolves.toMatchObject({ status: 'none', host: 'www.aleks.com', landed: 'https://www.aleks.com/hw7' });
  });

  it('session mode waits for the platform session host (Pearson: mylab.pearson.com), nested or not', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ mode: 'session', platform: 'pearson' }));
    const direct = child();
    hello(direct, n(1));
    hello(win(direct), n(2));
    frame(n(1), 'https://purdue.brightspace.com/d2l/lti/x/componentLaunch');
    frame(n(2), 'https://interop.pearson.com/security/login');
    frame(n(2), 'https://interop.pearson.com/launch');
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(done).toBe(false);
    frame(n(2), 'https://mylab.pearson.com/Student/DoAssignments.aspx');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(done).toBe(false);
    send(n(2), { type: 'visitSessionReady', html: '<table class="assignement-list-table"></table>', frameUrl: 'https://mylab.pearson.com/Student/DoAssignments.aspx' });
    await expect(p).resolves.toMatchObject({ status: 'landed', host: 'mylab.pearson.com' });
  });

  it("session mode keeps waiting on MyLab's launch address (/api/...), which hands off once more", async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ mode: 'session', platform: 'pearson' }));
    hello(child(), n(1));
    frame(n(1), 'https://mylab.pearson.com/api/v1/courses/1/links/assignments/launch');
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toBe(false);
    frame(n(1), 'https://mylab.pearson.com/Student/DoAssignments.aspx');
    send(n(1), { type: 'visitSessionReady', html: '<table class="assignement-list-table"></table>', frameUrl: 'https://mylab.pearson.com/Student/DoAssignments.aspx' });
    await expect(p).resolves.toMatchObject({ status: 'landed', landed: 'https://mylab.pearson.com/Student/DoAssignments.aspx' });
  });

  it('rejects session data from another host and oversized payloads', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ mode: 'session', platform: 'pearson' }));
    hello(child(), n(1));
    frame(n(1), 'https://mylab.pearson.com/Student/DoAssignments.aspx');
    let finished = false;
    void p.then(() => { finished = true; });
    send(n(1), { type: 'visitSessionReady', html: '<table></table>', frameUrl: 'https://evil.example/Student/DoAssignments.aspx' });
    send(n(1), { type: 'visitSessionReady', html: 'x'.repeat(1_000_001), frameUrl: 'https://mylab.pearson.com/Student/DoAssignments.aspx' });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(finished).toBe(false);
    host.reset();
    await expect(p).resolves.toMatchObject({ status: 'blocked' });
  });

  it('session mode that never reaches the session host ends blocked (the window tries next)', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ mode: 'session', platform: 'pearson' }));
    hello(child(), n(1));
    frame(n(1), 'https://interop.pearson.com/security/login');
    await vi.advanceTimersByTimeAsync(42_000);
    await expect(p).resolves.toMatchObject({ status: 'blocked' });
  });

  it('a MyPurdue sign-in visit gets no open-here script, stays open past the first Timetabling page, and ends landed with what it showed', async () => {
    const { host, child, hello, frame, send } = setup();
    const url = 'https://timetable.mypurdue.purdue.edu/Timetabling/sectioning';
    const p = host.visit(req({ url, mode: 'session', platform: 'mypurdue', titles: undefined }));
    hello(child(), n(1));
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).toMatchObject({ mode: 'session', allowOpen: false });
    frame(n(1), url);
    send(n(1), { type: 'visitSample', frameUrl: url, text: 'Student Scheduling Assistant', buttons: ['Log In'] });
    let settled = false;
    void p.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(40_000);
    await expect(p).resolves.toMatchObject({ status: 'landed', landed: url, pages: [{ text: 'Student Scheduling Assistant', buttons: ['Log In'] }] });
  });

  it('a MyPurdue sign-in visit that never hears from Timetabling still ends blocked', async () => {
    const { host } = setup();
    const p = host.visit(req({ url: 'https://timetable.mypurdue.purdue.edu/Timetabling/sectioning', mode: 'session', platform: 'mypurdue', titles: undefined }));
    await vi.advanceTimersByTimeAsync(21_000);
    await expect(p).resolves.toMatchObject({ status: 'blocked' });
  });

  it('syllabus mode ends with the text lines', async () => {
    const { host, child, hello, send } = setup();
    const p = host.visit(req({ mode: 'syllabus' }));
    hello(child(), n(1));
    send(n(1), { type: 'visitText', lines: ['Oct 14 | Exam 2'], frameUrl: 'https://x.edu/s' });
    await expect(p).resolves.toMatchObject({ status: 'text', lines: ['Oct 14 | Exam 2'] });
  });

  it('collects clicks, samples and listed titles', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req());
    hello(child(), n(1));
    frame(n(1), 'https://www.aleks.com/hw7');
    send(n(1), { type: 'visitClick', label: 'Open', frameUrl: 'https://www.aleks.com/hw7' });
    send(n(1), { type: 'visitSample', frameUrl: 'https://www.aleks.com/hw7', text: 'hello', buttons: ['Open'] });
    send(n(1), { type: 'visitSample', frameUrl: 'https://www.aleks.com/hw7', text: 'hello 2', buttons: [] });
    send(n(1), { type: 'visitListed', listed: [{ key: 'k', found }] });
    send(n(1), { type: 'visitFound', found, frameUrl: 'https://www.aleks.com/hw7', top: false });
    await expect(p).resolves.toMatchObject({
      status: 'found',
      clicked: ['Open (www.aleks.com)'],
      pages: [{ url: 'https://www.aleks.com/hw7', text: 'hello 2', buttons: [] }],
      listed: [{ key: 'k', found }],
      frames: [{ url: 'https://www.aleks.com/hw7', top: false }],
    });
  });

  it('drops malformed messages and messages for unbound nonces', async () => {
    const { host, child, hello, send } = setup();
    const p = host.visit(req());
    hello(child(), n(1));
    send(n(9), { type: 'visitFound', found, frameUrl: 'https://www.aleks.com/hw7', top: false });
    send(n(1), { type: 'visitFound', found: { title: 1, dueAt: 'x', evidence: 'y' }, frameUrl: 'https://www.aleks.com/hw7', top: false });
    send(n(1), { type: 'visitFound', found, frameUrl: 5, top: false });
    send(n(1), { type: 'visitListed', listed: [{ key: 'k', found: { title: 'a' } }] });
    send(n(1), { type: 'visitListed', listed: 'x' });
    send(n(1), { type: 'visitText', lines: [1], frameUrl: 'u' });
    send(n(1), { type: 'whatever' });
    send(n(1), null);
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(p).resolves.toMatchObject({ status: 'blocked', listed: [], frames: [], clicked: [], pages: [] });
  });

  it('60 visits one after another leave no iframes', async () => {
    const { host, iframes, child, hello, send } = setup();
    for (let i = 0; i < 60; i++) {
      const p = host.visit(req({ token: `t${i}` }));
      hello(child(), n(i + 1));
      send(n(i + 1), { type: 'visitFound', found, frameUrl: 'https://www.aleks.com/hw', top: false });
      await p;
    }
    expect(iframes().length).toBe(0);
  });

  it('a nonce does not outlive its visit', async () => {
    const { host, child, hello } = setup();
    const p = host.visit(req());
    hello(child(), n(1));
    await vi.advanceTimersByTimeAsync(60_000);
    await p;
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).toBeNull();
  });

  it('reset removes iframes and resolves pending visits as blocked', async () => {
    const { host, iframes } = setup();
    const a = host.visit(req({ token: 'a' }));
    const b = host.visit(req({ token: 'b' }));
    const stray = document.createElement('iframe');
    stray.name = 'dueboard-stray';
    holder.appendChild(stray);
    expect(iframes().length).toBe(3);
    host.reset();
    await expect(a).resolves.toMatchObject({ status: 'blocked' });
    await expect(b).resolves.toMatchObject({ status: 'blocked' });
    expect(iframes().length).toBe(0);
  });

  it('ignores a hello from a sandboxed frame (origin null) without binding the nonce', () => {
    const { host, child, hello } = setup();
    void host.visit(req());
    const direct = child();
    hello(direct, n(1), 'null');
    expect(direct.postMessage).not.toHaveBeenCalled();
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).toBeNull();
    hello(direct, n(1), ORIGIN);
    expect(direct.postMessage).toHaveBeenCalledTimes(1);
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).not.toBeNull();
  });

  it('leaves no nonce bound when the ack cannot be posted', () => {
    const { host, child, hello } = setup();
    void host.visit(req());
    const direct = child();
    direct.postMessage.mockImplementationOnce(() => {
      throw new Error('detached');
    });
    expect(() => hello(direct, n(1))).not.toThrow();
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).toBeNull();
    hello(direct, n(1));
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).not.toBeNull();
  });
});

describe('frame host: a page that says it has no date', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    holder.innerHTML = '';
  });
  afterEach(() => vi.useRealTimers());

  it('ends none as soon as the landing page reports nothing, without waiting out the read time', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req());
    const direct = child();
    hello(direct, n(1));
    hello(win(direct), n(2));
    frame(n(1), 'https://purdue.brightspace.com/d2l/lti/x/componentLaunch');
    frame(n(2), 'https://www.gradescope.com/courses/1');
    await vi.advanceTimersByTimeAsync(10_000);
    send(n(2), { type: 'visitFound', found: null, frameUrl: 'https://www.gradescope.com/courses/1?x=1', top: false });
    await vi.advanceTimersByTimeAsync(0);
    await expect(p).resolves.toMatchObject({ status: 'none', host: 'www.gradescope.com' });
  });

  it('keeps waiting when the nothing comes from another frame, or after a button was pressed (the next page may come)', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req());
    const direct = child();
    hello(direct, n(1));
    hello(win(direct), n(2));
    frame(n(1), 'https://purdue.brightspace.com/d2l/lti/x/componentLaunch');
    frame(n(2), 'https://education.wiley.com/launcher');
    send(n(1), { type: 'visitFound', found: null, frameUrl: 'https://purdue.brightspace.com/d2l/lti/x/componentLaunch', top: false });
    send(n(2), { type: 'visitClick', label: 'Open Assignment', frameUrl: 'https://education.wiley.com/launcher' });
    send(n(2), { type: 'visitFound', found: null, frameUrl: 'https://education.wiley.com/launcher', top: false });
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(p).resolves.toMatchObject({ status: 'none', clicked: ['Open Assignment (education.wiley.com)'] });
  });
});

describe('frame host: check mode', () => {
  const check = { state: 'done', by: 'score', source: 'ALEKS', score: { text: '18/25', earned: 18, possible: 25, from: 'ALEKS' }, evidence: 'Score: 18/25' };
  beforeEach(() => {
    vi.useFakeTimers();
    holder.innerHTML = '';
  });
  afterEach(() => vi.useRealTimers());

  it('check mode ends checked with the answer', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ mode: 'check' }));
    hello(child(), n(1));
    frame(n(1), 'https://www.aleks.com/hw7');
    send(n(1), { type: 'visitCheck', check, frameUrl: 'https://www.aleks.com/hw7', top: false });
    await expect(p).resolves.toMatchObject({ status: 'checked', check, host: 'www.aleks.com' });
  });

  it('check mode lets the page press its "open the assignment" button', () => {
    const { host, child, hello } = setup();
    void host.visit(req({ mode: 'check' }));
    hello(child(), n(1));
    expect(host.onMessage({ type: 'frameConfig', nonce: n(1) })).toMatchObject({ mode: 'check', allowOpen: true });
  });

  it('check mode with no answer ends none-like after the read time', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ mode: 'check' }));
    hello(child(), n(1));
    frame(n(1), 'https://www.aleks.com/hw7');
    // A date means nothing in check mode.
    send(n(1), { type: 'visitFound', found, frameUrl: 'https://www.aleks.com/hw7', top: false });
    let done = false;
    void p.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(21_000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1_500);
    const r = await p;
    expect(r.status).toBe('none');
    expect(r.check).toBeUndefined();
  });

  it('check mode ends none at once when the landing page reports nothing and nothing was pressed', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ mode: 'check' }));
    hello(child(), n(1));
    frame(n(1), 'https://www.aleks.com/hw7');
    send(n(1), { type: 'visitCheck', check: null, frameUrl: 'https://www.aleks.com/hw7', top: false });
    await vi.advanceTimersByTimeAsync(0);
    await expect(p).resolves.toMatchObject({ status: 'none' });
  });

  it('a visitCheck in due mode is ignored; a visitFound with a check carries it', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req());
    hello(child(), n(1));
    frame(n(1), 'https://www.aleks.com/hw7');
    send(n(1), { type: 'visitCheck', check, frameUrl: 'https://www.aleks.com/hw7', top: false });
    send(n(1), { type: 'visitFound', found, check, frameUrl: 'https://www.aleks.com/hw7', top: false });
    await expect(p).resolves.toMatchObject({ status: 'found', found, check });
  });

  it('drops a malformed check (wrong state, no source, a score without text)', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ mode: 'check', readMs: 1_000 }));
    hello(child(), n(1));
    frame(n(1), 'https://www.aleks.com/hw7');
    send(n(1), { type: 'visitCheck', check: { state: 'maybe', source: 'x' }, frameUrl: 'https://www.aleks.com/hw7', top: false });
    send(n(1), { type: 'visitCheck', check: { state: 'done', by: 'score' }, frameUrl: 'https://www.aleks.com/hw7', top: false });
    send(n(1), { type: 'visitCheck', check: { state: 'done', by: 'score', source: 'x', score: { earned: 1 } }, frameUrl: 'https://www.aleks.com/hw7', top: false });
    send(n(1), { type: 'visitFound', found, check: { state: 'done', by: 'magic', source: 'x' }, frameUrl: 'https://www.aleks.com/hw7', top: false });
    await vi.advanceTimersByTimeAsync(1_000);
    const r = await p;
    expect(r.status).toBe('none');
    expect(r.check).toBeUndefined();
  });

  it('a due-mode visitFound with a malformed check is dropped as a whole', async () => {
    const { host, child, hello, frame, send } = setup();
    const p = host.visit(req({ readMs: 1_000 }));
    hello(child(), n(1));
    frame(n(1), 'https://www.aleks.com/hw7');
    send(n(1), { type: 'visitFound', found, check: { state: 'done', by: 'magic', source: 'x' }, frameUrl: 'https://www.aleks.com/hw7', top: false });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(p).resolves.toMatchObject({ status: 'none' });
  });
});

it('hands off a Wiley launcher anchor without loading its destination in the hidden frame', async () => {
  const { host, child, hello } = setup();
  const origin = 'https://education.wiley.com';
  const frameUrl = origin + '/was/ui/v2/lti-tool-launcher/index.html';
  const result = host.visit(req({ mode: 'launch', launch: { title: 'HW15' } }));
  hello(child(), n(1), origin);
  const link = { type: 'frameLaunchLink', nonce: n(1), via: 'wiley-anchor', frameUrl };
  expect(host.onMessage({ ...link, frameUrl: origin + '/was/course', url: origin + '/was/homework/15' })).toBe(false);
  expect(host.onMessage({ ...link, url: origin + '/was/homework/15?token=ephemeral' })).toBe(false);
  expect(host.onMessage({ ...link, url: origin + '/was/homework/15' })).toBe(true);
  await expect(result).resolves.toMatchObject({ status: 'assignment', assignmentUrl: origin + '/was/homework/15', clicked: [] });
});
