import { describe, it, expect, beforeEach } from 'vitest';
import { findDue, findDueUniversal, findDueWiley, pageLines } from '../../src/visits/finders';

const now = new Date(2026, 10, 7, 12, 0);
const local = (y: number, mo: number, d: number, h = 23, mi = 59) => new Date(y, mo - 1, d, h, mi).toISOString();
const page = (html: string, title = 'Page') => {
  document.title = title;
  document.body.innerHTML = html;
  return document;
};

describe('findDueUniversal', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('reads an ALEKS-style assignment page', () => {
    const d = page('<h1>Homework 7</h1><div class="meta"><span>Due Date:</span> <span>11/10/2026 11:59 PM</span></div>');
    expect(findDueUniversal(d, now)).toEqual({ title: 'Homework 7', dueAt: local(2026, 11, 10), evidence: 'Due Date: 11/10/2026 11:59 PM' });
  });

  it('reads an InQuizitive-style page with a zone', () => {
    const d = page('<h1>Ch 5: Culture</h1><p>Due: November 10, 2026, 11:59 PM EST</p>');
    expect(findDueUniversal(d, now)?.dueAt).toBe('2026-11-11T04:59:00.000Z');
  });

  it('prefers Due over Available until', () => {
    const d = page('<h1>HW 4</h1><p>Due Nov 10 11:59 PM</p><p>Available until Nov 13 11:59 PM</p>');
    expect(findDueUniversal(d, now)?.dueAt).toBe(local(2026, 11, 10));
  });

  it('returns nothing on a list page with different due dates', () => {
    const d = page('<h1>Assignments</h1><table><tr><td>HW 1</td><td>Due Nov 3</td></tr><tr><td>HW 2</td><td>Due Nov 10</td></tr><tr><td>HW 3</td><td>Due Nov 17</td></tr></table>');
    expect(findDueUniversal(d, now)).toBeNull();
  });

  it('accepts the same date shown twice', () => {
    const d = page('<header>Due Nov 10 11:59 PM</header><h1>Lab 3</h1><aside>Due: Nov 10 at 11:59 PM</aside>');
    expect(findDueUniversal(d, now)?.dueAt).toBe(local(2026, 11, 10));
  });

  it('ignores hidden text', () => {
    const d = page('<h1>HW 5</h1><div hidden>Due Nov 1</div><div aria-hidden="true">Due Nov 2</div><script>var x = "Due Nov 3"</script>');
    expect(findDueUniversal(d, now)).toBeNull();
  });

  it('returns nothing without a date', () => {
    expect(findDueUniversal(page('<h1>Welcome</h1><p>Your work is due soon.</p>'), now)).toBeNull();
  });

  it('falls back to the document title when there is no heading', () => {
    expect(findDueUniversal(page('<p>Due Nov 12</p>', 'Quiz 3 - Top Hat'), now)?.title).toBe('Quiz 3 - Top Hat');
  });
});

describe('findDue', () => {
  it('uses the WileyPLUS finder for wileyplus', () => {
    const d = page('<main><h1>PHYS 172H - HW11 - FA26</h1><span>Due Monday, Nov 9 at 11:59 PM (EST)</span></main>');
    expect(findDueWiley(d, now)).toEqual({ title: 'PHYS 172H - HW11 - FA26', dueAt: '2026-11-10T04:59:00.000Z', evidence: 'Due Monday, Nov 9 at 11:59 PM (EST)' });
    expect(findDue(d, now, 'wileyplus')?.dueAt).toBe('2026-11-10T04:59:00.000Z');
  });

  it('falls back to the universal finder when the dedicated one finds nothing', () => {
    const d = page('<div role="heading">HW 12</div><p>Deadline: Nov 20, 5:00 PM</p>');
    expect(findDue(d, now, 'wileyplus')).toEqual({ title: 'HW 12', dueAt: local(2026, 11, 20, 17, 0), evidence: 'Deadline: Nov 20, 5:00 PM' });
  });

  it('uses the universal finder for unknown platforms', () => {
    expect(findDue(page('<h1>A1</h1><p>Due Nov 12</p>'), now)?.title).toBe('A1');
  });
});

describe('pageLines', () => {
  it('joins table cells with " | " and keeps blocks as lines', () => {
    const d = page('<h1>Schedule</h1><table><tr><td>Week 7</td><td>Oct 14</td><td>Exam 2</td></tr></table><p>Office hours <b>Mon</b> 3pm</p>');
    expect(pageLines(d)).toEqual(['Schedule', 'Week 7 | Oct 14 | Exam 2', 'Office hours Mon 3pm']);
  });
});

describe('findDueUniversal on block layouts', () => {
  it('joins a label and its value laid out as separate blocks', () => {
    const d = page('<h1>Quiz 2</h1><div class="row"><div class="k">Due:</div><div class="v">Nov 10, 2026 11:59 PM</div></div>');
    expect(findDueUniversal(d, now)?.dueAt).toBe(local(2026, 11, 10));
  });
});

describe('finders: fixes from review', () => {
  it('a date shown once with and once without its time is one date, with the time', () => {
    expect(findDueUniversal(page('<h1>HW</h1><p>Due: Nov 10, 2026<br>5:00 PM</p>'), now)?.dueAt).toBe(local(2026, 11, 10, 17, 0));
    expect(findDueUniversal(page('<h1>HW</h1><div><span>Due Nov 10</span><div>5:00 PM EST</div></div>'), now)?.dueAt).toBe('2026-11-10T22:00:00.000Z');
    expect(findDueUniversal(page('<h1>HW</h1><p>Due Nov 10</p><section><p>Details</p><p>Due Nov 10 at 5:00 PM</p></section>'), now)?.dueAt).toBe(local(2026, 11, 10, 17, 0));
  });

  it('still refuses a page with due dates on different days', () => {
    expect(findDueUniversal(page('<p>Due Nov 10 5:00 PM</p><p>Due Nov 11 5:00 PM</p>'), now)).toBeNull();
  });

  it('the WileyPLUS finder refuses a list of assignments', () => {
    const d = page('<main><h1>PHYS 172H</h1><ul><li>HW10 <span>Due Monday, Nov 2 at 11:59 PM (EST)</span></li><li>HW11 <span>Due Monday, Nov 9 at 11:59 PM (EST)</span></li></ul></main>');
    expect(findDueWiley(d, now)).toBeNull();
  });
});

describe('WileyPLUS rendered due fields', () => {
  it('joins split labels, dates and times without reading hidden dates', () => {
    const d = page('<h1>PHYS 172H - HW11 - FA26</h1><div><span>Due</span><span>Monday, Nov 9</span><span>at 11:59 PM (EST)</span></div><div hidden>Due Nov 2</div>');
    expect(findDueWiley(d, now)?.dueAt).toBe('2026-11-10T04:59:00.000Z');
  });
  it('reads an accessible heading and a block-layout date', () => {
    const d = page('<div role="heading">Physics Homework 12</div><div><div>Due Date:</div><div>11/12/2026</div><div>11:59 PM EST</div></div>');
    expect(findDueWiley(d, now)).toMatchObject({ title: 'Physics Homework 12', dueAt: '2026-11-13T04:59:00.000Z' });
  });
  it('keeps conflicting dates in a long metadata field ambiguous through the generic fallback', () => {
    const d = page(`<h1>PHYS 172H - FA26 - HW15</h1><section>
      <div>Due</div><div>Sunday, Dec 6 at 11:59 PM (EST)</div>
      <p>${'Late submissions follow the assignment policy. '.repeat(8)}</p>
      <p>Due Monday, Dec 7 at 11:59 PM (EST)</p></section>`);
    expect(findDue(d, new Date('2026-12-04T15:10:00-05:00'), 'wileyplus')).toBeNull();
  });
  it('does not borrow an adjacent assignment date for an unresolved due field', () => {
    const d = page('<h1>Assignments</h1><ul><li>HW15<div>Due:</div><div>TBD</div></li><li>HW16<div>Sunday, Dec 6 at 11:59 PM (EST)</div></li></ul>');
    expect(findDue(d, new Date('2026-12-04T15:10:00-05:00'), 'wileyplus')).toBeNull();
  });
});

it('ignores a hidden panel with a split deadline', () => {
  const d = page('<h1>HW 3</h1><section style="display:none"><div><p>Due</p><p>Nov 12</p></div></section>');
  expect(findDueUniversal(d, now)).toBeNull();
});

it('attributes the date to the visible heading when an earlier heading is hidden', () => {
  const d = page('<aside style="display:none"><h1>HW 2</h1></aside><h1>HW 3<span hidden> old copy</span></h1><p>Due Nov 12</p>');
  expect(findDueUniversal(d, now)?.title).toBe('HW 3');
});
