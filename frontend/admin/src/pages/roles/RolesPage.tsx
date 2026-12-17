import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Input, Modal, Result, Select, Space, Table, Tag, Typography } from 'antd';
import { ArrowLeftOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { useBlocker, useSearchParams } from 'react-router-dom';
import type { Account } from '@halora/api-client';
import { apiClient } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { ApiStateWrapper } from '../../components/common/ApiStateWrapper';
import { StatusBadge } from '../../components/common/StatusBadge';
import { AccessEditor } from './AccessEditor';
import './RolesPage.css';

export function RolesPage() {
  const { principal } = useAuth();
  const isAdmin = principal?.roles.includes('ADMIN') ?? false;
  const [params,setParams] = useSearchParams();
  const accountId = params.get('accountId');
  const [page,setPage] = useState(1), [limit,setLimit] = useState(10);
  const [search,setSearch] = useState('');
  const [status,setStatus] = useState<string>(), [roleId,setRoleId] = useState<string>();
  const [dirty,setDirty] = useState(false);
  const [saving,setSaving] = useState(false);
  const allowLeave = useRef(false);
  const blocker = useBlocker(({ currentLocation,nextLocation }) => (dirty || saving) && !allowLeave.current &&
    currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty && !allowLeave.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload',warn);
    return () => window.removeEventListener('beforeunload',warn);
  },[dirty]);
  const roles = useQuery({ queryKey:['admin','roles'], queryFn:() => apiClient.roles.listAdmin(), enabled:isAdmin, networkMode:'always' });
  const permissions = useQuery({ queryKey:['admin','permissions'], queryFn:() => apiClient.roles.listPermissionsAdmin(), enabled:isAdmin, networkMode:'always' });
  const list = useQuery({ queryKey:['admin','accounts','access-list',page,limit,search,status,roleId],
    queryFn:() => apiClient.accounts.listAdmin({ realm:'STAFF',page,limit,search:search || undefined,status,roleId,sortBy:'code',sortOrder:'asc' }), enabled:isAdmin, networkMode:'always' });
  if (!isAdmin) return <Result status="403" title="Không có quyền truy cập" subTitle="Chỉ quản trị viên được phân quyền tài khoản." />;
  const select = (id?: string) => {
    if ((id ?? null) !== accountId) setParams(id ? { accountId:id } : {});
  };
  return <div className="access-page">
    <Typography.Title level={4}>Phân quyền tài khoản</Typography.Title>
    <Typography.Paragraph type="secondary">Chọn tài khoản nhân viên, gán vai trò và điều chỉnh quyền riêng. Các thay đổi chỉ áp dụng sau khi lưu.</Typography.Paragraph>
    {(roles.isError || permissions.isError) && <Alert type="error" showIcon message="Không tải được danh mục vai trò hoặc quyền" action={<Button onClick={() => { void roles.refetch(); void permissions.refetch(); }}>Thử lại</Button>} />}
    <div className={`access-workspace${accountId ? ' has-selection' : ''}`}>
      <section className="access-list" aria-label="Danh sách phân quyền">
        <div className="access-panel-heading"><Typography.Title level={5}>Tài khoản nhân viên</Typography.Title>
          <Typography.Text type="secondary">Chọn một dòng để xem và chỉnh phân quyền.</Typography.Text>
          <Input aria-label="Tìm tài khoản" placeholder="Tên đăng nhập, email…" prefix={<SearchOutlined />} value={search} allowClear onChange={event => { setSearch(event.target.value); setPage(1); }} />
          <div className="access-filters">
            <Select aria-label="Lọc trạng thái tài khoản" placeholder="Trạng thái" allowClear value={status} onChange={value => { setStatus(value); setPage(1); }} options={[{value:'ACTIVE',label:'Đang hoạt động'},{value:'LOCKED',label:'Đã khóa'},{value:'INACTIVE',label:'Ngừng hoạt động'}]} />
            <Select aria-label="Lọc vai trò" placeholder="Vai trò" allowClear value={roleId} loading={roles.isFetching} disabled={!roles.data} onChange={value => { setRoleId(value); setPage(1); }} options={roles.data?.filter(role => role.code !== 'CUSTOMER').map(role => ({ value:role.id,label:role.name }))} />
            <Button aria-label="Làm mới danh sách tài khoản" icon={<ReloadOutlined aria-hidden="true" spin={list.isFetching} />} onClick={() => void list.refetch()} />
          </div>
        </div>
        <ApiStateWrapper isLoading={list.isPending} isError={list.isError} error={list.error} onRetry={() => void list.refetch()} isEmpty={list.data?.data.length === 0} emptyDescription="Không tìm thấy tài khoản nhân viên">
          <Table<Account> size="small" rowKey="id" dataSource={list.data?.data} rowClassName={row => row.id === accountId ? 'access-selected-row' : ''}
            onRow={row => ({
              tabIndex:0,
              'aria-selected':row.id === accountId,
              'aria-controls':'account-access-detail',
              onClick:() => select(row.id),
              onKeyDown:event => {
                if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  select(row.id);
                }
              },
            })}
            columns={[
              { title:'Tài khoản',key:'account',render:(_,row) => <div className="access-account-cell"><Button type="link" onClick={event => { event.stopPropagation(); select(row.id); }}>{row.code} · {row.username}</Button><Typography.Text type="secondary">{row.email}</Typography.Text><StatusBadge type="account" status={row.status} /></div> },
              { title:'Vai trò',key:'roles',render:(_,row) => <Space wrap>{row.roleIds.length ? row.roleIds.map(id => <Tag key={id}>{roles.data?.find(role => role.id === id)?.name ?? 'Chưa tải được vai trò'}</Tag>) : <Typography.Text type="secondary">Chưa gán</Typography.Text>}</Space> },
            ]}
            pagination={{ current:page,pageSize:limit,total:list.data?.meta.total,showSizeChanger:true,pageSizeOptions:[10,20,50],onChange:(next,size) => { setPage(next); setLimit(size); } }} />
        </ApiStateWrapper>
      </section>
      <section id="account-access-detail" className="access-detail" aria-label="Chi tiết phân quyền">
        {accountId ? <>
          <Button className="access-back" icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={() => select()}>Danh sách tài khoản</Button>
          <AccessEditor key={accountId} accountId={accountId} roles={roles.data} permissions={permissions.data} catalogsError={roles.isError || permissions.isError} onDirty={setDirty} onSaving={setSaving} allowLeave={allowLeave} />
        </> : <Empty description="Chọn một tài khoản để xem và chỉnh phân quyền" />}
      </section>
    </div>
    <Modal title="Thay đổi chưa được lưu" open={blocker.state === 'blocked'} okText="Bỏ thay đổi" cancelText="Tiếp tục chỉnh" okButtonProps={{disabled:saving}} onOk={() => { if (!saving) { setDirty(false); blocker.proceed?.(); } }} onCancel={() => blocker.reset?.()}>
      <p>{saving ? 'Đang lưu phân quyền. Vui lòng chờ phản hồi máy chủ trước khi chuyển màn hình.' : 'Bản phân quyền đang chỉnh chưa được lưu. Bạn muốn bỏ thay đổi để chuyển màn hình?'}</p>
    </Modal>
  </div>;
}
