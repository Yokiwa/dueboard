import { AppearancePicker, LayoutSketch } from '../AppearancePicker';
import { saveSettings } from '../../../storage/store';
import { useNow } from '../../hooks/useNow';
import { useT } from '../../i18n';
import { displayedTheme } from '../../../core/theme';
import { useSetupStep } from './StepApi';

/** Layout and palette, applied to the real dashboard as they are picked. Automatic's palettes stay in Settings. */
export function AppearanceStep() {
  const t = useT();
  const { store } = useSetupStep();
  const now = useNow(60_000);
  return (
    <>
      <AppearancePicker value={store.settings} now={now} onChange={saveSettings} automatic={false} />
      <p className="m-0 mt-auto caption-5 text-db-faint">{t('setup.appearance.note')}</p>
    </>
  );
}

/** The two layouts, overlapping, in the palette showing now. */
export function AppearanceArt() {
  const { store } = useSetupStep();
  const palette = displayedTheme(store.settings.theme, useNow(60_000), store.settings.automaticThemes);
  return (
    <span className="setup-art-layouts">
      <LayoutSketch layout="workspace" palette={palette} />
      <LayoutSketch layout="bento" palette={palette} />
    </span>
  );
}
