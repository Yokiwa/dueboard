import { launchControl, pearsonHomeworkAccess, usable } from '../../background/assignmentControls';
import { launchStepFor } from '../../core/assignmentLaunch';
import { normalizeTitle } from '../../core/courseCode';
import { platformByHost } from '../../core/platformRegistry';
import { hiddenInPage, visibleText } from '../finders/lines';
import { SIGN_IN } from '../hosts';
import type { FrameLaunch, ReaderMessage } from './protocol';

const INTERMEDIATE = /login|sign[-_]?in|auth|launcher|\/api\//i;
const ACTION = /(?:^|[\W_])(?:start|begin|resume|submit|attempt|retake|exam|proctor)(?:[\W_]|$)/i;

export function assignmentDestination(url: URL): boolean {
  return url.protocol === 'https:' && !url.username && !url.password &&
    url.pathname !== '/' && !SIGN_IN.test(url.href) && !INTERMEDIATE.test(url.pathname) && !ACTION.test(url.pathname) &&
    ![...url.searchParams.keys()].some((name) => /token|signature|nonce|assertion|^state$|^code$/i.test(name)) &&
    isAssignmentPlatform(url);
}

export function isAssignmentPlatform(url: URL): boolean {
  const platform = platformByHost(url.hostname);
  return !!platform && !platform.neverOpen && platform.reader !== 'none' &&
    platform.reader !== 'syllabus' && platform.id !== 'pearson';
}

const TITLE_MARKERS: Record<string, RegExp> = {
  achieve: /^\s*(?:macmillan\s+)?achieve\s*[:–—-]\s*/i,
  aleks: /^\s*aleks\s*[:–—-]\s*/i,
  connect: /^\s*(?:mcgraw[ -]?hill(?:\s+connect)?|connect)\s*[:–—-]\s*/i,
};
const ASSIGNMENT_PATH = /\/(?:homework|assignments?|activities|activity|assessments?)(?:[/.?_-]|$)/i;
const PAGE_HEADING = 'h1, h2, h3, [role="heading"]';

function assignmentTitle(title: string, url: URL): string {
  if (platformByHost(url.hostname)?.id === 'norton') {
    title = title.replace(/^\s*(?:inquizitive|smartwork)\s*[:–—-]?\s*|\s*[-–—:]\s*(?:inquizitive|smartwork)\s*$/gi, '');
  }
  const marker = TITLE_MARKERS[platformByHost(url.hostname)?.id ?? ''];
  return normalizeTitle(marker ? title.replace(marker, '') : title);
}

export function recognizesAssignment(doc: Document, url: URL, launch: FrameLaunch): boolean {
  if (launch.pearsonId || !assignmentDestination(url)) return false;
  if (launchControl(doc, url, 'open-assignment') || connectAssignmentLink(doc, url, launch.title)) return false;
  return hasAssignmentTitle(doc, url, launch.title) ||
    (assignmentTitle(launch.title, url).length > 0 && assignmentTitle(doc.title, url) === assignmentTitle(launch.title, url));
}

function hasAssignmentTitle(doc: Document, url: URL, title: string): boolean {
  const expected = assignmentTitle(title, url);
  return expected.length > 0 && [...doc.querySelectorAll(PAGE_HEADING)]
    .some((heading) => !hiddenInPage(heading) && assignmentTitle(visibleText(heading), url) === expected);
}

/** McGraw Hill documents a Continue step. Only a plain assignment link on an exact-title page qualifies. */
export function connectAssignmentLink(doc: Document, url: URL, title: string): HTMLAnchorElement | undefined {
  if (platformByHost(url.hostname)?.id !== 'connect' || !ASSIGNMENT_PATH.test(url.pathname) || !hasAssignmentTitle(doc, url, title)) return;
  const matches = [...doc.querySelectorAll<HTMLAnchorElement>('a[href]')].filter(link => {
    if (!/^continue$/i.test(visibleText(link).trim()) || !usable(link) || !URL.canParse(link.href)) return false;
    const target = new URL(link.href);
    return target.href !== url.href && ASSIGNMENT_PATH.test(target.pathname) &&
      assignmentDestination(target) && isDirectAssignmentLink(link, url);
  });
  return matches.length === 1 ? matches[0] : undefined;
}

export function exactAssignmentLink(doc: Document, url: URL, title: string): HTMLAnchorElement | undefined {
  const platform = platformByHost(url.hostname)?.id;
  if (!platform || !isAssignmentPlatform(url)) return;
  const expected = assignmentTitle(title, url);
  if (expected.length < 4) return;
  const matches = [...doc.querySelectorAll<HTMLAnchorElement>('a[href]')].filter((link) => {
    const label = visibleText(link).trim();
    if (!usable(link) || link.closest('nav, header, footer, [role="navigation"]') ||
      ACTION.test(label) || assignmentTitle(label, url) !== expected || !URL.canParse(link.href)) return false;
    const target = new URL(link.href);
    return target.href !== url.href && platformByHost(target.hostname)?.id === platform && assignmentDestination(target) &&
      (!!link.closest('main, [role="main"]') || ASSIGNMENT_PATH.test(target.pathname));
  });
  return matches.length === 1 ? matches[0] : undefined;
}

/** Plain links with explicit browser navigation can be opened directly. App-owned controls still run in the frame. */
export function isDirectAssignmentLink(link: HTMLAnchorElement, page: URL): boolean {
  return !link.hasAttribute('onclick') && !link.hasAttribute('download') &&
    !link.hasAttribute('data-action') && !link.hasAttribute('data-toggle') &&
    new URL(link.href).origin === page.origin;
}

export function isWileyAssignmentPopup(page: URL, destination: URL): boolean {
  return page.origin === 'https://education.wiley.com' && page.origin === destination.origin &&
    /\/(?:lti-tool|assessment-player)-launcher\//i.test(page.pathname) &&
    /^\/was\/(?:[^/]+\/)*(?:hw\d+|homework|assignments?|(?:assessment-)?player)(?:[/.\-_]|$)/i.test(destination.pathname) &&
    assignmentDestination(destination);
}

export function directLaunchControl(control: HTMLElement | undefined, page: URL): URL | undefined {
  if (control?.tagName !== 'A') return;
  const link = control as HTMLAnchorElement;
  if (!URL.canParse(link.href) || !isDirectAssignmentLink(link, page)) return;
  const target = new URL(link.href);
  if (isWileyAssignmentPopup(page, target)) return target;
}

export function resolveAssignmentInFrame(
  win: Window, launch: FrameLaunch, nonce: string, send: (message: ReaderMessage) => Promise<unknown>,
): void {
  const started = Date.now();
  let pressed: string | undefined;
  let running = false;
  let stopped = false;
  const doc = win.document;
  const cleanup = () => {
    stopped = true;
    observer.disconnect();
    win.clearInterval(interval);
    win.removeEventListener('pagehide', cleanup);
  };
  async function check(): Promise<boolean> {
    const url = new URL(win.location.href);
    const step = launchStepFor(url.href) ?? (isAssignmentPlatform(url) ? 'open-assignment' : undefined);
    if (launch.pearsonId && step === 'pearson-homework') {
      const access = pearsonHomeworkAccess(win.document, launch.pearsonId);
      if (access && await send({ type: 'framePearsonHomework', nonce, frameUrl: url.href, access }) === true) return true;
    }
    const matches = launch.pearsonId
      ? step === 'pearson-gateway' || step === 'pearson-assignments'
      : (step === 'open-assignment' || step === 'open-assignment-player') && isAssignmentPlatform(url);
    if (recognizesAssignment(win.document, url, launch) &&
      await send({ type: 'frameLaunchReady', nonce, url: url.href }) === true) return true;
    if (!matches || !step || pressed === url.href) return false;
    const button = launchControl(doc, url, step);
    const direct = directLaunchControl(button, url);
    if (direct && await send({ type: 'frameLaunchLink', nonce, frameUrl: url.href, url: direct.href, via: 'wiley-anchor' }) === true) return true;
    const link = !button && !launch.pearsonId
      ? connectAssignmentLink(doc, url, launch.title) ?? exactAssignmentLink(doc, url, launch.title)
      : undefined;
    if (link && isDirectAssignmentLink(link, url) &&
      await send({ type: 'frameLaunchLink', nonce, frameUrl: url.href, url: link.href, via: 'anchor' }) === true) return true;
    const control = button ?? link;
    if (control && step && await send({ type: 'frameLaunchStep', nonce, step, frameUrl: url.href }) === true) {
      pressed = url.href;
      if (win.location.href === url.href && control.isConnected) {
        if (!launch.pearsonId && button && url.origin === 'https://education.wiley.com') {
          watchWileyPopup(win, url, nonce, send, cleanup);
        }
        control.click();
      }
    }
    return false;
  }
  const tick = () => {
    if (stopped || running) return;
    if (Date.now() - started >= 40_000) { cleanup(); return; }
    running = true;
    void check().then((done) => { if (done) cleanup(); }).catch(() => undefined).finally(() => { running = false; });
  };
  const observer = new MutationObserver(tick);
  observer.observe(doc, { childList: true, subtree: true, attributes: true, characterData: true });
  const interval = win.setInterval(tick, 500); // SPA URL changes don't always mutate the DOM.
  win.addEventListener('pagehide', cleanup, { once: true });
  tick();
}

function watchWileyPopup(
  win: Window, page: URL, nonce: string, send: (message: ReaderMessage) => Promise<unknown>, cleanup: () => void,
): void {
  const root = win.document.documentElement;
  const remove = () => {
    root.removeEventListener('dueboard:wiley-destination', forward);
    root.removeAttribute('data-dueboard-wiley-handoff');
  };
  const forward = (event: Event) => {
    const raw = root.getAttribute('data-dueboard-wiley-destination');
    if (!raw || !URL.canParse(raw, page)) return;
    const destination = new URL(raw, page);
    if (!isWileyAssignmentPopup(page, destination)) return;
    event.preventDefault();
    remove();
    void send({ type: 'frameLaunchLink', nonce, frameUrl: page.href, url: destination.href, via: 'wiley-popup' })
      .catch(() => false).then((opened) => {
        if (opened === true) cleanup();
        else if (win.location.href === page.href) win.location.assign(destination.href);
      });
  };
  root.addEventListener('dueboard:wiley-destination', forward);
  root.setAttribute('data-dueboard-wiley-handoff', '');
  win.setTimeout(remove, 3_000);
}
