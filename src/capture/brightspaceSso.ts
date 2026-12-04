import { brightspaceLoginPage, brightspaceSsoProvider, type BrightspaceSsoProvider } from '../core/brightspaceSso';

/** Campus links live inside d2l-html-block's shadow root; composedPath preserves the actual clicked anchor. */
export function selectedBrightspaceSso(event: Pick<MouseEvent, 'isTrusted' | 'composedPath'>, pageUrl: string): BrightspaceSsoProvider | undefined {
  if (!event.isTrusted || !brightspaceLoginPage(pageUrl)) return;
  const anchor = event.composedPath().find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
  return anchor ? brightspaceSsoProvider(anchor.href) : undefined;
}

/** Observe a student's own campus selection. Never inspect form fields or change the normal sign-in navigation. */
export function watchBrightspaceSso(doc: Document, report: (provider: BrightspaceSsoProvider) => void): () => void {
  if (!doc.defaultView || doc.defaultView.top !== doc.defaultView || !brightspaceLoginPage(doc.location.href)) return () => undefined;
  const click = (event: MouseEvent) => {
    const provider = selectedBrightspaceSso(event, doc.location.href);
    if (provider) report(provider);
  };
  doc.addEventListener('click', click, true);
  return () => doc.removeEventListener('click', click, true);
}
