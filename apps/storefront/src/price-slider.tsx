import { useState } from 'react';
import {
  customerPriceOptions, priceAtSliderPosition, priceSliderState, withCustomerPriceMode,
  type CustomerPriceMode, type CustomerProductFilters,
} from '@halora/api-client';
import { money } from './ui';

/** One range slider; the chosen amount is shown in a bubble that travels with the thumb. */
export function PriceSlider({ ceiling, value, onChange, label = 'Chọn giá cần so sánh', name, invalid, describedBy }: {
  ceiling?: string; value?: string; onChange: (value: string) => void; label?: string; name?: string; invalid?: boolean; describedBy?: string;
}) {
  const [remembered, setRemembered] = useState<string>();
  const slider = priceSliderState(ceiling, value, remembered);
  const select = (position: number) => {
    if (slider.maximum !== undefined && slider.steps > 0) {
      setRemembered(slider.maximum);
      onChange(priceAtSliderPosition(slider.maximum, position));
    }
  };
  const ratio = slider.steps > 0 ? slider.position / slider.steps : 0;
  return <div className="customer-price-slider">
    <div className="customer-price-track">
      {/* The bubble stays inside the track: 16px thumb half-width keeps it aligned at both ends. */}
      <output className="customer-price-bubble" htmlFor={name} style={{ left: `calc(${ratio * 100}% + ${(0.5 - ratio) * 16}px)` }}>
        {slider.amount === undefined ? 'Kéo để chọn' : money(slider.amount)}
      </output>
      <input type="range" id={name} name={name} aria-label={label} aria-invalid={invalid} aria-describedby={describedBy}
        min={0} max={Math.max(1, slider.steps)} step={1}
        disabled={slider.maximum === undefined || slider.steps === 0} value={slider.position}
        aria-valuetext={slider.amount === undefined ? 'Chưa chọn giá' : money(slider.amount)}
        onChange={event => select(Number(event.target.value))}
        onPointerUp={event => select(Number(event.currentTarget.value))}
        onKeyUp={event => { if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)) select(Number(event.currentTarget.value)); }} />
    </div>
    {slider.maximum === undefined ? <p className="muted">Cần tải danh sách sản phẩm để dùng thanh trượt.</p> : <div className="customer-price-slider-bounds"><span>{money('0')}</span><span>{money(slider.maximum)}</span></div>}
  </div>;
}

const modeOf = (filters: CustomerProductFilters): CustomerPriceMode | undefined =>
  filters.priceOperator ?? (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 'range' : undefined);

/**
 * Price condition without dropdown or text input: the comparison (>, <, >=, <=, =, ≠, range) is picked
 * on the slider control itself and the amount is read from the slider thumb.
 */
export function PriceCondition({ draft, ceiling, onChange, invalidField, describedBy }: {
  draft: CustomerProductFilters; ceiling?: string; onChange: (next: CustomerProductFilters) => void; invalidField?: string; describedBy?: string;
}) {
  const mode = modeOf(draft);
  const clear = () => {
    const next = { ...draft }; delete next.priceOperator; delete next.priceValue; delete next.minPrice; delete next.maxPrice; onChange(next);
  };
  return <div className="customer-price-condition">
    <div className="customer-price-operators" role="radiogroup" aria-label="Phép so sánh giá">
      {customerPriceOptions.map(option => <button key={option.value} type="button" role="radio" aria-checked={mode === option.value}
        className={`customer-price-operator${mode === option.value ? ' selected' : ''}`} title={option.label} aria-label={option.label}
        onClick={() => onChange(withCustomerPriceMode(draft, option.value))}>{option.symbol || 'Khoảng'}</button>)}
      <button type="button" className="text-button" disabled={!mode} onClick={clear}>Bỏ lọc giá</button>
    </div>
    {mode === undefined && <p className="muted">Chọn một phép so sánh để kéo thanh trượt giá.</p>}
    {mode !== undefined && mode !== 'range' && <PriceSlider name="priceValue" ceiling={ceiling} value={draft.priceValue}
      invalid={invalidField === 'priceValue'} describedBy={describedBy} onChange={priceValue => onChange({ ...draft, priceValue })} />}
    {mode === 'range' && <div className="customer-filter-grid">
      <PriceSlider name="minPrice" label="Giá thấp nhất" ceiling={ceiling} value={draft.minPrice} invalid={invalidField === 'minPrice'} describedBy={describedBy} onChange={minPrice => onChange({ ...draft, minPrice })} />
      <PriceSlider name="maxPrice" label="Giá cao nhất" ceiling={ceiling} value={draft.maxPrice} invalid={invalidField === 'maxPrice'} describedBy={describedBy} onChange={maxPrice => onChange({ ...draft, maxPrice })} />
    </div>}
    {mode === 'ne' && <p className="muted">Sản phẩm có ít nhất một biến thể giá khác mức này sẽ được hiển thị.</p>}
  </div>;
}
