import { ApiClientError } from '@halora/api-client';
import type { FormInstance } from 'antd';

// Blank optional text is null only for nullable API fields. Nonblank text is preserved.
export function nullableText(value?: string | null): string | null {
  return value == null || value.trim() === '' ? null : value;
}

export function optionalText(value?: string | null): string | undefined {
  return nullableText(value) ?? undefined;
}

export const vndRule = {
  pattern: /^[0-9]{1,18}$/,
  message: 'Nhập số tiền VND tối đa 18 chữ số, không dùng dấu chấm hoặc dấu phẩy (ví dụ: 287100).',
};

export function applyApiFieldErrors(error: unknown, form: FormInstance, prefix: (string | number)[] = []): void {
  if (!(error instanceof ApiClientError) || !error.fieldErrors) return;
  form.setFields(Object.entries(error.fieldErrors).map(([field, errors]) => ({
    name: [...prefix, ...field.split('.').map(part => /^\d+$/.test(part) ? Number(part) : part)],
    errors,
  })));
}
