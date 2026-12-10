import { describe, it, expect } from 'vitest';
import { setupRun } from '../../src/core/setup';

const win = { connected: true, windowsChrome: true };
const mac = { connected: true, windowsChrome: false };

describe('setupRun', () => {
  it('a new student sees every step that applies, in order', () => {
    expect(setupRun([], { connected: false, windowsChrome: true })).toEqual(['connect_v1', 'keep_running_v1', 'appearance_v1']);
    expect(setupRun([], { connected: false, windowsChrome: false })).toEqual(['connect_v1', 'appearance_v1']);
  });

  it('skips completed steps and ignores ids it does not know', () => {
    expect(setupRun(['connect_v1', 'appearance_v1', 'grades_v9'], win)).toEqual(['keep_running_v1']);
    expect(setupRun(['connect_v1', 'keep_running_v1', 'appearance_v1'], win)).toEqual([]);
  });

  it('shows Connect again whenever there is nothing to show on the dashboard', () => {
    expect(setupRun(['connect_v1', 'appearance_v1'], { connected: false, windowsChrome: false })).toEqual(['connect_v1']);
  });

  it('"Run setup again" shows every step that applies, completed or not', () => {
    expect(setupRun(['connect_v1', 'appearance_v1'], mac, true)).toEqual(['connect_v1', 'appearance_v1']);
  });
});
