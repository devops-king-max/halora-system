import React, { useState } from 'react';
import { Button, Select, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api';
import { useActiveSupplierVariants } from './useActiveSupplierVariants';

interface Props { id?: string; value?: string; onChange?: (value: string | undefined) => void; disabled?: boolean; productId?: string; supplierId?: string; kind?: 'product' | 'variant'; }
interface BusinessOption { value: string; label: string; title?: string; productName?: string; }
export const BusinessCodeSelect: React.FC<Props> = ({ id, value, onChange, disabled, productId, supplierId, kind = 'variant' }) => {
  const [search, setSearch] = useState('');
  const supplierQuery = useActiveSupplierVariants(supplierId, !disabled || !!value);
  const query = useQuery({
    queryKey: ['business-code-options', kind, productId, supplierId, supplierId ? undefined : search],
    enabled: !supplierId && (!disabled || !!value),
    queryFn: async (): Promise<BusinessOption[]> => {
      if (kind === 'product') {
        const result = await apiClient.products.listAdmin({ page: 1, limit: 100, search: search || undefined });
        return result.data.map(row => ({ value: row.id, label: `${row.code} · ${row.name}` }));
      }
      const result = await apiClient.inventory.getBalances({ page: 1, limit: 100, productId, search: search || undefined });
      return result.data.map(row => ({
        value: row.variantId,
        label: `${row.sku} · ${row.variantName}`,
        title: `${row.sku} · ${row.variantName} · ${row.productName}`,
        productName: row.productName,
      }));
    },
  });
  const sourceQuery = supplierId ? supplierQuery : query;
  const allOptions = supplierId ? supplierQuery.data?.map(row => ({
    value: row.variantId, label: `${row.sku} · ${row.variantName}`,
    title: `${row.sku} · ${row.variantName} · ${row.productName}`, productName: row.productName,
  })) : query.data;
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('vi');
  const options = supplierId && search ? allOptions?.filter(option => normalize(`${option.label} ${option.productName}`).includes(normalize(search))) : allOptions;
  return <Select id={id} value={value} onChange={onChange} disabled={disabled} allowClear showSearch filterOption={false} onSearch={setSearch}
    loading={sourceQuery.isFetching} options={options} style={{ width: '100%' }}
    optionRender={option => <div style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
      <div style={{ fontWeight: option.data.productName ? 600 : undefined }}>{option.label}</div>
      {option.data.productName && <div style={{ fontSize: 12, color: '#666' }}>{option.data.productName}</div>}
    </div>}
    placeholder={kind === 'product' ? 'Tìm theo mã SP01 hoặc tên sản phẩm' : 'Tìm mã SKU, tên biến thể hoặc sản phẩm'}
    notFoundContent={sourceQuery.isError ? <Button size="small" onClick={() => sourceQuery.refetch()}>Không tải được dữ liệu. Thử lại</Button> : sourceQuery.isFetching ? 'Đang tải...' : supplierId && allOptions?.length === 0 ? 'Nhà cung cấp chưa có SKU đang cung ứng. Hãy liên kết SKU trước.' : 'Không có kết quả'} />;
};

export const ProductBusinessCode: React.FC<{ id: string }> = ({ id }) => {
  const query = useQuery({ queryKey: ['admin', 'products', id], queryFn: () => apiClient.products.getAdmin(id) });
  return <Typography.Text>{query.data?.code || (query.isError ? 'Không tải được mã' : 'Đang tải...')}</Typography.Text>;
};

export const VariantBusinessCode: React.FC<{ id: string; productId: string }> = ({ id, productId }) => {
  const query = useQuery({ queryKey: ['variant-business-code', productId, id], queryFn: async () => {
    for (let page = 1; ; page++) {
      const result = await apiClient.inventory.getBalances({ page, limit: 100, productId });
      const found = result.data.find(row => row.variantId === id);
      if (found) return found.sku;
      if (page >= result.meta.totalPages) throw new Error('Không tìm thấy biến thể');
    }
  } });
  return <Typography.Text>{query.data || (query.isError ? 'Không tải được mã' : 'Đang tải...')}</Typography.Text>;
};
