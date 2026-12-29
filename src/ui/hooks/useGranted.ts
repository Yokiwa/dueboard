import { useEffect, useReducer, useState } from 'react';
import { browser } from 'wxt/browser';

/** The site access this extension currently has (permissions.getAll().origins); null until known. */
export function useGranted(): string[] | null {
  return useSiteAccess().granted;
}

/** A permission request can succeed even where the browser does not fire onAdded. */
export function useSiteAccess() {
  const [granted, setGranted] = useState<string[] | null>(null);
  const [revision, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let alive = true;
    const load = () =>
      Promise.resolve()
        .then(() => browser.permissions.getAll())
        .then((p) => {
          if (alive) setGranted(p.origins ?? []);
        })
        .catch(() => undefined);
    void load();
    // Some environments (older browsers, test stubs) lack these events.
    const events = [browser.permissions?.onAdded, browser.permissions?.onRemoved].filter((e) => {
      try {
        e?.addListener(load);
        return Boolean(e);
      } catch {
        return false;
      }
    });
    return () => {
      alive = false;
      for (const e of events) {
        try {
          e!.removeListener(load);
        } catch {
          // ignore
        }
      }
    };
  }, [revision]);
  return { granted, refresh };
}
