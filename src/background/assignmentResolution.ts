import { PEARSON_ASSIGNMENTS_URL, type PearsonPage } from '../connectors/pearson/parse';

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

