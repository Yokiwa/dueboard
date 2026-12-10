/**
 * The first-run setup's steps, and which of them a run shows. Ids carry a version: a redesigned step gets a new id,
 * so students who finished the old one see the new one once.
 */
export type SetupStepId = 'connect_v1' | 'keep_running_v1' | 'appearance_v1';

/** Every step, in the order a run shows them. */
export const SETUP_STEPS: readonly SetupStepId[] = ['connect_v1', 'keep_running_v1', 'appearance_v1'];

export interface SetupContext {
  /** The store has at least one snapshot, so the dashboard has something to show. */
  connected: boolean;
  /** The Chrome build on Windows, where closing the last window quits Chrome (Keep running applies). */
  windowsChrome: boolean;
}

/**
 * The steps to show: those that apply and are not done yet, or all that apply when the student asked to run setup
 * again. Connect always shows while there is nothing on the dashboard, even if it was done before.
 */
export function setupRun(completed: readonly string[], ctx: SetupContext, again = false): SetupStepId[] {
  return SETUP_STEPS.filter((id) => {
    if (id === 'keep_running_v1' && !ctx.windowsChrome) return false;
    return again || !completed.includes(id) || (id === 'connect_v1' && !ctx.connected);
  });
}
