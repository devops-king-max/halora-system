import { AdvancedSearch, useAdvancedSearch } from "../../components/common/AdvancedSearch";
import React, { useState } from "react";
import {
  Typography,
  Image,
  Table,
  Button,
  Input,
  Select,
  Space,
  Modal,
  Form,
  message,
  Popconfirm,
  Card,
  InputNumber,
  Switch,
  Tag,
} from "antd";
import {
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  ReloadOutlined,
  PictureOutlined,
  LinkOutlined,
} from "@ant-design/icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { nullableText, applyApiFieldErrors } from "../../utils/form";
import { ApiStateWrapper } from "../../components/common/ApiStateWrapper";
import { StatusBadge } from "../../components/common/StatusBadge";
import { PermissionGuard } from "../../components/common/PermissionGuard";
import { BannerUpload } from "../../components/common/BannerUpload";
import { formatDateTime } from "../../utils/format";
import { ApiClientError } from "@halora/api-client";
import type { Banner, CreateBannerInput, UpdateBannerInput } from "@halora/api-client";

const { Title, Text } = Typography;

export const BannersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const advanced = useAdvancedSearch('banners', () => { setPage(1); });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<Banner | null>(null);
  const [form] = Form.useForm();
  const [mediaUploading, setMediaUploading] = useState(false);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "banners", advanced.applied, page, limit, search, statusFilter],
    queryFn: () =>
      apiClient.banners.listAdmin({
        advancedFilter: advanced.applied,
        page,
        limit,
        search: search || undefined,
        status: statusFilter as "ACTIVE" | "INACTIVE" | undefined,
        sortBy: "code",
        sortOrder: "asc",
      }),
  });

  const createMutation = useMutation({
    mutationFn: (input: CreateBannerInput) => apiClient.banners.createAdmin(input),
    onSuccess: () => {
      message.success("Thêm banner mới thành công!");
      setModalOpen(false);
      form.resetFields();
      queryClient.invalidateQueries({ queryKey: ["admin", "banners"] });
    },
    onError: (err: unknown) => {
      applyApiFieldErrors(err, form);
      if (err instanceof ApiClientError) {
        message.error(err.message || `Lỗi: ${err.code}`);
      } else {
        message.error("Lỗi khi thêm banner.");
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBannerInput }) =>
      apiClient.banners.updateAdmin(id, input),
    onSuccess: () => {
      message.success("Cập nhật banner thành công!");
      setModalOpen(false);
      setEditingBanner(null);
      form.resetFields();
      queryClient.invalidateQueries({ queryKey: ["admin", "banners"] });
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
        message.error("Lỗi khi cập nhật banner.");
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.banners.deleteAdmin(id),
    onSuccess: () => {
      message.success("Xóa banner thành công!");
      queryClient.invalidateQueries({ queryKey: ["admin", "banners"] });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiClientError) {
        message.error(err.message || `Lỗi: ${err.code}`);
      } else {
        message.error("Không thể xóa banner.");
      }
    },
  });

  const handleOpenCreateModal = () => {
    setEditingBanner(null);
    form.resetFields();
    form.setFieldsValue({
      status: "ACTIVE",
      sortOrder: 0,
      mediaId: null,
    });
    setModalOpen(true);
  };

  const handleOpenEditModal = (banner: Banner) => {
    setEditingBanner(banner);
    form.setFieldsValue({
      title: banner.title,
      subtitle: banner.subtitle || "",
      linkUrl: banner.linkUrl || "",
      sortOrder: banner.sortOrder,
      status: banner.status,
      mediaId: banner.mediaId,
    });
    setModalOpen(true);
  };

  const handleFormSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (!values.mediaId) {
        message.error("Vui lòng tải lên ảnh cho banner!");
        return;
      }
      if (editingBanner) {
        updateMutation.mutate({
          id: editingBanner.id,
          input: {
            version: editingBanner.version,
            title: values.title,
            subtitle: nullableText(values.subtitle),
            linkUrl: nullableText(values.linkUrl),
            sortOrder: values.sortOrder ?? 0,
            status: values.status,
            mediaId: values.mediaId,
          },
        });
      } else {
        createMutation.mutate({
          title: values.title,
          subtitle: nullableText(values.subtitle),
          linkUrl: nullableText(values.linkUrl),
          sortOrder: values.sortOrder ?? 0,
          status: values.status || "ACTIVE",
          mediaId: values.mediaId,
        });
      }
    } catch {
      // Form validation failed
    }
  };

  const handleQuickToggleStatus = (banner: Banner) => {
    const nextStatus = banner.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    updateMutation.mutate({
      id: banner.id,
      input: {
        version: banner.version,
        status: nextStatus,
      },
    });
  };

  const columns = [
    {
      title: "Ảnh Banner",
      key: "imageUrl",
      width: 180,
      render: (_: unknown, record: Banner) =>
        record.imageUrl ? (
          <Image
            src={record.imageUrl}
            alt={record.title}
            width={150}
            height={60}
            style={{ objectFit: "cover", borderRadius: 6 }}
          />
        ) : (
          <div
            style={{
              width: 150,
              height: 60,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#fafafa",
              borderRadius: 6,
              border: "1px dashed #d9d9d9",
              color: "#bfbfbf",
              fontSize: 12,
            }}
          >
            Chưa có ảnh
          </div>
        ),
    },
    {
      title: "Mã & Tiêu đề",
      key: "title",
      render: (_: unknown, record: Banner) => (
        <Space direction="vertical" size={2}>
          <Space>
            <Tag color="magenta">{record.code}</Tag>
            <Text strong>{record.title}</Text>
          </Space>
          {record.subtitle && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {record.subtitle}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: "Liên kết đích",
      dataIndex: "linkUrl",
      key: "linkUrl",
      width: 220,
      render: (val: string | null) =>
        val ? (
          <Text ellipsis style={{ maxWidth: 200 }} title={val}>
            <LinkOutlined style={{ marginRight: 4, color: "#c05c74" }} />
            {val}
          </Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: "Thứ tự",
      dataIndex: "sortOrder",
      key: "sortOrder",
      width: 90,
      align: "center" as const,
      render: (val: number) => <Tag color="blue">{val}</Tag>,
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      key: "status",
      width: 150,
      render: (_: unknown, record: Banner) => (
        <PermissionGuard permission="banners.update" fallback={<StatusBadge type="active" status={record.status} />}>
          <Space>
            <StatusBadge type="active" status={record.status} />
            <Switch
              size="small"
              checked={record.status === "ACTIVE"}
              loading={updateMutation.isPending}
              onChange={() => handleQuickToggleStatus(record)}
            />
          </Space>
        </PermissionGuard>
      ),
    },
    {
      title: "Ngày cập nhật",
      dataIndex: "updatedAt",
      key: "updatedAt",
      width: 160,
      render: (val: string) => (
        <Text style={{ fontSize: 12 }} type="secondary">
          {formatDateTime(val)}
        </Text>
      ),
    },
    {
      title: "Hành động",
      key: "actions",
      width: 120,
      align: "center" as const,
      render: (_: unknown, record: Banner) => (
        <Space size="small">
          <PermissionGuard permission="banners.update">
            <Button
              type="text"
              size="small"
              icon={<EditOutlined style={{ color: "#1890ff" }} />}
              aria-label={`Chỉnh sửa banner ${record.title}`}
              onClick={() => handleOpenEditModal(record)}
            />
          </PermissionGuard>
          <PermissionGuard permission="banners.delete">
            <Popconfirm
              title="Xóa banner này?"
              description="Ảnh banner sẽ ngừng hiển thị trên web khách hàng."
              onConfirm={() => deleteMutation.mutate(record.id)}
              okText="Xác nhận xóa"
              cancelText="Hủy"
              okButtonProps={{ danger: true }}
            >
              <Button type="text" size="small" icon={<DeleteOutlined style={{ color: "#ff4d4f" }} />} />
            </Popconfirm>
          </PermissionGuard>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div
        style={{
          marginBottom: 20,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <Title level={4} style={{ margin: 0 }}>
            Quản lý Banner & Quảng bá
          </Title>
          <Text type="secondary">
            Cấu hình các slide ảnh chạy trên trang chủ Web Khách hàng theo thời gian thực
          </Text>
        </div>

        <PermissionGuard permission="banners.create">
          <Button type="primary" icon={<PlusOutlined />} onClick={handleOpenCreateModal}>
            Thêm banner mới
          </Button>
        </PermissionGuard>
      </div>

      <Card style={{ marginBottom: 16 }} bodyStyle={{ padding: "16px 20px" }}>
        <Space wrap size="middle">
          <Input
            placeholder="Tìm theo mã hoặc tiêu đề..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 280 }}
            allowClear
          />
          <Select
            placeholder="Lọc trạng thái"
            style={{ width: 170 }}
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            allowClear
            options={[
              { label: "Đang hoạt động", value: "ACTIVE" },
              { label: "Tạm ngưng", value: "INACTIVE" },
            ]}
          />
          <Button icon={<ReloadOutlined spin={isFetching} />} onClick={() => refetch()}>
            Làm mới
          </Button>
        </Space>
      </Card>

      <AdvancedSearch filter={advanced} onResetAll={() => { setSearch(""); setStatusFilter(undefined); }} />

      <ApiStateWrapper
        isLoading={isLoading}
        isError={isError}
        error={error}
        isEmpty={!data?.data || data.data.length === 0}
        emptyDescription="Chưa có banner nào được tạo. Hãy nhấn 'Thêm banner mới' để đăng tải."
        onRetry={() => refetch()}
      >
        <Table
          dataSource={data?.data}
          columns={columns}
          rowKey="id"
          pagination={{
            current: page,
            pageSize: limit,
            total: data?.meta?.total,
            showSizeChanger: true,
            onChange: (p, l) => {
              setPage(p);
              setLimit(l);
            },
          }}
        />
      </ApiStateWrapper>

      {/* Modal Thêm / Sửa Banner */}
      <Modal
        title={editingBanner ? `Chỉnh sửa banner: ${editingBanner.code}` : "Tạo banner quảng bá mới"}
        open={modalOpen}
        onCancel={() => {
          if (!createMutation.isPending && !updateMutation.isPending && !mediaUploading) {
            setModalOpen(false);
          }
        }}
        onOk={handleFormSubmit}
        okText={editingBanner ? "Lưu thay đổi" : "Tạo banner"}
        cancelText="Hủy"
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        okButtonProps={{ disabled: mediaUploading }}
        cancelButtonProps={{ disabled: mediaUploading }}
        width={680}
        maskClosable={false}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item
            name="mediaId"
            label="Ảnh Banner"
            rules={[{ required: true, message: "Vui lòng tải lên ảnh cho banner!" }]}
          >
            <BannerUpload
              initialUrl={editingBanner?.imageUrl}
              onUploadingChange={setMediaUploading}
            />
          </Form.Item>

          <Form.Item
            name="title"
            label="Tiêu đề Banner"
            rules={[
              { required: true, message: "Vui lòng nhập tiêu đề banner!" },
              { max: 255, message: "Tối đa 255 ký tự" },
            ]}
          >
            <Input placeholder="Ví dụ: Đại tiệc Mỹ phẩm Hè — Giảm đến 40%" />
          </Form.Item>

          <Form.Item
            name="subtitle"
            label="Phụ đề / Thông điệp ngắn"
            rules={[{ max: 500, message: "Tối đa 500 ký tự" }]}
          >
            <Input.TextArea
              rows={2}
              placeholder="Ví dụ: Trọn bộ dưỡng da chuyên sâu từ các thương hiệu hàng đầu Hàn Quốc & Nhật Bản"
            />
          </Form.Item>

          <Form.Item
            name="linkUrl"
            label="Đường dẫn liên kết khi nhấn vào banner"
            rules={[{ max: 1000, message: "Tối đa 1000 ký tự" }]}
            extra="Có thể điền link trang web: ví dụ /products, /products?categoryId=... hoặc để trống nếu chỉ làm ảnh trang trí"
          >
            <Input placeholder="/products?isFeatured=true" prefix={<PictureOutlined />} />
          </Form.Item>

          <Space size="large" style={{ width: "100%" }}>
            <Form.Item
              name="sortOrder"
              label="Thứ tự hiển thị"
              extra="Số nhỏ hơn sẽ chạy trước (ví dụ 0, 1, 2...)"
            >
              <InputNumber min={0} max={9999} style={{ width: 140 }} />
            </Form.Item>

            <Form.Item name="status" label="Trạng thái" rules={[{ required: true, message: 'Vui lòng chọn trạng thái' }]}>
              <Select style={{ width: 180 }}>
                <Select.Option value="ACTIVE">Đang hoạt động</Select.Option>
                <Select.Option value="INACTIVE">Tạm ngưng</Select.Option>
              </Select>
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </div>
  );
};
