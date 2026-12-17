import { useAuth } from "../../context/AuthContext";
import { Alert } from "antd";
import { applyApiFieldErrors } from "../../utils/form";
import React, { useState } from "react";
import {
  Typography,
  Descriptions,
  Button,
  Card,
  Space,
  Modal,
  Form,
  Input,
  Select,
  Tag,
  message,
  Divider,
} from "antd";
import {
  ArrowLeftOutlined,
  UserAddOutlined,
  SafetyCertificateOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { ApiStateWrapper } from "../../components/common/ApiStateWrapper";
import { StatusBadge } from "../../components/common/StatusBadge";
import { PermissionGuard } from "../../components/common/PermissionGuard";
import { formatDateTime } from "../../utils/format";
import { ApiClientError } from "@halora/api-client";
import type { EmployeeAccountInput } from "@halora/api-client";

const { Title, Text } = Typography;

export const EmployeeDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { principal, hasPermission } = useAuth();
  const isAdmin = principal?.roles.includes("ADMIN") ?? false;

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountForm] = Form.useForm();

  // 1. Fetch Employee
  const {
    data: employee,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["admin", "employees", id],
    queryFn: () => apiClient.employees.getAdmin(id!),
    enabled: !!id,
  });

  // 2. Fetch all system roles
  const rolesQuery = useQuery({
    queryKey: ["admin", "roles"],
    queryFn: () => apiClient.roles.listAdmin(),
    enabled: hasPermission("roles.read"),
  });
  const rolesList = rolesQuery.data;

  // Create User Account Mutation
  const createAccountMutation = useMutation({
    mutationFn: (values: EmployeeAccountInput) => apiClient.employees.createAccount(id!, values),
    onSuccess: (account) => {
      message.success("Tạo tài khoản đăng nhập cho nhân viên thành công!");
      setAccountModalOpen(false);
      accountForm.resetFields();
      queryClient.invalidateQueries({ queryKey: ["admin", "employees"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "accounts"] });
      navigate(`/roles?accountId=${account.id}`);
    },
    onError: (err: unknown) => {
      applyApiFieldErrors(err, accountForm);
      if (err instanceof ApiClientError) {
        message.error(err.message || `Lỗi: ${err.code}`);
      } else {
        message.error("Lỗi khi tạo tài khoản.");
      }
    },
  });

  const openAccountModal = () => {
    if (!employee) return;
    accountForm.setFieldsValue({
      roleIds: employee.roleIds,
      email: employee.email,
      username: employee.email.split("@")[0],
    });
    setAccountModalOpen(true);
  };

  return (
    <div>
      <div style={{ marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Button icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={() => navigate("/employees")}>
            Danh sách nhân viên
          </Button>
          <Title level={4} style={{ margin: 0 }}>
            Hồ sơ nhân viên: {employee?.fullName || "Đang tải..."}
          </Title>
        </div>

        <Space>
          <Button icon={<ReloadOutlined aria-hidden="true" />} onClick={() => refetch()}>
            Làm mới
          </Button>

          {employee && !employee.accountId && (
            <PermissionGuard permission="employees.createAccount">
              <Button
                type="primary"
                icon={<UserAddOutlined aria-hidden="true" />}
                onClick={openAccountModal}
                style={{ backgroundColor: "#c05c74", borderColor: "#c05c74" }}
              >
                Cấp tài khoản đăng nhập
              </Button>
            </PermissionGuard>
          )}

          {isAdmin && employee?.accountId && <Button icon={<SafetyCertificateOutlined aria-hidden="true" />} onClick={() => navigate(`/roles?accountId=${employee.accountId}`)}>Quản lý phân quyền</Button>}
        </Space>
      </div>

      <ApiStateWrapper isLoading={isLoading} isError={isError} error={error} onRetry={() => refetch()}>
        {employee && (
          <Card bordered={false} style={{ background: "#fafafa" }}>
            <Descriptions title="Thông tin nhân sự" bordered size="middle" column={{ xs: 1, sm: 2, md: 3 }}>
              <Descriptions.Item label="Mã nhân viên">
                <code>{employee.code}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Họ và tên">
                <Text strong>{employee.fullName}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Số điện thoại">
                {employee.phone}
              </Descriptions.Item>
              <Descriptions.Item label="Email">
                {employee.email}
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái làm việc">
                <StatusBadge type="active" status={employee.status} />
              </Descriptions.Item>
              <Descriptions.Item label="Tài khoản đăng nhập">
                {employee.accountId ? (
                  <Space>
                    <Tag color="green">Đã liên kết tài khoản</Tag>
                  </Space>
                ) : (
                  <Tag color="orange">Chưa có tài khoản</Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Ngày gia nhập">
                {formatDateTime(employee.createdAt)}
              </Descriptions.Item>
              <Descriptions.Item label="Cập nhật lần cuối">
                {formatDateTime(employee.updatedAt)}
              </Descriptions.Item>
            </Descriptions>

            <Divider orientation="left">Vai trò trong hệ thống</Divider>
            <div>
              {employee.roleIds && employee.roleIds.length > 0 ? (
                <Space wrap>
                  {employee.roleIds.map((rid) => {
                    const r = rolesList?.find((role) => role.id === rid);
                    return (
                      <Tag color="magenta" key={rid} style={{ fontSize: 13, padding: "4px 10px" }}>
                        {r?.name ?? "Chưa tải được vai trò"}
                      </Tag>
                    );
                  })}
                </Space>
              ) : (
                <Text type="secondary">Nhân viên này chưa được gán vai trò nào.</Text>
              )}
            </div>
          </Card>
        )}
      </ApiStateWrapper>

      {/* Modal Create Account */}
      <Modal
        title="Cấp tài khoản đăng nhập hệ thống"
        open={accountModalOpen}
        onCancel={() => setAccountModalOpen(false)}
        onOk={() => accountForm.submit()}
        confirmLoading={createAccountMutation.isPending}
        okText="Tạo tài khoản"
        okButtonProps={{ disabled: !rolesList || rolesQuery.isError }}
        cancelText="Hủy"
      >
        <Form form={accountForm} layout="vertical" onFinish={(vals) => createAccountMutation.mutate(vals)}>
          <Form.Item
            name="username"
            label="Tên đăng nhập"
            rules={[{ required: true, message: "Vui lòng nhập tên đăng nhập" }]}
          >
            <Input placeholder="username" />
          </Form.Item>

          <Form.Item
            name="email"
            label="Email tài khoản"
            rules={[
              { required: true, message: "Vui lòng nhập email" },
              { type: "email", message: "Email không hợp lệ" },
            ]}
          >
            <Input placeholder="email@halora.vn" />
          </Form.Item>

          <Form.Item
            name="password"
            label="Mật khẩu khởi tạo"
            rules={[
              { required: true, message: "Vui lòng nhập mật khẩu" },
              { min: 10, max: 128, message: "Mật khẩu từ 10 đến 128 ký tự" },
            ]}
          >
            <Input.Password placeholder="••••••••" />
          </Form.Item>
          <Form.Item name="roleIds" label="Vai trò ban đầu" extra="Có thể để trống; quyền riêng được chỉnh sau khi cấp tài khoản.">
            <Select mode="multiple" allowClear loading={rolesQuery.isFetching} disabled={!rolesList || rolesQuery.isError} options={rolesList?.filter(role => role.code !== 'CUSTOMER').map(role => ({ value:role.id,label:role.name }))} />
          </Form.Item>
          {rolesQuery.isError && <Alert type="error" message="Không tải được vai trò" action={<Button onClick={() => void rolesQuery.refetch()}>Thử lại</Button>} />}
        </Form>
      </Modal>

    </div>
  );
};
