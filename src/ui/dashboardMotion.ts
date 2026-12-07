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
