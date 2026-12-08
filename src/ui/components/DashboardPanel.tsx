import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { clearMotion, settle } from '../dashboardMotion';

export function DashboardPanel({ children, view, align }: { children: ReactNode; view: string; align: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || !align) return;
    const target = panel.parentElement?.matches('.dashboard-view') ? panel.parentElement : panel;
    const top = target.getBoundingClientRect().top;
    const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    if (top < margin || top > window.innerHeight * 0.56) {
      target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
    const tween = settle(panel, 7);
    return () => clearMotion(panel, tween);
  }, [align]);

  return <div ref={ref} className="dashboard-view-content" data-view={view}>{children}</div>;
}
