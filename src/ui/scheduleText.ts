import { format } from 'date-fns';
import type { ScheduleError } from '../core/types';
import type { SetResult } from '../schedule/feed';
import { translate, type MessageKey } from './i18n';

/** Why a class schedule could not be read, as the student reads it. */
export const SCHEDULE_ERROR: Record<ScheduleError, MessageKey> = {
  bad_url: 'schedule.error.bad_url',
  no_access: 'schedule.error.no_access',
  network: 'schedule.error.network',
  signed_out: 'schedule.error.signed_out',
  not_calendar: 'schedule.error.not_calendar',
  empty: 'schedule.error.empty',
};

/** "Aug 24 – Dec 11", or '' without dates. */
export function termRange(from?: string, to?: string): string {
  return from && to ? `${format(new Date(from), 'MMM d')} – ${format(new Date(to), 'MMM d')}` : '';
}

/** The note DueBoard shows on the Scheduling Assistant page once it has tried to save the schedule. */
export function captureNote(r: SetResult): string {
  if (!r.ok) return translate('schedule.captureFailed', { reason: translate(SCHEDULE_ERROR[r.error]) });
  return translate('schedule.captured', { n: r.count, range: termRange(r.from, r.to) });
}
