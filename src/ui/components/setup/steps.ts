import { lazy } from 'react';
import type { SetupStepId } from '../../../core/setup';
import type { StepEntry } from './StepApi';

/** Each setup step's copy and its lazily loaded content and art. */
export const STEP_REGISTRY: Record<SetupStepId, StepEntry> = {
  connect_v1: {
    label: 'setup.connect.label',
    title: 'setup.connect.title',
    description: 'onb.intro',
    skippable: false,
    Component: lazy(() => import('./ConnectStep').then((m) => ({ default: m.ConnectStep }))),
    Art: lazy(() => import('./ConnectStep').then((m) => ({ default: m.ConnectArt }))),
  },
  keep_running_v1: {
    label: 'setup.keep.label',
    title: 'setup.keep.title',
    skippable: true,
    Component: lazy(() => import('./KeepRunningStep').then((m) => ({ default: m.KeepRunningStep }))),
    Art: lazy(() => import('./KeepRunningStep').then((m) => ({ default: m.KeepRunningArt }))),
  },
  appearance_v1: {
    label: 'setup.appearance.label',
    title: 'setup.appearance.title',
    skippable: false,
    Component: lazy(() => import('./AppearanceStep').then((m) => ({ default: m.AppearanceStep }))),
    Art: lazy(() => import('./AppearanceStep').then((m) => ({ default: m.AppearanceArt }))),
  },
};
