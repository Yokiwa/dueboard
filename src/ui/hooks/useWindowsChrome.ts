import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { IS_FIREFOX } from '../../core/env';

/**
 * Is this the Chrome build running on Windows? `null` until the platform is known; `false` in the Firefox build or
 * when the platform cannot be read.
 */
export function useWindowsChrome(): boolean | null {
  const [windows, setWindows] = useState<boolean | null>(IS_FIREFOX ? false : null);
  useEffect(() => {
    if (IS_FIREFOX) return;
    let live = true;
    const answer = (v: boolean) => {
      if (live) setWindows(v);
    };
    try {
      Promise.resolve(browser.runtime.getPlatformInfo()).then((info) => answer(info.os === 'win'), () => answer(false));
    } catch {
      answer(false);
    }
    return () => {
      live = false;
    };
  }, []);
  return windows;
}
