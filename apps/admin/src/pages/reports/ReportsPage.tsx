import React, { useState } from "react";
import {
  Typography,
  Card,
  Tabs,
  DatePicker,
  Button,
  Space,
  Row,
  Col,
  Statistic,
  Table,
  message,
  Segmented,
} from "antd";
import {
  ReloadOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
  DollarOutlined,
  ShoppingCartOutlined,
  InboxOutlined,
  BarChartOutlined,
  PieChartOutlined,
  AreaChartOutlined,
  TableOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { ApiStateWrapper } from "../../components/common/ApiStateWrapper";
import { SimpleSvgChart } from "../../components/common/SimpleSvgChart";
import { SimpleBarChart } from "../../components/common/SimpleBarChart";
import { SimpleDonutChart, DonutSlice } from "../../components/common/SimpleDonutChart";
import { formatVnd, formatDateTime } from "../../utils/format";
import { PermissionGuard } from "../../components/common/PermissionGuard";
import { ApiClientError } from "@halora/api-client";
import type { ReportData } from "@halora/api-client";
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

export const ReportsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>("sales");
  const [viewModes, setViewModes] = useState<Record<string, "bar" | "chart" | "table">>({});
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs | null, dayjs.Dayjs | null]>([
    dayjs().startOf("month"),
    dayjs().endOf("month"),
  ]);
  const [compareRange, setCompareRange] = useState<[dayjs.Dayjs | null, dayjs.Dayjs | null]>([null, null]);
  const [exporting, setExporting] = useState<string | null>(null);

  const queryParams = {
    from: dateRange[0]?.toISOString(),
    to: dateRange[1]?.toISOString(),
    compareFrom: compareRange[0]?.toISOString(),
    compareTo: compareRange[1]?.toISOString(),
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<ReportData>({
    queryKey: [
      "admin",
      "reports",
      activeTab,
      queryParams.from,
      queryParams.to,
      queryParams.compareFrom,
      queryParams.compareTo,
    ],
    queryFn: async () => {
      switch (activeTab) {
        case "sales":
          return await apiClient.reports.getSales(queryParams);
        case "payments":
          return await apiClient.reports.getPayments(queryParams);
        case "inventory":
          return await apiClient.reports.getInventory(queryParams);
        case "purchases":
          return await apiClient.reports.getPurchases(queryParams);
        case "promotions":
          return await apiClient.reports.getPromotions(queryParams);
        case "activity":
          return await apiClient.reports.getActivity(queryParams);
        default:
          return await apiClient.reports.getSales(queryParams);
      }
    },
  });

  const handleExport = async (format: "xlsx" | "pdf") => {
    setExporting(format);
    try {
      const blob = await apiClient.reports.export(activeTab, format, queryParams);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Bao-cao-${activeTab}-${dayjs().format("YYYYMMDD")}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      message.success(`Xuất báo cáo định dạng ${format.toUpperCase()} thành công!`);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        message.error(err.message || "Không thể xuất báo cáo.");
      } else {
        message.error("Lỗi khi tải tệp báo cáo.");
      }
    } finally {
      setExporting(null);
    }
  };

  const getMetricIcon = (unit: string) => {
    switch (unit) {
      case "VND":
        return <DollarOutlined style={{ color: "#c05c74", fontSize: 20 }} />;
      case "COUNT":
        return <ShoppingCartOutlined style={{ color: "#1890ff", fontSize: 20 }} />;
      case "QUANTITY":
        return <InboxOutlined style={{ color: "#52c41a", fontSize: 20 }} />;
      default:
        return <BarChartOutlined style={{ color: "#722ed1", fontSize: 20 }} />;
    }
  };

  const formatMetric = (val: string, unit: string) => {
    if (unit === "VND") return formatVnd(val);
    return new Intl.NumberFormat("vi-VN").format(parseInt(val, 10) || 0);
  };

  // Build dynamic Donut chart data based on active tab and real API metrics
  const getTabDonutConfig = (): {
    title: string;
    slices: DonutSlice[];
    centerLabel: string;
    centerValue?: string;
    unit?: string;
  } | null => {
    if (!data?.metrics || data.metrics.length === 0) return null;

    const getMetricNum = (key: string) => {
      const m = data.metrics.find((x) => x.key === key);
      return m ? parseFloat(m.value) || 0 : 0;
    };

    if (activeTab === "sales") {
      const statusMetrics = data.metrics.filter((m) => m.key.startsWith("status_"));
      if (statusMetrics.length === 0) return null;
      const slices: DonutSlice[] = statusMetrics.map((m) => {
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
      const total = slices.reduce((acc, s) => acc + s.value, 0);
      return {
        title: "Cơ cấu trạng thái đơn hàng",
        slices,
        centerLabel: "Tổng đơn",
        centerValue: `${total} đơn`,
        unit: "đơn",
      };
    }

    if (activeTab === "payments") {
      const received = getMetricNum("receivedAmount");
      const refunded = getMetricNum("refundedAmount");
      const refundDue = getMetricNum("refundDue");
      const cancelledReceived = getMetricNum("cancelledOrderReceived");

      const slices: DonutSlice[] = [
        {
          key: "received",
          label: "Thu thành công",
          value: received,
          color: "#52c41a",
          formattedValue: formatVnd(String(received)),
        },
        {
          key: "refunded",
          label: "Đã hoàn tiền",
          value: refunded,
          color: "#fa8c16",
          formattedValue: formatVnd(String(refunded)),
        },
        {
          key: "refundDue",
          label: "Còn phải hoàn",
          value: refundDue,
          color: "#ff4d4f",
          formattedValue: formatVnd(String(refundDue)),
        },
        {
          key: "cancelled",
          label: "Thu đơn hủy",
          value: cancelledReceived,
          color: "#722ed1",
          formattedValue: formatVnd(String(cancelledReceived)),
        },
      ];

      return {
        title: "Cơ cấu dòng tiền thanh toán & hoàn tiền",
        slices,
        centerLabel: "Thu ròng",
        centerValue: formatVnd(String(Math.max(0, received - refunded))),
        unit: "VND",
      };
    }

    if (activeTab === "inventory") {
      const currentStock = getMetricNum("currentStock");
      const lowStock = getMetricNum("lowStockVariants");
      const safeStock = Math.max(0, currentStock - lowStock);

      const slices: DonutSlice[] = [
        {
          key: "safe",
          label: "Mức tồn an toàn",
          value: safeStock,
          color: "#52c41a",
          formattedValue: `${safeStock} SP`,
        },
        {
          key: "low",
          label: "Dưới ngưỡng cảnh báo",
          value: lowStock,
          color: "#ff4d4f",
          formattedValue: `${lowStock} biến thể`,
        },
      ];

      return {
        title: "Tình trạng cảnh báo tồn kho",
        slices,
        centerLabel: "Tồn hiện tại",
        centerValue: `${currentStock} SP`,
        unit: "SP",
      };
    }

    if (activeTab === "promotions") {
      const used = getMetricNum("usedVouchers");
      const held = getMetricNum("heldVouchers");

      const slices: DonutSlice[] = [
        {
          key: "used",
          label: "Đã áp dụng thành công",
          value: used,
          color: "#52c41a",
          formattedValue: `${used} lượt`,
        },
        {
          key: "held",
          label: "Đang giữ trong đơn",
          value: held,
          color: "#1890ff",
          formattedValue: `${held} lượt`,
        },
      ];

      return {
        title: "Tình trạng kích hoạt & giữ Voucher",
        slices,
        centerLabel: "Tổng lượt",
        centerValue: `${used + held} lượt`,
        unit: "lượt",
      };
    }

    return null;
  };

  const donutConfig = getTabDonutConfig();
  const hasSeries = data?.series && data.series.length > 0;
  // Filter top KPI metrics to not repeat order status if already in donut
  const displayMetrics = data?.metrics
    ? data.metrics.filter((m) => (activeTab === "sales" ? !m.key.startsWith("status_") : true))
    : [];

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
          <Title level={4} style={{ margin: 0, fontWeight: 700, color: "#1c1517" }}>
            Báo cáo thống kê kinh doanh & vận hành
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Phân tích chuyên sâu số liệu bán hàng, thanh toán, kho vận và khuyến mãi từ cơ sở dữ liệu
          </Text>
        </div>

        <Space wrap>
          <PermissionGuard permission="reports.export">
            <Button
              icon={<FileExcelOutlined />}
              onClick={() => handleExport("xlsx")}
              loading={exporting === "xlsx"}
              style={{ color: "#389e0d", borderColor: "#389e0d" }}
            >
              Xuất Excel
            </Button>
            <Button
              icon={<FilePdfOutlined />}
              onClick={() => handleExport("pdf")}
              loading={exporting === "pdf"}
              style={{ color: "#c05c74", borderColor: "#c05c74" }}
            >
              Xuất PDF
            </Button>
          </PermissionGuard>

          <Button icon={<ReloadOutlined spin={isFetching} />} onClick={() => refetch()}>
            Làm mới
          </Button>
        </Space>
      </div>

      <Card
        size="small"
        bordered={false}
        style={{
          marginBottom: 16,
          background: "#fff",
          border: "1px solid #efe8e6",
          borderRadius: 14,
        }}
      >
        <Space wrap size="middle">
          <div>
            <Text type="secondary" style={{ marginRight: 8, fontSize: 13 }}>
              Khoảng thời gian:
            </Text>
            <RangePicker
              value={dateRange}
              onChange={(dates) =>
                dates ? setDateRange([dates[0], dates[1]]) : setDateRange([null, null])
              }
            />
          </div>

          <div>
            <Text type="secondary" style={{ marginRight: 8, fontSize: 13 }}>
              Khoảng so sánh:
            </Text>
            <RangePicker
              value={compareRange}
              placeholder={["So sánh từ", "đến"]}
              onChange={(dates) =>
                dates ? setCompareRange([dates[0], dates[1]]) : setCompareRange([null, null])
              }
            />
          </div>
        </Space>
      </Card>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          { key: "sales", label: "Báo cáo bán hàng" },
          { key: "payments", label: "Báo cáo thanh toán & đối soát" },
          { key: "inventory", label: "Báo cáo tồn kho & định giá" },
          { key: "purchases", label: "Báo cáo nhập hàng" },
          { key: "promotions", label: "Báo cáo khuyến mãi & voucher" },
          { key: "activity", label: "Nhật ký hoạt động hệ thống" },
        ]}
      />

      <ApiStateWrapper
        isLoading={isLoading}
        isError={isError}
        error={error}
        isEmpty={!data || (!data.metrics?.length && !data.rows?.length)}
        emptyDescription="Chưa có dữ liệu cho kỳ báo cáo này"
        onRetry={() => refetch()}
      >
        {data && (
          <>
            {/* Metric Summary KPI Cards */}
            {displayMetrics.length > 0 && (
              <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                {displayMetrics.map((m) => (
                  <Col xs={24} sm={12} lg={Math.max(6, Math.floor(24 / displayMetrics.length))} key={m.key}>
                    <Card
                      bordered={false}
                      style={{
                        background: "#fff",
                        border: "1px solid #efe8e6",
                        borderRadius: 14,
                        boxShadow: "0 2px 10px rgba(0,0,0,0.02)",
                      }}
                      bodyStyle={{ padding: "18px 20px" }}
                    >
                      <Statistic
                        title={<Text type="secondary" style={{ fontSize: 12.5, fontWeight: 500 }}>{m.label}</Text>}
                        value={formatMetric(m.value, m.unit)}
                        prefix={getMetricIcon(m.unit)}
                        valueStyle={{ fontSize: 22, fontWeight: 700, color: "#1c1517", marginTop: 4 }}
                      />
                    </Card>
                  </Col>
                ))}
              </Row>
            )}

            {/* Visual Charts: Bar/Area Time-Series & Donut Breakdown */}
            {(hasSeries || donutConfig) && (
              <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                {/* Time Series Column/Area/Table Chart */}
                {hasSeries &&
                  data.series.map((s, idx) => {
                    const mode = viewModes[s.key] || "bar";
                    const chartColor = idx % 2 === 0 ? "#c05c74" : "#1890ff";
                    return (
                      <Col xs={24} lg={donutConfig ? 15 : 24} key={s.key}>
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
                  })}

                {/* Donut Chart Card */}
                {donutConfig && (
                  <Col xs={24} lg={hasSeries ? 9 : 12}>
                    <Card
                      title={
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <PieChartOutlined style={{ color: "#c05c74" }} />
                          <span style={{ fontWeight: 600, color: "#1c1517" }}>
                            {donutConfig.title}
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
                        slices={donutConfig.slices}
                        centerLabel={donutConfig.centerLabel}
                        centerValue={donutConfig.centerValue}
                        unit={donutConfig.unit}
                        size={180}
                        thickness={22}
                      />
                    </Card>
                  </Col>
                )}
              </Row>
            )}

            {/* Dynamic Report Table */}
            {data.columns && data.columns.length > 0 && (
              <Card
                title={
                  <span style={{ fontWeight: 600, color: "#1c1517" }}>
                    Bảng chi tiết số liệu báo cáo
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
                  dataSource={data.rows.map((r) => ({ ...r.values, key: r.key }))}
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
                  pagination={{
                    current: data.meta.page,
                    pageSize: data.meta.limit,
                    total: data.meta.total,
                  }}
                />
              </Card>
            )}
          </>
        )}
      </ApiStateWrapper>
    </div>
  );
};
