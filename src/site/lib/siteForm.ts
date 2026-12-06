import { validateSitePayload, type SiteKind } from '../../feedback/sitePayload';

/** The feedback Worker's route for the website's own forms (src/feedback-worker, POST /site). */
export const SITE_FORM_ENDPOINT = 'https://dueboard-feedback.raymondweng828.workers.dev/site';

const TEXT = {
  sending: 'Sending…',
  invalid: {
    school: 'Type the name of your school.',
    email: "That email doesn't look right. Leave it empty if you like.",
    empty: 'Tick a reason or write a few words.',
  } as Record<string, string>,
  rateLimited: 'Too many sent from this network today. Please try again tomorrow.',
  failed: "It didn't send. Please try again in a minute, or tell us on GitHub instead.",
} as const;

/** The form's fields as the Worker expects them: empty optional fields left out, checkboxes as a list. */
export function formPayload(kind: SiteKind, data: FormData, version?: string): Record<string, unknown> {
  const str = (k: string) => {
    const v = data.get(k);
    return typeof v === 'string' ? v.trim() : '';
  };
  const out: Record<string, unknown> = { kind };
  if (kind === 'school') {
    out.school = str('school');
    if (str('lms')) out.lms = str('lms');
  } else {
    out.reasons = data.getAll('reasons').filter((v): v is string => typeof v === 'string');
    if (version) out.version = version;
  }
  for (const k of ['message', 'email']) if (str(k)) out[k] = str(k);
  out.website = str('website');
  return out;
}

/** Wires up every form[data-site-form] on the page: checks it, posts it, and says how it went. */
export function initSiteForms(doc: Document = document, post: typeof fetch = (...a) => fetch(...a)): void {
  for (const form of doc.querySelectorAll<HTMLFormElement>('form[data-site-form]')) {
    const kind = form.dataset.siteForm as SiteKind;
    const status = form.querySelector<HTMLElement>('[data-form-status]');
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const say = (text: string, ok = false) => {
      if (!status) return;
      status.textContent = text;
      status.dataset.ok = String(ok);
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const version = new URLSearchParams(doc.location?.search ?? '').get('v') ?? undefined;
      const payload = formPayload(kind, new FormData(form), version && /^\d+(\.\d+){0,3}$/.test(version) ? version : undefined);
      const v = validateSitePayload(payload);
      if (!v.ok && v.error !== 'bot') {
        say(TEXT.invalid[v.error] ?? TEXT.failed);
        return;
      }
      if (button) button.disabled = true;
      say(TEXT.sending);
      try {
        const res = await post(SITE_FORM_ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        if (res.ok) {
          const done = doc.createElement('p');
          done.className = 'site-form-done';
          done.setAttribute('role', 'status');
          done.textContent = form.dataset.thanks ?? 'Thank you. We got it.';
          form.replaceWith(done);
          return;
        }
        say(res.status === 429 ? TEXT.rateLimited : TEXT.failed);
      } catch {
        say(TEXT.failed);
      }
      if (button) button.disabled = false;
    });
  }
}
