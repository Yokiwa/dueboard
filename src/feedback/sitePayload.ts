import { EMAIL } from './payload';

/**
 * What the website's own forms post to the feedback Worker's /site route: a request to bring DueBoard to another school,
 * and the optional note on the page that opens after DueBoard is removed. Shared by the site and the Worker, so it
 * imports nothing at runtime beyond payload.ts.
 */

export const SITE_KINDS = ['school', 'uninstall'] as const;
export type SiteKind = (typeof SITE_KINDS)[number];
export const LMS_CHOICES = ['brightspace', 'canvas', 'blackboard', 'moodle', 'other', 'not-sure'] as const;
export type Lms = (typeof LMS_CHOICES)[number];
export const UNINSTALL_REASONS = ['missing-work', 'wrong-dates', 'sign-in', 'too-many-permissions', 'not-useful', 'school-not-supported', 'other'] as const;
export type UninstallReason = (typeof UNINSTALL_REASONS)[number];
export const SITE_MAX_MESSAGE = 2_000;
export const SITE_MAX_BYTES = 8 * 1024;

export interface SitePayload {
  kind: SiteKind;
  /** The school's name (school requests only). */
  school?: string;
  lms?: Lms;
  reasons?: UninstallReason[];
  message?: string;
  email?: string;
  /** The extension version that was removed, from the uninstall page's address. */
  version?: string;
  /** A field people never see; bots fill it in. */
  website?: string;
}
export type SitePayloadError = 'kind' | 'school' | 'lms' | 'reasons' | 'message' | 'email' | 'version' | 'bot' | 'empty' | 'size';

export function validateSitePayload(raw: unknown): { ok: true; payload: SitePayload } | { ok: false; error: SitePayloadError } {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  if (!SITE_KINDS.includes(r.kind as SiteKind)) return { ok: false, error: 'kind' };
  if (r.website !== undefined && r.website !== '') return { ok: false, error: 'bot' };
  if (r.message !== undefined && (typeof r.message !== 'string' || r.message.length > SITE_MAX_MESSAGE)) return { ok: false, error: 'message' };
  if (r.email !== undefined && r.email !== '' && (typeof r.email !== 'string' || r.email.length > 254 || !EMAIL.test(r.email))) return { ok: false, error: 'email' };
  if (r.version !== undefined && (typeof r.version !== 'string' || !/^\d+(\.\d+){0,3}$/.test(r.version))) return { ok: false, error: 'version' };
  if (r.kind === 'school') {
    if (typeof r.school !== 'string' || r.school.trim().length < 2 || r.school.length > 120) return { ok: false, error: 'school' };
    if (r.lms !== undefined && !LMS_CHOICES.includes(r.lms as Lms)) return { ok: false, error: 'lms' };
  } else {
    const reasons = r.reasons ?? [];
    if (!Array.isArray(reasons) || reasons.length > UNINSTALL_REASONS.length || !reasons.every((x) => UNINSTALL_REASONS.includes(x as UninstallReason))) {
      return { ok: false, error: 'reasons' };
    }
    if (reasons.length === 0 && !(typeof r.message === 'string' && r.message.trim())) return { ok: false, error: 'empty' };
  }
  if (new TextEncoder().encode(JSON.stringify(raw)).length > SITE_MAX_BYTES) return { ok: false, error: 'size' };
  return { ok: true, payload: raw as SitePayload };
}
