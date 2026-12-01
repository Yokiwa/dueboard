import { format } from 'date-fns';
import type { ScheduleError } from '../core/types';
import type { MessageKey } from './i18n';

/** Why the class schedule could not be read, as the student reads it. */
export const SCHEDULE_ERROR: Record<ScheduleError, MessageKey> = {
  no_access: 'schedule.error.no_access',
  network: 'schedule.error.network',
  signed_out: 'schedule.error.signed_out',
  not_calendar: 'schedule.error.not_calendar',
};

/** "Aug 24 – Dec 11", or '' without dates. */
export function termRange(from?: string, to?: string): string {
  return from && to ? `${format(new Date(from), 'MMM d')} – ${format(new Date(to), 'MMM d')}` : '';
}
