import { afterEach, describe, expect, it, vi } from 'vitest';
import { assignmentButton, pearsonHomework, pearsonHomeworkAccess } from '../../src/background/assignmentControls';
import { connectAssignmentLink, directLaunchControl, exactAssignmentLink, recognizesAssignment } from '../../src/visits/frame/assignment';
import { assignmentLaunch } from '../../src/core/assignmentLaunch';
import { checkPearsonAccess, resolveAssignmentTab } from '../../src/background/assignmentResolution';
import { parsePearson } from '../../src/connectors/pearson/parse';
import { tocItems } from '../../src/connectors/brightspace/map';

const topic = 'https://purdue.brightspace.com/d2l/le/content/42/viewContent/15/View';
const wiley = 'https://education.wiley.com/was/ui/v2/lti-tool-launcher/index.html';

afterEach(() => { document.body.innerHTML = ''; });

describe('assignment tab handoff', () => {
  const homework = { url: topic, title: 'Chapter 6 Homework', type: 'assignment' as const, sourceKeys: ['brightspace:topic:15'] };
  const launch = assignmentLaunch(homework)!;

  it('skips the hidden frame for known Achieve homework but still excludes assessments', async () => {
    const read = vi.fn(async () => ({ status: 'none' as const }));
    const achieve = assignmentLaunch({ ...homework, nativeLaunch: true })!;
    await expect(resolveAssignmentTab(achieve, read)).resolves.toBe(topic);
    expect(read).not.toHaveBeenCalled();
    expect(assignmentLaunch({ ...homework, nativeLaunch: true, title: 'Chapter 6 Quiz' })).toBeUndefined();
  });

  it('opens the original Brightspace topic when the frame cannot resolve an Achieve destination', async () => {
    await expect(resolveAssignmentTab(launch, async () => ({ status: 'none' }))).resolves.toBe(topic);
    await expect(resolveAssignmentTab(launch, async () => { throw new Error('frame unavailable'); })).resolves.toBe(topic);
  });

  it('keeps verified publisher destinations and honours a closed assignment', async () => {
    const assignmentUrl = 'https://education.wiley.com/was/hw15';
    await expect(resolveAssignmentTab(launch, async () => ({ status: 'assignment', assignmentUrl }))).resolves.toBe(assignmentUrl);
    await expect(resolveAssignmentTab(launch, async () => ({ status: 'assignment_closed' }))).resolves.toBe('closed');
  });

  it('does not fall back to an unverified Pearson destination', async () => {
    const pearson = assignmentLaunch({ ...homework, sourceKeys: ['pearson:15'] })!;
    await expect(resolveAssignmentTab(pearson, async () => ({ status: 'blocked' }))).resolves.toBe(false);
  });
});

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


describe('publisher assignment launch regressions', () => {
  it('finds exact Achieve and ALEKS assignments in a list without a main landmark', () => {
    for (const [url, title, prefix] of [
      ['https://achieve.macmillanlearning.com/course/42', 'Chapter 6 Homework', 'Achieve'],
      ['https://www.aleks.com/course/42', 'Chemical Bonding', 'ALEKS'],
    ]) {
      document.body.innerHTML = '<div><a href="' + new URL('/assignments/6', url) + '">' + title + '</a></div>';
      expect(exactAssignmentLink(document, new URL(url!), prefix + ': ' + title)?.pathname).toBe('/assignments/6');
    }
  });

  it('does not confirm a hidden heading or a launch page that repeats the assignment name', () => {
    const url = new URL('https://connect.mheducation.com/assignment/42');
    document.body.innerHTML = '<h1 hidden>Cell Biology Homework</h1>';
    expect(recognizesAssignment(document, url, { title: 'Cell Biology Homework' })).toBe(false);
    document.body.innerHTML = '<h1>Cell Biology Homework</h1><h2>Assignment Launch</h2><button>Open Assignment</button>';
    expect(recognizesAssignment(document, url, { title: 'Cell Biology Homework' })).toBe(false);
  });
});


it('hands a plain Wiley Open Assignment link directly to the final tab', () => {
  document.body.innerHTML = '<a href="https://education.wiley.com/was/assignment/15" target="_blank">Open Assignment</a>';
  const control = assignmentButton(document, new URL(wiley));
  expect(directLaunchControl(control, new URL(wiley))?.pathname).toBe('/was/assignment/15');
  control?.setAttribute('onclick', 'return false');
  expect(directLaunchControl(control, new URL(wiley))).toBeUndefined();
});

it('recognizes the documented Connect Continue link to the exact assignment', () => {
  const url = new URL('https://connect.mheducation.com/assignment/42');
  document.body.innerHTML = '<h1>Cell Biology Homework</h1><a href="https://connect.mheducation.com/assignments/42">Continue</a>';
  const target = connectAssignmentLink(document, url, 'Cell Biology Homework');
  expect(target?.pathname).toBe('/assignments/42');
  expect(connectAssignmentLink(document, url, 'Different Homework')).toBeUndefined();
  document.body.innerHTML = '<h1>Cell Biology Homework</h1><button>Continue</button>';
  expect(connectAssignmentLink(document, url, 'Cell Biology Homework')).toBeUndefined();
});
