import { AdvancedSearch, useAdvancedSearch } from "../../components/common/AdvancedSearch";
import './PromotionEditor.css';
import { VoucherProgramFields, emptyVoucherFields, voucherFormFields, voucherPayload } from './VoucherProgramFields';
import { PromotionConditionFields, loadPromotionConditions, savePromotionCondition, unchangedCondition, emptyCondition, type Values } from './PromotionConditions';
import React, { useEffect, useState } from "react";
import { BusinessCodeSelect } from "../../components/common/BusinessCodeSelect";
import {
  Alert,
  Divider,
  Typography,
  Table,
  Button,
  Input,
  InputNumber,
  Select,
  Space,
  Modal,
  Form,
  DatePicker,
  message,
  Popconfirm,
  Card,
  Tooltip,
  Tag,
} from "antd";
import {
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { apiClient } from "../../api";
import { nullableText, applyApiFieldErrors } from "../../utils/form";
import { useAuth } from "../../context/AuthContext";
import { ApiStateWrapper } from "../../components/common/ApiStateWrapper";
import { StatusBadge } from "../../components/common/StatusBadge";
import { PermissionGuard } from "../../components/common/PermissionGuard";
import { formatDateTime } from "../../utils/format";
import { ApiClientError } from "@halora/api-client";
import type { Promotion, PromotionInput, PromotionStatus, PromotionType, Voucher, VoucherProgramInput } from "@halora/api-client";
import dayjs from "dayjs";

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;
const promotionTypes = [{value:'PRODUCT',label:'Theo sản phẩm'},{value:'ORDER',label:'Theo hóa đơn'},{value:'VOUCHER',label:'Theo voucher'}];

export const PromotionsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission('promotions.update');
  const [params, setParams] = useSearchParams();
  const requestedId = params.get('edit');

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const advanced = useAdvancedSearch('promotions', () => { setPage(1); });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PromotionStatus | undefined>(undefined);
  const [typeFilter, setTypeFilter] = useState<PromotionType | undefined>();
  const [dateFilter, setDateFilter] = useState<[string, string] | undefined>();
  const [productFilter, setProductFilter] = useState<string | undefined>();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPromotion, setEditingPromotion] = useState<Promotion | null>(null);
  const [form] = Form.useForm();
  const selectedType = Form.useWatch('type', form);
  const detail = useQuery({ queryKey: ['admin', 'promotions', requestedId], queryFn: () => apiClient.promotions.getAdmin(requestedId!), enabled: !!requestedId });
  const currentPromotion = detail.data?.id === editingPromotion?.id ? detail.data : editingPromotion;
  const conditions = useQuery({ queryKey: ['admin', 'promotions', editingPromotion?.id, 'form-conditions'], queryFn: () => loadPromotionConditions(editingPromotion!), enabled: !!editingPromotion && modalOpen });
  const legacyMultipleVouchers = selectedType === 'VOUCHER' && !!editingPromotion && (conditions.data?.length || 0) > 1;
  const simpleVoucher = selectedType === 'VOUCHER' && !legacyMultipleVouchers;
  useEffect(() => {
    if (editingPromotion && conditions.data) {
      if(editingPromotion.type === 'VOUCHER' && conditions.data.length <= 1) form.setFieldsValue({...voucherFormFields(editingPromotion, conditions.data[0] as Voucher | undefined), conditions: undefined, condition: undefined});
      else form.setFieldsValue({ conditions: conditions.data.length ? conditions.data : [emptyCondition()], ...(editingPromotion.type === 'VOUCHER' ? {description: editingPromotion.description, status: editingPromotion.status, maxUses: editingPromotion.maxUses} : {}) });
    }
  }, [conditions.data, editingPromotion?.id]);


  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "promotions", advanced.applied, page, limit, search, statusFilter, typeFilter, dateFilter, productFilter],
    queryFn: () =>
      apiClient.promotions.listAdmin({
        advancedFilter: advanced.applied,
        page,
        limit,
        search: search || undefined,
        status: statusFilter,
        type: typeFilter,
        from: dateFilter?.[0],
        to: dateFilter?.[1],
        productId: productFilter,
        sortBy: "code",
        sortOrder: "asc",
      }),
  });

  const createMutation = useMutation({
    mutationFn: async ({ input, values }: { input: PromotionInput; values: Values }) => {
      const draft = await apiClient.promotions.createAdmin({ ...input, status: 'DRAFT' });
      try {
        const base = { discountType: values.discountType || 'PERCENT' as const, discountAmount: values.discountType === 'FIXED' ? String(values.discountAmount) : null, discountPercent: values.discountType === 'FIXED' ? '0' : String(values.discountPercent), maxDiscountAmount: values.maxDiscountAmount == null || values.maxDiscountAmount === '' ? null : String(values.maxDiscountAmount) };
        if (input.type === 'PRODUCT') await apiClient.promotions.createProductRule(draft.id, { ...base, productId: values.productId!, variantId: values.variantId || null, minQuantity: values.minQuantity ?? 1 });
        else if (input.type === 'ORDER') await apiClient.promotions.createOrderRule(draft.id, { ...base, minOrderAmount: String(values.minOrderAmount) });
        else throw new Error('Voucher một mã phải được lưu qua form voucher.');
        return input.status === 'DRAFT' ? draft : await apiClient.promotions.updateAdmin(draft.id, { ...input, version: draft.version });
      } catch (error) {
        openEditModal(draft);
        throw new Error(`Đã lưu bản nháp ${draft.code}. Chưa hoàn tất cấu hình/kích hoạt: ${error instanceof Error ? error.message : 'Vui lòng thử lại trong cửa sổ chỉnh sửa.'}`);
      }
    },
    onSuccess: (promo) => {
      message.success("Tạo chương trình khuyến mãi thành công!");
      queryClient.invalidateQueries({ queryKey: ["admin", "promotions"] });
      openEditModal(promo);
    },
    onError: (err: unknown) => {
      applyApiFieldErrors(err, form);
      if (err instanceof ApiClientError) {
        message.error(err.message || `Lỗi: ${err.code}`);
      } else {
        message.error(err instanceof Error ? err.message : "Lỗi khi tạo khuyến mãi.");
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ input, values }: { input: PromotionInput; values: (Values & { id?: string })[] }) => {
      const promotion = editingPromotion!;
      if (!conditions.data) throw new Error('Chưa tải được cấu hình khuyến mãi. Vui lòng thử lại.');
      const original = conditions.data;
      let saved: Promotion | undefined;
      try {
        saved = await apiClient.promotions.updateAdmin(promotion.id, { ...input, version: promotion.version });
        // A type change is allowed only for programs with no existing condition.
        const target = { ...saved, type: input.type };
        for (const row of values) {
          const previous = original.find(old => old.id === row.id);
          if (!previous || !unchangedCondition(target, row, previous)) await savePromotionCondition(target, row, previous);
        }
        return saved;
      } catch (error) {
        if (saved) {
          setEditingPromotion(saved);
          await queryClient.invalidateQueries({ queryKey: ['admin', 'promotions'] });
          throw new Error(`Đã lưu thông tin chương trình, nhưng cấu hình giảm giá chưa lưu đầy đủ: ${error instanceof Error ? error.message : 'Vui lòng thử lại.'}`);
        }
        throw error;
      }
    },
    onSuccess: () => {
      message.success("Cập nhật khuyến mãi thành công!");
      setModalOpen(false); setEditingPromotion(null);
      const next = new URLSearchParams(params); next.delete('edit'); setParams(next, { replace: true });
      form.resetFields();
      queryClient.invalidateQueries({ queryKey: ["admin", "promotions"] });
    },
    onError: (err: unknown) => {
      applyApiFieldErrors(err, form);
      if (err instanceof ApiClientError) {
        if (err.code === "VERSION_CONFLICT") {
          message.error("Dữ liệu đã bị thay đổi bởi người khác. Vui lòng tải lại.");
        } else {
          message.error(err.message || `Lỗi: ${err.code}`);
        }
      } else {
        message.error(err instanceof Error ? err.message : "Lỗi khi cập nhật.");
      }
    },
  });

  const voucherMutation = useMutation({
    mutationFn: (input: VoucherProgramInput) => editingPromotion
      ? apiClient.promotions.updateVoucherProgram(editingPromotion.id, {...input, version: currentPromotion!.version, ...(conditions.data?.[0] ? {voucherVersion: conditions.data[0].version} : {})})
      : apiClient.promotions.createVoucherProgram(input),
    onSuccess: () => {
      message.success(editingPromotion ? 'Đã lưu chương trình voucher.' : 'Đã tạo chương trình voucher.');
      setModalOpen(false); setEditingPromotion(null); form.resetFields();
      const next = new URLSearchParams(params); next.delete('edit'); setParams(next, {replace: true});
      queryClient.invalidateQueries({queryKey: ['admin', 'promotions']});
    },
    onError: (error: unknown) => {applyApiFieldErrors(error, form); message.error(error instanceof Error ? error.message : 'Không lưu được voucher. Vui lòng thử lại.');},
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.promotions.deleteAdmin(id),
    onSuccess: () => {
      message.success("Đã xóa chương trình khuyến mãi!");
      queryClient.invalidateQueries({ queryKey: ["admin", "promotions"] });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiClientError) {
        message.error(err.message || "Không thể xóa khuyến mãi đã có lượt sử dụng.");
      } else {
        message.error("Lỗi khi xóa.");
      }
    },
  });

  const closeModal = () => {
    if (createMutation.isPending || updateMutation.isPending || voucherMutation.isPending) return;
    setModalOpen(false); setEditingPromotion(null);
    const next = new URLSearchParams(params); next.delete('edit'); setParams(next, { replace: true });
  };

  const openCreateModal = () => {
    const next = new URLSearchParams(params); next.delete('edit'); setParams(next, { replace: true });
    setEditingPromotion(null);
    form.resetFields();
    form.setFieldsValue({
      status: "DRAFT",
      condition: emptyCondition(),
      ...emptyVoucherFields(),
      dates: [dayjs(), dayjs().add(7, "day")],
    });
    setModalOpen(true);
  };

  const openEditModal = (p: Promotion) => {
    setEditingPromotion(p);
    const next = new URLSearchParams(params); next.set('edit', p.id); setParams(next, { replace: true });
    form.resetFields();
    form.setFieldsValue({
      name: p.name,
      maxUses: p.maxUses,
      type: p.type,
      ...(p.type !== 'VOUCHER' ? {description: p.description} : {}),
      dates: [dayjs(p.startsAt), dayjs(p.endsAt)],
      status: p.status,
    });
    setModalOpen(true);
  };

  useEffect(() => {
    if (requestedId && detail.data && !modalOpen) openEditModal(detail.data);
  }, [requestedId, detail.data]);

  const handleFormSubmit = (values: {
    condition: Values;
    conditions: (Values & { id?: string })[];
    maxUses?: number | null;
    type: PromotionType;
    name: string;
    description?: string;
    dates: [dayjs.Dayjs, dayjs.Dayjs];
    status: PromotionStatus;
  } & Partial<VoucherProgramInput>) => {
    if(simpleVoucher) {
      voucherMutation.mutate(voucherPayload({...values, startsAt: values.dates[0].toISOString(), endsAt: values.dates[1].toISOString()} as VoucherProgramInput));
      return;
    }
    const payload: PromotionInput = {
      type: values.type,
      maxUses: values.maxUses ?? null,
      name: values.name,
      description: nullableText(values.description),
      startsAt: values.dates[0].toISOString(),
      endsAt: values.dates[1].toISOString(),
      status: values.status,
    };

    if (editingPromotion) {
      updateMutation.mutate({
        input: payload,
        values: values.conditions,
      });
    } else {
      createMutation.mutate({ input: payload, values: values.condition });
    }
  };

  const columns = [
    {title:'Loại khuyến mãi',dataIndex:'type',width:150,render:(value:PromotionType)=><Tag color="purple">{promotionTypes.find(option=>option.value===value)?.label}</Tag>},
    {
      title: "Mã CTKM",
      dataIndex: "code",
      key: "code",
      width: 130,
      render: (code: string, r: Promotion) => (
        <a onClick={() => openEditModal(r)}>
          <code>{code}</code>
        </a>
      ),
    },
    {
      title: "Tên chương trình",
      dataIndex: "name",
      key: "name",
      render: (name: string, r: Promotion) => (
        <div>
          <Text strong>{name}</Text>
          {r.hasUsage && (
            <Tag color="cyan" style={{ marginLeft: 8 }}>
              Đã phát sinh lượt dùng
            </Tag>
          )}
        </div>
      ),
    },
    {
      title: "Thời gian áp dụng",
      key: "period",
      width: 250,
      render: (_: unknown, r: Promotion) => (
        <span style={{ fontSize: 13 }}>
          {formatDateTime(r.startsAt)} — {formatDateTime(r.endsAt)}
        </span>
      ),
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      key: "status",
      width: 140,
      render: (st: string) => st === 'ACTIVE' ? <Tag color="blue">Đã bật</Tag> : <StatusBadge type="promotion" status={st} />,
    },
    {
      title: 'Hiệu lực', key: 'validity', width: 150,
      render: (_: unknown, r: Promotion) => r.status !== 'ACTIVE' ? 'Không áp dụng' : dayjs().isBefore(dayjs(r.startsAt)) ? <Tag>Chưa đến hạn</Tag> : dayjs().isAfter(dayjs(r.endsAt)) ? <Tag>Đã hết hạn</Tag> : <Tag color="green">Đang áp dụng</Tag>,
    },
    {
      title: "Thao tác",
      key: "action",
      width: 180,
      fixed: 'right' as const,
      render: (_: unknown, record: Promotion) => (
        <Space size="small">
          <Button type="link" size="small" aria-label={(canUpdate ? 'Chỉnh sửa chương trình ' : 'Xem chương trình ') + record.code} icon={<EditOutlined />} onClick={() => openEditModal(record)}>{canUpdate ? 'Chỉnh sửa' : 'Xem'}</Button>
          <PermissionGuard permission="promotions.delete">
            <Popconfirm
              title="Xóa khuyến mãi"
              description="Bạn có chắc chắn muốn xóa chương trình này?"
              okText="Xóa"
              cancelText="Hủy"
              okButtonProps={{ danger: true }}
              onConfirm={() => deleteMutation.mutate(record.id)}
              disabled={record.hasUsage || record.type === 'VOUCHER' && record.status === 'ACTIVE'}
            >
              <Tooltip title="Xóa">
                <Button type="text" danger size="small" icon={<DeleteOutlined />} disabled={record.hasUsage || record.type === 'VOUCHER' && record.status === 'ACTIVE'} />
              </Tooltip>
            </Popconfirm>
          </PermissionGuard>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div style={{ marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>
            Quản lý khuyến mãi & Voucher
          </Title>
          <Text type="secondary">Chương trình ưu đãi sản phẩm, giảm giá đơn hàng và mã voucher</Text>
        </div>

        <PermissionGuard permission="promotions.create">
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={openCreateModal}
            style={{ backgroundColor: "#c05c74", borderColor: "#c05c74" }}
          >
            Tạo chương trình khuyến mãi
          </Button>
        </PermissionGuard>
      </div>

      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Input
            placeholder="Tìm theo tên hoặc mã CTKM..."
            prefix={<SearchOutlined style={{ color: "#bfbfbf" }} />}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            style={{ width: 280 }}
            allowClear
          />
          <Select
            placeholder="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(value) => { setStatusFilter(value); setPage(1); }}
            style={{ width: 180 }}
            allowClear
            options={[
              { value: "DRAFT", label: "Bản nháp" },
              { value: "ACTIVE", label: "Đã bật" },
              { value: "PAUSED", label: "Tạm dừng" },
              { value: "ENDED", label: "Đã kết thúc" },
            ]}
          />
<Select placeholder="Lọc theo loại khuyến mãi" value={typeFilter} allowClear options={promotionTypes} style={{width:210}} onChange={value=>{setTypeFilter(value);setPage(1);}} />
          <RangePicker showTime placeholder={['Áp dụng từ', 'Áp dụng đến']} onChange={value => { setDateFilter(value?.[0] && value[1] ? [value[0].toISOString(), value[1].toISOString()] : undefined); setPage(1); }} />
          <div style={{ width: 270 }}><BusinessCodeSelect kind="product" value={productFilter} onChange={value => { setProductFilter(value); setPage(1); }} /></div>
          <Button icon={<ReloadOutlined spin={isFetching} />} onClick={() => refetch()}>
            Làm mới
          </Button>
        </Space>
      </Card>

      <AdvancedSearch filter={advanced} onResetAll={() => { setSearch(""); setStatusFilter(undefined); setTypeFilter(undefined); setDateFilter(undefined); setProductFilter(undefined); }} />

      <ApiStateWrapper
        isLoading={isLoading}
        isError={isError}
        error={error}
        isEmpty={!data || data.data.length === 0}
        emptyDescription="Không tìm thấy chương trình khuyến mãi nào"
        onRetry={() => refetch()}
      >
        {data && (
          <Table
            dataSource={data.data}
            columns={columns}
            rowKey="id"
            scroll={{ x: 1250 }}
            pagination={{
              current: data.meta.page,
              pageSize: data.meta.limit,
              total: data.meta.total,
              showSizeChanger: true,
              onChange: (p, l) => {
                setPage(p);
                setLimit(l);
              },
            }}
          />
        )}
      </ApiStateWrapper>

      {/* Modal Create / Edit Promotion */}
      <Modal
        title={editingPromotion ? "Chỉnh sửa chương trình khuyến mãi" : "Tạo chương trình khuyến mãi"}
        open={modalOpen}
        className={simpleVoucher ? "voucher-program-modal" : undefined}
        onCancel={closeModal}
        footer={editingPromotion && !canUpdate ? <Button onClick={closeModal}>Đóng</Button> : undefined}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending || updateMutation.isPending || voucherMutation.isPending}
        okText={editingPromotion ? "Lưu thay đổi" : "Tạo chương trình"}
        cancelText="Hủy"
        width={800}
        style={{ top: 24 }}
        styles={simpleVoucher ? undefined : { body: { maxHeight: '68vh', overflowY: 'auto', paddingRight: 8 } }}
        destroyOnClose
        okButtonProps={{ disabled: (!!editingPromotion && (detail.isPending || !!detail.error || conditions.isFetching || !!conditions.error || simpleVoucher && currentPromotion?.status === 'ENDED')), style: { backgroundColor: "#c05c74", borderColor: "#c05c74" } }}
      >
        <Form className="promotion-editor-form" form={form} layout="vertical" disabled={(!!editingPromotion && (!canUpdate || conditions.isFetching || !!conditions.error || simpleVoucher && currentPromotion?.status === 'ENDED')) || createMutation.isPending || updateMutation.isPending || voucherMutation.isPending} onFinish={handleFormSubmit} requiredMark="optional">
          {simpleVoucher && <Divider className="promotion-editor-wide" orientation="left">Thông tin chương trình</Divider>}
          <Form.Item name="type" label="Loại khuyến mãi" rules={[{required:true,message:'Chọn một loại khuyến mãi'}]} extra={simpleVoucher ? undefined : 'Mỗi chương trình chỉ có một loại. Chỉ đổi loại khi chưa có điều kiện và chưa từng áp dụng.'}>
            <Select placeholder="Chọn một trong ba loại" options={promotionTypes} onChange={value => {
              const clear = Object.fromEntries(Object.keys(emptyVoucherFields()).map(key => [key, undefined]));
              form.setFieldsValue({...clear, condition: value === 'VOUCHER' ? undefined : emptyCondition(), conditions: undefined, description: undefined, maxUses: null, ...(value === 'VOUCHER' ? emptyVoucherFields() : {})});
            }} disabled={!!editingPromotion&&(currentPromotion?.hasConditions||currentPromotion?.hasUsage||currentPromotion?.status==='ENDED')} />
          </Form.Item>
          <Form.Item
            name="name"
            label={simpleVoucher ? "Tên chương trình" : "Tên chương trình khuyến mãi"}
            rules={[{ required: true, whitespace: true, message: "Vui lòng nhập tên chương trình" }]}
          >
            <Input placeholder="Ví dụ: Đại tiệc Mỹ phẩm Mùa thu, Flash sale 10/10..." />
          </Form.Item>

          {simpleVoucher && <VoucherProgramFields form={form} editing={!!conditions.data?.[0]} />}
          {legacyMultipleVouchers && <Alert className="promotion-editor-wide" type="info" showIcon message="Chương trình cũ có nhiều mã voucher" description="Giới hạn chương trình áp dụng chung cho nhiều mã, còn trạng thái và giới hạn từng mã có phạm vi riêng. Giữ cấu hình cũ để bảo toàn dữ liệu và lượt sử dụng." />}
          {!simpleVoucher && !editingPromotion && selectedType && <PromotionConditionFields kind={selectedType === 'PRODUCT' ? 'product' : selectedType === 'ORDER' ? 'order' : 'voucher'} form={form} prefix="condition" />}
          {editingPromotion && <ApiStateWrapper isLoading={conditions.isPending} isError={conditions.isError} error={conditions.error} onRetry={() => conditions.refetch()}>
            {!simpleVoucher && <Form.List name="conditions">{(fields, { add, remove }) => <>
              {fields.map((field, index) => {
                const id = form.getFieldValue(['conditions', field.name, 'id']);
                const original = conditions.data?.find(row => row.id === id);
                return <React.Fragment key={field.key}>
                  <Divider className="promotion-editor-wide" orientation="left">{fields.length > 1 ? `Cấu hình giảm giá ${index + 1}` : 'Cấu hình giảm giá'}</Divider>
                  <Form.Item name={[field.name, 'id']} hidden><Input /></Form.Item>
                  <PromotionConditionFields kind={selectedType === 'PRODUCT' ? 'product' : selectedType === 'ORDER' ? 'order' : 'voucher'} form={form} prefix={[field.name]} watchPrefix={['conditions', field.name]} editing={original || null} disabled={currentPromotion?.status === 'ENDED'} />
                  {!original && fields.length > 1 && <Button type="text" danger onClick={() => remove(field.name)}>Bỏ sản phẩm này</Button>}
                </React.Fragment>;
              })}
              {selectedType === 'PRODUCT' && <PermissionGuard permission="promotions.create"><Button type="dashed" onClick={() => add(emptyCondition())} disabled={currentPromotion?.status === 'ENDED'}>Thêm sản phẩm áp dụng</Button></PermissionGuard>}
            </>}</Form.List>}
          </ApiStateWrapper>}

          {!simpleVoucher && <Form.Item className="promotion-editor-wide" name="description" preserve={false} label="Mô tả ưu đãi">
            <Input.TextArea rows={3} placeholder="Mô tả thể lệ và điều kiện áp dụng..." />
          </Form.Item>}

          <Form.Item
            className="promotion-editor-wide"
            name="dates"
            label="Thời gian áp dụng (Bắt đầu - Kết thúc)"
            rules={[{ required: true, message: "Vui lòng chọn khoảng thời gian" }, ...(simpleVoucher ? [{validator: (_: unknown, dates: [dayjs.Dayjs, dayjs.Dayjs] | undefined) => !dates || dates[1]?.isAfter(dates[0]) ? Promise.resolve() : Promise.reject(new Error('Kết thúc phải sau bắt đầu.'))}] : [])]}
          >
            <RangePicker
              showTime
              style={{ width: "100%" }}
              disabled={!!editingPromotion?.hasUsage || editingPromotion?.status === 'ENDED'}
            />
          </Form.Item>

          {!simpleVoucher && <Form.Item name="maxUses" preserve={false} label="Tổng lượt chương trình — để trống nếu không giới hạn" extra="Mỗi đơn tính một lượt, gồm đơn chờ xác nhận; hủy hợp lệ hoàn lượt. 0 nghĩa là không có lượt."><InputNumber min={0} max={2147483647} precision={0} style={{width:'100%'}} /></Form.Item>}
          <Form.Item
            className={simpleVoucher ? 'promotion-editor-wide' : undefined}
            name="status"
            label={simpleVoucher ? "Trạng thái chương trình" : "Trạng thái"}
            rules={[{ required: true, message: "Vui lòng chọn trạng thái" }]}
          >
            <Select
              options={[
                { value: "DRAFT", label: "Bản nháp" },
                { value: "ACTIVE", label: simpleVoucher ? "Đang hoạt động" : "Đã bật" },
                { value: "PAUSED", label: "Tạm dừng" },
                { value: "ENDED", label: "Đã kết thúc" },
              ].filter(option => simpleVoucher ? option.value !== 'ENDED' && (!editingPromotion?.hasUsage || option.value !== 'DRAFT') : editingPromotion?.status === 'ENDED' ? option.value === 'ENDED' : editingPromotion?.hasUsage ? option.value !== 'DRAFT' : true)}
            />
          </Form.Item>

          {simpleVoucher && currentPromotion?.status === 'ENDED' && <Alert className="promotion-editor-wide" type="info" message="Chương trình cũ đã lưu trữ. Chỉ xem; hãy tạo chương trình mới nếu cần áp dụng lại." />}
          {editingPromotion?.hasUsage && (
            <Text className="promotion-editor-wide" type="warning" style={{ fontSize: 13 }}>
              * Chương trình đã phát sinh lượt áp dụng: giữ nguyên thời gian. Thay đổi mức giảm và điều kiện chỉ áp dụng cho lần đặt/sửa đơn tiếp theo; tiền đã chốt trên đơn cũ giữ nguyên.
            </Text>
          )}
        </Form>

      </Modal>
    </div>
  );
};
