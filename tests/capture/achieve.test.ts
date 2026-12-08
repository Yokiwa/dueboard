import { describe, expect, it } from 'vitest';
import { achievedItem, completedAchieveTitle } from '../../src/capture/achieve';
import { foldAnswer, itemState } from '../../src/core/completion';
import type { RawItem, CompletionRecord } from '../../src/core/types';

const title = 'HW 4 – Chemical Bonding';
const url = 'https://assessments.macmillanlearning.com/student/homework/42';
const topic: RawItem = {
  source: 'brightspace', sourceCourseId: '1', sourceItemId: 'topic:2', title,
  type: 'assignment', submitted: false, dueAt: null, url: 'https://example.test', nativeLaunch: true,
};

describe('Achieve completion', () => {
  it('requires a finalization banner and all questions completed', () => {
    const doc = new DOMParser().parseFromString(`<h2>${title}</h2>
      <div aria-label="You've completed 4 out of 5 questions"></div>
      <div role="alert">This assignment is now closed and any work you submitted previously has been recorded.</div>`, 'text/html');
    expect(completedAchieveTitle(doc)).toBeNull();
    doc.querySelector('[aria-label]')!.setAttribute('aria-label', "You've completed 5 out of 5 questions");
    expect(completedAchieveTitle(doc)).toBe(title);
    doc.querySelector('[role=alert]')!.remove();
    expect(completedAchieveTitle(doc)).toBeNull();
  });

  it('accepts a single matching Achieve topic from the homework frame', () => {
    expect(achievedItem(title, url, [topic])).toBe(topic);
    expect(achievedItem(title, url, [topic, { ...topic, sourceItemId: 'topic:3' }])).toBeUndefined();
    expect(achievedItem(title, url, [{ ...topic, nativeLaunch: undefined }])).toBeUndefined();
    expect(achievedItem(title, 'https://example.test/student/homework/42', [topic])).toBeUndefined();
  });

  it('keeps the confirmed completion when a grade sync reports partial credit', () => {
    const now = new Date('2026-11-12T00:00:00Z');
    const previous: CompletionRecord = { state: 'done', by: 'submitted', checkedAt: now.toISOString(), achieveConfirmed: true };
    const score = { text: '8/10', earned: 8, possible: 10, from: 'Brightspace' };
    const answer = { state: 'done', by: 'score', source: 'Brightspace', score } as const;
    const next = foldAnswer(previous, answer, now)!;
    expect(itemState(['topic'], { topic: next }, { done: {}, notDone: {} }, { requireFullCredit: true })).toMatchObject({ done: true, score });
    expect(itemState(['topic'], { topic: next }, { done: {}, notDone: { topic: true } }, { requireFullCredit: true }).done).toBe(false);
  });
});
