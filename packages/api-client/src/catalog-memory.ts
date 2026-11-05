import type { Brand, Category, ListQuery, PaginatedResponse, PublicProductFilterVariant } from './types.js';
import { assertPublicFilterVariants, hasCustomerPriceFilter, matchingPublicFilterVariants, validateCustomerProductFilters, type CustomerProductFilters } from './customer-product-search.js';

// These options are scoped to catalog snapshots, never to transactions/auth queries.
export const catalogMemoryOptions = {
  staleTime: 5 * 60_000,
  gcTime: 30 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  // Fail a manual offline refresh visibly instead of leaving it paused until reconnect.
  networkMode: 'always',
  retry: 1,
} as const;

export type ReadPage<T> = (query: ListQuery) => Promise<PaginatedResponse<T>>;

/** Publish only a complete snapshot. A failed/changing page must not look like no matches. */
export async function loadAllPages<T extends { id: string }>(read: ReadPage<T>): Promise<T[]> {
  const rows: T[] = [];
  const ids = new Set<string>();
  let total: number | undefined;
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const result = await read({ page, limit: 100, sortBy: 'createdAt', sortOrder: 'desc' });
    const meta = result.meta;
    if (!Number.isInteger(meta.total) || meta.total < 0 || meta.page !== page || meta.limit !== 100 ||
        meta.totalPages !== Math.ceil(meta.total / 100) || (total !== undefined && meta.total !== total)) {
      throw new Error('Danh sách đã thay đổi hoặc chưa tải đầy đủ. Vui lòng thử lại.');
    }
    total = meta.total;
    totalPages = meta.totalPages;
    const expected = Math.min(100, Math.max(0, total - (page - 1) * 100));
    if (result.data.length !== expected) throw new Error('Chưa tải đầy đủ danh sách. Vui lòng thử lại.');
    for (const row of result.data) {
      if (ids.has(row.id)) throw new Error('Danh sách đã thay đổi trong lúc tải. Vui lòng thử lại.');
      ids.add(row.id);
      rows.push(row);
    }
  }
  return rows;
}

export const normalizeProductSearch = (value: string): string => value.normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim().replace(/\s+/g, ' ');

export interface SearchableProduct {
  id: string; code: string; name: string; categoryId: string; brandId: string;
  searchSkus: string[]; brandName?: string; status?: string; isFeatured: boolean;
  priceFrom?: string | null;
  filterVariants?: PublicProductFilterVariant[];
}
export interface CatalogSnapshot<P extends SearchableProduct> {
  products: P[]; categories: Category[]; brands: Brand[];
  index: Map<string, string[]>;
}

export async function loadCatalogSnapshot<P extends SearchableProduct>(readers: {
  products: ReadPage<P>; categories: ReadPage<Category>; brands: ReadPage<Brand>;
}, options: { requirePublicFilters?: boolean } = {}): Promise<CatalogSnapshot<P>> {
  const [products, categories, brands] = await Promise.all([
    loadAllPages(readers.products), loadAllPages(readers.categories), loadAllPages(readers.brands),
  ]);
  const brandNames = new Map(brands.map(b => [b.id, b.name]));
  const index = new Map<string, string[]>();
  for (const product of products) {
    if (options.requirePublicFilters) assertPublicFilterVariants(product.filterVariants);
    if (!Array.isArray(product.searchSkus) || !product.searchSkus.every(sku => typeof sku === 'string')) {
      throw new Error('Dữ liệu tìm kiếm SKU chưa đầy đủ. Vui lòng cập nhật máy chủ và thử lại.');
    }
    index.set(product.id, [product.name, product.code, product.brandName ?? brandNames.get(product.brandId) ?? '',
      ...product.searchSkus].map(normalizeProductSearch));
  }
  return { products, categories, brands, index };
}

export interface LocalProductQuery extends Partial<CustomerProductFilters> {
  search?: string; categoryId?: string; brandId?: string; status?: string; isFeatured?: boolean;
  sortBy?: string; sortOrder?: 'asc' | 'desc';
}
const names = new Intl.Collator('vi', { sensitivity: 'base' });
const codes = new Intl.Collator('en', { numeric: true });

/** Filtering/sorting only allocates arrays of references, leaving the snapshot untouched. */
export function selectCatalogProducts<P extends SearchableProduct>(catalog: CatalogSnapshot<P>, query: LocalProductQuery): P[] {
  const term = normalizeProductSearch(query.search ?? '');
  const filters = validateCustomerProductFilters(query);
  const rows = catalog.products.filter(p =>
    (!term || catalog.index.get(p.id)!.some(value => value.includes(term))) &&
    (!query.categoryId || p.categoryId === query.categoryId) &&
    (!query.brandId || p.brandId === query.brandId) &&
    (!filters.categoryIds.length || filters.categoryIds.includes(p.categoryId)) &&
    (!filters.brandIds.length || filters.brandIds.includes(p.brandId)) &&
    !filters.excludedCategoryIds.includes(p.categoryId) && !filters.excludedBrandIds.includes(p.brandId) &&
    (!(filters.inStock || hasCustomerPriceFilter(filters))
      || matchingPublicFilterVariants(p.filterVariants, filters).length > 0) &&
    (!query.status || p.status === query.status) &&
    (query.isFeatured === undefined || p.isFeatured === query.isFeatured));
  const direction = query.sortOrder === 'desc' ? -1 : 1;
  if (query.sortBy === 'name' || query.sortBy === 'code' || query.sortBy === 'priceFrom') {
    rows.sort((a, b) => {
      let compared: number;
      if (query.sortBy === 'priceFrom') {
        // PostgreSQL's default: NULLS LAST for ASC, NULLS FIRST for DESC.
        if (a.priceFrom == null || b.priceFrom == null) compared = a.priceFrom == null ? (b.priceFrom == null ? 0 : 1) : -1;
        else compared = BigInt(a.priceFrom) < BigInt(b.priceFrom) ? -1 : BigInt(a.priceFrom) > BigInt(b.priceFrom) ? 1 : 0;
      } else compared = query.sortBy === 'code' ? codes.compare(a.code, b.code) : names.compare(a.name, b.name);
      return compared * direction || a.id.localeCompare(b.id);
    });
  } else if (query.sortOrder === 'asc') {
    // The loader preserves server createdAt DESC / id ASC order.
    rows.reverse();
  }
  return rows;
}

export function paginateProducts<T>(rows: T[], requestedPage: number, limit: number): PaginatedResponse<T> {
  const totalPages = Math.ceil(rows.length / limit);
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), Math.max(1, totalPages));
  return { data: rows.slice((page - 1) * limit, page * limit), meta: { page, limit, total: rows.length, totalPages } };
}
