import { afterEach, describe, expect, it } from 'vitest';
import { assignmentButton, pearsonHomework, pearsonHomeworkAccess } from '../../src/background/assignmentControls';
import { recognizesAssignment } from '../../src/visits/frame/assignment';

const topic = 'https://purdue.brightspace.com/d2l/le/content/42/viewContent/15/View';
const wiley = 'https://education.wiley.com/was/ui/v2/lti-tool-launcher/index.html';

afterEach(() => { document.body.innerHTML = ''; });

describe('supported homework controls', () => {
  it('verifies exact assignment pages and rejects assignment lists, launchers and other homework', () => {
    document.body.innerHTML = '<h1>PHYS HW15</h1>';
    expect(recognizesAssignment(document, new URL('https://education.wiley.com/was/hw15'), { title: 'PHYS HW15' })).toBe(true);
    expect(recognizesAssignment(document, new URL(wiley), { title: 'PHYS HW15' })).toBe(false);
    expect(recognizesAssignment(document, new URL('https://education.wiley.com/was/hw14'), { title: 'PHYS HW14' })).toBe(false);
  });

  it('distinguishes a clickable past-due Pearson row from a closed one and a missing row', () => {
    document.body.innerHTML = `<table class="assignement-list-table">
      <tr><td><div class="past due">11/12/26</div></td>
        <th scope="row"><a href="javascript:doHomework(15, false, true)">Lesson 15</a></th>
        <td><div id="H_15_IVF_2_False"></div></td></tr>
      <tr><td><div class="past due">11/10/26</div></td>
        <th scope="row"><a class="plainlink">Lesson 14</a></th>
        <td><div id="H_14_IVF_2_False"></div></td></tr></table>`;
    expect(pearsonHomeworkAccess(document, '15')).toBe('available');
    expect(pearsonHomeworkAccess(document, '14')).toBe('closed');
    expect(pearsonHomeworkAccess(document, '16')).toBeUndefined();
  });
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
