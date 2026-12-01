import type { MouseEvent } from 'react';
import { browser } from 'wxt/browser';
import { assignmentLaunch } from '../core/assignmentLaunch';
import type { Item } from '../core/types';
import { sendToBackground } from './messaging';

export function openAssignment(event: MouseEvent<HTMLAnchorElement>, item: Item): void {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!assignmentLaunch(item)) return;
  event.preventDefault();
  const url = event.currentTarget.href;
  const fallback = () => browser.tabs.create({ url }).catch(() => undefined);
  void sendToBackground<boolean>({ type: 'openAssignment', item })
    .then((opened) => { if (opened !== true) fallback(); }, fallback);
}
