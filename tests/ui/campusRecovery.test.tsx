import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { CampusRecovery } from '../../src/entrypoints/diagnostics/CampusRecovery';
import { useStore } from '../../src/ui/hooks/useStore';
import { loadStore } from '../../src/storage/store';
import { sendToBackground } from '../../src/ui/messaging';

vi.mock('../../src/ui/messaging', () => ({ sendToBackground: vi.fn() }));
beforeEach(() => { fakeBrowser.reset(); vi.mocked(sendToBackground).mockReset(); });
const Screen = () => { const store = useStore(); return <CampusRecovery provider={store?.brightspaceSso} disabled={!store} />; };

it('does not preselect a campus; an explicit choice saves it and reconnects automatically', async () => {
  vi.mocked(sendToBackground).mockResolvedValue({ brightspace: 'ok' });
  render(<Screen />);
  const select = await screen.findByRole('combobox', { name: 'Brightspace campus' }) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  expect(select.value).toBe('');
  expect(sendToBackground).not.toHaveBeenCalled();
  fireEvent.change(select, { target: { value: 'purdue' } });
  await screen.findByText('Campus saved. Brightspace reconnected.');
  expect(select.value).toBe('purdue');
  expect((await loadStore()).brightspaceSso).toBe('purdue');
  expect(sendToBackground).toHaveBeenCalledTimes(1);
});

it('keeps a saved campus visible and explains when normal verification is required', async () => {
  vi.mocked(sendToBackground).mockResolvedValue({ brightspace: 'not_logged_in' });
  render(<Screen />);
  const select = await screen.findByRole('combobox', { name: 'Brightspace campus' }) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'pfw' } });
  await screen.findByText('Campus saved. Use Reconnect Brightspace to complete sign-in if verification is required.');
  expect(select.value).toBe('pfw');
});
