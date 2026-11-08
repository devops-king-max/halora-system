import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyCustomerProductFilters, validateCustomerProductFilters, matchingProductPriceRange, readCustomerProductFilters,
  writeCustomerProductFilters, customerFilterChips, removeCustomerFilter, loadCatalogSnapshot, selectCatalogProducts, paginateProducts, normalizeProductSearch } from '../dist/index.js';
import { customerPriceOptions, matchingPublicFilterVariants, withCustomerPriceMode } from '../dist/index.js';

const c1 = '00000000-0000-4000-8000-000000000001', c2 = '00000000-0000-4000-8000-000000000002';
const b1 = '00000000-0000-4000-8000-000000000003', b2 = '00000000-0000-4000-8000-000000000004';
const variant = (discountedPrice, inStock) => ({ discountedPrice, inStock });
const product = (id, filterVariants, more = {}) => Object.freeze({ id, code: 'SP' + id, name: 'Sản phẩm ' + id, searchSkus: [], isFeatured: false, categoryId: c1, brandId: b1, filterVariants, ...more });
function catalog(products) { return { products, categories: [], brands: [], index: new Map(products.map(row => [row.id, [normalizeProductSearch(row.name)]])) }; }

test('requires a single variant satisfying both inclusive price bounds and stock', () => {
  const rows = [product('1', [variant('100000', false), variant('900000', true)]),
    product('2', [variant('500000', false), variant('900000', true)]),
    product('3', [variant('500000', true)]), product('4', [])];
  const snapshot = catalog(rows), query = { minPrice: '400000', maxPrice: '600000' };
  assert.deepEqual(selectCatalogProducts(snapshot, query), [rows[1], rows[2]]);
  assert.deepEqual(selectCatalogProducts(snapshot, { ...query, inStock: true }), [rows[2]]);
  assert.deepEqual(selectCatalogProducts(snapshot, { minPrice: '500000', maxPrice: '500000', inStock: true }), [rows[2]]);
  assert.deepEqual(selectCatalogProducts(snapshot, { maxPrice: '100000' }), [rows[0]]);
  assert.equal(selectCatalogProducts(snapshot, {}).length, 4);
  assert.equal(paginateProducts(selectCatalogProducts(snapshot, query), 2, 1).data[0], rows[2]);
  assert.equal(selectCatalogProducts(catalog([product('0', [variant('0', true)])]), { minPrice: '0', maxPrice: '0', inStock: true }).length, 1);
});
test('combines multiple categories/brands, exclusions, keyword and featured filters without mutating products', () => {
  const rows = [product('1', [], { isFeatured: true }), product('2', [], { categoryId: c2, brandId: b2 }), product('3', [], { brandId: b2 })];
  const snapshot = catalog(rows);
  assert.equal(selectCatalogProducts(snapshot, { categoryIds: [c1, c2], brandIds: [b1, b2] }).length, 3);
  assert.deepEqual(selectCatalogProducts(snapshot, { categoryIds: [c1], excludedBrandIds: [b2] }), [rows[0]]);
  assert.equal(selectCatalogProducts(snapshot, { categoryIds: [c1], excludedCategoryIds: [c1] }).length, 0);
  assert.deepEqual(selectCatalogProducts(snapshot, { brandIds: [b1, b2], search: 'Sản phẩm 1', isFeatured: true }), [rows[0]]);
  assert.equal(rows[0].categoryId, c1);
});
test('preserves exact large integer prices and derives a price hint from matching variants', () => {
  const variants = [variant('9007199254740992', true), variant('9007199254740993', true), variant('9007199254740994', false)];
  const query = { minPrice: '9007199254740993', inStock: true };
  assert.deepEqual(matchingProductPriceRange(variants, query), { min: '9007199254740993', max: '9007199254740993' });
  assert.equal(matchingProductPriceRange(variants, {}), undefined);
  assert.deepEqual(validateCustomerProductFilters({ minPrice: '0000' }).minPrice, '0');
});
test('invalid prices, reversed ranges and malformed URL filters do not silently broaden results', () => {
  for (const minPrice of ['-1', '1.5', '1e3', '9000000000000000000']) assert.throws(() => validateCustomerProductFilters({ minPrice }), /số tiền/);
  assert.throws(() => validateCustomerProductFilters({ minPrice: '2', maxPrice: '1' }), /Giá thấp nhất/);
  assert.throws(() => readCustomerProductFilters(new URLSearchParams('inStock=unknown')), /không hợp lệ/);
  assert.throws(() => readCustomerProductFilters(new URLSearchParams('categoryId=bad')), /không hợp lệ/);
});
test('URL serialization supports legacy links, repeated values, reload and clearing without discarding keyword/sort', () => {
  const params = new URLSearchParams(`categoryId=${c1}&brandId=${b1}&search=son&sortBy=name&page=4`);
  assert.deepEqual(readCustomerProductFilters(params).categoryIds, [c1]);
  const next = writeCustomerProductFilters(params, { ...emptyCustomerProductFilters(), categoryIds: [c1, c2], excludedBrandIds: [b2], minPrice: '500000', inStock: true });
  assert.deepEqual(readCustomerProductFilters(new URLSearchParams(next)).categoryIds, [c1, c2]);
  assert.equal(next.get('page'), null); assert.equal(next.get('search'), 'son'); assert.equal(next.get('sortBy'), 'name');
  const cleared = writeCustomerProductFilters(next, emptyCustomerProductFilters());
  assert.equal(cleared.get('minPrice'), null); assert.equal(cleared.get('search'), 'son');
});
test('chips display public names, never internal IDs, and remove only the selected criterion', () => {
  const filters = { ...emptyCustomerProductFilters(), categoryIds: [c1, c2], minPrice: '500000', inStock: true };
  const chips = customerFilterChips(filters, [{ id: c1, name: 'Chăm sóc da' }], []);
  assert.match(chips[0].label, /Chăm sóc da/); assert.match(chips[1].label, /Không còn khả dụng/);
  assert.doesNotMatch(chips.map(chip => chip.label).join(' '), /00000000|AND|OR|NOT|JSON/);
  assert.deepEqual(removeCustomerFilter(filters, chips[0]).categoryIds, [c2]);
  assert.equal(removeCustomerFilter(filters, chips[2]).minPrice, undefined);
  assert.equal(filters.categoryIds.length, 2);
});
test('public snapshot requires valid variant metadata, while admin and old non-filtered callers stay compatible', async () => {
  const page = data => async () => ({ data, meta: { page: 1, limit: 100, total: data.length, totalPages: data.length ? 1 : 0 } });
  const readers = row => ({ products: page([row]), categories: page([]), brands: page([]) });
  const old = { ...product('1', []), filterVariants: undefined };
  await loadCatalogSnapshot(readers(old));
  await assert.rejects(loadCatalogSnapshot(readers(old), { requirePublicFilters: true }), /cập nhật máy chủ/);
  await assert.rejects(loadCatalogSnapshot(readers(product('1', [{ discountedPrice: '1', inStock: 'yes' }])), { requirePublicFilters: true }), /cập nhật máy chủ/);
  assert.equal((await loadCatalogSnapshot(readers(product('1', [])), { requirePublicFilters: true })).products.length, 1);
});

test('all six price comparisons include exactly the intended boundaries on a qualifying SKU', () => {
  const rows = [product('zero',[variant('0',true)]), product('below',[variant('99',true)]), product('equal',[variant('100',true)]),
    product('above',[variant('101',false)]), product('empty',[]),
    product('mixed-unavailable',[variant('100',true),variant('101',false)]),
    product('mixed-available',[variant('100',false),variant('101',true)])];
  const expected = {
    gt:['above','mixed-unavailable','mixed-available'], lt:['zero','below'],
    gte:['equal','above','mixed-unavailable','mixed-available'], lte:['zero','below','equal','mixed-unavailable','mixed-available'],
    eq:['equal','mixed-unavailable','mixed-available'], ne:['zero','below','above','mixed-unavailable','mixed-available'],
  };
  assert.deepEqual(customerPriceOptions.filter(option=>option.value!=='range').map(option=>option.value).sort(),Object.keys(expected).sort());
  for (const [priceOperator,ids] of Object.entries(expected)) {
    assert.deepEqual(selectCatalogProducts(catalog(rows),{priceOperator,priceValue:'100'}).map(row=>row.id),ids,priceOperator);
  }
  assert.deepEqual(selectCatalogProducts(catalog(rows),{priceOperator:'gt',priceValue:'100',inStock:true}).map(row=>row.id),['mixed-available']);
  assert.deepEqual(selectCatalogProducts(catalog(rows),{priceOperator:'ne',priceValue:'100',inStock:true}).map(row=>row.id),['zero','below','mixed-available']);
  assert.equal(selectCatalogProducts(catalog(rows),{priceOperator:'lt',priceValue:'0'}).length,0);
  assert.deepEqual(matchingProductPriceRange(rows[5].filterVariants,{priceOperator:'ne',priceValue:'100'}),{min:'101',max:'101'});
  assert.equal(matchingProductPriceRange(rows[5].filterVariants,{priceOperator:'ne',priceValue:'100',inStock:true}),undefined);
  assert.throws(()=>matchingPublicFilterVariants(undefined,{priceOperator:'eq',priceValue:'100'}),/cập nhật máy chủ/);
});

test('price comparisons preserve precision beyond safe Number integers and zero', () => {
  const rows=[product('below',[variant('9007199254740992',true)]),product('equal',[variant('9007199254740993',true)]),product('above',[variant('9007199254740994',true)])];
  const expected={gt:['above'],gte:['equal','above'],lt:['below'],lte:['below','equal'],eq:['equal'],ne:['below','above']};
  for(const [priceOperator,ids] of Object.entries(expected)) assert.deepEqual(selectCatalogProducts(catalog(rows),{priceOperator,priceValue:'9007199254740993'}).map(row=>row.id),ids);
  assert.equal(validateCustomerProductFilters({priceOperator:'eq',priceValue:'000'}).priceValue,'0');
  assert.equal(validateCustomerProductFilters({priceOperator:'lte',priceValue:'999999999999999999'}).priceValue,'999999999999999999');
});

test('comparison validation rejects missing, conflicting, repeated and malformed conditions without broadening results', () => {
  for(const priceOperator of ['range','bad','==','!=','']) assert.throws(()=>validateCustomerProductFilters({priceOperator,priceValue:'1'}),/điều kiện giá/);
  for(const priceValue of ['', ' ', '-1','1.5','1e3','1000000000000000000',100]) assert.throws(()=>validateCustomerProductFilters({priceOperator:'eq',priceValue}));
  assert.throws(()=>validateCustomerProductFilters({priceValue:'100'}),/chọn điều kiện/);
  assert.throws(()=>validateCustomerProductFilters({priceOperator:'eq',priceValue:'100',minPrice:'50'}),/Chỉ chọn/);
  assert.throws(()=>validateCustomerProductFilters({priceOperator:'ne',priceValue:'100',maxPrice:'200'}),/Chỉ chọn/);
  for(const url of ['priceOperator=bad&priceValue=1','priceOperator=eq','priceValue=1','priceOperator=eq&priceValue=1&priceValue=2','priceOperator=eq&priceOperator=ne&priceValue=1','minPrice=1&maxPrice=5&priceOperator=eq&priceValue=2']) {
    assert.throws(()=>readCustomerProductFilters(new URLSearchParams(url)),url);
  }
});

test('comparison URLs, chips and mode changes preserve unrelated criteria and legacy range links', () => {
  const range=validateCustomerProductFilters({...emptyCustomerProductFilters(),minPrice:'100',maxPrice:'200',categoryIds:[c1],inStock:true});
  for(const {value:mode,symbol} of customerPriceOptions.filter(option=>option.value!=='range')) {
    const filters=withCustomerPriceMode(range,mode);
    assert.equal(filters.minPrice,undefined);assert.equal(filters.maxPrice,undefined);assert.equal(filters.priceValue,'100');
    const url=writeCustomerProductFilters(new URLSearchParams('search=son&sortBy=name&page=3&minPrice=100&maxPrice=200'),filters);
    assert.equal(url.get('minPrice'),null);assert.equal(url.get('maxPrice'),null);assert.equal(url.get('page'),null);
    assert.equal(url.get('search'),'son');assert.equal(url.get('sortBy'),'name');assert.deepEqual(readCustomerProductFilters(url),validateCustomerProductFilters(filters));
    const chip=customerFilterChips(validateCustomerProductFilters(filters),[{id:c1,name:'Chăm sóc da'}],[]).find(item=>item.field==='priceValue');
    assert.equal(chip.label,`Giá ${symbol} 100 ₫`);
    const removed=removeCustomerFilter(filters,chip);assert.equal(removed.priceOperator,undefined);assert.equal(removed.priceValue,undefined);assert.deepEqual(removed.categoryIds,[c1]);assert.equal(removed.inStock,true);
    const restored=withCustomerPriceMode(filters,'range');assert.equal(restored.minPrice,'100');assert.equal(restored.priceOperator,undefined);assert.equal(restored.priceValue,undefined);
    const oldUrl=writeCustomerProductFilters(url,restored);assert.equal(oldUrl.get('priceOperator'),null);assert.equal(oldUrl.get('priceValue'),null);
  }
  const legacy=readCustomerProductFilters(new URLSearchParams('minPrice=100&maxPrice=200'));assert.equal(legacy.minPrice,'100');assert.equal(legacy.maxPrice,'200');
  assert.equal(range.minPrice,'100');assert.equal(range.maxPrice,'200');
});
