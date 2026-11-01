import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { catalogMemoryOptions, loadCatalogSnapshot, paginateProducts, selectCatalogProducts, type LocalProductQuery } from '@halora/api-client';
import { api } from './api';

export function usePublicCatalog() {
  return useQuery({
    queryKey: ['public-catalog-memory'],
    queryFn: () => loadCatalogSnapshot({
      products: q => api.products.listPublic(q),
      categories: q => api.categories.listPublic(q),
      brands: q => api.brands.listPublic(q),
    }),
    ...catalogMemoryOptions,
  });
}

export function usePublicProducts(query: LocalProductQuery & { page?: number; limit?: number }) {
  const catalog = usePublicCatalog();
  const { search, categoryId, brandId, isFeatured, sortBy, sortOrder, page = 1, limit = 16 } = query;
  const data = useMemo(() => catalog.data && paginateProducts(selectCatalogProducts(catalog.data,
    { search, categoryId, brandId, isFeatured, sortBy, sortOrder }), page, limit),
  [catalog.data, search, categoryId, brandId, isFeatured, sortBy, sortOrder, page, limit]);
  return { ...catalog, data };
}
