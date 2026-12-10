import { useEffect, useId, useState, type CSSProperties, type ReactElement } from 'react';
import { displayedTheme } from '../../core/theme';
import { TIME_THEMES, type DashboardLayout, type DashboardTheme, type Settings, type TimeTheme } from '../../core/types';
import { useT } from '../i18n';

export type Appearance = Pick<Settings, 'layout' | 'theme' | 'automaticThemes'>;

const LAYOUTS: DashboardLayout[] = ['workspace', 'bento'];
const PALETTES: DashboardTheme[] = ['nightowl', 'morning-dew', 'noon-cafe', 'dusk-lullaby', 'automatic'];

/** A small drawing of a layout (rail, hero, course tiles) painted with one palette's real tokens. */
export function LayoutSketch({ layout, palette, style }: { layout: DashboardLayout; palette: TimeTheme; style?: CSSProperties }) {
  return (
    <span aria-hidden="true" className="dueboard-themed layout-sketch" data-theme={palette} data-sketch={layout} style={style}>
      <span className="layout-sketch-rail"><i /><i /><i /></span>
      <span className="layout-sketch-main">
        <span className="layout-sketch-hero" />
        <span className="layout-sketch-course" />
        <span className="layout-sketch-course" />
        <span className="layout-sketch-course" />
      </span>
    </span>
  );
}

/**
 * Layout and palette, chosen separately, plus the palettes Automatic rotates through. A choice shows at once and is
 * saved at once; if the save fails the choice stays on screen and the student is told it will not survive a reload.
 */
export function AppearancePicker({ value, now, onChange, automatic = true }: {
  value: Appearance;
  now: Date;
  onChange(patch: Partial<Appearance>): Promise<void>;
  /** Show the "Automatic uses" checkboxes when Automatic is chosen (left out in the first-run setup). */
  automatic?: boolean;
}) {
  const t = useT();
  const id = useId();
  const [shown, setShown] = useState(value);
  const [failed, setFailed] = useState(false);
  useEffect(() => setShown(value), [value.layout, value.theme, value.automaticThemes.join()]);

  const choose = (patch: Partial<Appearance>) => {
    setShown((s) => ({ ...s, ...patch }));
    onChange(patch).then(() => setFailed(false), () => setFailed(true));
  };
  const current = displayedTheme(shown.theme, now, shown.automaticThemes);
  const ticked = TIME_THEMES.filter((p) => shown.automaticThemes.includes(p));

  const tile = (group: string, key: string, checked: boolean, select: () => void, name: string, hint: string, sketch: ReactElement) => (
    <label key={key} className="appearance-tile">
      <input
        type="radio"
        name={`${id}-${group}`}
        className="sr-only"
        checked={checked}
        onChange={select}
        aria-labelledby={`${id}-${key}`}
        aria-describedby={`${id}-${key}-hint`}
      />
      <span className="appearance-tile-sketch">{sketch}</span>
      <span id={`${id}-${key}`} className="title-3">{name}</span>
      <span id={`${id}-${key}-hint`} className="caption-3 text-db-faint">{hint}</span>
    </label>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h3 id={`${id}-layout`} className="m-0 title-3">{t('appearance.layout')}</h3>
        <div role="radiogroup" aria-labelledby={`${id}-layout`} className="grid gap-3 sm:grid-cols-2">
          {LAYOUTS.map((layout) =>
            tile('layout', `layout-${layout}`, shown.layout === layout, () => choose({ layout }),
              t(`layout.${layout}`), t(`layout.${layout}Hint`), <LayoutSketch layout={layout} palette={current} />),
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h3 id={`${id}-palette`} className="m-0 title-3">{t('appearance.palette')}</h3>
        <div role="radiogroup" aria-labelledby={`${id}-palette`} className="grid gap-3 sm:grid-cols-3">
          {PALETTES.map((theme) =>
            tile('palette', `palette-${theme}`, shown.theme === theme, () => choose({ theme }),
              t(`palette.${theme}`), t(`palette.${theme}Hint`),
              theme === 'automatic' ? (
                <span className="appearance-slices">
                  {ticked.map((p, i) => (
                    <LayoutSketch
                      key={p}
                      layout={shown.layout}
                      palette={p}
                      style={{ clipPath: `inset(0 ${100 - ((i + 1) * 100) / ticked.length}% 0 ${(i * 100) / ticked.length}%)` }}
                    />
                  ))}
                </span>
              ) : (
                <LayoutSketch layout={shown.layout} palette={theme} />
              )),
          )}
        </div>
      </div>

      {automatic && shown.theme === 'automatic' && (
        <fieldset className="m-0 flex flex-wrap gap-x-5 gap-y-2 border-0 p-0">
          <legend className="mb-2 p-0 body-6 text-db-faint">{t('appearance.automaticUses')}</legend>
          {TIME_THEMES.map((p) => {
            const on = shown.automaticThemes.includes(p);
            return (
              <label key={p} className="inline-flex items-center gap-2 body-5">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={on && ticked.length === 1}
                  onChange={() => choose({ automaticThemes: TIME_THEMES.filter((q) => (q === p ? !on : shown.automaticThemes.includes(q))) })}
                />
                {t(`palette.${p}`)}
              </label>
            );
          })}
        </fieldset>
      )}

      {failed && <p role="alert" className="m-0 body-6 text-db-urgent-fg">{t('appearance.saveFailed')}</p>}
    </div>
  );
}
