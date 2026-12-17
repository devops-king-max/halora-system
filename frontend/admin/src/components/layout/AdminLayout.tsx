import React, { useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Layout,
  Grid,
  Menu,
  Avatar,
  Dropdown,
  Typography,
  Tag,
  Button,
} from "antd";
import type { MenuProps } from "antd";
import {
  DashboardOutlined,
  AppstoreOutlined,
  TagOutlined,
  SkinOutlined,
  UserOutlined,
  TeamOutlined,
  IdcardOutlined,
  SafetyCertificateOutlined,
  ShopOutlined,
  InboxOutlined,
  DatabaseOutlined,
  SlidersOutlined,
  GiftOutlined,
  ShoppingCartOutlined,
  FileTextOutlined,
  BarChartOutlined,
  RiseOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  PictureOutlined,
  GlobalOutlined,
} from "@ant-design/icons";
import { Breadcrumb } from "antd";
import { useAuth } from "../../context/AuthContext";

const { Header, Sider, Content } = Layout;
const { Text } = Typography;

export const AdminLayout: React.FC = () => {
  const screens = Grid.useBreakpoint();
  const smallScreen = screens.md === false;
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { principal, logout, hasPermission } = useAuth();

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const userMenuItems: MenuProps["items"] = [
    {
      key: "profile",
      icon: <UserOutlined />,
      label: "Hồ sơ tài khoản",
      onClick: () => navigate("/profile"),
    },
    {
      type: "divider",
    },
    {
      key: "logout",
      icon: <LogoutOutlined />,
      danger: true,
      label: "Đăng xuất",
      onClick: handleLogout,
    },
  ];

  // Build menu items filtering by permissions
  const menuItems: MenuProps["items"] = [
    {
      key: "/",
      icon: <DashboardOutlined />,
      label: <Link to="/">Tổng quan</Link>,
    },
    {
      type: "group",
      label: "BÁN HÀNG & KHÁCH HÀNG",
      children: [
        hasPermission("orders.read") && {
          key: "/orders",
          icon: <ShoppingCartOutlined />,
          label: <Link to="/orders">Đơn hàng</Link>,
        },
        hasPermission("invoices.read") && {
          key: "/invoices",
          icon: <FileTextOutlined />,
          label: <Link to="/invoices">Hóa đơn</Link>,
        },
        hasPermission("customers.read") && {
          key: "/customers",
          icon: <UserOutlined />,
          label: <Link to="/customers">Khách hàng</Link>,
        },
        hasPermission("banners.read") && {
          key: "/banners",
          icon: <PictureOutlined />,
          label: <Link to="/banners">Banner quảng bá</Link>,
        },
        hasPermission("promotions.read") && {
          key: "/promotions",
          icon: <GiftOutlined />,
          label: <Link to="/promotions">Khuyến mãi & Voucher</Link>,
        },
      ].filter(Boolean) as MenuProps["items"],
    },
    {
      type: "group",
      label: "LOẠI SẢN PHẨM & SẢN PHẨM",
      children: [
        hasPermission("categories.read") && {
          key: "/categories",
          icon: <AppstoreOutlined />,
          label: <Link to="/categories">Loại sản phẩm</Link>,
        },
        hasPermission("brands.read") && {
          key: "/brands",
          icon: <TagOutlined />,
          label: <Link to="/brands">Thương hiệu</Link>,
        },
        hasPermission("products.read") && {
          key: "/products",
          icon: <SkinOutlined />,
          label: <Link to="/products">Sản phẩm</Link>,
        },
      ].filter(Boolean) as MenuProps["items"],
    },
    {
      type: "group",
      label: "KHO & CUNG ỨNG",
      children: [
        hasPermission("inventory.read") && {
          key: "/inventory",
          icon: <DatabaseOutlined />,
          label: <Link to="/inventory">Tồn kho & Lịch sử</Link>,
        },
        hasPermission("goodsReceipts.read") && {
          key: "/goods-receipts",
          icon: <InboxOutlined />,
          label: <Link to="/goods-receipts">Phiếu nhập hàng</Link>,
        },
        hasPermission("inventoryAdjustments.read") && {
          key: "/inventory-adjustments",
          icon: <SlidersOutlined />,
          label: <Link to="/inventory-adjustments">Điều chỉnh kho</Link>,
        },
        hasPermission("suppliers.read") && {
          key: "/suppliers",
          icon: <ShopOutlined />,
          label: <Link to="/suppliers">Nhà cung cấp</Link>,
        },
      ].filter(Boolean) as MenuProps["items"],
    },
    {
      type: "group",
      label: "BÁO CÁO & PHÂN TÍCH",
      children: [
        hasPermission("reports.read") && {
          key: "/reports",
          icon: <BarChartOutlined />,
          label: <Link to="/reports">Báo cáo thống kê</Link>,
        },
        hasPermission("inventory.read") && {
          key: "/insights/restock",
          icon: <RiseOutlined />,
          label: <Link to="/insights/restock">Gợi ý nhập hàng</Link>,
        },
      ].filter(Boolean) as MenuProps["items"],
    },
    {
      type: "group",
      label: "QUẢN TRỊ HỆ THỐNG",
      children: [
        hasPermission("employees.read") && {
          key: "/employees",
          icon: <TeamOutlined />,
          label: <Link to="/employees">Nhân viên</Link>,
        },
        (hasPermission("accounts.read") || principal?.realm === 'STAFF') && {
          key: "/accounts",
          icon: <IdcardOutlined />,
          label: <Link to="/accounts">Tài khoản</Link>,
        },
        principal?.roles.includes("ADMIN") && {
          key: "/roles",
          icon: <SafetyCertificateOutlined />,
          label: <Link to="/roles">Phân quyền</Link>,
        },
      ].filter(Boolean) as MenuProps["items"],
    },
  ];

  // Selected menu key based on current location
  const selectedKey = "/" + location.pathname.split("/")[1];

  const breadcrumbNameMap: Record<string, string> = {
    "/": "Tổng quan",
    "/orders": "Đơn hàng",
    "/invoices": "Hóa đơn",
    "/customers": "Khách hàng",
    "/banners": "Banner quảng bá",
    "/promotions": "Khuyến mãi & Voucher",
    "/categories": "Loại sản phẩm",
    "/brands": "Thương hiệu",
    "/products": "Sản phẩm",
    "/inventory": "Tồn kho & Lịch sử",
    "/goods-receipts": "Phiếu nhập hàng",
    "/inventory-adjustments": "Điều chỉnh kho",
    "/suppliers": "Nhà cung cấp",
    "/reports": "Báo cáo thống kê",
    "/employees": "Nhân viên",
    "/accounts": "Tài khoản",
    "/roles": "Phân quyền",
    "/profile": "Hồ sơ tài khoản",
  };

  const pathSnippets = location.pathname.split("/").filter((i) => i);
  const breadcrumbItems = [
    {
      title: <Link to="/">Trang chủ</Link>,
    },
    ...pathSnippets.map((_, index) => {
      const url = `/${pathSnippets.slice(0, index + 1).join("/")}`;
      const name = breadcrumbNameMap[url] || pathSnippets[index];
      return {
        title: index === pathSnippets.length - 1 ? name : <Link to={url}>{name}</Link>,
      };
    }),
  ];

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider
        collapsible
        breakpoint="lg"
        collapsedWidth={smallScreen ? 0 : 80}
        collapsed={collapsed}
        onCollapse={(value) => setCollapsed(value)}
        theme="dark"
        width={260}
        style={{
          ...(smallScreen ? { position: 'fixed', left: 0, top: 0, bottom: 0, zIndex: 100, overflowY: 'auto' } as const : {}),
          background: "#0c0a09",
          borderRight: smallScreen && collapsed ? 0 : "1px solid #262322",
          boxShadow: "2px 0 16px rgba(0, 0, 0, 0.15)",
        }}
      >
        <div
          style={{
            height: 68,
            display: "flex",
            alignItems: "center",
            padding: "0 20px",
            background: "#0c0a09",
            borderBottom: "1px solid #262322",
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: "10px",
              background: "linear-gradient(135deg, #c05c74 0%, #e07a8f 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#fff",
              fontWeight: 700,
              fontSize: 18,
              fontFamily: "'Playfair Display', serif",
              marginRight: collapsed ? 0 : 12,
              boxShadow: "0 4px 12px rgba(192, 92, 116, 0.4)",
              flexShrink: 0,
            }}
          >
            H
          </div>
          {!collapsed && (
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, color: "#ffffff", letterSpacing: "0.8px", lineHeight: 1.2 }}>
                HALORA
              </div>
              <div style={{ fontSize: 11, color: "#a8a29e", fontWeight: 500, letterSpacing: "0.3px" }}>Beauty Atelier v2.0</div>
            </div>
          )}
        </div>

        <Menu
          onClick={() => { if (smallScreen) setCollapsed(true); }}
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey === "/" ? "/" : selectedKey]}
          items={menuItems}
          style={{
            background: "#0c0a09",
            borderRight: 0,
            marginTop: 12,
            padding: "0 8px",
          }}
        />
      </Sider>

      <Layout style={{ minWidth: 0, background: "#faf7f5" }}>
        <Header
          style={{
            background: "#fff",
            padding: smallScreen ? "0 12px" : "0 24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            lineHeight: "normal",
            borderBottom: "1px solid #efe8e6",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 0 }}>
            <Button
              type="text"
              aria-label={collapsed ? 'Mở menu quản trị' : 'Thu gọn menu quản trị'}
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed(!collapsed)}
              style={{ fontSize: "16px", width: 40, height: 40, flexShrink: 0 }}
            />
            <Breadcrumb items={breadcrumbItems} style={{ display: smallScreen ? 'none' : undefined, fontSize: 13 }} />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Button
              type="dashed"
              icon={<GlobalOutlined />}
              href="http://localhost:8082"
              target="_blank"
              style={{ display: smallScreen ? 'none' : undefined, fontSize: 13, borderColor: "#e096a7", color: "#c05c74", borderRadius: 8 }}
            >
              Xem Web Khách hàng
            </Button>

            <Dropdown menu={{ items: userMenuItems }} placement="bottomRight" trigger={["click"]} arrow>
              <button
                type="button"
                aria-label="Mở menu tài khoản"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  minWidth: 0,
                  maxWidth: "calc(100% - 64px)",
                  cursor: "pointer",
                  padding: "6px 12px",
                  borderRadius: 8,
                  border: "1px solid #efe8e6",
                  background: "#fff",
                  color: "inherit",
                  font: "inherit",
                  lineHeight: "normal",
                  textAlign: "left",
                  transition: "all 0.2s ease",
                }}
              >
                <Avatar style={{ backgroundColor: "#c05c74", flexShrink: 0 }} icon={<UserOutlined />} />
                <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                  <Text
                    strong
                    title={principal?.displayName || principal?.username}
                    style={{ fontSize: 13, lineHeight: "18px", maxWidth: 240, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "#1c1517" }}
                  >
                    {principal?.displayName || principal?.username || "Nhân viên"}
                  </Text>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, height: 20 }}>
                    {principal?.roles?.slice(0, 2).map((role) => (
                      <Tag key={role} color="magenta" style={{ fontSize: 10, lineHeight: "18px", margin: 0, padding: "0 6px", borderRadius: 999 }}>
                        {role}
                      </Tag>
                    ))}
                  </div>
                </div>
              </button>
            </Dropdown>
          </div>
        </Header>

        <Content style={{ margin: smallScreen ? "12px 12px 0" : "24px 24px 0", overflow: "initial" }}>
          <div
            style={{
              padding: smallScreen ? 12 : 24,
              background: "#fff",
              minHeight: "calc(100vh - 150px)",
              borderRadius: 14,
              border: "1px solid #efe8e6",
              boxShadow: "0 2px 12px rgba(192, 92, 116, 0.03)",
            }}
          >
            <Outlet />
          </div>
        </Content>
      </Layout>
    </Layout>
  );
};
