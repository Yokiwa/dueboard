const clamp = (value: number) => Math.max(0, Math.min(1, value));
const HOLD = 0.23;
const PHASE_MS = 1000;

function sequencePosition(scroll: number, stops: number[]): number {
  for (let index = 0; index < stops.length - 1; index += 1) {
    const start = stops[index]!;
    const end = stops[index + 1]!;
    if (scroll <= end) {
      const moving = ((scroll - start) / Math.max(1, end - start) - HOLD) / (1 - 2 * HOLD);
      return index + clamp(moving);
    }
  }
  return stops.length - 1;
}

/** Bind a sticky illustration to ordinary document scroll. Returns an unmount callback. */
export function mountScrollStory(root: HTMLElement): () => void {
  const steps = [...root.querySelectorAll<HTMLElement>('[data-story-step]')];
  const tracks = [...root.querySelectorAll<HTMLElement>('[data-story-track]')];
  const visual = root.querySelector<HTMLElement>('[data-story-visual]');
  const markers = [...root.querySelectorAll<HTMLElement>('[data-story-marker]')];
  if (steps.length !== 3 || !visual || !tracks[0]?.animate) return () => {};
  const illustration = visual;

  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const viewport = matchMedia('(min-height: 420px)');
  let stopMotion = () => {};

  function syncMotion() {
    stopMotion();
    stopMotion = () => {};
    if (preference.matches || !viewport.matches) return;

    const animations = tracks.map((track) => {
      const style = getComputedStyle(track);
      const fromX = style.getPropertyValue('--from-x') || '0%';
      const fromY = style.getPropertyValue('--from-y') || '0%';
      const fromTurn = style.getPropertyValue('--from-turn') || '0deg';
      const viaX = style.getPropertyValue('--via-x') || '0%';
      const viaY = style.getPropertyValue('--via-y') || '0%';
      const animation = track.animate([
        { transform: `translate(${fromX}, ${fromY}) rotate(${fromTurn})` },
        { transform: `translate(${viaX}, ${viaY}) rotate(0deg)` },
        { transform: 'translate(0%, 0%) rotate(0deg)' },
      ], { duration: 2 * PHASE_MS, fill: 'both' });
      animation.pause();
      return animation;
    });

    root.dataset.scrollStoryReady = '';
    let stops: number[] = [];
    let readingLine = 0;
    let frame = 0;
    let lastPosition = -1;
    let lastStep = -1;

    function draw() {
      frame = 0;
      const position = sequencePosition(readingLine - root.getBoundingClientRect().top, stops);
      if (position !== lastPosition) {
        for (const animation of animations) animation.currentTime = position * PHASE_MS;
        lastPosition = position;
      }

      const step = Math.round(position);
      if (step === lastStep) return;
      steps[lastStep]?.removeAttribute('data-story-current');
      markers[lastStep]?.removeAttribute('aria-current');
      steps[step]?.setAttribute('data-story-current', '');
      markers[step]?.setAttribute('aria-current', 'step');
      lastStep = step;
    }

    function measure() {
      const stickyTop = Number.parseFloat(getComputedStyle(illustration).top) || 0;
      const stacked = getComputedStyle(root).display === 'block';
      readingLine = stacked ? stickyTop + illustration.offsetHeight : Math.max(stickyTop, window.innerHeight * 0.22);
      const rootTop = root.getBoundingClientRect().top;
      stops = steps.map((step) => step.getBoundingClientRect().top - rootTop);
      schedule();
    }

    function schedule() {
      if (frame === 0) frame = requestAnimationFrame(draw);
    }

    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(root);
    for (const step of steps) observer?.observe(step);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    for (const marker of markers) marker.removeAttribute('aria-current');
    measure();

    stopMotion = () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
      for (const animation of animations) animation.cancel();
      delete root.dataset.scrollStoryReady;
      steps[lastStep]?.removeAttribute('data-story-current');
      markers[lastStep]?.removeAttribute('aria-current');
      markers.at(-1)?.setAttribute('aria-current', 'step');
    };
  }

  preference.addEventListener('change', syncMotion);
  viewport.addEventListener('change', syncMotion);
  syncMotion();

  return () => {
    preference.removeEventListener('change', syncMotion);
    viewport.removeEventListener('change', syncMotion);
    stopMotion();
  };
}
