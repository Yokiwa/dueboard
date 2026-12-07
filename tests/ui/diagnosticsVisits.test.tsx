import { beforeEach, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { VisitLog } from '../../src/entrypoints/diagnostics/VisitLog';
import { appendVisitLog, type StoredVisitLogEntry } from '../../src/storage/store';

beforeEach(() => fakeBrowser.reset());

it('shows a newly attempted campus route without reloading Diagnostics', async () => {
  const old: StoredVisitLogEntry = { at: '2026-12-05T20:00:00Z', key: 'brightspace:session', title: 'Brightspace',
    mode: 'frame', opened: 'https://purdue.brightspace.com/d2l/home', frames: [], result: 'signed_out' };
  await appendVisitLog([old]);
  render(<VisitLog />);
  await screen.findByText('purdue.brightspace.com/d2l/home');
  await appendVisitLog([{ ...old, at: '2026-12-05T20:01:00Z',
    opened: 'https://purdue.brightspace.com/d2l/lp/auth/saml/initiate-login', result: 'landed' }]);
  expect(await screen.findByText('purdue.brightspace.com/d2l/lp/auth/saml/initiate-login')).toBeTruthy();
  expect(await screen.findByText('landed')).toBeTruthy();
});
