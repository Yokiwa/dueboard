import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check } from '@phosphor-icons/react';
import type { SetupStepId } from '../../../core/setup';
import type { StoreShape } from '../../../core/types';
import { markSetupStep } from '../../../storage/store';
import { useT } from '../../i18n';
import { primaryBtn, secondaryBtn } from '../../forms';
import { StepApiContext, type SetupStepApi, type StepEntry } from './StepApi';

/**
 * The first-run setup's frame: a rail of this run's steps, a card with the step's art and content, and the footer.
 * Each step is stored as done the moment it is left with Next or Skip; Back stores nothing.
 */
export function SetupHost({ steps, store, registry, onComplete }: {
  steps: SetupStepId[];
  store: StoreShape;
  registry: Record<SetupStepId, StepEntry>;
  onComplete(showedCard: boolean): void;
}) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(true);
  const [changed, setChanged] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // The index a step may still leave from: a second next() from the same step (an effect firing twice) is ignored.
  const live = useRef(0);
  const firstRender = useRef(true);

  const go = useCallback((to: number, dir: 1 | -1) => {
    live.current = to;
    setDirection(dir);
    setBusy(false);
    setReady(true);
    setChanged(false);
    setIndex(to);
  }, []);

  const leave = useCallback((from: number) => {
    if (live.current !== from) return;
    live.current = -1;
    void markSetupStep(steps[from]!);
    if (from === steps.length - 1) onComplete(true);
    else go(from + 1, 1);
  }, [steps, onComplete, go]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [index]);

  const id = steps[index]!;
  const entry = registry[id];
  const api = useMemo<SetupStepApi>(() => ({
    store,
    setBusy,
    setReady,
    markChanged: () => setChanged(true),
    next: () => leave(index),
  }), [store, leave, index]);

  const last = index === steps.length - 1;
  const label = entry.skippable && !changed ? t('setup.skip') : last ? t('setup.finish') : t('setup.next');
  const { Component, Art } = entry;

  return (
    <main className="setup-page">
      <span aria-hidden="true" className="setup-glow setup-glow-a" />
      <span aria-hidden="true" className="setup-glow setup-glow-b" />
      <ol aria-label={t('setup.steps')} className="setup-rail">
        {steps.map((s, i) => (
          <li key={s} data-state={i < index ? 'done' : i === index ? 'current' : 'upcoming'} aria-current={i === index ? 'step' : undefined}>
            {i < index ? <Check aria-hidden="true" size={12} weight="bold" /> : <i aria-hidden="true" />}
            {t(registry[s].label)}
          </li>
        ))}
      </ol>
      <section className="setup-card" aria-labelledby="setup-heading">
        <StepApiContext.Provider value={api}>
          <div className="setup-art" key={`art-${id}`} aria-hidden="true">
            <Suspense fallback={null}><Art /></Suspense>
          </div>
          <div className="setup-content" key={id} data-direction={direction > 0 ? 'next' : 'back'}>
            <h1 id="setup-heading" ref={heading} tabIndex={-1} className="m-0 heading-5 tracking-tight">{t(entry.title)}</h1>
            {entry.description && <p className="m-0 body-3 text-db-muted">{t(entry.description)}</p>}
            <div className="setup-body">
              <Suspense fallback={null}><Component /></Suspense>
            </div>
            <div className="setup-footer">
              {index > 0 && (
                <button type="button" className={secondaryBtn} disabled={busy} onClick={() => go(index - 1, -1)}>
                  {t('setup.back')}
                </button>
              )}
              <button type="button" className={`${primaryBtn} setup-primary`} disabled={busy || !ready} onClick={() => leave(index)}>
                {label}
              </button>
            </div>
          </div>
        </StepApiContext.Provider>
      </section>
    </main>
  );
}
