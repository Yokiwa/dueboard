import { readFileSync } from 'node:fs';

const STORE_URL = 'https://chromewebstore.google.com/detail/lbmhglpjaedaijknkngdpoacagdgmoji';
const pages = ['index.html', 'demo/index.html', 'install.html', 'privacy.html', 'changelog/index.html', '404.html', 'school.html', 'goodbye.html'];

const html = (p: string) => readFileSync(`src/site/${p}`, 'utf8');
const doc = (p: string) => new DOMParser().parseFromString(html(p), 'text/html');
const text = (p: string) => doc(p).body.textContent ?? '';

describe.each(pages)('%s', (p) => {
  it('has one h1, a title and a description', () => {
    const d = doc(p);
    expect(d.querySelectorAll('h1')).toHaveLength(1);
    expect(d.title.trim()).not.toBe('');
    const desc = d.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    expect(desc.length).toBeGreaterThanOrEqual(50);
    expect(desc.length).toBeLessThanOrEqual(160);
  });

  it('uses no hype words, no testimonials and no logos of others', () => {
    expect(text(p)).not.toMatch(/revolutionary|supercharge|game.?changer|\bhack\b|\bcheat|auto-?submit|beat your professor|testimonial/i);
    expect(html(p)).not.toMatch(/(purdue|brightspace|d2l|gradescope|pearson|wiley)[^"']*\.(png|svg|jpe?g|webp)/i);
  });

  it('has no root-absolute internal links (the site lives under /dueboard/)', () => {
    // Source HTML uses relative paths or %ROOT%; Vite and the HTML plugin turn them into working links.
    const refs = [...html(p).matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => m[1]!);
    expect(refs.filter((r) => r.startsWith('/') && !r.startsWith('//'))).toEqual([]);
  });

  it('is English, with a canonical URL and a share card', () => {
    expect(html(p)).toMatch(/<html lang="en">/);
    expect(html(p)).toContain('<!-- @include head -->');
    const head = readFileSync('src/site/partials/head.html', 'utf8');
    expect(head).toContain('<link rel="canonical" href="%PAGE_URL%">');
    expect(head).toContain('<meta property="og:url" content="%PAGE_URL%">');
    expect(head).toContain('<meta property="og:image" content="https://yokiwa.github.io/dueboard/og.png">');
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image">');
  });

  it('uses the shared header and footer', () => {
    expect(html(p)).toContain('<!-- @include header -->');
    expect(html(p)).toContain('<!-- @include footer -->');
  });
});

describe('home page', () => {
  const d = doc('index.html');
  const hrefs = [...d.querySelectorAll('a')].map((a) => a.getAttribute('href'));

  it('says what DueBoard is in the h1', () => {
    expect(d.querySelector('h1')?.textContent).toBe('Every deadline, one page.');
  });

  it('shows the current version from package.json', () => {
    expect(text('index.html')).toContain("Version %DUEBOARD_VERSION% · Free · Open source · Chrome and Edge, Firefox coming soon · Currently for Purdue's Brightspace");
  });

  it('links to the store, the demo, install and privacy', () => {
    expect(hrefs).toEqual(expect.arrayContaining([STORE_URL, '%ROOT%demo/', '%ROOT%install.html', '%ROOT%privacy.html']));
  });

  it('has the sections the header links to', () => {
    for (const id of ['how', 'demo', 'features', 'platforms', 'trust', 'faq']) expect(d.getElementById(id), id).not.toBeNull();
  });

  it('says what DueBoard never does', () => {
    expect(d.querySelector('#trust h2')?.textContent).toBe('What DueBoard never does');
    expect(d.querySelector('#trust')?.textContent).toMatch(/proctor/i);
  });

  it('answers the questions students ask before installing', () => {
    const questions = [...d.querySelectorAll('#faq details summary')].map((s) => s.textContent ?? '');
    expect(questions.length).toBeGreaterThanOrEqual(6);
    for (const q of [/allowed/i, /data safe/i, /my courses/i, /isn't read/i, /Firefox, Edge or Safari/i, /uninstall/i]) expect(questions.some((x) => q.test(x)), String(q)).toBe(true);
  });

  it('keeps the platform tiers honest', () => {
    expect(d.querySelector('#platforms')?.textContent).toMatch(/sample pages/i);
  });

  it('reads fully without JavaScript: every demo island has a static picture inside', () => {
    const islands = [...d.querySelectorAll('[data-demo]')];
    expect(islands.length).toBeGreaterThanOrEqual(2);
    for (const el of islands) expect(el.querySelector('img[alt]')).not.toBeNull();
  });

  it('invites students from other schools to the school request page', () => {
    expect(hrefs).toContain('%ROOT%school.html');
  });
});

describe('install page', () => {
  const d = doc('install.html');

  it('explains the permission Chrome asks for at install', () => {
    const section = d.getElementById('permissions');
    expect(section?.querySelector('h2')?.textContent).toBe('What Chrome asks when you add it');
    expect(section?.textContent).toContain('Read and change your data on a number of websites');
    expect(section?.textContent).toMatch(/never sees your password/);
    expect([...(section?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))).toContain('%ROOT%privacy.html');
  });
});

describe('school request page', () => {
  const d = doc('school.html');

  it('has the form the site script wires up, with a hidden bot field', () => {
    const form = d.querySelector('form[data-site-form="school"]');
    expect(form).not.toBeNull();
    expect(form?.querySelector('input[name="school"][required]')).not.toBeNull();
    expect(form?.querySelector('.site-form-trap input[name="website"]')?.getAttribute('tabindex')).toBe('-1');
    expect([...d.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toContain('%ROOT%privacy.html#site-forms');
  });

  it('is linked from the home page FAQ and the footer', () => {
    expect(html('index.html')).toContain('<a href="%ROOT%school.html">tell us yours</a>');
    expect(readFileSync('src/site/partials/footer.html', 'utf8')).toContain('<a href="%ROOT%school.html">Request your school</a>');
    expect(html('privacy.html')).toContain('<h2 id="site-forms">');
  });
});

describe('goodbye page (after removing DueBoard)', () => {
  const d = doc('goodbye.html');

  it('has the uninstall form with every reason the Worker accepts, and is kept out of search', async () => {
    const { UNINSTALL_REASONS } = await import('../../src/feedback/sitePayload');
    const form = d.querySelector('form[data-site-form="uninstall"]');
    expect([...(form?.querySelectorAll('input[name="reasons"]') ?? [])].map((i) => i.getAttribute('value'))).toEqual([...UNINSTALL_REASONS]);
    expect(form?.querySelector('.site-form-trap input[name="website"]')).not.toBeNull();
    expect(d.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });

  it('is the page the extension opens on removal', async () => {
    const { GOODBYE_PAGE } = await import('../../src/background/install');
    expect(GOODBYE_PAGE).toBe('https://yokiwa.github.io/dueboard/goodbye.html');
    expect(html('privacy.html')).toMatch(/When you remove DueBoard, your browser opens a page on this website/);
  });
});
