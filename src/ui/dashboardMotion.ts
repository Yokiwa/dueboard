import { gsap } from 'gsap';

export function canMove(): boolean {
  return typeof matchMedia === 'function' &&
    !matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches;
}

/** Position-only feedback. Kill and clear it before replacing the animated element. */
export function settle(element: HTMLElement, y: number, duration = 0.2) {
  if (!canMove()) return undefined;
  return gsap.fromTo(element, { y }, { y: 0, duration, ease: 'power2.out', clearProps: 'transform' });
}

export function clearMotion(element: HTMLElement, tween: ReturnType<typeof settle>) {
  if (!tween) return;
  tween.kill();
  gsap.set(element, { clearProps: 'transform' });
}

/** Settle near a reading boundary after a manual wheel or touch scroll. */
export function bindReadingStops(workspace: HTMLElement): () => void {
  let timer = 0;
  let manual = false;

  const onInput = () => {
    manual = true;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { manual = false; }, 320);
  };
  const onScroll = () => {
    if (!manual) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      manual = false;
      if (!canMove() || window.innerHeight < 450 ||
          workspace.querySelector('dialog[open], :is(input, textarea, select, [contenteditable]):focus')) return;
      const anchors = workspace.querySelectorAll<HTMLElement>(
        '.dashboard-bento, .dashboard-view, .dashboard-main > .dashboard-view-content',
      );
      for (const anchor of anchors) {
        const margin = Number.parseFloat(getComputedStyle(anchor).scrollMarginTop) || 0;
        const distance = anchor.getBoundingClientRect().top - margin;
        if (Math.abs(distance) < 2 || Math.abs(distance) > 24) continue;
        window.scrollBy({ top: distance, behavior: 'instant' });
        break;
      }
    }, 140);
  };

  workspace.addEventListener('wheel', onInput, { passive: true });
  workspace.addEventListener('touchmove', onInput, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  return () => {
    window.clearTimeout(timer);
    workspace.removeEventListener('wheel', onInput);
    workspace.removeEventListener('touchmove', onInput);
    window.removeEventListener('scroll', onScroll);
  };
}
