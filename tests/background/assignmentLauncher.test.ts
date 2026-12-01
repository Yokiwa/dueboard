import { afterEach, describe, expect, it } from 'vitest';
import { assignmentButton, pearsonHomework, pearsonHomeworkAccess } from '../../src/background/assignmentControls';
import { exactAssignmentLink, recognizesAssignment } from '../../src/visits/frame/assignment';
import { assignmentLaunch } from '../../src/core/assignmentLaunch';
import { checkPearsonAccess } from '../../src/background/assignmentResolution';
import { parsePearson } from '../../src/connectors/pearson/parse';
import { tocItems } from '../../src/connectors/brightspace/map';

const topic = 'https://purdue.brightspace.com/d2l/le/content/42/viewContent/15/View';
const wiley = 'https://education.wiley.com/was/ui/v2/lti-tool-launcher/index.html';

afterEach(() => { document.body.innerHTML = ''; });

describe('supported homework controls', () => {
  it('accepts an exact Brightspace launch and preserves the topic as fallback', () => {
    const raw = 'https://purdue.brightspace.com/d2l/common/dialogs/quickLink/quickLink.d2l?type=lti&rcode=abc';
    const item = { url: topic, launchUrl: raw, title: 'PHYS HW15', type: 'assignment' as const, sourceKeys: ['brightspace:topic:15'] };
    expect(assignmentLaunch(item)).toMatchObject({ url: topic, fastUrl: raw });
    expect(assignmentLaunch({ ...item, launchUrl: 'https://external.example/d2l/lti/launch' })?.fastUrl).toBeUndefined();
  });

  it('verifies the exact row from a warm MyLab response and falls through when the assignment is absent', async () => {
    const html = `<table class="assignement-list-table"><tr><td><div>12/31/26</div></td>
      <th scope="row"><a href="javascript:doHomework(15, false, true)">Lesson 15</a></th></tr></table>`;
    const fetchPage: typeof fetch = async () => new Response(html);
    const parse = async (body: string) => parsePearson(body);
    await expect(checkPearsonAccess('15', parse, fetchPage)).resolves.toBe('available');
    await expect(checkPearsonAccess('16', parse, fetchPage)).resolves.toBeUndefined();
  });

  it('handles a Norton sociology chapter from an exact title or a unique assignment link', () => {
    const url = new URL('https://digital.wwnorton.com/sociology');
    document.body.innerHTML = '<main><a href="https://digital.wwnorton.com/activity/4">Chapter 4: Socialization</a></main>';
    expect(exactAssignmentLink(document, url, 'InQuizitive: Chapter 4: Socialization')?.pathname).toBe('/activity/4');
    document.querySelector('main')!.insertAdjacentHTML('beforeend', '<a href="https://digital.wwnorton.com/activity/5">Chapter 4: Socialization</a>');
    expect(exactAssignmentLink(document, url, 'InQuizitive: Chapter 4: Socialization')).toBeUndefined();
    document.body.innerHTML = '<main><h1>Chapter 4: Socialization</h1></main>';
    expect(recognizesAssignment(document, new URL('https://digital.wwnorton.com/activity/4'), { title: 'InQuizitive: Chapter 4: Socialization' })).toBe(true);
  });

  it('discovers chapter assignments in an InQuizitive module while ignoring its home link', () => {
    const Url = '/d2l/common/dialogs/quickLink/quickLink.d2l?type=lti&rcode=soc';
    const items = tocItems({ Modules: [{ Title: 'InQuizitive', Modules: [], Topics: [
      { TopicId: 1, Title: 'Chapter 4: Socialization', Url },
      { TopicId: 2, Title: 'InQuizitive Home', Url },
    ] }] }, '42', 'https://purdue.brightspace.com');
    expect(items.map((item) => item.sourceItemId)).toEqual(['topic:1']);
  });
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
