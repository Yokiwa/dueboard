import { assignmentLaunch, launchStepFor, type LaunchStep } from '../core/assignmentLaunch';
import { platformByHost } from '../core/platformRegistry';
import type { Item } from '../core/types';
import type { Sender } from './router';

type Launch = NonNullable<ReturnType<typeof assignmentLaunch>>;
type Pending = { request: Launch; step?: LaunchStep };

const PEARSON_ORDER: LaunchStep[] = ['pearson-gateway', 'pearson-assignments', 'pearson-homework'];
const TIMEOUT = 75_000;

export function createAssignmentLauncher(deps: {
  createTab: () => Promise<number | undefined>;
  navigate: (tabId: number, url: string) => Promise<unknown>;
  keepAlive: (work: Promise<void>) => void;
}) {
  const pending = new Map<number, Pending>();

  async function open(item: Item): Promise<boolean> {
    const request = assignmentLaunch(item);
    if (!request) return false;
    const tabId = await deps.createTab();
    if (tabId === undefined) return false;
    const launch: Pending = { request };
    pending.set(tabId, launch);
    deps.keepAlive(new Promise<void>((resolve) => {
      setTimeout(() => {
        for (const [id, value] of pending) if (value === launch) pending.delete(id);
        resolve();
      }, TIMEOUT);
    }));
    try {
      await deps.navigate(tabId, request.url);
    } catch {
      pending.delete(tabId);
      return false;
    }
    return true;
  }

  function inherit(tabId: number, openerId: number): void {
    const launch = pending.get(openerId);
    if (launch?.step === 'pearson-gateway' || launch?.step === 'pearson-assignments') pending.set(tabId, launch);
  }

  function next(sender: Sender | undefined, claim: boolean) {
    if (sender?.tab?.id === undefined || !sender.url || !URL.canParse(sender.url)) return;
    const launch = pending.get(sender.tab.id);
    if (!launch) return;
    const step = launchStepFor(sender.url);
    if (!step) return;
    if (launch.request.topic) {
      if (step !== 'open-assignment' || launch.step) return;
      const page = new URL(sender.url);
      if (page.hostname === 'purdue.brightspace.com' &&
        page.pathname !== new URL(launch.request.url).pathname) return;
    } else {
      const previous = launch.step ? PEARSON_ORDER.indexOf(launch.step) : -1;
      if (PEARSON_ORDER.indexOf(step) <= previous) return;
    }
    if (claim) launch.step = step;
    return { step, pearsonId: launch.request.pearsonId };
  }

  async function openBlockedPopup(sender: Sender, step: LaunchStep, url: string): Promise<void> {
    const openerId = sender.tab?.id;
    if (openerId === undefined || !sender.url || !URL.canParse(url)) return;
    const launch = pending.get(openerId);
    const destination = new URL(url);
    if (!launch || launch.step !== step || destination.protocol !== 'https:' ||
      destination.username || destination.password) return;
    const platform = platformByHost(destination.hostname);
    if (step === 'open-assignment') {
      const source = new URL(sender.url);
      if (platform?.neverOpen || (!platform && source.origin !== destination.origin)) return;
    } else if (platform?.id !== 'pearson') {
      return;
    }
    await deps.navigate(openerId, destination.href);
  }

  return { open, inherit, next, openBlockedPopup, remove: (id: number) => pending.delete(id) };
}
