import { vi } from 'vitest';
import type { ReactNode } from 'react';
import { StepApiContext, type SetupStepApi } from '../../src/ui/components/setup/StepApi';
import type { StoreShape } from '../../src/core/types';

/** A step's surroundings in a test: the store it reads and spies for what it tells the setup frame. */
export function stepApi(store: StoreShape): SetupStepApi {
  return { store, setBusy: vi.fn(), setReady: vi.fn(), markChanged: vi.fn(), next: vi.fn() };
}

export function InStep({ api, children }: { api: SetupStepApi; children: ReactNode }) {
  return <StepApiContext.Provider value={api}>{children}</StepApiContext.Provider>;
}
