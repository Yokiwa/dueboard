import { launchControl } from '../../background/assignmentControls';
import { launchStepFor } from '../../core/assignmentLaunch';
import { normalizeTitle } from '../../core/courseCode';
import { platformByHost } from '../../core/platformRegistry';
import { SIGN_IN } from '../hosts';
import type { FrameLaunch, ReaderMessage } from './protocol';

const INTERMEDIATE = /login|sign[-_]?in|auth|launcher|\/api\//i;

export function assignmentDestination(url: URL, launch: FrameLaunch): boolean {
  const platform = platformByHost(url.hostname);
  return url.protocol === 'https:' && !url.username && !url.password &&
    !SIGN_IN.test(url.href) && !INTERMEDIATE.test(url.pathname) &&
    ![...url.searchParams.keys()].some((name) => /token|signature|nonce|assertion|^state$|^code$/i.test(name)) &&
    (launch.pearsonId ? platform?.id === 'pearson' && launchStepFor(url.href) === undefined : isAssignmentPlatform(url));
}

export function isAssignmentPlatform(url: URL): boolean {
  const platform = platformByHost(url.hostname);
  return platform?.reader === 'page' || platform?.reader === 'universal';
}

export function recognizesAssignment(doc: Document, url: URL, launch: FrameLaunch): boolean {
  if (!assignmentDestination(url, launch)) return false;
  if (launch.pearsonId && new RegExp(`(?:^|\\D)${launch.pearsonId}(?:\\D|$)`).test(url.pathname + url.search)) return true;
  const title = normalizeTitle(launch.title);
  return title.length > 0 && [...doc.querySelectorAll('h1, h2, h3, [role="heading"], title')]
    .some((heading) => normalizeTitle(heading.textContent ?? '') === title);
}

export function resolveAssignmentInFrame(
  win: Window, launch: FrameLaunch, nonce: string, send: (message: ReaderMessage) => Promise<unknown>,
): void {
  const started = Date.now();
  let pressed: string | undefined;
  async function check() {
    const url = new URL(win.location.href);
    const step = launchStepFor(url.href);
    const matches = launch.pearsonId
      ? step?.startsWith('pearson-')
      : (step === 'open-assignment' || step === 'open-assignment-player') && isAssignmentPlatform(url);
    const control = matches && step && pressed !== url.href ? launchControl(win.document, url, step, launch.pearsonId) : undefined;
    if (control && step && await send({ type: 'frameLaunchStep', nonce, step, frameUrl: url.href }) === true) {
      pressed = url.href;
      if (win.location.href === url.href && control.isConnected) {
        if (step === 'pearson-homework') control.dispatchEvent(new Event('dueboard:open-pearson-homework', { bubbles: true }));
        else control.click();
      }
    } else if (recognizesAssignment(win.document, url, launch) &&
      await send({ type: 'frameLaunchReady', nonce, url: url.href }) === true) {
      return;
    }
    if (Date.now() - started < 40_000) win.setTimeout(tick, 250);
  }
  const tick = () => void check().catch(() => undefined);
  tick();
}
