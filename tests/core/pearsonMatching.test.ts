import { describe, expect, it } from 'vitest';
import { buildDashboard } from '../../src/core/dashboard';
import { launchLinks } from '../../src/core/platforms';
import { migrate } from '../../src/storage/store';
import { dueVisits } from '../../src/visits/schedule';

const now = new Date('2026-11-05T17:00:00Z');
const base = 'https://purdue.brightspace.com';
const link = (id: string) => `/d2l/common/dialogs/quickLink/quickLink.d2l?ou=${id}&type=lti&rcode=P${id}`;
const mylab = 'https://mylab.pearson.com/Student/DoAssignments.aspx?view=all';
function example(order = ['1', '2'], course = '99') {
  const common = { syncedAt: now.toISOString(), partial: [] };
  return migrate({
    settings: { visits: 'auto' },
    snapshots: {
      brightspace: {
        ...common, items: [],
        courses: ['CS 18000', 'MA 16100'].map((code, i) => ({ source: 'brightspace', sourceCourseId: String(i + 1), name: code, code, url: base })),
        links: order.map(id => ({ source: 'brightspace', sourceCourseId: id, title: 'Access Pearson', url: link(id) })),
      },
      pearson: {
        ...common, links: [],
        courses: [{ source: 'pearson', sourceCourseId: course, name: 'Pearson MyLab', code: null, url: mylab }],
        items: [{ source: 'pearson', sourceCourseId: course, sourceItemId: '12345', title: 'HW 1', type: 'assignment', dueAt: '2026-11-07T12:00:00Z', submitted: false, url: mylab }],
      },
    },
    syncMeta: { pearson: { lastError: { reason: 'not_logged_in', at: now.toISOString() } } },
  });
}

describe('Pearson course matching', () => {
  it.each([['1', '2'], ['2', '1']])('keeps both shortcuts and only opens the chosen course with link order %s, %s', (a, b) => {
    const store = example([a, b]);
    const d = buildDashboard(store, now);
    expect(d.nextDue).toMatchObject({ courseId: 'pearson:99', url: mylab });
    expect(d.links.filter(l => l.label === 'Pearson').map(l => l.courseId).sort()).toEqual(['brightspace:1', 'brightspace:2']);
    expect(launchLinks(store).pearson).toBeUndefined();
    expect(dueVisits(store, now, 'manual', []).some(t => t.key === 'pearson:session')).toBe(false);
    store.userState.merges['pearson:99'] = 'brightspace:2';
    expect(buildDashboard(store, now).nextDue).toMatchObject({ courseId: 'brightspace:2', url: base + link('2') });
    expect(launchLinks(store).pearson).toBe(base + link('2'));
  });

  it('never applies another session’s choice to the new class or the generic fallback course', () => {
    for (const id of ['100', 'mylab']) {
      const store = example(['1', '2'], id);
      store.userState.merges = { 'pearson:99': 'brightspace:2', 'pearson:mylab': 'brightspace:1' };
      expect(buildDashboard(store, now).nextDue?.courseId).toBe('pearson:' + id);
      expect(launchLinks(store).pearson).toBeUndefined();
    }
  });

  it('does not substitute the remaining link when a chosen course disappears or the student keeps MyLab separate', () => {
    const store = example(['1']);
    for (const choice of ['brightspace:2', 'separate']) {
      store.userState.merges['pearson:99'] = choice;
      expect(buildDashboard(store, now).nextDue).toMatchObject({ courseId: 'pearson:99', url: mylab });
      expect(launchLinks(store).pearson).toBeUndefined();
    }
  });

  it('does not bypass ambiguous links through an earlier homework visit', () => {
    const store = example();
    store.snapshots.brightspace!.items.push({
      source: 'brightspace', sourceCourseId: '1', sourceItemId: 'topic:1', title: 'Project 1',
      type: 'assignment', dueAt: null, url: base, submitted: false, launchUrl: base + link('1'),
    });
    store.captured['brightspace:topic:1'] = { title: 'Project 1', platform: 'pearson', via: 'visit', checkedAt: now.toISOString(), dueAt: null };
    expect(dueVisits(store, now, 'manual', []).some(t => t.key === 'pearson:session')).toBe(false);
  });
});
