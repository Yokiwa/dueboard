import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { NextDueBanner } from '../../ui/components/NextDueBanner';
import { ItemRow } from '../../ui/components/ItemRow';
import { DoneToastProvider, useMarkDone } from '../../ui/components/DoneToast';
import { useDashboard } from '../../ui/hooks/useDashboard';
import { useNow } from '../../ui/hooks/useNow';
import { useT } from '../../ui/i18n';
import { ArrowRight, ChatCircleText, Gear } from '@phosphor-icons/react';
import { FEEDBACK_ENDPOINT, feedbackPageUrl } from '../../ui/config';
import { iconBtn, primaryBtn, secondaryBtn } from '../../ui/forms';
import { connectionIssues } from '../../ui/components/SourceBanners';
import { sendToBackground } from '../../ui/messaging';
import { BrandMark } from '../../ui/components/BrandMark';
import { progressLabel } from '../../ui/components/Header';
import type { Dashboard } from '../../core/dashboard';
import type { StoreShape } from '../../core/types';
import { DevTools } from '../../ui/components/DevTools';
import { useVisitProgress } from '../../ui/hooks/useVisitProgress';
import { displayedTheme } from '../../core/theme';

const LIMIT = 5;
// One missed background refresh interval. An old empty snapshot cannot confirm that the list is clear.
const REFRESH_INTERVAL_MS = 30 * 60_000;

function Body({ dashboard, now, store, syncing, refresh }: { dashboard: Dashboard; now: Date; store: StoreShape; syncing: boolean; refresh(): void }) {
  const t = useT();
  const progress = useVisitProgress();
  const markDone = useMarkDone();
  const [connecting, setConnecting] = useState(false);
  const busy = syncing || connecting || Boolean(progress);
  const issue = connectionIssues(store)[0];
  const firstRead = !store.snapshots.brightspace;
  const login = issue ? issue.src === 'brightspace' && issue.signedOut : firstRead;
  const saved = issue?.lastSuccess ?? (issue ? undefined : store.snapshots.brightspace?.syncedAt);
  const partial = Object.values(store.snapshots).some(s => s?.partial?.length);
  const stale = saved && now.getTime() - Date.parse(saved) > REFRESH_INTERVAL_MS;
  const needsAttention = issue || firstRead || partial || stale;
  const pending = dashboard.items.filter(i => !i.doneByUser && !i.submitted);
  const future = pending.filter(i => i.dueAt && Date.parse(i.dueAt) > now.getTime());
  const next = future[0] ?? null;
  const upcoming = future.slice(1, LIMIT + 1);
  const undated = pending.filter(i => !i.dueAt).length;
  const uncertain = pending.filter(i => i.notSure).length;
  const overdue = pending.length - future.length - undated - uncertain;
  const more = [
    overdue > 0 && t('popup.overdue', { n: overdue }),
    uncertain > 0 && t('popup.uncertain', { n: uncertain }),
    undated > 0 && t('popup.undated', { n: undated }),
  ].filter(Boolean).join(' · ');
  const connect = async () => {
    setConnecting(true);
    try {
      const reply = await sendToBackground<{ signedIn: boolean } | null>({ type: 'beginLogin' }).catch(() => null);
      if (!reply) await browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') });
      else if (reply.signedIn) refresh();
    } finally {
      setConnecting(false);
    }
  };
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
      {busy ? (
        <p className="m-0 caption-3 text-db-muted" role="status">{progress ? progressLabel(progress, t) : t(connecting ? 'sync.reconnecting' : 'sync.syncing')}</p>
      ) : needsAttention ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-db-border bg-db-surface p-3">
          <div className="flex flex-col gap-1 caption-3 text-db-muted" role="status">
            {issue ? <span>{t(issue.signedOut ? 'sync.signedOut' : 'source.failed', { name: issue.name })}</span>
              : firstRead || partial ? <span>{t(firstRead ? 'sync.never' : 'sync.partial')}</span> : null}
            {saved && <span>{t('sync.saved', { ago: t('ago', { iso: saved, now }) })}</span>}
          </div>
          {login ? <button type="button" className={secondaryBtn} onClick={() => void connect()}>{t(firstRead ? 'popup.connect' : 'sync.reconnectButton')}</button>
            : <button type="button" className={secondaryBtn} onClick={refresh}>{t('refresh')}</button>}
        </div>
      ) : null}
      {more && (
        <button type="button" className="db-press flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-db-border bg-db-surface p-3 text-left caption-3 text-db-text"
          onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') + '?view=todo' })}>
          <span>{more}</span>
          <span className="inline-flex items-center gap-1 text-db-accent">{t('popup.todo')} <ArrowRight aria-hidden="true" size={14} /></span>
        </button>
      )}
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
        !pending.length && !busy && !needsAttention && <p className="m-0 rounded-lg border border-db-border bg-db-surface px-4 py-6 text-center body-6 text-db-muted">{t('todo.empty')}</p>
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
  const { dashboard, store, syncing, refresh } = useDashboard();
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
      <Body dashboard={dashboard} now={now} store={store} syncing={syncing} refresh={refresh} />
    </DoneToastProvider>
  );
}
