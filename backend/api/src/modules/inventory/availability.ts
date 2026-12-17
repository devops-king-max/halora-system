import { assert } from '../../core/errors';

export const availableQuantity = (stockQuantity: number, lowStockThreshold: number): number =>
  Math.max(0, stockQuantity - lowStockThreshold);

export function assertPurchasableStock(stockQuantity: number, lowStockThreshold: number, quantity: number, sku: unknown): void {
  const available = availableQuantity(stockQuantity, lowStockThreshold);
  assert(quantity <= available, 'INSUFFICIENT_STOCK', available > 0
    ? `${String(sku)} chỉ có thể mua tối đa ${available} sản phẩm. Vui lòng giảm số lượng.`
    : `${String(sku)} hiện đã hết hàng. Vui lòng chọn sản phẩm khác.`);
}
