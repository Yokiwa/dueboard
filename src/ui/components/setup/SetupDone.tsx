import { useEffect, useRef } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { BrandMark } from '../BrandMark';
import { useT } from '../../i18n';
import { primaryBtn } from '../../forms';

/** The end of a setup run, over the real dashboard. Its button, a click anywhere, or Escape closes it. */
export function SetupDone({ onClose }: { onClose(): void }) {
  const t = useT();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="setup-done-title" className="setup-done" onClick={onClose}>
      <div className="setup-done-hero">
        <span className="setup-done-mark"><BrandMark className="size-16" /></span>
        <h1 id="setup-done-title" className="m-0 heading-4 tracking-tight">{t('setup.done.title')}</h1>
        <button
          ref={button}
          type="button"
          className={primaryBtn}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
        >
          {t('setup.done.open')}
          <ArrowRight aria-hidden="true" size={16} weight="bold" />
        </button>
      </div>
    </div>
  );
}
