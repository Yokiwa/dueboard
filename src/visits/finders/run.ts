import { pearsonSessionPage } from '../../connectors/pearson/sessionPage';
import { PEARSON_ASSIGNMENTS_URL } from '../../connectors/pearson/parse';
import { sessionDone } from '../hosts';
import { stripUrl, type VisitMessage } from '../messages';
import type { ListedTitle } from '../frame/protocol';
import { findCompletion } from './completion';
import { findDue, pageLines } from './index';
import { findDueWileyApi, wileyLaunchId, type FetchLike } from './wileyApi';
import type { FoundDue } from './types';
import { findListed } from './listed';
import { buttonLabels, openButton, sessionStep } from './open';
import { platformByHost } from '../../core/platformRegistry';
import { BRIGHTSPACE_HOST } from '../../schools';

export interface FinderWindow {
  document: Document;
  location: { href: string };
  top: unknown;
  /** Set by the visit runner before the finder script is injected. */
  __dueboardMode?: 'due' | 'syllabus' | 'session' | 'check';
  __dueboardPlatform?: string;
  /** Set while this frame is reading, so repeated injections (for late frames) don't start a second reader. */
  __dueboardReading?: boolean;
  /** Set by the runner for homework visits: the reader may press "open the assignment" (see open.ts). */
  __dueboardAllowOpen?: boolean;
  /** Set by the frame reader for homework visits: titles whose dates may be listed on this page (see listed.ts). */
  __dueboardTitles?: ListedTitle[];
  /** Set by the frame reader: this frame is in DueBoard's hidden frames, which have no top page of their own. */
  __dueboardInFrame?: boolean;
  /** The page's own fetch, for platforms read through their JSON (WileyPLUS). Same origin, the student's session. */
  fetch?: FetchLike;
}

/** How long a platform page gets to show its date before its "open the assignment" button is pressed. */
const OPEN_AFTER_MS = 4_000;
/** How long a sign-in visit's page gets to show the link to its next step (Pearson's portal loads slowly). */
const SESSION_STEP_MS = 35_000;
/**
 * Once a platform's JSON gave the date, how long the page still gets to render, so whether the work was handed in (its
 * score) can be read in the same visit.
 */
const PAGE_AFTER_API_MS = 8_000;
/** How long a date on the page waits for the platform's JSON, which is exact, before it is reported instead. */
const API_WAIT_MS = 5_000;

/**
 * Runs in every frame of a visited page. Platforms are mostly single-page apps that render late, so the page is
 * polled. Due mode: report a date as soon as one is found; at the time limit only the top frame reports "nothing".
 * Syllabus mode: once the text has stopped changing, send the page as lines (top frame, or a frame with real content).
 * Check mode: like due mode, but for whether the work is done (a score or a status of its own), never on Brightspace pages
 * (its content topics say "Completed" once viewed, which says nothing about the work).
 * Sends at most one message per frame. Only reads the page.
 */
export function runFinder(win: FinderWindow, send: (m: VisitMessage) => void, opts: { pollMs?: number; maxMs?: number; settleMs?: number } = {}): void {
  if (win.__dueboardReading) return;
  win.__dueboardReading = true;
  const pollMs = opts.pollMs ?? 500;
  const maxMs = opts.maxMs ?? (/^https:\/\/(?:[^/]+\.)?(?:wiley\.com|wileyplus\.com)\//i.test(win.location.href) ? 30_000 : 10_000);
  const settleMs = opts.settleMs ?? 1_500;
  const top = win.top === win;
  const frameUrl = win.location.href;
  // A Brightspace topic such as "PHYS 172H - HW15" may not name its vendor. Use the site actually loaded.
  const pagePlatform = platformByHost(hostOf(frameUrl))?.id ?? win.__dueboardPlatform;
  const started = Date.now();
  send({ type: 'visitFrame', frameUrl: stripUrl(frameUrl), top });
  // A session visit only needs to know the page loaded, unless the platform needs one more step to sign in (Pearson's
  // Assignments link): that link is pressed once, as soon as the page shows it.
  if (win.__dueboardMode === 'session') {
    // Brightspace recovery only follows the browser's redirects; it never presses account or login controls.
    if (win.__dueboardPlatform === 'brightspace') return;
    let lastPage = '';
    let pageSince = started;
    const step = () => {
      if (win.__dueboardPlatform === 'pearson' && sessionDone('pearson', frameUrl)) {
        const url = new URL(frameUrl);
        if (!/\/Student\/DoAssignments\.aspx$/i.test(url.pathname) || url.searchParams.get('view') !== 'all') {
          win.location.href = PEARSON_ASSIGNMENTS_URL;
          return;
        }
        const html = pearsonSessionPage(win.document);
        if (html !== lastPage) {
          lastPage = html ?? '';
          pageSince = Date.now();
        }
        if (html && Date.now() - pageSince >= settleMs) {
          send({ type: 'visitSessionReady', html, frameUrl: stripUrl(frameUrl) });
          return;
        }
      }
      const link = sessionStep(win.document, win.__dueboardPlatform, hostOf(frameUrl), new URL(frameUrl).pathname);
      if (link) {
        send({ type: 'visitClick', label: link.label, frameUrl: stripUrl(frameUrl) });
        link.press();
        return;
      }
      if (Date.now() - started < Math.max(maxMs, SESSION_STEP_MS)) {
        setTimeout(step, pollMs);
        return;
      }
      // Not found: describe the page for the visit log, so a stuck sign-in can be seen and fixed.
      if (hostOf(frameUrl) !== BRIGHTSPACE_HOST) {
        const text = pageLines(win.document).join(' / ').replace(/\s+/g, ' ').slice(0, 300);
        send({ type: 'visitSample', frameUrl: stripUrl(frameUrl), text, buttons: buttonLabels(win.document) });
      }
    };
    step();
    return;
  }
  let lastText = '';
  let pressed = false;
  let stableSince = started;
  // WileyPLUS's assessment player: its JSON gives the exact deadline (see wileyApi.ts); the page reader stays the fallback.
  let apiFound: FoundDue | null = null;
  let apiPending = false;
  if ((win.__dueboardMode ?? 'due') === 'due' && win.fetch && wileyLaunchId(frameUrl)) {
    apiPending = true;
    // window.fetch must be called on its window ("Illegal invocation" otherwise).
    const pageFetch = win.fetch.bind(win);
    void findDueWileyApi(frameUrl, pageFetch)
      .then((found) => {
        apiFound = found;
      }, () => undefined)
      .finally(() => {
        apiPending = false;
      });
  }
  // Once per frame, just before its final message: every listed title this page dates (never on Brightspace pages).
  const titles = win.__dueboardTitles;
  const sendListed = () => {
    if (!titles?.length || hostOf(frameUrl) === BRIGHTSPACE_HOST) return;
    const listed = findListed(win.document, titles, new Date());
    if (listed.length > 0) send({ type: 'visitListed', listed });
  };

  const tick = () => {
    const elapsed = Date.now() - started;
    if (win.__dueboardMode === 'syllabus') {
      const lines = pageLines(win.document);
      const text = lines.join('\n');
      if (text !== lastText) {
        lastText = text;
        stableSince = Date.now();
      }
      const settled = Date.now() - stableSince >= settleMs && text.length > 0;
      if (settled || elapsed >= maxMs) {
        if (top || lines.length > 20) send({ type: 'visitText', lines, frameUrl });
        return;
      }
    } else {
      const checkMode = win.__dueboardMode === 'check';
      const readsCompletion = hostOf(frameUrl) !== BRIGHTSPACE_HOST;
      const from = win.__dueboardPlatform ?? hostOf(frameUrl);
      if (checkMode) {
        const check = readsCompletion ? findCompletion(win.document, from, new Date()) : null;
        if (check) {
          send({ type: 'visitCheck', check, frameUrl, top });
          return;
        }
      } else {
        const onPage = findDue(win.document, new Date(), pagePlatform);
        const found = apiFound ?? onPage;
        // A date from the JSON waits a little for the page, whose score says whether the work was handed in.
        const check = found && readsCompletion ? findCompletion(win.document, from, new Date()) : null;
        const waitForApi = !apiFound && apiPending && elapsed < API_WAIT_MS;
        if (found && !waitForApi && (!apiFound || onPage || check || elapsed >= PAGE_AFTER_API_MS)) {
          sendListed();
          send({ type: 'visitFound', found, frameUrl, top, ...(check ? { check } : {}) });
          return;
        }
      }
      // A launcher page that waits for a click: press its "open the assignment" button, once, on platform pages only.
      if (!apiFound && win.__dueboardAllowOpen && !pressed && elapsed >= OPEN_AFTER_MS && hostOf(frameUrl) !== BRIGHTSPACE_HOST) {
        const button = openButton(win.document);
        if (button) {
          pressed = true;
          send({ type: 'visitClick', label: button.label, frameUrl: stripUrl(frameUrl) });
          button.press();
        }
      }
      if (elapsed >= maxMs) {
        // Nothing found here: describe the page for the visit log, so a stuck step can be seen and fixed.
        if (!checkMode) sendListed();
        const text = pageLines(win.document).join(' / ').replace(/\s+/g, ' ').slice(0, 300);
        send({ type: 'visitSample', frameUrl: stripUrl(frameUrl), text, buttons: buttonLabels(win.document) });
        // The top page says "nothing here"; in DueBoard's hidden frames (no top page of their own) every frame does, and
        // the frame host listens to the one the visit landed on.
        if (top || win.__dueboardInFrame) send(checkMode ? { type: 'visitCheck', check: null, frameUrl, top } : { type: 'visitFound', found: null, frameUrl, top });
        return;
      }
    }
    setTimeout(tick, pollMs);
  };
  tick();
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}
