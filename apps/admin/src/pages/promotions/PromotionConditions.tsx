import React from 'react';
import type { FormInstance } from 'antd';
import { Form, Input, InputNumber, Select } from 'antd';
import type { ActiveStatus, OrderPromotionRule, ProductPromotionRule, Promotion, Voucher } from '@halora/api-client';
import { apiClient } from '../../api';
import { vndRule } from '../../utils/form';
import { BusinessCodeSelect } from '../../components/common/BusinessCodeSelect';

export type Condition = ProductPromotionRule | OrderPromotionRule | Voucher;
type Kind = 'product' | 'order' | 'voucher';
export interface Values { productId?: string; variantId?: string | null; discountType?: 'PERCENT' | 'FIXED'; discountAmount?: string | null; discountPercent: string; minQuantity?: number; minOrderAmount?: string; maxDiscountAmount?: string | null; code?: string; maxUses?: number | null; perCustomerLimit?: number; status?: ActiveStatus }
const percentRules = [{ required: true, message: 'Nhập phần trăm giảm.' }, { pattern: /^(?:100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)$/, message: 'Từ 0 đến 100, tối đa 2 chữ số thập phân.' }];
const moneyRules = [vndRule];

export function PromotionConditionFields({ kind, form, editing = null, prefix, watchPrefix, disabled }: { watchPrefix?: (string | number)[]; disabled?: boolean; prefix?: string | (string | number)[]; kind: Kind; form: FormInstance; editing?: Condition | null }) {
  const field = (name: string) => prefix ? [...(Array.isArray(prefix) ? prefix : [prefix]), name] : name;
  const watchedField = (name: string) => watchPrefix ? [...watchPrefix, name] : field(name);
  const productId = Form.useWatch(watchedField('productId'), form);
  const discountType = Form.useWatch(watchedField('discountType'), form) || 'PERCENT';
  const maxDiscountField = <Form.Item
    name={field('maxDiscountAmount')}
    label={kind === 'voucher' ? 'Số tiền giảm tối đa (VND)' : 'Trần giảm (VND) — để trống nếu không giới hạn'}
    extra={kind === 'voucher' ? 'Ví dụ: giảm 20%, tối đa 100.000 ₫. Để trống nếu không giới hạn; 0 là không giảm.' : undefined}
    rules={moneyRules}
  ><Input disabled={disabled || undefined} addonAfter="₫" inputMode="numeric" placeholder={kind === 'voucher' ? 'Ví dụ: 100000' : undefined} /></Form.Item>;
  return <>
        {kind === 'product' && <>
          <Form.Item name={field('productId')} label="Sản phẩm áp dụng" rules={[{ required: true, message: 'Chọn sản phẩm.' }]}><BusinessCodeSelect kind="product" disabled={disabled || !!editing?.hasUsage || undefined} onChange={() => form.setFieldValue(watchedField('variantId'), null)} /></Form.Item>
          <Form.Item name={field('variantId')} label="Biến thể — để trống để áp dụng cả sản phẩm"><BusinessCodeSelect productId={productId} disabled={disabled || !!editing?.hasUsage || !productId || undefined} /></Form.Item>
          <Form.Item name={field('minQuantity')} label="Số lượng mua tối thiểu trên mỗi dòng" rules={[{ required: true }]}><InputNumber disabled={disabled || undefined} min={0} max={1000000} precision={0} style={{ width: '100%' }} /></Form.Item>
        </>}
        {kind === 'voucher' && <Form.Item name={field('code')} label="Mã voucher" getValueFromEvent={event => event.target.value.trim().toUpperCase()} rules={[{max: 255, message: 'Mã voucher tối đa 255 ký tự.'}]}><Input disabled={disabled || !!editing || undefined} maxLength={255} placeholder="Ví dụ: BEAUTY01; để trống để cấp mã tự động" /></Form.Item>}
        <Form.Item name={field('discountType')} label="Cách giảm giá" rules={[{ required: true }]}><Select disabled={disabled || undefined} options={[{ value: 'PERCENT', label: 'Theo phần trăm (%)' }, { value: 'FIXED', label: 'Số tiền cố định (VND)' }]} /></Form.Item>
        {discountType === 'FIXED' ? <Form.Item name={field('discountAmount')} label={kind === 'product' ? 'Số tiền giảm trên mỗi dòng đủ điều kiện (VND)' : 'Số tiền giảm (VND)'} rules={[{ required: true, message: 'Nhập số tiền giảm.' }, ...moneyRules]}><Input disabled={disabled || undefined} addonAfter="₫" inputMode="numeric" /></Form.Item> : <Form.Item name={field('discountPercent')} label="Phần trăm giảm" rules={percentRules}><Input disabled={disabled || undefined} addonAfter="%" /></Form.Item>}
        {kind === 'voucher' && maxDiscountField}
        {kind !== 'product' && <Form.Item name={field('minOrderAmount')} label="Tiền hàng tối thiểu (VND)" rules={[{ required: true, message: 'Nhập ngưỡng tiền hàng.' }, ...moneyRules]}><Input disabled={disabled || undefined} addonAfter="₫" inputMode="numeric" /></Form.Item>}
        {kind !== 'voucher' && maxDiscountField}
        {kind === 'voucher' && <>
          <Form.Item name={field('maxUses')} label="Tổng lượt tối đa — để trống nếu không giới hạn"><InputNumber disabled={disabled || undefined} min={0} max={2147483647} precision={0} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name={field('perCustomerLimit')} label="Giới hạn lượt mỗi khách" rules={[{ required: true }]}><InputNumber disabled={disabled || undefined} min={0} max={2147483647} precision={0} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name={field('status')} label="Trạng thái voucher" rules={[{ required: true }]}><Select disabled={disabled || undefined} options={[{ value: 'ACTIVE', label: 'Đang hoạt động' }, { value: 'INACTIVE', label: 'Ngừng hoạt động' }]} /></Form.Item>
        </>}
  </>;
}

export const emptyCondition = (): Values => ({ discountType: 'PERCENT', discountPercent: '0', minQuantity: 1, minOrderAmount: '0', maxDiscountAmount: null, maxUses: null, perCustomerLimit: 1, status: 'ACTIVE' });

export async function loadPromotionConditions(promotion: Promotion): Promise<Condition[]> {
  const rows: Condition[] = [];
  for (let page = 1; ; page++) {
    const query = { page, limit: 100 };
    const result = promotion.type === 'PRODUCT' ? await apiClient.promotions.listProductRules(promotion.id, query) : promotion.type === 'ORDER' ? await apiClient.promotions.listOrderRules(promotion.id, query) : await apiClient.promotions.listVouchers(promotion.id, query);
    rows.push(...result.data);
    if (page >= result.meta.totalPages) return rows;
  }
}

export async function savePromotionCondition(promotion: Promotion, values: Values, editing?: Condition): Promise<Condition> {
  const base = { discountType: values.discountType || 'PERCENT', discountAmount: values.discountType === 'FIXED' ? String(values.discountAmount) : null, discountPercent: values.discountType === 'FIXED' ? '0' : String(values.discountPercent), maxDiscountAmount: values.maxDiscountAmount == null || values.maxDiscountAmount === '' ? null : String(values.maxDiscountAmount) };
  if (promotion.type === 'PRODUCT') {
    const input = { ...base, productId: values.productId!, variantId: values.variantId || null, minQuantity: values.minQuantity ?? 1 };
    return editing ? apiClient.promotions.updateProductRule(promotion.id, editing.id, { ...input, version: editing.version }) : apiClient.promotions.createProductRule(promotion.id, input);
  }
  if (promotion.type === 'ORDER') {
    const input = { ...base, minOrderAmount: String(values.minOrderAmount) };
    return editing ? apiClient.promotions.updateOrderRule(promotion.id, editing.id, { ...input, version: editing.version }) : apiClient.promotions.createOrderRule(promotion.id, input);
  }
  const input = { ...base, minOrderAmount: String(values.minOrderAmount), code: values.code?.trim().toUpperCase() || undefined, maxUses: values.maxUses ?? null, perCustomerLimit: values.perCustomerLimit ?? 1, status: values.status! };
  return editing ? apiClient.promotions.updateVoucher(promotion.id, editing.id, { ...input, version: editing.version }) : apiClient.promotions.createVoucher(promotion.id, input);
}

export function unchangedCondition(promotion: Promotion, values: Values, original: Condition): boolean {
  const fields = ['discountType', 'discountAmount', 'discountPercent', 'maxDiscountAmount', ...(promotion.type === 'PRODUCT' ? ['productId', 'variantId', 'minQuantity'] : ['minOrderAmount']), ...(promotion.type === 'VOUCHER' ? ['code', 'maxUses', 'perCustomerLimit', 'status'] : [])];
  const normalize = (row: Values) => {
    const normalized: Record<string, unknown> = { ...row, discountType: row.discountType || 'PERCENT', discountAmount: row.discountType === 'FIXED' ? row.discountAmount : null, discountPercent: Number(row.discountPercent).toFixed(2), variantId: row.variantId || null, maxDiscountAmount: row.maxDiscountAmount === '' || row.maxDiscountAmount == null ? null : row.maxDiscountAmount };
    return fields.map(key => normalized[key]);
  };
  return JSON.stringify(normalize(values)) === JSON.stringify(normalize(original));
}
