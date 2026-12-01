import { PEARSON_TABLE } from '../connectors/pearson/sessionPage';
import type { LaunchStep } from '../core/assignmentLaunch';
import { sessionStep } from '../visits/finders/open';

type Control = HTMLElement;
const TARGETS = 'button, a[href], [role="button"]';
const PEARSON_LINKS = PEARSON_TABLE.split(', ').map((table) => table + ' th[scope="row"] a[href]').join(', ');

function usable(element: HTMLElement): boolean {
  if (element.closest('[hidden], [inert], [disabled], [aria-disabled="true"], [aria-hidden="true"]')) return false;
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    if (node.style.display === 'none' || node.style.visibility === 'hidden') return false;
  }
  return true;
}

export function pearsonHomework(doc: Document, id: string): Control | undefined {
  const links = [...doc.querySelectorAll<HTMLAnchorElement>(PEARSON_LINKS)];
  const matches = links.filter((link) => {
    const action = link.getAttribute('href')?.match(/^javascript:\s*doHomework\((\d+)(?:\s*,\s*(?:true|false))*\s*\)\s*;?$/i);
    const kind = link.closest('th')?.querySelector('i[title]')?.getAttribute('title');
    return action?.[1] === id && (!kind || /^homework$/i.test(kind)) && usable(link);
  });
  return matches.length === 1 ? matches[0] : undefined;
}

export function assignmentButton(doc: Document, url: URL): Control | undefined {
  // The known Wiley launcher can be inside the Brightspace topic's iframe. Other platforms
  // must identify their page as a launcher before we trust an exact navigation label.
  const wileyLauncher = url.hostname === 'education.wiley.com' && /\/(?:lti-tool|assessment-player)-launcher\//.test(url.pathname);
  const launcherHeading = [...doc.querySelectorAll('h1, h2, h3, [role="heading"]')]
    .some((heading) => /^assignment launch$/i.test(heading.textContent?.trim() ?? ''));
  if (!wileyLauncher && !launcherHeading) return;
  const buttons = [...doc.querySelectorAll<Control>(TARGETS)].filter((element) => {
    const text = element.textContent?.replace(/\s+/g, ' ').trim();
    const name = element.getAttribute('aria-label')?.trim();
    const href = element.getAttribute('href');
    if (href && (!URL.canParse(href, url) || !['https:', 'javascript:'].includes(new URL(href, url).protocol))) return false;
    return usable(element) && /^open assignment$/i.test(text ?? '') &&
      (!name || /^(?:open assignment|opens? in (?:a )?new (?:tab|window))$/i.test(name));
  });
  return buttons.length === 1 ? buttons[0] : undefined;
}

export function launchControl(doc: Document, url: URL, step: LaunchStep, pearsonId?: string): HTMLElement | undefined {
  if (step === 'pearson-gateway' || step === 'pearson-assignments') {
    return sessionStep(doc, 'pearson', url.hostname, url.pathname)?.element;
  }
  return step === 'pearson-homework'
    ? (pearsonId ? pearsonHomework(doc, pearsonId) : undefined)
    : assignmentButton(doc, url);
}
