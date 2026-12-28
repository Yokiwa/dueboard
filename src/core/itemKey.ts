import type { RawItem } from './types';

/** Gradescope's fallback title ID is local to a course. Scope it on read so cached snapshots
 * also work after an upgrade. Never apply an old, ambiguous gradescope:title:… tick or score. */
export function sourceItemKey(item: RawItem): string {
  if (item.source === 'gradescope' && item.sourceItemId.startsWith('title:')) {
    return `gradescope:course:${item.sourceCourseId}:${item.sourceItemId}`;
  }
  return `${item.source}:${item.sourceItemId}`;
}
