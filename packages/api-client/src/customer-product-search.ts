import type { Brand, Category, Money, PublicProductFilterVariant } from './types.js';

export type CustomerPriceOperator = 'gt' | 'lt' | 'gte' | 'lte' | 'eq' | 'ne';
export type CustomerPriceMode = CustomerPriceOperator | 'range';
export const customerPriceOptions: readonly { value: CustomerPriceMode; label: string; symbol: string }[] = [
  { value: 'range', label: 'Trong khoảng', symbol: '' },
  { value: 'gt', label: '> Lớn hơn', symbol: '>' },
  { value: 'lt', label: '< Nhỏ hơn', symbol: '<' },
  { value: 'gte', label: '>= Lớn hơn hoặc bằng', symbol: '>=' },
  { value: 'lte', label: '<= Nhỏ hơn hoặc bằng', symbol: '<=' },
  { value: 'eq', label: '= Bằng', symbol: '=' },
  { value: 'ne', label: '≠ Khác', symbol: '≠' },
];

export interface CustomerProductFilters {
  categoryIds: string[];
  brandIds: string[];
  excludedCategoryIds: string[];
  excludedBrandIds: string[];
  minPrice?: Money;
  maxPrice?: Money;
  priceOperator?: CustomerPriceOperator;
  priceValue?: Money;
  inStock?: boolean;
  isFeatured?: boolean;
}
export const customerFilterLists = ['categoryIds', 'brandIds', 'excludedCategoryIds', 'excludedBrandIds'] as const;
export const emptyCustomerProductFilters = (): CustomerProductFilters => ({ categoryIds: [], brandIds: [], excludedCategoryIds: [], excludedBrandIds: [] });
export class CustomerProductFilterError extends Error {
  constructor(message: string, public field: keyof CustomerProductFilters) { super(message); }
}
export function withCustomerPriceMode(filters: CustomerProductFilters, mode: CustomerPriceMode): CustomerProductFilters {
  const next = { ...filters };
  delete next.priceOperator; delete next.priceValue; delete next.minPrice; delete next.maxPrice;
  if (mode === 'range') {
    next.minPrice = filters.priceValue ?? filters.minPrice;
    next.maxPrice = filters.priceOperator ? undefined : filters.maxPrice;
  } else {
    if (!customerPriceOptions.some(option => option.value === mode)) throw new CustomerProductFilterError('Chọn điều kiện giá hợp lệ.', 'priceOperator');
    next.priceOperator = mode;
    next.priceValue = filters.priceValue ?? filters.minPrice ?? filters.maxPrice;
  }
  return next;
}
export const hasCustomerPriceFilter = (filters: Partial<CustomerProductFilters>) => filters.priceOperator !== undefined || filters.minPrice !== undefined || filters.maxPrice !== undefined;

export function validateCustomerProductFilters(input: Partial<CustomerProductFilters>): CustomerProductFilters {
  const result = emptyCustomerProductFilters();
  for (const key of customerFilterLists) {
    const values = input[key] ?? [];
    if (!Array.isArray(values) || values.some(value => typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))) {
      throw new CustomerProductFilterError('Lựa chọn loại sản phẩm hoặc thương hiệu không hợp lệ. Hãy sửa hoặc xóa bộ lọc.', key);
    }
    result[key] = [...new Set(values.map(value => value.toLowerCase()))];
  }
  for (const key of ['minPrice', 'maxPrice', 'priceValue'] as const) {
    if (input[key] !== undefined && typeof input[key] !== 'string') throw new CustomerProductFilterError('Nhập số tiền nguyên không âm, tối đa 18 chữ số.', key);
    const value = input[key]?.trim();
    if (value) {
      if (!/^\d{1,18}$/.test(value)) throw new CustomerProductFilterError('Nhập số tiền nguyên không âm, tối đa 18 chữ số.', key);
      result[key] = BigInt(value).toString();
    }
  }
  if (input.priceOperator !== undefined) {
    if (!customerPriceOptions.some(option => option.value !== 'range' && option.value === input.priceOperator)) throw new CustomerProductFilterError('Chọn điều kiện giá hợp lệ.', 'priceOperator');
    if (result.priceValue === undefined) throw new CustomerProductFilterError('Vui lòng nhập giá cần so sánh.', 'priceValue');
    if (result.minPrice !== undefined || result.maxPrice !== undefined) throw new CustomerProductFilterError('Chỉ chọn một phép so sánh giá hoặc một khoảng giá.', 'priceOperator');
    result.priceOperator = input.priceOperator;
  } else if (input.priceValue !== undefined) {
    throw new CustomerProductFilterError('Vui lòng chọn điều kiện so sánh giá.', 'priceOperator');
  }
  if (result.minPrice !== undefined && result.maxPrice !== undefined && BigInt(result.minPrice) > BigInt(result.maxPrice)) {
    throw new CustomerProductFilterError('Giá thấp nhất không được lớn hơn giá cao nhất.', 'minPrice');
  }
  for (const key of ['inStock', 'isFeatured'] as const) {
    if (input[key] !== undefined && typeof input[key] !== 'boolean') throw new CustomerProductFilterError('Lựa chọn tìm kiếm không hợp lệ.', key);
    if (input[key] !== undefined) result[key] = input[key];
  }
  return result;
}
export function assertPublicFilterVariants(value: unknown): asserts value is PublicProductFilterVariant[] {
  if (!Array.isArray(value) || value.some(item => !item || typeof item.discountedPrice !== 'string' || !/^\d+$/.test(item.discountedPrice) || typeof item.inStock !== 'boolean')) {
    throw new Error('Dữ liệu giá và khả năng mua chưa đầy đủ. Vui lòng cập nhật máy chủ và thử lại.');
  }
}
export function matchingPublicFilterVariants(variants: PublicProductFilterVariant[] | undefined, filters: Partial<CustomerProductFilters>): PublicProductFilterVariant[] {
  assertPublicFilterVariants(variants);
  const target = filters.priceValue === undefined ? undefined : BigInt(filters.priceValue);
  const compare = (price: bigint): boolean => {
    if (filters.priceOperator === undefined) return true;
    if (target === undefined) throw new CustomerProductFilterError('Vui lòng nhập giá cần so sánh.', 'priceValue');
    switch (filters.priceOperator) {
      case 'gt': return price > target;
      case 'lt': return price < target;
      case 'gte': return price >= target;
      case 'lte': return price <= target;
      case 'eq': return price === target;
      case 'ne': return price !== target;
      default: throw new CustomerProductFilterError('Chọn điều kiện giá hợp lệ.', 'priceOperator');
    }
  };
  return variants.filter(variant => (!filters.inStock || variant.inStock)
    && compare(BigInt(variant.discountedPrice))
    && (filters.minPrice === undefined || BigInt(variant.discountedPrice) >= BigInt(filters.minPrice))
    && (filters.maxPrice === undefined || BigInt(variant.discountedPrice) <= BigInt(filters.maxPrice)));
}
export function matchingProductPriceRange(variants: PublicProductFilterVariant[] | undefined, filters: Partial<CustomerProductFilters>): { min: Money; max: Money } | undefined {
  if (!hasCustomerPriceFilter(filters)) return undefined;
  const matches = matchingPublicFilterVariants(variants, filters);
  if (!matches.length) return undefined;
  const prices = matches.map(item => BigInt(item.discountedPrice));
  return { min: prices.reduce((a, b) => a < b ? a : b).toString(), max: prices.reduce((a, b) => a > b ? a : b).toString() };
}
const urlKeys = { categoryIds: 'categoryId', brandIds: 'brandId', excludedCategoryIds: 'excludeCategoryId', excludedBrandIds: 'excludeBrandId' } as const;
export function readCustomerProductFilters(params: URLSearchParams): CustomerProductFilters {
  const input: Partial<CustomerProductFilters> = {};
  for (const key of customerFilterLists) input[key] = params.getAll(urlKeys[key]);
  for (const key of ['minPrice', 'maxPrice', 'priceValue', 'priceOperator'] as const) {
    if (params.getAll(key).length > 1) throw new CustomerProductFilterError('Điều kiện giá trong đường dẫn bị lặp. Hãy sửa hoặc xóa bộ lọc.', key);
  }
  for (const key of ['minPrice', 'maxPrice', 'priceValue'] as const) input[key] = params.get(key) ?? undefined;
  if (params.has('priceOperator')) input.priceOperator = params.get('priceOperator') as CustomerPriceOperator;
  for (const key of ['inStock', 'isFeatured'] as const) {
    if (params.has(key)) {
      if (!['true', 'false'].includes(params.get(key)!)) throw new CustomerProductFilterError('Lựa chọn tìm kiếm trong đường dẫn không hợp lệ.', key);
      input[key] = params.get(key) === 'true';
    }
  }
  return validateCustomerProductFilters(input);
}
export function writeCustomerProductFilters(params: URLSearchParams, input: CustomerProductFilters): URLSearchParams {
  const filters = validateCustomerProductFilters(input), next = new URLSearchParams(params);
  for (const key of customerFilterLists) { next.delete(urlKeys[key]); filters[key].forEach(value => next.append(urlKeys[key], value)); }
  for (const key of ['minPrice', 'maxPrice', 'priceOperator', 'priceValue', 'inStock', 'isFeatured'] as const) {
    next.delete(key); if (filters[key] !== undefined) next.set(key, String(filters[key]));
  }
  next.delete('page'); return next;
}
export interface CustomerFilterChip { key: string; field: keyof CustomerProductFilters; value?: string; label: string; }
const moneyLabel = (value: string) => BigInt(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫';
export function customerFilterChips(filters: CustomerProductFilters, categories: Category[], brands: Brand[]): CustomerFilterChip[] {
  const chips: CustomerFilterChip[] = [];
  for (const field of customerFilterLists) {
    const isCategory = field === 'categoryIds' || field === 'excludedCategoryIds';
    const rows = isCategory ? categories : brands;
    for (const value of filters[field]) chips.push({ key: `${field}:${value}`, field, value,
      label: `${field.startsWith('excluded') ? 'Loại trừ ' : ''}${isCategory ? 'Loại sản phẩm' : 'Thương hiệu'}: ${rows.find(row => row.id === value)?.name ?? 'Không còn khả dụng'}` });
  }
  if (filters.minPrice !== undefined) chips.push({ key: 'minPrice', field: 'minPrice', label: `Giá từ ${moneyLabel(filters.minPrice)}` });
  if (filters.maxPrice !== undefined) chips.push({ key: 'maxPrice', field: 'maxPrice', label: `Giá đến ${moneyLabel(filters.maxPrice)}` });
  if (filters.priceOperator && filters.priceValue !== undefined) chips.push({ key: 'priceValue', field: 'priceValue', label: `Giá ${customerPriceOptions.find(option => option.value === filters.priceOperator)!.symbol} ${moneyLabel(filters.priceValue)}` });
  if (filters.inStock) chips.push({ key: 'inStock', field: 'inStock', label: 'Chỉ sản phẩm còn hàng' });
  if (filters.isFeatured !== undefined) chips.push({ key: 'isFeatured', field: 'isFeatured', label: filters.isFeatured ? 'Sản phẩm nổi bật' : 'Sản phẩm không nổi bật' });
  return chips;
}
export function removeCustomerFilter(filters: CustomerProductFilters, chip: CustomerFilterChip): CustomerProductFilters {
  const next = { ...filters };
  if ((customerFilterLists as readonly string[]).includes(chip.field)) {
    const field = chip.field as typeof customerFilterLists[number]; next[field] = next[field].filter(value => value !== chip.value);
  } else if (chip.field === 'priceValue' || chip.field === 'priceOperator') {
    delete next.priceOperator; delete next.priceValue;
  } else delete next[chip.field];
  return next;
}
