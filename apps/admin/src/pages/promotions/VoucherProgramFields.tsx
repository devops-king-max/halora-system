import { useEffect, useRef } from 'react';
import { Button, Divider, Form, Input, InputNumber, Select, Space, message } from 'antd';
import type { FormInstance } from 'antd';
import { useMutation } from '@tanstack/react-query';
import type { Promotion, Voucher, VoucherProgramInput } from '@halora/api-client';
import { apiClient } from '../../api';
import { vndRule } from '../../utils/form';

export const emptyVoucherFields = () => ({code: undefined, discountType: 'PERCENT', discountValue: undefined, maxDiscountAmount: null, minOrderAmount: '0', maxUses: null, perCustomerLimit: 1});

export function voucherFormFields(promotion: Promotion, voucher?: Voucher) {
  const caps = [promotion.maxUses, voucher?.maxUses].filter((value): value is number => value != null);
  const fixed = voucher?.discountType === 'FIXED';
  const amount = voucher?.discountAmount ?? '0';
  // A legacy fixed cap may have reduced the fixed amount; keep the effective discount.
  const value = fixed && voucher?.maxDiscountAmount != null && BigInt(voucher.maxDiscountAmount) < BigInt(amount) ? voucher.maxDiscountAmount : fixed ? amount : voucher?.discountPercent;
  return {...emptyVoucherFields(), code: voucher?.code, discountType: voucher?.discountType || 'PERCENT', discountValue: value,
    minOrderAmount: voucher?.minOrderAmount ?? '0', maxDiscountAmount: fixed ? null : voucher?.maxDiscountAmount ?? null,
    maxUses: caps.length ? Math.min(...caps) : null, perCustomerLimit: voucher?.perCustomerLimit ?? 1,
    status: promotion.status === 'ENDED' ? 'PAUSED' : promotion.status === 'ACTIVE' && voucher?.status === 'INACTIVE' ? 'PAUSED' : promotion.status};
}

export function voucherPayload(values: VoucherProgramInput): VoucherProgramInput {
  return {name: values.name.trim(), code: values.code.trim().toUpperCase(), discountType: values.discountType, discountValue: String(values.discountValue),
    ...(values.discountType === 'PERCENT' ? {maxDiscountAmount: values.maxDiscountAmount === '' || values.maxDiscountAmount == null ? null : String(values.maxDiscountAmount)} : {}),
    minOrderAmount: values.minOrderAmount?.trim() || '0', maxUses: values.maxUses ?? null, perCustomerLimit: values.perCustomerLimit ?? 1,
    startsAt: values.startsAt, endsAt: values.endsAt, status: values.status};
}

export function VoucherProgramFields({form, editing}: {form: FormInstance; editing: boolean}) {
  const discountType = Form.useWatch('discountType', form) || 'PERCENT';
  const mounted = useRef(true);
  useEffect(() => {mounted.current = true; return () => {mounted.current = false;};}, []);
  const generate = useMutation({mutationFn: () => apiClient.promotions.generateVoucherCode(), onMutate: () => form.setFieldValue('code', undefined), onSuccess: result => {if(mounted.current) form.setFieldValue('code', result.code);}, onError: error => {if(mounted.current) message.error(error instanceof Error ? error.message : 'Không tạo được mã. Vui lòng thử lại.');}});
  return <>
    <Form.Item className="promotion-editor-wide" label="Mã Voucher" required>
      <Space.Compact style={{width: '100%'}}>
        <Form.Item name="code" noStyle getValueFromEvent={event => event.target.value.trim().toUpperCase()} rules={[{required: true, whitespace: true, message: 'Nhập mã hoặc tạo mã tự động.'}, {max: 255, message: 'Mã voucher tối đa 255 ký tự.'}]}>
          <Input aria-label="Mã Voucher" disabled={editing || generate.isPending || undefined} maxLength={255} placeholder="Ví dụ: BEAUTY01, SALE10" />
        </Form.Item>
        {!editing && <Button onClick={() => generate.mutate()} loading={generate.isPending}>Tạo mã tự động</Button>}
      </Space.Compact>
    </Form.Item>
    <Divider className="promotion-editor-wide" orientation="left">Thiết lập giảm giá</Divider>
    <Form.Item name="discountType" label="Cách giảm giá" rules={[{required: true}]}>
      <Select onChange={value => {if(value === 'FIXED') form.setFieldValue('maxDiscountAmount', undefined);}} options={[{value: 'PERCENT', label: 'Theo phần trăm (%)'}, {value: 'FIXED', label: 'Theo số tiền cố định (VNĐ)'}]} />
    </Form.Item>
    <Form.Item name="discountValue" label="Giá trị giảm" dependencies={['discountType']} rules={[{required: true, message: 'Nhập giá trị giảm.'}, () => ({validator(_, value) {
      if(value == null || value === '') return Promise.resolve();
      const valid = form.getFieldValue('discountType') === 'FIXED' ? /^[0-9]{1,18}$/.test(String(value)) && BigInt(value) > 0n : /^\d{1,3}(?:\.\d{1,2})?$/.test(String(value)) && Number(value) > 0 && Number(value) <= 100;
      return valid ? Promise.resolve() : Promise.reject(new Error(form.getFieldValue('discountType') === 'FIXED' ? 'Nhập số tiền nguyên VND lớn hơn 0, tối đa 18 chữ số.' : 'Nhập phần trăm lớn hơn 0, không quá 100 và tối đa 2 số thập phân.'));
    }})]}><Input aria-label="Giá trị giảm" addonAfter={discountType === 'FIXED' ? 'VNĐ' : '%'} inputMode="decimal" /></Form.Item>
    {discountType === 'PERCENT' && <Form.Item name="maxDiscountAmount" label="Số tiền giảm tối đa" preserve={false} rules={[vndRule]} extra="Để trống nếu không giới hạn."><Input addonAfter="VNĐ" inputMode="numeric" /></Form.Item>}
    <Form.Item className={discountType === 'FIXED' ? 'promotion-editor-wide' : undefined} name="minOrderAmount" label="Giá trị đơn hàng tối thiểu" rules={[vndRule]} extra="Mặc định 0: không yêu cầu giá trị tối thiểu."><Input addonAfter="VNĐ" inputMode="numeric" /></Form.Item>
    <Divider className="promotion-editor-wide" orientation="left">Giới hạn sử dụng</Divider>
    <Form.Item name="maxUses" label="Tổng lượt sử dụng tối đa" extra="Để trống nếu không giới hạn; 0 nghĩa là không có lượt." rules={[{validator: (_, value) => value == null || Number.isInteger(value) && value >= 0 ? Promise.resolve() : Promise.reject(new Error('Nhập số nguyên không âm.'))}]}><InputNumber min={0} max={2147483647} precision={0} style={{width:'100%'}} /></Form.Item>
    <Form.Item name="perCustomerLimit" label="Giới hạn lượt mỗi khách" rules={[{required: true, message: 'Nhập giới hạn lượt mỗi khách.'}, {validator: (_, value) => Number.isInteger(value) && value > 0 ? Promise.resolve() : Promise.reject(new Error('Nhập số nguyên dương.'))}]}><InputNumber min={1} max={2147483647} precision={0} style={{width:'100%'}} /></Form.Item>
    <Divider className="promotion-editor-wide" orientation="left">Thời gian và trạng thái</Divider>
  </>;
}
