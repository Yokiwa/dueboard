import type { CSSProperties } from 'react';
import { AssignmentLink } from './AssignmentLink';
import { ArrowUpRight } from '@phosphor-icons/react';
import { formatCountdown, formatDueAt } from '../../core/time';
import type { Course, Item } from '../../core/types';
import { primaryBtn, secondaryBtn } from '../forms';
import { useT } from '../i18n';
import { sourceLabel } from '../sourceLabel';
import { useMarkDone } from './DoneToast';

export interface NextDueBannerProps {
  item: Item | null;
  course: Course | undefined;
  now: Date;
}

/** The large tile of the dashboard's bento row: the next deadline, its countdown, and Open / Done. */
export function NextDueBanner({ item, course, now }: NextDueBannerProps) {
  const t = useT();
  const markDone = useMarkDone();
  if (!item?.dueAt) return null;
  const due = new Date(item.dueAt);
  return (
    <section
      aria-label={t('banner.label')}
      style={course ? ({ '--course-color': course.color } as CSSProperties) : undefined}
      className="next-due-banner flex flex-col justify-between gap-6 rounded-2xl border border-db-banner-border bg-db-banner-bg p-6"
    >
      <div className="flex min-w-0 flex-col gap-3">
        <span className="flex items-center gap-2 caption-3 text-db-banner-label">
          <span aria-hidden="true" className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-50" />
            <span className="relative inline-flex size-2 rounded-full bg-current" />
          </span>
          {t('banner.label')}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          {course && <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: course.color }} />}
          <span className="next-due-title heading-6 text-db-text">{course ? `${course.code} · ${item.title}` : item.title}</span>
        </span>
        <span className="caption-2 text-db-banner-sub">{`${sourceLabel(item, t)} · ${formatDueAt(due, now, item.dueDateOnly)}`}</span>
      </div>
      <div className="next-due-controls flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        {item.dueDateOnly ? <span className="caption-2 text-db-banner-sub">{t('item.timeUnknown')}</span> :
          <span className="next-due-countdown text-db-countdown tabular-nums" role="timer">{formatCountdown(due, now)}</span>}
        <div className="next-due-actions flex gap-2">
          <AssignmentLink item={item} target="_blank" rel="noopener noreferrer" className={primaryBtn}>
            {t('banner.submit')}
            <ArrowUpRight aria-hidden="true" size={16} weight="bold" />
          </AssignmentLink>
          <button type="button" aria-label={t('done.mark', { title: item.title })} onClick={() => void markDone(item)} className={secondaryBtn}>
            {t('banner.done')}
          </button>
        </div>
      </div>
    </section>
  );
}
