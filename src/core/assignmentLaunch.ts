import type { Item } from './types';
import { platformByHost, platformByTitle } from './platformRegistry';
import { BRIGHTSPACE_HOST } from '../visits/hosts';

export type LaunchStep = 'pearson-gateway' | 'pearson-assignments' | 'pearson-homework' | 'open-assignment' | 'open-assignment-player';

export function launchStepFor(url: string): LaunchStep | undefined {
  const page = new URL(url);
  if (page.protocol !== 'https:') return undefined;
  const host = page.hostname;
  const path = page.pathname;
  if (host === 'socket.pearsoned.com' && path === '/uiservice/opener') return 'pearson-gateway';
  if (host === 'console.pearson.com' && /^\/courses\/[^/]+\/dashboard\/?$/i.test(path)) return 'pearson-assignments';
  if (host === 'mylab.pearson.com' && /^\/student\/doassignments\.aspx$/i.test(path)) return 'pearson-homework';
  if (host === 'education.wiley.com' && path.includes('/assessment-player-launcher/')) return 'open-assignment-player';
  if (isTopic(page) || platformByHost(host)?.reader === 'page' || platformByHost(host)?.reader === 'universal') {
    return 'open-assignment';
  }
}

function isTopic(url: URL): boolean {
  return url.hostname === BRIGHTSPACE_HOST && /^\/d2l\/le\/content\/\d+\/viewContent\/\d+\/View\/?$/i.test(url.pathname);
}

export function assignmentLaunch(item: Pick<Item, 'url' | 'launchUrl' | 'nativeLaunch' | 'sourceKeys' | 'type' | 'title'>) {
  if (item.type !== 'assignment' || /\b(quiz(?:zes)?|exams?|midterms?|tests?|timed|proctored)\b/i.test(item.title)) return;
  if (!URL.canParse(item.url)) return;
  const url = new URL(item.url);
  if (url.protocol !== 'https:' || url.username || url.password) return;
  if (platformByTitle(item.title)?.neverOpen || platformByHost(url.hostname)?.neverOpen) return;
  const pearsonId = item.sourceKeys.find((key) => /^pearson:\d+$/.test(key))?.slice('pearson:'.length);
  if (pearsonId && (url.hostname === BRIGHTSPACE_HOST || platformByHost(url.hostname)?.id === 'pearson')) {
    return { url: url.href, pearsonId, topic: false };
  }
  if (isTopic(url) && item.sourceKeys.some((key) => key.startsWith('brightspace:topic:'))) {
    const raw = item.launchUrl && URL.canParse(item.launchUrl) ? new URL(item.launchUrl) : undefined;
    // Use the same launch the sync reader uses, with the original Content page as a fallback.
    const fastUrl = raw?.origin === url.origin && !raw.username && !raw.password &&
      (/^\/d2l\/(?:lti|le\/lti)\//i.test(raw.pathname) ||
        (/^\/d2l\/common\/dialogs\/quicklink\/quicklink\.d2l$/i.test(raw.pathname) && raw.searchParams.get('type') === 'lti'))
      ? raw.href : undefined;
    return {
      url: url.href,
      topic: true,
      fastUrl,
      nativeLaunch: item.nativeLaunch === true || platformByTitle(item.title)?.id === 'achieve',
    };
  }
}
