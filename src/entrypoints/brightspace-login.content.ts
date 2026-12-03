import { watchBrightspaceSso } from '../capture/brightspaceSso';

export default defineContentScript({
  matches: ['https://purdue.brightspace.com/d2l/login*'],
  allFrames: false,
  runAt: 'document_start',
  main() {
    watchBrightspaceSso(document, (provider) => {
      void browser.runtime.sendMessage({ type: 'brightspaceSsoSelected', provider }).catch(() => undefined);
    });
  },
});
