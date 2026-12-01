import { launchControl, pearsonHomeworkAccess } from '../../background/assignmentControls';
import { launchStepFor } from '../../core/assignmentLaunch';
import { normalizeTitle } from '../../core/courseCode';
import { platformByHost } from '../../core/platformRegistry';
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

function assignmentTitle(title: string, url: URL): string {
  if (platformByHost(url.hostname)?.id === 'norton') {
    title = title.replace(/^\s*(?:inquizitive|smartwork)\s*[:–—-]?\s*|\s*[-–—:]\s*(?:inquizitive|smartwork)\s*$/gi, '');
  }
  return normalizeTitle(title);
}

export function recognizesAssignment(doc: Document, url: URL, launch: FrameLaunch): boolean {
  if (launch.pearsonId || !assignmentDestination(url)) return false;
  const title = assignmentTitle(launch.title, url);
  return title.length > 0 && [...doc.querySelectorAll('h1, h2, h3, [role="heading"], title')]
    .some((heading) => assignmentTitle(heading.textContent ?? '', url) === title);
}

export function exactAssignmentLink(doc: Document, url: URL, title: string): HTMLAnchorElement | undefined {
  const platform = platformByHost(url.hostname)?.id;
  if (!platform || !isAssignmentPlatform(url)) return;
  const expected = assignmentTitle(title, url);
  if (expected.length < 4) return;
  const matches = [...doc.querySelectorAll<HTMLAnchorElement>('main a[href], [role="main"] a[href]')].filter((link) => {
    const label = link.textContent?.trim() ?? '';
    if (link.closest('[hidden], [aria-hidden="true"], [aria-disabled="true"], [inert]') ||
      ACTION.test(label) || assignmentTitle(label, url) !== expected || !URL.canParse(link.href)) return false;
    const target = new URL(link.href);
    return target.href !== url.href && platformByHost(target.hostname)?.id === platform && assignmentDestination(target);
  });
  return matches.length === 1 ? matches[0] : undefined;
}

export function resolveAssignmentInFrame(
  win: Window, launch: FrameLaunch, nonce: string, send: (message: ReaderMessage) => Promise<unknown>,
): void {
  const started = Date.now();
  let pressed: string | undefined;
  async function check() {
    const url = new URL(win.location.href);
    const step = launchStepFor(url.href) ?? (isAssignmentPlatform(url) ? 'open-assignment' : undefined);
    if (launch.pearsonId && step === 'pearson-homework') {
      const access = pearsonHomeworkAccess(win.document, launch.pearsonId);
      if (access && await send({ type: 'framePearsonHomework', nonce, frameUrl: url.href, access }) === true) return;
    }
    const matches = launch.pearsonId
      ? step === 'pearson-gateway' || step === 'pearson-assignments'
      : (step === 'open-assignment' || step === 'open-assignment-player') && isAssignmentPlatform(url);
    if (recognizesAssignment(win.document, url, launch) &&
      await send({ type: 'frameLaunchReady', nonce, url: url.href }) === true) return;
    const control = matches && step && pressed !== url.href
      ? launchControl(win.document, url, step) ?? (!launch.pearsonId ? exactAssignmentLink(win.document, url, launch.title) : undefined)
      : undefined;
    if (control && step && await send({ type: 'frameLaunchStep', nonce, step, frameUrl: url.href }) === true) {
      pressed = url.href;
      if (win.location.href === url.href && control.isConnected) control.click();
    }
    if (Date.now() - started < 40_000) win.setTimeout(tick, 100);
  }
  const tick = () => void check().catch(() => undefined);
  tick();
}
