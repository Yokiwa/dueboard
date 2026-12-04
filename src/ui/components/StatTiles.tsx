import { Fire } from '@phosphor-icons/react';
import type { DueRange } from '../../core/dashboard';
import { useT } from '../i18n';

/**
 * The two count tiles of the dashboard's bento row: work due in the next 48 hours and in the next 7 days.
 * With `onOpen`, each tile is a button that opens the list of that work; `open` marks the one being shown.
 */
export function StatTiles({ within48, week, open, onOpen }: { within48: number; week: number; open?: DueRange | null; onOpen?(range: DueRange): void }) {
  const t = useT();
  const hot = within48 > 0;
  const tile = (range: DueRange, n: number, tone: 'hot' | 'calm', label: string, icon?: React.ReactNode) => {
    const body = (
      <>
        {icon}
        <span className="bento-stat-number">{n}</span>
        <span className="bento-stat-label">{label}</span>
      </>
    );
    const name = t(range === 'within48' ? 'chips.within48' : 'chips.week', { n });
    if (!onOpen) {
      return (
        <div role="group" aria-label={name} className="bento-stat db-tile" data-tone={tone}>
          {body}
        </div>
      );
    }
    return (
      <button
        type="button"
        aria-label={t('stats.open', { what: name })}
        aria-pressed={open === range}
        onClick={() => onOpen(range)}
        className="bento-stat bento-stat-button db-tile db-press"
        data-tone={tone}
      >
        {body}
      </button>
    );
  };
  return (
    <>
      {tile('within48', within48, hot ? 'hot' : 'calm', t('stats.within48'), hot && <Fire aria-hidden="true" size={22} weight="fill" className="bento-stat-icon db-flame" />)}
      {tile('week', week, 'calm', t('stats.week'))}
    </>
  );
}
