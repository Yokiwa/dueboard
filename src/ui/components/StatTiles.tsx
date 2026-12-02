import { Fire } from '@phosphor-icons/react';
import { useT } from '../i18n';

/** The two count tiles of the dashboard's bento row: work due in the next 48 hours and in the next 7 days. */
export function StatTiles({ within48, week }: { within48: number; week: number }) {
  const t = useT();
  const hot = within48 > 0;
  return (
    <>
      <div role="group" aria-label={t('chips.within48', { n: within48 })} className="bento-stat db-tile" data-tone={hot ? 'hot' : 'calm'}>
        {hot && <Fire aria-hidden="true" size={22} weight="fill" className="bento-stat-icon db-flame" />}
        <span className="bento-stat-number">{within48}</span>
        <span className="bento-stat-label">{t('stats.within48')}</span>
      </div>
      <div role="group" aria-label={t('chips.week', { n: week })} className="bento-stat db-tile" data-tone="calm">
        <span className="bento-stat-number">{week}</span>
        <span className="bento-stat-label">{t('stats.week')}</span>
      </div>
    </>
  );
}
