import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { hostPermissions, manifestOrigins } from './src/core/platformRegistry';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const packageVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

let buildId = 'development';
try {
  const options = { encoding: 'utf8', stdio: 'pipe' } as const;
  buildId = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], options).trim();
  if (execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], options).trim()) buildId += '-dirty';
} catch { /* Source archives without Git still build. */ }

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react', '@wxt-dev/auto-icons'],
  autoIcons: {
    baseIconPath: 'assets/icon.svg',
  },
  manifest: ({ browser }) => ({
    name: 'DueBoard',
    version_name: `${packageVersion}+${buildId}`,
    description: 'Every deadline from Brightspace and the homework platforms your courses use, on one page.',
    permissions: ['storage', 'alarms', 'activeTab', 'scripting', 'webNavigation', 'declarativeNetRequestWithHostAccess', ...(browser === 'firefox' ? [] : ['offscreen'])],
    host_permissions: hostPermissions(),
    // Sites of every known platform are granted at install; anything else is asked for one at a time, with a click.
    optional_host_permissions: ['https://*/*'],
    // The frame reader adds this to a frame of the hidden frame host, to run in the page's own world.
    web_accessible_resources: [{ resources: ['open-here.js'], matches: manifestOrigins() }],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'dueboard@yokiwa.github.io',
              strict_min_version: '140.0',
              // Only feedback the student sends, asked for at the Send click (src/feedback/consent.ts).
              data_collection_permissions: { required: ['none'], optional: ['technicalAndInteraction', 'websiteContent', 'personallyIdentifyingInfo'] },
            },
            gecko_android: { strict_min_version: '142.0' },
          },
        }
      : {}),
  }),
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
