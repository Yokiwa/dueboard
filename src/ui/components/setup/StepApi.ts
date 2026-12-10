import { createContext, useContext, type ComponentType } from 'react';
import type { StoreShape } from '../../../core/types';
import type { MessageKey } from '../../i18n';

/** What the setup frame needs to know about one step. Component and Art are usually lazy-loaded. */
export interface StepEntry {
  label: MessageKey;
  title: MessageKey;
  description?: MessageKey;
  /** Shows "Skip" until the step reports a change. */
  skippable: boolean;
  Component: ComponentType;
  Art: ComponentType;
}

/** How a step talks to the frame around it. */
export interface SetupStepApi {
  store: StoreShape;
  /** Disables the footer while the step works (signing in, syncing). */
  setBusy(busy: boolean): void;
  /** Disables Next until the step can be left. */
  setReady(ready: boolean): void;
  /** The student did something here: a skippable step's "Skip" becomes "Next". */
  markChanged(): void;
  /** Leave the step as if Next was pressed (for example after a successful first sync). */
  next(): void;
}

export const StepApiContext = createContext<SetupStepApi | null>(null);

export function useSetupStep(): SetupStepApi {
  const api = useContext(StepApiContext);
  if (!api) throw new Error('useSetupStep must be used inside SetupHost');
  return api;
}
