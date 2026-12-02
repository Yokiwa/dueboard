import type { CSSProperties } from 'react';
import { format } from 'date-fns';
import { weekLoad } from '../../core/dashboard';
import type { Item } from '../../core/types';
import { useT } from '../i18n';

/** How much unfinished work falls on each of the next 7 days, as a row of bars: today first. */
export function WeekLoad({ items, now }: { items: Item[]; now: Date }) {
  const t = useT();
  const days = weekLoad(items, now);
  const max = Math.max(1, ...days.map((d) => d.count));
  return (
    <section aria-labelledby="week-load-title" className="bento-week db-tile">
      <h2 id="week-load-title" className="bento-tile-title">
        {t('load.title')}
      </h2>
      <ol className="bento-week-days">
        {days.map((d, n) => (
          <li
            key={d.date.getTime()}
            aria-label={t('load.day', { day: n === 0 ? t('load.today') : format(d.date, 'EEEE'), n: d.count })}
            data-today={n === 0 || undefined}
            data-empty={d.count === 0 || undefined}
            style={{ '--load': d.count / max } as CSSProperties}
          >
            <span aria-hidden="true" className="bento-week-count">
              {d.count > 0 ? d.count : ''}
            </span>
            <span aria-hidden="true" className="bento-week-bar" />
            <span aria-hidden="true" className="bento-week-day">
              {n === 0 ? t('load.today') : format(d.date, 'EEE')}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
