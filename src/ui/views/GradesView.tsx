import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Eye, EyeSlash, GraduationCap, PencilSimple } from '@phosphor-icons/react';
import type { Dashboard } from '../../core/dashboard';
import { CATEGORIES, DEFAULT_CUTOFFS, LETTERS, displayLetter, type CourseOverride, type Cutoffs, type GradeSource } from '../../core/grades';
import { DEFAULT_CREDITS, gradesOverview, type CourseGradeLine } from '../../core/gradesOverview';
import type { StoreShape } from '../../core/types';
import { updateGrades } from '../../storage/store';
import { field, iconBtn, label, primaryBtn, secondaryBtn } from '../forms';
import { useT, type MessageKey } from '../i18n';

const MASK = '•••';
const SOURCE_LABEL: Record<GradeSource, MessageKey> = {
  manual: 'grades.source.manual',
  final: 'grades.source.final',
  weighted: 'grades.source.weighted',
  weights: 'grades.source.weights',
  points: 'grades.source.points',
  none: 'grades.source.none',
};

/** A typed number, '' for empty, or null when it is not a number within [min, max]. */
function readNumber(text: string, min: number, max: number): number | '' | null {
  const s = text.trim();
  if (s === '') return '';
  const n = Number(s);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
const shown = (n: number | undefined | null) => (typeof n === 'number' ? String(n) : '');

/**
 * The cutoffs the student typed, or null when one is not a number from 0 to 100 or the letters (typed or default) do
 * not go strictly down from A+ to D−.
 */
function readCutoffs(text: Record<string, string>): Cutoffs | null {
  const typed: Cutoffs = {};
  let above = Infinity;
  for (const l of LETTERS) {
    const n = readNumber(text[l] ?? '', 0, 100);
    if (n === null) return null;
    if (n !== '') typed[l] = n;
    const effective = n === '' ? DEFAULT_CUTOFFS[l] : n;
    if (effective >= above) return null;
    above = effective;
  }
  return typed;
}

/**
 * Each course's current grade and the semester and cumulative GPA, all estimates. Numbers are hidden until "Show
 * grades" is pressed, and hidden again when the tab is left or the page is hidden. Grades show nowhere else.
 */
export function GradesView({ dashboard, store, now }: { dashboard: Dashboard; store: StoreShape; now: Date }) {
  const t = useT();
  const [masked, setMasked] = useState(true);
  const day = now.toDateString();
  // Worked out again per day, not on every clock tick.
  const overview = useMemo(() => gradesOverview(dashboard, store, now), [dashboard, store, day]);
  const [setupOpen, setSetupOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === 'hidden') setMasked(true);
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);

  const num = (text: string) => (masked ? MASK : text);
  const gpaText = (g: number | null) => (g === null ? '—' : num(g.toFixed(2)));
  const showSetup = setupOpen || (overview.needsCredits && overview.courses.length > 0);

  return (
    <section className="db-rise flex flex-col gap-6 rounded-2xl border border-db-border bg-db-surface p-6 shadow-sm" data-testid="grades">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          {!overview.needsCredits && (
            <p className="m-0 flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <span className="caption-2 text-db-muted">
                {t('grades.semester')} <strong className="title-3 text-db-text" data-testid="semester-gpa">{gpaText(overview.semester.gpa)}</strong>
              </span>
              {overview.cumulative !== null && (
                <span className="caption-2 text-db-muted">
                  {t('grades.cumulative')} <strong className="title-3 text-db-text" data-testid="cumulative-gpa">{gpaText(overview.cumulative)}</strong>
                </span>
              )}
            </p>
          )}
          <p className="m-0 caption-5 text-db-faint">{t('grades.disclaimer')}</p>
        </div>
        <div className="flex gap-2">
          {!showSetup && overview.courses.length > 0 && (
            <button type="button" className={secondaryBtn} onClick={() => setSetupOpen(true)}>
              {t('grades.setupOpen')}
            </button>
          )}
          <button type="button" className={secondaryBtn} aria-pressed={!masked} onClick={() => setMasked((m) => !m)}>
            {masked ? <Eye aria-hidden="true" size={16} /> : <EyeSlash aria-hidden="true" size={16} />}
            {t(masked ? 'grades.show' : 'grades.hide')}
          </button>
        </div>
      </div>

      {/* Keyed on masking: an open form starts over when grades are shown or hidden, so it never shows a hidden value and never saves one it did not show. */}
      {showSetup && <CreditsSetup key={String(masked)} lines={overview.courses} store={store} masked={masked} onDone={() => setSetupOpen(false)} />}

      {overview.courses.length === 0 ? (
        <Empty text={t('grades.noCourses')} />
      ) : (
        <>
          {!overview.anyGrade && <p className="m-0 body-6 text-db-muted">{t('grades.empty')}</p>}
          <ul className="m-0 flex list-none flex-col p-0">
            {overview.courses.map((line) => (
              <li key={line.ou} className="flex flex-col gap-3 border-t border-db-border-soft py-3 first:border-t-0">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: line.course.color }} />
                  <div className="flex min-w-0 grow flex-col gap-0.5">
                    <span className="truncate title-4 text-db-text">{line.course.code}</span>
                    <span className="caption-5 text-db-faint">{t(SOURCE_LABEL[line.grade.source])}</span>
                  </div>
                  <span className="body-3 tabular-nums text-db-text" data-testid={`percent-${line.ou}`}>
                    {line.grade.percent === null ? (line.grade.letter ? '' : '—') : num(`${line.grade.percent.toFixed(1)}%`)}
                  </span>
                  <span className="w-8 text-right title-4 text-db-text" data-testid={`letter-${line.ou}`}>
                    {line.grade.letter ? num(displayLetter(line.grade.letter)) : ''}
                  </span>
                  <button
                    type="button"
                    className={iconBtn}
                    aria-label={t('grades.edit', { course: line.course.code })}
                    aria-expanded={editing === line.ou}
                    onClick={() => setEditing(editing === line.ou ? null : line.ou)}
                  >
                    <PencilSimple aria-hidden="true" size={16} />
                  </button>
                </div>
                {editing === line.ou && (
                  <EditCourse key={String(masked)} line={line} override={store.grades.overrides[line.ou]} masked={masked} onDone={() => setEditing(null)} />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <span aria-hidden="true" className="inline-flex size-12 items-center justify-center rounded-2xl bg-db-accent-soft text-db-accent">
        <GraduationCap size={24} weight="fill" />
      </span>
      <p className="m-0 body-3 text-db-muted">{text}</p>
    </div>
  );
}

/** Credit hours per course (prefilled 3) and the GPA and credits from before this semester. */
function CreditsSetup({ lines, store, masked, onDone }: { lines: CourseGradeLine[]; store: StoreShape; masked: boolean; onDone(): void }) {
  const t = useT();
  const [credits, setCredits] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((l) => [l.ou, String(l.credits ?? DEFAULT_CREDITS)])),
  );
  const hiddenGpa = masked && store.grades.prior !== undefined;
  const [gpa, setGpa] = useState(hiddenGpa ? '' : shown(store.grades.prior?.gpa));
  const [priorCredits, setPriorCredits] = useState(shown(store.grades.prior?.credits));
  const [invalid, setInvalid] = useState(false);

  const save = (e: FormEvent) => {
    e.preventDefault();
    const read = lines.map((l) => [l.ou, readNumber(credits[l.ou] ?? '', 0, 30)] as const);
    // A hidden past GPA was not shown in the field, so an empty field then keeps it.
    const g = hiddenGpa && gpa.trim() === '' ? store.grades.prior!.gpa : readNumber(gpa, 0, 4);
    const c = readNumber(priorCredits, 0, 400);
    if (read.some(([, n]) => n === null || n === '') || g === null || c === null || (g === '') !== (c === '')) {
      setInvalid(true);
      return;
    }
    void updateGrades((s) => {
      const next = { ...s, credits: { ...s.credits, ...Object.fromEntries(read as [string, number][]) } };
      if (g === '' || c === '') delete next.prior;
      else if (g !== s.prior?.gpa || c !== s.prior?.credits) next.prior = { gpa: g, credits: c, from: 'typed', at: new Date().toISOString() };
      return next;
    }).then(onDone);
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4 rounded-xl border border-db-border-soft p-4" aria-label={t('grades.setupOpen')}>
      <p className="m-0 body-6 text-db-muted">{t('grades.setupIntro')}</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
        {lines.map((l) => (
          <label key={l.ou} className={label}>
            <span aria-hidden="true">{l.course.code}</span>
            <input
              className={field}
              inputMode="decimal"
              aria-label={t('grades.credits', { course: l.course.code })}
              value={credits[l.ou] ?? ''}
              onChange={(e) => setCredits({ ...credits, [l.ou]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <label className={label}>
          {t('grades.priorGpa')}
          <input className={field} inputMode="decimal" value={gpa} placeholder={hiddenGpa ? MASK : ''} onChange={(e) => setGpa(e.target.value)} />
        </label>
        <label className={label}>
          {t('grades.priorCredits')}
          <input className={field} inputMode="decimal" value={priorCredits} onChange={(e) => setPriorCredits(e.target.value)} />
        </label>
      </div>
      <p className="m-0 caption-5 text-db-faint">{t('grades.priorHint')}</p>
      {invalid && <p role="alert" className="m-0 caption-3 text-db-urgent-fg">{t('grades.invalid')}</p>}
      <div className="flex gap-2">
        <button type="submit" className={primaryBtn}>{t('grades.save')}</button>
        {lines.every((l) => l.credits !== null) && (
          <button type="button" className={secondaryBtn} onClick={onDone}>{t('grades.cancel')}</button>
        )}
      </div>
    </form>
  );
}

/** The student's own % and category weights for one course. Never overwritten by a sync; Reset goes back to automatic. */
function EditCourse({ line, override, masked, onDone }: { line: CourseGradeLine; override: CourseOverride | undefined; masked: boolean; onDone(): void }) {
  const t = useT();
  const [percent, setPercent] = useState(masked ? '' : shown(override?.percent));
  const [weights, setWeights] = useState<Record<string, string>>(() =>
    Object.fromEntries(CATEGORIES.map((c) => [c, shown(override?.weights?.[c])])),
  );
  const [cutoffs, setCutoffs] = useState<Record<string, string>>(() =>
    Object.fromEntries(LETTERS.map((l) => [l, shown(override?.cutoffs?.[l])])),
  );
  const [invalid, setInvalid] = useState<MessageKey | null>(null);
  const [cutoffsOpen, setCutoffsOpen] = useState(() => override?.cutoffs !== undefined);
  const read = CATEGORIES.map((c) => [c, readNumber(weights[c] ?? '', 0, 100)] as const);
  const total = read.reduce((a, [, n]) => a + (typeof n === 'number' ? n : 0), 0);

  const save = (e: FormEvent) => {
    e.preventDefault();
    const p = readNumber(percent, 0, 150);
    if (p === null || read.some(([, n]) => n === null)) {
      setInvalid('grades.invalid');
      return;
    }
    const typed = readCutoffs(cutoffs);
    if (!typed) {
      setInvalid('grades.invalidCutoffs');
      setCutoffsOpen(true);
      return;
    }
    const w = Object.fromEntries(read.filter(([, n]) => typeof n === 'number' && n > 0)) as Record<string, number>;
    void updateGrades((s) => {
      const o: CourseOverride = { ...s.overrides[line.ou] };
      // A hidden grade was not shown in the field, so an empty field then keeps it.
      if (p !== '') o.percent = p;
      else if (!masked) delete o.percent;
      if (Object.keys(w).length) o.weights = w;
      else delete o.weights;
      if (Object.keys(typed).length) o.cutoffs = typed;
      else delete o.cutoffs;
      const overrides = { ...s.overrides };
      if (Object.keys(o).length) overrides[line.ou] = o;
      else delete overrides[line.ou];
      return { ...s, overrides };
    }).then(onDone);
  };
  const reset = () => {
    void updateGrades((s) => {
      const overrides = { ...s.overrides };
      delete overrides[line.ou];
      return { ...s, overrides };
    }).then(onDone);
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4 rounded-xl border border-db-border-soft p-4" aria-label={t('grades.editTitle', { course: line.course.code })}>
      <label className={label}>
        {t('grades.percent')}
        <input className={`${field} max-w-40`} inputMode="decimal" value={percent} placeholder={masked && override?.percent !== undefined ? MASK : ''} onChange={(e) => setPercent(e.target.value)} />
      </label>
      <p className="m-0 -mt-2 caption-5 text-db-faint">{t('grades.percentHint')}</p>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 caption-3 text-db-muted">{t('grades.weights')}</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
          {CATEGORIES.map((c) => (
            <label key={c} className={label}>
              {t(`grades.cat.${c}` as MessageKey)}
              <input className={field} inputMode="decimal" value={weights[c] ?? ''} onChange={(e) => setWeights({ ...weights, [c]: e.target.value })} />
            </label>
          ))}
        </div>
        <p className="m-0 caption-5 text-db-faint">
          {total > 0 ? t('grades.weightsSum', { n: Math.round(total * 10) / 10 }) : t('grades.weightsHint')}
        </p>
      </fieldset>
      <details className="group" open={cutoffsOpen} onToggle={(e) => setCutoffsOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer caption-3 text-db-muted">{t('grades.cutoffs')}</summary>
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-3">
          {LETTERS.map((l) => (
            <label key={l} className={label}>
              {displayLetter(l)}
              <input className={field} inputMode="decimal" placeholder={String(DEFAULT_CUTOFFS[l])} value={cutoffs[l] ?? ''} onChange={(e) => setCutoffs({ ...cutoffs, [l]: e.target.value })} />
            </label>
          ))}
        </div>
        <p className="m-0 mt-2 caption-5 text-db-faint">{t('grades.cutoffsHint')}</p>
      </details>
      {invalid && <p role="alert" className="m-0 caption-3 text-db-urgent-fg">{t(invalid)}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryBtn}>{t('grades.save')}</button>
        <button type="button" className={secondaryBtn} onClick={onDone}>{t('grades.cancel')}</button>
        {override && (
          <button type="button" className={secondaryBtn} onClick={reset}>{t('grades.reset')}</button>
        )}
      </div>
    </form>
  );
}
