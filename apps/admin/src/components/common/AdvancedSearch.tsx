import { useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Input, Select, Space, Tag, Typography } from 'antd';
import { DeleteOutlined, FilterOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { advancedFilterFields, AdvancedFilterError, filterLimits, filterOperatorLabels, operatorsFor, validateAdvancedFilter, type AdvancedFilter, type FilterField, type FilterGroup, type FilterResource } from '@halora/api-client';
import './AdvancedSearch.css';

const emptyGroup = (): FilterGroup => ({ kind: 'group', logic: 'AND', children: [] });
export function useAdvancedSearch(resource: FilterResource, onChange: () => void) {
  const [applied, setApplied] = useState<AdvancedFilter>();
  const [draft, setDraft] = useState<FilterGroup>(emptyGroup);
  const [error, setError] = useState<AdvancedFilterError>();
  const [open, setOpen] = useState(false);
  const [appliedDraft, setAppliedDraft] = useState('');
  const clear = () => { setDraft(emptyGroup()); setApplied(undefined); setAppliedDraft(''); setError(undefined); onChange(); };
  const apply = () => {
    try { const next = validateAdvancedFilter(resource, draft); setApplied(next); setAppliedDraft(JSON.stringify(draft)); setError(undefined); onChange(); }
    catch (cause) { setError(cause instanceof AdvancedFilterError ? cause : new AdvancedFilterError('Không áp dụng được điều kiện.')); }
  };
  return { resource, applied, draft, setDraft, error, open, setOpen, clear, apply, dirty: JSON.stringify(draft) !== appliedDraft && (draft.children.length > 0 || !!applied) };
}
type SearchState = ReturnType<typeof useAdvancedSearch>;
function conditionCount(node: AdvancedFilter): number { return node.kind === 'condition' ? 1 : node.children.reduce((sum, child) => sum + conditionCount(child), 0); }
function describe(node: AdvancedFilter, fields: FilterField[]): string {
  const text = node.kind === 'group'
    ? `(${node.children.map(child => describe(child, fields)).join(node.logic === 'AND' ? ' VÀ ' : ' HOẶC ')})`
    : (() => { const field = fields.find(item => item.key === node.field)!; const value = field.options?.find(item => item.value === node.value)?.label ?? (typeof node.value === 'boolean' ? (node.value ? 'Có' : 'Không') : node.value); return `${field.label} ${filterOperatorLabels[node.operator]}${value === undefined ? '' : ` “${value}”`}`; })();
  return node.not ? `KHÔNG ${text}` : text;
}

export function AdvancedSearch({ filter, onResetAll }: { filter: SearchState; onResetAll: () => void }) {
  const fields: FilterField[] = advancedFilterFields[filter.resource];
  const total = conditionCount(filter.draft);
  function editor(node: AdvancedFilter, path: string, depth: number, change: (next: AdvancedFilter) => void, remove?: () => void): React.ReactNode {
    const number = path === 'advancedFilter' ? 'chính' : path.replace('advancedFilter.children.', '').split('.children.').map(index => Number(index) + 1).join('.');
    const errorHere = filter.error?.path === path || filter.error?.path.startsWith(path + '.') && !filter.error?.path.includes('.children.', path.length);
    if (node.kind === 'group') return (
      <fieldset className="advanced-search-group" key={path}>
        <legend>{depth === 1 ? 'Nhóm điều kiện chính' : `Nhóm điều kiện cấp ${depth}`}</legend>
        <div className="advanced-search-group-toolbar">
          <Select aria-label={`Kết hợp nhóm ${number}`} value={node.logic} onChange={logic => change({ ...node, logic })} options={[{ value: 'AND', label: 'Tất cả điều kiện (AND)' }, { value: 'OR', label: 'Ít nhất một điều kiện (OR)' }]} />
          <Checkbox checked={!!node.not} onChange={event => change({ ...node, not: event.target.checked })}>Phủ định (NOT)</Checkbox>
          {remove && <Button danger icon={<DeleteOutlined />} aria-label="Xóa nhóm" onClick={remove}>Xóa nhóm</Button>}
        </div>
        {node.children.map((child, index) => editor(child, `${path}.children.${index}`, depth + (child.kind === 'group' ? 1 : 0), next => change({ ...node, children: node.children.map((item, i) => i === index ? next : item) }), () => change({ ...node, children: node.children.filter((_, i) => i !== index) })))}
        {!node.children.length && <Typography.Paragraph type="secondary">Thêm điều kiện hoặc nhóm để bắt đầu.</Typography.Paragraph>}
        <Space wrap>
          <Button icon={<PlusOutlined />} aria-label="Thêm điều kiện" disabled={total >= filterLimits.conditions} onClick={() => change({ ...node, children: [...node.children, { kind: 'condition', field: fields[0].key, operator: 'eq' }] })}>Thêm điều kiện</Button>
          <Button disabled={depth >= filterLimits.depth || total >= filterLimits.conditions || node.children.length >= filterLimits.conditions} onClick={() => change({ ...node, children: [...node.children, { kind: 'group', logic: 'AND', children: [{ kind: 'condition', field: fields[0].key, operator: 'eq' }] }] })}>Thêm nhóm</Button>
        </Space>
        {errorHere && <div className="advanced-search-error" role="alert">{filter.error?.message}</div>}
      </fieldset>
    );
    const field = fields.find(item => item.key === node.field)!;
    const withoutValue = node.operator === 'isNull' || node.operator === 'notNull';
    return (
      <div className="advanced-search-condition" key={path}>
        <div className="advanced-search-condition-inputs">
          <Select aria-label={`Trường điều kiện ${number}`} value={node.field} onChange={key => change({ kind: 'condition', field: key, operator: 'eq', not: node.not })} options={fields.map(item => ({ value: item.key, label: item.label }))} />
          <Select aria-label={`Toán tử điều kiện ${number}`} value={node.operator} onChange={operator => { const { value, ...rest } = node; change({ ...rest, operator, ...(['isNull', 'notNull'].includes(operator) ? {} : value !== undefined ? { value } : {}) }); }} options={operatorsFor(field).map(value => ({ value, label: filterOperatorLabels[value] }))} />
          {!withoutValue && (field.options || field.kind === 'boolean' ? (
            <Select aria-label={`Giá trị điều kiện ${number}`} placeholder="Chọn giá trị" value={typeof node.value === 'boolean' ? String(node.value) : node.value} options={field.options ? [...field.options] : [{ value: 'true', label: 'Có' }, { value: 'false', label: 'Không' }]} onChange={value => change({ ...node, value: field.kind === 'boolean' ? value === 'true' : value })} />
          ) : field.kind === 'date' ? (
            <DatePicker aria-label={`Giá trị điều kiện ${number}`} placeholder="Chọn ngày" format="DD/MM/YYYY" value={node.value ? dayjs(String(node.value)) : null} onChange={value => change({ ...node, value: value?.format('YYYY-MM-DD') })} />
          ) : (
            <Input aria-label={`Giá trị điều kiện ${number}`} placeholder={field.kind === 'money' ? 'Số tiền VND' : field.kind === 'integer' ? 'Số nguyên' : 'Nhập giá trị'} value={typeof node.value === 'string' ? node.value : ''} onChange={event => change({ ...node, value: event.target.value })} />
          ))}
          <Checkbox checked={!!node.not} onChange={event => change({ ...node, not: event.target.checked })}>NOT</Checkbox>
          <Button danger icon={<DeleteOutlined />} aria-label={`Xóa điều kiện ${number}`} onClick={remove} />
        </div>
        {errorHere && <div className="advanced-search-error" role="alert">{filter.error?.message}</div>}
      </div>
    );
  }
  return (
    <section className="advanced-search" aria-label="Tìm kiếm nâng cao">
      <Space wrap>
        <Button icon={<FilterOutlined />} aria-label="Tìm kiếm nâng cao" aria-expanded={filter.open} onClick={() => filter.setOpen(!filter.open)}>Tìm kiếm nâng cao</Button>
        {filter.applied && <Tag color="magenta">Đang áp dụng {conditionCount(filter.applied)} điều kiện</Tag>}
        {filter.dirty && <Tag>Có thay đổi chưa áp dụng</Tag>}
        <Button onClick={() => { filter.clear(); onResetAll(); }}>Xóa toàn bộ bộ lọc</Button>
      </Space>
      {filter.open && <div className="advanced-search-editor">
        <Typography.Paragraph type="secondary">Các điều kiện nâng cao kết hợp bằng AND với tìm nhanh và bộ lọc phía trên. Tối đa 20 điều kiện, 3 tầng nhóm. Ngày tính theo giờ Việt Nam.</Typography.Paragraph>
        {editor(filter.draft, 'advancedFilter', 1, next => filter.setDraft(next as FilterGroup))}
        <Space wrap><Button type="primary" onClick={filter.apply}>Áp dụng</Button><Button onClick={filter.clear}>Xóa điều kiện nâng cao</Button></Space>
      </div>}
      {filter.applied && <Alert className="advanced-search-summary" type="info" message={describe(filter.applied, fields)} />}
    </section>
  );
}
