/**
 * Runs in the page so the vendor can perform the launch. If the browser blocks a
 * script-created popup, give the extension its destination to open in a tab.
 */
export function activateAssignmentControl(marker: string): Promise<string | undefined> | undefined {
  const control = document.querySelector<HTMLElement>('[data-dueboard-launch="' + marker + '"]');
  if (!control) return;
  control.removeAttribute('data-dueboard-launch');

  return new Promise((resolve) => {
    const original = window.open;
    const finish = (destination?: string) => {
      clearTimeout(timeout);
      if (window.open === open) window.open = original;
      resolve(destination);
    };
    const follow = (destination: unknown) => {
      if (typeof destination !== 'string' && !(destination instanceof URL)) return;
      if (!URL.canParse(destination, location.href)) return;
      const url = new URL(destination, location.href);
      if (url.protocol === 'https:' && !url.username && !url.password) finish(url.href);
    };
    const open: typeof window.open = (url, target, features) => {
      const popup = original.call(window, url, target, features);
      if (popup || /\b(noopener|noreferrer)\b/i.test(features ?? '')) {
        finish();
        return popup;
      }
      if (url && url !== 'about:blank') follow(url);
      // Pearson may assign a blank popup's location after the launch address is ready.
      const locationProxy = { assign: follow, replace: follow, set href(url: string) { follow(url); } };
      return {
        get location() { return locationProxy; },
        set location(url: unknown) { follow(url); },
        focus() {},
        get closed() { return false; },
      } as unknown as Window;
    };

    const timeout = setTimeout(finish, 4_000);
    window.open = open;
    control.click();
  });
}
