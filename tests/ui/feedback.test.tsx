import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';

vi.mock('../../src/ui/messaging', () => ({ sendToBackground: vi.fn() }));
import { sendToBackground } from '../../src/ui/messaging';
import { FeedbackView } from '../../src/ui/views/FeedbackView';
import { loadDraft, saveDraft, type SendResult } from '../../src/feedback/send';
import type { FeedbackPayload } from '../../src/feedback/payload';
import type { ReadReport } from '../../src/feedback/report';

const report = (items: boolean): ReadReport => ({
  about: { version: '1.7.0', browser: 'Chrome 142', os: 'macOS', timeZone: 'UTC', utcOffsetMinutes: 0, madeAt: '2026-12-04T00:00:00Z', classSchedule: true },
  sources: {},
  pendingAccess: [],
  courses: [],
  visits: [],
  ...(items && { items: [{ course: 'CHM 11510', title: 'HW 1', type: 'assignment', dueAt: null, sources: ['brightspace'] }] }),
});

const send = vi.fn<(endpoint: string, p: FeedbackPayload) => Promise<SendResult>>();
const view = (consent?: (c: string[]) => Promise<boolean>) =>
  render(<FeedbackView from="dashboard" endpoint="https://w.example/report" send={send} {...(consent && { requestConsent: consent })} />);
const message = () => screen.getByRole('textbox', { name: /tell us more/i }) as HTMLTextAreaElement;
const sendBtn = () => screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
const category = () => screen.getByRole('combobox', { name: 'What happened?' }) as HTMLSelectElement;
const preview = () => JSON.parse(screen.getByTestId('feedback-preview').textContent!) as FeedbackPayload;

describe('FeedbackView', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.spyOn(browser.runtime, 'getManifest').mockReturnValue({ version: '1.7.0' } as never);
    send.mockReset();
    vi.mocked(sendToBackground).mockReset();
    vi.mocked(sendToBackground).mockImplementation(async (msg) => report((msg as { includeItems?: boolean }).includeItems === true));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => undefined) }, configurable: true });
  });

  it('Send is disabled until there is a message or a problem category with the report', async () => {
    view();
    fireEvent.change(category(), { target: { value: 'idea' } });
    await waitFor(() => expect(sendBtn().disabled).toBe(true));
    fireEvent.change(category(), { target: { value: 'missing' } });
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(screen.getByRole('checkbox', { name: /attach the read report/i }));
    await waitFor(() => expect(sendBtn().disabled).toBe(true));
    fireEvent.change(message(), { target: { value: 'HW missing' } });
    expect(sendBtn().disabled).toBe(false);
  });

  it('shows the data hint for missing, wrong-date and wrong-done only', async () => {
    view();
    for (const c of ['missing', 'wrong-date', 'wrong-done']) {
      fireEvent.change(category(), { target: { value: c } });
      expect(screen.queryByText(/leaving an email helps us fix this/)).not.toBeNull();
    }
    for (const c of ['broken', 'idea']) {
      fireEvent.change(category(), { target: { value: c } });
      expect(screen.queryByText(/leaving an email helps us fix this/)).toBeNull();
    }
  });

  it('preview shows exactly the payload that is sent', async () => {
    send.mockResolvedValue({ ok: true, id: 7 });
    view();
    fireEvent.change(message(), { target: { value: '  Sapling is missing ' } });
    fireEvent.change(screen.getByRole('textbox', { name: /email/i }), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /assignment list/i }));
    await waitFor(() => expect(preview().report?.items).toHaveLength(1));
    const shown = preview();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0]![1]).toEqual(shown);
    expect(shown).toMatchObject({ category: 'missing', message: 'Sapling is missing', email: 'me@example.com', from: 'dashboard' });
  });

  it('does not include the report when unticked', async () => {
    send.mockResolvedValue({ ok: true, id: 8 });
    view();
    fireEvent.change(message(), { target: { value: 'Idea' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /attach the read report/i }));
    fireEvent.click(sendBtn());
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0]![1].report).toBeUndefined();
  });

  it('blocks sending with a malformed email', async () => {
    view();
    fireEvent.change(message(), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByRole('textbox', { name: /email/i }), { target: { value: 'nope' } });
    await waitFor(() => expect(sendBtn().disabled).toBe(true));
    expect(screen.getByText(/look like an email address/i)).toBeTruthy();
  });

  it('shows the issue number after sending and clears the draft', async () => {
    send.mockResolvedValue({ ok: true, id: 123 });
    view();
    fireEvent.change(message(), { target: { value: 'Broken' } });
    await waitFor(async () => expect(await loadDraft()).not.toBeNull());
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    expect(await screen.findByText('Thanks, we got it (report #123).')).toBeTruthy();
    await waitFor(async () => expect(await loadDraft()).toBeNull());
  });

  it('keeps the text and offers Copy report when sending fails', async () => {
    send.mockResolvedValue({ ok: false, error: 'unavailable' });
    view();
    fireEvent.change(message(), { target: { value: 'It broke' } });
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    expect(await screen.findByText(/Your text is saved/)).toBeTruthy();
    expect(message().value).toBe('It broke');
    await waitFor(async () => expect((await loadDraft())?.message).toBe('It broke'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy report' }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1));
    expect(JSON.parse(vi.mocked(navigator.clipboard.writeText).mock.calls[0]![0])).toEqual(send.mock.calls[0]![1]);
  });

  it('restores a saved draft on open', async () => {
    await saveDraft({ category: 'wrong-date', message: 'HW 3 date is off', email: 'x@y.co', attachReport: true, includeItems: true });
    view();
    await waitFor(() => expect(message().value).toBe('HW 3 date is off'));
    expect(category().value).toBe('wrong-date');
    expect((screen.getByRole('checkbox', { name: /assignment list/i }) as HTMLInputElement).checked).toBe(true);
  });

  it('works with an empty store', async () => {
    send.mockResolvedValue({ ok: true, id: 1 });
    view();
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0]![1].report?.courses).toEqual([]);
  });

  it('asks for data consent with what is sent, and does not send when refused', async () => {
    const consent = vi.fn(async () => false);
    view(consent);
    fireEvent.change(message(), { target: { value: 'It broke' } });
    fireEvent.change(screen.getByRole('textbox', { name: /email/i }), { target: { value: 'me@example.com' } });
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await waitFor(() => expect(consent).toHaveBeenCalledWith(['technicalAndInteraction', 'websiteContent', 'personallyIdentifyingInfo']));
    expect(await screen.findByText(/Firefox didn’t allow sending/)).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it('sends without the report when it could not be made', async () => {
    vi.mocked(sendToBackground).mockImplementation(async () => ({ error: 'Error: boom' }));
    send.mockResolvedValue({ ok: true, id: 3 });
    view();
    expect(await screen.findByText(/couldn’t make the read report/)).toBeTruthy();
    fireEvent.change(message(), { target: { value: 'It broke' } });
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0]![1].report).toBeUndefined();
    expect(JSON.stringify(send.mock.calls[0]![1])).not.toContain('boom');
  });

  it('does not hang when the background does not answer', async () => {
    vi.mocked(sendToBackground).mockImplementation(async () => {
      throw new Error('Could not establish connection');
    });
    view();
    expect(await screen.findByText(/couldn’t make the read report/)).toBeTruthy();
    fireEvent.change(message(), { target: { value: 'It broke' } });
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
  });

  it('goes back to Settings when opened from Settings, and to the dashboard otherwise', () => {
    const { unmount } = render(<FeedbackView from="settings" endpoint="https://w.example/report" send={send} />);
    expect(screen.getByRole('link', { name: 'Back to settings' }).getAttribute('href')).toMatch(/\/options\.html$/);
    expect(screen.queryByRole('link', { name: 'Back to dashboard' })).toBeNull();
    unmount();
    view();
    expect(screen.getByRole('link', { name: 'Back to dashboard' }).getAttribute('href')).toMatch(/\/dashboard\.html$/);
  });

  it('says so when the report could not be copied', async () => {
    send.mockResolvedValue({ ok: false, error: 'unavailable' });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => Promise.reject(new DOMException('denied', 'NotAllowedError'))) }, configurable: true });
    view();
    fireEvent.change(message(), { target: { value: 'It broke' } });
    await waitFor(() => expect(sendBtn().disabled).toBe(false));
    fireEvent.click(sendBtn());
    fireEvent.click(await screen.findByRole('button', { name: 'Copy report' }));
    expect(await screen.findByText(/couldn’t copy/i)).toBeTruthy();
    expect(screen.queryByText(/Copied\./)).toBeNull();
  });
});
