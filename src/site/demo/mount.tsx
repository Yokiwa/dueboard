import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { getSiteTheme, onSiteThemeChange, setSiteTheme } from '../lib/theme';
import { DemoApp, type DemoAppProps } from './DemoApp';
import { resetDemoStore } from './demoStore';

function SiteThemedDemo({ variant }: { variant: DemoAppProps['variant'] }) {
  const theme = useSyncExternalStore(onSiteThemeChange, getSiteTheme);
  return <DemoApp variant={variant} theme={theme} onThemeChange={setSiteTheme} />;
}

const VARIANTS = new Set(['hero', 'section', 'full']);

/** Renders the live demo into every [data-demo="hero|section|full"] on the page. The islands share one sample store. */
export async function mountIslands(root: ParentNode = document): Promise<void> {
  await resetDemoStore(new Date());
  for (const el of root.querySelectorAll<HTMLElement>('[data-demo]')) {
    const variant = el.dataset.demo as DemoAppProps['variant'];
    if (!VARIANTS.has(variant)) continue;
    el.dataset.demoReady = '';
    createRoot(el).render(<SiteThemedDemo variant={variant} />);
  }
}
