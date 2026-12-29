import { useEffect, useRef, useState } from 'react';
import { CheckCircle, LockSimple, WarningCircle } from '@phosphor-icons/react';
import { browser } from 'wxt/browser';
import type { SyncReport } from '../../../sync/runSync';
import { originAllowed } from '../../../core/permissions';
import { ALL_SOURCES, type SourceId } from '../../../core/types';
import { BRIGHTSPACE_HOST, BRIGHTSPACE_ORIGIN } from '../../../schools';
import { useSiteAccess } from '../../hooks/useGranted';
import { sendToBackground } from '../../messaging';
import { useT } from '../../i18n';
import { primaryBtn, secondaryBtn } from '../../forms';
import { FEEDBACK_ENDPOINT, feedbackPageUrl } from '../../config';
import { failingSources } from '../SourceBanners';
import { useSetupStep } from './StepApi';

const NAMES: Record<SourceId, string> = { brightspace: 'Brightspace', gradescope: 'Gradescope', pearson: 'Pearson' };

/**
 * Sign in and read the courses: the former first-run guide. Ready once there is something on the dashboard, and it
 * moves the setup on by itself when the first sync lands while it is showing.
 */
export function ConnectStep() {
  const t = useT();
  const { store, setBusy, setReady, next } = useSetupStep();
  const [signingIn, setSigningIn] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [report, setReport] = useState<SyncReport | null>(null);
  const { granted, refresh } = useSiteAccess();
  const needsAccess = granted !== null && !originAllowed(granted, BRIGHTSPACE_HOST);
  const [access, setAccess] = useState<'idle' | 'asking' | 'denied'>('idle');
  const busy = signingIn || syncing || access === 'asking';
  const connected = Object.keys(store.snapshots).length > 0;
  // Said only when it is true: a Brightspace sync, and no sign-out since. Old data alone keeps the step ready (the
  // dashboard is never empty) but still offers the sign-in, for a student rerunning setup because it stopped working.
  const signedIn = Boolean(store.snapshots.brightspace) && !failingSources(store).some((f) => f.signedOut);

  const wasConnected = useRef(connected);
  useEffect(() => {
    setReady(connected);
    if (connected && !wasConnected.current) next();
    wasConnected.current = connected;
  }, [connected, setReady, next]);
  useEffect(() => setBusy(busy), [busy, setBusy]);

  const start = async () => {
    setSyncing(true);
    try {
      setReport(await sendToBackground<SyncReport>({ type: 'sync', trigger: 'manual' }));
    } catch {
      setReport({ brightspace: 'network' });
    } finally {
      setSyncing(false);
    }
  };

  const restoreAccess = async () => {
    setAccess('asking');
    try {
      if (!(await browser.permissions.request({ origins: [BRIGHTSPACE_ORIGIN] }))) {
        setAccess('denied');
        return;
      }
    } catch {
      setAccess('denied');
      return;
    }
    setAccess('idle');
    refresh();
    await start();
  };

  const login = async () => {
    setSigningIn(true);
    try {
      const res = await sendToBackground<{ signedIn?: boolean } | null>({ type: 'beginLogin' });
      if (res?.signedIn) await start();
    } catch {
      setReport({ brightspace: 'network' });
    } finally {
      setSigningIn(false);
    }
  };

  // Back from signing in: the address carries ?start=1, so the sync starts at once.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current) return;
    const url = new URL(location.href);
    if (!url.searchParams.has('start')) return;
    autoStarted.current = true;
    url.searchParams.delete('start');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    void start();
  }, []);

  const failed = report !== null && Object.values(report).some((r) => r === 'network' || r === 'parse_error');

  return (
    <>
      {needsAccess ? (
        <div className="flex flex-col items-start gap-2">
          <button type="button" className={primaryBtn} onClick={restoreAccess} disabled={busy}>
            {syncing ? t('onb.reading') : t('setup.connect.allow')}
          </button>
          {access === 'denied' ? (
            <p role="alert" className="m-0 body-5 text-db-urgent-fg">{t('setup.connect.denied', { host: BRIGHTSPACE_HOST })}</p>
          ) : (
            <p className="m-0 caption-5 text-db-faint">{t('setup.connect.access')}</p>
          )}
        </div>
      ) : signedIn ? (
        <p className="m-0 flex items-center gap-2 body-4 text-db-ok">
          <CheckCircle aria-hidden="true" size={20} weight="fill" className="shrink-0" />
          {t('setup.connect.connected')}
        </p>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <button type="button" className={primaryBtn} onClick={login} disabled={busy}>
            {syncing ? t('onb.reading') : signingIn ? t('onb.signingIn') : t('onb.login')}
          </button>
          <p className="m-0 caption-5 text-db-faint">{t('onb.already')}</p>
        </div>
      )}
      {!needsAccess && report && (
        <ul role="status" className="m-0 flex list-none flex-col gap-2 p-0">
          {/* Brightspace always; other platforms only when they were found and read. */}
          {ALL_SOURCES.filter((s) => report[s] && (s === 'brightspace' || report[s] === 'ok')).map((s) => {
            const r = report[s]!;
            const name = NAMES[s];
            const text =
              r === 'ok' ? t('onb.ok', { name }) : r === 'not_logged_in' ? t('onb.notLoggedIn', { name }) : r === 'network' ? t('onb.failed.network', { name }) : t('onb.failed.parse', { name });
            const Glyph = r === 'ok' ? CheckCircle : WarningCircle;
            return (
              <li key={s} className={`flex items-center gap-2 body-5 ${r === 'ok' ? 'text-db-ok' : 'text-db-urgent-fg'}`}>
                <Glyph aria-hidden="true" size={18} weight="fill" className="shrink-0" />
                {text}
              </li>
            );
          })}
        </ul>
      )}
      {/* A sync that failed for a reason signing in won't fix: offer a retry, and a way to tell us. */}
      {!needsAccess && failed && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={secondaryBtn} onClick={() => void start()} disabled={busy}>
            {t('onb.retry')}
          </button>
          {FEEDBACK_ENDPOINT && (
            <a href={feedbackPageUrl('dashboard')} target="_blank" rel="noopener noreferrer" className="body-5 text-db-muted underline">
              {t('feedback.open')}
            </a>
          )}
        </div>
      )}
      <p className="m-0 mt-auto flex items-center gap-2 caption-5 text-db-faint">
        <LockSimple aria-hidden="true" size={14} className="shrink-0" />
        {t('onb.privacy')}
      </p>
    </>
  );
}

/** A calendar card with three due rows. */
export function ConnectArt() {
  return (
    <span className="setup-art-calendar">
      <span className="setup-art-calendar-head"><i /><i /></span>
      {[0, 1, 2].map((n) => (
        <span key={n} className="setup-art-row"><i /><b /><em /></span>
      ))}
    </span>
  );
}
