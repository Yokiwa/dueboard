import { afterEach, describe, expect, it, vi } from 'vitest';
import { acceptScheduleLink, CAPTURE_TTL_MS, onCaptureTabUpdated, onScheduleLink, watchForScheduleLink, type CaptureDeps } from '../../src/schedule/capture';
import { captureNote } from '../../src/ui/scheduleText';

const PAGE = 'https://timetable.mypurdue.purdue.edu/Timetabling/sectioning#2';
const LINK = 'https://timetable.mypurdue.purdue.edu/Timetabling/calendar?sid=4183&cid=101-2001,101-2002,205-3301';

describe('acceptScheduleLink', () => {
  it("takes the Scheduling Assistant's iCalendar export of the student's classes", () => {
    expect(acceptScheduleLink(LINK, PAGE)).toBe(LINK);
    expect(acceptScheduleLink(`${LINK}&ft=MWF-120-6`, PAGE)).toBe(`${LINK}&ft=MWF-120-6`);
    expect(acceptScheduleLink('https://timetable.mypurdue.purdue.edu/Timetabling/calendar?q=AbC_dE', PAGE)).toContain('q=AbC_dE');
  });

  it('refuses other sites, other pages, and a schedule without classes', () => {
    expect(acceptScheduleLink('https://evil.example.com/Timetabling/calendar?sid=1&cid=1-2', PAGE)).toBeNull();
    expect(acceptScheduleLink(LINK, 'https://evil.example.com/page')).toBeNull();
    expect(acceptScheduleLink('https://timetable.mypurdue.purdue.edu/Timetabling/export?sid=1&cid=1-2', PAGE)).toBeNull();
    expect(acceptScheduleLink('https://timetable.mypurdue.purdue.edu/Timetabling/calendar?sid=4183&cid=', PAGE)).toBeNull();
    expect(acceptScheduleLink('http://timetable.mypurdue.purdue.edu/Timetabling/calendar?sid=1&cid=1-2', PAGE)).toBeNull();
    expect(acceptScheduleLink(42, PAGE)).toBeNull();
  });
});

function deps(over: Partial<CaptureDeps> = {}): CaptureDeps & { saved: string[]; injected: number[]; remembered: (number | null)[] } {
  const saved: string[] = [];
  const injected: number[] = [];
  const remembered: (number | null)[] = [];
  return {
    saved,
    injected,
    remembered,
    pending: async () => ({ id: 7, at: 1_000 }),
    remember: async (id) => void remembered.push(id),
    inject: async (id) => void injected.push(id),
    save: async (url) => {
      saved.push(url);
      return { ok: true, count: 5, from: '2026-08-24T13:30:00.000Z', to: '2026-12-11T14:30:00.000Z' };
    },
    describe: captureNote,
    now: () => 2_000,
    ...over,
  };
}

describe('onCaptureTabUpdated', () => {
  it('watches the capture tab each time it finishes loading a Timetabling page', async () => {
    const d = deps();
    await onCaptureTabUpdated(7, PAGE, true, d);
    await onCaptureTabUpdated(7, PAGE, false, d);
    await onCaptureTabUpdated(7, 'https://login.microsoftonline.com/x', true, d);
    await onCaptureTabUpdated(8, PAGE, true, d);
    expect(d.injected).toEqual([7]);
  });

  it('forgets a capture that was started too long ago', async () => {
    const d = deps({ now: () => 1_000 + CAPTURE_TTL_MS + 1 });
    await onCaptureTabUpdated(7, PAGE, true, d);
    expect(d.injected).toEqual([]);
    expect(d.remembered).toEqual([null]);
  });
});

describe('onScheduleLink', () => {
  it('saves the link from the capture tab and answers with the note for the page', async () => {
    const d = deps();
    const r = await onScheduleLink(LINK, { url: PAGE, tab: { id: 7 } }, d);
    expect(d.saved).toEqual([LINK]);
    expect(r?.text).toBe('DueBoard saved your class schedule: 5 classes, Aug 24 – Dec 11. You can close this tab.');
  });

  it('ignores links from other tabs, after the capture ended, or that are not a schedule', async () => {
    const d = deps();
    expect(await onScheduleLink(LINK, { url: PAGE, tab: { id: 8 } }, d)).toBeUndefined();
    expect(await onScheduleLink(LINK, { url: PAGE, tab: { id: 7 } }, deps({ pending: async () => undefined }))).toBeUndefined();
    expect(await onScheduleLink('https://evil.example.com/calendar?q=1', { url: PAGE, tab: { id: 7 } }, d)).toBeUndefined();
    expect(d.saved).toEqual([]);
  });

  it('tells the student on the page when the schedule could not be saved', async () => {
    const r = await onScheduleLink(LINK, { url: PAGE, tab: { id: 7 } }, deps({ save: async () => ({ ok: false, error: 'network' }) }));
    expect(r?.text).toBe("DueBoard couldn't save your class schedule. Couldn't reach that link. Check your connection and try again.");
  });
});

describe('watchForScheduleLink', () => {
  afterEach(() => {
    delete (globalThis as { chrome?: unknown }).chrome;
    delete (window as { __dueboardSchedule?: boolean }).__dueboardSchedule;
    document.body.innerHTML = '';
  });

  it('sends the export link once the schedule shows, again when it changes, and shows the answer', async () => {
    const sendMessage = vi.fn(async () => ({ text: 'DueBoard saved your class schedule.' }));
    (globalThis as { chrome?: unknown }).chrome = { runtime: { sendMessage } };
    watchForScheduleLink();
    watchForScheduleLink(); // a second injection does nothing
    expect(sendMessage).not.toHaveBeenCalled();

    const a = document.createElement('a');
    a.href = 'https://timetable.mypurdue.purdue.edu/Timetabling/calendar?sid=4183&cid=';
    a.title = 'Export in iCalendar format.';
    document.body.appendChild(a);
    await vi.waitFor(() => expect(document.querySelector('a')).toBeTruthy());
    expect(sendMessage).not.toHaveBeenCalled(); // no classes yet

    a.href = LINK;
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledWith({ type: 'scheduleLink', url: LINK }));
    await vi.waitFor(() => expect(document.querySelector('[role="status"]')?.textContent).toBe('DueBoard saved your class schedule.'));

    a.href = `${LINK},300-4001`;
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
  });
});
