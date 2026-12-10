const BASE = ['storage', 'alarms', 'activeTab', 'scripting', 'webNavigation', 'declarativeNetRequestWithHostAccess'];

/** The manifest's API permissions for one browser build (wxt.config.ts). */
export function manifestPermissions(browser: string): string[] {
  if (browser === 'firefox') return [...BASE];
  return [
    ...BASE,
    'offscreen',
    // Windows quits Chrome with its last window, which stops the 30-minute sync and lets the Brightspace session expire.
    'background',
  ];
}
