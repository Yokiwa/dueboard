import { useState } from 'react';
import { ArrowUpRight, CheckCircle, MoonStars } from '@phosphor-icons/react';
import { browser } from 'wxt/browser';
import { useT } from '../../i18n';
import { secondaryBtn } from '../../forms';
import { useSetupStep } from './StepApi';

/**
 * Windows (Chrome build) only: closing the last window quits Chrome, which stops the sync and lets the sign-in
 * expire. The background permission keeps Chrome in the tray while Chrome's own setting allows it; this step
 * points at that setting and shows whether DueBoard has kept running with Chrome closed.
 */
export function KeepRunningStep() {
  const t = useT();
  const { store, markChanged } = useSetupStep();
  const [refused, setRefused] = useState(false);
  const [copied, setCopied] = useState(false);
  const confirmed = Boolean(store.keepRunning?.windowlessAt);
  const path = t('setup.keep.path');

  const open = () => {
    markChanged();
    browser.tabs.create({ url: 'chrome://settings/system' }).catch(() => setRefused(true));
  };

  return (
    <>
      <p className="m-0 body-4 text-db-muted">{t('setup.keep.body')}</p>
      <p className={`m-0 flex items-center gap-2 body-5 ${confirmed ? 'text-db-ok' : 'text-db-faint'}`}>
        {confirmed && <CheckCircle aria-hidden="true" size={18} weight="fill" className="shrink-0" />}
        {confirmed ? t('setup.keep.confirmed') : t('setup.keep.unconfirmed')}
      </p>
      <div className="flex flex-col items-start gap-3">
        <button type="button" className={secondaryBtn} onClick={open}>
          {t('setup.keep.open')}
          <ArrowUpRight aria-hidden="true" size={14} weight="bold" />
        </button>
        {refused && (
          <div className="flex flex-wrap items-center gap-3">
            <code className="rounded-md bg-db-subtle px-2 py-1 caption-3">{path}</code>
            <button
              type="button"
              className={secondaryBtn}
              onClick={() => void navigator.clipboard?.writeText(path).then(() => setCopied(true), () => undefined)}
            >
              {copied ? t('setup.keep.copied') : t('setup.keep.copy')}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

/** A crescent moon over a tray bar holding a small DueBoard square. */
export function KeepRunningArt() {
  return (
    <span className="setup-art-tray">
      <MoonStars aria-hidden="true" size={84} weight="duotone" className="setup-art-moon" />
      <span className="setup-art-taskbar"><i /><i /><b /></span>
    </span>
  );
}
