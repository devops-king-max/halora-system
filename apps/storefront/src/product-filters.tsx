import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PriceSlider } from './price-slider';
import {
  CustomerProductFilterError, customerFilterChips, emptyCustomerProductFilters, removeCustomerFilter,
  validateCustomerProductFilters, type Brand, type Category, type CustomerProductFilters,
  customerPriceOptions, withCustomerPriceMode, type CustomerPriceMode,
} from '@halora/api-client';

function ChoiceList({ title, field, options, values, change }: {
  title: string; field: string; options: (Brand | Category)[]; values: string[]; change: (values: string[]) => void;
}) {
  const [term, setTerm] = useState('');
  const visible = options.filter(item => item.name.toLocaleLowerCase('vi').includes(term.toLocaleLowerCase('vi')));
  return <fieldset className="customer-filter-choices"><legend>{title}</legend>
    <input type="search" aria-label={`Tìm trong ${title.toLowerCase()}`} placeholder="Tìm tên…" value={term} onChange={event => setTerm(event.target.value)} />
    <div className="customer-filter-options">{visible.map(item => <label className="check" key={item.id}>
      <input type="checkbox" name={field} checked={values.includes(item.id)} onChange={event => change(event.target.checked ? [...values, item.id] : values.filter(id => id !== item.id))} />{item.name}
    </label>)}{!visible.length && <p className="muted">Không có lựa chọn phù hợp.</p>}
    {values.filter(id => !options.some(item => item.id === id)).map(id => <label className="check" key={id}><input type="checkbox" name={field} checked onChange={() => change(values.filter(value => value !== id))} />Lựa chọn không còn khả dụng</label>)}
    </div></fieldset>;
}

export function ProductFilters({ applied, categories, brands, ready, priceCeiling, onApply, onClearAll }: {
  applied: CustomerProductFilters; categories: Category[]; brands: Brand[]; ready: boolean; priceCeiling?: string;
  onApply: (filters: CustomerProductFilters) => void; onClearAll: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(applied);
  const [error, setError] = useState<CustomerProductFilterError>();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const appliedKey = JSON.stringify(applied);
  useEffect(() => { setDraft(applied); setError(undefined); }, [appliedKey]);
  useEffect(() => {
    if (open) dialog.current?.showModal(); else if (dialog.current?.open) { dialog.current.close(); trigger.current?.focus(); }
  }, [open]);
  const chips = customerFilterChips(applied, categories, brands);
  function update<K extends keyof CustomerProductFilters>(key: K, value: CustomerProductFilters[K]) {
    setDraft(current => ({ ...current, [key]: value })); setError(undefined);
  }
  function apply() {
    try { onApply(validateCustomerProductFilters(draft)); setOpen(false); setError(undefined); }
    catch (cause) {
      const next = cause instanceof CustomerProductFilterError ? cause : new CustomerProductFilterError('Không áp dụng được bộ lọc. Hãy kiểm tra lại.', 'minPrice');
      setError(next);
      requestAnimationFrame(() => dialog.current?.querySelector<HTMLInputElement>(`[name="${next.field}"]`)?.focus());
    }
  }
  return <div className="customer-product-filters">
    <button ref={trigger} type="button" className="secondary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>Tìm kiếm nâng cao{chips.length ? ` (${chips.length})` : ''}</button>
    <div className="customer-filter-chips" aria-label="Bộ lọc đang áp dụng">{chips.map(chip => <button type="button" className="customer-filter-chip" key={chip.key} aria-label={`Bỏ lọc ${chip.label}`} onClick={() => onApply(removeCustomerFilter(applied, chip))}>{chip.label} ×</button>)}</div>
    <button className="text-button" type="button" onClick={onClearAll}>Xóa tất cả bộ lọc</button>
    {createPortal(<dialog ref={dialog} className="customer-filter-dialog" aria-labelledby="customer-filter-title" onCancel={event => { event.preventDefault(); setOpen(false); }}
      onClick={event => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) setOpen(false); } }}>
      <header><h2 id="customer-filter-title">Tìm kiếm nâng cao</h2><button className="secondary" type="button" aria-label="Đóng tìm kiếm nâng cao" onClick={() => setOpen(false)}>Đóng</button></header>
      <div className="customer-filter-body">
        <p>Chọn nhiều loại hoặc thương hiệu để lấy một trong các lựa chọn. Kết quả phải đáp ứng đầy đủ các mục đã chọn.</p>
        {!ready && <p role="status">Cần tải đầy đủ danh sách trước khi áp dụng bộ lọc.</p>}
        <div className="customer-filter-grid">
          <ChoiceList title="Loại sản phẩm" field="categoryIds" options={categories} values={draft.categoryIds} change={values => update('categoryIds', values)} />
          <ChoiceList title="Thương hiệu" field="brandIds" options={brands} values={draft.brandIds} change={values => update('brandIds', values)} />
        </div>
        <fieldset><legend>Điều kiện giá</legend><p className="muted">Giá một sản phẩm sau ưu đãi sản phẩm. Cần có ít nhất một biến thể đang bán thỏa điều kiện.</p>
          <label>So sánh giá<select name="priceOperator" aria-label="So sánh giá" aria-invalid={error?.field === 'priceOperator'} aria-describedby={error ? 'customer-filter-error' : undefined} value={draft.priceOperator ?? 'range'} onChange={event => { const mode = event.target.value as CustomerPriceMode; setDraft(current => withCustomerPriceMode(current, mode)); setError(undefined); }}>{customerPriceOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          {draft.priceOperator ? <>
            <label>Giá cần so sánh (VND)<input name="priceValue" aria-invalid={error?.field === 'priceValue'} aria-describedby={error ? 'customer-filter-error' : undefined} inputMode="numeric" value={draft.priceValue ?? ''} onChange={event => update('priceValue', event.target.value)} /></label>
            <PriceSlider key={appliedKey} ceiling={priceCeiling} value={draft.priceValue} onChange={value => update('priceValue', value)} />
            {draft.priceOperator === 'ne' && <p className="muted">Sản phẩm có ít nhất một biến thể giá khác mức này sẽ được hiển thị.</p>}
          </> : <><p className="muted">Khoảng giá bao gồm hai đầu; có thể chỉ nhập một đầu.</p><div className="customer-filter-grid"><div><label>Giá thấp nhất (VND)<input name="minPrice" aria-invalid={error?.field === 'minPrice'} aria-describedby={error ? 'customer-filter-error' : undefined} inputMode="numeric" value={draft.minPrice ?? ''} onChange={event => update('minPrice', event.target.value)} /></label>
            <PriceSlider key={`min-${appliedKey}`} label="Chọn giá thấp nhất" ceiling={priceCeiling} value={draft.minPrice} onChange={value => update('minPrice', value)} /></div>
            <div><label>Giá cao nhất (VND)<input name="maxPrice" aria-invalid={error?.field === 'maxPrice'} aria-describedby={error ? 'customer-filter-error' : undefined} inputMode="numeric" value={draft.maxPrice ?? ''} onChange={event => update('maxPrice', event.target.value)} /></label>
            <PriceSlider key={`max-${appliedKey}`} label="Chọn giá cao nhất" ceiling={priceCeiling} value={draft.maxPrice} onChange={value => update('maxPrice', value)} /></div></div></>}
        </fieldset>
        <label className="check"><input type="checkbox" checked={!!draft.inStock} onChange={event => update('inStock', event.target.checked || undefined)} />Chỉ sản phẩm còn hàng</label>
        <p className="muted">Nếu chọn điều kiện giá, chính biến thể khớp giá phải còn mua được.</p>
        <label className="check"><input type="checkbox" checked={draft.isFeatured === true} onChange={event => update('isFeatured', event.target.checked || undefined)} />Sản phẩm nổi bật</label>
        <details><summary>Loại trừ</summary><p>Bỏ mọi sản phẩm thuộc loại hoặc thương hiệu đã chọn dưới đây.</p><div className="customer-filter-grid">
          <ChoiceList title="Loại sản phẩm cần loại trừ" field="excludedCategoryIds" options={categories} values={draft.excludedCategoryIds} change={values => update('excludedCategoryIds', values)} />
          <ChoiceList title="Thương hiệu cần loại trừ" field="excludedBrandIds" options={brands} values={draft.excludedBrandIds} change={values => update('excludedBrandIds', values)} />
        </div></details>
        {error && <p className="field-error" role="alert" id="customer-filter-error">{error.message}</p>}
      </div>
      <footer><button type="button" disabled={!ready} onClick={apply}>Áp dụng</button><button className="secondary" type="button" onClick={() => { setDraft(applied); setError(undefined); }}>Khôi phục bản đang áp dụng</button>
        <button className="text-button" type="button" onClick={() => { const empty = emptyCustomerProductFilters(); setDraft(empty); setError(undefined); onApply(empty); setOpen(false); }}>Xóa lọc nâng cao</button></footer>
    </dialog>, document.body)}
  </div>;
}
