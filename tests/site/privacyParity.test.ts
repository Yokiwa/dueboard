import { readFileSync } from 'node:fs';

// The store listings link to privacy.html: the new page may look different, but must say exactly the same.
const mainText = (path: string) => {
  const d = new DOMParser().parseFromString(readFileSync(path, 'utf8'), 'text/html');
  return (d.querySelector('main')?.textContent ?? '').replace(/\s+/g, ' ').trim();
};

it('the privacy policy says word for word what the old page said', () => {
  expect(mainText('src/site/privacy.html')).toBe(mainText('docs/privacy.html'));
});
