import { isSignInUrl } from '../core/signIn';
import { BRIGHTSPACE_HOST } from '../schools';

/** Shared matcher interface for the frame reader, login navigation, and legacy visit guards. */
export const SIGN_IN = { test: isSignInUrl };

export { BRIGHTSPACE_HOST };

/**
 * Where a platform's sign-in through Brightspace ends: the host whose session DueBoard reads. Pearson passes through
 * interop.pearson.com first; leaving there early leaves no MyLab session behind.
 */
export const SESSION_HOSTS: Partial<Record<string, string>> = {
  brightspace: BRIGHTSPACE_HOST,
  gradescope: 'www.gradescope.com',
  pearson: 'mylab.pearson.com',
};

/**
 * The sign-in through Brightspace has reached the page its session belongs to. Pearson goes Brightspace → interop →
 * console.pearson.com (press Assignments) → MyLab's launch address (/api/..., which hands off once more) → a MyLab page:
 * only that last page means the MyLab session exists.
 */
export function sessionDone(platform: string | undefined, url: string): boolean {
  const until = platform ? SESSION_HOSTS[platform] : undefined;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  // Signing in to Timetabling has no page that proves it worked: the visit stays open, and a read of the schedule checks.
  if (platform === 'mypurdue') return false;
  if (!until) return u.hostname !== BRIGHTSPACE_HOST;
  if (u.protocol !== 'https:' || isSignInUrl(url)) return false;
  if (u.hostname !== until) return false;
  if (platform === 'brightspace') return u.pathname === '/d2l/home' || u.pathname.startsWith('/d2l/home/');
  return !(platform === 'pearson' && u.pathname.startsWith('/api/'));
}
