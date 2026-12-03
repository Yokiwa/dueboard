import { pageRoot, renderHtml } from '../../src/site/build/html';

const ctx = (p: Partial<Parameters<typeof renderHtml>[1]>) => ({ version: '0', root: './', partials: {}, changelogHtml: '', ...p });

describe('renderHtml', () => {
  it('injects the version everywhere', () => {
    expect(renderHtml('<p>v%DUEBOARD_VERSION%</p><i>%DUEBOARD_VERSION%</i>', ctx({ version: '1.6.2' }))).toBe('<p>v1.6.2</p><i>1.6.2</i>');
  });

  it('includes partials, including a partial inside a partial', () => {
    const out = renderHtml('<!-- @include header -->', ctx({ partials: { header: '<h>%DUEBOARD_VERSION%<!-- @include nav --></h>', nav: '<nav/>' }, version: '9' }));
    expect(out).toBe('<h>9<nav/></h>');
  });

  it('throws on an unknown partial', () => {
    expect(() => renderHtml('<!-- @include nope -->', ctx({}))).toThrow('Unknown partial: nope');
  });

  it('throws on partials that include each other forever', () => {
    expect(() => renderHtml('<!-- @include a -->', ctx({ partials: { a: '<!-- @include b -->', b: '<!-- @include a -->' } }))).toThrow(/too deep/);
  });

  it('points %ROOT% links at the site root, from any page', () => {
    expect(renderHtml('<a href="%ROOT%install.html">', ctx({ root: '../' }))).toBe('<a href="../install.html">');
    expect(renderHtml('<!-- @include nav -->', ctx({ root: './', partials: { nav: '<a href="%ROOT%demo/">' } }))).toBe('<a href="./demo/">');
  });

  it('works out the root for each page', () => {
    expect(pageRoot('index.html')).toBe('./');
    expect(pageRoot('demo/index.html')).toBe('../');
    expect(pageRoot('a/b/index.html')).toBe('../../');
    // GitHub Pages serves 404.html at any depth, so its links must be absolute.
    expect(pageRoot('404.html')).toBe('/dueboard/');
  });

  it('injects the changelog', () => {
    expect(renderHtml('<main><!-- @changelog --></main>', ctx({ changelogHtml: '<ol></ol>' }))).toBe('<main><ol></ol></main>');
  });
});
