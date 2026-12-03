import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './styles/site.css';
import { initSiteTheme } from './lib/theme';

initSiteTheme();

// The live demo (React and the dashboard) loads only on pages that have one.
if (document.querySelector('[data-demo]')) {
  void import('./demo/mount').then((m) => m.mountIslands());
}
