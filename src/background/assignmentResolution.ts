import type { assignmentLaunch } from '../core/assignmentLaunch';
import { PEARSON_ASSIGNMENTS_URL, type PearsonPage } from '../connectors/pearson/parse';
import type { FrameResult } from '../visits/frame/protocol';

export async function resolveAssignmentTab(
  launch: NonNullable<ReturnType<typeof assignmentLaunch>>,
  read: () => Promise<Pick<FrameResult, 'status' | 'assignmentUrl'>>,
): Promise<string | false | 'closed'> {
  if (launch.topic && launch.nativeLaunch) return launch.url;
  const result = await read().catch(() => undefined);
  if (result?.status === 'assignment_closed') return 'closed';
  if (result?.status === 'assignment' && result.assignmentUrl) return result.assignmentUrl;
  // Some tools (such as Achieve) complete their LTI launch in a new window.
  // Let Brightspace launch them from the original, validated Content topic.
  return launch.topic ? launch.url : false;
}

/** A warm MyLab session can answer from a single GET. A miss falls through to the course's LTI launch. */
export async function checkPearsonAccess(
  id: string, parse: (html: string) => Promise<PearsonPage>, fetchPage: typeof fetch = fetch,
): Promise<'available' | 'closed' | undefined> {
  try {
    const page = await fetchPage(PEARSON_ASSIGNMENTS_URL, {
      credentials: 'include', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(1600),
    });
    if (!page.ok) return;
    return (await parse(await page.text())).homeworkAccess?.[id];
  } catch {
    return;
  }
}

