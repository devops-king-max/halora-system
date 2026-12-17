import type { InvoiceDetail } from "@halora/api-client";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/common/StatusBadge";
import { formatDateTime, formatVnd } from "../../utils/format";
import "./InvoiceReceipt.css";

export function InvoiceReceipt({ invoice }: { invoice: InvoiceDetail }) {
  return (
    <article className="invoice-receipt" aria-label={`Phiếu hóa đơn ${invoice.invoiceCode}`}>
      <header className="invoice-receipt-heading">
        <div className="invoice-receipt-brand">halora</div>
        <div className="invoice-receipt-brand-caption">COSMETICS</div>
        <h2>HÓA ĐƠN BÁN HÀNG</h2>
        <div className="invoice-receipt-number">Số: <strong>{invoice.invoiceCode}</strong></div>
        <StatusBadge type="document" status={invoice.status} />
      </header>

      <dl className="invoice-receipt-meta">
        <div><dt>Đơn hàng</dt><dd><Link to={`/orders/${invoice.orderId}`}>{invoice.orderCode}</Link></dd></div>
        <div><dt>Ngày lập</dt><dd>{formatDateTime(invoice.createdAt)}</dd></div>
        <div><dt>Nhân viên lập</dt><dd>{invoice.employeeName}</dd></div>
        <div><dt>Ngày phát hành</dt><dd>{invoice.issuedAt ? formatDateTime(invoice.issuedAt) : "Chưa phát hành"}</dd></div>
      </dl>

      <section className="invoice-receipt-items" aria-label="Mặt hàng hóa đơn">
        <div className="invoice-receipt-items-heading"><span>Mặt hàng</span><span>Thành tiền</span></div>
        <ol>
          {invoice.items.map((item, index) => (
            <li key={item.id}>
              <div className="invoice-receipt-item-copy">
                <strong>{index + 1}. {item.productName}</strong>
                <span>{item.variantName} · {item.sku}</span>
                <span>{item.quantity.toLocaleString("vi-VN")} × {formatVnd(item.unitPrice)}</span>
              </div>
              <strong className="invoice-receipt-line-total">{formatVnd(item.lineTotal)}</strong>
            </li>
          ))}
        </ol>
        {invoice.items.length === 0 && <p className="invoice-receipt-empty">Hóa đơn chưa có mặt hàng.</p>}
      </section>

      <div className="invoice-receipt-total"><span>TỔNG TIỀN HÀNG</span><strong>{formatVnd(invoice.totalAmount)}</strong></div>
      {invoice.note && <section className="invoice-receipt-note"><strong>Ghi chú</strong><p>{invoice.note}</p></section>}
      <p className="invoice-receipt-explanation">Tiền hàng theo đơn giá gốc đã chốt. Các khoản giảm giá, phí giao hàng và số phải trả được theo dõi tại đơn hàng {invoice.orderCode}.</p>
      <footer className="invoice-receipt-footer"><span>Nhân viên lập hóa đơn</span><strong>{invoice.employeeName}</strong><p>Cảm ơn quý khách đã mua hàng tại Halora!</p></footer>
    </article>
  );
}
