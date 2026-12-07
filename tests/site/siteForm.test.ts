import { describe, expect, it, vi } from 'vitest';
import { formPayload, initSiteForms, SITE_FORM_ENDPOINT } from '../../src/site/lib/siteForm';

const schoolForm = () => {
  document.body.innerHTML = `
    <form data-site-form="school" data-thanks="Thanks, on the list.">
      <input name="school" value="">
      <select name="lms"><option value="not-sure">Not sure</option><option value="canvas" selected>Canvas</option></select>
      <input name="email" value="">
      <textarea name="message"></textarea>
      <input name="website" value="">
      <button type="submit">Send</button>
      <p data-form-status></p>
    </form>`;
  return document.querySelector('form')!;
};
const submit = (form: HTMLFormElement) => form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));

describe('formPayload', () => {
  it('leaves out empty optional fields and keeps the hidden field', () => {
    const data = new FormData();
    data.set('school', ' IU ');
    data.set('lms', 'canvas');
    data.set('email', '');
    data.set('website', '');
    expect(formPayload('school', data)).toEqual({ kind: 'school', school: 'IU', lms: 'canvas', website: '' });
  });

  it('collects ticked reasons and the version for an uninstall note', () => {
    const data = new FormData();
    data.append('reasons', 'sign-in');
    data.append('reasons', 'other');
    data.set('message', 'hm');
    expect(formPayload('uninstall', data, '1.7.6')).toEqual({ kind: 'uninstall', reasons: ['sign-in', 'other'], version: '1.7.6', message: 'hm', website: '' });
  });
});

describe('initSiteForms', () => {
  it('asks for a school name before sending anything', async () => {
    const form = schoolForm();
    const post = vi.fn<typeof fetch>();
    initSiteForms(document, post);
    submit(form);
    await Promise.resolve();
    expect(post).not.toHaveBeenCalled();
    expect(document.querySelector('[data-form-status]')!.textContent).toBe('Type the name of your school.');
  });

  it('posts the form and replaces it with the thanks', async () => {
    const form = schoolForm();
    (form.querySelector('[name=school]') as HTMLInputElement).value = 'Indiana University';
    const post = vi.fn<typeof fetch>(async () => new Response('{"ok":true}', { status: 200 }));
    initSiteForms(document, post);
    submit(form);
    await vi.waitFor(() => expect(document.querySelector('.site-form-done')?.textContent).toBe('Thanks, on the list.'));
    expect(post).toHaveBeenCalledWith(SITE_FORM_ENDPOINT, expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(String(post.mock.calls[0]![1]!.body))).toEqual({ kind: 'school', school: 'Indiana University', lms: 'canvas', website: '' });
    expect(document.querySelector('form')).toBeNull();
  });

  it('says so when sending fails, and lets the visitor try again', async () => {
    const form = schoolForm();
    (form.querySelector('[name=school]') as HTMLInputElement).value = 'IU';
    const post = vi.fn<typeof fetch>(async () => {
      throw new TypeError('offline');
    });
    initSiteForms(document, post);
    submit(form);
    await vi.waitFor(() => expect(document.querySelector('[data-form-status]')!.textContent).toMatch(/didn't send/));
    expect((form.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('names the daily limit on 429', async () => {
    const form = schoolForm();
    (form.querySelector('[name=school]') as HTMLInputElement).value = 'IU';
    initSiteForms(document, vi.fn<typeof fetch>(async () => new Response('{}', { status: 429 })));
    submit(form);
    await vi.waitFor(() => expect(document.querySelector('[data-form-status]')!.textContent).toMatch(/try again tomorrow/));
  });
});
