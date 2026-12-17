import type { AdvancedFilter, FilterCondition, FilterField, FilterResource } from '@halora/api-client' with { 'resolution-mode': 'import' };
import { ident, snake } from './db';
import { AppError, assert } from './errors';

const resources: Record<string, FilterResource> = { api_accounts: 'accounts', api_customers: 'customers', api_employees: 'employees', categories: 'categories', api_brands: 'brands', api_products: 'products', suppliers: 'suppliers', api_orders: 'orders', invoices: 'invoices', goods_receipts: 'goods-receipts', inventory_adjustments: 'inventory-adjustments', api_promotions: 'promotions', api_banners: 'banners', api_balances: 'balances', stock_movements: 'movements' };
/** Only server-owned expressions and validated field identifiers enter SQL. All values are bound. */
export async function compileAdvancedFilter(view: string, input: unknown, args: unknown[]): Promise<string> {
  const { validateAdvancedFilter, advancedFilterFields, AdvancedFilterError, normalizeFilterText } = await import('@halora/api-client');
  const resource = resources[view];
  assert(resource, 'VALIDATION_ERROR', 'Danh sách này không hỗ trợ tìm kiếm nâng cao.', 400);
  let filter: AdvancedFilter;
  try {
    assert(typeof input === 'string' && encodeURIComponent(input).length <= 4096, 'VALIDATION_ERROR', 'Bộ lọc không hợp lệ hoặc vượt 4 KiB.', 400);
    filter = validateAdvancedFilter(resource, JSON.parse(input));
  } catch (error) {
    if (error instanceof AppError) throw error;
    const path = error instanceof AdvancedFilterError ? error.path : 'advancedFilter';
    const message = error instanceof AdvancedFilterError ? error.message : 'Không đọc được điều kiện tìm kiếm.';
    throw new AppError(400, 'VALIDATION_ERROR', message, { [path]: [message] });
  }
  const param = (value: unknown): string => { args.push(value); return `$${args.length}`; };
  const lower = (expression: string): string => `(lower(normalize((${expression})::text,NFC) COLLATE "pg_unicode_fast") COLLATE "C")`;
  const columns: Record<string, string> = Object.fromEntries((advancedFilterFields[resource] as FilterField[]).map(field => [field.key, ident(snake(field.key))]));
  if (resource === 'accounts') columns.roleCode = '(ARRAY(SELECT r.code FROM roles r WHERE r.id=ANY(api_accounts.role_ids)))';
  if (resource === 'employees') columns.hasAccount = '(account_id IS NOT NULL)';
  if (resource === 'products') Object.assign(columns, {
    sku: '(ARRAY(SELECT v.sku FROM product_variants v WHERE v.product_id=api_products.id))',
    categoryName: '(SELECT c.name FROM categories c WHERE c.id=api_products.category_id)',
    brandName: '(SELECT b.name FROM brands b WHERE b.id=api_products.brand_id)',
    stockQuantity: '(SELECT COALESCE(sum(COALESCE(b.stock_quantity,0)),0) FROM product_variants v LEFT JOIN inventory_balances b ON b.variant_id=v.id WHERE v.product_id=api_products.id)',
    minPrice: '(SELECT min(v.sale_price) FROM product_variants v WHERE v.product_id=api_products.id)',
    maxPrice: '(SELECT max(v.sale_price) FROM product_variants v WHERE v.product_id=api_products.id)',
  });
  const usesValidity = (node: AdvancedFilter): boolean => node.kind === 'group' ? node.children.some(usesValidity) : node.field === 'validity';
  if (resource === 'promotions' && usesValidity(filter)) {
    const now = param(new Date().toISOString());
    columns.validity = `(CASE WHEN status<>'ACTIVE' THEN 'INACTIVE' WHEN starts_at>${now}::timestamptz THEN 'UPCOMING' WHEN ends_at<${now}::timestamptz THEN 'EXPIRED' ELSE 'EFFECTIVE' END)`;
  }
  const comparisons: Record<string, string> = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
  function condition(node: FilterCondition): string {
    const field = (advancedFilterFields[resource] as FilterField[]).find(item => item.key === node.field)!;
    const column = columns[node.field];
    if (node.operator === 'isNull' || node.operator === 'notNull') {
      const empty = field.kind === 'set' ? `(COALESCE(cardinality(${column}),0)=0)` : `(${column} IS NULL)`;
      return node.operator === 'isNull' ? empty : `(NOT ${empty})`;
    }
    const operator = comparisons[node.operator];
    if (field.kind === 'set') {
      const contains = node.operator === 'contains' || node.operator === 'notContains';
      const value = contains ? `%${normalizeFilterText(node.value).replace(/[\\%_]/g, '\\$&')}%` : normalizeFilterText(node.value);
      const found = `EXISTS(SELECT 1 FROM unnest(${column}) AS af_value(value) WHERE ${lower('af_value.value')} ${contains ? 'LIKE' : '='} ${param(value)}${contains ? " ESCAPE E'\\\\'" : ''})`;
      return node.operator === 'ne' || node.operator === 'notContains' ? `(NOT ${found})` : found;
    }
    if (field.kind === 'date') return `((${column} AT TIME ZONE 'Asia/Ho_Chi_Minh')::date ${operator} ${param(node.value)}::date)`;
    if (field.kind === 'integer' || field.kind === 'money') return `(${column} ${operator} ${param(node.value)}::numeric)`;
    if (field.kind === 'boolean') return `(${column} ${operator} ${param(node.value)}::boolean)`;
    if (field.kind === 'code') {
      const value = param(normalizeFilterText(node.value));
      const tuple = (expression: string): string => `ROW(regexp_replace(${expression},'[0-9]+$',''),COALESCE(substring(${expression} from '[0-9]+$')::numeric,-1),${expression})`;
      return `(${tuple(lower(column))} ${operator} ${tuple(`${value}::text COLLATE "C"`)})`;
    }
    if (node.operator === 'contains' || node.operator === 'notContains') {
      const value = param(`%${normalizeFilterText(node.value).replace(/[\\%_]/g, '\\$&')}%`);
      return `(${lower(column)} ${node.operator === 'notContains' ? 'NOT LIKE' : 'LIKE'} ${value} ESCAPE E'\\\\')`;
    }
    return `(${lower(column)} ${operator} ${param(normalizeFilterText(node.value))})`;
  }
  function walk(node: AdvancedFilter): string {
    const expression = node.kind === 'group' ? `(${node.children.map(walk).join(` ${node.logic} `)})` : `COALESCE(${condition(node)},false)`;
    return node.not ? `(NOT ${expression})` : expression;
  }
  return walk(filter);
}
