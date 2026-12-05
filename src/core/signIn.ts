/** Exact Purdue identity hosts whose existing cookies may be reused by normal SSO network redirects. */
export const PURDUE_IDENTITY_HOSTS = ['login.purdue.edu', 'idp.purdue.edu', 'sso.purdue.edu', 'casprod.pfw.edu'];

/** Identity prompts must retain their embedding protections, including inside the hidden reader. */
export const IDENTITY_HOSTS = [...PURDUE_IDENTITY_HOSTS, 'duosecurity.com', 'login.microsoftonline.com', 'login.microsoft.com', 'login.live.com', 'login.pearson.com'];

/** Recognize the URL itself, never a sign-in address mentioned in its query string. */
export function isSignInUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    if (IDENTITY_HOSTS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) return true;
    if ((url.hostname === 'gradescope.com' || url.hostname === 'www.gradescope.com') && /^\/login(?:\/|$)/i.test(url.pathname)) return true;
    return /^\/(?:d2l\/login(?:\/|$)|d2l\/lp\/auth\/|idp\/profile\/|saml\/)/i.test(url.pathname);
  } catch {
    return false;
  }
}
