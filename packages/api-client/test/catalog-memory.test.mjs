import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { catalogMemoryOptions, loadAllPages, loadCatalogSnapshot, normalizeProductSearch, paginateProducts, selectCatalogProducts } from '../dist/catalog-memory.js';

test('normalizes Vietnamese and whitespace while preserving literal wildcard characters', () => {
  assert.equal(normalizeProductSearch('  ĐỎ   dưỡng  % _  '), 'do duong % _');
});

test('loads every page with no search/filter parameters and publishes only a complete list', async () => {
  const values = Array.from({ length: 205 }, (_, i) => ({ id: String(i) }));
  const calls = [];
  const result = await loadAllPages(async query => {
    calls.push(query);
    return { data: values.slice((query.page - 1) * 100, query.page * 100), meta: { page: query.page, limit: 100, total: 205, totalPages: 3 } };
  });
  assert.equal(result.length, 205);
  assert.equal(result[204], values[204]);
  assert.deepEqual(calls.map(q => q.page), [1, 2, 3]);
  assert(calls.every(q => Object.keys(q).sort().join() === 'limit,page,sortBy,sortOrder'));
});

test('rejects failed, partial, duplicate and changing pages', async () => {
  await assert.rejects(loadAllPages(async () => { throw new Error('offline'); }), /offline/);
  await assert.rejects(loadAllPages(async () => ({ data: [], meta: { page: 1, limit: 100, total: 1, totalPages: 1 } })), /đầy đủ/);
  await assert.rejects(loadAllPages(async () => ({ data: [{id: 'a'}, {id: 'a'}], meta: { page: 1, limit: 100, total: 2, totalPages: 1 } })), /thay đổi/);
  await assert.rejects(loadAllPages(async q => ({ data: Array.from({length: 100}, (_,i) => ({id: String(i)})),
    meta: {page: q.page, limit: 100, total: q.page === 1 ? 101 : 102, totalPages: 2} })), /thay đổi/);
  assert.deepEqual(await loadAllPages(async () => ({data: [], meta: {page: 1, limit: 100, total: 0, totalPages: 0}})), []);
});

test('searches the entire snapshot by name/code/SKU/brand without mutating rows', () => {
  const products = Object.freeze([
    Object.freeze({id: '1', code: 'SP100', name: 'ĐỎ %', searchSkus: ['SKU901'], categoryId: 'c', brandId: 'b', isFeatured: true, priceFrom: '9007199254740993'}),
    Object.freeze({id: '2', code: 'SP99', name: 'Xanh _', searchSkus: ['SKU902'], categoryId: 'd', brandId: 'b', isFeatured: false, priceFrom: '9007199254740992'}),
  ]);
  const catalog = {products, categories: [], brands: [], index: new Map([
    ['1', ['do %', 'sp100', 'sku901', 'thuong hieu']], ['2', ['xanh _', 'sp99', 'sku902', 'thuong hieu']],
  ])};
  for (const search of ['  đỏ % ', 'SP100', 'sku901']) assert.deepEqual(selectCatalogProducts(catalog, {search}), [products[0]]);
  assert.equal(selectCatalogProducts(catalog, {search: 'THƯƠNG HIỆU'}).length, 2);
  assert.equal(selectCatalogProducts(catalog, {search: '%'}).length, 1);
  assert.equal(selectCatalogProducts(catalog, {search: '_'}).length, 1);
  assert.equal(selectCatalogProducts(catalog, {search: 'absent'}).length, 0);
  assert.deepEqual(selectCatalogProducts(catalog, {sortBy: 'code', sortOrder: 'asc'}), [products[1], products[0]]);
  assert.deepEqual(selectCatalogProducts(catalog, {sortBy: 'priceFrom', sortOrder: 'asc'}), [products[1], products[0]]);
  assert.deepEqual(selectCatalogProducts(catalog, {categoryId: 'c', isFeatured: true}), [products[0]]);
  assert.equal(products[0].id, '1');
  assert.equal(paginateProducts(selectCatalogProducts(catalog, {}), 2, 1).data[0], products[1]);
  assert.equal(paginateProducts([], 99, 16).meta.page, 1);
});

test('builds the index once with admin brand mapping and rejects missing SKU search projections', async () => {
  const page = data => async () => ({data, meta: {page: 1, limit: 100, total: data.length, totalPages: data.length ? 1 : 0}});
  const p = {id: 'p', code: 'SP01', name: 'A', categoryId: 'c', brandId: 'b', isFeatured: false, searchSkus: []};
  const readers = {products: page([p]), categories: page([]), brands: page([{id: 'b', name: 'Thương hiệu Đỏ'}])};
  const catalog = await loadCatalogSnapshot(readers);
  assert.equal(selectCatalogProducts(catalog, {search: 'thuong hieu do'})[0], p);
  await assert.rejects(loadCatalogSnapshot({...readers, products: page([{...p, searchSkus: undefined}])}), /SKU/);
});

test('deduplicates concurrent loads, reuses fresh cache, refreshes stale cache and retains data on failure', async () => {
  const { QueryClient } = createRequire(new URL('../../../frontend/storefront/package.json', import.meta.url))('@tanstack/react-query');
  const client = new QueryClient();
  let count = 0;
  const key = ['public-catalog-memory'];
  const options = {...catalogMemoryOptions, queryKey: key, queryFn: async () => { count++; return ['complete']; }};
  try {
    const [first, second] = await Promise.all([client.fetchQuery(options), client.fetchQuery(options)]);
    assert.equal(count, 1); assert.equal(first, second);
    await client.fetchQuery(options); assert.equal(count, 1);
    client.setQueryData(key, first, {updatedAt: Date.now() - 5 * 60_000 - 1});
    await client.fetchQuery(options); assert.equal(count, 2);
    await assert.rejects(client.fetchQuery({...options, staleTime: 0, retry: false, queryFn: async () => { throw new Error('offline'); }}), /offline/);
    assert.deepEqual(client.getQueryData(key), ['complete']);
    client.clear(); assert.equal(client.getQueryData(key), undefined);
  } finally { client.clear(); }
});
