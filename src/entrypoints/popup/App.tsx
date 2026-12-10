import { useEffect } from 'react';
import { browser } from 'wxt/browser';
import { NextDueBanner } from '../../ui/components/NextDueBanner';
import { ItemRow } from '../../ui/components/ItemRow';
import { DoneToastProvider, useMarkDone } from '../../ui/components/DoneToast';
import { useDashboard } from '../../ui/hooks/useDashboard';
import { useNow } from '../../ui/hooks/useNow';
import { useT } from '../../ui/i18n';
import { ArrowRight, ChatCircleText, Gear } from '@phosphor-icons/react';
import { FEEDBACK_ENDPOINT, feedbackPageUrl } from '../../ui/config';
import { iconBtn, primaryBtn } from '../../ui/forms';
import { BrandMark } from '../../ui/components/BrandMark';
import { progressLabel } from '../../ui/components/Header';
import type { Dashboard } from '../../core/dashboard';
import type { StoreShape } from '../../core/types';
import { DevTools } from '../../ui/components/DevTools';
import { useVisitProgress } from '../../ui/hooks/useVisitProgress';
import { displayedTheme } from '../../core/theme';

const LIMIT = 5;

function Body({ dashboard, now, store }: { dashboard: Dashboard; now: Date; store: StoreShape }) {
  const t = useT();
  const next = dashboard.nextDue;
  const progress = useVisitProgress();
  const markDone = useMarkDone();
  const upcoming = dashboard.items.filter((i) => !i.doneByUser && !i.submitted && i.dueAt && i.id !== next?.id && Date.parse(i.dueAt) > now.getTime()).slice(0, LIMIT);
  return (
    <div className="popup-shell flex flex-col gap-3">
      <header className="popup-header flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 title-4">
          <BrandMark className="size-5" />
          DueBoard
        </span>
        <span className="flex items-center gap-2">
          {FEEDBACK_ENDPOINT && (
            <button type="button" onClick={() => void browser.tabs.create({ url: feedbackPageUrl('popup') })} aria-label={t('feedback.open')} title={t('feedback.open')} className={iconBtn}>
              <ChatCircleText aria-hidden="true" size={18} />
            </button>
          )}
          <button type="button" onClick={() => void browser.runtime.openOptionsPage()} aria-label={t('settings')} title={t('settings')} className={iconBtn}>
            <Gear aria-hidden="true" size={18} />
          </button>
        </span>
      </header>
      {progress && <p className="m-0 caption-3 text-db-muted" role="status">{progressLabel(progress, t)}</p>}
      <NextDueBanner item={next} course={dashboard.courses.find((c) => c.id === next?.courseId)} now={now} />
      {upcoming.length > 0 ? (
        <ul className="popup-upcoming m-0 list-none rounded-lg border border-db-border bg-db-surface px-3">
          {upcoming.map((i) => (
            <li key={i.id} data-testid="popup-item" className="flex items-start gap-2.5 border-t border-db-border-soft py-2.5 first:border-t-0">
              <input
                type="checkbox"
                aria-label={t('done.mark', { title: i.title })}
                checked={false}
                onChange={() => void markDone(i)}
                className="mt-0.5 size-4 shrink-0 cursor-pointer"
              />
              <div className="min-w-0 grow">
                <ItemRow item={i} now={now} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        !next && <p className="m-0 rounded-lg border border-db-border bg-db-surface px-4 py-6 text-center body-6 text-db-muted">{t('todo.empty')}</p>
      )}
      <button type="button" className={`${primaryBtn} popup-dashboard-button`} onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') })}>
        {t('popup.open')}
        <ArrowRight aria-hidden="true" size={16} weight="bold" />
      </button>
      <DevTools store={store} />
    </div>
  );
}

export function PopupApp() {
  const { dashboard, store } = useDashboard();
  const now = useNow(1000);
  const selectedTheme = store?.settings.theme ?? 'automatic';
  const activeTheme = displayedTheme(selectedTheme, now, store?.settings.automaticThemes);
  const layout = store?.settings.layout ?? 'workspace';
  useEffect(() => {
    document.body.dataset.theme = activeTheme;
    document.body.dataset.themeMode = selectedTheme;
    // The popup matches the dashboard's layout, scoped on <html> as on the dashboard.
    document.documentElement.dataset.layout = layout;
  }, [activeTheme, selectedTheme, layout]);
  if (!store || !dashboard) return null;
  return (
    <DoneToastProvider>
      <Body dashboard={dashboard} now={now} store={store} />
    </DoneToastProvider>
  );
}
