import type { From } from '../feedback/payload';

/** The feedback Worker (src/feedback-worker). Empty hides every Feedback button. */
export const FEEDBACK_ENDPOINT = '';

/** The feedback page, noting which button opened it. */
export function feedbackPageUrl(from: From): string {
  return browser.runtime.getURL(`/feedback.html?from=${from}`);
}
