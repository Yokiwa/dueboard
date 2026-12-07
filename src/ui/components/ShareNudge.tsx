import { useEffect, useState } from 'react';
import { Heart, X } from '@phosphor-icons/react';
import { IS_FIREFOX } from '../../core/env';
import { SHARE_URL, STORE_REVIEWS_URL } from '../shareLinks';
import { primaryBtn, secondaryBtn, iconBtn } from '../forms';
import { useT } from '../i18n';
import { closeNudge, nudgeDue, seenNow } from '../shareNudge';

/** Copies the share link; true when it worked. */
export async function copyShareLink(clipboard: Pick<Clipboard, 'writeText'> | undefined = navigator.clipboard): Promise<boolean> {
  try {
    await clipboard!.writeText(SHARE_URL);
    return true;
  } catch {
    return false;
  }
}

/**
 * A quiet card, once: after DueBoard has worked for a week, ask for a store rating (Chrome) and offer a link for
 * classmates. Hidden while any source needs attention, so it never competes with a real problem.
 */
export function ShareNudge({ now, healthy }: { now: Date; healthy: boolean }) {
  const t = useT();
  const [state, setState] = useState(() => seenNow(now));
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const id = setTimeout(() => setCopied(null), 4000);
    return () => clearTimeout(id);
  }, [copied]);
  if (!nudgeDue(state, now, healthy) && copied === null) return null;
  const close = () => {
    closeNudge();
    setState({ ...state, closed: true });
  };
  return (
    <aside aria-label={t('share.label')} className="db-rise flex flex-wrap items-center justify-between gap-3 rounded-xl border border-db-border bg-db-surface py-2 pr-2 pl-4">
      <span className="flex items-center gap-2 body-5 text-db-text">
        <Heart aria-hidden="true" size={18} weight="fill" className="shrink-0 text-db-accent" />
        {copied === true ? t('share.copied') : copied === false ? t('share.copyFailed', { url: SHARE_URL }) : t(IS_FIREFOX ? 'share.askFirefox' : 'share.ask')}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        {!IS_FIREFOX && (
          <a
            href={STORE_REVIEWS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={primaryBtn}
            onClick={() => close()}
          >
            {t('share.rate')}
          </a>
        )}
        <button
          type="button"
          className={secondaryBtn}
          onClick={async () => {
            const ok = await copyShareLink();
            setCopied(ok);
            if (ok) close();
          }}
        >
          {t('share.copy')}
        </button>
        <button type="button" className={iconBtn} aria-label={t('share.close')} title={t('share.close')} onClick={close}>
          <X aria-hidden="true" size={16} />
        </button>
      </span>
    </aside>
  );
}
