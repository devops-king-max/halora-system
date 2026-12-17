import { useQuery } from '@tanstack/react-query';
import { catalogMemoryOptions, loadCatalogSnapshot } from '@halora/api-client';
import { apiClient } from '../../api';

export function useAdminProductCatalog() {
  return useQuery({
    queryKey: ['admin', 'products', 'catalog-memory'],
    queryFn: () => loadCatalogSnapshot({
      products: q => apiClient.products.listAdmin(q),
      categories: q => apiClient.categories.listAdmin(q),
      brands: q => apiClient.brands.listAdmin(q),
    }),
    ...catalogMemoryOptions,
  });
}
