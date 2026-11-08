import { useQuery } from '@tanstack/react-query';
import type { SupplierVariant } from '@halora/api-client';
import { apiClient } from '../../api';

export function useActiveSupplierVariants(supplierId?: string, enabled = true) {
  return useQuery({
    queryKey: ['supplier-variant-options', supplierId],
    enabled: !!supplierId && enabled,
    queryFn: async (): Promise<SupplierVariant[]> => {
      const variants: SupplierVariant[] = [];
      for (let page = 1; ; page++) {
        const result = await apiClient.suppliers.listVariants(supplierId!, { page, limit: 100, sortBy: 'sku', sortOrder: 'asc' });
        variants.push(...result.data.filter(row => row.status === 'ACTIVE'));
        if (page >= result.meta.totalPages) break;
      }
      return variants;
    },
  });
}
