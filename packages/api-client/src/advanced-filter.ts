/** Shared, data-only vocabulary for administrator list filters. No business data is stored here. */
export type FilterOperator = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'notContains' | 'isNull' | 'notNull';
export type FilterKind = 'text' | 'code' | 'integer' | 'money' | 'date' | 'enum' | 'boolean' | 'set';
export interface FilterField { key: string; label: string; kind: FilterKind; nullable?: boolean; options?: readonly { value: string; label: string }[]; }
export interface FilterCondition { kind: 'condition'; field: string; operator: FilterOperator; value?: string | boolean; not?: boolean; }
export interface FilterGroup { kind: 'group'; logic: 'AND' | 'OR'; children: AdvancedFilter[]; not?: boolean; }
export type AdvancedFilter = FilterCondition | FilterGroup;
export interface AdminAdvancedQuery { advancedFilter?: AdvancedFilter; }
export const filterLimits = { conditions: 20, depth: 3, encodedBytes: 4096 } as const;
const options = (values: Record<string, string>) => Object.entries(values).map(([value, label]) => ({ value, label }));
const active = options({ ACTIVE: 'Đang hoạt động', INACTIVE: 'Ngừng hoạt động' });
const account = options({ ACTIVE: 'Đang hoạt động', LOCKED: 'Đã khóa', INACTIVE: 'Ngừng hoạt động' });
const document = options({ DRAFT: 'Bản nháp', POSTED: 'Đã ghi nhận', CANCELLED: 'Đã hủy' });
const f = (key: string, label: string, kind: FilterKind = 'text', nullable = false, choices?: FilterField['options']): FilterField => ({ key, label, kind, nullable, options: choices });
const status = (choices = active) => f('status', 'Trạng thái', 'enum', false, choices);
const updated = f('updatedAt', 'Ngày cập nhật', 'date');
const created = f('createdAt', 'Ngày tạo', 'date');
const code = f('code', 'Mã', 'code');
const name = f('name', 'Tên');
const fullName = f('fullName', 'Họ và tên');
const phone = f('phone', 'Số điện thoại');
const email = f('email', 'Email');
const employee = f('employeeName', 'Người lập');
const total = f('totalAmount', 'Tổng tiền', 'money');
const sku = f('sku', 'SKU', 'code');
const roles = options({ ADMIN: 'Quản trị viên', SALES: 'Bán hàng', WAREHOUSE: 'Kho', ACCOUNTANT: 'Kế toán', CUSTOMER: 'Khách hàng' });
export const advancedFilterFields = {
  accounts: [code, f('realm', 'Phân vùng', 'enum', false, options({ STAFF: 'Nhân viên', CUSTOMER: 'Khách hàng' })), f('username', 'Tên đăng nhập'), email, f('roleCode', 'Vai trò', 'set', false, roles), status(account), created],
  customers: [code, fullName, phone, email, status(), f('accountStatus', 'Trạng thái tài khoản', 'enum', false, account), created],
  employees: [code, fullName, phone, email, f('hasAccount', 'Đã có tài khoản', 'boolean'), status(), updated],
  categories: [code, name, f('description', 'Mô tả', 'text', true), status(), updated],
  brands: [code, name, f('description', 'Mô tả', 'text', true), status(), updated],
  products: [code, name, f('slug', 'Slug'), f('sku', 'SKU', 'set'), f('categoryName', 'Loại sản phẩm'), f('brandName', 'Thương hiệu'), f('isFeatured', 'Nổi bật', 'boolean'), f('stockQuantity', 'Tổng tồn', 'integer'), f('minPrice', 'Giá thấp nhất', 'money', true), f('maxPrice', 'Giá cao nhất', 'money', true), status(), updated],
  suppliers: [code, name, f('contactName', 'Người liên hệ'), phone, email, f('address', 'Địa chỉ'), status(), updated],
  orders: [f('orderCode', 'Mã đơn hàng', 'code'), f('customerName', 'Khách hàng'), total, f('paidAmount', 'Tiền đã thu', 'money'), f('refundedAmount', 'Tiền đã hoàn', 'money'), f('paymentMethod', 'Thanh toán', 'enum', false, options({ COD: 'COD', BANK_TRANSFER: 'Chuyển khoản' })), status(options({ PENDING_CONFIRMATION: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', SHIPPING: 'Đang giao hàng', COMPLETED: 'Hoàn tất', CANCELLED: 'Đã hủy' })), created],
  invoices: [f('invoiceCode', 'Mã hóa đơn', 'code'), f('orderCode', 'Mã đơn hàng', 'code'), f('totalAmount', 'Tổng tiền hàng', 'money'), employee, status(document), created, f('issuedAt', 'Ngày phát hành', 'date', true)],
  'goods-receipts': [f('receiptCode', 'Mã phiếu nhập', 'code'), f('supplierName', 'Nhà cung cấp'), employee, f('receivedAt', 'Ngày nhập kho', 'date', true), total, status(document)],
  'inventory-adjustments': [f('adjustmentCode', 'Mã phiếu điều chỉnh', 'code'), f('reason', 'Lý do'), employee, status(document), created, f('postedAt', 'Ngày ghi nhận', 'date', true)],
  promotions: [code, name, f('type', 'Loại khuyến mãi', 'enum', false, options({ PRODUCT: 'Sản phẩm', ORDER: 'Hóa đơn', VOUCHER: 'Voucher' })), status(options({ DRAFT: 'Bản nháp', ACTIVE: 'Đã bật', PAUSED: 'Tạm dừng', ENDED: 'Đã kết thúc' })), f('startsAt', 'Ngày bắt đầu', 'date'), f('endsAt', 'Ngày kết thúc', 'date'), f('hasUsage', 'Đã phát sinh lượt dùng', 'boolean'), f('validity', 'Hiệu lực', 'enum', false, options({ INACTIVE: 'Không áp dụng', UPCOMING: 'Chưa đến hạn', EXPIRED: 'Đã hết hạn', EFFECTIVE: 'Đang áp dụng' }))],
  banners: [code, f('title', 'Tiêu đề'), f('subtitle', 'Phụ đề', 'text', true), f('linkUrl', 'Liên kết đích', 'text', true), f('sortOrder', 'Thứ tự', 'integer'), status(), updated],
  balances: [sku, f('productName', 'Tên sản phẩm'), f('variantName', 'Tên biến thể'), f('stockQuantity', 'Số lượng tồn', 'integer'), f('lowStockThreshold', 'Ngưỡng cảnh báo', 'integer'), updated],
  movements: [sku, f('type', 'Loại biến động', 'enum', false, options({ RECEIPT: 'Nhập kho', SALE: 'Xuất bán', CANCELLATION: 'Hoàn kho', ADJUSTMENT: 'Điều chỉnh' })), f('quantityDelta', 'Số lượng thay đổi', 'integer'), f('quantityAfter', 'Tồn sau biến động', 'integer'), f('sourceType', 'Loại chứng từ', 'enum', false, options({ GOODS_RECEIPT: 'Phiếu nhập', ORDER: 'Đơn hàng', ORDER_CANCEL: 'Hủy đơn', INVENTORY_ADJUSTMENT: 'Phiếu điều chỉnh' })), f('performedByName', 'Người thực hiện', 'text', true), f('note', 'Ghi chú', 'text', true), created],
} satisfies Record<string, FilterField[]>;
export type FilterResource = keyof typeof advancedFilterFields;
export const filterOperatorLabels: Record<FilterOperator, string> = { eq: '= Bằng', ne: '≠ Khác', gt: '> Lớn hơn', gte: '>= Lớn hơn hoặc bằng', lt: '< Nhỏ hơn', lte: '<= Nhỏ hơn hoặc bằng', contains: 'Chứa', notContains: 'Không chứa', isNull: 'Chưa có giá trị', notNull: 'Có giá trị' };
export function operatorsFor(field: FilterField): FilterOperator[] {
  const operators: FilterOperator[] = ['eq', 'ne'];
  if (['code', 'integer', 'money', 'date'].includes(field.kind)) operators.push('gt', 'gte', 'lt', 'lte');
  if (field.kind === 'text' || (field.kind === 'set' && !field.options)) operators.push('contains', 'notContains');
  if (field.nullable || field.kind === 'set') operators.push('isNull', 'notNull');
  return operators;
}
export class AdvancedFilterError extends Error {
  constructor(message: string, public readonly path: string = 'advancedFilter') { super(message); this.name = 'AdvancedFilterError'; }
}
export function serializeAdvancedFilter(filter: AdvancedFilter): string { return JSON.stringify(filter); }
export function validateAdvancedFilter(resource: FilterResource, input: unknown): AdvancedFilter {
  let count = 0;
  const bad = (path: string, message: string): never => { throw new AdvancedFilterError(message, path); };
  function walk(value: unknown, depth: number, path: string): AdvancedFilter {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return bad(path, 'Điều kiện không hợp lệ.');
    const node = value as Record<string, unknown>;
    if (node.not !== undefined && typeof node.not !== 'boolean') return bad(path + '.not', 'Phủ định phải là giá trị đúng/sai.');
    const permitted = node.kind === 'group' ? ['kind', 'logic', 'children', 'not'] : ['kind', 'field', 'operator', 'value', 'not'];
    if (Object.keys(node).some(key => !permitted.includes(key))) return bad(path, 'Điều kiện chứa trường không được hỗ trợ.');
    if (node.kind === 'group') {
      if (depth > filterLimits.depth) return bad(path, 'Chỉ hỗ trợ tối đa 3 tầng nhóm.');
      if (!['AND', 'OR'].includes(String(node.logic)) || !Array.isArray(node.children) || !node.children.length || node.children.length > filterLimits.conditions) return bad(path, 'Nhóm phải có AND/OR và ít nhất một điều kiện.');
      return { kind: 'group', logic: node.logic as 'AND' | 'OR', children: node.children.map((child, index) => walk(child, depth + 1, `${path}.children.${index}`)), ...(node.not !== undefined ? { not: node.not as boolean } : {}) };
    }
    if (node.kind !== 'condition') return bad(path, 'Loại điều kiện không hợp lệ.');
    if (++count > filterLimits.conditions) return bad(path, 'Chỉ hỗ trợ tối đa 20 điều kiện.');
    const field = (advancedFilterFields[resource] as FilterField[]).find(item => item.key === node.field);
    if (!field) return bad(path + '.field', 'Trường tìm kiếm không được hỗ trợ.');
    if (!operatorsFor(field).includes(node.operator as FilterOperator)) return bad(path + '.operator', 'Toán tử không phù hợp với trường này.');
    const operator = node.operator as FilterOperator;
    if (operator === 'isNull' || operator === 'notNull') {
      if (node.value !== undefined) return bad(path + '.value', 'Toán tử này không nhận giá trị.');
    } else {
      if (field.kind === 'boolean') {
        if (typeof node.value !== 'boolean') return bad(path + '.value', 'Chọn Có hoặc Không.');
      } else {
        if (typeof node.value !== 'string' || !node.value.trim() || node.value.length > 2000) return bad(path + '.value', 'Nhập giá trị từ 1 đến 2000 ký tự.');
        if (['money', 'integer'].includes(field.kind) && !new RegExp(field.kind === 'money' ? '^\\d{1,18}$' : '^-?\\d{1,18}$').test(node.value)) return bad(path + '.value', 'Nhập số nguyên hợp lệ, tối đa 18 chữ số.');
        if (field.kind === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(node.value) || !Number.isFinite(Date.parse(node.value)) || new Date(node.value).toISOString().slice(0, 10) !== node.value || node.value < '0001-01-01')) return bad(path + '.value', 'Chọn ngày hợp lệ.');
        if (field.options && !field.options.some(option => option.value === node.value)) return bad(path + '.value', 'Giá trị không thuộc danh sách cho phép.');
      }
    }
    return { kind: 'condition', field: field.key, operator, ...(node.value !== undefined ? { value: node.value as string | boolean } : {}), ...(node.not !== undefined ? { not: node.not as boolean } : {}) };
  }
  const result = walk(input, 1, 'advancedFilter');
  if (encodeURIComponent(serializeAdvancedFilter(result)).length > filterLimits.encodedBytes) bad('advancedFilter', 'Bộ lọc quá dài (tối đa 4 KiB sau mã hóa URL).');
  return result;
}
export const normalizeFilterText = (value: unknown): string => String(value).normalize('NFC').toLowerCase();
export function compareFilterCodes(a: string, b: string): number {
  const left = normalizeFilterText(a), right = normalizeFilterText(b);
  const split = (text: string): [string, bigint, string] => { const match = /^(.*?)(\d+)$/.exec(text); return match ? [match[1], BigInt(match[2]), text] : [text, -1n, text]; };
  const x = split(left), y = split(right);
  for (let i = 0; i < x.length; i++) { if (x[i] < y[i]) return -1; if (x[i] > y[i]) return 1; }
  return 0;
}
const calendarDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
/** The caller validates once before evaluating an entire snapshot. Null comparisons are false before NOT. */
export function matchesAdvancedFilter(resource: FilterResource, node: AdvancedFilter, row: Record<string, unknown>): boolean {
  let result: boolean;
  if (node.kind === 'group') result = node.logic === 'AND' ? node.children.every(child => matchesAdvancedFilter(resource, child, row)) : node.children.some(child => matchesAdvancedFilter(resource, child, row));
  else {
    const field = (advancedFilterFields[resource] as FilterField[]).find(item => item.key === node.field)!;
    const actual = row[node.field], missing = actual == null || (field.kind === 'set' && Array.isArray(actual) && !actual.length);
    if (node.operator === 'isNull' || node.operator === 'notNull') result = node.operator === 'isNull' ? missing : !missing;
    else if (actual == null) result = false;
    else if (field.kind === 'set') {
      const values = Array.isArray(actual) ? actual : [actual];
      const found = values.some(value => node.operator === 'contains' || node.operator === 'notContains' ? normalizeFilterText(value).includes(normalizeFilterText(node.value)) : normalizeFilterText(value) === normalizeFilterText(node.value));
      result = node.operator === 'ne' || node.operator === 'notContains' ? !found : found;
    } else {
      let comparison = 0;
      if (field.kind === 'money' || field.kind === 'integer') { const x = BigInt(String(actual)), y = BigInt(String(node.value)); comparison = x < y ? -1 : x > y ? 1 : 0; }
      else if (field.kind === 'code') comparison = compareFilterCodes(String(actual), String(node.value));
      else {
        const left = field.kind === 'date' ? calendarDate.format(new Date(String(actual))) : normalizeFilterText(actual);
        const right = normalizeFilterText(node.value);
        comparison = left < right ? -1 : left > right ? 1 : 0;
      }
      result = node.operator === 'eq' ? comparison === 0 : node.operator === 'ne' ? comparison !== 0 : node.operator === 'gt' ? comparison > 0 : node.operator === 'gte' ? comparison >= 0 : node.operator === 'lt' ? comparison < 0 : node.operator === 'lte' ? comparison <= 0 : node.operator === 'contains' ? normalizeFilterText(actual).includes(normalizeFilterText(node.value)) : !normalizeFilterText(actual).includes(normalizeFilterText(node.value));
    }
  }
  return node.not ? !result : result;
}
