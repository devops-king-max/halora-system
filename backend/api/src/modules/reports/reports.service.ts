import { Inject, Injectable } from '@nestjs/common';
import type { NormalizedReportQuery, ReportCell, ReportMatrix, ReportMatrixRow, ReportQuery, ReportType } from '@halora/api-client' with { 'resolution-mode': 'import' };
import { Database, Row, pagination } from '../../core/db';
import { Routes } from '../../core/registry';
import { AppError, assert } from '../../core/errors';

@Injectable()
export class ReportsService {
  constructor(@Inject(Database) private readonly db: Database) {}
  async get(type: ReportType, query: ReportQuery, all = false): Promise<ReportMatrix> {
    const { normalizeReportQuery, reportTitles, reportSummaryLabels, reportLimits } = await import('@halora/api-client');
    let options: NormalizedReportQuery;
    try { options = normalizeReportQuery(type, query); }
    catch (error) { throw new AppError(400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'Bộ lọc báo cáo không hợp lệ.'); }
    const selected = pagination(query as Row);
    if (type === 'summary') assert(selected.page === 1, 'VALIDATION_ERROR', 'Báo cáo tổng hợp chỉ có một trang.', 400);
    const empty = (): ReportCell => ({ amount: '0', ...(type === 'products' ? { quantity: 0 } : {}) });
    const quantity = (value: unknown): number => { const n = BigInt(String(value ?? '0')); assert(n >= 0n && n <= BigInt(Number.MAX_SAFE_INTEGER), 'VALIDATION_ERROR', 'Tổng số lượng vượt giới hạn hiển thị chính xác.', 400); return Number(n); };
    const cell = (amount: unknown, units?: unknown): ReportCell => ({ amount: String(amount ?? '0'), ...(type === 'products' ? { quantity: quantity(units) } : {}) });
    return this.db.snapshot(async () => {
      const base = { type, title: reportTitles[type], source: options.source, grain: options.grain, from: options.from, to: options.to, generatedAt: new Date().toISOString(), periods: options.periods };
      const period = options.grain === 'RANGE' ? "'range'" : `to_char(occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh','${options.grain === 'MONTH' ? 'YYYY-MM' : options.grain === 'QUARTER' ? 'YYYY-"Q"Q' : 'YYYY'}')`;
      const bound = "occurred_at>=($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND occurred_at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')";
      const args: unknown[] = [options.from, options.to];
      if (type === 'summary') {
        const results = await this.db.query(`WITH documents AS (
          SELECT issued_at AS occurred_at,total_amount AS amount,'INVOICE' AS source FROM invoices WHERE status='POSTED'
          UNION ALL SELECT posted_at,total_amount,'GOODS_RECEIPT' FROM goods_receipts WHERE status='POSTED'
        ), grouped AS (SELECT ${period} AS period,
          COALESCE(sum(amount) FILTER(WHERE source='INVOICE'),0) AS income,
          COALESCE(sum(amount) FILTER(WHERE source='GOODS_RECEIPT'),0) AS expense
          FROM documents WHERE ${bound} GROUP BY 1)
        SELECT period,income::text,expense::text,(income-expense)::text AS profit,
          sum(income) OVER()::text AS income_total,sum(expense) OVER()::text AS expense_total,
          sum(income-expense) OVER()::text AS profit_total FROM grouped ORDER BY period`, args);
        const byPeriod = new Map(results.map(row => [String(row.period), row]));
        const rows: ReportMatrixRow[] = (Object.keys(reportSummaryLabels) as ('income' | 'expense' | 'profit')[]).map(key => ({ key, id: null, code: null, name: reportSummaryLabels[key], values: options.periods.map(p => cell(byPeriod.get(p.key)?.[key])), total: cell(results[0]?.[key + 'Total']) }));
        return { ...base, rows, totals: null, meta: { page: 1, limit: 3, total: 3, totalPages: 1 } };
      }
      // Header dimensions never join document lines. Product dimensions only sum line snapshots.
      const invoice = options.source === 'INVOICE';
      const table = invoice ? 'invoices' : 'goods_receipts', time = invoice ? 'issued_at' : 'posted_at';
      let facts: string;
      if (type === 'products') {
        const lines = invoice ? 'invoice_items' : 'goods_receipt_items', foreignKey = invoice ? 'invoice_id' : 'receipt_id';
        facts = `SELECT li.product_id AS entity_id,p.code,li.product_name AS name,li.line_total AS amount,li.quantity::numeric AS quantity,d.${time} AS occurred_at,d.id::text||li.id::text AS tie FROM ${table} d JOIN ${lines} li ON li.${foreignKey}=d.id JOIN products p ON p.id=li.product_id WHERE d.status='POSTED'`;
      } else if (type === 'customers') {
        facts = `SELECT o.customer_id AS entity_id,c.code,o.customer_name AS name,d.total_amount AS amount,0::numeric AS quantity,d.issued_at AS occurred_at,d.id::text AS tie FROM invoices d JOIN orders o ON o.id=d.order_id JOIN customers c ON c.id=o.customer_id WHERE d.status='POSTED'`;
      } else {
        facts = `SELECT d.employee_id AS entity_id,e.code,d.employee_name AS name,d.total_amount AS amount,0::numeric AS quantity,d.${time} AS occurred_at,d.id::text AS tie FROM ${table} d JOIN employees e ON e.id=d.employee_id WHERE d.status='POSTED'`;
      }
      const cte = `WITH facts AS (${facts}), filtered AS (SELECT *,${period} AS period FROM facts WHERE ${bound}),
        labels AS (SELECT DISTINCT ON(entity_id) entity_id,code,name FROM filtered ORDER BY entity_id,occurred_at DESC,tie DESC),
        grouped AS (SELECT entity_id,period,sum(amount) AS amount,sum(quantity) AS quantity FROM filtered GROUP BY entity_id,period)`;
      const total = Number((await this.db.one(`${cte} SELECT count(*)::integer AS count FROM labels`, args)).count);
      if (all) assert(total <= reportLimits.rows, 'VALIDATION_ERROR', 'Bản xuất tối đa 10.000 dòng. Hãy thu hẹp kỳ báo cáo.', 413);
      const page = all ? 1 : selected.page, limit = all ? Math.max(1, total) : selected.limit, offset = all ? 0 : selected.offset;
      const totals = await this.db.query(`${cte}, totals AS (SELECT period,sum(amount) AS amount,sum(quantity) AS quantity FROM grouped GROUP BY period)
        SELECT period,amount::text,quantity::text,sum(amount) OVER()::text AS total_amount,sum(quantity) OVER()::text AS total_quantity FROM totals ORDER BY period`, args);
      const details = await this.db.query(`${cte}, paged AS (SELECT * FROM labels ORDER BY regexp_replace(code,'[0-9]+$',''),substring(code from '[0-9]+$')::numeric,code,entity_id LIMIT $3 OFFSET $4),
        cells AS (SELECT g.*,sum(g.amount) OVER(PARTITION BY g.entity_id) AS total_amount,sum(g.quantity) OVER(PARTITION BY g.entity_id) AS total_quantity FROM grouped g JOIN paged p ON p.entity_id=g.entity_id)
        SELECT p.entity_id,p.code,p.name,c.period,c.amount::text,c.quantity::text,c.total_amount::text,c.total_quantity::text
        FROM paged p JOIN cells c ON c.entity_id=p.entity_id ORDER BY regexp_replace(p.code,'[0-9]+$',''),substring(p.code from '[0-9]+$')::numeric,p.code,p.entity_id,c.period`, [...args, limit, offset]);
      const byEntity = new Map<string, ReportMatrixRow>();
      for (const record of details) {
        const id = String(record.entityId);
        let row = byEntity.get(id);
        if (!row) { row = { key: id, id, code: String(record.code), name: String(record.name), values: options.periods.map(empty), total: cell(record.totalAmount, record.totalQuantity) }; byEntity.set(id, row); }
        const index = options.periods.findIndex(p => p.key === record.period);
        assert(index >= 0, 'INTERNAL_ERROR', 'Kỳ báo cáo không khớp.', 500);
        row.values[index] = cell(record.amount, record.quantity);
      }
      const byPeriod = new Map(totals.map(row => [String(row.period), row]));
      return { ...base, rows: [...byEntity.values()], totals: { values: options.periods.map(p => cell(byPeriod.get(p.key)?.amount, byPeriod.get(p.key)?.quantity)), total: cell(totals[0]?.totalAmount, totals[0]?.totalQuantity) }, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    });
  }
  registerRoutes(routes: Routes): void {
    for (const type of ['summary', 'employees', 'customers', 'products'] as const) routes.add('GET', `/admin/reports/${type}`, { permission: 'reports.read' }, c => this.get(type, c.query));
  }
}
