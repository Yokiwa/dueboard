import { createLimiter } from '../connectors/limit';
import type { EnrollmentPage, GradeValue, VersionInfo } from '../connectors/brightspace/api';
import { isCurrent, toCourse } from '../connectors/brightspace/map';
import { BS_BASE } from './probe';

/** 'ok' = HTTP 200 with JSON; a number = the HTTP status; 'network' = no answer; 'not_json' = 200 but not JSON. */
export type CheckStatus = number | 'ok' | 'network' | 'not_json';

/**
 * What one course's Brightspace gradebook lets a student read. Counts and statuses only: never a grade value or an
 * item name, so the report can be shared to decide how DueBoard computes course grades.
 */
export interface CourseGradesCheck {
  code: string;
  values: CheckStatus;
  rows: number;
  categoryRows: number;
  graded: number;
  weighted: number;
  final: CheckStatus;
  finalHasPoints: boolean;
  finalHasDisplayed: boolean;
  objects: CheckStatus;
  objectsWithWeight: number;
  categories: CheckStatus;
  setup: CheckStatus;
  /** 'Points', 'Weighted' or 'Formula', from the gradebook setup. */
  gradingSystem: string | null;
}
export interface GradesCheckReport {
  checkedAt: string;
  le: string | null;
  courses: CourseGradesCheck[];
  errors: string[];
}

/** Brightspace's grade object type for a category row (its items are listed next to it). */
const CATEGORY = 9;

async function read(fetchImpl: typeof fetch, url: string): Promise<{ status: CheckStatus; body?: unknown }> {
  let res: Response;
  try {
    res = await fetchImpl(url, { credentials: 'include' });
  } catch {
    return { status: 'network' };
  }
  if (!res.ok) return { status: res.status };
  try {
    return { status: 'ok', body: JSON.parse(await res.text()) };
  } catch {
    return { status: 'not_json' };
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export async function gradesCheck(fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<GradesCheckReport> {
  const now = new Date();
  const report: GradesCheckReport = { checkedAt: now.toISOString(), le: null, courses: [], errors: [] };
  const v = await read(fetchImpl, `${BS_BASE}/d2l/api/versions/`);
  const vers = Array.isArray(v.body) ? (v.body as VersionInfo[]) : [];
  const lp = vers.find((x) => x.ProductCode === 'lp')?.LatestVersion;
  const le = vers.find((x) => x.ProductCode === 'le')?.LatestVersion;
  if (!lp || !le) {
    report.errors.push(`versions: ${v.status}`);
    return report;
  }
  report.le = le;

  const enrollments: EnrollmentPage['Items'] = [];
  let bookmark: string | undefined;
  do {
    const q = bookmark ? `&bookmark=${encodeURIComponent(bookmark)}` : '';
    const page = await read(fetchImpl, `${BS_BASE}/d2l/api/lp/${lp}/enrollments/myenrollments/?orgUnitTypeId=3${q}`);
    const body = page.body as EnrollmentPage | undefined;
    if (page.status !== 'ok' || !Array.isArray(body?.Items)) {
      report.errors.push(`enrollments: ${page.status}`);
      return report;
    }
    enrollments.push(...body.Items);
    bookmark = body.PagingInfo?.HasMoreItems ? body.PagingInfo.Bookmark : undefined;
  } while (bookmark);

  const limit = createLimiter(4);
  const current = enrollments.filter((e) => isCurrent(e, now));
  report.courses = await Promise.all(
    current.map((e) =>
      limit(async (): Promise<CourseGradesCheck> => {
        const base = `${BS_BASE}/d2l/api/le/${le}/${e.OrgUnit.Id}/grades`;
        const [values, final, objects, categories, setup] = await Promise.all([
          read(fetchImpl, `${base}/values/myGradeValues/`),
          read(fetchImpl, `${base}/final/values/myGradeValue`),
          read(fetchImpl, `${base}/`),
          read(fetchImpl, `${base}/categories/`),
          read(fetchImpl, `${base}/setup/`),
        ]);
        const rows = Array.isArray(values.body) ? (values.body as GradeValue[]) : [];
        const items = rows.filter((r) => r.GradeObjectType !== CATEGORY);
        const fin = obj(final.body);
        const objs = Array.isArray(objects.body) ? (objects.body as Record<string, unknown>[]) : [];
        const system = obj(setup.body).GradingSystem;
        return {
          code: toCourse(e, BS_BASE).code ?? e.OrgUnit.Name,
          values: values.status === 'ok' && !Array.isArray(values.body) ? 'not_json' : values.status,
          rows: rows.length,
          categoryRows: rows.length - items.length,
          graded: items.filter((r) => isNum(r.PointsNumerator) || Boolean(r.DisplayedGrade?.trim())).length,
          weighted: items.filter((r) => isNum(r.WeightedDenominator) && r.WeightedDenominator > 0).length,
          final: final.status,
          finalHasPoints: isNum(fin.PointsNumerator),
          finalHasDisplayed: typeof fin.DisplayedGrade === 'string' && fin.DisplayedGrade.trim() !== '',
          objects: objects.status,
          objectsWithWeight: objs.filter((o) => isNum(obj(o).Weight)).length,
          categories: categories.status,
          setup: setup.status,
          gradingSystem: setup.status === 'ok' && typeof system === 'string' ? system : null,
        };
      }),
    ),
  );
  return report;
}

/** One line per course, for "Copy report": counts and statuses only. */
export function gradesReportText(r: GradesCheckReport): string {
  const lines = [`DueBoard grades check · ${r.checkedAt} · le ${r.le ?? '?'}`];
  for (const c of r.courses) {
    lines.push(
      `${c.code}: values ${c.values} (rows ${c.rows}, category rows ${c.categoryRows}, graded ${c.graded}, weighted ${c.weighted})` +
        ` · final ${c.final} (points ${c.finalHasPoints ? 'yes' : 'no'}, displayed ${c.finalHasDisplayed ? 'yes' : 'no'})` +
        ` · objects ${c.objects} (with weight ${c.objectsWithWeight}) · categories ${c.categories}` +
        ` · setup ${c.setup} (${c.gradingSystem ?? 'unknown'})`,
    );
  }
  for (const e of r.errors) lines.push(`error: ${e}`);
  return lines.join('\n');
}
