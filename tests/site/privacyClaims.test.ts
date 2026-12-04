import { readFileSync, readdirSync } from 'node:fs';

// Since feedback, DueBoard sends a report when the student clicks Send. No page may still promise it sends nothing.
const OLD_CLAIMS = [/sends nothing to its author/i, /Nothing is uploaded/i, /Never uploads/i, /does not collect, transmit or sell/i, /nothing is uploaded, collected/i];
const files = [
  ...readdirSync('src/site').filter((f) => f.endsWith('.html')).map((f) => `src/site/${f}`),
  'docs/privacy.html',
  'src/ui/i18n.tsx',
  'store/listing.md',
  'store/firefox-listing.md',
];

it('no page or copy still says DueBoard sends nothing', () => {
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const claim of OLD_CLAIMS) expect(text, `${f}: ${claim}`).not.toMatch(claim);
  }
});

it('the privacy policy explains feedback', () => {
  const html = readFileSync('src/site/privacy.html', 'utf8');
  expect(html).toMatch(/<h2>Feedback<\/h2>/);
  expect(html).toMatch(/only when you click Send/);
  expect(html).toMatch(/private GitHub repository/);
});
