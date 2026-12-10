import { useEffect, useRef, type ReactNode } from 'react';
import { bindReadingStops } from '../dashboardMotion';
import { BrandMark } from './BrandMark';

export function AppShell({ nav, children, inert = false }: { nav: ReactNode; children: ReactNode; /** Out of reach while a dialog covers it. */ inert?: boolean }) {
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shell.current) return bindReadingStops(shell.current);
  }, []);

  return (
    <div ref={shell} className="dashboard-shell" inert={inert}>
      <nav className="dashboard-rail">
        <span className="dashboard-brand">
          <BrandMark />
          <span>DueBoard</span>
        </span>
        {nav}
      </nav>
      <main id="main" className="dashboard-main">
        {children}
      </main>
    </div>
  );
}
