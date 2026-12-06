import { beforeEach, describe, expect, it } from 'vitest';
import { closeNudge, NUDGE_AFTER_DAYS, nudgeDue, readNudge, seenNow } from '../../src/ui/shareNudge';

const DAY = 86_400_000;
const t0 = new Date('2026-12-01T12:00:00Z');
const at = (days: number) => new Date(t0.getTime() + days * DAY);

beforeEach(() => localStorage.clear());

describe('share nudge', () => {
  it('starts the week the first time the dashboard shows synced work, and keeps that date', () => {
    expect(seenNow(t0).firstSeen).toBe(t0.toISOString());
    expect(seenNow(at(3)).firstSeen).toBe(t0.toISOString());
  });

  it('is due a week later, only while everything works, until closed', () => {
    const s = seenNow(t0);
    expect(nudgeDue(s, at(NUDGE_AFTER_DAYS - 0.01), true)).toBe(false);
    expect(nudgeDue(s, at(NUDGE_AFTER_DAYS), true)).toBe(true);
    expect(nudgeDue(s, at(30), false)).toBe(false);
    closeNudge();
    expect(nudgeDue(readNudge(), at(30), true)).toBe(false);
    expect(readNudge()?.firstSeen).toBe(t0.toISOString());
  });

  it('treats unreadable storage as never seen', () => {
    localStorage.setItem('dueboard.shareNudge', '{bad');
    expect(readNudge()).toBeNull();
    expect(nudgeDue(null, at(30), true)).toBe(false);
  });
});
