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
