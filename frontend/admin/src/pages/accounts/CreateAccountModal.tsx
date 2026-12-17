import React from 'react';
import { Alert, Button, Form, Input, Modal, Select } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { message } from 'antd';
import { ApiClientError } from '@halora/api-client';
import type { AccountRealm, CreateAccountInput, Role } from '@halora/api-client';
import { apiClient } from '../../api';
import { applyApiFieldErrors } from '../../utils/form';

interface Values {
  realm: AccountRealm;
  fullName: string;
  phone: string;
  username: string;
  email: string;
  password: string;
  roleIds?: string[];
}

export const CreateAccountModal: React.FC<{ open: boolean; onClose: () => void; canCreateStaff: boolean; roles: Role[]; rolesLoading: boolean; rolesError: boolean; onRetryRoles: () => void }> = ({ open, onClose, canCreateStaff, roles, rolesLoading, rolesError, onRetryRoles }) => {
  const [form] = Form.useForm<Values>();
  const queryClient = useQueryClient();
  const selectedRealm = Form.useWatch('realm', form);
  const realm = canCreateStaff ? selectedRealm : 'CUSTOMER';
  const create = useMutation({
    mutationFn: (input: CreateAccountInput) => apiClient.accounts.createAdmin(input),
    onSuccess: account => {
      message.success(`Đã cấp tài khoản ${account.username}.`);
      queryClient.invalidateQueries({ queryKey: ['admin', 'accounts'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'employees'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'customers'] });
      close();
    },
    onError: error => {
      applyApiFieldErrors(error, form);
      message.error(error instanceof ApiClientError ? error.message : 'Không thể cấp tài khoản. Vui lòng thử lại.');
    },
  });
  const close = () => { form.resetFields(); onClose(); };
  const submit = (values: Values) => {
    const credentials = { username: values.username.trim(), email: values.email.trim(), password: values.password };
    let input: CreateAccountInput;
    if (!canCreateStaff || values.realm === 'CUSTOMER') {
      input = { ...credentials, realm: 'CUSTOMER', fullName: values.fullName.trim(), phone: values.phone.trim() };
    } else {
      input = { ...credentials, realm: 'STAFF', fullName: values.fullName.trim(), phone: values.phone.trim(), roleIds: values.roleIds ?? [] };
    }
    create.mutate(input);
  };
  const requiredText = [{ required: true, whitespace: true, message: 'Vui lòng nhập thông tin này.' }, { max: 255, message: 'Tối đa 255 ký tự.' }];
  return <Modal title="Cấp tài khoản" open={open} onCancel={() => { if (!create.isPending) close(); }} onOk={() => form.submit()} okText="Cấp tài khoản" cancelText="Hủy" confirmLoading={create.isPending} maskClosable={!create.isPending} closable={!create.isPending} cancelButtonProps={{ disabled: create.isPending }} width={620}>
    <Form form={form} layout="vertical" requiredMark="optional" preserve={false} initialValues={{ realm: 'CUSTOMER', roleIds: [] }} onFinish={submit} disabled={create.isPending}>
      <Form.Item name="realm" label="Loại tài khoản" rules={[{ required: true }]}>
        <Select disabled={!canCreateStaff || create.isPending} options={[{ value: 'CUSTOMER', label: 'Khách hàng' }, ...(canCreateStaff ? [{ value: 'STAFF', label: 'Nhân viên' }] : [])]} onChange={() => form.setFieldsValue({ roleIds: [] })} />
      </Form.Item>
      <Form.Item name="fullName" label="Họ và tên" rules={requiredText}><Input /></Form.Item>
      <Form.Item name="phone" label="Số điện thoại" rules={requiredText}><Input /></Form.Item>
      <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, message: 'Vui lòng nhập tên đăng nhập.' }, { pattern: /^[a-zA-Z0-9_.-]{3,64}$/, message: 'Từ 3 đến 64 ký tự: chữ, số, dấu gạch dưới, chấm hoặc gạch ngang.' }]}><Input autoComplete="off" /></Form.Item>
      <Form.Item name="email" label="Email tài khoản" rules={[{ required: true, message: 'Vui lòng nhập email.' }, { type: 'email', message: 'Email không hợp lệ.' }, { max: 254, message: 'Tối đa 254 ký tự.' }]}><Input autoComplete="off" /></Form.Item>
      <Form.Item name="password" label="Mật khẩu khởi tạo" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu.' }, { min: 10, max: 128, message: 'Mật khẩu từ 10 đến 128 ký tự.' }]}><Input.Password autoComplete="new-password" /></Form.Item>
      {realm === 'STAFF' ? <>
        <Form.Item name="roleIds" label="Vai trò nhân viên" extra="Có thể để trống và gán vai trò sau.">
          <Select mode="multiple" allowClear loading={rolesLoading} disabled={create.isPending || rolesError} options={roles.filter(role => role.code !== 'CUSTOMER').map(role => ({ value: role.id, label: role.name }))} />
        </Form.Item>
        {rolesError && <Alert type="error" showIcon message="Không tải được vai trò" action={<Button onClick={onRetryRoles}>Thử lại</Button>} />}
      </> : <Alert type="info" showIcon message="Tài khoản khách hàng có vai trò Khách hàng và đăng nhập trên web khách hàng." />}
    </Form>
  </Modal>;
};
