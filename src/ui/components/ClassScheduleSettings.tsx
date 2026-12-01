import { useId, useState, type FormEvent } from 'react';
import { browser } from 'wxt/browser';
import type { ScheduleError, StoreShape } from '../../core/types';
import { TIMETABLE_ORIGIN } from '../../schedule/capture';
import { feedOrigin, normalizeFeedUrl, scheduleCount, scheduleRange, type SetResult } from '../../schedule/feed';
import { clearClassSchedule } from '../../storage/store';
import { field, label, primaryBtn, secondaryBtn } from '../forms';
import { useT } from '../i18n';
import { sendToBackground } from '../messaging';
import { SCHEDULE_ERROR, termRange } from '../scheduleText';

/**
 * Settings: the student's class schedule. "Get my schedule from MyPurdue" opens Purdue's Scheduling Assistant and
 * DueBoard takes the schedule's iCalendar link from it; any iCalendar link can also be pasted. Class times then show
 * in the calendar's week view, even for courses that post none.
 */
export function ClassScheduleSettings({ store, className }: { store: StoreShape; className: string }) {
  const t = useT();
  const id = useId();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<ScheduleError | null>(null);
  const schedule = store.classSchedule;
  const range = schedule ? scheduleRange(schedule) : null;

  async function capture() {
    setError(null);
    // Asked first, while the click still counts as the student's: the browser only shows the prompt then.
    const allowed = await browser.permissions.request({ origins: [TIMETABLE_ORIGIN] }).catch(() => false);
    if (!allowed) return setError('no_access');
    await sendToBackground({ type: 'captureSchedule' }).catch(() => undefined);
    setOpened(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const link = normalizeFeedUrl(url);
    if (!link) return setError('bad_url');
    setError(null);
    setBusy(true);
    try {
      const allowed = await browser.permissions.request({ origins: [feedOrigin(link)] }).catch(() => false);
      if (!allowed) return setError('no_access');
      const r = await sendToBackground<SetResult | undefined>({ type: 'setSchedule', url: link }).catch(() => undefined);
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
      {schedule && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-db-border-soft bg-db-subtle px-3 py-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="body-5">
              {t('schedule.status', { n: scheduleCount(schedule), range: termRange(range?.from, range?.to), ago: t('ago', { now: new Date(), iso: schedule.readAt }) })}
            </span>
            {schedule.error && <span className="caption-3 text-db-urgent-fg">{t('schedule.stale', { reason: t(SCHEDULE_ERROR[schedule.error.reason]) })}</span>}
          </div>
          <button type="button" className={secondaryBtn} onClick={() => void clearClassSchedule()}>
            {t('schedule.remove')}
          </button>
        </div>
      )}
      <div className="flex flex-col items-start gap-2">
        <button type="button" className={primaryBtn} onClick={() => void capture()}>
          {t('schedule.get')}
        </button>
        <p className="m-0 caption-3 text-db-muted">{t(opened ? 'schedule.opened' : 'schedule.getHint')}</p>
      </div>
      {error && (
        <p role="alert" className="m-0 caption-3 text-db-urgent-fg">
          {t(SCHEDULE_ERROR[error])}
        </p>
      )}
      <details className="flex flex-col gap-3">
        <summary className="cursor-pointer caption-3 text-db-muted">{t('schedule.paste')}</summary>
        <form className="mt-3 flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
          <p className="m-0 caption-3 text-db-faint">{t('schedule.pasteHint')}</p>
          <label className={label} htmlFor={`${id}-url`}>
            {t('schedule.label')}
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
          <div>
            <button type="submit" className={secondaryBtn} disabled={busy || !url.trim()}>
              {t(busy ? 'schedule.reading' : 'schedule.add')}
            </button>
          </div>
        </form>
      </details>
      <p className="m-0 caption-3 text-db-faint">{t('schedule.privacy')}</p>
    </section>
  );
}
