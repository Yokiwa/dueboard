import { assignmentLaunch } from '../core/assignmentLaunch';
import { checkPearsonAccess, resolveAssignmentTab } from '../background/assignmentResolution';
import { pearsonHomeworkOverview } from '../connectors/pearson/parse';
import { createRouter } from '../background/router';
import { handleInstalled, settingsAfterUpdate, uninstallUrl } from '../background/install';
import { createBrightspaceConnector } from '../connectors/brightspace';
import { createGradescopeConnector } from '../connectors/gradescope';
import { collectFixtures, probe } from '../diagnostics/probe';
import { gradesCheck } from '../diagnostics/gradesCheck';
import { appendVisitLog, getLoginTab, getVisitLog, getVisitWindow, loadStore, patchStore, saveCaptured, setLoginTab, setVisitProgress } from '../storage/store';
import { acceptCapture } from '../capture/accept';
import { achievedItem } from '../capture/achieve';
import { isStale, runSync } from '../sync/runSync';
import { parsers } from '../sync/parsers';
import { refreshSyllabi } from '../syllabus/refresh';
import { createPearsonConnector } from '../connectors/pearson';
import { ensureSyncAlarm, onBackgroundStart } from '../background/start';
import { retryAttempt, scheduleRetry, syncOnStartup } from '../background/autoSync';
import { recordWindowlessSync, type AutoSyncTrigger } from '../background/windowless';
import { recordCompletion } from '../background/completion';
import { runVisitPass } from '../background/visitPass';
import { runFrameVisits } from '../visits/frameRunner';
import { readAchieve } from '../visits/achieveApi';
import { readFromData, type DataCache } from '../visits/platformData';
import { readWiley } from '../visits/wileyData';
import { BS_BASE } from '../core/links';
import { startSync, syncWithDiscovery } from '../background/syncFlow';
import type { Trigger } from '../visits/schedule';
import { closeLeftover, type VisitLogEntry } from '../visits/runner';
import { forgetUnfoundVisits, forgetVisitMemory } from '../visits/apply';
import { createBrowserVisitApi, deliverVisitMessage, isVisitTab } from '../visits/browserApi';
import { isVisitMessage } from '../visits/messages';
import type { Connector, Item, SourceId } from '../core/types';
import { withKeepAlive } from '../sync/keepAlive';
import { IS_FIREFOX } from '../core/env';
import { createFrameApi, getBackgroundFrameHost } from '../visits/frame/api';
import { isOwnPageSender } from '../visits/frame/probe';
import { beginLogin, beginLoginNewTab, createLoginObserver, onTabUpdated, rememberBrightspaceSso, rememberBrightspaceSsoNavigation } from '../background/login';
import { confirmedBrightspaceSession } from '../connectors/brightspace/session';
import type { FrameVisitRequest } from '../visits/frame/protocol';
import { isTimetablePage, refreshSchedule, SCHEDULING_ASSISTANT_URL, type ScheduleDeps } from '../schedule/feed';
import { TIMETABLE_ORIGIN } from '../core/platformRegistry';
import { accessToAsk } from '../core/permissions';
import { buildReadReport } from '../feedback/report';
import { describeBrowser, studentSecrets } from '../feedback/identity';

const ALARM = 'dueboard-sync';
let boot: Promise<void> = Promise.resolve();

/** What DueBoard already knows about each item, so connectors skip work known done. */
/** Platform data the background remembers between passes (not stored). */
const dataCache: DataCache = {};
const knownCompletion = () => loadStore().then((s) => s.completion);

const CONNECTORS: Record<SourceId, () => Connector> = {
  brightspace: () => createBrightspaceConnector({ completion: knownCompletion }),
  gradescope: () => createGradescopeConnector({ parser: parsers.gradescope }),
  pearson: () => createPearsonConnector({ parse: parsers.pearson, completion: knownCompletion }),
};
const visitApi = createBrowserVisitApi();
const frameApi = createFrameApi();
/** The class schedule, read from Purdue's Timetabling with the student's MyPurdue sign-in. */
const scheduleDeps: ScheduleDeps = {
  load: loadStore,
  save: (patch) => patchStore(patch),
  fetch: (...args) => fetch(...args),
  allowed: () => browser.permissions.contains({ origins: [TIMETABLE_ORIGIN] }).catch(() => false),
  now: () => new Date(),
  // The Scheduling Assistant in the hidden frame: a Purdue sign-in that is still valid starts a new Timetabling session.
  renew: async () => {
    await runFrameVisits(
      [{ key: 'schedule:session', title: 'MyPurdue', courseId: '', launchUrl: SCHEDULING_ASSISTANT_URL, mode: 'session', platform: 'mypurdue' }],
      frameApi,
      // Each attempt goes in the visit log (Settings → Diagnostics), so a sign-in that keeps failing shows where it stopped.
      { keyOf: () => 'schedule', signedIn: async () => true, onDone: (d) => appendVisitLog([d.log]), concurrency: 1, maxPages: 1, budgetMs: 60_000 },
    );
  },
};

/**
 * One full sync: every source, then platform visits (alarm and page loads are 'auto'; Refresh is 'manual').
 * Resolves with the sync report as soon as the sources are read; the visits continue, kept alive, and their
 * progress shows in the dashboard.
 */
const syncNow = (trigger: Trigger = 'auto') => {
  const run = startSync(
      {
        load: loadStore,
        sync: async () => {
          await boot;
          const report = await syncWithDiscovery(loadStore, (ids) => ids.map((id) => CONNECTORS[id]()), (cs) => runSync(cs));
          // What the sources said about each item is kept across syncs.
          await recordCompletion(loadStore, patchStore, new Date()).catch((e: unknown) => console.warn('DueBoard: could not keep completion', e));
          // The class schedule from MyPurdue, at most once a day (room changes, cancellations, next term).
          return report;
        },
        // The dashboard's status line for the whole run, also for a run it didn't start (install, alarm, sign-in).
        status: (p) => setVisitProgress(p),
        // The class schedule (room changes, cancellations, next term). After Refresh or a Brightspace sign-in ('manual'),
        // a signed-out schedule signs in again at once: the Purdue sign-in it needs was just used.
        schedule: (t) => refreshSchedule(scheduleDeps, t === 'manual' ? 'signin' : 'auto'),
        granted: () => visitApi.granted(),
        visit: async (targets) => {
          // Each page's entry is saved as soon as it is read (one write after another), so the log shows how far a run
          // got even if it never ends.
          let logged = Promise.resolve();
          const log = (entry: VisitLogEntry) => (logged = logged.then(() => appendVisitLog([entry])).catch(() => undefined));
          try {
            return await runVisitPass(
              {
                load: loadStore,
                save: (patch) => patchStore(patch),
                now: () => new Date(),
                frames: (ts, opts) => runFrameVisits(ts, frameApi, opts),
                direct: (ts) => readFromData(ts, { fetch: (url, init) => fetch(url, init), base: BS_BASE, now: () => new Date(), cache: dataCache }, [readAchieve, readWiley]),
                signedIn: () => visitApi.signedIn(),
                progress: (done, total) => void setVisitProgress({ done, total }),
                log,
              },
              targets,
            );
          } finally {
            // The run clears the status line when it ends (a Pearson or Gradescope re-read may still follow).
            await logged;
          }
        },
        save: (patch) => patchStore(patch),
        resync: async (src, sessionHtml) => {
          const connector = src === 'pearson' && sessionHtml
            ? createPearsonConnector({ parse: parsers.pearson, completion: knownCompletion, sessionHtml })
            : CONNECTORS[src]();
          const report = await runSync([connector]);
          await recordCompletion(loadStore, patchStore, new Date()).catch(() => undefined);
          return report;
        },
        syllabus: (store) => refreshSyllabi(store, new Date(), fetch.bind(globalThis), parsers.syllabus),
        now: () => new Date(),
      },
      trigger,
    );
  void withKeepAlive(run.done, () => browser.runtime.getPlatformInfo()).catch(() => undefined);
  return run.report;
};

export default defineBackground({
  // Firefox's event page can load modules on demand, so pdf.js stays out of it until a syllabus PDF is read.
  // Chrome's service worker stays a classic script (it has no dynamic imports to split).
  type: import.meta.env.FIREFOX ? 'module' : undefined,
  main: () => {
  // What a dead run left behind (progress line, visit window, frames, header rule) is cleared whenever the background starts.
  boot = onBackgroundStart({
    getVisitWindow,
    closeLeftover: (id) => closeLeftover(id, visitApi),
    setVisitProgress,
    resetFrames: () => frameApi.reset(),
  });
  const ensureAlarm = () => ensureSyncAlarm({ get: () => browser.alarms.get(ALARM), create: () => browser.alarms.create(ALARM, { periodInMinutes: 30 }) });
  void ensureAlarm().catch(() => undefined);
  // Removing DueBoard opens a short, optional "why?" page on the website. Set at every start; the browser keeps the last one.
  void Promise.resolve()
    .then(() => browser.runtime.setUninstallURL(uninstallUrl(browser.runtime.getManifest().version)))
    .catch(() => undefined);

  browser.runtime.onInstalled.addListener(async (details) => {
    // A new version may read pages the old one couldn't: retry homeworks the old one found nothing on.
    if (details.reason === 'update') {
      const store = await loadStore();
      const settings = settingsAfterUpdate(store.settings, details.previousVersion);
      await patchStore({
        captured: forgetUnfoundVisits(store.captured),
        visitState: forgetVisitMemory(store.visitState),
        ...(settings !== store.settings && { settings }),
      });
    }
    void handleInstalled(details.reason, {
      ensureAlarm,
      sync: () => syncNow('auto'),
      openDashboard: () => browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') }),
    });
  });
  // An automatic sync that could not reach a site (e.g. just after waking, before Wi-Fi is back) is retried soon.
  const autoSync = (attempt = 0, trigger: AutoSyncTrigger = 'alarm') =>
    syncNow('auto')
      .then((report) => {
        // Proof for setup and Settings that Chrome kept running with every window closed (Windows). Never throws.
        void recordWindowlessSync({ windowCount: () => browser.windows.getAll().then((w) => w.length), now: () => new Date(), save: patchStore }, trigger);
        return report;
      })
      .then((report) =>
        scheduleRetry(report, attempt, {
          names: async () => (await browser.alarms.getAll()).map((a) => a.name),
          clear: (name) => browser.alarms.clear(name),
          create: (name, delayInMinutes) => browser.alarms.create(name, { delayInMinutes }),
        }),
      )
      .catch(() => undefined);
  // The browser was closed: sync at once if the regular schedule missed a run.
  browser.runtime.onStartup.addListener(() => {
    void ensureAlarm().catch(() => undefined);
    void syncOnStartup({ load: loadStore, sync: () => autoSync(0, 'startup'), now: () => new Date() }).catch(() => undefined);
  });
  // A laptop that slept fires the missed regular alarm once when it wakes.
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void autoSync();
    const retry = retryAttempt(alarm.name);
    if (retry !== null) void autoSync(retry);
  });

  const loginDeps = {
    signedIn: () => confirmedBrightspaceSession(),
    navigate: async (tabId: number, url: string) => void (await browser.tabs.update(tabId, { url })),
    remember: (id: number | null) => setLoginTab(id),
  };
  const observeLogin = createLoginObserver({ load: loadStore, signedIn: () => confirmedBrightspaceSession(), sync: () => syncNow('manual'), now: () => Date.now() });
  // A browser navigation survives closed page components and immediate HTTP redirects. Only this public entry is observed.
  browser.webNavigation.onBeforeNavigate.addListener(details => {
    void rememberBrightspaceSsoNavigation(details, patchStore).catch(() => undefined);
  }, { url: [{ schemes: ['https'], hostEquals: 'purdue.brightspace.com', pathEquals: '/d2l/lp/auth/saml/initiate-login' }] });
  browser.tabs.onUpdated.addListener((tabId, info, tab) => {
    void observeLogin(tab.url, info.status === 'complete').catch(() => undefined);
    void onTabUpdated(tabId, tab.url, info.status === 'complete', {
      ...loginDeps,
      remembered: getLoginTab,
      now: () => Date.now(),
      dashboardUrl: browser.runtime.getURL('/dashboard.html') + '?start=1',
    }).catch(() => undefined);
  });
  const refreshOnTimetable = (url: string | undefined) => {
    if (isTimetablePage(url)) return refreshSchedule(scheduleDeps, 'visit');
  };
  // A student can return to a signed-in tab without another page load.
  browser.tabs.onUpdated.addListener((_tabId, info, tab) => {
    if (info.status === 'complete') void Promise.resolve(refreshOnTimetable(tab.url)).catch(() => undefined);
  });
  browser.tabs.onActivated.addListener(({ tabId }) => {
    void browser.tabs.get(tabId).then((tab) => refreshOnTimetable(tab.url)).catch(() => undefined);
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    void getLoginTab().then((t) => (t?.id === tabId ? setLoginTab(null) : undefined)).catch(() => undefined);
  });

  const route = createRouter({
    openAssignment: async (msg, sender) => {
      if (!isOwnPageSender(sender, browser.runtime.getURL(''))) return false;
      const item = msg.item as Item;
      const launch = assignmentLaunch(item);
      if (!launch) return false;
      const open = async () => {
        if (launch.pearsonId) {
          const access = await checkPearsonAccess(launch.pearsonId, parsers.pearson);
          if (access === 'closed') return 'closed';
          if (access === 'available') {
            await browser.tabs.create({ url: pearsonHomeworkOverview(launch.pearsonId) });
            return true;
          }
        }
        const destination = await resolveAssignmentTab(launch, async () => {
          await frameApi.begin();
          try {
            const visit = (url: string, quick = false) => frameApi.visit({
              token: crypto.randomUUID(), mode: 'launch', url, readMs: quick ? 4_000 : 15_000, helloMs: quick ? 3_000 : 10_000,
              launch: { title: item.title, pearsonId: launch.pearsonId },
            });
            const result = launch.fastUrl && launch.fastUrl !== launch.url ? await visit(launch.fastUrl, true) : undefined;
            if (result && (result.status === 'assignment' || result.status === 'assignment_closed' || result.clicked.length > 0)) {
              return result;
            }
            return await visit(launch.url);
          } finally {
            await frameApi.end().catch(() => undefined);
          }
        });
        if (!destination || destination === 'closed') return destination;
        await browser.tabs.create({ url: destination });
        return true;
      };
      return withKeepAlive(open(), () => browser.runtime.getPlatformInfo()).catch(() => false);
    },
    sync: (msg) => syncNow(msg.trigger === 'manual' ? 'manual' : 'auto'),
    syncIfStale: async () => {
      const { syncMeta } = await loadStore();
      return isStale(syncMeta, new Date()) ? syncNow('auto') : null;
    },
    visitFound: async (msg, sender) => isVisitMessage(msg) && deliverVisitMessage(msg, sender),
    visitCheck: async (msg, sender) => isVisitMessage(msg) && deliverVisitMessage(msg, sender),
    visitText: async (msg, sender) => isVisitMessage(msg) && deliverVisitMessage(msg, sender),
    visitFrame: async (msg, sender) => isVisitMessage(msg) && deliverVisitMessage(msg, sender),
    visitClick: async (msg, sender) => isVisitMessage(msg) && deliverVisitMessage(msg, sender),
    visitSample: async (msg, sender) => isVisitMessage(msg) && deliverVisitMessage(msg, sender),
    // Diagnostic entry for the extension's own pages: reads one page in a hidden frame.
    frameProbe: async (msg, sender) => {
      if (!isOwnPageSender(sender, browser.runtime.getURL(''))) return undefined;
      const req = msg.req as FrameVisitRequest;
      if (msg.headers !== false) await frameApi.begin();
      try {
        return await frameApi.visit(req);
      } finally {
        if (msg.headers !== false) await frameApi.end();
      }
    },
    // First-run login: the dashboard tab (or a new tab, from the popup) goes to Brightspace and is brought back afterwards.
    beginLogin: async (_msg, sender) => {
      if (!isOwnPageSender(sender, browser.runtime.getURL(''))) return undefined;
      const tabId = sender?.tab?.id;
      if (tabId !== undefined) return beginLogin(tabId, loginDeps);
      return beginLoginNewTab({ signedIn: loginDeps.signedIn, createTab: (url) => browser.tabs.create({ url }), remember: loginDeps.remember });
    },
    // Settings: read the class schedule now (Update now, or the schedule was just turned on).
    refreshSchedule: async (_msg, sender) => {
      if (!isOwnPageSender(sender, browser.runtime.getURL(''))) return undefined;
      return refreshSchedule(scheduleDeps, 'now');
    },
    probe: () => probe(),
    // Feedback page: the read report the student previews before sending. Built here, where Brightspace can be asked
    // who the student is, so their name can be redacted.
    feedbackReport: async (msg, sender) => {
      if (!isOwnPageSender(sender, browser.runtime.getURL(''))) return undefined;
      const now = new Date();
      const [store, log, granted, secrets] = await Promise.all([loadStore(), getVisitLog(), browser.permissions.getAll(), studentSecrets()]);
      const { browser: name, os } = describeBrowser(navigator.userAgent);
      return buildReadReport(
        store,
        log,
        {
          version: browser.runtime.getManifest().version,
          browser: name,
          os,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          utcOffsetMinutes: -now.getTimezoneOffset(),
          pendingAccess: accessToAsk(store, granted.origins ?? [], now).map((a) => a.label),
          now,
        },
        { includeItems: msg.includeItems === true, secrets },
      );
    },
    brightspaceSsoSelected: (msg, sender) => rememberBrightspaceSso(msg.provider, sender, patchStore),
    collectFixtures: () => collectFixtures(),
    gradesCheck: () => gradesCheck(),
    captureAchieveCompletion: async (msg, sender) => {
      const { snapshots, completion } = await loadStore();
      const item = achievedItem(msg.title, sender?.url, snapshots.brightspace?.items ?? []);
      if (!item) return false;
      const key = `brightspace:${item.sourceItemId}`;
      const previous = completion[key];
      if (!previous?.achieveConfirmed) {
        await patchStore({ completion: {
          ...completion,
          [key]: {
            ...previous, state: 'done', by: 'submitted', source: 'Achieve',
            achieveConfirmed: true, checkedAt: new Date().toISOString(),
          },
        } });
      }
      return true;
    },
    captureDue: async (msg, sender) => {
      const c = acceptCapture(msg, sender?.url, new Date(), { fromVisit: isVisitTab(sender?.tab?.id) });
      if (c) await saveCaptured([c]);
      return Boolean(c);
    },
  });

  browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (IS_FIREFOX) {
      // On Firefox this page hosts the frames, so it answers the readers in them.
      const answer = getBackgroundFrameHost().onMessage(msg);
      if (answer !== undefined) {
        sendResponse(answer);
        return undefined;
      }
    }
    const pending = route(msg, { url: sender.url, origin: (sender as { origin?: string }).origin, tab: sender.tab, frameId: sender.frameId });
    if (!pending) return undefined;
    pending.then(sendResponse, (e) => sendResponse({ error: String(e) }));
    return true; // keep the channel open for the async answer
  });
},
});
