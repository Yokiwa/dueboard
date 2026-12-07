import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ShareNudge, copyShareLink } from '../../src/ui/components/ShareNudge';
import { SHARE_URL, STORE_REVIEWS_URL } from '../../src/ui/shareLinks';

const t0 = new Date('2026-12-01T12:00:00Z');
const weekLater = new Date(t0.getTime() + 7 * 86_400_000);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('dueboard.shareNudge', JSON.stringify({ firstSeen: t0.toISOString() }));
});
afterEach(() => cleanup());

describe('ShareNudge', () => {
  it('is hidden during the first week and while something needs attention', () => {
    const { rerender } = render(<ShareNudge now={new Date(t0.getTime() + 86_400_000)} healthy />);
    expect(screen.queryByRole('complementary', { name: 'Rate or share DueBoard' })).toBeNull();
    rerender(<ShareNudge now={weekLater} healthy={false} />);
    expect(screen.queryByRole('complementary', { name: 'Rate or share DueBoard' })).toBeNull();
  });

  it('after a week, links to the store reviews and closes for good once used', () => {
    render(<ShareNudge now={weekLater} healthy />);
    const rate = screen.getByRole('link', { name: 'Rate it' });
    expect(rate.getAttribute('href')).toBe(STORE_REVIEWS_URL);
    fireEvent.click(rate);
    expect(screen.queryByRole('complementary', { name: 'Rate or share DueBoard' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('dueboard.shareNudge')!).closed).toBe(true);
  });

  it('copies the share link and says so', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<ShareNudge now={weekLater} healthy />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy link for classmates' }));
    await waitFor(() => expect(screen.getByText('Link copied. Paste it in your class chat.')).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith(SHARE_URL);
  });

  it('Not now closes it', () => {
    render(<ShareNudge now={weekLater} healthy />);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('complementary', { name: 'Rate or share DueBoard' })).toBeNull();
  });

  it('copyShareLink reports a refused clipboard', async () => {
    expect(await copyShareLink({ writeText: async () => Promise.reject(new Error('denied')) })).toBe(false);
  });
});
