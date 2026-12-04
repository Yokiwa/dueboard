import { useState } from 'react';
import { browser } from 'wxt/browser';
import type { StoreShape } from '../../core/types';
import { SCHEDULING_ASSISTANT_URL, scheduleCount, scheduleRange } from '../../schedule/feed';
import { clearClassSchedule, saveSettings } from '../../storage/store';
import { secondaryBtn } from '../forms';
import { useT } from '../i18n';
import { sendToBackground } from '../messaging';
import { SCHEDULE_ERROR, termRange } from '../scheduleText';

/** Signed out of MyPurdue this long, the background sign-in isn't working on its own: offer the Scheduling Assistant. */
const SIGN_IN_HELP_MS = 48 * 3600_000;

/**
 * Settings: the class schedule DueBoard reads from MyPurdue in the background (on by default). Shows what was read,
 * why the last read failed, and, only when signing back in on its own hasn't worked for 2 days, the one thing to do.
 */
export function ClassScheduleSettings({ store, className }: { store: StoreShape; className: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const on = store.settings.schedule;
  const schedule = store.classSchedule;
  const range = schedule ? scheduleRange(schedule) : null;
  const read = Boolean(schedule?.readAt);
  const failed = schedule?.error && (!read || Date.parse(schedule.error.at) > Date.parse(schedule.readAt)) ? schedule.error : undefined;
  const ago = (iso: string) => t('ago', { now: new Date(), iso });
  const signedOut = failed?.reason === 'signed_out';
  const needsHelp = signedOut && Date.now() - Date.parse(failed!.since ?? failed!.at) >= SIGN_IN_HELP_MS;
  const failText = failed && t(needsHelp ? 'schedule.error.signed_out_long' : SCHEDULE_ERROR[failed.reason]);

  async function update() {
    setBusy(true);
    try {
      await sendToBackground({ type: 'refreshSchedule' }).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(next: boolean) {
    await saveSettings({ schedule: next });
    if (next) await update();
    else await clearClassSchedule();
  }

  return (
    <section className={className}>
      <h2 className="m-0 heading-6">{t('schedule.title')}</h2>
      <label className="flex items-center gap-3 body-5">
        <input type="checkbox" checked={on} onChange={(e) => void toggle(e.target.checked)} />
        {t('schedule.toggle')}
      </label>
      <p className="m-0 body-6 text-db-faint">{t('schedule.hint')}</p>
      {on && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-db-border-soft bg-db-subtle px-3 py-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="body-5">
              {!schedule || (!read && !failed)
                ? t('schedule.waiting')
                : read
                  ? scheduleCount(schedule) > 0
                    ? t('schedule.status', { n: scheduleCount(schedule), range: termRange(range?.from, range?.to), ago: ago(schedule.readAt) })
                    : t('schedule.none', { ago: ago(schedule.readAt) })
                  : failText}
            </span>
            {read && failed && (signedOut && !needsHelp
              ? <span className="caption-3 text-db-muted">{failText}</span>
              : <span className="caption-3 text-db-urgent-fg">{t('schedule.stale', { reason: failText! })}</span>)}
          </div>
          <div className="flex flex-wrap gap-2">
            {needsHelp && (
              <button type="button" className={secondaryBtn} onClick={() => void browser.tabs.create({ url: SCHEDULING_ASSISTANT_URL })}>
                {t('schedule.signIn')}
              </button>
            )}
            <button type="button" className={secondaryBtn} disabled={busy} onClick={() => void update()}>
              {t(busy ? 'schedule.updating' : 'schedule.update')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
