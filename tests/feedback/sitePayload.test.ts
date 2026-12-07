// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { validateSitePayload } from '../../src/feedback/sitePayload';

const err = (raw: unknown) => {
  const v = validateSitePayload(raw);
  return v.ok ? 'ok' : v.error;
};

describe('validateSitePayload', () => {
  it('accepts a school request with just a name, or with every field', () => {
    expect(err({ kind: 'school', school: 'Indiana University' })).toBe('ok');
    expect(err({ kind: 'school', school: 'IU', lms: 'canvas', email: 'a@b.edu', message: 'We use WebAssign', website: '' })).toBe('ok');
  });

  it('needs a school name of 2 to 120 characters', () => {
    expect(err({ kind: 'school' })).toBe('school');
    expect(err({ kind: 'school', school: ' x ' })).toBe('school');
    expect(err({ kind: 'school', school: 'x'.repeat(121) })).toBe('school');
  });

  it('refuses an unknown kind, learning system or reason', () => {
    expect(err({ kind: 'spam', school: 'IU' })).toBe('kind');
    expect(err({ kind: 'school', school: 'IU', lms: 'sakai' })).toBe('lms');
    expect(err({ kind: 'uninstall', reasons: ['bored'] })).toBe('reasons');
    expect(err({ kind: 'uninstall', reasons: 'not-useful' })).toBe('reasons');
  });

  it('an uninstall note needs a reason or words', () => {
    expect(err({ kind: 'uninstall', reasons: [] })).toBe('empty');
    expect(err({ kind: 'uninstall', message: '   ' })).toBe('empty');
    expect(err({ kind: 'uninstall', reasons: ['sign-in'], version: '1.7.6' })).toBe('ok');
    expect(err({ kind: 'uninstall', message: 'Too slow' })).toBe('ok');
  });

  it('checks email, version and message length; an empty email is the same as none', () => {
    expect(err({ kind: 'school', school: 'IU', email: '' })).toBe('ok');
    expect(err({ kind: 'school', school: 'IU', email: 'nope' })).toBe('email');
    expect(err({ kind: 'uninstall', reasons: ['other'], version: 'latest' })).toBe('version');
    expect(err({ kind: 'school', school: 'IU', message: 'x'.repeat(2001) })).toBe('message');
  });

  it('flags a filled-in hidden field as a bot', () => {
    expect(err({ kind: 'school', school: 'IU', website: 'http://spam.example' })).toBe('bot');
  });
});
