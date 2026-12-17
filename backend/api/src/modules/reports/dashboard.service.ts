import { Inject, Injectable } from '@nestjs/common';
import { Database, Row, pagination } from '../../core/db';
import { Routes } from '../../core/registry';
import { assert } from '../../core/errors';

@Injectable()
export class DashboardService {
  constructor(@Inject(Database) private readonly db: Database) {}
  async get(query: Row) {
    if (query.from && query.to) assert(new Date(String(query.from)) < new Date(String(query.to)), 'VALIDATION_ERROR', 'Thời gian bắt đầu phải trước kết thúc.', 400);
    return this.db.snapshot(async () => {
      const args: unknown[] = [];
      if (query.from) args.push(query.from);
      if (query.to) args.push(query.to);
      const where = (column: string) => `${query.from ? ` AND ${column}>=$1::timestamptz` : ''}${query.to ? ` AND ${column}<$${args.length}::timestamptz` : ''}`;
      const scalar = async (sql: string) => String((await this.db.one(sql, args)).value ?? '0');
      const metrics = [
        { key: 'invoiceCount', label: 'Số hóa đơn ghi nhận', value: await scalar(`SELECT count(*)::text AS value FROM invoices s JOIN orders o ON o.id=s.order_id WHERE s.status='POSTED'${where('s.issued_at')}`), unit: 'COUNT' },
        { key: 'invoiceAmount', label: 'Giá trị hóa đơn theo giá gốc', value: await scalar(`SELECT COALESCE(sum(s.total_amount),0)::text AS value FROM invoices s JOIN orders o ON o.id=s.order_id WHERE s.status='POSTED'${where('s.issued_at')}`), unit: 'VND' },
        { key: 'completedOrders', label: 'Đơn hoàn tất', value: await scalar(`SELECT count(*)::text AS value FROM orders s WHERE s.status='COMPLETED'${where('s.completed_at')}`), unit: 'COUNT' },
        { key: 'completedOrderAmount', label: 'Giá trị phải trả của đơn hoàn tất', value: await scalar(`SELECT COALESCE(sum(s.total_amount),0)::text AS value FROM orders s WHERE s.status='COMPLETED'${where('s.completed_at')}`), unit: 'VND' },
      ];
      const statuses = await this.db.query(`SELECT s.status,count(*)::text AS value FROM orders s WHERE true${where('s.created_at')} GROUP BY s.status ORDER BY s.status`, args);
      for (const row of statuses) metrics.push({ key: `status_${row.status}`, label: `Đơn ${row.status}`, value: String(row.value), unit: 'COUNT' });
      const points = await this.db.query(`SELECT to_char(s.completed_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD') AS period,sum(s.total_amount)::text AS value FROM orders s WHERE s.status='COMPLETED'${where('s.completed_at')} GROUP BY 1 ORDER BY 1`, args);
      const { page, limit, offset } = pagination(query);
      const total = Number((await this.db.one(`SELECT count(*)::integer AS value FROM orders s WHERE true${where('s.created_at')}`, args)).value);
      const rows = await this.db.query(`SELECT s.id,s.order_code AS code,s.customer_name,s.status,s.total_amount,s.created_at FROM orders s WHERE true${where('s.created_at')} ORDER BY s.created_at DESC, s.id DESC LIMIT $${args.length + 1} OFFSET $${args.length + 2}`, [...args, limit, offset]);
      const columns = [{ key: 'code', label: 'Mã đơn', type: 'TEXT' }, { key: 'customerName', label: 'Khách hàng', type: 'TEXT' }, { key: 'status', label: 'Trạng thái', type: 'STATUS' }, { key: 'totalAmount', label: 'Tổng phải trả', type: 'MONEY' }, { key: 'createdAt', label: 'Ngày đặt', type: 'DATETIME' }];
      return { metrics, series: [{ key: 'completedOrderAmount', name: 'Giá trị đơn hoàn tất', unit: 'VND', points }], columns, rows: rows.map(row => ({ key: row.id, values: Object.fromEntries(columns.map(col => [col.key, row[col.key] ?? null])), sourceType: 'ORDER', sourceId: row.id })), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    });
  }
  registerRoutes(routes: Routes): void { routes.add('GET', '/admin/dashboard', { permission: 'reports.read' }, c => this.get(c.query)); }
}
