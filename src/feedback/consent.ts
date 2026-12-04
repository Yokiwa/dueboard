import { IS_FIREFOX } from '../core/env';

/** Firefox's data collection categories this feedback can involve (manifest: data_collection_permissions.optional). */
export type DataCategory = 'technicalAndInteraction' | 'websiteContent' | 'personallyIdentifyingInfo';

/** What a feedback report sends, in Firefox's terms. */
export function dataCategories(opts: { report: boolean; email: boolean }): DataCategory[] {
  return ['technicalAndInteraction', ...(opts.report ? (['websiteContent'] as const) : []), ...(opts.email ? (['personallyIdentifyingInfo'] as const) : [])];
}

/** Firefox asks the student to allow sending this data (built-in consent); other browsers need no prompt. Call it from the click. */
export async function requestDataConsent(categories: DataCategory[]): Promise<boolean> {
  if (!IS_FIREFOX) return true;
  try {
    return await browser.permissions.request({ data_collection: categories } as unknown as Parameters<typeof browser.permissions.request>[0]);
  } catch {
    return false;
  }
}
