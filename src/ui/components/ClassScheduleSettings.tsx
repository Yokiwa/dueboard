import { useId, useState, type FormEvent } from 'react';
import { browser } from 'wxt/browser';
import type { ScheduleError, StoreShape } from '../../core/types';
import { feedOrigin, normalizeFeedUrl, scheduleCount } from '../../schedule/feed';
import { clearClassSchedule } from '../../storage/store';
import { field, label, primaryBtn, secondaryBtn } from '../forms';
import { useT, type MessageKey } from '../i18n';
import { sendToBackground } from '../messaging';

const ERROR: Record<ScheduleError, MessageKey> = {
  bad_url: 'schedule.error.bad_url',
  no_access: 'schedule.error.no_access',
  network: 'schedule.error.network',
  signed_out: 'schedule.error.signed_out',
  not_calendar: 'schedule.error.not_calendar',
  empty: 'schedule.error.empty',
};

type SetResult = { ok: true; count: number } | { ok: false; error: ScheduleError } | undefined;

/**
 * Settings: the student's class schedule from an iCalendar link (Purdue: Timetabling → Personal Schedule →
 * Export iCalendar). Class times then show in the calendar's week view, even for courses that post none.
 */
export function ClassScheduleSettings({ store, className }: { store: StoreShape; className: string }) {
  const t = useT();
  const id = useId();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ScheduleError | null>(null);
  const schedule = store.classSchedule;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const link = normalizeFeedUrl(url);
    if (!link) return setError('bad_url');
    setError(null);
    setBusy(true);
    try {
      // Asked first, while the click still counts as the student's: the browser only shows the prompt then.
      const allowed = await browser.permissions.request({ origins: [feedOrigin(link)] }).catch(() => false);
      if (!allowed) return setError('no_access');
      const r = await sendToBackground<SetResult>({ type: 'setSchedule', url: link }).catch(() => undefined);
      if (!r) return setError('network');
      if (!r.ok) return setError(r.error);
      setUrl('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={className} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="m-0 heading-6">
        {t('schedule.title')}
      </h2>
      <p className="m-0 body-6 text-db-faint">{t('schedule.hint')}</p>
      <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 body-6 text-db-muted">
        <li>{t('schedule.step1')}</li>
        <li>{t('schedule.step2')}</li>
        <li>{t('schedule.step3')}</li>
      </ol>
      {schedule && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-db-border-soft bg-db-subtle px-3 py-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="body-5">{t('schedule.status', { n: scheduleCount(schedule), ago: t('ago', { now: new Date(), iso: schedule.readAt }) })}</span>
            {schedule.error && <span className="caption-3 text-db-urgent-fg">{t('schedule.stale', { reason: t(ERROR[schedule.error.reason]) })}</span>}
          </div>
          <button type="button" className={secondaryBtn} onClick={() => void clearClassSchedule()}>
            {t('schedule.remove')}
          </button>
        </div>
      )}
      <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
        <label className={label} htmlFor={`${id}-url`}>
          {t(schedule ? 'schedule.replaceLabel' : 'schedule.label')}
          <input
            id={`${id}-url`}
            className={field}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="m-0 caption-3 text-db-urgent-fg">
            {t(ERROR[error])}
          </p>
        )}
        <div>
          <button type="submit" className={primaryBtn} disabled={busy || !url.trim()}>
            {t(busy ? 'schedule.reading' : 'schedule.add')}
          </button>
        </div>
      </form>
      <p className="m-0 caption-3 text-db-faint">{t('schedule.privacy')}</p>
    </section>
  );
}
