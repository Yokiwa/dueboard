import { format } from 'date-fns';
import type { FoundDue } from './types';

/**
 * WileyPLUS's assessment player (education.wiley.com/was/ui/v2/assessment-player/index.html?launchId=…) loads the
 * assignment through same-origin JSON reads, the same ones its own page makes with the student's session:
 *
 * 1. /was/api/v1/launches/{launchId}: the launch, with the assignment title and the ids of its settings;
 * 2. /was/api/v1/assignment-settings/master-assessment/…/user/…: `data.dueDate`, the deadline in epoch milliseconds,
 *    already including an extension given to this student.
 *
 * Reading these is exact (no year to guess, no wording to match) and does not wait for the page to render. They are
 * Wiley's internal API, not a published one: any change in shape gives null, and the page reader takes over.
 */
const ORIGIN = 'https://education.wiley.com';
const API = `${ORIGIN}/was/api/v1`;

/** The launch id of an assessment player address, or null for any other page. */
export function wileyLaunchId(href: string): string | null {
  try {
    const url = new URL(href);
    if (url.origin !== ORIGIN || !url.pathname.startsWith('/was/ui/v2/assessment-player/')) return null;
    const id = url.searchParams.get('launchId');
    return id && /^[\w-]{8,100}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

interface WileyLaunch {
  lmsAssignmentTitle?: unknown;
  masterAssessmentId?: unknown;
  contextId?: unknown;
  resourceLinkId?: unknown;
  sectionKey?: unknown;
  userId?: unknown;
}
interface WileySettings {
  data?: { dueDate?: unknown } | null;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>;

const id = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : null);

/** The assignment's title and due date from Wiley's JSON, or null when any step fails. Only reads. */
export async function findDueWileyApi(href: string, fetchImpl: FetchLike): Promise<FoundDue | null> {
  const launchId = wileyLaunchId(href);
  if (!launchId) return null;
  const json = async <T>(url: string): Promise<T | null> => {
    try {
      const res = await fetchImpl(url, { credentials: 'include', headers: { accept: 'application/json' } });
      if (!res.ok) return null;
      const body: unknown = await res.json();
      return body && typeof body === 'object' ? (body as T) : null;
    } catch {
      return null;
    }
  };
  const launch = await json<WileyLaunch>(`${API}/launches/${encodeURIComponent(launchId)}`);
  if (!launch) return null;
  const title = typeof launch.lmsAssignmentTitle === 'string' ? launch.lmsAssignmentTitle.trim() : '';
  const parts = [launch.masterAssessmentId, launch.contextId, launch.resourceLinkId, launch.sectionKey, launch.userId].map(id);
  if (!title || parts.some((p) => p === null)) return null;
  const [master, context, resource, section, user] = parts.map((p) => encodeURIComponent(p!));
  const settings = await json<WileySettings>(`${API}/assignment-settings/master-assessment/${master}/context/${context}/resource/${resource}/section/${section}/user/${user}`);
  const due = settings?.data?.dueDate;
  if (typeof due !== 'number' || !Number.isFinite(due) || due <= 0) return null;
  const at = new Date(due);
  // Worded like Wiley's own page ("Due Sunday, Oct 18 at 11:59 PM"), in the student's time zone.
  return { title: title.slice(0, 300), dueAt: at.toISOString(), evidence: `Due ${format(at, "EEEE, MMM d 'at' h:mm a")}` };
}
