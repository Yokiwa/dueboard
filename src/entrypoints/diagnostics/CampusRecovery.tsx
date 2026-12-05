import { useId, useState } from 'react';
import type { BrightspaceSsoProvider } from '../../core/brightspaceSso';
import { saveCampusAndReconnect, type CampusRecoveryResult } from '../../diagnostics/brightspaceRecovery';
import { useT } from '../../ui/i18n';

/** A one-time repair when the normal campus-selection capture did not save the student's choice. */
export function CampusRecovery({ provider, disabled = false }: { provider?: BrightspaceSsoProvider; disabled?: boolean }) {
  const t = useT();
  const id = useId();
  const help = `${id}-help`;
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<CampusRecoveryResult | 'save_failed' | ''>('');
  const choose = async (value: string) => {
    setSaving(true);
    setResult('');
    try { setResult(await saveCampusAndReconnect(value)); }
    catch { setResult('save_failed'); }
    finally { setSaving(false); }
  };
  const note = saving ? t('diagnostics.campus.saving') : result ? t(`diagnostics.campus.${result}`) : '';
  return (
    <section>
      <label htmlFor={id}>{t('diagnostics.campus.label')}</label>{' '}
      <select id={id} value={provider ?? ''} disabled={disabled || saving} aria-describedby={help} onChange={e => void choose(e.target.value)}>
        <option value="" disabled>{t('diagnostics.campus.choose')}</option>
        <option value="purdue">{t('diagnostics.brightspaceSso.purdue')}</option>
        <option value="pfw">{t('diagnostics.brightspaceSso.pfw')}</option>
      </select>
      <p id={help}>{t('diagnostics.campus.help')}</p>
      {note && <p role="status">{note}</p>}
    </section>
  );
}
