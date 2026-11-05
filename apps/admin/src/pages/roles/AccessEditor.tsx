import { useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { Alert, Button, Card, Checkbox, Descriptions, Empty, Input, Select, Space, Switch, Tag, Typography, message } from 'antd';
import { LockOutlined, ReloadOutlined, SafetyCertificateOutlined, SaveOutlined, UndoOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ApiClientError, type AccountAccess, type AccountPermissionOverride, type Permission, type Role } from '@halora/api-client';
import { apiClient } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ApiStateWrapper } from '../../components/common/ApiStateWrapper';
import { permissionGroups, permissionLabel, readDependency } from './permission-labels';

const normalize = (roles: string[], overrides: AccountPermissionOverride[]) => JSON.stringify({ roles:[...roles].sort(), overrides:[...overrides].sort((a,b) => a.permissionId.localeCompare(b.permissionId)) });
const modes = [{value:'INHERIT',label:'Kế thừa'},{value:'ALLOW',label:'Cho phép'},{value:'DENY',label:'Chặn'}];
const modeLabel = (mode: string) => modes.find(item => item.value === mode)?.label ?? 'Kế thừa';

export function AccessEditor({ accountId,roles,permissions,catalogsError,onDirty,onSaving,allowLeave }: {
  accountId:string; roles?:Role[]; permissions?:Permission[]; catalogsError:boolean;
  onDirty:(value:boolean) => void; onSaving:(value:boolean) => void; allowLeave:MutableRefObject<boolean>;
}) {
  const client = useQueryClient(), navigate = useNavigate();
  const { principal,logout } = useAuth();
  const query = useQuery({ queryKey:['admin','account-access',accountId], queryFn:() => apiClient.accounts.getAccess(accountId), networkMode:'always' });
  const [baseline,setBaseline] = useState<AccountAccess>();
  const [selectedRoles,setSelectedRoles] = useState<string[]>([]);
  const [overrides,setOverrides] = useState<AccountPermissionOverride[]>([]);
  const [term,setTerm] = useState(''), [customOnly,setCustomOnly] = useState(false);
  const [failure,setFailure] = useState<string>(), [conflict,setConflict] = useState(false);
  const [comparison,setComparison] = useState<AccountAccess>();
  const admin = roles?.some(role => selectedRoles.includes(role.id) && role.code === 'ADMIN') ?? false;
  const finalOverrides = admin ? [] : overrides;
  const dirty = !!baseline && normalize(selectedRoles,finalOverrides) !== normalize(baseline.account.roleIds,baseline.permissionOverrides);
  useEffect(() => { onDirty(dirty); return () => onDirty(false); },[dirty,onDirty]);
  const reset = (data: AccountAccess) => { setBaseline(data); setSelectedRoles(data.account.roleIds); setOverrides(data.permissionOverrides); setFailure(undefined); setConflict(false); setComparison(undefined); };
  useEffect(() => { if (query.data && !baseline) reset(query.data); },[query.data,baseline]);
  const mutation = useMutation({
    networkMode:'always',
    mutationFn:() => apiClient.accounts.updateAccess(accountId,{ roleIds:selectedRoles,permissionOverrides:finalOverrides,version:baseline!.version }),
    onSuccess:async data => {
      const changed = data.version !== baseline?.version;
      reset(data); client.setQueryData(['admin','account-access',accountId],data);
      onDirty(false);
      message.success(changed ? 'Đã lưu phân quyền. Tài khoản được cập nhật cần đăng nhập lại.' : 'Phân quyền không thay đổi.');
      if (changed && principal?.accountId === accountId) {
        allowLeave.current = true;
        await logout(); navigate('/login',{replace:true});
      } else {
        void client.invalidateQueries({queryKey:['admin','accounts']});
        void client.invalidateQueries({queryKey:['admin','employees']});
      }
    },
    onError:error => {
      setFailure(error instanceof ApiClientError ? error.message : 'Không kết nối được máy chủ. Bản soạn vẫn được giữ; vui lòng thử lại.');
      setConflict(error instanceof ApiClientError && error.code === 'VERSION_CONFLICT');
    },
  });
  useEffect(() => { onSaving(mutation.isPending); return () => onSaving(false); },[mutation.isPending,onSaving]);
  const inherited = useMemo(() => new Set(roles?.filter(role => selectedRoles.includes(role.id)).flatMap(role => role.permissionIds) ?? []),[roles,selectedRoles]);
  const restricted = new Set(baseline?.restrictedPermissionIds);
  const overrideMap = new Map(finalOverrides.map(item => [item.permissionId,item.effect]));
  const effective = new Set(permissions?.filter(permission => admin || (!restricted.has(permission.id) && overrideMap.get(permission.id) !== 'DENY' && (overrideMap.get(permission.id) === 'ALLOW' || inherited.has(permission.id)))).map(permission => permission.code));
  const missingRead = permissions?.filter(permission => effective.has(permission.code) && !permission.code.endsWith('.read') && readDependency(permission.code) &&
    permissions.some(item => item.code === readDependency(permission.code)) && !effective.has(readDependency(permission.code)!)) ?? [];
  const grouped = new Map<string,Permission[]>();
  for (const permission of permissions ?? []) {
    if (customOnly && !overrideMap.has(permission.id)) continue;
    if (!`${permissionLabel(permission.code)} ${permission.code}`.toLocaleLowerCase('vi').includes(term.toLocaleLowerCase('vi'))) continue;
    const group = permission.code.split('.')[0]; grouped.set(group,[...(grouped.get(group) ?? []),permission]);
  }
  const rolesChanged = baseline ? new Set([...baseline.account.roleIds,...selectedRoles].filter(id => baseline.account.roleIds.includes(id) !== selectedRoles.includes(id))).size : 0;
  const beforeOverrides = new Map(baseline?.permissionOverrides.map(item => [item.permissionId,item.effect]));
  const overridesChanged = new Set([...beforeOverrides.keys(),...overrideMap.keys()].filter(id => beforeOverrides.get(id) !== overrideMap.get(id))).size;
  const disabled = mutation.isPending || query.isFetching || query.isError || catalogsError || !roles || !permissions;
  const latestDifferences = comparison && permissions?.filter(permission => comparison.permissionOverrides.find(item => item.permissionId === permission.id)?.effect !== overrides.find(item => item.permissionId === permission.id)?.effect);
  return <ApiStateWrapper isLoading={query.isPending} isError={query.isError && !baseline} error={query.error} onRetry={() => void query.refetch()}>
    {baseline && <div className="access-editor">
      <header className="access-editor-heading"><div><Typography.Title level={5}>{baseline.account.code} · {baseline.account.username}</Typography.Title><Typography.Text type="secondary">Phân quyền cho {baseline.employee.fullName}</Typography.Text></div><Button icon={<ReloadOutlined aria-hidden="true" spin={query.isFetching} />} disabled={mutation.isPending} onClick={async () => {
        const result = await query.refetch(); if (!result.isError && result.data) { if (dirty) { setComparison(result.data); setConflict(true); } else reset(result.data); }
      }}>Tải cấu hình mới</Button></header>
      <Descriptions size="small" layout="vertical" column={{xs:1,sm:2}} items={[
        {key:'employee',label:'Nhân viên',children:`${baseline.employee.code} · ${baseline.employee.fullName}`},
        {key:'username',label:'Tên đăng nhập',children:baseline.account.username},
        {key:'account',label:'Trạng thái tài khoản',children:<StatusBadge type="account" status={baseline.account.status} />},
        {key:'status',label:'Trạng thái nhân viên',children:<StatusBadge type="active" status={baseline.employee.status} />},
      ]} />
      {query.isError && <Alert type="error" message="Chưa tải được cấu hình mới. Bản soạn được giữ; hãy thử tải lại." showIcon />}
      {failure && <Alert type="error" showIcon message={failure} />}
      {conflict && !comparison && <Alert type="warning" showIcon message="Cấu hình đã thay đổi. Tải cấu hình mới để đối chiếu trước khi lưu." action={<Button loading={query.isFetching} onClick={async () => { const result = await query.refetch(); if (!result.isError && result.data) setComparison(result.data); }}>Tải để đối chiếu</Button>} />}
      {comparison && <Card size="small" title="Đối chiếu cấu hình mới từ máy chủ">
        <p>Vai trò đang lưu: {comparison.roles.map(role => role.name).join(', ') || 'Chưa gán'}.</p>
        <p>Vai trò bản soạn: {roles?.filter(role => selectedRoles.includes(role.id)).map(role => role.name).join(', ') || 'Chưa gán'}.</p>
        <ul>{latestDifferences?.map(permission => <li key={permission.id}>{permissionLabel(permission.code)}: máy chủ {modeLabel(comparison.permissionOverrides.find(item => item.permissionId === permission.id)?.effect ?? 'INHERIT')} → bản soạn {modeLabel(overrides.find(item => item.permissionId === permission.id)?.effect ?? 'INHERIT')}</li>)}</ul>
        <Space wrap><Button onClick={() => reset(comparison)}>Dùng cấu hình mới</Button><Button onClick={() => { setBaseline(comparison); setComparison(undefined); setConflict(false); setFailure(undefined); }}>Giữ bản soạn trên phiên bản mới</Button></Space>
      </Card>}
      <section aria-label="Vai trò tài khoản"><Typography.Title level={5}>Vai trò</Typography.Title>
        <div className="access-role-options">{roles?.filter(role => role.code !== 'CUSTOMER').map(role => <div key={role.id} className={`access-role-option${selectedRoles.includes(role.id) ? ' selected' : ''}`}>
          <Checkbox checked={selectedRoles.includes(role.id)} disabled={disabled} onChange={event => setSelectedRoles(current => event.target.checked ? [...current,role.id] : current.filter(id => id !== role.id))}>{role.name}</Checkbox>
          <Typography.Text type="secondary">{role.description}</Typography.Text>
        </div>)}</div>
      </section>
      {admin && <Alert type="info" showIcon icon={<SafetyCertificateOutlined aria-hidden="true" />} message="Toàn quyền quản trị" description={overrides.length ? 'Khi lưu vai trò Quản trị viên, các quyền riêng hiện có sẽ được xóa. Bỏ chọn trước khi lưu sẽ giữ bản soạn quyền riêng.' : 'Quản trị viên luôn có toàn bộ quyền hệ thống; không chỉnh quyền riêng.'} />}
      {missingRead.length > 0 && <Alert type="warning" showIcon message="Một số thao tác thiếu quyền xem liên quan" description={missingRead.map(permission => permissionLabel(permission.code)).join('; ') + '. Hệ thống không tự cấp thêm quyền xem.'} />}
      <section aria-label="Quyền theo chức năng"><div className="access-permission-heading"><Typography.Title level={5}>Quyền theo chức năng</Typography.Title><Button icon={<UndoOutlined aria-hidden="true" />} disabled={disabled || admin || overrides.length === 0} onClick={() => setOverrides([])}>Khôi phục kế thừa</Button></div>
        <div className="access-permission-filters"><Input aria-label="Tìm quyền" placeholder="Tìm chức năng hoặc thao tác…" allowClear value={term} onChange={event => setTerm(event.target.value)} /><Space><Switch aria-label="Chỉ quyền đã tùy chỉnh" checked={customOnly} onChange={setCustomOnly} /><Typography.Text>Đã tùy chỉnh</Typography.Text></Space></div>
        {grouped.size === 0 && !!permissions && <Empty description="Không có quyền phù hợp bộ lọc" />}
        {[...grouped].map(([group,items]) => <section key={group} className="access-permission-group" aria-label={permissionGroups[group] ?? group}>
          <h3>{permissionGroups[group] ?? 'Chức năng hệ thống'}</h3>
          {items.map(permission => <div key={permission.id} className="access-permission-row">
            <div><Typography.Text strong>{permissionLabel(permission.code)}</Typography.Text><Typography.Text type="secondary" className="access-permission-source">{restricted.has(permission.id) ? 'Chỉ dành cho Quản trị viên' : inherited.has(permission.id) ? 'Được cấp từ vai trò đã chọn' : 'Vai trò chưa cấp quyền này'}</Typography.Text></div>
            <Select aria-label={permissionLabel(permission.code)} value={admin ? 'INHERIT' : overrideMap.get(permission.id) ?? 'INHERIT'} disabled={disabled || admin || restricted.has(permission.id)} options={modes} suffixIcon={restricted.has(permission.id) ? <LockOutlined /> : undefined} onChange={value => setOverrides(current => [...current.filter(item => item.permissionId !== permission.id),...(value === 'INHERIT' ? [] : [{permissionId:permission.id,effect:value as 'ALLOW'|'DENY'}])])} />
            <Tag color={effective.has(permission.code) ? 'green' : 'default'}>{effective.has(permission.code) ? 'Được phép' : 'Không được phép'}</Tag>
          </div>)}
        </section>)}
      </section>
      <footer className="access-save"><Typography.Text type="secondary">{rolesChanged} vai trò và {overridesChanged} quyền riêng thay đổi</Typography.Text>
        <Space wrap><Button disabled={disabled || !dirty} onClick={() => reset(baseline)}>Hủy thay đổi</Button><Button type="primary" icon={<SaveOutlined aria-hidden="true" />} loading={mutation.isPending} disabled={disabled || !dirty || conflict} onClick={() => mutation.mutate()}>Lưu phân quyền</Button></Space>
        <Typography.Text type="secondary">Lưu thay đổi sẽ yêu cầu tài khoản này đăng nhập lại.</Typography.Text>
      </footer>
    </div>}
  </ApiStateWrapper>;
}
