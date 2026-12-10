import { describe, it, expect } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { renderIn } from './render';
import { CalendarView } from '../../src/ui/views/CalendarView';
import { TodoView } from '../../src/ui/views/TodoView';
import { CoursesView } from '../../src/ui/views/CoursesView';
import { NOW, course, item, dash } from './fixtures';

const cs = course('b:1', 'CS 18000', { color: '#EA580C' });
const ma = course('b:2', 'MA 26100', { color: '#2563EB' });
const d = dash({
  courses: [cs, ma],
  items: [
    item('i1', 'b:1', 'Project 3', '2026-11-04T23:59:00-05:00'),
    item('i2', 'b:2', 'Quiz 6', '2026-11-04T09:00:00-05:00', { submitted: true }),
    item('i3', 'b:2', 'HW 1', '2026-11-20T23:59:00-05:00'),
    item('i4', 'b:2', 'HW 2', '2026-11-20T23:59:00-05:00'),
    item('i5', 'b:2', 'HW 3', '2026-11-20T23:59:00-05:00'),
    item('i6', 'b:2', 'HW 4', '2026-11-20T23:59:00-05:00'),
    item('i7', 'b:2', 'HW 5', '2026-11-20T23:59:00-05:00'),
    item('i8', 'b:2', 'Reading', null),
  ],
});

describe('CalendarView', () => {
  it('starts in week view showing this week with today marked', () => {
    renderIn('en', <CalendarView dashboard={d} now={NOW} />);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Nov 1 – Nov 7');
    const today = screen.getByRole('gridcell', { current: 'date' });
    expect(within(today).getByText('Project 3')).toBeTruthy();
    expect(within(today).getByText('Quiz 6')).toBeTruthy();
  });

  it('item card uses course color and shows the class under the task', () => {
    renderIn('en', <CalendarView dashboard={d} now={NOW} />);
    const chip = screen.getByRole('link', { name: /Project 3/ }) as HTMLAnchorElement;
    expect(chip.href).toBe('https://x/i1');
    expect(chip.target).toBe('_blank');
    expect(chip.textContent).toContain('11:59 PM');
    expect(within(chip).getByTestId('chip-course').textContent).toBe('CS 18000');
    expect(chip.className).toContain('flex-col');
    const dot = chip.querySelector('[data-testid="chip-dot"]') as HTMLElement;
    expect(dot.style.background.toLowerCase()).toMatch(/#ea580c|rgb\(234, 88, 12\)/);
  });

  it('submitted or done items are marked', () => {
    renderIn('en', <CalendarView dashboard={d} now={NOW} />);
    expect(screen.getByRole('link', { name: /Quiz 6/ }).getAttribute('data-done')).toBe('true');
  });

  it('week/month toggle and prev/next/today buttons', () => {
    renderIn('en', <CalendarView dashboard={d} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Nov 8 – Nov 14');
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Nov 1 – Nov 7');
    fireEvent.click(screen.getByRole('button', { name: 'Month' }));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('November 2026');
    expect(screen.getAllByRole('gridcell')).toHaveLength(42);
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('October 2026');
  });

  it('day with more than 3 items shows +N in month view', () => {
    renderIn('en', <CalendarView dashboard={d} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Month' }));
    const cell = screen.getByRole('gridcell', { name: 'Nov 20' });
    expect(within(cell).getAllByRole('link')).toHaveLength(3);
    expect(within(cell).getByText('+2 more')).toBeTruthy();
    // "+2 more" opens that day's week, where every item is listed.
    fireEvent.click(within(cell).getByRole('button', { name: '+2 more' }));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Nov 15 – Nov 21');
    expect(within(screen.getByRole('gridcell', { name: 'Nov 20' })).getAllByRole('link')).toHaveLength(5);
  });

  it('english labels', () => {
    renderIn('en', <CalendarView dashboard={d} now={NOW} />);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Nov 1 – Nov 7');
    fireEvent.click(screen.getByRole('button', { name: 'Month' }));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('November 2026');
  });
});

describe('CalendarView 1.5.0: past work', () => {
  it('shows a done item 5 weeks ago muted and an overdue one urgent', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { CalendarView } = await import('../../src/ui/views/CalendarView');
    const { NOW: now, course: mkCourse, item: mkItem, dash: mkDash } = await import('./fixtures');
    const when = new Date(now.getTime() - 35 * 86_400_000);
    const d = mkDash({
      courses: [mkCourse('brightspace:1', 'CS 18000')],
      items: [
        mkItem('brightspace:a', 'brightspace:1', 'Done long ago', when.toISOString(), { submitted: true }),
        mkItem('brightspace:b', 'brightspace:1', 'Missed long ago', when.toISOString()),
      ],
    });
    render(<CalendarView dashboard={d} now={now} />);
    for (let i = 0; i < 5; i++) screen.getByRole('button', { name: 'Previous week' }).click();
    const chip = (t: string) => screen.getByText(t).closest('a')!;
    await screen.findByText('Done long ago');
    expect(chip('Done long ago').getAttribute('data-done')).toBe('true');
    expect(chip('Missed long ago').getAttribute('data-overdue')).toBe('true');
    expect(chip('Done long ago').getAttribute('data-overdue')).toBe('false');
  });
});

describe('CalendarView: class meetings (issue #29)', () => {
  const lec = { id: 'brightspace:event:9', courseId: 'b:1', title: 'Lec21', startAt: '2026-11-05T09:30:00-05:00', endAt: '2026-11-05T10:20:00-05:00', url: 'https://purdue.brightspace.com/d2l/le/calendar/1' };
  const withLec = dash({ ...d, meetings: [lec] });

  it('class blocks sit in the grid at their time with the course code and title', () => {
    renderIn('en', <CalendarView dashboard={withLec} now={NOW} />);
    const grid = screen.getByRole('row', { name: 'Classes' });
    const block = within(grid).getByText('CS 18000 · Lec21').closest('[data-kind="meeting"]') as HTMLElement;
    expect(block.getAttribute('title')).toBe('CS 18000 · Lec21 · 9:30–10:20 AM');
    // The grid starts at 8 AM, one pixel per minute: 9:30 is 90 px down, 50 px tall.
    expect(block.style.top).toBe('90px');
    expect(block.style.height).toBe('50px');
    expect(block.closest('[aria-label="Nov 5 classes"]')).toBeTruthy();
  });

  it('a week without meetings has no grid', () => {
    renderIn('en', <CalendarView dashboard={d} now={NOW} />);
    expect(screen.queryByRole('row', { name: 'Classes' })).toBeNull();
    expect(screen.getByRole('row', { name: 'Due' })).toBeTruthy();
  });

  it("today's column has a current-time line when the grid covers now", () => {
    renderIn('en', <CalendarView dashboard={withLec} now={NOW} />);
    const today = screen.getByLabelText('Nov 4 classes');
    const line = within(today).getByTestId('now-line');
    // NOW is noon: 4 hours after the grid's 8 AM start.
    expect(line.style.top).toBe('240px');
    expect(within(screen.getByLabelText('Nov 5 classes')).queryByTestId('now-line')).toBeNull();
  });

  it('the month view shows no meetings', () => {
    renderIn('en', <CalendarView dashboard={withLec} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Month' }));
    expect(screen.queryByText(/Lec21/)).toBeNull();
  });

  it('To-do and the course cards never show meetings', () => {
    renderIn('en', <TodoView dashboard={withLec} now={NOW} />);
    expect(screen.queryByText(/Lec21/)).toBeNull();
    renderIn('en', <CoursesView dashboard={withLec} now={NOW} />);
    expect(screen.queryByText(/Lec21/)).toBeNull();
  });
});

describe('CalendarView: class schedule meetings', () => {
  it('shows the room and, without a page to open, is not a link', () => {
    const lab = { id: 'schedule:1:x', courseId: '', title: 'EAPS 10000 Lab', startAt: '2026-11-05T13:30:00-05:00', endAt: '2026-11-05T15:20:00-05:00', url: '', location: 'HAMP 2201' };
    renderIn('en', <CalendarView dashboard={dash({ ...d, meetings: [lab] })} now={NOW} />);
    const grid = screen.getByRole('row', { name: 'Classes' });
    const block = within(grid).getByText('EAPS 10000 Lab').closest('[data-kind="meeting"]')!;
    expect(block.tagName).toBe('SPAN');
    expect(block.getAttribute('title')).toBe('EAPS 10000 Lab · 1:30–3:20 PM · HAMP 2201');
    expect(within(block as HTMLElement).getByText('HAMP 2201')).toBeTruthy();
  });
});

describe('CalendarView: one course\'s work at a time', () => {
  const lec = { id: 'brightspace:event:9', courseId: 'b:1', title: 'Lec21', startAt: '2026-11-05T09:30:00-05:00', endAt: '2026-11-05T10:20:00-05:00', url: 'https://purdue.brightspace.com/d2l/le/calendar/1' };
  const busy = dash({
    courses: [cs, ma],
    items: [item('p3', 'b:1', 'Project 3', '2026-11-04T23:59:00-05:00'), ...[1, 2, 3].map((n) => item(`w${n}`, 'b:2', `Work ${n}`, `2026-11-05T1${n}:00:00-05:00`))],
    meetings: [lec],
  });
  const dueRow = () => screen.getByRole('row', { name: 'Due' });
  const bar = () => screen.getByRole('group', { name: 'Courses this week' });

  it('with classes in the grid, the Due row still shows every course\'s work, each card naming its course', () => {
    renderIn('en', <CalendarView dashboard={busy} now={NOW} />);
    const thu = within(dueRow()).getByRole('gridcell', { name: 'Nov 5' });
    expect(within(thu).getAllByText(/^Work \d$/)).toHaveLength(3);
    expect(within(thu).getAllByTestId('chip-course').map((x) => x.textContent)).toEqual(['MA 26100', 'MA 26100', 'MA 26100']);
    expect(within(dueRow()).getByText('Project 3')).toBeTruthy();
    expect(within(dueRow()).queryAllByTestId('due-dot')).toHaveLength(0);
  });

  it('every hour of the class grid is labeled, the first one included', () => {
    renderIn('en', <CalendarView dashboard={busy} now={NOW} />);
    const axis = within(screen.getByRole('row', { name: 'Classes' })).getByText('8 AM');
    expect(axis).toBeTruthy();
  });

  it('the course bar lists the week\'s courses with what is due; choosing one shows its work, one course at a time', () => {
    renderIn('en', <CalendarView dashboard={busy} now={NOW} />);
    const maBtn = within(bar()).getByRole('button', { name: /MA 26100/ });
    const csBtn = within(bar()).getByRole('button', { name: /CS 18000/ });
    expect(maBtn.textContent).toContain('3');
    fireEvent.click(maBtn);
    expect(maBtn.getAttribute('aria-pressed')).toBe('true');
    expect(within(dueRow()).getAllByText(/^Work \d$/)).toHaveLength(3);
    expect(within(dueRow()).queryByText('Project 3')).toBeNull();
    // The other courses' work steps back to a dot, named on hover.
    expect(within(dueRow()).getAllByTestId('due-dot').map((x) => x.getAttribute('title'))).toEqual(['CS 18000 · Project 3']);
    // The open course is already named in the bar: its cards show only the time.
    expect(within(dueRow()).queryAllByTestId('chip-course')).toHaveLength(0);
    fireEvent.click(csBtn);
    expect(maBtn.getAttribute('aria-pressed')).toBe('false');
    expect(within(dueRow()).queryByText(/^Work \d$/)).toBeNull();
    expect(within(dueRow()).getByText('Project 3')).toBeTruthy();
    // Choosing the open course again shows every course's work again.
    fireEvent.click(csBtn);
    expect(within(dueRow()).getByText('Project 3')).toBeTruthy();
    expect(within(dueRow()).getAllByText(/^Work \d$/)).toHaveLength(3);
  });

  it('clicking a class block opens that course\'s work, and the open course links to its course page', () => {
    renderIn('en', <CalendarView dashboard={busy} now={NOW} />);
    const block = within(screen.getByRole('row', { name: 'Classes' })).getByRole('button', { name: /CS 18000 · Lec21/ });
    fireEvent.click(block);
    expect(block.getAttribute('aria-pressed')).toBe('true');
    expect(within(dueRow()).getByText('Project 3')).toBeTruthy();
    expect((screen.getByRole('link', { name: 'Open CS 18000' }) as HTMLAnchorElement).href).toBe(cs.url);
  });

  it('a week without classes keeps showing all the work, with no course bar', () => {
    renderIn('en', <CalendarView dashboard={dash({ ...busy, meetings: [] })} now={NOW} />);
    expect(within(dueRow()).getAllByText(/^Work \d$/)).toHaveLength(3);
    expect(screen.queryByRole('group', { name: 'Courses this week' })).toBeNull();
  });
});
