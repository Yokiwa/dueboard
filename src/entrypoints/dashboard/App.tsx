import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { dueCounts, type DueRange } from '../../core/dashboard';
import { DoneToastProvider } from '../../ui/components/DoneToast';
import { SetupHost } from '../../ui/components/setup/SetupHost';
import { SetupDone } from '../../ui/components/setup/SetupDone';
import { STEP_REGISTRY } from '../../ui/components/setup/steps';
import { setupRun, type SetupStepId } from '../../core/setup';
import { useWindowsChrome } from '../../ui/hooks/useWindowsChrome';
import { DashboardPanel } from '../../ui/components/DashboardPanel';
import { AppShell } from '../../ui/components/AppShell';
import { Header } from '../../ui/components/Header';
import { FEEDBACK_ENDPOINT, feedbackPageUrl } from '../../ui/config';
import { NextDueBanner } from '../../ui/components/NextDueBanner';
import { ShareNudge } from '../../ui/components/ShareNudge';
import { BRIGHTSPACE_LOGIN_URL, connectionIssues, SourceBanners } from '../../ui/components/SourceBanners';
import { sendToBackground } from '../../ui/messaging';
import { PlatformAccess } from '../../ui/components/PermissionBanner';
import { SiteAccessBanner } from '../../ui/components/SiteAccessBanner';
import { useGranted } from '../../ui/hooks/useGranted';
import { missingRequired } from '../../core/permissions';
import { useVisitProgress } from '../../ui/hooks/useVisitProgress';
import { StatTiles } from '../../ui/components/StatTiles';
import { WeekLoad } from '../../ui/components/WeekLoad';
import { ThemeSwitcher } from '../../ui/components/ThemeSwitcher';
import { ViewTabs, availableViews, type View } from '../../ui/components/ViewTabs';
import { useDashboard } from '../../ui/hooks/useDashboard';
import { useNow } from '../../ui/hooks/useNow';
import { useView } from '../../ui/hooks/useView';
import { useT, type MessageKey } from '../../ui/i18n';
import { CoursesView } from '../../ui/views/CoursesView';
import { CalendarView } from '../../ui/views/CalendarView';
import { TodoView } from '../../ui/views/TodoView';
import { DueSoonView } from '../../ui/views/DueSoonView';
import { GradesView } from '../../ui/views/GradesView';
import type { Dashboard } from '../../core/dashboard';
import { syllabusSuggestions, unreadableSyllabi } from '../../core/syllabusSuggestions';
import type { SyllabusView } from '../../ui/components/SyllabusSuggestions';
import type { CompletedPlacement, StoreShape } from '../../core/types';
import { saveSettings } from '../../storage/store';
import { displayedTheme } from '../../core/theme';

const VIEW_LABEL: Record<View, MessageKey> = {
  courses: 'tabs.courses',
  calendar: 'tabs.calendar',
  todo: 'tabs.todo',
  grades: 'tabs.grades',
};

/**
 * When Brightspace last synced. Every other platform is read through Brightspace and its failures are not shown (see
 * failingSources), so a platform that has been failing since (Gradescope signed out) must not make the whole dashboard
 * look a day old. Before Brightspace has ever synced, the oldest success of the platforms that have.
 */
export function lastSynced(store: StoreShape): string | null {
  const brightspace = store.syncMeta.brightspace?.lastSuccess;
  if (brightspace) return brightspace;
  const times = Object.values(store.syncMeta)
    .map((m) => m?.lastSuccess)
    .filter((x): x is string => Boolean(x))
    .sort();
  return times[0] ?? null;
}

function ViewBody({ view, dashboard, store, now, syllabus, completed }: { view: View; dashboard: Dashboard; store: StoreShape; now: Date; syllabus: SyllabusView; completed: CompletedPlacement }) {
  if (view === 'grades') return <GradesView dashboard={dashboard} store={store} now={now} />;
  if (view === 'courses') return <CoursesView dashboard={dashboard} now={now} syllabus={syllabus} completed={completed} />;
  if (view === 'calendar') return <CalendarView dashboard={dashboard} now={now} />;
  return <TodoView dashboard={dashboard} now={now} syllabus={syllabus} />;
}

export function App() {
  const t = useT();
  const { dashboard, store, syncing, refresh } = useDashboard();
  const now = useNow(1000);
  const gradesOn = store?.settings.grades.enabled === true;
  const views = useMemo(() => availableViews(gradesOn), [gradesOn]);
  const [view, setView] = useView(views);
  // The list behind a count tile, shown in place of the current view until closed or another tab is picked.
  const alignPanel = useRef(false);
  const [dueList, setDueList] = useState<DueRange | null>(null);
  const granted = useGranted();
  const progress = useVisitProgress();
  const selectedTheme = store?.settings.theme ?? 'automatic';
  const activeTheme = displayedTheme(selectedTheme, now, store?.settings.automaticThemes);
  const layout = store?.settings.layout ?? 'workspace';
  useLayoutEffect(() => {
    document.body.dataset.theme = activeTheme;
    document.body.dataset.themeMode = selectedTheme;
    // On <html>, not <body>: the Workspace rules style <body> itself, so their scope has to sit above it.
    document.documentElement.dataset.layout = layout;
  }, [activeTheme, selectedTheme, layout]);
  const connected = Boolean(store && Object.keys(store.snapshots).length > 0);
  const windowsChrome = useWindowsChrome();
  // The setup steps to show, decided once per page load (null until the store and the platform are known); a step
  // finished during the run does not change it. Empty once the run is over.
  const [run, setRun] = useState<SetupStepId[] | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const decided = useRef(false);
  useEffect(() => {
    if (decided.current || !store || windowsChrome === null) return;
    decided.current = true;
    const url = new URL(location.href);
    const again = url.searchParams.get('setup') === 'again';
    if (url.searchParams.has('setup')) {
      url.searchParams.delete('setup');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    setRun(setupRun(store.setup?.completed ?? [], { connected: Object.keys(store.snapshots).length > 0, windowsChrome }, again));
  }, [store, windowsChrome]);
  // Nothing to show without a sync: Connect comes back whenever the snapshots are gone.
  useEffect(() => {
    if (run && run.length === 0 && store && !connected) setRun(['connect_v1']);
  }, [run, store, connected]);
  const inSetup = run === null || run.length > 0;
  const finishSetup = useCallback((showed: boolean) => {
    setRun([]);
    setCelebrate(showed);
  }, []);
  const closeHero = useCallback(() => setCelebrate(false), []);
  // Once the hero closes, focus goes to the dashboard's heading rather than falling back to the page body.
  const heroShown = useRef(false);
  useEffect(() => {
    if (celebrate) heroShown.current = true;
    else if (heroShown.current) {
      heroShown.current = false;
      document.querySelector<HTMLElement>('#main h1')?.focus();
    }
  }, [celebrate]);
  // Back from signing in (?start=1) to the dashboard rather than the setup: read the courses at once.
  useEffect(() => {
    if (inSetup) return;
    const url = new URL(location.href);
    if (!url.searchParams.has('start')) return;
    url.searchParams.delete('start');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    refresh();
  }, [inSetup, refresh]);
  // The same sign-in as the first-run guide: this tab goes to Brightspace and the background brings it back here.
  const signInBrightspace = () => {
    sendToBackground<{ signedIn?: boolean } | null>({ type: 'beginLogin' })
      .then((res) => {
        if (res?.signedIn) refresh();
      })
      .catch(() => window.open(BRIGHTSPACE_LOGIN_URL, '_blank', 'noopener'));
  };
  if (!store || !dashboard || run === null) return null;
  if (run.length > 0) return <SetupHost steps={run} store={store} registry={STEP_REGISTRY} onComplete={finishSetup} />;

  const counts = dueCounts(dashboard.items, now);
  const nextCourse = dashboard.courses.find((c) => c.id === dashboard.nextDue?.courseId);
  const changeView = (next: View) => {
    if (next === view && !dueList) return;
    alignPanel.current = true;
    setDueList(null);
    setView(next);
  };
  const openDueList = (range: DueRange | null) => {
    if (range === dueList) return;
    alignPanel.current = true;
    setDueList(range);
  };
  return (
    <DoneToastProvider>
      <AppShell nav={<ViewTabs view={view} views={views} onChange={changeView} />} inert={celebrate}>
        <Header
          now={now}
          pendingWeek={counts.week}
          lastSynced={lastSynced(store)}
          failing={connectionIssues(store)}
          syncing={syncing}
          progress={progress}
          onRefresh={refresh}
          onReconnect={signInBrightspace}
          onSettings={() => window.location.assign(browser.runtime.getURL('/options.html'))}
          onFeedback={FEEDBACK_ENDPOINT ? () => void browser.tabs.create({ url: feedbackPageUrl('dashboard') }) : undefined}
          actions={<ThemeSwitcher theme={store.settings.theme} onChange={(theme) => void saveSettings({ theme })} />}
        />
        {granted && <SiteAccessBanner granted={granted} />}
        <SourceBanners store={store} now={now} busy={syncing || progress !== null} onBrightspaceSignIn={signInBrightspace} />
        {granted && <PlatformAccess store={store} granted={granted} now={now} />}
        <ShareNudge now={now} healthy={connectionIssues(store).length === 0 && (!granted || missingRequired(granted).length === 0)} />
        <section aria-label={t('stats.label')} className="dashboard-bento" data-has-deadline={Boolean(dashboard.nextDue?.dueAt)}>
          <NextDueBanner item={dashboard.nextDue} course={nextCourse} now={now} />
          <StatTiles within48={counts.within48} week={counts.week} open={dueList} onOpen={openDueList} />
          <WeekLoad items={dashboard.items} now={now} />
        </section>
        <section aria-labelledby="dashboard-view-heading" className="dashboard-view">
          <h2 id="dashboard-view-heading" className="dashboard-view-heading">
            {dueList ? t(dueList === 'within48' ? 'soon.title48' : 'soon.titleWeek') : t(VIEW_LABEL[view])}
          </h2>
          {dueList ? (
            <DashboardPanel key="due-soon" view="due-soon" align={alignPanel.current}>
              <DueSoonView dashboard={dashboard} now={now} range={dueList} onRange={openDueList} onBack={() => openDueList(null)} backLabel={t(VIEW_LABEL[view])} />
            </DashboardPanel>
          ) : (
            <DashboardPanel key={view} view={view} align={alignPanel.current}>
              <ViewBody
                view={view}
                dashboard={dashboard}
                store={store}
                now={now}
                syllabus={{ suggestions: syllabusSuggestions(store, dashboard, now), unreadable: unreadableSyllabi(store, dashboard) }}
                completed={store.settings.completed}
              />
            </DashboardPanel>
          )}
        </section>
      </AppShell>
      {celebrate && <SetupDone onClose={closeHero} />}
    </DoneToastProvider>
  );
}
