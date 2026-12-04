import type { ReadReport } from './report';

/**
 * What the feedback page posts and the Worker accepts. Shared by both, so it imports nothing at runtime: the Worker
 * bundles this file without the extension.
 */

export const CATEGORIES = ['missing', 'wrong-date', 'wrong-done', 'broken', 'idea'] as const;
export type Category = (typeof CATEGORIES)[number];
export const FROMS = ['dashboard', 'popup', 'settings'] as const;
export type From = (typeof FROMS)[number];
export const MAX_MESSAGE = 5_000;
export const MAX_BODY_BYTES = 64 * 1024;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface FeedbackPayload {
  category: Category;
  message: string;
  email?: string;
  from: From;
  version: string;
  report?: ReadReport;
}
export type PayloadError = 'category' | 'message' | 'email' | 'from' | 'version' | 'size';

/** A problem report needs a message or the read report; an idea needs words. */
export function canSend(category: Category, message: string, hasReport: boolean): boolean {
  const text = message.trim();
  if (text.length > MAX_MESSAGE) return false;
  return text.length > 0 || (category !== 'idea' && hasReport);
}

export function validatePayload(raw: unknown): { ok: true; payload: FeedbackPayload } | { ok: false; error: PayloadError } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!CATEGORIES.includes(r.category as Category)) return { ok: false, error: 'category' };
  const hasReport = r.report !== undefined && r.report !== null && typeof r.report === 'object';
  if (typeof r.message !== 'string' || !canSend(r.category as Category, r.message, hasReport)) return { ok: false, error: 'message' };
  if (r.email !== undefined && (typeof r.email !== 'string' || r.email.length > 254 || !EMAIL.test(r.email))) return { ok: false, error: 'email' };
  if (!FROMS.includes(r.from as From)) return { ok: false, error: 'from' };
  if (typeof r.version !== 'string' || !/^\d+(\.\d+){0,3}$/.test(r.version)) return { ok: false, error: 'version' };
  if (new TextEncoder().encode(JSON.stringify(raw)).length > MAX_BODY_BYTES) return { ok: false, error: 'size' };
  return { ok: true, payload: raw as FeedbackPayload };
}

/** The report names a Brightspace tool DueBoard doesn't know (the issue gets the `unknown-platform` label). */
export function hasUnknownLti(report: ReadReport | undefined): boolean {
  return Boolean(report?.courses.some((c) => c.unknownTools.some((t) => t.kind === 'lti')));
}
