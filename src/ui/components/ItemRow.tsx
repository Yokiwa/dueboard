import { AssignmentLink } from './AssignmentLink';
import { formatDueAt } from '../../core/time';
import type { Item } from '../../core/types';
import { useT } from '../i18n';
import { sourceLabel } from '../sourceLabel';
import { DueBadge } from './DueBadge';
import { NotSure } from './NotSure';

/** Title + "source · due time" on the left, countdown badge on the right. The title links to the item. */
export function ItemRow({ item, now }: { item: Item; now: Date }) {
  const t = useT();
  const when = item.dueAt ? formatDueAt(new Date(item.dueAt), now, item.dueDateOnly) : t('badge.noDue');
  return (
    <div className="assignment-summary flex items-center justify-between gap-3">
      <div className="assignment-copy flex min-w-0 flex-col gap-0.5">
        <AssignmentLink
          item={item}
          target="_blank"
          rel="noopener noreferrer"
          data-title
          className={`db-press truncate rounded-sm title-4 ${item.doneByUser || item.submitted ? 'text-db-faint line-through' : 'text-db-text no-underline hover:text-db-accent'}`}
        >
          {item.title}
        </AssignmentLink>
        {item.dueFrom === 'platform' ? (
          <span className="caption-5 text-db-faint" title={item.dueEvidence}>{`${t('item.readFrom', { platform: item.duePlatform ?? '' })} · ${when}`}</span>
        ) : item.dueFrom === 'title' ? (
          <span className="caption-5 text-db-faint" title={item.dueDateOnly ? t('item.timeUnknown') : undefined}>{`${t('item.fromTitle')} · ${when}`}</span>
        ) : (
          <span className="caption-5 text-db-faint">{`${sourceLabel(item, t)} · ${when}`}</span>
        )}
      </div>
      {item.notSure && <NotSure />}
      <DueBadge dueAt={item.dueAt} dueDateOnly={item.dueDateOnly} done={item.doneByUser} submitted={item.submitted} score={item.score} doneBy={item.doneBy} now={now} />
    </div>
  );
}
