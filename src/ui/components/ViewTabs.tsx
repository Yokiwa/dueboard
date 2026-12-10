import { CalendarBlank, GraduationCap, ListChecks, SquaresFour, type Icon } from '@phosphor-icons/react';
import { useT, type MessageKey } from '../i18n';

export type View = 'courses' | 'calendar' | 'todo' | 'grades';
const VIEWS: [View, MessageKey, Icon][] = [
  ['courses', 'tabs.courses', SquaresFour],
  ['calendar', 'tabs.calendar', CalendarBlank],
  ['todo', 'tabs.todo', ListChecks],
  ['grades', 'tabs.grades', GraduationCap],
];

/** The views a student can open: Grades only once they turned it on. */
export function availableViews(grades: boolean): View[] {
  return VIEWS.map(([v]) => v).filter((v) => grades || v !== 'grades');
}

export function ViewTabs({ view, views, onChange }: { view: View; views: readonly View[]; onChange(v: View): void }) {
  const t = useT();
  return (
    <div role="tablist" aria-label={t('tabs.label')} className="dashboard-tabs">
      {VIEWS.filter(([v]) => views.includes(v)).map(([v, key, Glyph]) => {
        const active = v === view;
        return (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(v)}
            className="dashboard-tab db-press"
          >
            <Glyph aria-hidden="true" size={20} weight={active ? 'fill' : 'regular'} />
            {t(key)}
          </button>
        );
      })}
    </div>
  );
}
