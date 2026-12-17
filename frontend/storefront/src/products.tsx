import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { catalogPriceCeiling, emptyCustomerProductFilters, matchingProductPriceRange, readCustomerProductFilters, writeCustomerProductFilters } from '@halora/api-client';
import { usePublicCatalog, usePublicProducts } from './catalog-memory';
import { ErrorNotice, Pager, ProductCard, State, Title } from './ui';
import { ProductFilters } from './product-filters';

export function Products() {
  const [params, setParams] = useSearchParams();
  let filters = emptyCustomerProductFilters(), filterError: unknown;
  try { filters = readCustomerProductFilters(params); } catch (cause) { filterError = cause; }
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = { ...filters, search: params.get('search') || undefined, page, limit: 16,
    sortBy: params.get('sortBy') || 'createdAt', sortOrder: params.get('sortOrder') === 'asc' ? 'asc' as const : 'desc' as const };
  const [search, setSearch] = useState(query.search || '');
  useEffect(() => setSearch(params.get('search') || ''), [params]);
  const catalog = usePublicCatalog(), q = usePublicProducts(query);
  const priceCeiling = useMemo(() => catalogPriceCeiling(catalog.data?.products), [catalog.data]);
  function update(key: string, value: string) { const next = new URLSearchParams(params); value ? next.set(key, value) : next.delete(key); next.delete('page'); setParams(next); }
  return <><Title subtitle="Tìm sản phẩm theo nhu cầu và thương hiệu yêu thích.">Khám phá mỹ phẩm</Title>
    <div className="catalog-layout"><aside className="panel filters"><h2>Bộ lọc</h2>
      <form onSubmit={event => { event.preventDefault(); update('search', search.trim()); }}><label>Tìm sản phẩm<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Tên hoặc mã sản phẩm" /></label><button className="secondary">Tìm kiếm</button></form>
      <ProductFilters applied={filters} categories={catalog.data?.categories ?? []} brands={catalog.data?.brands ?? []} ready={!!catalog.data} priceCeiling={priceCeiling}
        onApply={next => setParams(writeCustomerProductFilters(params, next))}
        onClearAll={() => { const next = writeCustomerProductFilters(params, emptyCustomerProductFilters()); next.delete('search'); setSearch(''); setParams(next); }} />
    </aside><div>
      <div className="catalog-toolbar"><button type="button" className="secondary" disabled={q.isFetching} onClick={() => void q.refetch()}>{q.isFetching ? 'Đang tải…' : 'Làm mới'}</button>
        <span className="muted">{q.data && !filterError ? `${q.data.meta.total} sản phẩm` : 'Danh sách sản phẩm'}</span>
        <label>Sắp xếp<select aria-label="Sắp xếp sản phẩm" value={`${query.sortBy}:${query.sortOrder}`} onChange={event => { const [sortBy, sortOrder] = event.target.value.split(':'); const next = new URLSearchParams(params); next.set('sortBy', sortBy); next.set('sortOrder', sortOrder); next.delete('page'); setParams(next); }}><option value="createdAt:desc">Mới nhất</option><option value="name:asc">Tên A → Z</option><option value="priceFrom:asc">Giá tăng dần</option><option value="priceFrom:desc">Giá giảm dần</option></select></label>
      </div>
      <ErrorNotice cached error={q.data && q.error} retry={q.refetch} />
      <State loading={q.isPending && !filterError} error={filterError || !q.data && q.error} retry={q.refetch}
        empty={q.data?.data.length === 0 && 'Không tìm thấy sản phẩm phù hợp. Hãy thử bỏ bớt bộ lọc hoặc đổi từ khóa.'}>
        {!filterError && <><div className="product-grid catalog-products">{q.data?.data.map(product => <ProductCard key={product.id} product={product} matchedPrice={matchingProductPriceRange(product.filterVariants, filters)} />)}</div>
          <Pager meta={q.data?.meta} onPage={page => { const next = new URLSearchParams(params); next.set('page', String(page)); setParams(next); }} /></>}
      </State>
    </div></div></>;
}
