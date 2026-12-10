import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css = noComments(readFileSync('src/entrypoints/dashboard/dashboard.css', 'utf8'));
const tokens = noComments(readFileSync('src/ui/tokens.css', 'utf8'));
/** The declarations of every rule whose selector list is exactly `selector`. */
const rules = (source: string, selector: string) =>
  [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.trim() === selector).map((m) => m[2]!);

describe('dashboard styles', () => {
  it('paints the desktop rail on the full shell and uses a single surface on mobile', () => {
    const [workspace] = rules(css, '.dashboard-shell').filter((body) => body.includes('--workspace-rail-width'));
    expect(workspace).toContain('grid-template-columns: var(--workspace-rail-width) minmax(0, 1fr)');
    expect(workspace).toContain('var(--workspace-rail) var(--workspace-rail-width), var(--workspace-paper) var(--workspace-rail-width)');
    expect(rules(css, '.dashboard-shell').some((body) => /display: block;\s*background: var\(--workspace-paper\)/.test(body))).toBe(true);
  });

  it('keeps each phone tab label on one line, so four tabs fit (To-do does not wrap)', () => {
    const phone = rules(css, '.dashboard-tab').filter((body) => body.includes('flex: 1'));
    expect(phone.length).toBeGreaterThan(0);
    for (const body of phone) expect(body).toContain('white-space: nowrap');
  });

  it('no dashboard rule paints a color over the sidebar logo', () => {
    for (const sel of ['.dashboard-brand', '.dashboard-brand svg']) {
      for (const body of rules(css, sel)) expect(body, sel).not.toMatch(/(^|[;\s])color\s*:/);
    }
  });

  it('the flame has its own warm color and a flicker that stops for reduced motion', () => {
    expect(tokens).toMatch(/--color-db-flame\s*:/);
    expect(rules(tokens, '.db-flame').join(';')).toMatch(/color:\s*var\(--color-db-flame\)/);
    expect(tokens).toMatch(/@keyframes db-flicker/);
    expect(tokens).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*\.db-flame[\s\S]*animation:\s*none/);
  });
});

describe('next-deadline banner ring', () => {
  it('never takes clicks meant for Open and Done', () => {
    expect(rules(css, '.next-due-banner::after').join(';')).toMatch(/pointer-events:\s*none/);
  });
  it('is drawn behind the banner content, not over the buttons', () => {
    const content = rules(css, '.next-due-banner > *').join(';');
    expect(content).toMatch(/position:\s*relative/);
    expect(content).toMatch(/z-index:\s*1/);
  });
});

describe('BrandMark', () => {
  it('uses the extension icon colors (src/assets/icon.svg) in every theme, not the theme accent', async () => {
    const { render } = await import('@testing-library/react');
    const { createElement } = await import('react');
    const { BrandMark } = await import('../../src/ui/components/BrandMark');
    const icon = readFileSync('src/assets/icon.svg', 'utf8');
    const iconFill = /<rect[^>]*fill="([^"]+)"/.exec(icon)![1]!.toLowerCase();
    const iconStroke = /<path[^>]*stroke="([^"]+)"/.exec(icon)![1]!.toLowerCase();
    const { container } = render(createElement(BrandMark));
    const svg = container.querySelector('svg')!;
    expect(svg.querySelector('rect')!.getAttribute('fill')!.toLowerCase()).toBe(iconFill);
    expect(svg.querySelector('path')!.getAttribute('stroke')!.toLowerCase()).toBe(iconStroke);
    expect(svg.getAttribute('class') ?? '').not.toMatch(/text-db-accent/);
  });
});

describe('alert banners in every dashboard theme', () => {
  /** `--name: value` declarations of a block, later ones winning. */
  const decls = (body: string) =>
    Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
  const block = (source: string, selector: string) => decls(rules(source, selector).join(';'));
  const lightTokens = decls(/@theme\s*\{([^{}]*)\}/.exec(tokens)![1]!);
  const darkTokens = block(tokens, ':root');
  const themed = block(css, '.dueboard-themed');
  const themes = ['morning-dew', 'noon-cafe', 'dusk-lullaby', 'nightowl'];

  const resolve = (vars: Record<string, string>, name: string): string => {
    const v = vars[name];
    expect(v, name).toBeDefined();
    const ref = /^var\((--[\w-]+)\)$/.exec(v!);
    return ref ? resolve(vars, ref[1]!) : v!;
  };
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };

  for (const theme of themes) {
    for (const [mode, system] of [['light', lightTokens], ['dark', { ...lightTokens, ...darkTokens }]] as const) {
      it(`${theme} theme, ${mode} system mode: banner text is readable on the banner background`, () => {
        const vars = { ...system, ...themed, ...block(css, `.dueboard-themed[data-theme='${theme}']`) };
        const fg = resolve(vars, '--color-db-urgent-fg');
        const bg = resolve(vars, '--color-db-alert-bg');
        expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe('layouts', () => {
  const WORKSPACE = ":where(:root:not([data-layout='bento'])) {";
  const BENTO = ":where(:root[data-layout='bento']) {";

  it('scopes every Workspace rule away from Bento', () => {
    const at = css.indexOf(WORKSPACE);
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(0, at)).not.toContain('--workspace-');
  });

  it('restores the Bento grid: dense packing and tall cells for busy courses, one row on phones', () => {
    expect(css.indexOf(BENTO)).toBeGreaterThan(-1);
    const bento = css.slice(css.indexOf(BENTO));
    expect(rules(bento, '.dashboard-courses').join(';')).toMatch(/grid-auto-flow:\s*dense/);
    expect(rules(bento, ".dashboard-course[data-size='tall']").join(';')).toMatch(/grid-row:\s*span 2/);
    expect(bento).toMatch(/max-width: 680px\)\s*\{[\s\S]*?\.dashboard-course\[data-size='tall'\]\s*\{\s*grid-row:\s*auto/);
  });

  it('Bento lands a scrolled-to view below the phone rail, not under it', () => {
    const bento = css.slice(css.indexOf(BENTO));
    expect(bento).toMatch(/\.dashboard-bento,\s*\.dashboard-view,\s*\.dashboard-view-content\s*\{\s*scroll-margin-top:\s*24px/);
    // The phone rail is a sticky 68px bar.
    expect(bento).toMatch(/max-width: 680px\)\s*\{[\s\S]*?\.dashboard-view-content\s*\{\s*scroll-margin-top:\s*80px/);
  });

  it('a chosen appearance tile stays visible in Windows high-contrast mode', () => {
    expect(css).toMatch(/@media \(forced-colors: active\)\s*\{\s*\.appearance-tile:has\(input:checked\)\s*\{[^}]*outline:\s*3px solid Highlight/);
  });

  it('Bento tiles enter once and stay still under reduced motion', () => {
    const bento = css.slice(css.indexOf(BENTO));
    expect(rules(bento, '.dashboard-bento > *').join(';')).toMatch(/animation:\s*bento-in/);
    expect(rules(bento, '.bento-week-bar').join(';')).toMatch(/animation:\s*bar-grow/);
    expect(bento).toMatch(/prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.dashboard-bento > \*,\s*\.bento-week-bar\s*\{\s*animation:\s*none/);
    expect(css).toMatch(/@keyframes bento-in/);
    expect(css).toMatch(/@keyframes bar-grow/);
  });
});

describe('toolbar popup', () => {
  const popup = noComments(readFileSync('src/entrypoints/popup/popup.css', 'utf8'));
  const WORKSPACE = ":where(:root:not([data-layout='bento'])) {";
  const BENTO = ":where(:root[data-layout='bento']) {";

  it('has a fixed width, never one tied to its own window, which Chrome sizes from the content', () => {
    // min(380px, 100vw) let the popup lock at about 200px wide on Windows.
    expect(popup).not.toMatch(/\d+(vw|%)/);
    expect(rules(popup, '.dueboard-popup').join(';')).toMatch(/width:\s*380px/);
  });

  it('fills a phone screen (Firefox for Android opens the popup as a page)', () => {
    expect(popup).toMatch(/@media \(pointer: coarse\)\s*\{\s*\.dueboard-popup\s*\{\s*width:\s*auto/);
  });

  it('keeps the dark Workspace header for Workspace only, and the earlier roomy popup for Bento', () => {
    const at = popup.indexOf(WORKSPACE);
    expect(at).toBeGreaterThan(-1);
    expect(popup.slice(0, at)).not.toContain('.popup-header');
    const bento = popup.slice(popup.indexOf(BENTO));
    expect(popup.indexOf(BENTO)).toBeGreaterThan(-1);
    expect(rules(bento, '.popup-shell').join(';')).toMatch(/padding:\s*16px/);
    expect(rules(bento, '.popup-upcoming').join(';')).toMatch(/border-radius:\s*16px/);
  });
});

describe('first-run setup', () => {
  it('stops every setup animation under reduced motion', () => {
    const animated = [...css.matchAll(/(\.setup-[\w-]+)\s*\{[^}]*animation(?:-name)?:/g)].map((m) => m[1]!);
    expect(animated.length).toBeGreaterThan(0);
    const reduced = /prefers-reduced-motion: reduce\)\s*\{\s*([^{]*)\{\s*animation:\s*none/g;
    const stopped = [...css.matchAll(reduced)].flatMap((m) => m[1]!.split(',').map((x) => x.trim()));
    for (const sel of new Set(animated.filter((s) => s !== '.setup-content'))) expect(stopped, sel).toContain(sel);
    expect(stopped).toContain('.setup-content');
  });

  it('puts the finish hero above the done toast (z-50)', () => {
    const z = Number(/\.setup-done\s*\{[^}]*z-index:\s*(\d+)/.exec(css)?.[1]);
    expect(z).toBeGreaterThan(50);
  });

  it('fills the window past the page padding, and keeps the footer in view while a step scrolls', () => {
    expect(css).toMatch(/\.setup-page\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0/);
    // Taller than the window: centred only while it fits, so the top is never scrolled out of reach.
    expect(css).toMatch(/\.setup-page\s*\{[^}]*justify-content:\s*safe center/);
    expect(css).toMatch(/\.setup-body\s*\{[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto/);
  });

  it('drops the art and uses one column on a phone', () => {
    expect(css).toMatch(/max-width: 720px\)\s*\{[\s\S]*?\.setup-card\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)[\s\S]*?\.setup-art\s*\{\s*display:\s*none/);
  });
});
