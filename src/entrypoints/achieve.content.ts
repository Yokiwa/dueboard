import { ACHIEVE_HOMEWORK, completedAchieveTitle } from '../capture/achieve';

export default defineContentScript({
  matches: [`${ACHIEVE_HOMEWORK}*`],
  allFrames: true,
  runAt: 'document_idle',
  main() {
    const check = () => {
      const title = completedAchieveTitle(document);
      if (!title) return;
      observer.disconnect();
      void browser.runtime.sendMessage({ type: 'captureAchieveCompletion', title }).catch(() => undefined);
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-label'] });
    setTimeout(() => observer.disconnect(), 30_000);
    check();
  },
});
