import { Component, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { buildDashboard, dueCounts, type DueRange } from '../../core/dashboard';
import { syllabusSuggestions, unreadableSyllabi } from '../../core/syllabusSuggestions';
import { displayedTheme } from '../../core/theme';
import type { DashboardTheme } from '../../core/types';
import { DashboardPanel } from '../../ui/components/DashboardPanel';
import { AppShell } from '../../ui/components/AppShell';
import { DoneToastProvider } from '../../ui/components/DoneToast';
import { NextDueBanner } from '../../ui/components/NextDueBanner';
import { StatTiles } from '../../ui/components/StatTiles';
import { ThemeSwitcher } from '../../ui/components/ThemeSwitcher';
import { ViewTabs, availableViews, type View } from '../../ui/components/ViewTabs';
import { WeekLoad } from '../../ui/components/WeekLoad';
import { useNow } from '../../ui/hooks/useNow';
import { useStore } from '../../ui/hooks/useStore';
import { translate } from '../../ui/i18n';
import { CalendarView } from '../../ui/views/CalendarView';
import { CoursesView } from '../../ui/views/CoursesView';
import { TodoView } from '../../ui/views/TodoView';
import { DueSoonView } from '../../ui/views/DueSoonView';

/** The demo has no Grades tab: Grades needs a password lock the demo cannot show. */
const DEMO_VIEWS = availableViews(false);

export const STORE_URL = 'https://chromewebstore.google.com/detail/lbmhglpjaedaijknkngdpoacagdgmoji';
const FALLBACK_SRC = `${import.meta.env.BASE_URL}demo-fallback.png`;
const LINK_NOTE = 'In the extension, this opens the real assignment.';

export interface DemoAppProps {
  variant: 'full' | 'section' | 'hero';
  /** The page's theme choice; the demo follows it. */
  theme: DashboardTheme;
  onThemeChange(theme: DashboardTheme): void;
}

/** If anything in the real dashboard throws, the visitor sees a screenshot instead of a blank box. */
class DemoBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.error('DueBoard demo error', error);
  }
  override render() {
    if (this.state.failed) {
      return <img className="demo-fallback" src={FALLBACK_SRC} width={1280} height={800} alt="The DueBoard dashboard: the next deadline with a live countdown and course cards" />;
    }
    return this.props.children;
  }
}

function InstallBar() {
  return (
    <div className="demo-bar" role="note">
      <span>
        <strong>Sample data</strong>
        <span className="demo-bar-more"> · Install DueBoard to see your own courses</span>
      </span>
      <a className="site-btn site-btn-small" href={STORE_URL}>
        Add to Chrome
      </a>
    </div>
  );
}

function Dashboard({ variant, theme, onThemeChange }: DemoAppProps) {
  const store = useStore();
  const now = useNow(1000);
  const minute = Math.floor(now.getTime() / 60_000);
  // Rebuilt each minute (and on every change), like the extension; the countdown itself ticks every second.
  const dashboard = useMemo(() => (store ? buildDashboard(store, new Date(minute * 60_000)) : null), [store, minute]);
  const [view, setView] = useState<View>('courses');
  const [dueList, setDueList] = useState<DueRange | null>(null);
  const alignPanel = useRef(false);
  const openDueList = (range: DueRange | null) => {
    alignPanel.current = true;
    setDueList(range);
  };
  const [note, setNote] = useState(false);
  const noteTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);

  if (!store || !dashboard) return <div className="demo-loading" aria-busy="true" />;

  // Links leave for Brightspace or a platform in the extension; here they explain that instead.
  const intercept = (event: MouseEvent<HTMLDivElement>) => {
    const a = (event.target as Element).closest('a');
    if (!a || !event.currentTarget.contains(a)) return;
    event.preventDefault();
    setNote(true);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(false), 4000);
  };

  const counts = dueCounts(dashboard.items, now);
  const nextCourse = dashboard.courses.find((c) => c.id === dashboard.nextDue?.courseId);
  const bento = (
    <section aria-label="This week at a glance" className="dashboard-bento" data-has-deadline={Boolean(dashboard.nextDue?.dueAt)}>
      <NextDueBanner item={dashboard.nextDue} course={nextCourse} now={now} />
      <StatTiles within48={counts.within48} week={counts.week} {...(variant === 'hero' ? {} : { open: dueList, onOpen: openDueList })} />
      <WeekLoad items={dashboard.items} now={now} />
    </section>
  );
  const syllabus = { suggestions: syllabusSuggestions(store, dashboard, now), unreadable: unreadableSyllabi(store, dashboard) };
  const pickView = (v: View) => {
    openDueList(null);
    setView(v);
  };
  const viewName = translate(({ courses: 'tabs.courses', calendar: 'tabs.calendar', todo: 'tabs.todo', grades: 'tabs.grades' } as const)[view]);
  const body = dueList ? (
    <DueSoonView dashboard={dashboard} now={now} range={dueList} onRange={openDueList} onBack={() => openDueList(null)} backLabel={viewName} />
  ) : view === 'courses' ? (
      <CoursesView dashboard={dashboard} now={now} syllabus={syllabus} completed={store.settings.completed} />
    ) : view === 'calendar' ? (
      <CalendarView dashboard={dashboard} now={now} />
    ) : (
      <TodoView dashboard={dashboard} now={now} syllabus={syllabus} />
    );
  const views = (
    <DashboardPanel key={dueList ? 'due-soon' : view} view={dueList ? 'due-soon' : view} align={alignPanel.current}>
      {body}
    </DashboardPanel>
  );

  let content: ReactNode;
  if (variant === 'hero') {
    content = bento;
  } else if (variant === 'section') {
    content = (
      <>
        {bento}
        <ViewTabs view={view} views={DEMO_VIEWS} onChange={pickView} />
        {views}
      </>
    );
  } else {
    content = (
      <AppShell nav={<ViewTabs view={view} views={DEMO_VIEWS} onChange={pickView} />}>
        <div className="demo-header">
          <h2 className="demo-workspace-heading">
            {dueList ? translate(dueList === 'within48' ? 'soon.title48' : 'soon.titleWeek') : viewName}
          </h2>
          <ThemeSwitcher theme={theme} onChange={onThemeChange} />
        </div>
        {bento}
        {views}
      </AppShell>
    );
  }

  return (
    <>
      <div className="demo-dashboard" onClickCapture={intercept}>
        {content}
      </div>
      {note && (
        <div className="demo-note" role="status">
          {LINK_NOTE}
        </div>
      )}
    </>
  );
}

/** The real DueBoard dashboard with made-up courses, for the website. Nothing is saved; no extension is involved. */
export function DemoApp(props: DemoAppProps) {
  const active = displayedTheme(props.theme, useNow(60_000));
  return (
    <div className="demo-root dueboard-themed" data-theme={active} data-theme-mode={props.theme} data-variant={props.variant}>
      <DemoBoundary>
        <DoneToastProvider>
          <Dashboard {...props} />
        </DoneToastProvider>
      </DemoBoundary>
      {props.variant !== 'hero' && <InstallBar />}
    </div>
  );
}
