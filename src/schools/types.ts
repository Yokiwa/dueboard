/**
 * Everything DueBoard needs to know about one school. Code reads these values from `SCHOOL` (schools/index.ts) instead
 * of writing a school's addresses itself, so supporting another Brightspace school means adding one config file.
 */
export interface School {
  /** Stable id, never shown. */
  id: string;
  /** The school's name, as shown to students. */
  name: string;
  /** The school's own web domain; its pages are common links, not private ones (feedback report). */
  domain: string;
  /** The school's Brightspace origin, without a trailing slash, e.g. "https://purdue.brightspace.com". */
  brightspace: string;
  /**
   * Campus sign-in choices on the Brightspace login page: a short id (stored, so never renamed) → the SAML entity id
   * that `/d2l/lp/auth/saml/initiate-login?entityId=…` takes.
   */
  sso: Readonly<Record<string, string>>;
  /** The school's sign-in pages (identity provider), which keep their embedding protections in the hidden reader. */
  identityHosts: readonly string[];
  /** The UniTime Timetabling host DueBoard reads the class schedule from. */
  timetableHost: string;
}
