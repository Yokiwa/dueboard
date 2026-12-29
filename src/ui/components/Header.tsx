import type { ReactNode } from 'react';
import type { VisitProgress } from '../../storage/store';
import { format } from 'date-fns';
import { ArrowClockwise, ChatCircleText, Gear } from '@phosphor-icons/react';
import { iconBtn, primaryBtn, secondaryBtn } from '../forms';
import { useT } from '../i18n';

/** What a running sync is doing, for the dashboard header and the popup. */
export function progressLabel(progress: VisitProgress, t: ReturnType<typeof useT>): string {
  if (progress.phase === 'session') return t('sync.reconnecting');
  if (progress.phase === 'sources') return t('sync.fetching');
  if (progress.phase === 'syllabus') return t('sync.syllabi');
  return t('sync.visiting', { done: progress.done, total: progress.total });
}

export interface HeaderProps {
  now: Date;
  pendingWeek: number;
  lastSynced: string | null;
  syncing: boolean;
  /** While platform pages are read after a sync. */
  progress?: VisitProgress | null;
  onRefresh(): void;
  /** Opens DueBoard's settings page. */
  onSettings?(): void;
  /** Opens the feedback page; no button without it. */
  onFeedback?(): void;
  /** User-invoked sign-in when silent recovery cannot complete. Never called automatically. */
  onReconnect?(): void;
  /** Platforms whose last sync failed, named after the sync time so "Synced" never hides them. */
  failing?: { name: string; signedOut: boolean; lastSuccess?: string; calendar?: boolean }[];
  /** Optional row under the heading. */
  children?: ReactNode;
  /** Controls shown next to Refresh (the dashboard puts its theme switcher here). */
  actions?: ReactNode;
}

function greetingKey(now: Date) {
  const h = now.getHours();
  if (h >= 5 && h < 12) return 'greeting.morning' as const;
  if (h >= 12 && h < 18) return 'greeting.afternoon' as const;
  return 'greeting.evening' as const;
}

export function Header({ now, pendingWeek, lastSynced, syncing, progress, failing = [], onRefresh, onSettings, onFeedback, onReconnect, children, actions }: HeaderProps) {
  const t = useT();
  const date = format(now, 'EEEE, MMMM d');
  const greet = t(greetingKey(now));
  const busy = syncing || Boolean(progress);
  const failed = busy ? [] : failing.map((f) => (f.signedOut ? t('sync.signedOut', { name: f.name }) : t('sync.failedShort', { name: f.name })));
  const reconnect = !busy && failing.some(f => f.name === 'Brightspace' && f.signedOut);
  const calendar = failing.find(f => f.calendar);
  const calendarWarning = calendar && !reconnect ? [
    t('sync.calendarUnavailable'),
    calendar.lastSuccess && t('sync.saved', { ago: t('ago', { iso: calendar.lastSuccess, now }) }),
    failing.length > 1 && t('sync.partial'),
  ].filter(Boolean).join(' · ') : undefined;
  const details = !busy ? failing.map(f => [f.signedOut ? t('sync.signedOut', { name: f.name }) : t('sync.failedShort', { name: f.name }), f.lastSuccess ? t('sync.saved', { ago: t('ago', { iso: f.lastSuccess, now }) }) : t('sync.never')].join(' · ')).join('\n') : undefined;
  const title = pendingWeek > 0 ? t('header.pendingWeek', { greet, n: pendingWeek })
    : calendar ? greet : t('header.noneWeek', { greet });
  return (
    <header className="dashboard-header db-rise flex flex-wrap items-end justify-between gap-6">
      <div className="flex min-w-0 max-w-[680px] flex-col gap-3">
        <time dateTime={format(now, 'yyyy-MM-dd')} className="dashboard-date body-5 text-db-muted">{date}</time>
        <h1 tabIndex={-1} className="m-0 heading-4 tracking-tight sm:heading-3">
          <span className="hero-text">{title}</span>
        </h1>
        {children}
      </div>
      <div className="dashboard-sync flex flex-wrap items-center gap-2">
        <span role="status" title={details} className="flex items-center gap-2 caption-2 text-db-muted">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${busy ? 'animate-pulse bg-db-accent' : failed.length ? 'bg-db-flame' : lastSynced ? 'bg-db-ok' : 'bg-db-faint'}`}
          />
          {progress
            ? progressLabel(progress, t)
            : syncing
            ? t('sync.fetching')
            : calendarWarning ?? [lastSynced ? t(failed.length ? 'sync.saved' : 'sync.synced', { ago: t('ago', { iso: lastSynced, now }) }) : t('sync.never'), ...(failed.length ? [t(reconnect ? 'sync.signInNeeded' : 'sync.partial')] : [])].join(' · ')}
        </span>
        {reconnect && onReconnect && <button type="button" onClick={onReconnect} className={`${primaryBtn} dashboard-reconnect`}>{t('sync.reconnectButton')}</button>}
        <button type="button" onClick={onRefresh} disabled={syncing} className={secondaryBtn}>
          <ArrowClockwise aria-hidden="true" size={16} weight="bold" />
          {syncing ? t('sync.syncing') : t('refresh')}
        </button>
        {actions}
        {onFeedback && (
          <button type="button" onClick={onFeedback} aria-label={t('feedback.open')} title={t('feedback.open')} className={iconBtn}>
            <ChatCircleText aria-hidden="true" size={18} />
          </button>
        )}
        {onSettings && (
          <button type="button" onClick={onSettings} aria-label={t('settings')} title={t('settings')} className={iconBtn}>
            <Gear aria-hidden="true" size={18} />
          </button>
        )}
      </div>
    </header>
  );
}
