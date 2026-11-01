import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReportQuery, isReportDate, validateReportSnapshot } from '../dist/index.js';

test('report calendar periods include full leap days, quarters and up to ten years', () => {
  const month = normalizeReportQuery('summary', { grain: 'MONTH', year: 2024 });
  assert.equal(month.periods.length, 12); assert.equal(month.periods[1].to, '2024-02-29');
  assert.equal(normalizeReportQuery('summary', { grain: 'MONTH', year: 2100 }).periods[1].to, '2100-02-28');
  assert.equal(normalizeReportQuery('summary', { grain: 'MONTH', year: 2000 }).periods[1].to, '2000-02-29');
  assert.deepEqual(normalizeReportQuery('summary', { grain: 'QUARTER', year: 2026 }).periods.map(p => p.key), ['2026-Q1','2026-Q2','2026-Q3','2026-Q4']);
  assert.equal(normalizeReportQuery('products', { grain: 'YEAR', fromYear: 2017, toYear: 2026 }).periods.length, 10);
  assert.deepEqual(normalizeReportQuery('employees', {}, 2026).periods.map(p => p.key), ['2024','2025','2026']);
  assert.equal(normalizeReportQuery('summary', { grain: 'RANGE', from: '2026-10-29', to: '2026-10-29' }).periods.length, 1);
});
test('report query rejects invalid calendar dates, mixed parameters, sources and removed modes', () => {
  assert.equal(isReportDate('2026-02-30'), false); assert.equal(isReportDate('2024-02-29'), true);
  for (const [type, query] of [
    ['summary',{grain:'RANGE',from:'2026-10-30',to:'2026-10-29'}], ['summary',{grain:'RANGE',from:'2026-02-30',to:'2026-03-01'}],
    ['employees',{grain:'QUARTER',year:2026}], ['customers',{source:'GOODS_RECEIPT'}], ['summary',{source:'INVOICE'}],
    ['products',{grain:'MONTH',year:2026}], ['products',{grain:'YEAR',fromYear:2016,toYear:2026}], ['summary',{grain:'QUARTER',year:2026,from:'2026-01-01'}], ['sales',{}],
  ]) assert.throws(() => normalizeReportQuery(type, query));
  assert.throws(() => validateReportSnapshot({type:'summary'}));
});
