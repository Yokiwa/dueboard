import { buildDashboard, dueCounts } from '../../src/core/dashboard';
import { syllabusSuggestions } from '../../src/core/syllabusSuggestions';
import { demoStore } from '../../src/site/demo/fixture';

// A normal afternoon, the last minute of a day, a Sunday, and the night the clocks go back (America/Indiana/Indianapolis).
const times = ['2026-12-02T14:00:00-05:00', '2026-12-02T23:59:00-05:00', '2026-12-06T12:00:00-05:00', '2026-11-01T01:30:00-05:00'];

describe.each(times)('the demo store at %s', (iso) => {
  const now = new Date(iso);
  const store = demoStore(now);
  const d = buildDashboard(store, now);

  it('has the four sample courses', () => {
    expect(d.courses.map((c) => c.code)).toEqual(expect.arrayContaining(['CS 18000', 'MA 26100', 'PHYS 17200', 'ENGL 10600']));
    expect(d.courses).toHaveLength(4);
  });

  it('has a next deadline in the future, about a day away', () => {
    const due = Date.parse(d.nextDue!.dueAt!);
    expect(due).toBeGreaterThan(now.getTime());
    expect(due - now.getTime()).toBeLessThan(30 * 3_600_000);
  });

  it('is busy but not absurd', () => {
    expect(dueCounts(d.items, now).within48).toBeGreaterThanOrEqual(3);
    expect(dueCounts(d.items, now).week).toBeGreaterThanOrEqual(8);
    const days = new Set(d.items.filter((i) => i.dueAt && Date.parse(i.dueAt) > now.getTime()).map((i) => new Date(i.dueAt!).toDateString()));
    expect(days.size).toBeGreaterThanOrEqual(4);
  });

  it('shows work from Brightspace, Gradescope and Pearson', () => {
    const sources = new Set(d.items.flatMap((i) => i.sources));
    expect([...sources]).toEqual(expect.arrayContaining(['brightspace', 'gradescope', 'pearson']));
  });

  it('has one overdue item, one "not sure" item and one handed-in item with a score', () => {
    const past = d.items.filter((i) => i.dueAt && Date.parse(i.dueAt) < now.getTime());
    expect(past.some((i) => !i.submitted && !i.doneByUser && !i.notSure)).toBe(true);
    expect(past.some((i) => i.notSure)).toBe(true);
    expect(d.items.some((i) => i.submitted && i.score)).toBe(true);
  });

  it('has class meetings for the week view', () => {
    expect(d.meetings.length).toBeGreaterThanOrEqual(5);
  });

  it('has a syllabus suggestion', () => {
    expect(syllabusSuggestions(store, d, now).length).toBeGreaterThanOrEqual(1);
  });

  it('has shortcut links', () => {
    expect(d.links.length).toBeGreaterThanOrEqual(2);
  });
});
