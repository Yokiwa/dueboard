import { useState } from 'react';
import type { View } from '../components/ViewTabs';

const KEY = 'dueboard.view';
const ALL_VIEWS: View[] = ['courses', 'calendar', 'todo', 'grades'];

/**
 * Current dashboard view, remembered per browser (best effort: storage may be unavailable). A remembered view that is
 * not in `views` (Grades while it is off) shows Courses, but stays remembered for when it is available again.
 */
export function useView(views: readonly View[]): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => {
    try {
      const saved = localStorage.getItem(KEY) as View | null;
      return saved && ALL_VIEWS.includes(saved) ? saved : 'courses';
    } catch {
      return 'courses';
    }
  });
  const update = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      // ignore: the view simply won't be remembered
    }
  };
  return [views.includes(view) ? view : 'courses', update];
}
