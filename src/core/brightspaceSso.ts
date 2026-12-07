import { SCHOOL } from '../schools';
import { BS_BASE } from './links';

/** The school's campus sign-in choices (schools/), id → SAML entity id. */
const ENTITIES = SCHOOL.sso;
export type BrightspaceSsoProvider = keyof typeof ENTITIES;
const PATH = '/d2l/lp/auth/saml/initiate-login';

export function isBrightspaceSsoProvider(value: unknown): value is BrightspaceSsoProvider {
  return typeof value === 'string' && Object.hasOwn(ENTITIES, value);
}

export function brightspaceLoginPage(raw: string | undefined): boolean {
  try {
    const u = new URL(raw!);
    return u.origin === BS_BASE && !u.username && !u.password && !u.hash && /^\/d2l\/login\/?$/.test(u.pathname);
  } catch { return false; }
}

/** Accept only a published campus entry, never arbitrary destinations or one-time authentication parameters. */
export function brightspaceSsoProvider(raw: string): BrightspaceSsoProvider | undefined {
  try {
    const u = new URL(raw, BS_BASE);
    if (u.origin !== BS_BASE || u.username || u.password || u.hash || u.pathname !== PATH) return;
    if (u.searchParams.getAll('entityId').length !== 1 || [...u.searchParams.keys()].some(k => k !== 'entityId')) return;
    return (Object.keys(ENTITIES) as BrightspaceSsoProvider[]).find(p => ENTITIES[p] === u.searchParams.get('entityId'));
  } catch { return; }
}

export function brightspaceSsoLaunch(provider: unknown): string | undefined {
  return isBrightspaceSsoProvider(provider) ? `${BS_BASE}${PATH}?entityId=${encodeURIComponent(ENTITIES[provider])}` : undefined;
}
