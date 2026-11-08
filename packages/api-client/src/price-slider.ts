import type { Money, PublicProductFilterVariant } from './types.js';
import { assertPublicFilterVariants } from './customer-product-search.js';

const limit = 999999999999999999n;
const amount = (value?: string): bigint | undefined => {
  const text = value?.trim();
  return text && /^\d{1,18}$/.test(text) ? BigInt(text) : undefined;
};

/** Presentation bounds come from the full public snapshot, never the filtered page. */
export function catalogPriceCeiling(products?: readonly { filterVariants?: PublicProductFilterVariant[] }[]): Money | undefined {
  if (!products) return undefined;
  let maximum = 0n;
  for (const product of products) {
    assertPublicFilterVariants(product.filterVariants);
    for (const variant of product.filterVariants) {
      const price = BigInt(variant.discountedPrice);
      if (price > maximum) maximum = price;
    }
  }
  return (maximum > limit ? limit : maximum).toString();
}

export interface PriceSliderState {
  maximum: Money | undefined;
  amount: Money | undefined;
  steps: number;
  position: number;
}

/** Only the bounded thumb position is a Number. Money stays an exact integer. */
export function priceSliderState(catalogCeiling: Money | undefined, input?: string, rememberedCeiling?: Money): PriceSliderState {
  const value = amount(input);
  if (catalogCeiling === undefined) return { maximum: undefined, amount: value?.toString(), steps: 0, position: 0 };
  let maximum = amount(catalogCeiling) ?? 0n;
  for (const candidate of [value, amount(rememberedCeiling)]) if (candidate !== undefined && candidate > maximum) maximum = candidate;
  const steps = Number(maximum < 1000n ? maximum : 1000n);
  const position = maximum === 0n || value === undefined ? 0 : Number((value * BigInt(steps) + maximum / 2n) / maximum);
  return { maximum: maximum.toString(), amount: value?.toString(), steps, position };
}

export function priceAtSliderPosition(maximum: Money, position: number): Money {
  const max = amount(maximum) ?? 0n;
  const steps = Number(max < 1000n ? max : 1000n);
  if (!steps) return '0';
  const tick = Math.max(0, Math.min(steps, Number.isFinite(position) ? Math.round(position) : 0));
  return ((BigInt(tick) * max + BigInt(steps) / 2n) / BigInt(steps)).toString();
}
