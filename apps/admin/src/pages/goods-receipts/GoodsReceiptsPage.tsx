import { AdvancedSearch, useAdvancedSearch } from "../../components/common/AdvancedSearch";
import { BusinessCodeSelect } from "../../components/common/BusinessCodeSelect";
import { useActiveSupplierVariants } from "../../components/common/useActiveSupplierVariants";
import React, { useState } from "react";
import {
  Typography,
  Table,
  Button,
  Input,
  Select,
  Space,
  Modal,
  Form,
  DatePicker,
  InputNumber,
  message,
  Card,
  Tooltip,
  Divider,
  Row,
  Col,
  Alert,
} from "antd";
import {
  PlusOutlined,
  SearchOutlined,
  EyeOutlined,
  ReloadOutlined,
  MinusCircleOutlined,
} from "@ant-design/icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { apiClient } from "../../api";
import { optionalText, applyApiFieldErrors } from "../../utils/form";
import { ApiStateWrapper } from "../../components/common/ApiStateWrapper";
import { StatusBadge } from "../../components/common/StatusBadge";
import { PermissionGuard } from "../../components/common/PermissionGuard";
import { formatVnd, formatDateTime } from "../../utils/format";
import { ApiClientError } from "@halora/api-client";
import type { GoodsReceipt, GoodsReceiptInput } from "@halora/api-client";
import dayjs from "dayjs";
import "./GoodsReceiptsPage.css";

const { Title, Text } = Typography;

export const GoodsReceiptsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const advanced = useAdvancedSearch('goods-receipts', () => { setPage(1); });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined);

  const [modalOpen, setModalOpen] = useState(false);
  const [form] = Form.useForm();
  const selectedSupplierId = Form.useWatch('supplierId', form) as string | undefined;
  const supplierVariants = useActiveSupplierVariants(selectedSupplierId, modalOpen);

  // Fetch suppliers for select
  const { data: suppliersData } = useQuery({
    queryKey: ["admin", "suppliers-select"],
    queryFn: () => apiClient.suppliers.listAdmin({ limit: 100 }),
  });

  // Fetch goods receipts list
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "goods-receipts", advanced.applied, page, limit, search, statusFilter, supplierId],
    queryFn: () =>
      apiClient.goodsReceipts.listAdmin({
        advancedFilter: advanced.applied,
        page,
        limit,
        search: search || undefined,
        status: statusFilter,
        supplierId,
        sortBy: "receiptCode",
        sortOrder: "asc",
      }),
  });

  const createMutation = useMutation({
    mutationFn: (input: GoodsReceiptInput) => apiClient.goodsReceipts.createAdmin(input),
    onSuccess: (receipt) => {
      message.success("Tạo bản nháp phiếu nhập hàng thành công!");
      setModalOpen(false);
      form.resetFields();
      queryClient.invalidateQueries({ queryKey: ["admin", "goods-receipts"] });
      navigate(`/goods-receipts/${receipt.id}`);
    },
    onError: (err: unknown) => {
      applyApiFieldErrors(err, form);
      if (err instanceof ApiClientError) {
        message.error(err.message || `Lỗi: ${err.code}`);
      } else {
        message.error("Lỗi khi tạo phiếu nhập hàng.");
      }
    },
  });

  const openCreateModal = () => {
    form.resetFields();
    form.setFieldsValue({
      receivedAt: dayjs(),
      items: [{ variantId: "", quantity: 1 }],
    });
    setModalOpen(true);
  };

  const handleFormSubmit = (values: {
    supplierId: string;
    receivedAt: dayjs.Dayjs;
    note?: string;
    items: { variantId: string; quantity: number }[];
  }) => {
    const payload: GoodsReceiptInput = {
      supplierId: values.supplierId,
      receivedAt: values.receivedAt.toISOString(),
      note: optionalText(values.note),
      items: values.items.map((it) => ({
        variantId: it.variantId,
        quantity: it.quantity,
      })),
    };
    createMutation.mutate(payload);
  };

  const columns = [
    {
      title: "Mã phiếu",
      dataIndex: "receiptCode",
      key: "receiptCode",
      width: 140,
      render: (code: string, r: GoodsReceipt) => (
        <a onClick={() => navigate(`/goods-receipts/${r.id}`)}>
          <code>{code}</code>
        </a>
      ),
    },
    {
      title: "Nhà cung cấp",
      dataIndex: "supplierName",
      key: "supplierName",
      render: (name: string) => <Text strong>{name}</Text>,
    },
    {
      title: "Người lập",
      dataIndex: "employeeName",
      key: "employeeName",
    },
    {
      title: "Ngày nhập kho",
      dataIndex: "receivedAt",
      key: "receivedAt",
      render: (d: string) => formatDateTime(d),
    },
    {
      title: "Tổng tiền nhập",
      dataIndex: "totalAmount",
      key: "totalAmount",
      render: (t: string) => <Text strong style={{ color: "#c05c74" }}>{formatVnd(t)}</Text>,
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      key: "status",
      width: 140,
      render: (st: string) => <StatusBadge type="document" status={st} />,
    },
    {
      title: "Thao tác",
      key: "action",
      width: 90,
      render: (_: unknown, record: GoodsReceipt) => (
        <Tooltip title="Xem chi tiết & ghi nhận">
          <Button
            type="text"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => navigate(`/goods-receipts/${record.id}`)}
          />
        </Tooltip>
      ),
    },
  ];

  return (
    <div>
      <div style={{ marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>
            Quản lý phiếu nhập hàng
          </Title>
          <Text type="secondary">Nhập kho mỹ phẩm từ nhà cung cấp và ghi tăng số dư tồn kho</Text>
        </div>

        <PermissionGuard permission="goodsReceipts.create">
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={openCreateModal}
            style={{ backgroundColor: "#c05c74", borderColor: "#c05c74" }}
          >
            Lập phiếu nhập mới
          </Button>
        </PermissionGuard>
      </div>

      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Input
            placeholder="Tìm theo mã phiếu nhập..."
            prefix={<SearchOutlined style={{ color: "#bfbfbf" }} />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 240 }}
            allowClear
          />
          <Select
            placeholder="Nhà cung cấp"
            value={supplierId}
            onChange={setSupplierId}
            style={{ width: 200 }}
            allowClear
            options={suppliersData?.data.map((s) => ({ value: s.id, label: s.name })) || []}
          />
          <Select
            placeholder="Trạng thái chứng từ"
            value={statusFilter}
            onChange={setStatusFilter}
            style={{ width: 170 }}
            allowClear
            options={[
              { value: "DRAFT", label: "Bản nháp" },
              { value: "POSTED", label: "Đã ghi nhận (nhập kho)" },
              { value: "CANCELLED", label: "Đã hủy" },
            ]}
          />
          <Button icon={<ReloadOutlined spin={isFetching} />} onClick={() => refetch()}>
            Làm mới
          </Button>
        </Space>
      </Card>

      <AdvancedSearch filter={advanced} onResetAll={() => { setSearch(""); setStatusFilter(undefined); setSupplierId(undefined); }} />

      <ApiStateWrapper
        isLoading={isLoading}
        isError={isError}
        error={error}
        isEmpty={!data || data.data.length === 0}
        emptyDescription="Không tìm thấy phiếu nhập hàng nào"
        onRetry={() => refetch()}
      >
        {data && (
          <Table
            dataSource={data.data}
            columns={columns}
            rowKey="id"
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

      {/* Modal Create Goods Receipt Draft */}
      <Modal
        title="Lập bản nháp phiếu nhập hàng"
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
        okText="Tạo bản nháp"
        cancelText="Hủy"
        width={900}
        okButtonProps={{ style: { backgroundColor: "#c05c74", borderColor: "#c05c74" } }}
      >
        <Form form={form} layout="vertical" onFinish={handleFormSubmit} requiredMark="optional">
          <Form.Item
            name="supplierId"
            label="Nhà cung cấp"
            rules={[{ required: true, message: "Vui lòng chọn nhà cung cấp" }]}
          >
            <Select
              placeholder="Chọn nhà cung cấp"
              onChange={() => form.setFieldsValue({ items: (form.getFieldValue('items') || []).map((item: Record<string, unknown>) => ({ ...item, variantId: undefined })) })}
              options={suppliersData?.data.filter(s => s.status === 'ACTIVE').map((s) => ({ value: s.id, label: `${s.name} (${s.code})` })) || []}
            />
          </Form.Item>

          <Alert type="info" showIcon style={{ marginBottom: 20 }}
            message={selectedSupplierId ? 'Chỉ chọn được SKU đang cung ứng bởi nhà cung cấp đã chọn.' : 'Chọn nhà cung cấp trước khi chọn biến thể / SKU.'}
            description={selectedSupplierId && <Space wrap>
              <a href={`/suppliers/${selectedSupplierId}`} target="_blank" rel="noopener noreferrer">Liên kết SKU với nhà cung cấp</a>
              <Button size="small" onClick={() => queryClient.invalidateQueries({ queryKey: ['supplier-variant-options', selectedSupplierId] })}>Làm mới SKU</Button>
              <Text type="secondary">Sau khi liên kết, quay lại phiếu này và làm mới SKU.</Text>
            </Space>}
          />

          <Form.Item
            name="receivedAt"
            label="Thời điểm nhập hàng"
            rules={[{ required: true, message: "Vui lòng chọn thời gian" }]}
          >
            <DatePicker showTime style={{ width: "100%" }} />
          </Form.Item>

          <Form.Item name="note" label="Ghi chú phiếu nhập">
            <Input.TextArea rows={2} placeholder="Ghi chú về lô hàng, số hóa đơn đỏ đối soát..." />
          </Form.Item>

          <Divider orientation="left">Biến thể / SKU cần nhập kho</Divider>
          <p style={{ color: '#666' }}>Mỗi dòng chọn một biến thể cụ thể và nhập số lượng. Đơn giá vốn tự động lấy từ giá vốn báo giá của nhà cung cấp tương ứng tại thời điểm lưu phiếu.</p>

          <Form.List name="items">
            {(fields, { add, remove }) => (
              <>
                {fields.map(({ key, name, ...restField }) => (
                  <Row key={key} gutter={8} align="top" className="goods-receipt-item-row">
                    <Col xs={24} sm={12}>
                    <Form.Item
                      {...restField}
                      name={[name, "variantId"]}
                      label="Biến thể / SKU"
                      rules={[{ required: true, message: "Chọn biến thể" }]}
                    >
                      <BusinessCodeSelect key={selectedSupplierId || 'no-supplier'} supplierId={selectedSupplierId} disabled={!selectedSupplierId} />
                    </Form.Item>
                    </Col>

                    <Col xs={10} sm={4}>
                    <Form.Item
                      {...restField}
                      name={[name, "quantity"]}
                      label="Số lượng nhập"
                      rules={[{ required: true, message: "Nhập số lượng" }]}
                    >
                      <InputNumber min={1} placeholder="Số lượng" style={{ width: "100%" }} />
                    </Form.Item>
                    </Col>

                    <Col xs={12} sm={7}>
                    <Form.Item noStyle shouldUpdate={(before, after) => before.items?.[name]?.variantId !== after.items?.[name]?.variantId}>
                      {() => {
                        const variantId = form.getFieldValue(['items', name, 'variantId']);
                        const quote = supplierVariants.data?.find(row => row.variantId === variantId);
                        return <Form.Item label="Giá vốn báo giá (VND)" required>
                          <div className="goods-receipt-item-cost">
                            {!variantId ? <Text type="secondary">Chọn SKU để xem giá</Text>
                              : supplierVariants.isError ? <Text type="danger">Không tải được giá báo. Hãy làm mới SKU.</Text>
                              : supplierVariants.isPending ? <Text type="secondary">Đang tải giá báo...</Text>
                              : quote ? <Text strong>{formatVnd(quote.quotedCostPrice)}</Text>
                              : <Text type="danger">SKU không còn được cung ứng.</Text>}
                          </div>
                        </Form.Item>;
                      }}
                    </Form.Item>
                    </Col>

                    <Col xs={2} sm={1}>
                      <Button type="text" danger icon={<MinusCircleOutlined />} aria-label={`Xóa dòng hàng ${name + 1}`} onClick={() => remove(name)} style={{ marginTop: 30 }} />
                    </Col>
                  </Row>
                ))}
                <Form.Item>
                  <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />}>
                    Thêm dòng mặt hàng
                  </Button>
                </Form.Item>
              </>
            )}
          </Form.List>
        </Form>
      </Modal>
    </div>
  );
};
