import type { PaginationMeta } from './types.js';

export type ReportType = 'summary' | 'employees' | 'customers' | 'products';
export type ReportGrain = 'RANGE' | 'MONTH' | 'QUARTER' | 'YEAR';
export type ReportSource = 'INVOICE' | 'GOODS_RECEIPT' | 'BOTH';
/** Report aggregates may be negative and exceed the amount of one document. */
export type ReportAmount = string;
export interface ReportQuery {
  grain?: ReportGrain; source?: Exclude<ReportSource, 'BOTH'>;
  from?: string; to?: string; year?: number; fromYear?: number; toYear?: number;
  page?: number; limit?: number;
}
export interface ReportPeriod { key: string; label: string; from: string; to: string; }
export interface ReportCell { amount: ReportAmount; quantity?: number; }
export interface ReportMatrixRow { key: string; id: string | null; code: string | null; name: string; values: ReportCell[]; total: ReportCell; }
export interface ReportMatrixTotals { values: ReportCell[]; total: ReportCell; }
export interface ReportMatrix {
  type: ReportType; title: string; source: ReportSource; grain: ReportGrain;
  from: string; to: string; generatedAt: string; periods: ReportPeriod[];
  rows: ReportMatrixRow[]; totals: ReportMatrixTotals | null; meta: PaginationMeta;
}
export interface NormalizedReportQuery {
  source: ReportSource; grain: ReportGrain; from: string; to: string;
  periods: ReportPeriod[];
}
export const reportTitles: Record<ReportType, string> = { summary: 'Tổng hợp thu, chi và lợi nhuận', employees: 'Tổng tiền theo nhân viên', customers: 'Tổng tiền theo khách hàng', products: 'Số lượng và thành tiền theo sản phẩm' };
export const reportSourceLabels: Record<ReportSource, string> = { BOTH: 'Hóa đơn bán hàng và phiếu nhập đã ghi nhận', INVOICE: 'Hóa đơn bán hàng đã ghi nhận', GOODS_RECEIPT: 'Phiếu nhập hàng đã ghi nhận' };
export const reportSummaryLabels = { income: 'Tổng thu', expense: 'Tổng chi', profit: 'Lợi nhuận' } as const;
export const reportLimits = { years: 10, rows: 10000, fileBytes: 10 * 1024 * 1024 } as const;
export function vietnamYear(): number { return Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(new Date())); }
export function isReportDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0001-01-01' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
const yearText = (year: number) => String(year).padStart(4, '0');
const date = (year: number, month: number, day: number) => `${yearText(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const lastDay = (year: number, month: number): number => month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
export function normalizeReportQuery(type: ReportType, query: ReportQuery, currentYear = vietnamYear()): NormalizedReportQuery {
  if (!Object.hasOwn(reportTitles, type)) throw new Error('Loại báo cáo không hợp lệ.');
  const grain = query.grain ?? (type === 'employees' || type === 'customers' ? 'YEAR' : 'QUARTER');
  const allowed = type === 'summary' ? ['RANGE', 'MONTH', 'QUARTER', 'YEAR'] : type === 'products' ? ['QUARTER', 'YEAR'] : ['YEAR'];
  if (!allowed.includes(grain)) throw new Error('Cách chia kỳ không phù hợp với báo cáo này.');
  if (query.source !== undefined && !['INVOICE', 'GOODS_RECEIPT'].includes(query.source)) throw new Error('Nguồn chứng từ không hợp lệ.');
  if ((type === 'summary' && query.source !== undefined) || (type === 'customers' && query.source !== undefined && query.source !== 'INVOICE')) throw new Error('Nguồn chứng từ không phù hợp với báo cáo này.');
  const source: ReportSource = type === 'summary' ? 'BOTH' : type === 'customers' ? 'INVOICE' : query.source ?? 'INVOICE';
  const year = (value: unknown): number => { if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 9999) throw new Error('Năm phải là số nguyên từ 1 đến 9999.'); return value; };
  let periods: ReportPeriod[];
  if (grain === 'RANGE') {
    if (query.year !== undefined || query.fromYear !== undefined || query.toYear !== undefined || !isReportDate(query.from) || !isReportDate(query.to) || query.from > query.to) throw new Error('Chọn khoảng ngày hợp lệ, từ ngày không sau đến ngày.');
    periods = [{ key: 'range', label: `${query.from} – ${query.to}`, from: query.from, to: query.to }];
  } else if (grain === 'YEAR') {
    if (query.from !== undefined || query.to !== undefined || query.year !== undefined) throw new Error('Báo cáo theo năm chỉ nhận từ năm và đến năm.');
    const first = year(query.fromYear ?? currentYear - 2), last = year(query.toYear ?? currentYear);
    if (first > last || last - first + 1 > reportLimits.years) throw new Error('Chọn từ năm không sau đến năm, tối đa 10 năm.');
    periods = Array.from({ length: last - first + 1 }, (_, index) => { const y = first + index; return { key: yearText(y), label: yearText(y), from: date(y, 1, 1), to: date(y, 12, 31) }; });
  } else {
    if (query.from !== undefined || query.to !== undefined || query.fromYear !== undefined || query.toYear !== undefined) throw new Error('Báo cáo theo tháng/quý chỉ nhận một năm.');
    const y = year(query.year ?? currentYear), count = grain === 'MONTH' ? 12 : 4, width = grain === 'MONTH' ? 1 : 3;
    periods = Array.from({ length: count }, (_, index) => { const start = index * width + 1, end = start + width - 1; return { key: grain === 'MONTH' ? `${yearText(y)}-${String(start).padStart(2, '0')}` : `${yearText(y)}-Q${index + 1}`, label: grain === 'MONTH' ? `T${start}/${yearText(y)}` : `Q${index + 1}/${yearText(y)}`, from: date(y, start, 1), to: date(y, end, lastDay(y, end)) }; });
  }
  return { source, grain, from: periods[0].from, to: periods[periods.length - 1].to, periods };
}

/** Validate a complete exported matrix without trusting workbook metadata or cached formulas. */
export function validateReportSnapshot(input: unknown): ReportMatrix {
  const fail = (location: string, message: string): never => { throw new Error(`${location}: ${message}`); };
  if (!input || typeof input !== 'object') fail('Báo cáo', 'Nội dung không hợp lệ.');
  const r = input as ReportMatrix;
  if (!Object.hasOwn(reportTitles, r.type) || r.title !== reportTitles[r.type]) fail('Loại báo cáo', 'Không đúng định dạng Halora.');
  if (!isReportDate(r.from) || !isReportDate(r.to)) fail('Kỳ báo cáo', 'Ngày không hợp lệ.');
  const query: ReportQuery = r.grain === 'RANGE' ? { grain: r.grain, from: r.from, to: r.to } : r.grain === 'YEAR' ? { grain: r.grain, fromYear: Number(r.from.slice(0, 4)), toYear: Number(r.to.slice(0, 4)) } : { grain: r.grain, year: Number(r.from.slice(0, 4)) };
  if (r.type !== 'summary') query.source = r.source as Exclude<ReportSource, 'BOTH'>;
  const expected = normalizeReportQuery(r.type, query);
  if (r.source !== expected.source || r.from !== expected.from || r.to !== expected.to || JSON.stringify(r.periods) !== JSON.stringify(expected.periods)) fail('Kỳ báo cáo', 'Nguồn hoặc danh sách kỳ không khớp.');
  if (typeof r.generatedAt !== 'string' || !Number.isFinite(Date.parse(r.generatedAt)) || new Date(r.generatedAt).toISOString() !== r.generatedAt) fail('Thời điểm xuất', 'Không hợp lệ.');
  if (!Array.isArray(r.rows) || r.rows.length > reportLimits.rows) fail('Bảng dữ liệu', 'Tối đa 10.000 dòng.');
  const quantity = r.type === 'products';
  function cell(value: ReportCell, where: string, signed = false): void {
    if (!value || typeof value !== 'object' || typeof value.amount !== 'string' || !/^-?(0|[1-9]\d{0,79})$/.test(value.amount) || value.amount === '-0' || (!signed && BigInt(value.amount) < 0n)) fail(where, 'Số tiền phải là chuỗi số nguyên VND hợp lệ.');
    if (quantity ? !Number.isSafeInteger(value.quantity) || value.quantity! < 0 : value.quantity !== undefined) fail(where, 'Số lượng không hợp lệ.');
    if (Object.keys(value).some(key => !['amount', 'quantity'].includes(key))) fail(where, 'Có thuộc tính không được hỗ trợ.');
  }
  const sum = (values: ReportCell[]): ReportCell => ({ amount: values.reduce((n, v) => n + BigInt(v.amount), 0n).toString(), ...(quantity ? { quantity: values.reduce((n, v) => n + v.quantity!, 0) } : {}) });
  const equal = (a: ReportCell, b: ReportCell) => a.amount === b.amount && a.quantity === b.quantity;
  const keys = new Set<string>(), codes = new Set<string>();
  r.rows.forEach((row, index) => {
    const where = `Dòng ${index + 3}`;
    if (!row || typeof row.key !== 'string' || keys.has(row.key) || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 2000 || !Array.isArray(row.values) || row.values.length !== r.periods.length) fail(where, 'Mã, tên hoặc số cột không hợp lệ/trùng.');
    keys.add(row.key);
    if (r.type === 'summary') {
      if (row.key !== Object.keys(reportSummaryLabels)[index] || row.name !== reportSummaryLabels[row.key as keyof typeof reportSummaryLabels] || row.id !== null || row.code !== null) fail(where, 'Dòng chỉ tiêu không hợp lệ.');
    } else {
      if (typeof row.id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(row.id) || row.key !== row.id || typeof row.code !== 'string' || !row.code.trim() || row.code.length > 255 || codes.has(row.code)) fail(where, 'Mã đối tượng không hợp lệ/trùng.');
      codes.add(row.code!);
    }
    row.values.forEach((value, p) => cell(value, `${where}, ${r.periods[p].label}`, row.key === 'profit'));
    cell(row.total, `${where}, Tổng cộng`, row.key === 'profit');
    if (!equal(sum(row.values), row.total)) fail(where, 'Tổng cộng không khớp các kỳ.');
  });
  if (r.type === 'summary') {
    if (r.rows.length !== 3 || r.totals !== null) fail('Tổng hợp', 'Cần đúng ba dòng chỉ tiêu.');
    for (let p = 0; p < r.periods.length; p++) if (BigInt(r.rows[0].values[p].amount) - BigInt(r.rows[1].values[p].amount) !== BigInt(r.rows[2].values[p].amount)) fail(r.periods[p].label, 'Lợi nhuận không bằng thu trừ chi.');
  } else {
    if (!r.totals || !Array.isArray(r.totals.values) || r.totals.values.length !== r.periods.length) fail('Tổng cộng', 'Thiếu hoặc sai số cột.');
    const totals = r.totals!;
    totals.values.forEach((value, p) => { cell(value, `Tổng cộng ${r.periods[p].label}`); if (!equal(value, sum(r.rows.map(row => row.values[p])))) fail(`Tổng cộng ${r.periods[p].label}`, 'Không khớp các dòng.'); });
    cell(totals.total, 'Tổng cộng');
    if (!equal(totals.total, sum(totals.values))) fail('Tổng cộng', 'Không khớp các kỳ.');
  }
  if (!r.meta || r.meta.page !== 1 || !Number.isInteger(r.meta.limit) || r.meta.limit < Math.max(1, r.rows.length) || r.meta.limit > reportLimits.rows || r.meta.total !== r.rows.length || r.meta.totalPages !== (r.rows.length ? 1 : 0)) fail('Phân trang', 'File phải chứa đầy đủ kết quả.');
  return r;
}
