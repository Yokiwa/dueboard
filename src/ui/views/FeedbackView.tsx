import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Copy, PaperPlaneTilt } from '@phosphor-icons/react';
import { CATEGORIES, EMAIL, MAX_MESSAGE, canSend, isReportShape, type Category, type FeedbackPayload, type From } from '../../feedback/payload';
import type { ReadReport } from '../../feedback/report';
import { dataCategories, requestDataConsent } from '../../feedback/consent';
import { clearDraft, loadDraft, saveDraft, sendFeedback, type SendError } from '../../feedback/send';
import { BrandMark } from '../components/BrandMark';
import { field, label, primaryBtn, secondaryBtn } from '../forms';
import { useT } from '../i18n';
import { sendToBackground } from '../messaging';

const card = 'db-rise flex flex-col gap-4 rounded-2xl border border-db-border bg-db-surface p-6 shadow-sm';
const hint = 'm-0 body-6 text-db-faint';
const check = 'flex items-start gap-2 body-6 text-db-text';
/** Categories where seeing the student's own assignments usually decides the fix. */
const DATA_CATEGORIES: Category[] = ['missing', 'wrong-date', 'wrong-done'];

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent'; id: number; email?: string } | { kind: 'failed'; error: SendError | 'consent' };

export interface FeedbackViewProps {
  from: From;
  endpoint: string;
  /** Replaced in tests. */
  send?: typeof sendFeedback;
  /** Firefox's data consent prompt; replaced in tests. */
  requestConsent?: typeof requestDataConsent;
}

/** The feedback form: what went wrong, an optional email, and a read report the student sees in full before sending. */
export function FeedbackView({ from, endpoint, send = sendFeedback, requestConsent = requestDataConsent }: FeedbackViewProps) {
  const t = useT();
  const [category, setCategory] = useState<Category>('missing');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [attachReport, setAttachReport] = useState(true);
  const [includeItems, setIncludeItems] = useState(false);
  /** null while it is being made; 'failed' when the background couldn't make it (feedback is then sent without it). */
  const [report, setReport] = useState<ReadReport | null | 'failed'>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [copied, setCopied] = useState<boolean | 'failed'>(false);
  const [restored, setRestored] = useState(false);
  const version = browser.runtime.getManifest().version;

  useEffect(() => {
    void loadDraft().then((d) => {
      if (d) {
        setCategory(d.category);
        setMessage(d.message);
        setEmail(d.email);
        setAttachReport(d.attachReport);
        setIncludeItems(d.includeItems);
      }
      setRestored(true);
    });
  }, []);

  // The report is made again whenever what it should contain changes; a slower older answer never wins.
  const asked = useRef(0);
  useEffect(() => {
    if (!attachReport) return;
    const n = ++asked.current;
    setReport(null);
    sendToBackground<unknown>({ type: 'feedbackReport', includeItems }).then(
      (r) => {
        if (n === asked.current) setReport(isReportShape(r) ? r : 'failed');
      },
      () => {
        if (n === asked.current) setReport('failed');
      },
    );
  }, [attachReport, includeItems]);

  useEffect(() => {
    if (!restored || status.kind === 'sent') return;
    const timer = setTimeout(() => void saveDraft({ category, message, email, attachReport, includeItems }), 300);
    return () => clearTimeout(timer);
  }, [restored, category, message, email, attachReport, includeItems, status.kind]);

  const emailTrim = email.trim();
  const emailBad = emailTrim !== '' && !EMAIL.test(emailTrim);
  const payload: FeedbackPayload = useMemo(
    () => ({
      category,
      message: message.trim(),
      ...(emailTrim && { email: emailTrim }),
      from,
      version,
      ...(attachReport && report && report !== 'failed' && { report }),
    }),
    [category, message, emailTrim, from, version, attachReport, report],
  );
  const waitingForReport = attachReport && report === null;
  const ready = !waitingForReport && !emailBad && canSend(category, message, Boolean(payload.report)) && status.kind !== 'sending';

  const submit = async () => {
    if (!ready) return;
    // First, while the click still counts as the student's action: Firefox asks them to allow sending this data.
    if (!(await requestConsent(dataCategories({ report: Boolean(payload.report), email: Boolean(payload.email) })))) {
      setStatus({ kind: 'failed', error: 'consent' });
      return;
    }
    setStatus({ kind: 'sending' });
    setCopied(false);
    const r = await send(endpoint, payload);
    if (r.ok) {
      setStatus({ kind: 'sent', id: r.id, ...(emailTrim && { email: emailTrim }) });
      await clearDraft();
    } else setStatus({ kind: 'failed', error: r.error });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
    } catch {
      // The browser can refuse clipboard access; the preview above still holds the same text.
      setCopied('failed');
    }
  };
  const back = from === 'settings' ? { url: '/options.html' as const, label: t('feedback.backSettings') } : { url: '/dashboard.html' as const, label: t('feedback.back') };

  return (
    <div className="min-h-screen bg-db-bg px-4 py-10">
      <main className="mx-auto flex max-w-[720px] flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandMark className="size-8" />
            <h1 className="m-0 heading-5 tracking-tight">
              <span className="hero-text">{t('feedback.title')}</span>
            </h1>
          </div>
          <a href={browser.runtime.getURL(back.url)} className={secondaryBtn}>
            <ArrowLeft aria-hidden="true" size={16} weight="bold" />
            {back.label}
          </a>
        </div>

        {status.kind === 'sent' ? (
          <section className={card} role="status">
            <p className="m-0 body-4 text-db-text">{t('feedback.sent', { id: status.id })}</p>
            {status.email && <p className={hint}>{t('feedback.sentEmail', { email: status.email })}</p>}
          </section>
        ) : (
          <form
            className={card}
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <p className={hint}>{t('feedback.intro')}</p>
            <label className={label}>
              {t('feedback.category')}
              <select className={field} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`feedback.category.${c}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              {t('feedback.message')}
              <textarea
                className={`${field} min-h-32 py-2`}
                value={message}
                maxLength={MAX_MESSAGE}
                placeholder={t('feedback.messagePlaceholder')}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
            <label className={label}>
              {t('feedback.email')}
              <input className={field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={emailBad} />
              {emailBad && <span className="caption-4 text-db-urgent-fg">{t('feedback.emailInvalid')}</span>}
            </label>

            <div className="flex flex-col gap-2">
              <label className={check}>
                <input type="checkbox" checked={attachReport} onChange={(e) => setAttachReport(e.target.checked)} />
                <span>
                  {t('feedback.attachReport')}
                  <span className={`block ${hint}`}>{t('feedback.attachReportHint')}</span>
                </span>
              </label>
              <label className={check}>
                <input type="checkbox" checked={attachReport && includeItems} disabled={!attachReport} onChange={(e) => setIncludeItems(e.target.checked)} />
                <span>{t('feedback.includeItems')}</span>
              </label>
              {attachReport && report === 'failed' && <p className="m-0 body-6 text-db-urgent-fg">{t('feedback.reportFailed')}</p>}
              {DATA_CATEGORIES.includes(category) && <p className={hint}>{t('feedback.hintData')}</p>}
            </div>

            <details className="rounded-xl border border-db-border px-3 py-2">
              <summary className="db-press cursor-pointer caption-3 text-db-muted hover:text-db-text">{t('feedback.preview')}</summary>
              {waitingForReport && <p className={hint}>{t('feedback.loadingReport')}</p>}
              <pre data-testid="feedback-preview" className="m-0 mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words caption-5 text-db-text">
                {JSON.stringify(payload, null, 2)}
              </pre>
            </details>

            {status.kind === 'failed' && (
              <div role="alert" className="flex flex-col gap-2">
                <p className="m-0 body-6 text-db-urgent-fg">{t(`feedback.error.${status.error}`)}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={secondaryBtn} onClick={() => void copy()}>
                    <Copy aria-hidden="true" size={16} weight="bold" />
                    {t('feedback.copy')}
                  </button>
                  {copied === true && <span className={hint}>{t('feedback.copied')}</span>}
                  {copied === 'failed' && <span className="body-6 text-db-urgent-fg">{t('feedback.copyFailed')}</span>}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={hint}>{t('feedback.onlyOnSend')}</p>
              <button type="submit" className={primaryBtn} disabled={!ready} aria-label={t('feedback.send')}>
                <PaperPlaneTilt aria-hidden="true" size={16} weight="bold" />
                {status.kind === 'sending' ? t('feedback.sending') : t('feedback.send')}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
