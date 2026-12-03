import { render, screen } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DemoApp } from '../../src/site/demo/DemoApp';
import { resetDemoStore } from '../../src/site/demo/demoStore';

vi.mock('../../src/ui/components/WeekLoad', () => ({
  WeekLoad: () => {
    throw new Error('boom');
  },
}));

it('falls back to a screenshot when a dashboard component throws', async () => {
  fakeBrowser.reset();
  await resetDemoStore(new Date());
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<DemoApp variant="hero" theme="morning-dew" onThemeChange={() => {}} />);
  const img = await screen.findByRole('img', { name: /DueBoard dashboard/ });
  expect(img.getAttribute('src')).toMatch(/demo-fallback\.png$/);
});
