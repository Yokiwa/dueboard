import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { AppearancePicker, type Appearance } from '../../src/ui/components/AppearancePicker';

const ALL = ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'] as Appearance['automaticThemes'];
const NOW = new Date(2026, 11, 10, 13);
const start: Appearance = { layout: 'workspace', theme: 'automatic', automaticThemes: ALL };

function setup(value: Appearance = start, onChange = vi.fn().mockResolvedValue(undefined)) {
  const view = render(<AppearancePicker value={value} now={NOW} onChange={onChange} />);
  return { ...view, onChange };
}
const radio = (name: string | RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement;
const tileOf = (name: string | RegExp) => radio(name).closest('label')!;

describe('AppearancePicker', () => {
  it('offers two layouts and five palettes as radio groups', () => {
    setup();
    expect(within(screen.getByRole('radiogroup', { name: 'Layout' })).getAllByRole('radio')).toHaveLength(2);
    expect(within(screen.getByRole('radiogroup', { name: 'Layout' })).getByRole('radio', { name: /Workspace/ })).toBeTruthy();
    expect(within(screen.getByRole('radiogroup', { name: 'Layout' })).getByRole('radio', { name: /Bento/ })).toBeTruthy();
    expect(within(screen.getByRole('radiogroup', { name: 'Palette' })).getAllByRole('radio')).toHaveLength(5);
    expect(radio(/Workspace/).checked).toBe(true);
    expect(radio(/^Automatic/).checked).toBe(true);
  });

  it('choosing applies at once and saves', () => {
    const { onChange } = setup();
    fireEvent.click(radio(/Bento/));
    expect(onChange).toHaveBeenCalledWith({ layout: 'bento' });
    expect(radio(/Bento/).checked).toBe(true);
    fireEvent.click(radio(/^Nightowl/));
    expect(onChange).toHaveBeenCalledWith({ theme: 'nightowl' });
    expect(radio(/^Nightowl/).checked).toBe(true);
  });

  it('sketches use the real palette and the chosen layout', () => {
    setup();
    for (const r of within(screen.getByRole('radiogroup', { name: 'Palette' })).getAllByRole('radio')) {
      expect(r.closest('label')!.querySelector('[data-sketch="workspace"]')).toBeTruthy();
    }
    expect(tileOf(/^Nightowl/).querySelector('.layout-sketch')!.getAttribute('data-theme')).toBe('nightowl');
    // Layout tiles draw the palette showing now: Automatic at 13:00 is Noon Cafe.
    expect(tileOf(/Bento/).querySelector('.layout-sketch')!.getAttribute('data-theme')).toBe('noon-cafe');
    expect(tileOf(/Bento/).querySelector('.layout-sketch')!.getAttribute('data-sketch')).toBe('bento');
    fireEvent.click(radio(/Bento/));
    expect(tileOf(/^Nightowl/).querySelector('.layout-sketch')!.getAttribute('data-sketch')).toBe('bento');
  });

  it('Automatic shows a slice per ticked palette', () => {
    const { rerender, onChange } = setup();
    expect(tileOf(/^Automatic/).querySelectorAll('.layout-sketch')).toHaveLength(4);
    rerender(<AppearancePicker value={{ ...start, automaticThemes: ['noon-cafe', 'nightowl'] }} now={NOW} onChange={onChange} />);
    const slices = [...tileOf(/^Automatic/).querySelectorAll('.layout-sketch')];
    expect(slices.map((s) => s.getAttribute('data-theme'))).toEqual(['noon-cafe', 'nightowl']);
  });

  it("Automatic's palettes are ticked in a group shown only while Automatic is chosen", () => {
    const { onChange } = setup();
    const group = screen.getByRole('group', { name: 'Automatic uses' });
    const boxes = within(group).getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([true, true, true, true]);
    fireEvent.click(within(group).getByRole('checkbox', { name: 'Noon Cafe' }));
    expect(onChange).toHaveBeenCalledWith({ automaticThemes: ['morning-dew', 'dusk-lullaby', 'nightowl'] });
    expect((within(group).getByRole('checkbox', { name: 'Noon Cafe' }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(radio(/^Nightowl/));
    expect(screen.queryByRole('group', { name: 'Automatic uses' })).toBeNull();
  });

  it('can leave out the Automatic list', () => {
    render(<AppearancePicker value={start} now={NOW} onChange={vi.fn().mockResolvedValue(undefined)} automatic={false} />);
    expect(screen.queryByRole('group', { name: 'Automatic uses' })).toBeNull();
  });

  it('the last ticked palette cannot be unticked', () => {
    setup({ ...start, automaticThemes: ['nightowl'] });
    const last = within(screen.getByRole('group', { name: 'Automatic uses' })).getByRole('checkbox', { name: 'Nightowl' }) as HTMLInputElement;
    expect(last.checked).toBe(true);
    expect(last.disabled).toBe(true);
  });

  it('a failed save keeps the choice and says so', async () => {
    const onChange = vi.fn().mockRejectedValueOnce(new Error('QUOTA_BYTES quota exceeded')).mockResolvedValue(undefined);
    setup(start, onChange);
    fireEvent.click(radio(/Bento/));
    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't save. This applies until you reload.");
    expect(radio(/Bento/).checked).toBe(true);
    fireEvent.click(radio(/^Nightowl/));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
