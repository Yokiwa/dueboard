import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { SetupHost } from '../../src/ui/components/setup/SetupHost';
import { useSetupStep } from '../../src/ui/components/setup/StepApi';
import type { StepEntry } from '../../src/ui/components/setup/StepApi';
import type { SetupStepId } from '../../src/core/setup';
import { loadStore, migrate } from '../../src/storage/store';

/** A stand-in step: buttons that call the host's step API. */
function Probe() {
  const { markChanged, setBusy, setReady, next } = useSetupStep();
  return (
    <div>
      <button type="button" onClick={markChanged}>Change</button>
      <button type="button" onClick={() => setBusy(true)}>Work</button>
      <button type="button" onClick={() => setReady(false)}>Unready</button>
      <button type="button" onClick={next}>Advance</button>
    </div>
  );
}
const Art = () => <span data-testid="art" />;
const registry: Record<SetupStepId, StepEntry> = {
  connect_v1: { label: 'setup.connect.label', title: 'setup.connect.title', skippable: false, Component: Probe, Art },
  keep_running_v1: { label: 'setup.keep.label', title: 'setup.keep.title', skippable: true, Component: Probe, Art },
  appearance_v1: { label: 'setup.appearance.label', title: 'setup.appearance.title', skippable: false, Component: Probe, Art },
};

function setup(steps: SetupStepId[] = ['keep_running_v1', 'appearance_v1']) {
  const onComplete = vi.fn();
  render(<SetupHost steps={steps} store={migrate({})} registry={registry} onComplete={onComplete} />);
  return { onComplete };
}
const primary = (name: string | RegExp) => screen.getByRole('button', { name });

describe('SetupHost', () => {
  beforeEach(() => fakeBrowser.reset());

  it("a step's art can read the store too", () => {
    const StoreArt = () => <span data-testid="store-art">{useSetupStep().store.settings.layout}</span>;
    render(<SetupHost steps={['appearance_v1']} store={migrate({})} registry={{ ...registry, appearance_v1: { ...registry.appearance_v1, Art: StoreArt } }} onComplete={vi.fn()} />);
    expect(screen.getByTestId('store-art').textContent).toBe('workspace');
  });

  it("shows a rail of this run's steps with the current one marked", async () => {
    setup();
    const rail = await screen.findByRole('list', { name: 'Setup steps' });
    const items = within(rail).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Keep running', 'Appearance']);
    expect(items[0]!.getAttribute('aria-current')).toBe('step');
    expect(rail.textContent).not.toContain('Connect');
  });

  it('a skippable step offers Skip until something changes, then Next', async () => {
    setup();
    await screen.findByRole('heading', { name: 'Keep DueBoard up to date on Windows' });
    expect(primary('Skip')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(primary('Next')).toBeTruthy();
  });

  it('leaving a step stores it and moves on, with focus on the new heading', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    const heading = await screen.findByRole('heading', { name: 'Pick how DueBoard looks' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await waitFor(async () => expect((await loadStore()).setup!.completed).toEqual(['keep_running_v1']));
  });

  it('Back returns without storing anything', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    await screen.findByRole('heading', { name: 'Pick how DueBoard looks' });
    await waitFor(async () => expect((await loadStore()).setup!.completed).toEqual(['keep_running_v1']));
    fireEvent.click(primary('Back'));
    await screen.findByRole('heading', { name: 'Keep DueBoard up to date on Windows' });
    expect((await loadStore()).setup!.completed).toEqual(['keep_running_v1']);
  });

  it('the last step finishes the run', async () => {
    const { onComplete } = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    await screen.findByRole('heading', { name: 'Pick how DueBoard looks' });
    fireEvent.click(primary('Finish'));
    expect(onComplete).toHaveBeenCalledWith(true);
    await waitFor(async () => expect((await loadStore()).setup!.completed).toEqual(['keep_running_v1', 'appearance_v1']));
  });

  it('a step can move the run on by itself', async () => {
    setup(['connect_v1', 'appearance_v1']);
    await screen.findByRole('heading', { name: 'Welcome to DueBoard' });
    fireEvent.click(screen.getByRole('button', { name: 'Advance' }));
    await screen.findByRole('heading', { name: 'Pick how DueBoard looks' });
  });

  it('a busy step disables the footer, and an unready one disables Next', async () => {
    setup(['connect_v1', 'appearance_v1']);
    await screen.findByRole('heading', { name: 'Welcome to DueBoard' });
    fireEvent.click(screen.getByRole('button', { name: 'Unready' }));
    expect((primary('Next') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Work' }));
    expect((primary('Next') as HTMLButtonElement).disabled).toBe(true);
  });
});
