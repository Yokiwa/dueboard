import { describe, expect, it } from 'vitest';
import { BRIGHTSPACE_HOST, BRIGHTSPACE_ORIGIN, SCHOOL } from '../../src/schools';
import { frameReaderOrigins, hostPermissions } from '../../src/core/platformRegistry';
import { brightspaceSsoLaunch, brightspaceSsoProvider, isBrightspaceSsoProvider } from '../../src/core/brightspaceSso';
import { IDENTITY_HOSTS, isSignInUrl } from '../../src/core/signIn';
import { BS_BASE } from '../../src/core/links';
import { SCHEDULE_URL, TIMETABLE_HOST } from '../../src/schedule/feed';

describe('school config', () => {
  it('ships Purdue as the only school', () => {
    expect(SCHOOL.id).toBe('purdue');
    expect(SCHOOL.brightspace).toBe('https://purdue.brightspace.com');
    expect(BRIGHTSPACE_HOST).toBe('purdue.brightspace.com');
    expect(BRIGHTSPACE_ORIGIN).toBe('https://purdue.brightspace.com/*');
    expect(BS_BASE).toBe(SCHOOL.brightspace);
  });

  it('keeps the Brightspace origin without a trailing slash, so `${base}/d2l/...` stays a valid URL', () => {
    expect(SCHOOL.brightspace.endsWith('/')).toBe(false);
    expect(new URL(SCHOOL.brightspace).origin).toBe(SCHOOL.brightspace);
  });

  it('keeps the configured reader hosts and adds only the exact campus SSO hosts', () => {
    const readers = frameReaderOrigins();
    expect(readers[0]).toBe('https://purdue.brightspace.com/*');
    expect(readers.at(-1)).toBe('https://timetable.mypurdue.purdue.edu/*');
    expect(hostPermissions()).toEqual([
      ...readers,
      'https://login.purdue.edu/*',
      'https://idp.purdue.edu/*',
      'https://sso.purdue.edu/*',
      'https://casprod.pfw.edu/*',
    ]);
  });

  it('reads the class schedule from the school timetable host', () => {
    expect(TIMETABLE_HOST).toBe('timetable.mypurdue.purdue.edu');
    expect(SCHEDULE_URL.startsWith('https://timetable.mypurdue.purdue.edu/Timetabling/export?')).toBe(true);
  });

  it('treats the school identity hosts as sign-in pages, ahead of the shared ones', () => {
    expect(IDENTITY_HOSTS.slice(0, 4)).toEqual(['login.purdue.edu', 'idp.purdue.edu', 'sso.purdue.edu', 'casprod.pfw.edu']);
    expect(isSignInUrl('https://idp.purdue.edu/idp/profile/SAML2/Redirect/SSO')).toBe(true);
    expect(isSignInUrl('https://casprod.pfw.edu/cas/login')).toBe(true);
  });

  it('accepts only the school campus sign-in ids, not inherited object keys', () => {
    expect(isBrightspaceSsoProvider('purdue')).toBe(true);
    expect(isBrightspaceSsoProvider('pfw')).toBe(true);
    for (const bad of ['toString', '__proto__', 'constructor', '', 'iu', 1, null, undefined]) expect(isBrightspaceSsoProvider(bad)).toBe(false);
    expect(brightspaceSsoLaunch('toString')).toBeUndefined();
  });

  it('round-trips every campus sign-in launch', () => {
    for (const id of Object.keys(SCHOOL.sso)) {
      const url = brightspaceSsoLaunch(id)!;
      expect(url.startsWith(`${SCHOOL.brightspace}/d2l/lp/auth/saml/initiate-login?entityId=`)).toBe(true);
      expect(brightspaceSsoProvider(url)).toBe(id);
    }
  });
});
