/**
 * Getting the class schedule from Purdue's Scheduling Assistant (Timetabling / UniTime, reached from MyPurdue →
 * Register for Classes). Once the student's schedule shows there, the page carries its own "Export in iCalendar
 * format" link (…/Timetabling/calendar?sid=<term>&cid=<course-class>,…): the student's own sections, readable
 * without a sign-in. DueBoard takes that link; it does not read anything else on the page.
 */

export const TIMETABLE_HOST = 'timetable.mypurdue.purdue.edu';
export const TIMETABLE_ORIGIN = `https://${TIMETABLE_HOST}/*`;
export const SCHEDULING_ASSISTANT_URL = `https://${TIMETABLE_HOST}/Timetabling/sectioning`;
/** A capture the student started is forgotten after this long. */
export const CAPTURE_TTL_MS = 30 * 60_000;

/** Whether a page is on Purdue's Timetabling site. */
export function isTimetablePage(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === TIMETABLE_HOST;
  } catch {
    return false;
  }
}

/**
 * The page's calendar link when it is one DueBoard takes: on the same Timetabling site as the page, the calendar
 * export, and naming classes (cid) or an encoded personal schedule (q). Otherwise null.
 */
export function acceptScheduleLink(link: unknown, pageUrl: string | undefined): string | null {
  if (typeof link !== 'string' || !isTimetablePage(pageUrl) || !isTimetablePage(link)) return null;
  const u = new URL(link);
  if (!/\/calendar$/.test(u.pathname)) return null;
  const classes = u.searchParams.get('cid');
  if (!u.searchParams.get('q') && !(u.searchParams.get('sid') && classes && /\d+-\d+/.test(classes))) return null;
  return u.toString();
}

/**
 * Injected into the Scheduling Assistant tab (runs in the page's isolated world, so it is self-contained): waits for
 * the iCalendar export link to appear or change (the student picks a term, the schedule loads) and hands it to
 * DueBoard, then shows DueBoard's answer in a small note on the page.
 */
export function watchForScheduleLink(): void {
  const w = window as unknown as { __dueboardSchedule?: boolean };
  if (w.__dueboardSchedule) return;
  w.__dueboardSchedule = true;
  type Runtime = { runtime: { sendMessage(msg: unknown): Promise<unknown> | void } };
  const g = globalThis as unknown as { browser?: Runtime; chrome?: Runtime };
  const api = (g.chrome ?? g.browser)!;
  let last = '';
  let note: HTMLDivElement | null = null;
  const show = (text: string) => {
    if (!note) {
      note = document.createElement('div');
      note.setAttribute('role', 'status');
      note.style.cssText =
        'position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:360px;padding:12px 16px;border-radius:12px;background:#1f2937;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25)';
      document.body.appendChild(note);
    }
    note.textContent = text;
  };
  const check = () => {
    const link = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="calendar?"]'))
      .map((a) => a.href)
      .find((h) => /[?&](q|cid)=[^&]/.test(h));
    if (!link || link === last) return;
    last = link;
    void Promise.resolve(api.runtime.sendMessage({ type: 'scheduleLink', url: link }))
      .then((r: unknown) => {
        const text = r && typeof r === 'object' && typeof (r as { text?: unknown }).text === 'string' ? (r as { text: string }).text : '';
        if (text) show(text);
      })
      .catch(() => undefined);
  };
  const observer = new MutationObserver(check);
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
  check();
  setTimeout(() => observer.disconnect(), 30 * 60_000);
}

export interface CaptureDeps {
  /** The tab DueBoard opened for the capture, and when. */
  pending(): Promise<{ id: number; at: number } | undefined>;
  remember(tabId: number | null): Promise<void>;
  inject(tabId: number): Promise<void>;
  save(url: string): Promise<{ ok: true; count: number; from?: string; to?: string } | { ok: false; error: string }>;
  /** The note shown on the page. */
  describe(result: Awaited<ReturnType<CaptureDeps['save']>>): string;
  now(): number;
}

/** The capture tab finished loading a Timetabling page (after a sign-in, or a term change): watch it for the link. */
export async function onCaptureTabUpdated(tabId: number, url: string | undefined, complete: boolean, deps: CaptureDeps): Promise<void> {
  if (!complete || !isTimetablePage(url)) return;
  const entry = await deps.pending();
  if (!entry || entry.id !== tabId) return;
  if (deps.now() - entry.at > CAPTURE_TTL_MS) return deps.remember(null);
  await deps.inject(tabId).catch(() => undefined);
}

/**
 * A link sent by the watcher. Taken only from the tab DueBoard opened for this, and only while that capture is on;
 * the capture stays on so that picking another term replaces the link (the note on the page says what was saved).
 */
export async function onScheduleLink(link: unknown, sender: { url?: string; tab?: { id?: number } } | undefined, deps: CaptureDeps): Promise<{ text: string } | undefined> {
  const entry = await deps.pending();
  if (!entry || sender?.tab?.id !== entry.id || deps.now() - entry.at > CAPTURE_TTL_MS) return undefined;
  const url = acceptScheduleLink(link, sender.url);
  if (!url) return undefined;
  return { text: deps.describe(await deps.save(url)) };
}
