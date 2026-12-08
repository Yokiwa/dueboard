import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './styles/site.css';
import { mountScrollStory } from './lib/scrollStory';
import { initSiteTheme } from './lib/theme';

initSiteTheme();

const story = document.querySelector<HTMLElement>('[data-scroll-story]');
if (story) mountScrollStory(story);

// The live demo (React and the dashboard) loads only on pages that have one.
if (document.querySelector('[data-demo]')) {
  void import('./demo/mount').then((m) => m.mountIslands());
}

// The website's own forms (school requests, the page after removing DueBoard).
if (document.querySelector('form[data-site-form]')) {
  void import('./lib/siteForm').then((m) => m.initSiteForms());
}

const sculpture = document.querySelector<HTMLElement>('[data-demo-sculpture]');
const dataSaver = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
if (sculpture && 'WebGL2RenderingContext' in window && 'IntersectionObserver' in window && 'ResizeObserver' in window &&
    !dataSaver.connection?.saveData && (dataSaver.deviceMemory ?? 8) >= 4 &&
    (navigator.hardwareConcurrency || 8) >= 6) {
  const enhanced = matchMedia('(min-width: 761px) and (prefers-reduced-motion: no-preference)');
  const reducedData = matchMedia('(prefers-reduced-data: reduce)');
  let dispose: (() => void) | undefined;
  let generation = 0;
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return;
    observer.unobserve(sculpture);
    const active = generation;
    void import('./demo/sculpture').then(({ mountDemoSculpture }) => {
      if (generation === active && enhanced.matches && !reducedData.matches) dispose = mountDemoSculpture(sculpture);
    }).catch(() => { /* Static decoration remains visible. */ });
  });
  const sync = () => {
    generation += 1;
    observer.disconnect();
    dispose?.();
    dispose = undefined;
    if (enhanced.matches && !reducedData.matches) observer.observe(sculpture);
  };
  enhanced.addEventListener('change', sync);
  reducedData.addEventListener('change', sync);
  sync();
}
