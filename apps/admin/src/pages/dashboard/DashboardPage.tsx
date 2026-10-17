import React, { useState } from "react";
import { Typography, Row, Col, Card, Statistic, DatePicker, Table, Space, Button, Segmented } from "antd";
import { ReloadOutlined, DollarOutlined, ShoppingCartOutlined, InboxOutlined, AreaChartOutlined, TableOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { ApiStateWrapper } from "../../components/common/ApiStateWrapper";
import { SimpleSvgChart } from "../../components/common/SimpleSvgChart";
import { formatVnd, formatDateTime } from "../../utils/format";
import type { ReportData } from "@halora/api-client";
import dayjs from "dayjs";

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

export const DashboardPage: React.FC = () => {
  const [viewModes, setViewModes] = useState<Record<string, "chart" | "table">>({});
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs | null, dayjs.Dayjs | null]>([
    dayjs().startOf("month"),
    dayjs().endOf("month"),
  ]);

  const from = dateRange[0] ? dateRange[0].toISOString() : undefined;
  const to = dateRange[1] ? dateRange[1].toISOString() : undefined;

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<ReportData>({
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

  return (
    <div>
      <div style={{ marginBottom: 24, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>
            Tổng quan hệ thống
          </Title>
          <Text type="secondary">Số liệu kinh doanh, đơn hàng và biến động kho theo thời gian thực từ API</Text>
        </div>

        <Space>
          <RangePicker
            value={dateRange}
            onChange={(dates) => {
              if (dates) {
                setDateRange([dates[0], dates[1]]);
              }
            }}
          />
          <Button
            icon={<ReloadOutlined spin={isFetching} />}
            onClick={() => refetch()}
          >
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
            {/* Metrics Cards */}
            <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
              {data.metrics.map((metric) => (
                <Col xs={24} sm={12} lg={6} key={metric.key}>
                  <Card
                    bordered={false}
                    style={{
                      background: "#fff",
                      border: "1px solid #f0f0f0",
                      borderRadius: 10,
                      boxShadow: "0 2px 6px rgba(0,0,0,0.02)",
                    }}
                    bodyStyle={{ padding: "20px 24px" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div>
                        <Text type="secondary" style={{ fontSize: 13 }}>{metric.label}</Text>
                        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: "#1f1f1f" }}>
                          {formatMetricValue(metric.value, metric.unit)}
                        </div>
                      </div>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: "50%",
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

            {/* Time Series Data Charts */}
            {data.series && data.series.length > 0 && (
              <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                {data.series.map((s, idx) => {
                  const mode = viewModes[s.key] || "chart";
                  const chartColor = idx % 2 === 0 ? "#c05c74" : "#1890ff";
                  return (
                    <Col xs={24} lg={12} key={s.key}>
                      <Card
                        title={
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                            <span>{s.name}</span>
                            <Segmented
                              size="small"
                              value={mode}
                              onChange={(val) => setViewModes((prev) => ({ ...prev, [s.key]: val as "chart" | "table" }))}
                              options={[
                                { value: "chart", icon: <AreaChartOutlined /> },
                                { value: "table", icon: <TableOutlined /> },
                              ]}
                            />
                          </div>
                        }
                        size="small"
                        bordered={false}
                        style={{
                          background: "#fff",
                          border: "1px solid #f0f0f0",
                          borderRadius: 10,
                          boxShadow: "0 2px 6px rgba(0,0,0,0.02)",
                        }}
                        bodyStyle={{ padding: 20 }}
                      >
                        {mode === "chart" ? (
                          <SimpleSvgChart points={s.points} unit={s.unit} color={chartColor} height={210} />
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
              </Row>
            )}

            {/* Recent Dynamic Rows */}
            {data.columns && data.columns.length > 0 && data.rows && (
              <Card title="Giao dịch và dữ liệu gần đây" bordered={false}>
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
