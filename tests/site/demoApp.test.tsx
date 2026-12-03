import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { loadStore } from '../../src/storage/store';
import { DemoApp } from '../../src/site/demo/DemoApp';
import { resetDemoStore } from '../../src/site/demo/demoStore';

const STORE_URL = 'https://chromewebstore.google.com/detail/lbmhglpjaedaijknkngdpoacagdgmoji';
const show = (variant: 'hero' | 'section' | 'full', onThemeChange = vi.fn()) =>
  render(<DemoApp variant={variant} theme="morning-dew" onThemeChange={onThemeChange} />);

describe('the live demo', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    await resetDemoStore(new Date());
  });

  it('shows the sample next deadline', async () => {
    show('hero');
    expect(await screen.findByText(/Project 3: Bank Simulator/)).toBeTruthy();
  });

  it('the hero shows only the at-a-glance row, without tabs or the install bar', async () => {
    show('hero');
    await screen.findByText(/Project 3: Bank Simulator/);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByText(/Sample data/)).toBeNull();
  });

  it('switches to To-do and shows Overdue', async () => {
    show('section');
    fireEvent.click(await screen.findByRole('tab', { name: /To-do/ }));
    expect(await screen.findByText('Overdue')).toBeTruthy();
  });

  it('switches to the calendar', async () => {
    show('section');
    fireEvent.click(await screen.findByRole('tab', { name: /Calendar/ }));
    await waitFor(() => expect(screen.getByRole('tab', { name: /Calendar/ }).getAttribute('aria-selected')).toBe('true'));
  });

  it('marking the next deadline done moves on to the next one', async () => {
    show('hero');
    fireEvent.click(await screen.findByRole('button', { name: 'Mark done: Project 3: Bank Simulator' }));
    await waitFor(async () => expect(Object.keys((await loadStore()).userState.done)).toContain('gradescope:p3'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark done: Project 3: Bank Simulator' })).toBeNull());
  });

  it('links to assignments do not navigate and explain why', async () => {
    show('section');
    const link = (await screen.findAllByRole('link', { name: /Project 3: Bank Simulator/ }))[0]!;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    act(() => void link.dispatchEvent(click));
    expect(click.defaultPrevented).toBe(true);
    expect(await screen.findByText('In the extension, this opens the real assignment.')).toBeTruthy();
  });

  it('shows the install bar with the store link, which is not intercepted', async () => {
    show('section');
    const bar = (await screen.findByText(/Sample data/)).closest('.demo-bar') as HTMLElement;
    const add = within(bar).getByRole('link', { name: /Add to Chrome/ });
    expect(add.getAttribute('href')).toBe(STORE_URL);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    add.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
  });

  it('the full demo has a theme switcher that reports the choice', async () => {
    const onThemeChange = vi.fn();
    show('full', onThemeChange);
    fireEvent.click(await screen.findByRole('button', { name: /theme/i }));
    expect(onThemeChange).toHaveBeenCalled();
  });

  it('applies the theme it is given', async () => {
    const { container } = render(<DemoApp variant="hero" theme="nightowl" onThemeChange={() => {}} />);
    await screen.findByText(/Project 3: Bank Simulator/);
    expect(container.querySelector('.demo-root')?.getAttribute('data-theme')).toBe('nightowl');
  });

  it('never calls the extension', async () => {
    const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage');
    show('section');
    await screen.findAllByText(/Project 3: Bank Simulator/);
    fireEvent.click(screen.getByRole('tab', { name: /To-do/ }));
    await screen.findByText('Overdue');
    expect(send).not.toHaveBeenCalled();
  });
});
