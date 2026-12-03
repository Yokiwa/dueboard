import { describe, it, expect } from 'vitest';
import { gradesCheck, gradesReportText } from '../../src/diagnostics/gradesCheck';
import { fakeFetch, type FakeRoute } from '../helpers/fakeFetch';

const BS = 'https://purdue.brightspace.com';
const LE = `${BS}/d2l/api/le/1.80/101`;
const versions = [
  { ProductCode: 'lp', LatestVersion: '1.47', SupportedVersions: ['1.46', '1.47'] },
  { ProductCode: 'le', LatestVersion: '1.80', SupportedVersions: ['1.79', '1.80'] },
];
const enrollments = {
  PagingInfo: { Bookmark: '', HasMoreItems: false },
  Items: [{ OrgUnit: { Id: 101, Name: 'CS 18000 Problem Solving', Code: 'CS 18000' }, Access: { IsActive: true, CanAccess: true } }],
};
const values = [
  { GradeObjectIdentifier: '1', GradeObjectName: 'Homework category', GradeObjectType: 9, PointsNumerator: null, PointsDenominator: null, WeightedNumerator: 16, WeightedDenominator: 20, DisplayedGrade: null },
  { GradeObjectIdentifier: '2', GradeObjectName: 'Homework 1 secret', GradeObjectType: 1, PointsNumerator: 8, PointsDenominator: 10, WeightedNumerator: 8, WeightedDenominator: 10, DisplayedGrade: '8 / 10' },
  { GradeObjectIdentifier: '3', GradeObjectName: 'Homework 2 secret', GradeObjectType: 1, PointsNumerator: 8, PointsDenominator: 10, WeightedNumerator: 8, WeightedDenominator: 10, DisplayedGrade: '8/10' },
  { GradeObjectIdentifier: '4', GradeObjectName: 'Exam 1 secret', GradeObjectType: 1, PointsNumerator: null, PointsDenominator: 100, WeightedNumerator: null, WeightedDenominator: null, DisplayedGrade: null },
];

function routes(over: Record<string, FakeRoute> = {}): Record<string, FakeRoute> {
  return {
    [`${BS}/d2l/api/versions/`]: { body: versions },
    [`${BS}/d2l/api/lp/1.47/enrollments/myenrollments/`]: { body: enrollments },
    [`${LE}/grades/values/myGradeValues/`]: { body: values },
    [`${LE}/grades/final/values/myGradeValue`]: { status: 403, body: '' },
    [`${LE}/grades/`]: { body: [{ Id: 2, Name: 'Homework 1 secret', Weight: 10 }, { Id: 3, Name: 'Homework 2 secret', Weight: 10 }, { Id: 4, Name: 'Exam 1 secret' }] },
    [`${LE}/grades/categories/`]: { status: 404, body: '' },
    [`${LE}/grades/setup/`]: { body: { GradingSystem: 'Weighted', IsNullGradeZero: false } },
    ...over,
  };
}

describe('gradesCheck', () => {
  it('counts rows, category rows, graded and weighted rows without reading values', async () => {
    const r = await gradesCheck(fakeFetch(routes()).impl);
    expect(r.courses).toHaveLength(1);
    expect(r.courses[0]).toMatchObject({ code: 'CS 18000', values: 'ok', rows: 4, categoryRows: 1, graded: 2, weighted: 2 });
  });

  it("reports each route's status on its own", async () => {
    const r = await gradesCheck(fakeFetch(routes()).impl);
    expect(r.courses[0]).toMatchObject({ final: 403, objects: 'ok', objectsWithWeight: 2, categories: 404, setup: 'ok', gradingSystem: 'Weighted' });
    expect(r.le).toBe('1.80');
  });

  it('final grade: says which fields are present', async () => {
    const r = await gradesCheck(fakeFetch(routes({ [`${LE}/grades/final/values/myGradeValue`]: { body: { PointsNumerator: null, DisplayedGrade: 'A-' } } })).impl);
    expect(r.courses[0]).toMatchObject({ final: 'ok', finalHasPoints: false, finalHasDisplayed: true });
  });

  it('report text has no grade values or item names', async () => {
    const r = await gradesCheck(fakeFetch(routes({ [`${LE}/grades/final/values/myGradeValue`]: { body: { PointsNumerator: null, DisplayedGrade: 'A-' } } })).impl);
    const text = gradesReportText(r);
    for (const leak of ['8 / 10', '8/10', 'A-', 'secret', 'Homework category']) expect(text).not.toContain(leak);
    expect(text).toContain('CS 18000');
    const forbidden = gradesReportText(await gradesCheck(fakeFetch(routes()).impl));
    expect(forbidden).toContain('403');
  });

  it('signed out: versions or enrollments failing gives an error line and no courses', async () => {
    const r = await gradesCheck(fakeFetch(routes({ [`${BS}/d2l/api/lp/1.47/enrollments/myenrollments/`]: { status: 403, body: '' } })).impl);
    expect(r.courses).toEqual([]);
    expect(r.errors).toHaveLength(1);
  });

  it('a route that answers 200 with a page instead of JSON says not_json', async () => {
    const r = await gradesCheck(fakeFetch(routes({ [`${LE}/grades/setup/`]: { body: '<html>sign in</html>' } })).impl);
    expect(r.courses[0]).toMatchObject({ setup: 'not_json', gradingSystem: null });
  });
});
