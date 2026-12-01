import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAssignmentLauncher } from '../../src/background/assignmentLauncher';
import { assignmentButton, pearsonHomework } from '../../src/background/assignmentControls';
import type { Item } from '../../src/core/types';

const topic = 'https://purdue.brightspace.com/d2l/le/content/42/viewContent/15/View';
const gateway = 'https://socket.pearsoned.com/uiservice/opener';
const consoleUrl = 'https://console.pearson.com/courses/1/dashboard';
const mylab = 'https://mylab.pearson.com/Student/DoAssignments.aspx?view=all';
const wiley = 'https://education.wiley.com/was/ui/v2/lti-tool-launcher/index.html';
const sender = (id: number, url: string) => ({ tab: { id }, url });
const item = {
  id: 'brightspace:topic:15', title: 'PHYS HW15', courseId: 'brightspace:42', type: 'assignment',
  dueAt: null, url: topic, sources: ['brightspace'], sourceKeys: ['brightspace:topic:15'],
  submitted: false, doneByUser: false,
} satisfies Item;

function launcher() {
  vi.useFakeTimers();
  const navigate = vi.fn();
  return {
    navigate,
    ...createAssignmentLauncher({ createTab: async () => 1, navigate, keepAlive: vi.fn() }),
  };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('opening homework from the dashboard', () => {
  it('carries the exact Pearson homework id through the course launch and two popup tabs', async () => {
    const { open, next, navigate, inherit } = launcher();
    await expect(open({ ...item, title: 'Lesson 29', sources: ['pearson'], sourceKeys: ['pearson:729259669'] })).resolves.toBe(true);
    expect(navigate).toHaveBeenCalledWith(1, topic);
    expect(next(sender(99, gateway), true)).toBeUndefined();
    expect(next(sender(1, gateway), true)?.step).toBe('pearson-gateway');
    inherit(2, 1);
    expect(next(sender(2, consoleUrl), true)?.step).toBe('pearson-assignments');
    inherit(3, 2);
    expect(next(sender(3, mylab), true)).toEqual({ step: 'pearson-homework', pearsonId: '729259669' });
    expect(next(sender(3, mylab), true)).toBeUndefined();
  });

  it('allows one Open Assignment in a Wiley frame after entering the original Brightspace topic', async () => {
    const { open, next, navigate } = launcher();
    await open(item);
    expect(navigate).toHaveBeenCalledWith(1, topic);
    expect(next(sender(1, 'https://purdue.brightspace.com/d2l/le/content/42/viewContent/16/View'), true)).toBeUndefined();
    expect(next(sender(1, wiley), true)?.step).toBe('open-assignment');
    expect(next(sender(1, topic), true)).toBeUndefined();
  });

  it('expires pending launches and leaves tests and direct links manual', async () => {
    const { open, next } = launcher();
    await expect(open({ ...item, title: 'Timed test' })).resolves.toBe(false);
    await expect(open({ ...item, url: 'https://www.gradescope.com/courses/42/assignments/15' })).resolves.toBe(false);
    await open(item);
    vi.advanceTimersByTime(75_000);
    expect(next(sender(1, wiley), true)).toBeUndefined();
  });

  it('continues in the same tab when the vendor script has a blocked popup', async () => {
    const { open, next, navigate, openBlockedPopup } = launcher();
    await open(item);
    expect(next(sender(1, wiley), true)?.step).toBe('open-assignment');
    await openBlockedPopup(sender(1, wiley), 'open-assignment', 'https://unknown.example/assignment');
    expect(navigate).toHaveBeenCalledTimes(1);
    await openBlockedPopup(sender(1, wiley), 'open-assignment', 'https://education.wiley.com/was/homework/15');
    expect(navigate).toHaveBeenLastCalledWith(1, 'https://education.wiley.com/was/homework/15');
  });
});

describe('supported homework controls', () => {
  it('accepts only the requested homework action in a MyLab assignment row', () => {
    document.body.innerHTML = `<table class="assignement-list-table"><tr>
      <th scope="row"><i title="Homework"></i><a href="javascript:doHomework(15, false, true)">Lesson 15</a></th>
      <td><a href="javascript:doHomework(17)">see score</a></td></tr>
      <tr><th scope="row"><i title="Test"></i><a href="javascript:doHomework(16)">Test 16</a></th></tr></table>`;
    expect(pearsonHomework(document, '15')?.textContent).toBe('Lesson 15');
    expect(pearsonHomework(document, '16')).toBeUndefined();
    expect(pearsonHomework(document, '17')).toBeUndefined();
  });

  it('uses the unique Open Assignment control and leaves other candidate actions alone', () => {
    document.body.innerHTML = '<button>Start Attempt</button><button aria-label="Opens in a new window">Open Assignment</button>';
    expect(assignmentButton(document, new URL(wiley))?.textContent).toBe('Open Assignment');
    expect(assignmentButton(document, new URL(topic))).toBeUndefined();
    document.body.insertAdjacentHTML('afterbegin', '<h2>Assignment Launch</h2>');
    expect(assignmentButton(document, new URL(topic))?.textContent).toBe('Open Assignment');
    document.body.insertAdjacentHTML('beforeend', '<button>Open Assignment</button>');
    expect(assignmentButton(document, new URL(topic))).toBeUndefined();
  });
});
