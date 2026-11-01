import test from 'node:test';
import assert from 'node:assert/strict';
import { advancedFilterFields, operatorsFor, validateAdvancedFilter, matchesAdvancedFilter, compareFilterCodes, serializeAdvancedFilter } from '../dist/index.js';

const condition = (field, operator, value, not) => ({ kind: 'condition', field, operator, ...(value === undefined ? {} : { value }), ...(not === undefined ? {} : { not }) });
test('advanced filters preserve integer precision, boundaries and signed quantities', () => {
  for (const [operator, expected] of [['eq', true], ['ne', false], ['gt', false], ['gte', true], ['lt', false], ['lte', true]]) {
    assert.equal(matchesAdvancedFilter('invoices', condition('totalAmount', operator, '9007199254740993'), { totalAmount: '9007199254740993' }), expected);
  }
  assert.equal(matchesAdvancedFilter('invoices', condition('totalAmount', 'gt', '9007199254740992'), { totalAmount: '9007199254740993' }), true);
  assert.equal(matchesAdvancedFilter('movements', condition('quantityDelta', 'lt', '0'), { quantityDelta: -1 }), true);
  assert.equal(compareFilterCodes('HD100', 'HD99'), 1);
  assert.equal(compareFilterCodes('HD01', 'hd01'), 0);
});
test('AND/OR, group NOT and condition NOT have explicit two-valued null semantics', () => {
  const greater = condition('totalAmount', 'gt', '10');
  const lower = condition('totalAmount', 'lt', '20');
  const group = { kind: 'group', logic: 'AND', children: [greater, lower] };
  assert.equal(matchesAdvancedFilter('invoices', group, { totalAmount: '15' }), true);
  assert.equal(matchesAdvancedFilter('invoices', { ...group, not: true }, { totalAmount: '15' }), false);
  assert.equal(matchesAdvancedFilter('invoices', { ...group, logic: 'OR' }, { totalAmount: '25' }), true);
  assert.equal(matchesAdvancedFilter('invoices', condition('issuedAt', 'ne', '2026-10-29'), { issuedAt: null }), false);
  assert.equal(matchesAdvancedFilter('invoices', condition('issuedAt', 'eq', '2026-10-29', true), { issuedAt: null }), true);
  assert.equal(matchesAdvancedFilter('accounts', condition('roleCode', 'ne', 'ADMIN'), { roleCode: [] }), true);
});
test('dates compare Vietnam calendar days and text preserves accents and literal wildcard characters', () => {
  const filter = condition('issuedAt', 'eq', '2026-10-29');
  assert.equal(matchesAdvancedFilter('invoices', filter, { issuedAt: '2026-10-28T17:00:00Z' }), true);
  assert.equal(matchesAdvancedFilter('invoices', filter, { issuedAt: '2026-10-29T17:00:00Z' }), false);
  assert.equal(matchesAdvancedFilter('categories', condition('name', 'eq', 'ĐỎ'), { name: 'đỏ' }), true);
  assert.equal(matchesAdvancedFilter('categories', condition('name', 'eq', 'do'), { name: 'đỏ' }), false);
  assert.equal(matchesAdvancedFilter('categories', condition('name', 'contains', '%_'), { name: 'a%_b' }), true);
  assert.equal(matchesAdvancedFilter('categories', condition('name', 'contains', '%_'), { name: 'abc' }), false);
});
test('all resource vocabularies validate every supported operator and enforce field types', () => {
  for (const [resource, fields] of Object.entries(advancedFilterFields)) for (const field of fields) for (const operator of operatorsFor(field)) {
    const value = ['isNull', 'notNull'].includes(operator) ? undefined : field.options?.[0].value ?? (field.kind === 'boolean' ? false : field.kind === 'date' ? '2026-10-29' : ['money', 'integer'].includes(field.kind) ? '0' : 'a');
    validateAdvancedFilter(resource, condition(field.key, operator, value));
  }
  for (const invalid of [condition('password', 'eq', 'x'), condition('status', 'gt', 'POSTED'), condition('totalAmount', 'eq', '1.5'), condition('totalAmount', 'eq', 1), condition('issuedAt', 'eq', '2026-02-30'), { ...condition('totalAmount', 'eq', '1'), sql: 'true' }]) assert.throws(() => validateAdvancedFilter('invoices', invalid));
  assert.throws(() => validateAdvancedFilter('invoices', { kind: 'group', logic: 'AND', children: [] }));
  const leaf = condition('totalAmount', 'eq', '1');
  assert.throws(() => validateAdvancedFilter('invoices', { kind: 'group', logic: 'AND', children: Array.from({ length: 21 }, () => leaf) }));
  let deep = leaf; for (let i = 0; i < 4; i++) deep = { kind: 'group', logic: 'AND', children: [deep] };
  assert.throws(() => validateAdvancedFilter('invoices', deep));
  assert.throws(() => validateAdvancedFilter('categories', condition('name', 'contains', 'Đ'.repeat(1000))));
});
test('filter serialization preserves types and the complete tree', () => {
  const filter = {kind: 'group', logic: 'AND', children: [condition('totalAmount', 'gte', '100')]};
  assert.deepEqual(JSON.parse(serializeAdvancedFilter(filter)), filter);
});
