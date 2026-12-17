import React, { useState } from "react";
import { Typography, Row, Col, Card, DatePicker, Table, Space, Button, Segmented, Alert } from "antd";
import {
  ReloadOutlined,
  DollarOutlined,
  ShoppingCartOutlined,
  InboxOutlined,
  AreaChartOutlined,
  BarChartOutlined,
  TableOutlined,
  PieChartOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { ApiStateWrapper } from "../../components/common/ApiStateWrapper";
import { SimpleSvgChart } from "../../components/common/SimpleSvgChart";
import { SimpleBarChart } from "../../components/common/SimpleBarChart";
import { SimpleDonutChart, DonutSlice } from "../../components/common/SimpleDonutChart";
import { formatVnd, formatDateTime } from "../../utils/format";
import type { DashboardData } from "@halora/api-client";
import dayjs from "dayjs";

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  status_PENDING: { label: "Chờ xác nhận", color: "#faad14" },
  status_CONFIRMED: { label: "Đã xác nhận", color: "#1890ff" },
  status_DELIVERING: { label: "Đang giao hàng", color: "#722ed1" },
  status_COMPLETED: { label: "Đã hoàn tất", color: "#52c41a" },
  status_CANCELLED: { label: "Đã hủy", color: "#ff4d4f" },
  status_DRAFT: { label: "Đơn nháp", color: "#8c8c8c" },
};

export const DashboardPage: React.FC = () => {
  const [viewModes, setViewModes] = useState<Record<string, "bar" | "chart" | "table">>({});
  // Mặc định 30 ngày gần nhất để không bỏ sót dữ liệu cuối tháng trước khi vừa sang tháng mới.
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs | null, dayjs.Dayjs | null] | null>([
    dayjs().subtract(29, "day").startOf("day"),
    dayjs().endOf("day"),
  ]);

  // RangePicker trả về ngày kèm giờ hiện tại; chuẩn hóa về đầu/cuối ngày để không cắt mất dữ liệu.
  const from = dateRange?.[0] ? dateRange[0].startOf("day").toISOString() : undefined;
  const to = dateRange?.[1] ? dateRange[1].endOf("day").toISOString() : undefined;

  const rangePresets: { label: string; value: [dayjs.Dayjs, dayjs.Dayjs] }[] = [
    { label: "7 ngày gần nhất", value: [dayjs().subtract(6, "day").startOf("day"), dayjs().endOf("day")] },
    { label: "30 ngày gần nhất", value: [dayjs().subtract(29, "day").startOf("day"), dayjs().endOf("day")] },
    { label: "Tháng này", value: [dayjs().startOf("month"), dayjs().endOf("month")] },
    {
      label: "Tháng trước",
      value: [dayjs().subtract(1, "month").startOf("month"), dayjs().subtract(1, "month").endOf("month")],
    },
    { label: "Năm nay", value: [dayjs().startOf("year"), dayjs().endOf("year")] },
  ];

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<DashboardData>({
    queryKey: ["admin", "dashboard", from, to],
    queryFn: () => apiClient.dashboard.getAdmin({ from, to }),
  });

  const getMetricIcon = (unit: string) => {
    switch (unit) {
      case "VND":
        return <DollarOutlined style={{ color: "#c05c74", fontSize: 20 }} />;
      case "COUNT":
        return <ShoppingCartOutlined style={{ color: "#1890ff", fontSize: 20 }} />;
      case "QUANTITY":
        return <InboxOutlined style={{ color: "#52c41a", fontSize: 20 }} />;
      default:
        return null;
    }
  };

  const getMetricBg = (unit: string) => {
    switch (unit) {
      case "VND":
        return "rgba(192, 92, 116, 0.08)";
      case "COUNT":
        return "rgba(24, 144, 255, 0.08)";
      case "QUANTITY":
        return "rgba(82, 196, 26, 0.08)";
      default:
        return "#f5f5f5";
    }
  };

  const formatMetricValue = (value: string, unit: string) => {
    if (unit === "VND") {
      return formatVnd(value);
    }
    return new Intl.NumberFormat("vi-VN").format(parseInt(value, 10) || 0);
  };

  // Extract primary KPI metrics and order status breakdown
  const primaryMetrics = data?.metrics ? data.metrics.filter((m) => !m.key.startsWith("status_")) : [];
  const statusMetrics = data?.metrics ? data.metrics.filter((m) => m.key.startsWith("status_")) : [];

  const orderStatusSlices: DonutSlice[] = statusMetrics.map((m) => {
    const cfg = STATUS_CONFIG[m.key] || {
      label: m.label.replace("Đơn ", ""),
      color: "#c05c74",
    };
    const val = parseInt(m.value, 10) || 0;
    return {
      key: m.key,
      label: cfg.label,
      value: val,
      color: cfg.color,
      formattedValue: `${val} đơn`,
    };
  });

  const totalOrders = orderStatusSlices.reduce((sum, s) => sum + s.value, 0);

  return (
    <div>
      <div
        style={{
          marginBottom: 24,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <Title level={4} style={{ margin: 0, fontWeight: 700, color: "#1c1517" }}>
            Tổng quan hệ thống
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Số liệu kinh doanh, đơn hàng và biến động thực tế từ hệ thống Halora
          </Text>
        </div>

        <Space>
          <RangePicker
            value={dateRange}
            presets={rangePresets}
            format="DD/MM/YYYY"
            allowClear
            placeholder={["Từ ngày", "Đến ngày"]}
            onChange={(dates) => {
              // Xóa khoảng ngày = xem toàn bộ thời gian.
              setDateRange(dates ? [dates[0], dates[1]] : null);
            }}
          />
          <Button icon={<ReloadOutlined spin={isFetching} />} onClick={() => refetch()}>
            Làm mới
          </Button>
        </Space>
      </div>

      <ApiStateWrapper
        isLoading={isLoading}
        isError={isError}
        error={error}
        isEmpty={!data || (!data.metrics.length && !data.rows.length)}
        emptyDescription="Chưa có dữ liệu thống kê từ hệ thống"
        onRetry={() => refetch()}
      >
        {data && (
          <>
            {statusMetrics.length === 0 && dateRange && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16, borderRadius: 10 }}
                message="Không có đơn hàng nào trong khoảng thời gian đã chọn."
                description="Chọn khoảng ngày khác hoặc xóa bộ lọc ngày để xem toàn bộ thời gian."
                action={
                  <Button size="small" onClick={() => setDateRange(null)}>
                    Xem toàn bộ
                  </Button>
                }
              />
            )}

            {/* Primary Metrics KPI Cards */}
            {primaryMetrics.length > 0 && (
              <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                {primaryMetrics.map((metric) => (
                  <Col xs={24} sm={12} lg={Math.max(6, Math.floor(24 / primaryMetrics.length))} key={metric.key}>
                    <Card
                      bordered={false}
                      style={{
                        background: "#fff",
                        border: "1px solid #efe8e6",
                        borderRadius: 14,
                        boxShadow: "0 2px 10px rgba(192, 92, 116, 0.04)",
                      }}
                      bodyStyle={{ padding: "20px 24px" }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <div>
                          <Text type="secondary" style={{ fontSize: 13, fontWeight: 500 }}>
                            {metric.label}
                          </Text>
                          <div
                            style={{
                              fontSize: 24,
                              fontWeight: 700,
                              marginTop: 4,
                              color: "#1c1517",
                              letterSpacing: "-0.5px",
                            }}
                          >
                            {formatMetricValue(metric.value, metric.unit)}
                          </div>
                        </div>
                        <div
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 12,
                            background: getMetricBg(metric.unit),
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          {getMetricIcon(metric.unit)}
                        </div>
                      </div>
                    </Card>
                  </Col>
                ))}
              </Row>
            )}

            {/* Visual Charts: Bar/Area Time Series (Left) + Donut Breakdown (Right) */}
            <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
              {/* Left Column: Time Series Trend Chart */}
              {data.series && data.series.length > 0 ? (
                data.series.map((s, idx) => {
                  const mode = viewModes[s.key] || "bar";
                  const chartColor = idx % 2 === 0 ? "#c05c74" : "#1890ff";
                  return (
                    <Col xs={24} lg={orderStatusSlices.length > 0 ? 15 : 24} key={s.key}>
                      <Card
                        title={
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              width: "100%",
                              flexWrap: "wrap",
                              gap: 8,
                            }}
                          >
                            <span style={{ fontWeight: 600, color: "#1c1517" }}>
                              {s.name} theo thời gian
                            </span>
                            <Segmented
                              size="small"
                              value={mode}
                              onChange={(val) =>
                                setViewModes((prev) => ({
                                  ...prev,
                                  [s.key]: val as "bar" | "chart" | "table",
                                }))
                              }
                              options={[
                                { value: "bar", icon: <BarChartOutlined />, label: "Cột" },
                                { value: "chart", icon: <AreaChartOutlined />, label: "Vùng" },
                                { value: "table", icon: <TableOutlined />, label: "Bảng" },
                              ]}
                            />
                          </div>
                        }
                        size="small"
                        bordered={false}
                        style={{
                          background: "#fff",
                          border: "1px solid #efe8e6",
                          borderRadius: 14,
                          boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
                          height: "100%",
                        }}
                        bodyStyle={{ padding: 20 }}
                      >
                        {mode === "bar" ? (
                          <SimpleBarChart
                            points={s.points}
                            unit={s.unit}
                            color={chartColor}
                            height={230}
                          />
                        ) : mode === "chart" ? (
                          <SimpleSvgChart
                            points={s.points}
                            unit={s.unit}
                            color={chartColor}
                            height={230}
                          />
                        ) : (
                          <Table
                            size="small"
                            pagination={false}
                            dataSource={s.points.map((pt, i) => ({ ...pt, key: i }))}
                            columns={[
                              { title: "Thời gian", dataIndex: "period", key: "period" },
                              {
                                title: `Giá trị (${s.unit === "VND" ? "₫" : s.unit})`,
                                dataIndex: "value",
                                key: "value",
                                render: (val: string) => (s.unit === "VND" ? formatVnd(val) : val),
                              },
                            ]}
                          />
                        )}
                      </Card>
                    </Col>
                  );
                })
              ) : null}

              {/* Right Column: Donut Breakdown for Order Status */}
              {orderStatusSlices.length > 0 && (
                <Col xs={24} lg={data.series && data.series.length > 0 ? 9 : 24}>
                  <Card
                    title={
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <PieChartOutlined style={{ color: "#c05c74" }} />
                        <span style={{ fontWeight: 600, color: "#1c1517" }}>
                          Cơ cấu trạng thái đơn hàng
                        </span>
                      </div>
                    }
                    size="small"
                    bordered={false}
                    style={{
                      background: "#fff",
                      border: "1px solid #efe8e6",
                      borderRadius: 14,
                      boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
                      height: "100%",
                    }}
                    bodyStyle={{ padding: "16px 20px" }}
                  >
                    <SimpleDonutChart
                      slices={orderStatusSlices}
                      centerLabel="Tổng đơn"
                      centerValue={`${totalOrders} đơn`}
                      unit="đơn"
                      size={180}
                      thickness={22}
                    />
                  </Card>
                </Col>
              )}
            </Row>

            {/* Recent Dynamic Rows Table */}
            {data.columns && data.columns.length > 0 && data.rows && (
              <Card
                title={
                  <span style={{ fontWeight: 600, color: "#1c1517" }}>
                    Giao dịch và đơn hàng gần đây
                  </span>
                }
                bordered={false}
                style={{
                  background: "#fff",
                  border: "1px solid #efe8e6",
                  borderRadius: 14,
                  boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
                }}
              >
                <Table
                  dataSource={data.rows.map((row) => ({ ...row.values, key: row.key }))}
                  columns={data.columns.map((col) => ({
                    title: col.label,
                    dataIndex: col.key,
                    key: col.key,
                    render: (val: unknown) => {
                      if (val === null || val === undefined) return "—";
                      if (col.type === "MONEY") return formatVnd(val as string);
                      if (col.type === "DATETIME") return formatDateTime(val as string);
                      return String(val);
                    },
                  }))}
                  // API tổng quan chỉ trả các đơn mới nhất (không nhận tham số trang); xem đầy đủ tại trang Đơn hàng.
                  pagination={false}
                />
              </Card>
            )}
          </>
        )}
      </ApiStateWrapper>
    </div>
  );
};
