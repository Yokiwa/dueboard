import { watchBrightspaceSso } from '../capture/brightspaceSso';
import { SCHOOL } from '../schools';

export default defineContentScript({
  matches: [`${SCHOOL.brightspace}/d2l/login*`],
  allFrames: false,
  runAt: 'document_start',
  main() {
    watchBrightspaceSso(document, (provider) => {
      void browser.runtime.sendMessage({ type: 'brightspaceSsoSelected', provider }).catch(() => undefined);
    });
  },
});
