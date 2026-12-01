import { launchControl } from '../background/assignmentControls';
import { launchStepFor, type LaunchStep } from '../core/assignmentLaunch';
import { manifestOrigins } from '../core/platformRegistry';

type Launch = { step: LaunchStep; pearsonId?: string };

export default defineContentScript({
  matches: manifestOrigins(),
  allFrames: true,
  runAt: 'document_idle',
  async main(ctx) {
    const url = new URL(location.href);
    if (!launchStepFor(url.href)) return;
    const ask = (marker?: string): Promise<Launch | undefined> =>
      browser.runtime.sendMessage({ type: 'assignmentLaunchStep', marker }).catch(() => undefined);
    const launch = await ask();
    if (!launch || ctx.isInvalid) return;

    let requesting = false;
    const stop = () => {
      observer.disconnect();
      clearTimeout(timeout);
    };
    const check = async () => {
      if (requesting || ctx.isInvalid) return;
      const control = launchControl(document, url, launch.step, launch.pearsonId);
      if (!control) return;
      requesting = true;
      stop();
      const marker = crypto.randomUUID();
      control.setAttribute('data-dueboard-launch', marker);
      await ask(marker);
      if (control.getAttribute('data-dueboard-launch') === marker) control.removeAttribute('data-dueboard-launch');
    };
    const observer = new MutationObserver(() => void check());
    const timeout = setTimeout(stop, 60_000);
    ctx.onInvalidated(stop);
    observer.observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
    void check();
  },
});
