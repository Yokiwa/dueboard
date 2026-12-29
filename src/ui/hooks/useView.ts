import { useEffect, useState } from 'react';
import type { View } from '../components/ViewTabs';

const KEY = 'dueboard.view';
const VIEWS: View[] = ['courses', 'calendar', 'todo'];

/** Current dashboard view, remembered per browser (best effort: storage may be unavailable). */
export function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => {
    if (new URL(location.href).searchParams.get('view') === 'todo') return 'todo';
    try {
      const saved = localStorage.getItem(KEY) as View | null;
      return saved && VIEWS.includes(saved) ? saved : 'courses';
    } catch {
      return 'courses';
    }
  });
  // A popup shortcut applies to this visit only. Leave the student's preferred tab unchanged.
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.get('view') !== 'todo') return;
    url.searchParams.delete('view');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }, []);
  const update = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      // ignore: the view simply won't be remembered
    }
  };
  return [view, update];
}
