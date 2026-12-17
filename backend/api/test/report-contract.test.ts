import { Contract } from '../src/core/contract';
describe('Document report contract and native shared runtime', () => {
  it('registers four matrix reports and removes all old report routes', () => {
    const contract = new Contract();
    const paths = new Set(contract.routes.map(route => route.path));
    for (const type of ['summary','employees','customers','products']) expect(paths.has('/admin/reports/' + type)).toBe(true);
    for (const type of ['sales','payments','inventory','purchases','promotions','activity']) expect(paths.has('/admin/reports/' + type)).toBe(false);
    const route = contract.routes.find(route => route.path === '/admin/reports/summary')!;
    expect(() => contract.validate(route.query, {grain:'YEAR',fromYear:2024,toYear:2026})).not.toThrow();
    expect(() => contract.validate(route.query, {compareFrom:'2024-01-01T00:00:00Z'})).toThrow();
  });
  it('loads the shared native ESM calendar validator', async () => {
    const {normalizeReportQuery} = await import('@halora/api-client');
    expect(normalizeReportQuery('summary',{grain:'MONTH',year:2024}).periods[1].to).toBe('2024-02-29');
  });
});
