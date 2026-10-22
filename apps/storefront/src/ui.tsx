import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError, type OrderAmounts, type PaginationMeta, type PublicProductSummary } from '@halora/api-client';

export const money = (value: string | bigint) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(BigInt(value));
export function productPrice(product: Pick<PublicProductSummary, 'discountedPriceFrom' | 'discountedPriceTo'>) {
  const { discountedPriceFrom: from, discountedPriceTo: to } = product;
  if (from === null || to === null) return 'Chưa có giá bán';
  return BigInt(from) === BigInt(to) ? money(from) : `${money(from)} - ${money(to)}`;
}
export const date = (value: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
export const statusLabels: Record<string, string> = {
  PENDING_CONFIRMATION: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', SHIPPING: 'Đang giao', COMPLETED: 'Hoàn tất', CANCELLED: 'Đã hủy',
  PENDING: 'Chờ xử lý', SUCCEEDED: 'Thành công', FAILED: 'Thất bại', COD: 'Thanh toán khi nhận hàng', BANK_TRANSFER: 'Chuyển khoản',
};
export const label = (status: string) => statusLabels[status] || status;
const fieldLabels: Record<string, string> = { fullName: 'Họ và tên', username: 'Tên đăng nhập', email: 'Email', phone: 'Điện thoại', password: 'Mật khẩu', currentPassword: 'Mật khẩu hiện tại', newPassword: 'Mật khẩu mới', identifier: 'Tên đăng nhập hoặc email', recipientName: 'Tên người nhận', recipientPhone: 'Điện thoại người nhận', addressLine: 'Địa chỉ', provinceName: 'Tỉnh/Thành phố', wardName: 'Phường/Xã', version: 'Phiên bản dữ liệu', voucherCode: 'Mã voucher', quantity: 'Số lượng', items: 'Sản phẩm', addressId: 'Địa chỉ nhận hàng', paymentMethod: 'Phương thức thanh toán', quoteToken: 'Báo giá', note: 'Ghi chú', reason: 'Lý do' };
export function ErrorNotice({ error, retry }: { error: unknown; retry?: () => unknown }) {
  if (!error) return null;
  const message = error instanceof ApiClientError ? `${error.message}${error.status === 409 ? ' Vui lòng tải lại dữ liệu mới trước khi tiếp tục.' : ''}`
    : error instanceof Error && error.message !== 'Failed to fetch' ? error.message : 'Không kết nối được máy chủ. Vui lòng kiểm tra kết nối và thử lại.';
  return <div role="alert" className="notice error"><p>{message}</p>{error instanceof ApiClientError && error.fieldErrors && <ul>{Object.entries(error.fieldErrors).map(([field, errors]) => <li key={field}>{fieldLabels[field] || 'Thông tin nhập'}: {errors.join(' ')}</li>)}</ul>}{retry && <button type="button" className="secondary" onClick={() => void retry()}>Thử lại</button>}</div>;
}
export function State({ loading, error, retry, empty, children }: { loading: boolean; error: unknown; retry: () => unknown; empty?: string | false; children: ReactNode }) {
  if (loading) return <div className="state" role="status">Đang tải dữ liệu…</div>;
  if (error) return <ErrorNotice error={error} retry={retry} />;
  if (empty) return <div className="state"><p>{empty}</p></div>;
  return <>{children}</>;
}
export function Photo({ url, name }: { url: string | null; name: string }) {
  return url ? <img className="product-photo" src={url} alt={name} loading="lazy" /> : <div className="no-photo">Chưa có ảnh</div>;
}
export function ProductCard({ product }: { product: PublicProductSummary }) {
  return (
    <Link className="product-card" to={`/products/${product.id}`}>
      <div className="product-photo-wrap">
        <Photo url={product.thumbnailUrl} name={product.name} />
        {product.isFeatured && <span className="product-badge featured">Nổi bật</span>}
        <span className="product-hover-action">Xem chi tiết →</span>
      </div>
      <div className="product-copy">
        <span className="eyebrow">{product.brandName}</span>
        <h3>{product.name}</h3>
        <p className="muted">{product.code} · {product.categoryName}</p>
        {product.originalPriceFrom !== null && product.discountedPriceFrom !== null && BigInt(product.originalPriceFrom) > BigInt(product.discountedPriceFrom) && <p className="discount"><del>{money(product.originalPriceFrom)}</del> · Giảm {product.discountPercent}%</p>}
        <div className="product-card-footer">
          <strong>{productPrice(product)}</strong>
        </div>
      </div>
    </Link>
  );
}
export function Pager({ meta, onPage }: { meta?: PaginationMeta; onPage: (page: number) => void }) {
  if (!meta || meta.totalPages < 2) return null;
  return <nav className="pager" aria-label="Phân trang"><button className="secondary" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>Trang trước</button><span>{meta.page} / {meta.totalPages}</span><button className="secondary" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>Trang sau</button></nav>;
}
export function Amounts({ amounts }: { amounts: OrderAmounts }) {
  const rows: [string, string][] = [['Tiền hàng', amounts.subtotalAmount], ['Giảm sản phẩm', amounts.productDiscountAmount], ['Giảm theo hóa đơn', amounts.orderDiscountAmount], ['Giảm voucher', amounts.voucherDiscountAmount], ['Phí giao hàng', amounts.shippingFee]];
  return <dl className="amounts">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{name.startsWith('Giảm') ? '−' : ''}{money(value)}</dd></div>)}<div className="grand-total"><dt>Tổng phải trả</dt><dd>{money(amounts.totalAmount)}</dd></div></dl>;
}
export function Title({ children, subtitle }: { children: ReactNode; subtitle?: string }) {
  return <div className="page-title"><span className="eyebrow">HALORA COSMETICS</span><h1>{children}</h1>{subtitle && <p className="muted">{subtitle}</p>}</div>;
}
