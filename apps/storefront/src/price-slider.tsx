import { useState } from 'react';
import { priceAtSliderPosition, priceSliderState } from '@halora/api-client';
import { money } from './ui';

export function PriceSlider({ ceiling, value, onChange, label = 'Chọn giá cần so sánh' }: { ceiling?: string; value?: string; onChange: (value: string) => void; label?: string }) {
  const [remembered, setRemembered] = useState<string>();
  const slider = priceSliderState(ceiling, value, remembered);
  const select = (position: number) => {
    if (slider.maximum !== undefined && slider.steps > 0) {
      setRemembered(slider.maximum);
      onChange(priceAtSliderPosition(slider.maximum, position));
    }
  };
  return <div className="customer-price-slider">
    <label>{label}<input type="range" aria-label={label} min={0} max={Math.max(1, slider.steps)} step={1}
      disabled={slider.maximum === undefined || slider.steps === 0} value={slider.position}
      aria-valuetext={slider.amount === undefined ? 'Chưa nhập giá' : money(slider.amount)}
      onChange={event => select(Number(event.target.value))}
      onPointerUp={event => select(Number(event.currentTarget.value))}
      onKeyUp={event => { if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)) select(Number(event.currentTarget.value)); }} /></label>
    {slider.maximum === undefined ? <p className="muted">Cần tải danh sách sản phẩm để dùng thanh trượt.</p> : <div className="customer-price-slider-bounds"><span>{money('0')}</span><span>{money(slider.maximum)}</span></div>}
  </div>;
}
