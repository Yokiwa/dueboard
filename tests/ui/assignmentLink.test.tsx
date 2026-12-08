import { fireEvent, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AssignmentLink } from '../../src/ui/components/AssignmentLink';
import { item } from './fixtures';
import { renderIn } from './render';

vi.mock('../../src/ui/messaging', () => ({ sendToBackground: async () => false }));

it('keeps the manual assignment link inside the open course dialog', async () => {
  const url = 'https://purdue.brightspace.com/d2l/le/content/42/viewContent/15/View';
  const homework = item('i1', 'b:42', 'Chapter 6 Homework', null, { url, sourceKeys: ['brightspace:topic:15'] });
  renderIn('en', <dialog open aria-label="Course">
    <AssignmentLink item={homework}>{homework.title}</AssignmentLink>
  </dialog>);

  const dialog = within(screen.getByRole('dialog', { name: 'Course' }));
  fireEvent.click(dialog.getByRole('link', { name: homework.title }));
  const fallback = await dialog.findByRole('link', { name: 'Open manually' });
  expect(fallback.getAttribute('href')).toBe(url);
});
