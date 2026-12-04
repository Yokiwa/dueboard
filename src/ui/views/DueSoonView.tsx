import { differenceInCalendarDays, format } from 'date-fns';
import { ArrowLeft, CheckCircle } from '@phosphor-icons/react';
import { dueSoon, type DueRange } from '../../core/dashboard';
import type { Dashboard } from '../../core/dashboard';
import type { Item } from '../../core/types';
import { toggleDone } from '../../storage/store';
import { ItemRow } from '../components/ItemRow';
import { useT } from '../i18n';

const RANGES: DueRange[] = ['within48', 'week'];

/** "Today", "Tomorrow" or the weekday and date: the heading over each day's work. */
function dayLabel(date: Date, now: Date, t: ReturnType<typeof useT>): string {
  const days = differenceInCalendarDays(date, now);
  if (days === 0) return t('soon.today');
  if (days === 1) return t('soon.tomorrow');
  return format(date, 'EEEE, MMM d');
}

/**
 * The page behind the dashboard's count tiles: the unfinished work due in the next 48 hours or the next 7 days,
 * grouped by day, soonest first. It lists exactly what the tile counts, so ticking an item off removes it here too.
 */
export function DueSoonView({ dashboard, now, range, onRange, onBack, backLabel }: {
  dashboard: Dashboard;
  now: Date;
  range: DueRange;
  onRange(range: DueRange): void;
  onBack(): void;
  backLabel: string;
}) {
  const t = useT();
  const items = dueSoon(dashboard.items, now, range);
  const courseOf = new Map(dashboard.courses.map((c) => [c.id, c]));
  const days: { key: string; label: string; items: Item[] }[] = [];
  for (const i of items) {
    const due = new Date(i.dueAt!);
    const key = format(due, 'yyyy-MM-dd');
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(i);
    else days.push({ key, label: dayLabel(due, now, t), items: [i] });
  }

  return (
    <section className="db-rise flex flex-col gap-6 rounded-2xl border border-db-border bg-db-surface p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="db-press inline-flex cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent p-0 caption-2 text-db-muted hover:text-db-text"
        >
          <ArrowLeft aria-hidden="true" size={14} weight="bold" />
          {t('soon.back', { view: backLabel })}
        </button>
        <div role="group" aria-label={t('soon.range')} className="inline-flex rounded-lg bg-db-subtle p-1">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={r === range}
              onClick={() => onRange(r)}
              className={`db-press cursor-pointer rounded-md border-0 px-3 py-1 caption-3 ${r === range ? 'bg-db-surface text-db-text shadow-sm' : 'bg-transparent text-db-muted hover:text-db-text'}`}
            >
              {t(r === 'within48' ? 'soon.within48' : 'soon.week')}
            </button>
          ))}
        </div>
      </div>
      <p className="m-0 caption-2 text-db-muted">{t(range === 'within48' ? 'soon.summary48' : 'soon.summaryWeek', { n: items.length })}</p>
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <span aria-hidden="true" className="inline-flex size-12 items-center justify-center rounded-2xl bg-db-accent-soft text-db-accent">
            <CheckCircle size={24} weight="fill" />
          </span>
          <p className="m-0 body-3 text-db-muted">{t(range === 'within48' ? 'soon.empty48' : 'soon.emptyWeek')}</p>
        </div>
      ) : (
        days.map((d) => {
          const headingId = `soon-${d.key}`;
          return (
            <section key={d.key} role="region" aria-labelledby={headingId} className="flex flex-col gap-1">
              <h3 id={headingId} className="m-0 flex items-baseline gap-2 caption-3 tracking-wide text-db-muted">
                {d.label}
                <span aria-hidden="true" className="caption-4 text-db-faint tabular-nums">{d.items.length}</span>
              </h3>
              <ul className="m-0 list-none p-0">
                {d.items.map((i) => {
                  const c = courseOf.get(i.courseId);
                  return (
                    <li key={i.id} className="flex items-center gap-3 border-t border-db-border-soft py-3 first:border-t-0">
                      <input
                        type="checkbox"
                        aria-label={t('done.mark', { title: i.title })}
                        checked={false}
                        onChange={(e) => void toggleDone(i.sourceKeys, e.target.checked, { auto: i.submitted || !!i.sourcesDone })}
                        className="size-4 shrink-0 cursor-pointer"
                      />
                      {c && (
                        <span className="flex w-24 shrink-0 items-center gap-2 caption-4 text-db-muted">
                          <span className="size-2 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
                          <span className="truncate">{c.code}</span>
                        </span>
                      )}
                      <div className="min-w-0 grow">
                        <ItemRow item={i} now={now} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
    </section>
  );
}
