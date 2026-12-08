import { normalizeTitle } from '../core/courseCode';
import type { RawItem } from '../core/types';

export const ACHIEVE_HOMEWORK = 'https://assessments.macmillanlearning.com/student/homework';
const CLOSED = /this assignment is now closed and any work you submitted previously has been recorded/i;
const PROGRESS = /^you['’]ve completed (\d+) out of (\d+) questions?\.?$/i;

/** On the homework page itself, require both finalization and all questions completed. */
export function completedAchieveTitle(doc: Document): string | null {
  const closed = [...doc.querySelectorAll('[role="alert"]')].some((el) => CLOSED.test(el.textContent ?? ''));
  if (!closed) return null;
  const progress = [...doc.querySelectorAll('[aria-label]')].some((el) => {
    const match = PROGRESS.exec(el.getAttribute('aria-label')?.trim() ?? '');
    return match && Number(match[1]) === Number(match[2]) && Number(match[2]) > 0;
  });
  if (!progress) return null;
  const headings = [...doc.querySelectorAll('h1,h2,h3,[role="heading"]')].map((el) => el.textContent?.trim()).filter(Boolean);
  return headings.length === 1 ? headings[0]! : null;
}

export function achievedItem(title: unknown, senderUrl: string | undefined, items: RawItem[]): RawItem | undefined {
  if (typeof title !== 'string' || title.length > 300 || !URL.canParse(senderUrl ?? '')) return;
  const url = new URL(senderUrl!);
  if (url.origin !== 'https://assessments.macmillanlearning.com' || !/^\/student\/homework(?:\/|$)/.test(url.pathname)) return;
  const key = normalizeTitle(title);
  if (!key) return;
  const matches = items.filter((item) =>
    item.source === 'brightspace' && item.type === 'assignment' && item.nativeLaunch &&
    item.sourceItemId.startsWith('topic:') && normalizeTitle(item.title) === key,
  );
  return matches.length === 1 ? matches[0] : undefined;
}
